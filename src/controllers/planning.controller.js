/**
 * Planning Controller
 * Handles /api/planning-presets and /api/planning-runs
 */

import * as planningService from '../services/planning.service.js';

// ─────────────────────────────────────────────
// GET /api/planning-presets
// ─────────────────────────────────────────────
export const listPresets = async (req, res) => {
    try {
        const data = await planningService.listPresets(req.supabase);
        res.status(200).json({ data });
    } catch (error) {
        console.error('List presets error:', error);
        res.status(500).json({ error: 'Failed to fetch presets', details: error.message });
    }
};

// ─────────────────────────────────────────────
// GET /api/planning-runs
// ─────────────────────────────────────────────
export const listRuns = async (req, res) => {
    try {
        const data = await planningService.listRuns(req.supabase);
        res.status(200).json({ data });
    } catch (error) {
        console.error('List planning runs error:', error);
        res.status(500).json({ error: 'Failed to fetch planning runs', details: error.message });
    }
};

// ─────────────────────────────────────────────
// GET /api/planning-runs/:id
// ─────────────────────────────────────────────
export const getRun = async (req, res) => {
    try {
        const data = await planningService.getRun(req.supabase, req.params.id);
        res.status(200).json({ data });
    } catch (error) {
        console.error('Get planning run error:', error);
        if (error.code === 'PGRST116') return res.status(404).json({ error: 'Run not found' });
        res.status(500).json({ error: 'Failed to fetch planning run', details: error.message });
    }
};

// ─────────────────────────────────────────────
// POST /api/planning-runs
// ─────────────────────────────────────────────
export const createRun = async (req, res) => {
    try {
        const { prompt, date_from, date_to, preset_id } = req.body;

        if (!prompt || !date_from || !date_to) {
            return res.status(400).json({ error: 'prompt, date_from and date_to are required' });
        }
        if (date_from > date_to) {
            return res.status(400).json({ error: 'date_from must be before or equal to date_to' });
        }

        const payload = {
            organization_id: req.user.organization_id,
            created_by:      req.user.id,
            prompt:          String(prompt).trim(),
            date_from,
            date_to,
            status:          'queued',
        };
        if (preset_id) payload.preset_id = preset_id;

        const data = await planningService.createRun(req.supabase, payload);
        res.status(201).json({ data, message: 'Planning run queued' });
    } catch (error) {
        console.error('Create planning run error:', error);
        res.status(500).json({ error: 'Failed to create planning run', details: error.message });
    }
};

// ─────────────────────────────────────────────
// POST /api/planning-runs/:id/execute
// Requires admin or manager (enforced in routes)
// ─────────────────────────────────────────────
export const executeRun = async (req, res) => {
    const { id }  = req.params;
    const org_id  = req.user.organization_id;

    try {
        // 1. Load run — RLS ensures it belongs to this org
        const run = await planningService.getRun(req.supabase, id);

        if (run.status === 'running') {
            return res.status(409).json({ error: 'Run is already in progress' });
        }
        if (run.status === 'done') {
            // Idempotent: return cached result
            return res.status(200).json({ data: run, message: 'Run already completed (cached)' });
        }

        // 2. Mark as running
        await planningService.updateRun(req.supabase, id, { status: 'running', error: null });

        // 3. Generate deterministic plan
        const plan = await planningService.generatePlan(req.supabase, {
            organization_id: org_id,
            date_from:       run.date_from,
            date_to:         run.date_to,
            prompt:          run.prompt,
        });

        // 4. Insert new shifts (skip 23505 unique violations)
        const createdShifts = [];
        for (const shiftData of plan.shifts) {
            const { data, error } = await req.supabase
                .from('shifts')
                .insert([{ ...shiftData, organization_id: org_id }])
                .select('id, shift_date, title')
                .single();

            if (error) {
                if (error.code !== '23505') {
                    console.error('Shift insert skipped:', error.code, shiftData.shift_date);
                }
            } else {
                createdShifts.push(data);
            }
        }

        // 5. Map shift_ref "date|title" → real shift id
        const shiftRefMap = {};
        createdShifts.forEach(s => { shiftRefMap[`${s.shift_date}|${s.title}`] = s.id; });

        // 6. Resolve assignments to real shift IDs (only newly created shifts)
        const resolvedAssignments = plan.assignments
            .map(a => ({
                shift_id:        shiftRefMap[a.shift_ref],
                employee_id:     a.employee_id,
                status:          a.status,
                organization_id: org_id,
            }))
            .filter(a => a.shift_id);

        // 7. Dedup: skip assignments that already exist for these shifts
        let existingKeys = new Set();
        if (createdShifts.length > 0) {
            const { data: existingA } = await req.supabase
                .from('shift_assignments')
                .select('shift_id, employee_id')
                .in('shift_id', createdShifts.map(s => s.id));
            (existingA || []).forEach(a => existingKeys.add(`${a.shift_id}|${a.employee_id}`));
        }

        const createdAssignments = [];
        for (const aData of resolvedAssignments) {
            const key = `${aData.shift_id}|${aData.employee_id}`;
            if (existingKeys.has(key)) continue;

            const { data, error } = await req.supabase
                .from('shift_assignments')
                .insert([aData])
                .select('id')
                .single();

            if (error) {
                if (error.code !== '23505') {
                    console.error('Assignment insert skipped:', error.code);
                }
            } else {
                createdAssignments.push(data);
                existingKeys.add(key);
            }
        }

        // 8. Persist result, mark done
        const result_json = {
            shifts_created:      createdShifts.length,
            assignments_created: createdAssignments.length,
            shift_ids:           createdShifts.map(s => s.id),
        };

        await planningService.updateRun(req.supabase, id, {
            status:      'done',
            result_json,
            explanation: plan.explanation,
        });

        const updated = await planningService.getRun(req.supabase, id);
        res.status(200).json({
            data:    updated,
            message: `Plan applied: ${createdShifts.length} shift(s), ${createdAssignments.length} assignment(s) created`,
        });

    } catch (error) {
        console.error('Execute planning run error:', error);
        // Best-effort: mark failed
        try {
            await planningService.updateRun(req.supabase, id, { status: 'failed', error: error.message });
        } catch (_) {}
        res.status(500).json({ error: 'Failed to execute planning run', details: error.message });
    }
};

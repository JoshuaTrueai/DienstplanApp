/**
 * Planning Runs Controller
 * /api/planning-runs
 */

import * as planningRunsService from '../services/planningRuns.service.js';
import { generatePlan }         from '../services/planner.service.js';

// GET /api/planning-runs
export const listRuns = async (req, res) => {
    try {
        const data = await planningRunsService.listRuns(req.supabase);
        res.status(200).json({ data });
    } catch (error) {
        console.error('List planning runs error:', error);
        res.status(500).json({ error: 'Failed to fetch planning runs', details: error.message });
    }
};

// GET /api/planning-runs/:id
export const getRun = async (req, res) => {
    try {
        const data = await planningRunsService.getRun(req.supabase, req.params.id);
        res.status(200).json({ data });
    } catch (error) {
        console.error('Get planning run error:', error);
        if (error.code === 'PGRST116') return res.status(404).json({ error: 'Run not found' });
        res.status(500).json({ error: 'Failed to fetch planning run', details: error.message });
    }
};

// POST /api/planning-runs  — create queued run
export const createRun = async (req, res) => {
    try {
        const { prompt, date_from, date_to, preset_id } = req.body;

        if (!prompt || !date_from || !date_to) {
            return res.status(400).json({ error: 'prompt, date_from and date_to are required' });
        }
        if (date_from > date_to) {
            return res.status(400).json({ error: 'date_from must be before date_to' });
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

        const data = await planningRunsService.createRun(req.supabase, payload);
        res.status(201).json({ data, message: 'Planning run queued' });
    } catch (error) {
        console.error('Create planning run error:', error);
        res.status(500).json({ error: 'Failed to create planning run', details: error.message });
    }
};

// POST /api/planning-runs/:id/execute
export const executeRun = async (req, res) => {
    const { id }   = req.params;
    const org_id   = req.user.organization_id;

    try {
        // 1. Load run (RLS verifies it belongs to org)
        const run = await planningRunsService.getRun(req.supabase, id);

        if (run.status === 'running') {
            return res.status(409).json({ error: 'Run is already in progress' });
        }
        if (run.status === 'done') {
            // Idempotent: return existing result
            return res.status(200).json({ data: run, message: 'Run already completed (returning cached result)' });
        }

        // 2. Mark as running
        await planningRunsService.updateRun(req.supabase, id, { status: 'running', error: null });

        // 3. Generate plan (deterministic stub — no external API call)
        const plan = await generatePlan(req.supabase, {
            organization_id: org_id,
            date_from:       run.date_from,
            date_to:         run.date_to,
            prompt:          run.prompt,
        });

        // 4. Insert new shifts — skip existing (no unique constraint needed, checked in service)
        const createdShifts = [];
        for (const shiftData of plan.shifts) {
            const { data, error } = await req.supabase
                .from('shifts')
                .insert([{ ...shiftData, organization_id: org_id }])
                .select('id, shift_date, title')
                .single();

            if (error) {
                // 23505 = unique violation — shift already exists, safe to skip
                if (error.code !== '23505') {
                    console.error('Shift insert error:', error.code, error.message, shiftData.shift_date);
                }
            } else {
                createdShifts.push(data);
            }
        }

        // Build ref map: "YYYY-MM-DD|title" → shift.id
        const shiftRefMap = {};
        createdShifts.forEach(s => { shiftRefMap[`${s.shift_date}|${s.title}`] = s.id; });

        // 5. Resolve assignment plan to real shift IDs (only newly created shifts)
        const resolvedAssignments = plan.assignments
            .map(a => ({
                shift_id:        shiftRefMap[a.shift_ref],
                employee_id:     a.employee_id,
                status:          a.status,
                organization_id: org_id,
            }))
            .filter(a => a.shift_id);  // drop any whose shift wasn't created this run

        // 6. Dedup: skip assignments that already exist for the new shifts
        let existingAssignKeys = new Set();
        if (createdShifts.length > 0) {
            const newShiftIds = createdShifts.map(s => s.id);
            const { data: existingA } = await req.supabase
                .from('shift_assignments')
                .select('shift_id, employee_id')
                .in('shift_id', newShiftIds);
            (existingA || []).forEach(a => existingAssignKeys.add(`${a.shift_id}|${a.employee_id}`));
        }

        const createdAssignments = [];
        for (const aData of resolvedAssignments) {
            const key = `${aData.shift_id}|${aData.employee_id}`;
            if (existingAssignKeys.has(key)) continue;

            const { data, error } = await req.supabase
                .from('shift_assignments')
                .insert([aData])
                .select('id')
                .single();

            if (error) {
                if (error.code !== '23505') {
                    console.error('Assignment insert error:', error.code, error.message);
                }
            } else {
                createdAssignments.push(data);
                existingAssignKeys.add(key);
            }
        }

        // 7. Persist result and mark done
        const result_json = {
            shifts_created:      createdShifts.length,
            assignments_created: createdAssignments.length,
            shift_ids:           createdShifts.map(s => s.id),
        };

        await planningRunsService.updateRun(req.supabase, id, {
            status:      'done',
            result_json,
            explanation: plan.explanation,
        });

        const updated = await planningRunsService.getRun(req.supabase, id);

        res.status(200).json({
            data:    updated,
            message: `Plan applied: ${createdShifts.length} shift(s) and ${createdAssignments.length} assignment(s) created`,
        });

    } catch (error) {
        console.error('Execute planning run error:', error);
        // Best-effort: mark run as failed
        try {
            await planningRunsService.updateRun(req.supabase, id, {
                status: 'failed',
                error:  error.message,
            });
        } catch (_) { /* ignore secondary error */ }

        res.status(500).json({ error: 'Failed to execute planning run', details: error.message });
    }
};

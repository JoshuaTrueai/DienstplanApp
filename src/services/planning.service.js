/**
 * Planning Service
 * Combines: planning_runs CRUD + planning_presets CRUD + deterministic V1 generator
 */

// ─────────────────────────────────────────────
// planning_presets
// ─────────────────────────────────────────────

export const listPresets = async (supabase) => {
    const { data, error } = await supabase
        .from('planning_presets')
        .select('id, name, constraints_json, is_default')
        .order('is_default', { ascending: false })
        .order('name');
    if (error) throw error;
    return data;
};

// ─────────────────────────────────────────────
// planning_runs CRUD
// ─────────────────────────────────────────────

export const createRun = async (supabase, payload) => {
    const { data, error } = await supabase
        .from('planning_runs')
        .insert([payload])
        .select()
        .single();
    if (error) throw error;
    return data;
};

export const listRuns = async (supabase) => {
    const { data, error } = await supabase
        .from('planning_runs')
        .select('id, status, prompt, date_from, date_to, explanation, error, created_at')
        .order('created_at', { ascending: false })
        .limit(30);
    if (error) throw error;
    return data;
};

export const getRun = async (supabase, id) => {
    const { data, error } = await supabase
        .from('planning_runs')
        .select('*')
        .eq('id', id)
        .single();
    if (error) throw error;
    return data;
};

export const updateRun = async (supabase, id, payload) => {
    const { data, error } = await supabase
        .from('planning_runs')
        .update({ ...payload, updated_at: new Date().toISOString() })
        .eq('id', id)
        .select()
        .single();
    if (error) throw error;
    return data;
};

// ─────────────────────────────────────────────
// Deterministic Plan Generator — V1
//
// No external LLM. For each day in range that has no "Default Shift":
//   → create one shift 10:00–18:00 required_employees=2
//   → assign first N active employees (alphabetical)
//
// Return shape is LLM-ready: swap this body for an AI call later.
// ─────────────────────────────────────────────

const DEFAULT_TITLE    = 'Default Shift';
const DEFAULT_START    = '10:00:00';
const DEFAULT_END      = '18:00:00';
const DEFAULT_REQUIRED = 2;

export async function generatePlan(supabase, { organization_id, date_from, date_to, prompt }) {

    // 1. Active employees, deterministic order
    const { data: employees, error: empErr } = await supabase
        .from('employees')
        .select('id, first_name, last_name')
        .eq('organization_id', organization_id)
        .eq('is_active', true)
        .order('first_name');
    if (empErr) throw empErr;

    // 2. Existing shifts in range (dedup)
    const { data: existingShifts, error: shiftErr } = await supabase
        .from('shifts')
        .select('shift_date, title, start_time, end_time')
        .eq('organization_id', organization_id)
        .gte('shift_date', date_from)
        .lte('shift_date', date_to);
    if (shiftErr) throw shiftErr;

    const existingKeys = new Set(
        (existingShifts || []).map(s =>
            `${s.shift_date}|${s.title}|${s.start_time.slice(0, 5)}|${s.end_time.slice(0, 5)}`
        )
    );

    // 3. Enumerate days
    const dates = [];
    const cur = new Date(date_from + 'T00:00:00');
    const end = new Date(date_to   + 'T00:00:00');
    while (cur <= end) {
        const y = cur.getFullYear();
        const m = String(cur.getMonth() + 1).padStart(2, '0');
        const d = String(cur.getDate()).padStart(2, '0');
        dates.push(`${y}-${m}-${d}`);
        cur.setDate(cur.getDate() + 1);
    }

    // 4. Shifts to create (skip existing)
    const shiftsToCreate = [];
    for (const date of dates) {
        const key = `${date}|${DEFAULT_TITLE}|${DEFAULT_START.slice(0, 5)}|${DEFAULT_END.slice(0, 5)}`;
        if (!existingKeys.has(key)) {
            shiftsToCreate.push({
                shift_date:         date,
                title:              DEFAULT_TITLE,
                start_time:         DEFAULT_START,
                end_time:           DEFAULT_END,
                required_employees: DEFAULT_REQUIRED,
            });
        }
    }

    // 5. Employee pool
    const pool = (employees || []).slice(0, DEFAULT_REQUIRED);

    // 6. Assignment plan — shift_ref resolved to real IDs after insert
    const assignments = [];
    for (const shift of shiftsToCreate) {
        for (const emp of pool) {
            assignments.push({
                shift_ref:   `${shift.shift_date}|${shift.title}`,
                employee_id: emp.id,
                status:      'assigned',
            });
        }
    }

    const skipped  = (existingShifts || []).length;
    const empNames = pool.length > 0
        ? pool.map(e => `${e.first_name} ${e.last_name}`).join(', ')
        : 'keine (keine aktiven Mitarbeiter gefunden)';

    const explanation =
        `[AI Planner V1 — Deterministisch]\n\n` +
        `Prompt: "${prompt}"\n\n` +
        `Zeitraum  : ${date_from} → ${date_to}  (${dates.length} Tag(e))\n` +
        `Neue Shifts: ${shiftsToCreate.length}  (${skipped} übersprungen — bereits vorhanden)\n` +
        `Mitarbeiter: ${pool.length} pro Shift — ${empNames}\n\n` +
        `Regel: Ein "${DEFAULT_TITLE}" ${DEFAULT_START.slice(0, 5)}–${DEFAULT_END.slice(0, 5)} ` +
        `pro Tag, bis zu ${DEFAULT_REQUIRED} aktive Mitarbeiter alphabetisch zugewiesen.\n\n` +
        `Hinweis: Ersetze generatePlan() in planning.service.js durch einen LLM-Call ` +
        `für KI-gestützte Planung.`;

    return { date_from, date_to, shifts: shiftsToCreate, assignments, explanation };
}

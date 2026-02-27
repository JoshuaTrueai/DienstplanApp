/**
 * Planner Service — Deterministic V1
 *
 * No external LLM. Reads employees + existing shifts and generates a simple
 * daily plan: one "Default Shift" 10:00–18:00 per day, assigned to the first
 * N active employees. Duplicate shifts (same org+date+title+start+end) are
 * skipped so re-runs are safe.
 *
 * Interface is designed for a real LLM swap-in later — just replace this
 * function body with an OpenAI/Anthropic call and return the same shape.
 */

const DEFAULT_TITLE    = 'Default Shift';
const DEFAULT_START    = '10:00:00';
const DEFAULT_END      = '18:00:00';
const DEFAULT_REQUIRED = 2;

/**
 * @param {object} supabase  - user-scoped Supabase client (RLS active)
 * @param {object} opts
 * @param {string} opts.organization_id
 * @param {string} opts.date_from  YYYY-MM-DD
 * @param {string} opts.date_to    YYYY-MM-DD
 * @param {string} opts.prompt
 * @returns {{ date_from, date_to, shifts[], assignments[], explanation }}
 */
export async function generatePlan(supabase, { organization_id, date_from, date_to, prompt }) {

    // 1. Active employees — ordered so result is deterministic
    const { data: employees, error: empErr } = await supabase
        .from('employees')
        .select('id, first_name, last_name, position')
        .eq('organization_id', organization_id)
        .eq('is_active', true)
        .order('first_name');
    if (empErr) throw empErr;

    // 2. Existing shifts in range (for duplicate detection)
    const { data: existingShifts, error: shiftErr } = await supabase
        .from('shifts')
        .select('shift_date, title, start_time, end_time')
        .eq('organization_id', organization_id)
        .gte('shift_date', date_from)
        .lte('shift_date', date_to);
    if (shiftErr) throw shiftErr;

    // Build dedup key: "date|title|HH:MM|HH:MM"
    const existingKeys = new Set(
        (existingShifts || []).map(s =>
            `${s.shift_date}|${s.title}|${s.start_time.slice(0, 5)}|${s.end_time.slice(0, 5)}`
        )
    );

    // 3. Enumerate every day in range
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

    // 4. Build list of new shifts to create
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

    // 5. Pick up to DEFAULT_REQUIRED employees (first alphabetically)
    const pool = (employees || []).slice(0, DEFAULT_REQUIRED);

    // 6. Build assignment plan — uses shift_ref "date|title" resolved after insert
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
        : 'none — no active employees found';

    const explanation =
        `[AI Planner V1 — Deterministic Stub]\n\n` +
        `Prompt: "${prompt}"\n\n` +
        `Date range : ${date_from} → ${date_to}  (${dates.length} day(s))\n` +
        `New shifts  : ${shiftsToCreate.length}  (${skipped} already existed — skipped)\n` +
        `Employees   : ${pool.length} assigned per shift — ${empNames}\n\n` +
        `Rule applied: One "${DEFAULT_TITLE}" ` +
        `${DEFAULT_START.slice(0, 5)}–${DEFAULT_END.slice(0, 5)} per day, ` +
        `up to ${DEFAULT_REQUIRED} active employees in alphabetical order.\n\n` +
        `Note: Replace this stub with a real LLM call in planner.service.js to ` +
        `enable prompt-driven scheduling.`;

    return { date_from, date_to, shifts: shiftsToCreate, assignments, explanation };
}

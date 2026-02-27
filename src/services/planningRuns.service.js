/**
 * Planning Runs Service
 * CRUD for planning_runs table
 */

export const createRun = async (supabase, payload) => {
    const { data, error } = await supabase
        .from('planning_runs')
        .insert([payload])
        .select()
        .single();
    if (error) throw error;
    return data;
};

export const listRuns = async (supabase, limit = 30) => {
    const { data, error } = await supabase
        .from('planning_runs')
        .select('id, status, prompt, date_from, date_to, explanation, error, created_at')
        .order('created_at', { ascending: false })
        .limit(limit);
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

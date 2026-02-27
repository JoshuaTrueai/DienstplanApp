/**
 * Shift Metrics Service
 * Database operations for shift_metrics table
 */

export const getShiftMetrics = async (supabase, filters = {}) => {
  let query = supabase
    .from('shift_metrics')
    .select('*, shifts:shift_id(title, shift_date, start_time, end_time)')
    .order('created_at', { ascending: false });

  if (filters.shift_id) {
    query = query.eq('shift_id', filters.shift_id);
  }

  const { data, error } = await query;
  if (error) throw error;
  return data;
};

/**
 * Upsert shift metric — inserts or updates based on unique shift_id.
 * Caller must include organization_id in payload.
 */
export const upsertShiftMetric = async (supabase, payload) => {
  const { data, error } = await supabase
    .from('shift_metrics')
    .upsert([payload], { onConflict: 'shift_id' })
    .select('*, shifts:shift_id(title, shift_date)')
    .single();

  if (error) throw error;
  return data;
};

export const updateShiftMetric = async (supabase, id, payload) => {
  const { data, error } = await supabase
    .from('shift_metrics')
    .update(payload)
    .eq('id', id)
    .select()
    .single();

  if (error) throw error;
  return data;
};

export const deleteShiftMetric = async (supabase, id) => {
  const { error } = await supabase
    .from('shift_metrics')
    .delete()
    .eq('id', id);

  if (error) throw error;
  return { success: true };
};

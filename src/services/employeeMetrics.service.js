/**
 * Employee Shift Metrics Service
 * Database operations for employee_shift_metrics table
 */

export const getEmployeeMetrics = async (supabase, filters = {}) => {
  let query = supabase
    .from('employee_shift_metrics')
    .select('*, employees:employee_id(id, first_name, last_name), shifts:shift_id(title, shift_date)')
    .order('created_at', { ascending: false });

  if (filters.shift_id)    query = query.eq('shift_id',    filters.shift_id);
  if (filters.employee_id) query = query.eq('employee_id', filters.employee_id);

  const { data, error } = await query;
  if (error) throw error;
  return data;
};

/**
 * Upsert employee shift metric — inserts or updates based on unique (shift_id, employee_id).
 */
export const upsertEmployeeMetric = async (supabase, payload) => {
  const { data, error } = await supabase
    .from('employee_shift_metrics')
    .upsert([payload], { onConflict: 'shift_id,employee_id' })
    .select()
    .single();

  if (error) throw error;
  return data;
};

export const updateEmployeeMetric = async (supabase, id, payload) => {
  const { data, error } = await supabase
    .from('employee_shift_metrics')
    .update(payload)
    .eq('id', id)
    .select()
    .single();

  if (error) throw error;
  return data;
};

export const deleteEmployeeMetric = async (supabase, id) => {
  const { error } = await supabase
    .from('employee_shift_metrics')
    .delete()
    .eq('id', id);

  if (error) throw error;
  return { success: true };
};

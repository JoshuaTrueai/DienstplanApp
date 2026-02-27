/**
 * Shifts Service
 * Database operations for shifts table
 */

/**
 * Get all shifts (filtered by organization via RLS)
 * @param {Object} supabase - Supabase client with user's token
 * @param {Object} filters - { from: '2025-01-01', to: '2025-12-31' }
 */
export const getShifts = async (supabase, filters = {}) => {
  let query = supabase
    .from('shifts')
    .select('*')
    .order('shift_date', { ascending: true });

  // Filter by date range
  if (filters.from) {
    query = query.gte('shift_date', filters.from);
  }
  if (filters.to) {
    query = query.lte('shift_date', filters.to);
  }

  // Filter nach Schedule-Version
  if (filters.schedule_version_id) {
    query = query.eq('schedule_version_id', filters.schedule_version_id);
  }

  const { data, error } = await query;

  if (error) throw error;
  return data;
};

/**
 * Get single shift by ID
 * @param {Object} supabase - Supabase client
 * @param {String} id - Shift UUID
 */
export const getShiftById = async (supabase, id) => {
  const { data, error } = await supabase
    .from('shifts')
    .select('*')
    .eq('id', id)
    .single();

  if (error) throw error;
  return data;
};

/**
 * Create new shift
 * @param {Object} supabase - Supabase client
 * @param {Object} payload - Shift data
 */
export const createShift = async (supabase, payload) => {
  const { data, error } = await supabase
    .from('shifts')
    .insert([payload])
    .select()
    .single();

  if (error) throw error;
  return data;
};

/**
 * Update shift
 * @param {Object} supabase - Supabase client
 * @param {String} id - Shift UUID
 * @param {Object} payload - Updated fields
 */
export const updateShift = async (supabase, id, payload) => {
  const { data, error } = await supabase
    .from('shifts')
    .update(payload)
    .eq('id', id)
    .select()
    .single();

  if (error) throw error;
  return data;
};

/**
 * Delete shift (hard delete - cascades to assignments)
 * @param {Object} supabase - Supabase client
 * @param {String} id - Shift UUID
 */
export const deleteShift = async (supabase, id) => {
  const { error } = await supabase
    .from('shifts')
    .delete()
    .eq('id', id);

  if (error) throw error;
  return { success: true };
};

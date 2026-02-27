/**
 * Shift Assignments Service
 * Database operations for shift_assignments table
 */

/**
 * Get all shift assignments (filtered by organization via RLS)
 * @param {Object} supabase - Supabase client with user's token
 * @param {Object} filters - { shift_id, employee_id, status, shift_ids }
 */
export const getAssignments = async (supabase, filters = {}) => {
  let query = supabase
    .from('shift_assignments')
    .select(`
      *,
      shifts:shift_id (title, shift_date, start_time, end_time),
      employees:employee_id (first_name, last_name, position)
    `)
    .order('created_at', { ascending: false });

  // Filter by shift
  if (filters.shift_id) {
    query = query.eq('shift_id', filters.shift_id);
  }

  // Filter by employee
  if (filters.employee_id) {
    query = query.eq('employee_id', filters.employee_id);
  }

  // Filter by status
  if (filters.status) {
    query = query.eq('status', filters.status);
  }

  // Filter by shift IDs array (used for date-range schedule view)
  if (filters.shift_ids && filters.shift_ids.length > 0) {
    query = query.in('shift_id', filters.shift_ids);
  }

  const { data, error } = await query;

  if (error) throw error;
  return data;
};

/**
 * Get assignments for a date range — single efficient call for the Schedule view.
 * Step 1: resolve shift IDs in range (respects RLS via user token).
 * Step 2: fetch assignments with employee names for those shift IDs.
 * @param {Object} supabase - Supabase client with user's token
 * @param {String} from - YYYY-MM-DD
 * @param {String} to   - YYYY-MM-DD
 * @param {String|null} scheduleVersionId - optional Version-Filter
 */
export const getAssignmentsInRange = async (supabase, from, to, scheduleVersionId = null) => {
  // Step 1: shift IDs in date range (RLS filters to org automatically)
  let shiftQuery = supabase
    .from('shifts')
    .select('id')
    .gte('shift_date', from)
    .lte('shift_date', to);

  if (scheduleVersionId) {
    shiftQuery = shiftQuery.eq('schedule_version_id', scheduleVersionId);
  }

  const { data: shifts, error: shiftsError } = await shiftQuery;

  if (shiftsError) throw shiftsError;
  if (!shifts || shifts.length === 0) return [];

  const shiftIds = shifts.map(s => s.id);

  // Step 2: assignments for those shifts, with employee name data
  const { data, error } = await supabase
    .from('shift_assignments')
    .select('id, shift_id, status, notes, confirmed_at, employees:employee_id(id, first_name, last_name)')
    .in('shift_id', shiftIds);

  if (error) throw error;
  return data;
};

/**
 * Get single assignment by ID
 * @param {Object} supabase - Supabase client
 * @param {String} id - Assignment UUID
 */
export const getAssignmentById = async (supabase, id) => {
  const { data, error } = await supabase
    .from('shift_assignments')
    .select(`
      *,
      shifts:shift_id (title, shift_date, start_time, end_time),
      employees:employee_id (first_name, last_name, position)
    `)
    .eq('id', id)
    .single();

  if (error) throw error;
  return data;
};

/**
 * Create new assignment
 * @param {Object} supabase - Supabase client
 * @param {Object} payload - Assignment data
 */
export const createAssignment = async (supabase, payload) => {
  const { data, error } = await supabase
    .from('shift_assignments')
    .insert([payload])
    .select()
    .single();

  if (error) throw error;
  return data;
};

/**
 * Update assignment
 * @param {Object} supabase - Supabase client
 * @param {String} id - Assignment UUID
 * @param {Object} payload - Updated fields
 */
export const updateAssignment = async (supabase, id, payload) => {
  const { data, error } = await supabase
    .from('shift_assignments')
    .update(payload)
    .eq('id', id)
    .select()
    .single();

  if (error) throw error;
  return data;
};

/**
 * Delete assignment
 * @param {Object} supabase - Supabase client
 * @param {String} id - Assignment UUID
 */
export const deleteAssignment = async (supabase, id) => {
  const { error } = await supabase
    .from('shift_assignments')
    .delete()
    .eq('id', id);

  if (error) throw error;
  return { success: true };
};

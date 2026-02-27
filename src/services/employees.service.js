/**
 * Employees Service
 * Database operations for employees table
 */

/**
 * Get all employees (filtered by organization via RLS)
 * @param {Object} supabase - Supabase client with user's token
 * @param {Object} filters - { is_active: true }
 */
export const getEmployees = async (supabase, filters = {}) => {
  let query = supabase
    .from('employees')
    .select('*')
    .order('last_name', { ascending: true });

  // Filter by active status
  if (filters.is_active !== undefined) {
    query = query.eq('is_active', filters.is_active);
  }

  const { data, error } = await query;

  if (error) throw error;
  return data;
};

/**
 * Get single employee by ID
 * @param {Object} supabase - Supabase client
 * @param {String} id - Employee UUID
 */
export const getEmployeeById = async (supabase, id) => {
  const { data, error } = await supabase
    .from('employees')
    .select('*')
    .eq('id', id)
    .single();

  if (error) throw error;
  return data;
};

/**
 * Create new employee
 * @param {Object} supabase - Supabase client
 * @param {Object} payload - Employee data
 */
export const createEmployee = async (supabase, payload) => {
  const { data, error } = await supabase
    .from('employees')
    .insert([payload])
    .select()
    .single();

  if (error) throw error;
  return data;
};

/**
 * Update employee
 * @param {Object} supabase - Supabase client
 * @param {String} id - Employee UUID
 * @param {Object} payload - Updated fields
 */
export const updateEmployee = async (supabase, id, payload) => {
  const { data, error } = await supabase
    .from('employees')
    .update(payload)
    .eq('id', id)
    .select()
    .single();

  if (error) throw error;
  return data;
};

/**
 * Deactivate employee (soft delete)
 * @param {Object} supabase - Supabase client
 * @param {String} id - Employee UUID
 */
export const deactivateEmployee = async (supabase, id) => {
  const { data, error } = await supabase
    .from('employees')
    .update({ is_active: false })
    .eq('id', id)
    .select()
    .single();

  if (error) throw error;
  return data;
};

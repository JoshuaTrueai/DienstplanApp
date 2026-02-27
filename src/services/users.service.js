/**
 * Users Service
 * Database operations for users table
 */

/**
 * Get all users in organization (filtered by RLS)
 * @param {Object} supabase - Supabase client with user's token
 */
export const getUsers = async (supabase) => {
  const { data, error } = await supabase
    .from('users')
    .select('id, email, role, is_active, created_at')
    .order('created_at', { ascending: false });

  if (error) throw error;
  return data;
};

/**
 * Update user role
 * @param {Object} supabase - Supabase client
 * @param {String} id - User UUID
 * @param {String} role - 'admin' | 'manager' | 'employee'
 */
export const updateUserRole = async (supabase, id, role) => {
  const { data, error } = await supabase
    .from('users')
    .update({ role })
    .eq('id', id)
    .select()
    .single();

  if (error) throw error;
  return data;
};

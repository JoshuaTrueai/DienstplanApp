/**
 * Schedules Service
 * Database operations for schedule_versions table
 */

/**
 * List all schedule versions for the organization (neueste zuerst)
 * @param {Object} supabase - Supabase client with user's token
 */
export const listSchedules = async (supabase) => {
  const { data, error } = await supabase
    .from('schedule_versions')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) throw error;
  return data;
};

/**
 * Get single schedule version
 * @param {Object} supabase - Supabase client
 * @param {String} id - UUID
 */
export const getSchedule = async (supabase, id) => {
  const { data, error } = await supabase
    .from('schedule_versions')
    .select('*')
    .eq('id', id)
    .single();

  if (error) throw error;
  return data;
};

/**
 * Get schedule version including all its shifts
 * @param {Object} supabase - Supabase client
 * @param {String} id - UUID
 */
export const getScheduleWithShifts = async (supabase, id) => {
  const { data: schedule, error } = await supabase
    .from('schedule_versions')
    .select('*')
    .eq('id', id)
    .single();

  if (error) throw error;

  const { data: shifts, error: shiftError } = await supabase
    .from('shifts')
    .select('*')
    .eq('schedule_version_id', id)
    .order('shift_date', { ascending: true });

  if (shiftError) throw shiftError;

  return { ...schedule, shifts: shifts || [] };
};

/**
 * Create a new draft schedule version
 * @param {Object} supabase - Supabase client
 * @param {Object} params
 */
export const createDraft = async (supabase, { organization_id, date_from, date_to, name, created_by }) => {
  const { data, error } = await supabase
    .from('schedule_versions')
    .insert([{
      organization_id,
      date_from,
      date_to,
      name: name || null,
      status: 'draft',
      created_by,
    }])
    .select()
    .single();

  if (error) throw error;
  return data;
};

/**
 * Publish a draft → status becomes 'published'
 * @param {Object} supabase - Supabase client
 * @param {String} id - UUID
 * @param {String} published_by - User UUID
 */
export const publishSchedule = async (supabase, id, published_by) => {
  const { data, error } = await supabase
    .from('schedule_versions')
    .update({
      status: 'published',
      published_by,
      published_at: new Date().toISOString(),
    })
    .eq('id', id)
    .select()
    .single();

  if (error) throw error;
  return data;
};

/**
 * Archive a schedule version → status becomes 'archived'
 * @param {Object} supabase - Supabase client
 * @param {String} id - UUID
 */
export const archiveSchedule = async (supabase, id) => {
  const { data, error } = await supabase
    .from('schedule_versions')
    .update({ status: 'archived' })
    .eq('id', id)
    .select()
    .single();

  if (error) throw error;
  return data;
};

/**
 * Update a draft (name oder Datumsbereich anpassen)
 * @param {Object} supabase - Supabase client
 * @param {String} id - UUID
 * @param {Object} payload - Felder zum Aktualisieren
 */
export const updateSchedule = async (supabase, id, payload) => {
  const { data, error } = await supabase
    .from('schedule_versions')
    .update(payload)
    .eq('id', id)
    .select()
    .single();

  if (error) throw error;
  return data;
};

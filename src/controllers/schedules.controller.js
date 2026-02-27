/**
 * Schedules Controller
 * Request handlers für /api/schedules Endpunkte
 */

import * as schedulesService from '../services/schedules.service.js';

/**
 * GET /api/schedules
 * Liste aller Schedule-Versionen der Organisation
 */
export const listSchedules = async (req, res) => {
  try {
    const data = await schedulesService.listSchedules(req.supabase);
    res.status(200).json({ data });
  } catch (error) {
    console.error('List schedules error:', error);
    res.status(500).json({ error: 'Failed to fetch schedules' });
  }
};

/**
 * GET /api/schedules/:id
 * Einzelne Schedule-Version, optional mit Shifts (?shifts=true)
 */
export const getSchedule = async (req, res) => {
  try {
    const { id } = req.params;
    const withShifts = req.query.shifts === 'true';

    const data = withShifts
      ? await schedulesService.getScheduleWithShifts(req.supabase, id)
      : await schedulesService.getSchedule(req.supabase, id);

    res.status(200).json({ data });
  } catch (error) {
    console.error('Get schedule error:', error);
    if (error.code === 'PGRST116') {
      return res.status(404).json({ error: 'Schedule not found' });
    }
    res.status(500).json({ error: 'Failed to fetch schedule' });
  }
};

/**
 * POST /api/schedules/draft
 * Neuen Entwurf anlegen — nur Admin/Manager
 */
export const createDraft = async (req, res) => {
  try {
    const { date_from, date_to, name } = req.body;

    if (!date_from || !date_to) {
      return res.status(400).json({ error: 'date_from und date_to sind erforderlich' });
    }

    if (date_to < date_from) {
      return res.status(400).json({ error: 'date_to muss >= date_from sein' });
    }

    const data = await schedulesService.createDraft(req.supabase, {
      organization_id: req.user.organization_id,
      date_from,
      date_to,
      name: name || null,
      created_by: req.user.id,
    });

    res.status(201).json({ data, message: 'Entwurf erstellt' });
  } catch (error) {
    console.error('Create draft error:', error);
    res.status(500).json({ error: 'Failed to create draft' });
  }
};

/**
 * POST /api/schedules/:id/publish
 * Entwurf veröffentlichen — nur Admin/Manager
 */
export const publishSchedule = async (req, res) => {
  try {
    const { id } = req.params;

    // Status prüfen
    const schedule = await schedulesService.getSchedule(req.supabase, id);
    if (schedule.status !== 'draft') {
      return res.status(400).json({
        error: `Kann nicht veröffentlicht werden: aktueller Status ist '${schedule.status}'`
      });
    }

    const data = await schedulesService.publishSchedule(req.supabase, id, req.user.id);
    res.status(200).json({ data, message: 'Dienstplan veröffentlicht' });
  } catch (error) {
    console.error('Publish schedule error:', error);
    if (error.code === 'PGRST116') {
      return res.status(404).json({ error: 'Schedule not found' });
    }
    res.status(500).json({ error: 'Failed to publish schedule' });
  }
};

/**
 * POST /api/schedules/:id/archive
 * Dienstplan archivieren — nur Admin/Manager
 */
export const archiveSchedule = async (req, res) => {
  try {
    const { id } = req.params;

    const schedule = await schedulesService.getSchedule(req.supabase, id);
    if (schedule.status === 'archived') {
      return res.status(400).json({ error: 'Dienstplan ist bereits archiviert' });
    }

    const data = await schedulesService.archiveSchedule(req.supabase, id);
    res.status(200).json({ data, message: 'Dienstplan archiviert' });
  } catch (error) {
    console.error('Archive schedule error:', error);
    if (error.code === 'PGRST116') {
      return res.status(404).json({ error: 'Schedule not found' });
    }
    res.status(500).json({ error: 'Failed to archive schedule' });
  }
};

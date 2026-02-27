/**
 * Shifts Controller
 * Request handlers for /api/shifts endpoints
 */

import * as shiftsService from '../services/shifts.service.js';

/**
 * GET /api/shifts
 * Get all shifts (filtered by organization via RLS)
 * Query params: from, to (date filters)
 */
export const getShifts = async (req, res) => {
  try {
    const filters = {};

    // Optional date filters
    if (req.query.from) {
      filters.from = req.query.from;
    }
    if (req.query.to) {
      filters.to = req.query.to;
    }

    // Optional Version-Filter
    if (req.query.schedule_version_id) {
      filters.schedule_version_id = req.query.schedule_version_id;
    }

    const data = await shiftsService.getShifts(req.supabase, filters);

    res.status(200).json({ data });

  } catch (error) {
    console.error('Get shifts error:', error);
    res.status(500).json({
      error: 'Failed to fetch shifts'
    });
  }
};

/**
 * GET /api/shifts/:id
 * Get single shift by ID
 */
export const getShiftById = async (req, res) => {
  try {
    const { id } = req.params;

    const data = await shiftsService.getShiftById(req.supabase, id);

    res.status(200).json({ data });

  } catch (error) {
    console.error('Get shift error:', error);

    if (error.code === 'PGRST116') {
      return res.status(404).json({
        error: 'Shift not found'
      });
    }

    res.status(500).json({
      error: 'Failed to fetch shift'
    });
  }
};

/**
 * POST /api/shifts
 * Create new shift
 * Only admin and manager can create
 */
export const createShift = async (req, res) => {
  try {
    console.log('SHIFT BODY <=', req.body);

    const raw = req.body;

    // Validation
    if (!raw.title || !raw.shift_date || !raw.start_time || !raw.end_time) {
      return res.status(400).json({
        error: 'Title, shift_date, start_time, and end_time are required'
      });
    }

    // Normalize payload — never trust client for org/user fields
    const payload = {
      title: String(raw.title).trim(),
      shift_date: String(raw.shift_date).trim(),
      start_time: String(raw.start_time).trim().length === 5 ? raw.start_time + ':00' : String(raw.start_time).trim(),
      end_time: String(raw.end_time).trim().length === 5 ? raw.end_time + ':00' : String(raw.end_time).trim(),
      required_employees: raw.required_employees ? Number(raw.required_employees) : 1,
      organization_id: req.user.organization_id,
      created_by: req.user.id,
    };

    if (raw.description) payload.description = String(raw.description).trim();
    if (raw.position_required) payload.position_required = String(raw.position_required).trim();
    if (raw.schedule_version_id) payload.schedule_version_id = String(raw.schedule_version_id).trim();

    console.log('SHIFT PAYLOAD NORMALIZED =>', payload);

    const data = await shiftsService.createShift(req.supabase, payload);

    res.status(201).json({
      data,
      message: 'Shift created successfully'
    });

  } catch (error) {
    console.error('SUPABASE SHIFT INSERT ERROR =>', error);
    res.status(500).json({
      error: 'Failed to create shift',
      details: error.message,
      code: error.code
    });
  }
};

/**
 * PUT /api/shifts/:id
 * Update shift
 * Only admin and manager can update
 */
export const updateShift = async (req, res) => {
  try {
    const { id } = req.params;
    const payload = req.body;

    // Remove fields that should not be updated
    delete payload.organization_id;
    delete payload.id;
    delete payload.created_at;
    delete payload.created_by;

    if (Object.keys(payload).length === 0) {
      return res.status(400).json({
        error: 'No valid fields to update'
      });
    }

    const data = await shiftsService.updateShift(req.supabase, id, payload);

    res.status(200).json({
      data,
      message: 'Shift updated successfully'
    });

  } catch (error) {
    console.error('Update shift error:', error);

    if (error.code === 'PGRST116') {
      return res.status(404).json({
        error: 'Shift not found'
      });
    }

    res.status(500).json({
      error: 'Failed to update shift'
    });
  }
};

/**
 * DELETE /api/shifts/:id
 * Delete shift (hard delete - cascades to assignments)
 * Only admin and manager can delete
 */
export const deleteShift = async (req, res) => {
  try {
    const { id } = req.params;

    await shiftsService.deleteShift(req.supabase, id);

    res.status(200).json({
      message: 'Shift deleted successfully'
    });

  } catch (error) {
    console.error('Delete shift error:', error);

    if (error.code === 'PGRST116') {
      return res.status(404).json({
        error: 'Shift not found'
      });
    }

    res.status(500).json({
      error: 'Failed to delete shift'
    });
  }
};

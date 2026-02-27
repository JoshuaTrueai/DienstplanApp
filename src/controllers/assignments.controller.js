/**
 * Shift Assignments Controller
 * Request handlers for /api/assignments endpoints
 */

import * as assignmentsService from '../services/assignments.service.js';
import * as shiftsService from '../services/shifts.service.js';

/**
 * GET /api/assignments
 * Get all assignments (filtered by organization via RLS)
 * Query params: shift_id, employee_id, status
 */
export const getAssignments = async (req, res) => {
  try {
    const filters = {};

    // Optional filters
    if (req.query.shift_id) {
      filters.shift_id = req.query.shift_id;
    }
    if (req.query.employee_id) {
      filters.employee_id = req.query.employee_id;
    }
    if (req.query.status) {
      filters.status = req.query.status;
    }

    // Date range filter: resolve to shift IDs
    if (req.query.from || req.query.to) {
      const shifts = await shiftsService.getShifts(req.supabase, {
        from: req.query.from,
        to: req.query.to
      });
      const shiftIds = shifts.map(s => s.id);
      if (shiftIds.length === 0) {
        return res.status(200).json({ data: [] });
      }
      filters.shift_ids = shiftIds;
    }

    const data = await assignmentsService.getAssignments(req.supabase, filters);

    res.status(200).json({ data });

  } catch (error) {
    console.error('Get assignments error:', error);
    res.status(500).json({
      error: 'Failed to fetch assignments'
    });
  }
};

/**
 * GET /api/assignments/range?from=YYYY-MM-DD&to=YYYY-MM-DD
 * Get assignments for a date range with employee names — used by Schedule view.
 * Efficient: 2 DB calls max, no N+1.
 */
export const getAssignmentsInRange = async (req, res) => {
  try {
    const { from, to, schedule_version_id } = req.query;

    if (!from || !to) {
      return res.status(400).json({
        error: 'from and to query params are required (YYYY-MM-DD)'
      });
    }

    const data = await assignmentsService.getAssignmentsInRange(
      req.supabase, from, to, schedule_version_id || null
    );

    res.status(200).json({ data });

  } catch (error) {
    console.error('Get assignments in range error:', error);
    res.status(500).json({
      error: 'Failed to fetch assignments for range'
    });
  }
};

/**
 * GET /api/assignments/:id
 * Get single assignment by ID
 */
export const getAssignmentById = async (req, res) => {
  try {
    const { id } = req.params;

    const data = await assignmentsService.getAssignmentById(req.supabase, id);

    res.status(200).json({ data });

  } catch (error) {
    console.error('Get assignment error:', error);

    if (error.code === 'PGRST116') {
      return res.status(404).json({
        error: 'Assignment not found'
      });
    }

    res.status(500).json({
      error: 'Failed to fetch assignment'
    });
  }
};

/**
 * POST /api/assignments
 * Create new assignment
 * Only admin and manager can create
 */
export const createAssignment = async (req, res) => {
  try {
    const payload = req.body;

    // Validation
    if (!payload.shift_id || !payload.employee_id) {
      return res.status(400).json({
        error: 'shift_id and employee_id are required'
      });
    }

    // Auto-set organization_id and assigned_by
    payload.organization_id = req.user.organization_id;
    payload.assigned_by = req.user.id;

    // Default status
    if (!payload.status) {
      payload.status = 'assigned';
    }

    const data = await assignmentsService.createAssignment(req.supabase, payload);

    res.status(201).json({
      data,
      message: 'Assignment created successfully'
    });

  } catch (error) {
    console.error('Create assignment error:', error);

    // Handle unique constraint violation (duplicate assignment)
    if (error.code === '23505') {
      return res.status(409).json({
        error: 'Employee is already assigned to this shift'
      });
    }

    res.status(500).json({
      error: 'Failed to create assignment'
    });
  }
};

/**
 * PUT /api/assignments/:id
 * Update assignment
 * Admin/Manager: can update all fields except shift_id, employee_id
 * Employee: can ONLY update status, notes, confirmed_at
 */
export const updateAssignment = async (req, res) => {
  try {
    const { id } = req.params;
    let payload = req.body;

    // Validate status if provided
    const validStatuses = ['assigned', 'confirmed', 'declined', 'completed'];
    if (payload.status && !validStatuses.includes(payload.status)) {
      return res.status(400).json({
        error: `Invalid status. Allowed values: ${validStatuses.join(', ')}`
      });
    }

    // Role-based field restrictions
    if (req.user.role === 'employee') {
      // Employees can ONLY update these fields
      const allowedFields = ['status', 'notes', 'confirmed_at'];
      payload = Object.keys(payload)
        .filter(key => allowedFields.includes(key))
        .reduce((obj, key) => {
          obj[key] = payload[key];
          return obj;
        }, {});

      if (Object.keys(payload).length === 0) {
        return res.status(400).json({
          error: 'No valid fields to update. Employees can only update: status, notes, confirmed_at'
        });
      }
    } else {
      // Admin/Manager cannot change these
      delete payload.organization_id;
      delete payload.shift_id;
      delete payload.employee_id;
      delete payload.id;
      delete payload.created_at;

      if (Object.keys(payload).length === 0) {
        return res.status(400).json({
          error: 'No valid fields to update'
        });
      }
    }

    const data = await assignmentsService.updateAssignment(req.supabase, id, payload);

    res.status(200).json({
      data,
      message: 'Assignment updated successfully'
    });

  } catch (error) {
    console.error('Update assignment error:', error);

    if (error.code === 'PGRST116') {
      return res.status(404).json({
        error: 'Assignment not found'
      });
    }

    res.status(500).json({
      error: 'Failed to update assignment'
    });
  }
};

/**
 * DELETE /api/assignments/:id
 * Delete assignment
 * Only admin and manager can delete
 */
export const deleteAssignment = async (req, res) => {
  try {
    const { id } = req.params;

    await assignmentsService.deleteAssignment(req.supabase, id);

    res.status(200).json({
      message: 'Assignment deleted successfully'
    });

  } catch (error) {
    console.error('Delete assignment error:', error);

    if (error.code === 'PGRST116') {
      return res.status(404).json({
        error: 'Assignment not found'
      });
    }

    res.status(500).json({
      error: 'Failed to delete assignment'
    });
  }
};

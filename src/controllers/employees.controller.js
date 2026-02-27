/**
 * Employees Controller
 * Request handlers for /api/employees endpoints
 */

import * as employeesService from '../services/employees.service.js';

/**
 * GET /api/employees
 * Get all employees (filtered by organization via RLS)
 */
export const getEmployees = async (req, res) => {
  try {
    const filters = {};

    // Optional filter: is_active
    if (req.query.is_active !== undefined) {
      filters.is_active = req.query.is_active === 'true';
    }

    const data = await employeesService.getEmployees(req.supabase, filters);

    res.status(200).json({ data });

  } catch (error) {
    console.error('Get employees error:', error);
    res.status(500).json({
      error: 'Failed to fetch employees'
    });
  }
};

/**
 * GET /api/employees/:id
 * Get single employee by ID
 */
export const getEmployeeById = async (req, res) => {
  try {
    const { id } = req.params;

    const data = await employeesService.getEmployeeById(req.supabase, id);

    res.status(200).json({ data });

  } catch (error) {
    console.error('Get employee error:', error);

    if (error.code === 'PGRST116') {
      return res.status(404).json({
        error: 'Employee not found'
      });
    }

    res.status(500).json({
      error: 'Failed to fetch employee'
    });
  }
};

/**
 * POST /api/employees
 * Create new employee
 * Only admin and manager can create
 */
export const createEmployee = async (req, res) => {
  try {
    const payload = req.body;

    // Validation
    if (!payload.first_name || !payload.last_name) {
      return res.status(400).json({
        error: 'First name and last name are required'
      });
    }

    // Auto-set organization_id from authenticated user
    payload.organization_id = req.user.organization_id;

    const data = await employeesService.createEmployee(req.supabase, payload);

    res.status(201).json({
      data,
      message: 'Employee created successfully'
    });

  } catch (error) {
    console.error('Create employee error:', error);
    res.status(500).json({
      error: 'Failed to create employee'
    });
  }
};

/**
 * PUT /api/employees/:id
 * Update employee
 * Only admin and manager can update
 */
export const updateEmployee = async (req, res) => {
  try {
    const { id } = req.params;
    const payload = req.body;

    // Remove fields that should not be updated by user
    delete payload.organization_id;
    delete payload.id;
    delete payload.created_at;
    delete payload.user_id;
    delete payload.is_active;

    if (Object.keys(payload).length === 0) {
      return res.status(400).json({
        error: 'No valid fields to update'
      });
    }

    const data = await employeesService.updateEmployee(req.supabase, id, payload);

    res.status(200).json({
      data,
      message: 'Employee updated successfully'
    });

  } catch (error) {
    console.error('Update employee error:', error);

    if (error.code === 'PGRST116') {
      return res.status(404).json({
        error: 'Employee not found'
      });
    }

    res.status(500).json({
      error: 'Failed to update employee'
    });
  }
};

/**
 * DELETE /api/employees/:id
 * Deactivate employee (soft delete)
 * Only admin and manager can deactivate
 */
export const deleteEmployee = async (req, res) => {
  try {
    const { id } = req.params;

    const data = await employeesService.deactivateEmployee(req.supabase, id);

    res.status(200).json({
      data,
      message: 'Employee deactivated successfully'
    });

  } catch (error) {
    console.error('Delete employee error:', error);

    if (error.code === 'PGRST116') {
      return res.status(404).json({
        error: 'Employee not found'
      });
    }

    res.status(500).json({
      error: 'Failed to deactivate employee'
    });
  }
};

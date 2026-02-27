/**
 * Employee Shift Metrics Controller
 * /api/employee-metrics
 */

import * as employeeMetricsService from '../services/employeeMetrics.service.js';

export const getEmployeeMetrics = async (req, res) => {
  try {
    const filters = {};
    if (req.query.shift_id)    filters.shift_id    = req.query.shift_id;
    if (req.query.employee_id) filters.employee_id = req.query.employee_id;

    const data = await employeeMetricsService.getEmployeeMetrics(req.supabase, filters);
    res.status(200).json({ data });
  } catch (error) {
    console.error('Get employee metrics error:', error);
    res.status(500).json({ error: 'Failed to fetch employee metrics', details: error.message });
  }
};

export const upsertEmployeeMetric = async (req, res) => {
  try {
    const { shift_id, employee_id, revenue, notes } = req.body;

    if (!shift_id || !employee_id || revenue === undefined || revenue === null) {
      return res.status(400).json({ error: 'shift_id, employee_id and revenue are required' });
    }

    const payload = {
      shift_id,
      employee_id,
      revenue:         Number(revenue),
      organization_id: req.user.organization_id,
    };
    if (notes) payload.notes = String(notes).trim();

    const data = await employeeMetricsService.upsertEmployeeMetric(req.supabase, payload);
    res.status(200).json({ data, message: 'Employee metric saved' });
  } catch (error) {
    console.error('Upsert employee metric error:', error);
    res.status(500).json({ error: 'Failed to save employee metric', details: error.message, code: error.code });
  }
};

export const updateEmployeeMetric = async (req, res) => {
  try {
    const { id } = req.params;
    const payload = { ...req.body };

    delete payload.id;
    delete payload.organization_id;
    delete payload.shift_id;
    delete payload.employee_id;
    delete payload.created_at;

    if (payload.revenue !== undefined) payload.revenue = Number(payload.revenue);

    if (Object.keys(payload).length === 0) {
      return res.status(400).json({ error: 'No valid fields to update' });
    }

    const data = await employeeMetricsService.updateEmployeeMetric(req.supabase, id, payload);
    res.status(200).json({ data, message: 'Employee metric updated' });
  } catch (error) {
    console.error('Update employee metric error:', error);
    if (error.code === 'PGRST116') return res.status(404).json({ error: 'Employee metric not found' });
    res.status(500).json({ error: 'Failed to update employee metric', details: error.message });
  }
};

export const deleteEmployeeMetric = async (req, res) => {
  try {
    const { id } = req.params;
    await employeeMetricsService.deleteEmployeeMetric(req.supabase, id);
    res.status(200).json({ message: 'Employee metric deleted' });
  } catch (error) {
    console.error('Delete employee metric error:', error);
    if (error.code === 'PGRST116') return res.status(404).json({ error: 'Employee metric not found' });
    res.status(500).json({ error: 'Failed to delete employee metric', details: error.message });
  }
};

/**
 * Shift Metrics Controller
 * /api/shift-metrics
 */

import * as shiftMetricsService from '../services/shiftMetrics.service.js';

export const getShiftMetrics = async (req, res) => {
  try {
    const filters = {};
    if (req.query.shift_id) filters.shift_id = req.query.shift_id;

    const data = await shiftMetricsService.getShiftMetrics(req.supabase, filters);
    res.status(200).json({ data });
  } catch (error) {
    console.error('Get shift metrics error:', error);
    res.status(500).json({ error: 'Failed to fetch shift metrics', details: error.message });
  }
};

export const upsertShiftMetric = async (req, res) => {
  try {
    const { shift_id, revenue, guests, notes } = req.body;

    if (!shift_id || revenue === undefined || revenue === null) {
      return res.status(400).json({ error: 'shift_id and revenue are required' });
    }

    const payload = {
      shift_id,
      revenue:         Number(revenue),
      organization_id: req.user.organization_id,
    };
    if (guests !== undefined && guests !== null && guests !== '') payload.guests = Number(guests);
    if (notes)  payload.notes = String(notes).trim();

    const data = await shiftMetricsService.upsertShiftMetric(req.supabase, payload);
    res.status(200).json({ data, message: 'Shift metric saved' });
  } catch (error) {
    console.error('Upsert shift metric error:', error);
    res.status(500).json({ error: 'Failed to save shift metric', details: error.message, code: error.code });
  }
};

export const updateShiftMetric = async (req, res) => {
  try {
    const { id } = req.params;
    const payload = { ...req.body };

    delete payload.id;
    delete payload.organization_id;
    delete payload.shift_id;
    delete payload.created_at;

    if (payload.revenue !== undefined) payload.revenue = Number(payload.revenue);
    if (payload.guests  !== undefined) payload.guests  = Number(payload.guests);

    if (Object.keys(payload).length === 0) {
      return res.status(400).json({ error: 'No valid fields to update' });
    }

    const data = await shiftMetricsService.updateShiftMetric(req.supabase, id, payload);
    res.status(200).json({ data, message: 'Shift metric updated' });
  } catch (error) {
    console.error('Update shift metric error:', error);
    if (error.code === 'PGRST116') return res.status(404).json({ error: 'Shift metric not found' });
    res.status(500).json({ error: 'Failed to update shift metric', details: error.message });
  }
};

export const deleteShiftMetric = async (req, res) => {
  try {
    const { id } = req.params;
    await shiftMetricsService.deleteShiftMetric(req.supabase, id);
    res.status(200).json({ message: 'Shift metric deleted' });
  } catch (error) {
    console.error('Delete shift metric error:', error);
    if (error.code === 'PGRST116') return res.status(404).json({ error: 'Shift metric not found' });
    res.status(500).json({ error: 'Failed to delete shift metric', details: error.message });
  }
};

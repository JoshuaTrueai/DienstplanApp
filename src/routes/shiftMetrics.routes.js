/**
 * Shift Metrics Routes
 * /api/shift-metrics
 */

import express from 'express';
import { authenticate, requireRole } from '../middleware/auth.js';
import * as ctrl from '../controllers/shiftMetrics.controller.js';

const router = express.Router();
router.use(authenticate);

// GET  /api/shift-metrics?shift_id=...
router.get('/', ctrl.getShiftMetrics);

// POST /api/shift-metrics  (upsert — insert or update by shift_id uniqueness)
router.post('/', requireRole(['admin', 'manager']), ctrl.upsertShiftMetric);

// PUT  /api/shift-metrics/:id
router.put('/:id', requireRole(['admin', 'manager']), ctrl.updateShiftMetric);

// DELETE /api/shift-metrics/:id
router.delete('/:id', requireRole(['admin', 'manager']), ctrl.deleteShiftMetric);

export default router;

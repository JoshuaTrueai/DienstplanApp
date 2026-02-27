/**
 * Employee Metrics Routes
 * /api/employee-metrics
 */

import express from 'express';
import { authenticate, requireRole } from '../middleware/auth.js';
import * as ctrl from '../controllers/employeeMetrics.controller.js';

const router = express.Router();
router.use(authenticate);

// GET  /api/employee-metrics?shift_id=...&employee_id=...
router.get('/', ctrl.getEmployeeMetrics);

// POST /api/employee-metrics  (upsert)
router.post('/', requireRole(['admin', 'manager']), ctrl.upsertEmployeeMetric);

// PUT  /api/employee-metrics/:id
router.put('/:id', requireRole(['admin', 'manager']), ctrl.updateEmployeeMetric);

// DELETE /api/employee-metrics/:id
router.delete('/:id', requireRole(['admin', 'manager']), ctrl.deleteEmployeeMetric);

export default router;

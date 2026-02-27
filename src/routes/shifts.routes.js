/**
 * Shifts Routes
 * /api/shifts
 */

import express from 'express';
import { authenticate, requireRole } from '../middleware/auth.js';
import * as shiftsController from '../controllers/shifts.controller.js';

const router = express.Router();

// All routes require authentication
router.use(authenticate);

/**
 * GET /api/shifts
 * Get all shifts
 * Query params: from, to (date filters)
 * Access: All authenticated users
 */
router.get('/', shiftsController.getShifts);

/**
 * GET /api/shifts/:id
 * Get single shift
 * Access: All authenticated users
 */
router.get('/:id', shiftsController.getShiftById);

/**
 * POST /api/shifts
 * Create new shift
 * Access: Admin and Manager only
 */
router.post('/',
  requireRole(['admin', 'manager']),
  shiftsController.createShift
);

/**
 * PUT /api/shifts/:id
 * Update shift
 * Access: Admin and Manager only
 */
router.put('/:id',
  requireRole(['admin', 'manager']),
  shiftsController.updateShift
);

/**
 * DELETE /api/shifts/:id
 * Delete shift (cascades to assignments)
 * Access: Admin and Manager only
 */
router.delete('/:id',
  requireRole(['admin', 'manager']),
  shiftsController.deleteShift
);

export default router;

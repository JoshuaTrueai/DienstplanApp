/**
 * Assignments Routes
 * /api/assignments
 */

import express from 'express';
import { authenticate, requireRole } from '../middleware/auth.js';
import * as assignmentsController from '../controllers/assignments.controller.js';

const router = express.Router();

// All routes require authentication
router.use(authenticate);

/**
 * GET /api/assignments/range?from=YYYY-MM-DD&to=YYYY-MM-DD
 * Get all assignments in a date range (via shifts join), incl. employee names
 * MUST be registered before /:id to avoid "range" being matched as an ID
 * Access: All authenticated users
 */
router.get('/range', assignmentsController.getAssignmentsInRange);

/**
 * GET /api/assignments
 * Get all assignments
 * Query params: shift_id, employee_id, status
 * Access: All authenticated users
 */
router.get('/', assignmentsController.getAssignments);

/**
 * GET /api/assignments/:id
 * Get single assignment
 * Access: All authenticated users
 */
router.get('/:id', assignmentsController.getAssignmentById);

/**
 * POST /api/assignments
 * Create new assignment
 * Access: Admin and Manager only
 */
router.post('/',
  requireRole(['admin', 'manager']),
  assignmentsController.createAssignment
);

/**
 * PUT /api/assignments/:id
 * Update assignment
 * Access: Admin and Manager only
 */
router.put('/:id',
  requireRole(['admin', 'manager']),
  assignmentsController.updateAssignment
);

/**
 * DELETE /api/assignments/:id
 * Delete assignment
 * Access: Admin and Manager only
 */
router.delete('/:id',
  requireRole(['admin', 'manager']),
  assignmentsController.deleteAssignment
);

export default router;

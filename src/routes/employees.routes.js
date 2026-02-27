/**
 * Employees Routes
 * /api/employees
 */

import express from 'express';
import { authenticate, requireRole } from '../middleware/auth.js';
import * as employeesController from '../controllers/employees.controller.js';

const router = express.Router();

// All routes require authentication
router.use(authenticate);

/**
 * GET /api/employees
 * Get all employees
 * Access: All authenticated users
 */
router.get('/', employeesController.getEmployees);

/**
 * GET /api/employees/:id
 * Get single employee
 * Access: All authenticated users
 */
router.get('/:id', employeesController.getEmployeeById);

/**
 * POST /api/employees
 * Create new employee
 * Access: Admin and Manager only
 */
router.post('/',
  requireRole(['admin', 'manager']),
  employeesController.createEmployee
);

/**
 * PUT /api/employees/:id
 * Update employee
 * Access: Admin and Manager only
 */
router.put('/:id',
  requireRole(['admin', 'manager']),
  employeesController.updateEmployee
);

/**
 * DELETE /api/employees/:id
 * Deactivate employee (soft delete)
 * Access: Admin and Manager only
 */
router.delete('/:id',
  requireRole(['admin', 'manager']),
  employeesController.deleteEmployee
);

export default router;

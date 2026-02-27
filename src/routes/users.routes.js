/**
 * Users Routes
 * /api/users
 */

import express from 'express';
import { authenticate, requireRole } from '../middleware/auth.js';
import * as usersController from '../controllers/users.controller.js';

const router = express.Router();

// All routes require authentication
router.use(authenticate);

/**
 * GET /api/users
 * Get all users in organization
 * Access: Admin only
 */
router.get('/',
  requireRole(['admin']),
  usersController.getUsers
);

/**
 * PATCH /api/users/:id/role
 * Update user role
 * Access: Admin only
 */
router.patch('/:id/role',
  requireRole(['admin']),
  usersController.updateUserRole
);

export default router;

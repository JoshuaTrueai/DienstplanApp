/**
 * Users Controller
 * Request handlers for /api/users endpoints
 */

import * as usersService from '../services/users.service.js';

/**
 * GET /api/users
 * Get all users in organization
 * Access: Admin only
 */
export const getUsers = async (req, res) => {
  try {
    const data = await usersService.getUsers(req.supabase);
    res.status(200).json({ data });
  } catch (error) {
    console.error('Get users error:', error);
    res.status(500).json({
      error: 'Failed to fetch users'
    });
  }
};

/**
 * PATCH /api/users/:id/role
 * Update user role
 * Access: Admin only
 */
export const updateUserRole = async (req, res) => {
  try {
    const { id } = req.params;
    const { role } = req.body;

    // Validation
    const validRoles = ['admin', 'manager', 'employee'];
    if (!role || !validRoles.includes(role)) {
      return res.status(400).json({
        error: `Invalid role. Allowed values: ${validRoles.join(', ')}`
      });
    }

    // Prevent admin from changing own role
    if (id === req.user.id) {
      return res.status(403).json({
        error: 'Cannot change your own role'
      });
    }

    const data = await usersService.updateUserRole(req.supabase, id, role);

    res.status(200).json({
      data,
      message: 'User role updated successfully'
    });

  } catch (error) {
    console.error('Update user role error:', error);

    if (error.code === 'PGRST116') {
      return res.status(404).json({
        error: 'User not found'
      });
    }

    res.status(500).json({
      error: 'Failed to update user role'
    });
  }
};

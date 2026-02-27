/**
 * Auth Routes
 * Defines authentication endpoints
 */

import express from 'express';
import { register, login, logout, me } from '../controllers/auth.controller.js';

const router = express.Router();

// POST /api/auth/register
router.post('/register', register);

// POST /api/auth/login
router.post('/login', login);

// POST /api/auth/logout
router.post('/logout', logout);

// GET /api/auth/me
router.get('/me', me);

export default router;

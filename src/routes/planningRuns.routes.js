/**
 * Planning Runs Routes
 * /api/planning-runs
 */

import express from 'express';
import { authenticate, requireRole } from '../middleware/auth.js';
import * as ctrl from '../controllers/planningRuns.controller.js';

const router = express.Router();
router.use(authenticate);

// List recent runs (all authenticated org members)
router.get('/', ctrl.listRuns);

// Get one run
router.get('/:id', ctrl.getRun);

// Create queued run (all authenticated org members)
router.post('/', ctrl.createRun);

// Execute a run — requires admin or manager (creates shifts + assignments)
router.post('/:id/execute', requireRole(['admin', 'manager']), ctrl.executeRun);

export default router;

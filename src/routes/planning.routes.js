/**
 * Planning Routes
 * /api/planning-presets  — preset list
 * /api/planning-runs     — run CRUD + execute
 */

import express from 'express';
import { authenticate, requireRole } from '../middleware/auth.js';
import * as ctrl from '../controllers/planning.controller.js';

// ── Presets router (/api/planning-presets) ────────────────────
export const presetsRouter = express.Router();
presetsRouter.use(authenticate);
presetsRouter.get('/', ctrl.listPresets);

// ── Runs router (/api/planning-runs) ─────────────────────────
export const runsRouter = express.Router();
runsRouter.use(authenticate);

runsRouter.get('/',    ctrl.listRuns);
runsRouter.get('/:id', ctrl.getRun);

// Create: any authenticated org member can queue a run
runsRouter.post('/', ctrl.createRun);

// Execute: admin/manager only (creates shifts + assignments in DB)
runsRouter.post('/:id/execute', requireRole(['admin', 'manager']), ctrl.executeRun);

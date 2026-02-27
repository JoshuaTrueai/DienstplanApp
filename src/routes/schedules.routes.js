/**
 * Schedules Routes
 * /api/schedules — Schedule Draft / Publish / Versioning
 */

import express from 'express';
import { authenticate, requireRole } from '../middleware/auth.js';
import * as ctrl from '../controllers/schedules.controller.js';

const router = express.Router();

// Alle Routen erfordern Authentifizierung
router.use(authenticate);

// GET /api/schedules — alle Versionen der Org abrufen
router.get('/', ctrl.listSchedules);

// POST /api/schedules/draft — neuen Entwurf anlegen (Admin/Manager)
// WICHTIG: /draft vor /:id registrieren, damit kein ID-Match ausgelöst wird
router.post('/draft', requireRole(['admin', 'manager']), ctrl.createDraft);

// GET /api/schedules/:id — Einzelne Version abrufen (?shifts=true für inklusive Shifts)
router.get('/:id', ctrl.getSchedule);

// POST /api/schedules/:id/publish — Entwurf veröffentlichen (Admin/Manager)
router.post('/:id/publish', requireRole(['admin', 'manager']), ctrl.publishSchedule);

// POST /api/schedules/:id/archive — Archivieren (Admin/Manager)
router.post('/:id/archive', requireRole(['admin', 'manager']), ctrl.archiveSchedule);

export default router;

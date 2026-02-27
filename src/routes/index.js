/**
 * Route Index
 * Zentrale Route-Konfiguration
 */

import express from 'express';
import healthRoutes         from './health.routes.js';
import authRoutes           from './auth.routes.js';
import employeesRoutes      from './employees.routes.js';
import shiftsRoutes         from './shifts.routes.js';
import assignmentsRoutes    from './assignments.routes.js';
import usersRoutes          from './users.routes.js';
import shiftMetricsRoutes   from './shiftMetrics.routes.js';
import employeeMetricsRoutes from './employeeMetrics.routes.js';
import { presetsRouter, runsRouter } from './planning.routes.js';
import schedulesRoutes from './schedules.routes.js';

const router = express.Router();

router.use('/health',            healthRoutes);
router.use('/auth',              authRoutes);
router.use('/employees',         employeesRoutes);
router.use('/shifts',            shiftsRoutes);
router.use('/assignments',       assignmentsRoutes);
router.use('/users',             usersRoutes);
router.use('/shift-metrics',     shiftMetricsRoutes);
router.use('/employee-metrics',  employeeMetricsRoutes);
router.use('/planning-presets',  presetsRouter);
router.use('/planning-runs',     runsRouter);
router.use('/schedules',         schedulesRoutes);

export default router;

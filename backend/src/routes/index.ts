import { Router } from 'express';
import authRoutes from './auth';
import customerRoutes from './customers';
import chargerRoutes from './chargers';
import engineerRoutes from './engineers';
import ticketRoutes from './tickets';
import attachmentRoutes from './attachments';
import userRoutes from './users';
import auditLogRoutes from './auditLogs';
import notificationRoutes from './notifications';
import { warrantyRouter, serviceHistoryRouter, dashboardRouter, reportsRouter } from './misc';
import { requireAuth } from '../middleware/auth';

const router = Router();

// /api/auth/login is public; /register and /me require a token (handled inside auth.ts).
router.use('/auth', authRoutes);

// Every other resource requires a valid JWT. Fine-grained role checks live in each route file.
router.use('/customers', requireAuth, customerRoutes);
router.use('/chargers', requireAuth, chargerRoutes);
router.use('/engineers', requireAuth, engineerRoutes);
router.use('/tickets', requireAuth, ticketRoutes);
router.use('/attachments', requireAuth, attachmentRoutes);
router.use('/users', requireAuth, userRoutes);
router.use('/warranty', requireAuth, warrantyRouter);
router.use('/service-history', requireAuth, serviceHistoryRouter);
router.use('/dashboard', requireAuth, dashboardRouter);
router.use('/reports', requireAuth, reportsRouter);
router.use('/audit-logs', requireAuth, auditLogRoutes);
// The signed-in user's bell notifications.
router.use('/notifications', requireAuth, notificationRoutes);

export default router;

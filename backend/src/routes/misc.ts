import { Router } from 'express';
import * as misc from '../controllers/miscControllers';
import { requireRole } from '../middleware/auth';

export const warrantyRouter = Router();
warrantyRouter.get('/', misc.getWarranty);

export const serviceHistoryRouter = Router();
serviceHistoryRouter.get('/', misc.getServiceHistory);

export const dashboardRouter = Router();
dashboardRouter.get('/', misc.getDashboardStats);
dashboardRouter.get('/status-distribution', misc.getStatusDistribution);
dashboardRouter.get('/category-distribution', misc.getCategoryDistribution);
dashboardRouter.get('/tickets-over-time', misc.getTicketsOverTime);

export const reportsRouter = Router();
reportsRouter.get('/', misc.getReportsBundle);
reportsRouter.get('/export', requireRole('ADMIN', 'MANAGER', 'SUPPORT_AGENT'), misc.exportReports);

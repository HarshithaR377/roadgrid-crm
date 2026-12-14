import { Router } from 'express';
import * as misc from '../controllers/miscControllers';
import * as warranty from '../controllers/warrantyController';
import { requireRole } from '../middleware/auth';

export const warrantyRouter = Router();
warrantyRouter.get('/', misc.getWarranty);
// Warranty purchases (e.g. extended warranty bought online) and their payment status.
warrantyRouter.get('/transactions', requireRole('ADMIN', 'MANAGER', 'SUPPORT_AGENT'), warranty.listTransactions);
warrantyRouter.post('/transactions', requireRole('ADMIN', 'SUPPORT_AGENT'), warranty.createTransaction);
warrantyRouter.put('/transactions/:id', requireRole('ADMIN', 'SUPPORT_AGENT'), warranty.updateTransaction);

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

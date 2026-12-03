import { Request, Response } from 'express';
import { asyncHandler } from '../middleware/errorHandler';
import * as warrantyService from '../services/warrantyService';
import * as serviceHistoryService from '../services/serviceHistoryService';
import * as dashboardService from '../services/dashboardService';
import * as exportService from '../services/exportService';
import { parseFormat, sendExport } from '../utils/exportWriter';

export const getWarranty = asyncHandler(async (_req: Request, res: Response) => {
  res.json(await warrantyService.getWarrantyRecords());
});

export const getServiceHistory = asyncHandler(async (_req: Request, res: Response) => {
  res.json(await serviceHistoryService.getServiceHistory());
});

export const getDashboardStats = asyncHandler(async (_req: Request, res: Response) => {
  res.json(await dashboardService.getDashboardStats());
});

export const getStatusDistribution = asyncHandler(async (_req: Request, res: Response) => {
  res.json(await dashboardService.getStatusDistribution());
});

export const getCategoryDistribution = asyncHandler(async (_req: Request, res: Response) => {
  res.json(await dashboardService.getCategoryDistribution());
});

export const getTicketsOverTime = asyncHandler(async (req: Request, res: Response) => {
  const days = req.query.days ? Number(req.query.days) : 14;
  res.json(await dashboardService.getTicketsOverTime(days));
});

export const getReportsBundle = asyncHandler(async (_req: Request, res: Response) => {
  res.json(await dashboardService.getReportsBundle());
});

/** GET /reports/export?format=csv|xlsx */
export const exportReports = asyncHandler(async (req: Request, res: Response) => {
  const format = parseFormat(req.query.format);
  await sendExport(res, format, 'reports', await exportService.reportExport(format));
});

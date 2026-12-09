import { Router, type Request, type Response } from 'express';
import { asyncHandler } from '../middleware/errorHandler';
import { ApiError } from '../utils/ApiError';
import * as inApp from '../notifications/inAppNotifications';

// The signed-in user's own bell notifications. Every role has one; nobody can see anyone else's.
const router = Router();

router.get('/', asyncHandler(async (req: Request, res: Response) => {
  const limit = Math.min(Math.max(Number(req.query.limit) || 30, 1), 100);
  res.json(await inApp.listForUser(req.user!.id, limit));
}));

router.get('/unread-count', asyncHandler(async (req: Request, res: Response) => {
  res.json({ unreadCount: await inApp.unreadCount(req.user!.id) });
}));

router.post('/read-all', asyncHandler(async (req: Request, res: Response) => {
  await inApp.markAllRead(req.user!.id);
  res.json({ unreadCount: 0 });
}));

router.post('/:id/read', asyncHandler(async (req: Request, res: Response) => {
  if (!/^\d+$/.test(req.params.id)) throw ApiError.badRequest('Invalid notification id');
  if (!(await inApp.markRead(req.user!.id, req.params.id))) throw ApiError.notFound('Notification not found');
  res.json({ unreadCount: await inApp.unreadCount(req.user!.id) });
}));

export default router;

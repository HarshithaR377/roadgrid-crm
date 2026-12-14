import { Router } from 'express';
import * as ticketController from '../controllers/ticketController';
import { requireRole } from '../middleware/auth';

const router = Router();

// Every authenticated role can read tickets (engineers are auto-scoped to their own in the controller).
router.get('/', ticketController.list);
router.get('/export', requireRole('ADMIN', 'MANAGER', 'SUPPORT_AGENT'), ticketController.exportList);
router.get('/:id', ticketController.getOne);
// Email notification log for the ticket (same access rule as reading the ticket).
router.get('/:id/notifications', ticketController.notifications);

// Raising a new complaint / ticket is a support-desk action.
router.post('/', requireRole('ADMIN', 'SUPPORT_AGENT'), ticketController.create);

router.put('/:id', requireRole('ADMIN', 'SUPPORT_AGENT', 'ENGINEER', 'MANAGER'), ticketController.update);
// Permanently removes the ticket, its timeline/comments/attachments and stored files. Admin-only.
router.delete('/:id', requireRole('ADMIN'), ticketController.remove);
router.post('/:id/assign', requireRole('ADMIN', 'SUPPORT_AGENT', 'MANAGER'), ticketController.assign);
router.post('/:id/comments', requireRole('ADMIN', 'SUPPORT_AGENT', 'ENGINEER', 'MANAGER'), ticketController.comment);
// multipart/form-data with a single `file` field — see middleware/upload.ts for size/type rules.
router.post('/:id/attachments', requireRole('ADMIN', 'SUPPORT_AGENT', 'ENGINEER'), ticketController.attachment);
router.post('/:id/troubleshooting', requireRole('ADMIN', 'ENGINEER'), ticketController.troubleshootingStep);
// Field service report readings; photos go through /attachments with a purpose.
router.put('/:id/service-report', requireRole('ADMIN', 'SUPPORT_AGENT', 'ENGINEER'), ticketController.serviceReport);
router.post('/:id/service-note', requireRole('ADMIN', 'ENGINEER'), ticketController.serviceNote);
router.post('/:id/escalate', requireRole('ADMIN', 'SUPPORT_AGENT', 'ENGINEER', 'MANAGER'), ticketController.escalate);
router.post('/:id/resolve', requireRole('ADMIN', 'ENGINEER'), ticketController.resolve);
router.put('/:id/status', requireRole('ADMIN', 'SUPPORT_AGENT', 'ENGINEER', 'MANAGER'), ticketController.status);
router.put('/:id/priority', requireRole('ADMIN', 'SUPPORT_AGENT', 'MANAGER'), ticketController.priority);
router.post('/:id/communications', requireRole('ADMIN', 'SUPPORT_AGENT', 'MANAGER'), ticketController.communicate);

export default router;

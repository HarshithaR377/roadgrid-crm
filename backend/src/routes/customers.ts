import { Router } from 'express';
import * as customerController from '../controllers/customerController';
import { requireRole } from '../middleware/auth';

const router = Router();
const canWrite = requireRole('ADMIN', 'SUPPORT_AGENT');

router.get('/', customerController.list);
router.get('/export', requireRole('ADMIN', 'MANAGER', 'SUPPORT_AGENT'), customerController.exportList);
router.get('/check-duplicate', customerController.checkDuplicate);
router.get('/:id', customerController.getOne);
router.post('/', canWrite, customerController.create);
router.put('/:id', canWrite, customerController.update);
// Admin-only; refused with 409 while the customer still has chargers or tickets.
router.delete('/:id', requireRole('ADMIN'), customerController.remove);

export default router;

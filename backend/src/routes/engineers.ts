import { Router } from 'express';
import * as engineerController from '../controllers/engineerController';
import { requireRole } from '../middleware/auth';

const router = Router();

router.get('/', engineerController.list);
router.get('/:id', engineerController.getOne);
router.post('/', requireRole('ADMIN'), engineerController.create);
router.put('/:id', requireRole('ADMIN'), engineerController.update);
router.put('/:id/status', requireRole('ADMIN', 'ENGINEER'), engineerController.updateStatus);
// Admin-only; refused with 409 while tickets or a user login reference the engineer.
router.delete('/:id', requireRole('ADMIN'), engineerController.remove);

export default router;

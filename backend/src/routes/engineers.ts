import { Router } from 'express';
import * as engineerController from '../controllers/engineerController';
import { requireRole } from '../middleware/auth';

const router = Router();

router.get('/', engineerController.list);
router.get('/:id', engineerController.getOne);
router.post('/', requireRole('ADMIN'), engineerController.create);
router.put('/:id/status', requireRole('ADMIN', 'ENGINEER'), engineerController.updateStatus);

export default router;

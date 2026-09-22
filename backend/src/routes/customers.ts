import { Router } from 'express';
import * as customerController from '../controllers/customerController';
import { requireRole } from '../middleware/auth';

const router = Router();
const canWrite = requireRole('ADMIN', 'SUPPORT_AGENT');

router.get('/', customerController.list);
router.get('/:id', customerController.getOne);
router.post('/', canWrite, customerController.create);
router.put('/:id', canWrite, customerController.update);

export default router;

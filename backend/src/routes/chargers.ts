import { Router } from 'express';
import * as chargerController from '../controllers/chargerController';
import { requireRole } from '../middleware/auth';

const router = Router();
const canWrite = requireRole('ADMIN', 'SUPPORT_AGENT');

router.get('/', chargerController.list);
router.get('/:id', chargerController.getOne);
router.post('/', canWrite, chargerController.create);
router.put('/:id', canWrite, chargerController.update);

export default router;

import { Router } from 'express';
import * as chargerController from '../controllers/chargerController';
import { requireRole } from '../middleware/auth';

const router = Router();
const canWrite = requireRole('ADMIN', 'SUPPORT_AGENT');

router.get('/', chargerController.list);
router.get('/export', requireRole('ADMIN', 'MANAGER', 'SUPPORT_AGENT'), chargerController.exportList);
router.get('/:id', chargerController.getOne);
router.post('/', canWrite, chargerController.create);
router.put('/:id', canWrite, chargerController.update);
router.post('/:id/replace', canWrite, chargerController.replace);
// Admin-only; refused with 409 while tickets or service history reference the charger.
router.delete('/:id', requireRole('ADMIN'), chargerController.remove);

export default router;

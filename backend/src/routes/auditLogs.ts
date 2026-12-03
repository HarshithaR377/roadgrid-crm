import { Router } from 'express';
import * as auditController from '../controllers/auditController';
import { requireRole } from '../middleware/auth';

const router = Router();

router.get('/', requireRole('ADMIN', 'MANAGER'), auditController.list);

export default router;

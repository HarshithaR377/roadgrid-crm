import { Router } from 'express';
import * as authController from '../controllers/authController';
import { requireAuth, requireRole } from '../middleware/auth';

const router = Router();

router.post('/login', authController.login);
// Only an existing ADMIN can provision new logins — the seed script creates the first admin.
router.post('/register', requireAuth, requireRole('ADMIN'), authController.register);
router.get('/me', requireAuth, authController.me);

export default router;

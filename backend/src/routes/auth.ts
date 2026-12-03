import { Router } from 'express';
import * as authController from '../controllers/authController';
import { requireAuth, requireRole } from '../middleware/auth';
import { forgotPasswordLimiter, loginLimiter, passwordChangeLimiter } from '../middleware/rateLimit';

const router = Router();

router.post('/login', loginLimiter, authController.login);
router.post('/forgot-password', forgotPasswordLimiter, authController.forgotPassword);
router.post('/reset-password', passwordChangeLimiter, authController.resetPassword);
// Only an existing ADMIN can provision new logins — the seed script creates the first admin.
router.post('/register', requireAuth, requireRole('ADMIN'), authController.register);
router.get('/me', requireAuth, authController.me);
router.post('/change-password', requireAuth, passwordChangeLimiter, authController.changePassword);

export default router;

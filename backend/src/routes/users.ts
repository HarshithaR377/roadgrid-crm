import { Router } from 'express';
import * as userController from '../controllers/userController';
import { requireRole } from '../middleware/auth';

const router = Router();

// User management is admin-only end to end.
router.use(requireRole('ADMIN'));

router.get('/', userController.list);
// Forgot password requests waiting for approval (the Forgot password page sends no email).
router.get('/password-requests', userController.listPasswordRequests);
router.post('/password-requests/:id/approve', userController.approvePasswordRequest);
router.post('/password-requests/:id/reject', userController.rejectPasswordRequest);
router.post('/', userController.create);
router.put('/:id', userController.update);
// Soft delete: deactivates the login (see userService.deactivateUser).
router.delete('/:id', userController.deactivate);

export default router;

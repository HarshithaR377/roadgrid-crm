import { Router } from 'express';
import * as userController from '../controllers/userController';
import { requireRole } from '../middleware/auth';

const router = Router();

// User management is admin-only end to end.
router.use(requireRole('ADMIN'));

router.get('/', userController.list);
router.post('/', userController.create);
router.put('/:id', userController.update);
// Soft delete: deactivates the login (see userService.deactivateUser).
router.delete('/:id', userController.deactivate);

export default router;

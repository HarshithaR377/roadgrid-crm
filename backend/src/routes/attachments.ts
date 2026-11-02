import { Router } from 'express';
import * as attachmentController from '../controllers/attachmentController';

const router = Router();

// Any logged-in role that can view the ticket can download its files (engineers are scoped in the controller).
router.get('/:id/download', attachmentController.download);

export default router;

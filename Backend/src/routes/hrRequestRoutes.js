import express from 'express';
import { protect, authorize, adminOnly, enforceUserPermissions } from '../middleware/authMiddleware.js';
import {
  getHrRequestsSummary,
  getHrRequests,
  createHrRequest,
  actionHrRequest,
  deleteHrRequest,
} from '../controllers/hrRequestController.js';

const router = express.Router();

router.use(protect);
router.use(enforceUserPermissions('hr_management'));

router.get('/summary', getHrRequestsSummary);
router.get('/', getHrRequests);
router.post('/', createHrRequest);
router.put('/:id/action', adminOnly, actionHrRequest);
router.delete('/:id', authorize('superadmin', 'admin', 'hr', 'manager'), deleteHrRequest);

export default router;

import express from 'express';
import { protect, enforceUserPermissions, adminOnly } from '../middleware/authMiddleware.js';
import {
  getAdvanceLoanRequests,
  getAdvanceLoanRequestById,
  createAdvanceLoanRequest,
  updateAdvanceLoanRequest,
  deleteAdvanceLoanRequest,
  approveAdvanceLoanRequest,
  rejectAdvanceLoanRequest,
  getDeductionSchedules,
  getDeductionHistory,
  recordDeductionPayment,
  getAdvanceLoanStats
} from '../controllers/advanceLoanController.js';

const router = express.Router();

router.use(protect);
router.use(enforceUserPermissions('advances_loans'));

// Stats
router.get('/stats', getAdvanceLoanStats);

// Schedules & History
router.get('/schedules', getDeductionSchedules);
router.get('/history', getDeductionHistory);
router.post('/deductions/record', adminOnly, recordDeductionPayment);

// Main Requests CRUD & Actions
router.route('/')
  .get(getAdvanceLoanRequests)
  .post(createAdvanceLoanRequest);

router.route('/:id')
  .get(getAdvanceLoanRequestById)
  .put(adminOnly, updateAdvanceLoanRequest)
  .delete(adminOnly, deleteAdvanceLoanRequest);

router.post('/:id/approve', adminOnly, approveAdvanceLoanRequest);
router.post('/:id/reject', adminOnly, rejectAdvanceLoanRequest);

export default router;

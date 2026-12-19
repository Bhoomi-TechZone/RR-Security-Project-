import express from 'express';
import {
  getAttendanceRecords,
  bulkImportAttendance,
  saveAttendanceRecord,
  deleteAttendanceRecord,
  getAttendanceMonths,
  getCorrectionRequests,
  submitCorrectionRequest,
  reviewCorrectionRequest,
  getMonthlyAttendanceContext,
  saveMonthlyDayAttendance,
  replaceMonthlyStatus,
  recalculateEmployeeMonth,
  uploadMonthlyAttendanceExcel,
  getManualAttendanceContext,
  saveManualAttendanceSummary,
  deleteManualAttendanceSummary,
  bulkUploadManualAttendance,
  getWeeklyAttendanceContext,
  getDailyAttendanceContext,
  insertDailyPunch,
  deleteDailyPunch,
  uploadDailyPunchesExcel,
} from '../controllers/attendanceController.js';
import { protect, adminOnly, enforceUserPermissions } from '../middleware/authMiddleware.js';

const router = express.Router();

router.use(protect);
router.use(enforceUserPermissions('attendance'));

router.get('/months', getAttendanceMonths);
router.get('/monthly-context', getMonthlyAttendanceContext);
router.get('/weekly-context', getWeeklyAttendanceContext);
router.get('/daily-context', getDailyAttendanceContext);
router.post('/daily/punch', adminOnly, insertDailyPunch);
router.delete('/daily/punch', adminOnly, deleteDailyPunch);
router.post('/daily/bulk-upload', adminOnly, uploadDailyPunchesExcel);
router.post('/monthly/day', adminOnly, saveMonthlyDayAttendance);
router.post('/monthly/replace', adminOnly, replaceMonthlyStatus);
router.post('/monthly/recalculate', adminOnly, recalculateEmployeeMonth);
router.post('/monthly/bulk-upload', adminOnly, uploadMonthlyAttendanceExcel);

router.get('/manual-summary', getManualAttendanceContext);
router.post('/manual-summary', adminOnly, saveManualAttendanceSummary);
router.post('/manual-summary/bulk-upload', adminOnly, bulkUploadManualAttendance);
router.delete('/manual-summary/:employeeId', adminOnly, deleteManualAttendanceSummary);

router
  .route('/')
  .get(getAttendanceRecords)
  .post(adminOnly, saveAttendanceRecord);

router.delete('/:id', adminOnly, deleteAttendanceRecord);

router.post('/bulk-import', adminOnly, bulkImportAttendance);

router
  .route('/corrections')
  .get(getCorrectionRequests)
  .post(submitCorrectionRequest);

router.put('/corrections/:id', adminOnly, reviewCorrectionRequest);

export default router;

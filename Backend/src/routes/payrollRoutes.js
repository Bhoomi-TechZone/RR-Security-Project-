import express from 'express';
import { protect, authorize, enforceUserPermissions } from '../middleware/authMiddleware.js';
import {
  getPayrollRecords,
  saveSalaryStructure,
  runPayrollCalculation,
  approvePayroll,
  generateSalarySlips,
  getSalarySlips,
  deleteSalarySlip,
  getRateRevisions,
  saveRateRevision,
  deleteRateRevision,
  getArrears,
  saveArrear,
  deleteArrear,
  getPayrollPeriods,
  createPayrollPeriod,
  updatePayrollPeriod,
  togglePayrollPeriodStatus,
  togglePayrollPeriodReporting,
  resetPayrollPeriod,
  deletePayrollPeriod,
  getPayrollExecutionLogs,
  createPayrollExecutionLog,
  getSalaryHolds,
  createSalaryHold,
  updateSalaryHold,
  deleteSalaryHold,
  getBonusBatches,
  saveBonusBatch,
  getGratuityBatches,
  saveGratuityBatch,
  generateGratuitySummary,
  deleteGratuityBatch,
  getRecalculationStatus,
  recalculateAttendancePayroll,
} from '../controllers/payrollController.js';

const router = express.Router();

router.use(protect);
router.use(enforceUserPermissions('payroll'));

// Dynamic Payroll Records
router.get('/', getPayrollRecords);
router.post('/structure', authorize('superadmin', 'admin', 'hr', 'manager'), saveSalaryStructure);
router.put('/structure', authorize('superadmin', 'admin', 'hr', 'manager'), saveSalaryStructure);
router.post('/run', authorize('superadmin', 'admin', 'hr', 'manager'), runPayrollCalculation);
router.post('/approve', authorize('superadmin', 'admin', 'hr', 'manager'), approvePayroll);

// Salary Slips
router.post('/generate-slips', authorize('superadmin', 'admin', 'hr', 'manager'), generateSalarySlips);
router.get('/salary-slips', getSalarySlips);
router.delete('/salary-slips/:id', authorize('superadmin', 'admin', 'hr', 'manager'), deleteSalarySlip);

// Rate Revisions
router.get('/rate-revisions', getRateRevisions);
router.post('/rate-revisions', authorize('superadmin', 'admin', 'hr', 'manager'), saveRateRevision);
router.delete('/rate-revisions/:id', authorize('superadmin', 'admin', 'hr', 'manager'), deleteRateRevision);

// Arrears
router.get('/arrears', getArrears);
router.post('/arrears', authorize('superadmin', 'admin', 'hr', 'manager'), saveArrear);
router.delete('/arrears/:id', authorize('superadmin', 'admin', 'hr', 'manager'), deleteArrear);

// Payroll Periods ("New Month Create")
router.get('/periods', getPayrollPeriods);
router.post('/periods', authorize('superadmin', 'admin', 'hr', 'manager', 'user'), createPayrollPeriod);
router.put('/periods/:id', authorize('superadmin', 'admin', 'hr', 'manager', 'user'), updatePayrollPeriod);
router.patch('/periods/:id/status', authorize('superadmin', 'admin', 'hr', 'manager', 'user'), togglePayrollPeriodStatus);
router.patch('/periods/:id/reporting', authorize('superadmin', 'admin', 'hr', 'manager', 'user'), togglePayrollPeriodReporting);
router.post('/periods/:id/reset', authorize('superadmin', 'admin', 'hr', 'manager', 'user'), resetPayrollPeriod);
router.delete('/periods/:id', authorize('superadmin', 'admin', 'hr', 'manager', 'user'), deletePayrollPeriod);

// Payroll Execution Logs ("Recent Payroll Runs")
router.get('/runs', getPayrollExecutionLogs);
router.post('/runs', authorize('superadmin', 'admin', 'hr', 'manager', 'user'), createPayrollExecutionLog);

// Salary Holds ("Hold Salary")
router.get('/holds', getSalaryHolds);
router.post('/holds', authorize('superadmin', 'admin', 'hr', 'manager', 'user'), createSalaryHold);
router.put('/holds/:id', authorize('superadmin', 'admin', 'hr', 'manager', 'user'), updateSalaryHold);
router.delete('/holds/:id', authorize('superadmin', 'admin', 'hr', 'manager', 'user'), deleteSalaryHold);

// Bonus & Gratuity Batches
router.get('/bonus-batches', getBonusBatches);
router.post('/bonus-batches', authorize('superadmin', 'admin', 'hr', 'manager', 'user'), saveBonusBatch);
router.post('/gratuity-summary', authorize('superadmin', 'admin', 'hr', 'manager', 'user'), generateGratuitySummary);
router.get('/gratuity-batches', getGratuityBatches);
router.post('/gratuity-batches', authorize('superadmin', 'admin', 'hr', 'manager', 'user'), saveGratuityBatch);
router.delete('/gratuity-batches/:id', authorize('superadmin', 'admin', 'hr', 'manager', 'user'), deleteGratuityBatch);

// Recalculation (Attendance, Leave & Payroll Reprocessing)
router.get('/recalculate/status', getRecalculationStatus);
router.post('/recalculate', authorize('superadmin', 'admin', 'hr', 'manager', 'user'), recalculateAttendancePayroll);

export default router;

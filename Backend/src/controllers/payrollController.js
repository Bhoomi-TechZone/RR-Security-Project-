import mongoose from 'mongoose';
import {
  PayrollRun,
  SalarySlip,
  RateRevision,
  Arrear,
  PayrollPeriod,
  PayrollExecutionLog,
  SalaryHold,
  BonusBatch,
  GratuityBatch,
  RecalculationLog,
} from '../models/payrollModel.js';
import Employee from '../models/employeeModel.js';
import Company from '../models/companyModel.js';
import Attendance from '../models/attendanceModel.js';
import AttendanceCorrection from '../models/attendanceCorrectionModel.js';
import Leave from '../models/leaveModel.js';
import Shift from '../models/shiftModel.js';
import ShiftRoster from '../models/shiftRosterModel.js';
import Overtime from '../models/overtimeModel.js';
import Separation from '../models/separationModel.js';
import { ReimbursementClaim } from '../models/reimbursementModel.js';
import { AdvanceLoanRequest, DeductionSchedule, DeductionHistory } from '../models/advanceLoanModel.js';
import StatutoryConfig from '../models/statutoryModel.js';
import { resolveStatutoryConfig } from './statutoryController.js';
import { getPeriodConfigForMonth, rejectIfPeriodClosed } from '../services/periodLockService.js';
import {
  calculatePT,
  calculateLWF,
  calculateTDS,
  calculatePF,
  calculateESI,
  calculateBonus,
  computeEmployeePayrollCalculations,
  resolveEffectiveSalaryForMonth,
  normalizeId,
  calculateComponentWageBase,
  computePTWageBase,
} from '../services/statutoryCalculationService.js';

export {
  calculatePT,
  calculateLWF,
  calculateTDS,
  calculatePF,
  calculateESI,
  calculateBonus,
  computeEmployeePayrollCalculations,
  resolveEffectiveSalaryForMonth,
  normalizeId,
  calculateComponentWageBase,
  computePTWageBase,
};

// Helper to get total days in a month string "YYYY-MM"
const getDaysInMonthString = (monthStr) => {
  if (!monthStr || !monthStr.includes('-')) return 30;
  const [year, month] = monthStr.split('-').map(Number);
  return new Date(year, month, 0).getDate();
};

// Helper to format month name
const getMonthLabel = (monthStr) => {
  if (!monthStr || !monthStr.includes('-')) return monthStr;
  const [year, month] = monthStr.split('-').map(Number);
  const d = new Date(year, month - 1, 1);
  return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
};

const SHORT_PERIOD_MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

const formatShortPeriodLabel = (monthStr) => {
  if (!monthStr || !/^\d{4}-\d{2}$/.test(monthStr)) return monthStr || '';
  const [year, month] = monthStr.split('-').map(Number);
  return `${SHORT_PERIOD_MONTHS[month - 1]}-${year}`;
};

const TITLE_CASE_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const formatAuditTimestamp = (dateInput = new Date()) => {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return '';
  const dd = String(d.getDate()).padStart(2, '0');
  const mmm = TITLE_CASE_MONTHS[d.getMonth()];
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  const sec = String(d.getSeconds()).padStart(2, '0');
  return `${dd}-${mmm}-${yyyy} ${hh}:${min}:${sec}`;
};

const computePeriodDaySpan = (startIso, endIso) => {
  if (!startIso || !endIso) return 30;
  const s = new Date(startIso);
  const e = new Date(endIso);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime()) || e < s) return 0;
  return Math.round((e - s) / (1000 * 60 * 60 * 24)) + 1;
};

const isMasterRRUser = (user) => {
  if (!user || user.role !== 'admin') return false;
  const email = String(user.email || '').toLowerCase();
  return (
    email === 'rrsecurity@gmail.com' ||
    email === 'admin@rrsecurity.com' ||
    email.includes('rrsecurity')
  );
};

/**
 * Strictly resolve tenant companyId for all payroll operations.
 * Non-master company accounts are always pinned to their own user.companyId.
 */
const resolveScopedCompanyId = (req, candidate = null) => {
  const user = req.user;
  const requested = req.headers['x-company-id'] || candidate || '';
  if (isMasterRRUser(user)) {
    return requested || user?.companyId || 'RRS8392014SEC';
  }
  return user?.companyId || requested || 'RRS8392014SEC';
};

/**
 * Strictly fetch the Company document for the active tenant without leaking default RR Security metadata.
 */
const resolveScopedCompanyDoc = async (companyId) => {
  if (!companyId) return null;
  return (
    (await Company.findOne({ companyId }).lean()) ||
    (mongoose.isValidObjectId(companyId) ? await Company.findById(companyId).lean() : null)
  );
};

const resolvePeriodEndDate = (month, explicitEndDate = '') => {
  if (explicitEndDate && /^\d{4}-\d{2}-\d{2}$/.test(explicitEndDate)) return explicitEndDate;
  if (month && /^\d{4}-\d{2}$/.test(month)) {
    const [y, m] = month.split('-').map(Number);
    const lastDay = new Date(y, m, 0).getDate();
    return `${month}-${String(lastDay).padStart(2, '0')}`;
  }
  return '9999-12-31';
};

const buildHoldMapFromList = (holds = [], month = '', explicitEndDate = '') => {
  const map = new Map();
  if (!Array.isArray(holds) || holds.length === 0) return map;
  const periodEndDate = resolvePeriodEndDate(month, explicitEndDate);
  // Hold applies to every payroll period ending on or after holdFrom
  holds.forEach((h) => {
    if (!h.holdFrom || periodEndDate >= h.holdFrom) {
      const nk = normalizeId(h.employeeId);
      if (nk) map.set(nk, h);
    }
  });
  return map;
};

const buildHoldOverlayMap = async (companyId, month, explicitEndDate = '') => {
  const holds = await SalaryHold.find({ companyId, status: 'Active' }).lean();
  let targetEndDate = explicitEndDate;
  if (!targetEndDate && month) {
    const cfg = await getPeriodConfigForMonth(companyId, month);
    targetEndDate = cfg?.endDate || '';
  }
  return buildHoldMapFromList(holds, month, targetEndDate);
};

const findHoldForEntity = (entity, holdMap) => {
  if (!holdMap || holdMap.size === 0 || !entity) return null;
  const keys = [entity.employeeId, entity.empId, entity.employeeCode, entity.id, entity._id];
  for (const k of keys) {
    const nk = normalizeId(k);
    if (nk && holdMap.has(nk)) return holdMap.get(nk);
  }
  return null;
};

const buildGratuityMapForMonth = async (companyId, monthCode) => {
  const map = new Map();
  if (!companyId || !monthCode) return map;
  const batches = await GratuityBatch.find({ companyId, monthCode }).sort({ createdAt: 1 }).lean();
  batches.forEach((b) => {
    (b.records || []).forEach((rec) => {
      const amt = Number(rec.gratuityAmount) || 0;
      const keys = [rec.employeeId, rec.eCode, rec.employeeCode, rec.id];
      keys.forEach((k) => {
        const nk = normalizeId(k);
        if (nk) map.set(nk, amt);
      });
    });
  });
  return map;
};

const syncOpenPayrollRunGratuity = async (companyId, monthCode) => {
  if (!companyId || !monthCode) return;
  const payrollRun = await PayrollRun.findOne({ companyId, month: monthCode });
  if (!payrollRun || !Array.isArray(payrollRun.records) || payrollRun.records.length === 0) return;

  const gratuityMap = await buildGratuityMapForMonth(companyId, monthCode);
  let modified = false;
  const updatedRecords = payrollRun.records.map((rec) => {
    const nk = normalizeId(rec.employeeId) || normalizeId(rec.employeeCode) || normalizeId(rec.id);
    const nextGratuity = gratuityMap.has(nk) ? gratuityMap.get(nk) : 0;
    const prevGratuity = Number(rec.earnings?.gratuity) || 0;
    if (nextGratuity === prevGratuity) return rec;
    modified = true;
    const delta = nextGratuity - prevGratuity;
    const prevGross = Number(rec.earnings?.totalGross) || 0;
    const nextGross = Math.max(0, prevGross + delta);
    const totalDed = Number(rec.deductions?.totalDeductions) || 0;
    const nextNet = Math.max(0, nextGross - totalDed);
    return {
      ...rec,
      earnings: {
        ...(rec.earnings || {}),
        gratuity: nextGratuity,
        totalGross: nextGross,
      },
      netSalary: nextNet,
    };
  });

  if (modified) {
    payrollRun.records = updatedRecords;
    payrollRun.totalGross = updatedRecords.reduce((s, r) => s + (r.earnings?.totalGross || 0), 0);
    payrollRun.totalDeductions = updatedRecords.reduce((s, r) => s + (r.deductions?.totalDeductions || 0), 0);
    payrollRun.totalNet = updatedRecords.reduce((s, r) => s + (r.netSalary || 0), 0);
    payrollRun.markModified('records');
    await payrollRun.save();
  }
};

const applyHoldOverlay = (records, holdMap) => {
  if (!holdMap || holdMap.size === 0 || !Array.isArray(records)) return records;
  return records.map((rec) => {
    const hold = findHoldForEntity(rec, holdMap);
    if (!hold) return rec;
    const reasonSuffix = hold.holdReason ? `On Hold: ${hold.holdReason}` : `On Hold from ${hold.holdFrom}`;
    return {
      ...rec,
      status: 'On Hold',
      isOnHold: true,
      holdFrom: hold.holdFrom,
      holdReason: hold.holdReason || '',
      remarks: rec.remarks ? `${rec.remarks} | ${reasonSuffix}` : reasonSuffix,
    };
  });
};

/**
 * Sequentially assign company-configured PF and ESI codes:
 * Format: <EMPLOYER_CODE>/<SEQUENCE> (e.g. 34934934939493/001, 9239292929292/001)
 * Increments strictly only for employees who have PF / ESI applicable.
 * If not applicable, marks as 'N/A'.
 */
export const applySequentialCompanyStatutoryCodes = (records, companyDoc, empMap = new Map()) => {
  if (!Array.isArray(records) || records.length === 0) return records;

  const rawPfCode = companyDoc?.employerPfCode || companyDoc?.pfCode || companyDoc?.pfNo || '';
  const rawEsiCode = companyDoc?.employerEsiCode || companyDoc?.esiCode || companyDoc?.esicNo || '';
  const companyPfCode = String(rawPfCode).trim();
  const companyEsiCode = String(rawEsiCode).trim();

  // Natural sort copy of records by employeeId to ensure deterministic, consistent ordering across runs
  const sortedRecords = [...records].sort((a, b) => {
    const idA = String(a.employeeId || a.id || '');
    const idB = String(b.employeeId || b.id || '');
    return idA.localeCompare(idB, undefined, { numeric: true, sensitivity: 'base' });
  });

  let pfCounter = 1;
  let esiCounter = 1;
  const pfSeqMap = new Map();
  const esiSeqMap = new Map();

  sortedRecords.forEach((rec) => {
    const empIdKey = String(rec.employeeId || rec.id || '').toLowerCase();
    const empDoc = empMap.get(empIdKey);

    // Determine PF applicability:
    // 1. Explicit deduction > 0 in earnings/deductions
    // 2. Or employee master pfApplicable is true / 'yes'
    // 3. And not explicitly false / 'no'
    const pfDeduction = Number(
      rec.deductions?.pfEmployee ??
      rec.deductionsBreakdown?.pfEmployee ??
      rec.pf ??
      0
    );
    const empPfSetting = empDoc?.pfApplicable ?? rec.pfApplicable;
    const isPfExplicitlyDisabled = empPfSetting === false || String(empPfSetting).toLowerCase() === 'no';
    const isPfExplicitlyEnabled = empPfSetting === true || String(empPfSetting).toLowerCase() === 'yes';
    const isPfApplicable = !isPfExplicitlyDisabled && (pfDeduction > 0 || isPfExplicitlyEnabled);

    if (isPfApplicable) {
      const seqStr = String(pfCounter).padStart(3, '0');
      const generatedPf = companyPfCode ? `${companyPfCode}/${seqStr}` : `PF/${seqStr}`;
      pfSeqMap.set(empIdKey, generatedPf);
      pfCounter++;
    } else {
      pfSeqMap.set(empIdKey, 'N/A');
    }

    // Determine ESI applicability:
    // 1. Explicit deduction > 0 in earnings/deductions
    // 2. Or employee master esiApplicable is true / 'yes'
    // 3. And not explicitly false / 'no'
    const esiDeduction = Number(
      rec.deductions?.esiEmployee ??
      rec.deductionsBreakdown?.esiEmployee ??
      rec.esi ??
      0
    );
    const empEsiSetting = empDoc?.esiApplicable ?? rec.esiApplicable;
    const isEsiExplicitlyDisabled = empEsiSetting === false || String(empEsiSetting).toLowerCase() === 'no';
    const isEsiExplicitlyEnabled = empEsiSetting === true || String(empEsiSetting).toLowerCase() === 'yes';
    const isEsiApplicable = !isEsiExplicitlyDisabled && (esiDeduction > 0 || isEsiExplicitlyEnabled);

    if (isEsiApplicable) {
      const seqStr = String(esiCounter).padStart(3, '0');
      const generatedEsi = companyEsiCode ? `${companyEsiCode}/${seqStr}` : `ESI/${seqStr}`;
      esiSeqMap.set(empIdKey, generatedEsi);
      esiCounter++;
    } else {
      esiSeqMap.set(empIdKey, 'N/A');
    }
  });

  // Apply sequential codes back onto records
  records.forEach((rec) => {
    const empIdKey = String(rec.employeeId || rec.id || '').toLowerCase();
    const assignedPf = pfSeqMap.get(empIdKey) || 'N/A';
    const assignedEsi = esiSeqMap.get(empIdKey) || 'N/A';

    rec.pfNo = assignedPf;
    rec.pfNumber = assignedPf;
    rec.esicNo = assignedEsi;
    rec.esiNumber = assignedEsi;
    rec.employerPfCode = companyPfCode;
    rec.employerEsiCode = companyEsiCode;
    rec.pfApplicable = assignedPf !== 'N/A';
    rec.esiApplicable = assignedEsi !== 'N/A';
  });

  return records;
};


/**
 * @desc    Get dynamic payroll records for a month (calculates on-the-fly from MongoDB if not yet run)
 * @route   GET /api/payroll
 * @access  Private
 */
export const getPayrollRecords = async (req, res) => {
  try {
    const user = req.user;
    const companyId = resolveScopedCompanyId(req, req.query.companyId);
    const month = req.query.month || new Date().toISOString().slice(0, 7);

    // Fetch saved payroll run, 12-month history, period config, and active salary holds in parallel for this company
    const [payrollRun, recentRuns, activeHolds, periodCfg] = await Promise.all([
      PayrollRun.findOne({ companyId, month }).lean(),
      PayrollRun.find({ companyId })
        .select('month status approvalStatus totalEmployees totalGross totalDeductions totalNet approvedAt updatedAt createdAt')
        .sort({ month: -1 })
        .limit(12)
        .lean(),
      SalaryHold.find({ companyId, status: 'Active' }).lean(),
      getPeriodConfigForMonth(companyId, month),
    ]);
    const holdMap = buildHoldMapFromList(activeHolds, month, periodCfg?.endDate);

    const history = recentRuns.map((h) => ({
      id: `hist-${h.month}`,
      month: getMonthLabel(h.month),
      monthCode: h.month,
      employees: h.totalEmployees || 0,
      grossPayroll: h.totalGross || 0,
      deductions: h.totalDeductions || 0,
      netPayroll: h.totalNet || 0,
      totalNet: h.totalNet || 0,
      status: h.status || 'Calculated',
      processedDate: h.approvedAt || (h.updatedAt ? new Date(h.updatedAt).toISOString().slice(0, 10) : ''),
    }));

    if (payrollRun && Array.isArray(payrollRun.records) && payrollRun.records.length > 0) {
      // Return saved payroll records immediately in milliseconds
      return res.status(200).json({
        success: true,
        companyId,
        isCalculatedLive: false,
        month: payrollRun.month,
        monthLabel: getMonthLabel(payrollRun.month),
        periodStatus: periodCfg.status,
        reporting: periodCfg.reporting,
        isProvisional: periodCfg.isProvisional,
        periodDays: periodCfg.totalDaysInMonth,
        periodStartDate: periodCfg.startDate,
        periodEndDate: periodCfg.endDate,
        status: payrollRun.status,
        approvalStatus: payrollRun.approvalStatus,
        approvedBy: payrollRun.approvedBy,
        approvedAt: payrollRun.approvedAt,
        totalEmployees: payrollRun.totalEmployees || payrollRun.records.length,
        totalGross: payrollRun.totalGross || 0,
        totalDeductions: payrollRun.totalDeductions || 0,
        totalNet: payrollRun.totalNet || 0,
        totalOvertime: payrollRun.totalOvertime || 0,
        records: applyHoldOverlay(payrollRun.records, holdMap),
        history,
      });
    }

    const totalDaysInMonth = periodCfg.totalDaysInMonth;

    const [employees, attendanceList, overtimeList, arrearList, loanSchedules, loanDisbursements, gratuityMap, statutoryRes, companyDoc] = await Promise.all([
      Employee.find({
        companyId,
        status: { $regex: /^active$/i },
      })
        .select('-documents -documentList -drivingLicenseCopy')
        .sort({ employeeId: 1 })
        .lean(),

      Attendance.find({
        companyId,
        $or: [
          { date: { $gte: periodCfg.startDate, $lte: periodCfg.endDate } },
          { month },
        ],
      })
        .select('employeeId date status present halfDay late weekOff holidays cl sl el lwp overtimeHours')
        .lean(),

      Overtime.find({
        companyId,
        status: 'approved',
        date: { $gte: periodCfg.startDate, $lte: periodCfg.endDate },
      })
        .select('employeeId overtimeHours overtimeAmount')
        .lean(),

      Arrear.find({
        companyId,
        disbursementMonth: month,
        payoutMode: 'payroll',
        status: { $in: ['Pending', 'Approved', 'Included in Payroll'] },
      })
        .select('employeeId totalArrearAmount')
        .lean(),

      DeductionSchedule.find({
        companyId,
        status: 'active',
        'installments.month': month,
      })
        .select('employeeId type installments')
        .lean(),

      AdvanceLoanRequest.find({
        companyId,
        type: 'loan',
        addedInSalary: true,
        status: { $in: ['approved', 'completed'] },
        $or: [
          { issueDate: { $regex: new RegExp(`^${month}`) } },
          { issueDate: { $in: ['', null] }, requestDate: { $regex: new RegExp(`^${month}`) } },
        ],
      })
        .select('employeeId amount issueDate requestDate')
        .lean(),

      buildGratuityMapForMonth(companyId, month),

      resolveStatutoryConfig(companyId, user?.email),

      resolveScopedCompanyDoc(companyId),
    ]);

    const statutory = statutoryRes?.config;

    // Fast O(N) hash-map grouping of attendance, overtime, arrears & loan EMIs by normalized employeeId
    const attendanceMap = new Map();
    for (const a of attendanceList) {
      if (!a.employeeId) continue;
      const key = normalizeId(a.employeeId);
      let list = attendanceMap.get(key);
      if (!list) {
        list = [];
        attendanceMap.set(key, list);
      }
      list.push(a);
    }

    const overtimeByEmp = new Map();
    for (const ot of overtimeList) {
      const key = normalizeId(ot.employeeId);
      if (!key) continue;
      const prev = overtimeByEmp.get(key) || { hours: 0, amount: 0 };
      prev.hours += Number(ot.overtimeHours) || 0;
      prev.amount += Number(ot.overtimeAmount) || 0;
      overtimeByEmp.set(key, prev);
    }

    const arrearsByEmp = new Map();
    for (const arr of arrearList) {
      const key = normalizeId(arr.employeeId);
      if (!key) continue;
      arrearsByEmp.set(key, (arrearsByEmp.get(key) || 0) + (Number(arr.totalArrearAmount) || 0));
    }

    const loansByEmp = new Map();
    for (const sch of loanSchedules) {
      const key = normalizeId(sch.employeeId);
      if (!key) continue;
      const pendingInsts = (sch.installments || []).filter((i) => i.month === month && i.status === 'pending');
      if (pendingInsts.length > 0) {
        const instSum = pendingInsts.reduce((sum, i) => sum + (Number(i.amount) || 0), 0);
        const prev = loansByEmp.get(key) || { advances: 0, loanEmi: 0 };
        if (sch.type === 'advance') prev.advances += instSum;
        else prev.loanEmi += instSum;
        loansByEmp.set(key, prev);
      }
    }

    const loanDisbursementsByEmp = new Map();
    for (const disb of loanDisbursements) {
      const key = normalizeId(disb.employeeId);
      if (!key) continue;
      loanDisbursementsByEmp.set(key, (loanDisbursementsByEmp.get(key) || 0) + (Number(disb.amount) || 0));
    }

    const records = applyHoldOverlay(
      employees.map((emp) => {
        const normKey = normalizeId(emp.employeeId) || normalizeId(emp.employeeCode);
        const otMeta = overtimeByEmp.get(normKey);
        const arrearAmt = arrearsByEmp.get(normKey);
        const loanMeta = loansByEmp.get(normKey);
        const loanDisbAmt = loanDisbursementsByEmp.get(normKey) || loanDisbursementsByEmp.get(normalizeId(emp.employeeCode)) || 0;
        const gratuityAmt = gratuityMap.get(normKey) || gratuityMap.get(normalizeId(emp.employeeCode)) || 0;
        const overrides = {};
        if (otMeta && otMeta.hours > 0) {
          overrides.overtimeHours = otMeta.hours;
          if (otMeta.amount > 0) overrides.overtimePay = otMeta.amount;
        }
        if (arrearAmt > 0) overrides.arrears = arrearAmt;
        if (gratuityAmt > 0) overrides.gratuity = gratuityAmt;
        if (loanDisbAmt > 0) overrides.loanDisbursement = loanDisbAmt;
        if (loanMeta) {
          if (loanMeta.advances > 0) overrides.advances = loanMeta.advances;
          if (loanMeta.loanEmi > 0) overrides.loanEmi = loanMeta.loanEmi;
        }
        return computeEmployeePayrollCalculations({
          emp,
          attendanceMap,
          statutoryConfig: statutory,
          month,
          totalDaysInMonth,
          overrides,
        });
      }),
      holdMap
    );

    const liveEmpMap = new Map();
    employees.forEach((e) => {
      if (e.employeeId) liveEmpMap.set(String(e.employeeId).toLowerCase(), e);
      if (e.employeeCode) liveEmpMap.set(String(e.employeeCode).toLowerCase(), e);
    });

    applySequentialCompanyStatutoryCodes(records, companyDoc, liveEmpMap);

    return res.status(200).json({
      success: true,
      companyId,
      isCalculatedLive: true,
      month,
      monthLabel: getMonthLabel(month),
      periodStatus: periodCfg.status,
      reporting: periodCfg.reporting,
      isProvisional: periodCfg.isProvisional,
      periodDays: periodCfg.totalDaysInMonth,
      periodStartDate: periodCfg.startDate,
      periodEndDate: periodCfg.endDate,
      status: 'Calculated',
      approvalStatus: 'Draft',
      totalEmployees: records.length,
      records,
      history,
    });
  } catch (error) {
    console.error('Error fetching dynamic payroll records:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve payroll records.',
      error: error.message,
    });
  }
};

/**
 * @desc    Save/Update Salary Structure for an employee and persist into MongoDB
 * @route   POST /api/payroll/structure
 * @access  Private (Admin, HR, Manager, Superadmin)
 */
export const saveSalaryStructure = async (req, res) => {
  try {
    const user = req.user;
    const companyId = resolveScopedCompanyId(req, req.body.companyId);
    const {
      employeeId,
      basicSalary,
      basic,
      hra,
      vda,
      conveyance,
      transportAllowance,
      otherAllowance,
      specialAllowance,
      grossSalary,
      pf,
      esi,
      otherDeduction,
      month,
    } = req.body;

    if (!employeeId) {
      return res.status(400).json({
        success: false,
        message: 'Employee ID is required to update salary structure.',
      });
    }

    if (month && (await rejectIfPeriodClosed({ companyId, month }, res, 'modify salary structure for this period'))) {
      return;
    }

    // 1. Locate employee in MongoDB
    const empQuery = {
      companyId,
      $or: [
        { employeeId: String(employeeId).trim() },
        { employeeCode: String(employeeId).trim() },
        ...(mongoose.isValidObjectId(employeeId) ? [{ _id: employeeId }] : []),
      ],
    };

    const employee = await Employee.findOne(empQuery);

    if (!employee) {
      return res.status(404).json({
        success: false,
        message: `Employee "${employeeId}" not found in this company.`,
      });
    }

    const numBasic = Number(basic ?? basicSalary ?? 0);
    const numHra = Number(hra ?? 0);
    const numVda = Number(vda ?? 0);
    const numConv = Number(conveyance ?? transportAllowance ?? 0);
    const numSpecial = Number(specialAllowance ?? 0);
    const numOther = Number(otherAllowance ?? 0);
    const sumAllowances = numHra + numVda + numConv + numSpecial + numOther;
    const numGross = Number(grossSalary) || (numBasic + sumAllowances);

    // Persist to Employee Master in MongoDB
    employee.basic = numBasic;
    employee.hra = numHra;
    employee.vda = numVda;
    employee.conveyance = numConv;
    employee.specialAllowance = numSpecial;
    employee.otherAllowance = numOther;
    employee.grossSalary = numGross;

    if (req.body.pfApplicable !== undefined) employee.pfApplicable = req.body.pfApplicable;
    if (req.body.esiApplicable !== undefined) employee.esiApplicable = req.body.esiApplicable;
    if (req.body.ptApplicable !== undefined) employee.ptApplicable = req.body.ptApplicable;
    if (req.body.tdsApplicable !== undefined) employee.tdsApplicable = req.body.tdsApplicable;

    await employee.save();

    // 2. If a PayrollRun exists for this company and month, update the employee record
    const targetMonth = month || new Date().toISOString().slice(0, 7);
    const payrollRun = await PayrollRun.findOne({ companyId, month: targetMonth });

    const statutory = (await resolveStatutoryConfig(companyId, req.user?.email)).config;
    const ptEnabled = statutory?.pt?.enabled !== false;
    const ptSlabs = statutory?.ptSlabs || [];

    let updatedPayrollRecord = null;

    if (payrollRun && payrollRun.records && payrollRun.records.length > 0) {
      const empIdLower = String(employee.employeeId || employee.employeeCode || '').toLowerCase();
      const recIndex = payrollRun.records.findIndex(
        (r) => String(r.employeeId || '').toLowerCase() === empIdLower
      );

      if (recIndex !== -1) {
        const rec = payrollRun.records[recIndex];
        const totalDaysInMonth = rec.totalDaysInMonth || getDaysInMonthString(targetMonth);
        const paidDays = rec.paidDays !== undefined && rec.paidDays !== null ? rec.paidDays : totalDaysInMonth;
        const ratio = totalDaysInMonth > 0 ? paidDays / totalDaysInMonth : 1;

        const earnedBasic = Math.round(numBasic * ratio);
        const earnedVda = Math.round(numVda * ratio);
        const earnedHra = Math.round(numHra * ratio);
        const earnedConv = Math.round(numConv * ratio);
        const earnedSpecial = Math.round(numSpecial * ratio);
        const earnedOther = Math.round(numOther * ratio);
        const overtimePay = rec.earnings?.overtime || 0;
        const bonus = statutory?.bonus?.enabled === false
          ? 0
          : (rec.earnings?.bonus !== undefined
            ? rec.earnings.bonus
            : calculateBonus(earnedBasic, paidDays, totalDaysInMonth, employee, statutory?.bonus));
        const arrears = rec.earnings?.arrears || 0;
        const earnedGross = earnedBasic + earnedVda + earnedHra + earnedConv + earnedSpecial + earnedOther + bonus + overtimePay + arrears;

        const empState = employee.state || employee.workState || employee.siteState || employee.siteLocation || employee.site || employee.presentAddress || employee.address || '';

        // PF (strictly respecting module active status)
        let pfEmployee = 0;
        let pfEmployer = 0;
        if (statutory?.pf?.enabled === false) {
          pfEmployee = 0;
          pfEmployer = 0;
        } else if (pf !== undefined && pf !== null) {
          pfEmployee = Number(pf) || 0;
          pfEmployer = Number(pf) || 0;
        } else {
          const pfCalc = calculatePF(earnedBasic, earnedVda, employee, statutory?.pf, rec.earnings, statutory?.salaryComponents);
          pfEmployee = pfCalc.employee;
          pfEmployer = pfCalc.employer;
        }

        // ESI (strictly respecting module active status)
        let esiEmployee = 0;
        let esiEmployer = 0;
        if (statutory?.esi?.enabled === false) {
          esiEmployee = 0;
          esiEmployer = 0;
        } else if (esi !== undefined && esi !== null) {
          esiEmployee = Number(esi) || 0;
          esiEmployer = Math.round(Number(esi) * 4.33);
        } else {
          const esiCalc = calculateESI(earnedGross, numGross, paidDays, employee, statutory?.esi, rec.earnings, statutory?.salaryComponents);
          esiEmployee = esiCalc.employee;
          esiEmployer = esiCalc.employer;
        }

        // PT (strictly respecting module active status)
        const ptWage2 = computePTWageBase({
          emp: employee,
          statutoryPt: statutory?.pt,
          monthlyGross: numGross,
          earnedGross,
          monthlyEarnings: { basic: employee.basic, vda: employee.vda, hra: employee.hra, conveyance: employee.conveyance, specialAllowance: employee.specialAllowance, otherAllowance: employee.otherAllowance },
          earnedEarnings: rec.earnings,
          salaryComponentsMaster: statutory?.salaryComponents,
        });
        const ptVal = statutory?.pt?.enabled === false ? 0 : calculatePT(ptWage2, empState, ptSlabs, targetMonth, ptEnabled, employee.gender);

        // TDS (strictly respecting module active status)
        const tdsVal = statutory?.tds?.enabled === false ? 0 : calculateTDS(earnedGross, employee, statutory?.tds);

        // LWF (strictly respecting module active status)
        const isLwfApplicable = employee.lwfApplicable !== false && String(employee.lwfApplicable).toLowerCase() !== 'no';
        const lwfCalc = statutory?.lwf?.enabled === false
          ? { employee: 0, employer: 0 }
          : calculateLWF(earnedGross, empState, statutory?.lwfRules, targetMonth, isLwfApplicable, statutory?.lwf?.enabled !== false);

        const otherDed = otherDeduction !== undefined ? Number(otherDeduction) || 0 : (rec.deductions?.otherDeductions || 0);

        const totalDeductions =
          pfEmployee +
          esiEmployee +
          ptVal +
          tdsVal +
          lwfCalc.employee +
          (rec.deductions?.advances || 0) +
          (rec.deductions?.loanEmi || 0) +
          otherDed;

        const netSalary = Math.max(0, earnedGross - totalDeductions);

        rec.earnings = {
          basic: earnedBasic,
          vda: earnedVda,
          hra: earnedHra,
          conveyance: earnedConv,
          specialAllowance: earnedSpecial,
          otherAllowance: earnedOther,
          bonus,
          overtime: overtimePay,
          arrears,
          totalGross: earnedGross,
        };

        rec.deductions = {
          pfEmployee,
          pfEmployer,
          esiEmployee,
          esiEmployer,
          pt: ptVal,
          tds: tdsVal,
          lwf: lwfCalc.employee,
          advances: rec.deductions?.advances || 0,
          loanEmi: rec.deductions?.loanEmi || 0,
          otherDeductions: otherDed,
          totalDeductions,
        };

        rec.netSalary = netSalary;
        payrollRun.records[recIndex] = rec;

        payrollRun.totalGross = payrollRun.records.reduce((sum, r) => sum + (r.earnings?.totalGross || 0), 0);
        payrollRun.totalDeductions = payrollRun.records.reduce((sum, r) => sum + (r.deductions?.totalDeductions || 0), 0);
        payrollRun.totalNet = payrollRun.records.reduce((sum, r) => sum + (r.netSalary || 0), 0);

        payrollRun.markModified('records');
        await payrollRun.save();
        updatedPayrollRecord = rec;
      }
    }

    return res.status(200).json({
      success: true,
      message: `Salary structure saved successfully in database for ${employee.name}.`,
      employee: employee.toJSON(),
      payrollRecord: updatedPayrollRecord,
    });
  } catch (error) {
    console.error('Error saving salary structure:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to save salary structure to database.',
      error: error.message,
    });
  }
};

/**
 * @desc    Run and lock/save payroll calculation in MongoDB
 * @route   POST /api/payroll/run
 * @access  Private (Admin)
 */
export const runPayrollCalculation = async (req, res) => {
  let activeRunId = null;
  let scopedCompanyIdForCatch = null;
  const startMs = Date.now();
  try {
    const user = req.user;
    const companyId = resolveScopedCompanyId(req, req.body.companyId);
    scopedCompanyIdForCatch = companyId;
    const { month, records: reqRecords, scope, employeeIds, runId: bodyRunId, scopeLabel } = req.body;

    if (!month) {
      return res.status(400).json({ success: false, message: 'Month is required.' });
    }

    const periodCfg = await getPeriodConfigForMonth(companyId, month);
    if (periodCfg.isClosed) {
      return res.status(400).json({
        success: false,
        code: 'PERIOD_CLOSED',
        message: `Period ${periodCfg.period?.label || formatShortPeriodLabel(month)} is Closed. Open it in Payroll > Periods or Options before running payroll.`,
      });
    }

    // Concurrent execution lock: block initiating another run if an active run is in progress (within 5 min safety window)
    const fiveMinsAgo = new Date(Date.now() - 5 * 60 * 1000);
    const inProgressRun = await PayrollExecutionLog.findOne({
      companyId,
      monthCode: month,
      status: 'Running',
      createdAt: { $gte: fiveMinsAgo },
    }).lean();

    if (inProgressRun) {
      return res.status(409).json({
        success: false,
        code: 'RUN_IN_PROGRESS',
        message: `A payroll run for ${periodCfg.period?.label || formatShortPeriodLabel(month)} is already in progress (started by ${inProgressRun.executedBy || 'Admin'}). Wait until it finishes.`,
      });
    }

    const initiatedBy = user?.name || user?.fullName || user?.email || 'Admin';
    const isFilteredBatch =
      scope === 'filtered' ||
      (Array.isArray(employeeIds) && employeeIds.length > 0) ||
      (Array.isArray(reqRecords) && reqRecords.length > 0);

    // Fetch active employees, attendance, approved overtime, pending arrears, active loan EMIs, statutory config, company metadata, and salary holds in parallel
    const totalDaysInMonth = periodCfg.totalDaysInMonth;

    const [
      employees,
      attendanceList,
      overtimeList,
      arrearList,
      loanSchedules,
      loanDisbursements,
      gratuityMap,
      statutoryRes,
      companyDoc,
      holdMap,
      existingPayrollRun,
    ] = await Promise.all([
      Employee.find({
        companyId,
        status: { $regex: /^active$/i },
      })
        .select('-documents -documentList -drivingLicenseCopy')
        .lean(),

      Attendance.find({
        companyId,
        $or: [
          { date: { $gte: periodCfg.startDate, $lte: periodCfg.endDate } },
          { month },
        ],
      })
        .select('employeeId date status present halfDay late overtimeHours weekOff holidays cl sl el lwp')
        .lean(),

      Overtime.find({
        companyId,
        status: 'approved',
        date: { $gte: periodCfg.startDate, $lte: periodCfg.endDate },
      })
        .select('employeeId overtimeHours overtimeAmount')
        .lean(),

      Arrear.find({
        companyId,
        disbursementMonth: month,
        payoutMode: 'payroll',
        status: { $in: ['Pending', 'Approved', 'Included in Payroll'] },
      })
        .select('employeeId totalArrearAmount')
        .lean(),

      DeductionSchedule.find({
        companyId,
        status: 'active',
        'installments.month': month,
      })
        .select('employeeId type installments')
        .lean(),

      AdvanceLoanRequest.find({
        companyId,
        type: 'loan',
        addedInSalary: true,
        status: { $in: ['approved', 'completed'] },
        $or: [
          { issueDate: { $regex: new RegExp(`^${month}`) } },
          { issueDate: { $in: ['', null] }, requestDate: { $regex: new RegExp(`^${month}`) } },
        ],
      })
        .select('employeeId amount issueDate requestDate')
        .lean(),

      buildGratuityMapForMonth(companyId, month),

      resolveStatutoryConfig(companyId, req.user?.email),
      resolveScopedCompanyDoc(companyId),
      buildHoldOverlayMap(companyId, month, periodCfg.endDate),
      PayrollRun.findOne({ companyId, month }).lean(),
    ]);

    const statutory = statutoryRes?.config;

    // Resolve target batch employees when filtered payroll processing is selected
    const requestedIdSet = new Set();
    if (Array.isArray(employeeIds)) {
      employeeIds.forEach((eid) => {
        if (eid) requestedIdSet.add(normalizeId(eid));
      });
    }
    const reqRecordsMap = new Map();
    if (Array.isArray(reqRecords) && reqRecords.length > 0) {
      reqRecords.forEach((r) => {
        if (r.employeeId) {
          const nk = normalizeId(r.employeeId);
          reqRecordsMap.set(nk, r);
          requestedIdSet.add(nk);
        }
        if (r.id) reqRecordsMap.set(normalizeId(r.id), r);
      });
    }

    const scopedEmployees =
      isFilteredBatch && requestedIdSet.size > 0
        ? employees.filter((emp) => {
            return (
              requestedIdSet.has(normalizeId(emp.employeeId)) ||
              requestedIdSet.has(normalizeId(emp.employeeCode)) ||
              requestedIdSet.has(normalizeId(emp._id))
            );
          })
        : employees;

    // Exclude employees with an active Salary Hold where period ends on or after holdFrom
    const heldEmployees = [];
    const targetEmployees = [];
    scopedEmployees.forEach((emp) => {
      const hold = findHoldForEntity(emp, holdMap);
      if (hold) {
        heldEmployees.push({ emp, hold });
      } else {
        targetEmployees.push(emp);
      }
    });

    const periodLabel = periodCfg.period?.label || formatShortPeriodLabel(month);
    if (targetEmployees.length === 0) {
      if (heldEmployees.length > 0) {
        return res.status(400).json({
          success: false,
          code: 'SALARY_ON_HOLD',
          message: `All selected employee(s) have an active Salary Hold for ${periodLabel} and are excluded from payroll processing. Remove the hold in Payroll > Hold Salary to resume.`,
        });
      }
      return res.status(400).json({
        success: false,
        message: `No active eligible employees found to process payroll for ${periodLabel}.`,
      });
    }

    // Create 'Running' execution lock in MongoDB
    activeRunId = bodyRunId || `run-${companyId}-${startMs}`;
    const resolvedScopeLabel = scopeLabel || (scope === 'all' ? 'All Employees' : isFilteredBatch ? 'Filtered Batch' : 'All Employees');

    await PayrollExecutionLog.findOneAndUpdate(
      { companyId, runId: activeRunId },
      {
        $set: {
          companyId,
          runId: activeRunId,
          monthCode: month,
          periodLabel,
          description: `Payroll run started for ${targetEmployees.length} employee(s) (${resolvedScopeLabel}) by ${initiatedBy}`,
          status: 'Running',
          tookSecs: 0,
          employeeCount: targetEmployees.length,
          netTotal: 0,
          scope: resolvedScopeLabel,
          executedBy: initiatedBy,
          timestamp: new Date(startMs).toISOString(),
        },
      },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
    );

    // Fast O(N) grouping of attendance, overtime, arrears, loans
    const attendanceMap = new Map();
    for (const a of attendanceList) {
      if (!a.employeeId) continue;
      const key = normalizeId(a.employeeId);
      let list = attendanceMap.get(key);
      if (!list) {
        list = [];
        attendanceMap.set(key, list);
      }
      list.push(a);
    }

    const overtimeByEmp = new Map();
    for (const ot of overtimeList) {
      const key = normalizeId(ot.employeeId);
      if (!key) continue;
      const prev = overtimeByEmp.get(key) || { hours: 0, amount: 0 };
      prev.hours += Number(ot.overtimeHours) || 0;
      prev.amount += Number(ot.overtimeAmount) || 0;
      overtimeByEmp.set(key, prev);
    }

    const arrearsByEmp = new Map();
    for (const arr of arrearList) {
      const key = normalizeId(arr.employeeId);
      if (!key) continue;
      arrearsByEmp.set(key, (arrearsByEmp.get(key) || 0) + (Number(arr.totalArrearAmount) || 0));
    }

    const loansByEmp = new Map();
    for (const sch of loanSchedules) {
      const key = normalizeId(sch.employeeId);
      if (!key) continue;
      const pendingInsts = (sch.installments || []).filter((i) => i.month === month && i.status === 'pending');
      if (pendingInsts.length > 0) {
        const instSum = pendingInsts.reduce((sum, i) => sum + (Number(i.amount) || 0), 0);
        const prev = loansByEmp.get(key) || { advances: 0, loanEmi: 0 };
        if (sch.type === 'advance') prev.advances += instSum;
        else prev.loanEmi += instSum;
        loansByEmp.set(key, prev);
      }
    }

    const loanDisbursementsByEmp = new Map();
    for (const disb of loanDisbursements) {
      const key = normalizeId(disb.employeeId);
      if (!key) continue;
      loanDisbursementsByEmp.set(key, (loanDisbursementsByEmp.get(key) || 0) + (Number(disb.amount) || 0));
    }

    const employeeTimingsMs = [];
    const calculatedBatchRecords = targetEmployees.map((emp) => {
      const empStartMs = Date.now();
      const normEmpId = normalizeId(emp.employeeId);
      const normCode = normalizeId(emp.employeeCode);
      const reqRec = reqRecordsMap.get(normEmpId) || reqRecordsMap.get(normCode);
      const otMeta = overtimeByEmp.get(normEmpId) || overtimeByEmp.get(normCode);
      const arrearAmt = arrearsByEmp.get(normEmpId) || arrearsByEmp.get(normCode) || 0;
      const loanMeta = loansByEmp.get(normEmpId) || loansByEmp.get(normCode);
      const loanDisbAmt = loanDisbursementsByEmp.get(normEmpId) || loanDisbursementsByEmp.get(normCode) || 0;
      const gratuityAmt = gratuityMap.get(normEmpId) || gratuityMap.get(normCode) || 0;

      const overrides = {};
      if (otMeta && otMeta.hours > 0) {
        overrides.overtimeHours = otMeta.hours;
        if (otMeta.amount > 0) overrides.overtimePay = otMeta.amount;
      }
      if (arrearAmt > 0) overrides.arrears = arrearAmt;
      if (gratuityAmt > 0) overrides.gratuity = gratuityAmt;
      if (loanDisbAmt > 0) overrides.loanDisbursement = loanDisbAmt;
      if (loanMeta) {
        if (loanMeta.advances > 0) overrides.advances = loanMeta.advances;
        if (loanMeta.loanEmi > 0) overrides.loanEmi = loanMeta.loanEmi;
      }

      if (reqRec) {
        if (reqRec.paidDays !== undefined) overrides.paidDays = reqRec.paidDays;
        if (reqRec.presentDays !== undefined) overrides.presentDays = reqRec.presentDays;
        if (reqRec.lopDays !== undefined) overrides.lopDays = reqRec.lopDays;
        if (reqRec.hasAttendance !== undefined) overrides.hasAttendance = reqRec.hasAttendance;
        if (reqRec.overtimeHours !== undefined) overrides.overtimeHours = reqRec.overtimeHours;
        if (reqRec.overtimePay !== undefined) overrides.overtimePay = reqRec.overtimePay;
        if (reqRec.earnings?.overtime !== undefined) overrides.overtimePay = reqRec.earnings.overtime;
        if (reqRec.earnings?.arrears !== undefined) overrides.arrears = reqRec.earnings.arrears;
        if (reqRec.deductions?.advances !== undefined) overrides.advances = reqRec.deductions.advances;
        if (reqRec.deductions?.loanEmi !== undefined) overrides.loanEmi = reqRec.deductions.loanEmi;
        if (reqRec.deductions?.otherDeductions !== undefined) overrides.otherDeductions = reqRec.deductions.otherDeductions;
      }

      const calcRec = computeEmployeePayrollCalculations({
        emp,
        attendanceMap,
        statutoryConfig: statutory,
        month,
        totalDaysInMonth,
        overrides,
      });
      employeeTimingsMs.push({
        empId: calcRec.employeeId || emp.employeeId || emp.employeeCode || '',
        durationSec: Math.max(0.05, Number(((Date.now() - empStartMs) / 1000).toFixed(2))),
        completedAt: new Date(),
      });
      return calcRec;
    });

    const empMap = new Map();
    employees.forEach((e) => {
      if (e.employeeId) empMap.set(String(e.employeeId).toLowerCase(), e);
      if (e.employeeCode) empMap.set(String(e.employeeCode).toLowerCase(), e);
    });

    // Merge batch records with existing PayrollRun records when processing filtered subset, excluding held employees
    let mergedRecords = [];
    if (isFilteredBatch && existingPayrollRun && Array.isArray(existingPayrollRun.records) && existingPayrollRun.records.length > 0) {
      const batchByNormId = new Map();
      calculatedBatchRecords.forEach((rec) => {
        batchByNormId.set(normalizeId(rec.employeeId), rec);
      });
      const seen = new Set();
      mergedRecords = existingPayrollRun.records
        .filter((prevRec) => !findHoldForEntity(prevRec, holdMap))
        .map((prevRec) => {
          const nk = normalizeId(prevRec.employeeId);
          seen.add(nk);
          return batchByNormId.has(nk) ? batchByNormId.get(nk) : prevRec;
        });
      calculatedBatchRecords.forEach((rec) => {
        const nk = normalizeId(rec.employeeId);
        if (!seen.has(nk)) {
          mergedRecords.push(rec);
          seen.add(nk);
        }
      });
    } else {
      mergedRecords = calculatedBatchRecords;
    }

    applySequentialCompanyStatutoryCodes(mergedRecords, companyDoc, empMap);
    const finalRecords = mergedRecords;
    const batchRecordsFinal = calculatedBatchRecords;

    const totalGross = finalRecords.reduce((sum, r) => sum + (r.earnings?.totalGross || 0), 0);
    const totalDeductions = finalRecords.reduce((sum, r) => sum + (r.deductions?.totalDeductions || 0), 0);
    const totalNet = finalRecords.reduce((sum, r) => sum + (r.netSalary || 0), 0);
    const totalOvertime = finalRecords.reduce((sum, r) => sum + (r.earnings?.overtime || 0), 0);
    const totalPF = finalRecords.reduce((sum, r) => sum + (r.deductions?.pfEmployee || 0), 0);
    const totalESI = finalRecords.reduce((sum, r) => sum + (r.deductions?.esiEmployee || 0), 0);
    const totalPT = finalRecords.reduce((sum, r) => sum + (r.deductions?.pt || 0), 0);
    const totalTDS = finalRecords.reduce((sum, r) => sum + (r.deductions?.tds || 0), 0);
    const totalLWF = finalRecords.reduce((sum, r) => sum + (r.deductions?.lwf || 0), 0);

    const updatedRun = await PayrollRun.findOneAndUpdate(
      { companyId, month },
      {
        $set: {
          companyId,
          month,
          adminEmail: user?.email || '',
          status: 'Calculated',
          approvalStatus: 'Pending Approval',
          totalEmployees: finalRecords.length,
          totalGross,
          totalDeductions,
          totalNet,
          totalOvertime,
          totalPF,
          totalESI,
          totalPT,
          totalTDS,
          totalLWF,
          records: finalRecords,
        },
      },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
    );

    const tookSecs = Math.max(1, Math.round((Date.now() - startMs) / 1000));
    const batchNetTotal = batchRecordsFinal.reduce((sum, r) => sum + (Number(r.netSalary) || 0), 0);

    // Build detailed HRMS-format step-by-step audit trace logs per employee
    const traceLogs = [];
    let snCounter = 1;
    const startTs = formatAuditTimestamp(new Date(startMs));
    const holdSuffix = heldEmployees.length > 0 ? ` (${heldEmployees.length} excluded on salary hold)` : '';
    traceLogs.push({
      sn: snCounter++,
      description: `Payroll run started for ${batchRecordsFinal.length} employee(s)${holdSuffix} by ${initiatedBy}`,
      timestamp: startTs,
    });

    heldEmployees.forEach(({ emp, hold }) => {
      const empId = emp.employeeId || emp.employeeCode || emp._id || '';
      const reasonTxt = hold?.holdReason ? ` - Notes: ${hold.holdReason}` : '';
      traceLogs.push({
        sn: snCounter++,
        description: `Excluded Employee Id ${empId} (${emp.name || empId}): Salary on hold effective ${hold?.holdFrom || ''}${reasonTxt}`,
        timestamp: startTs,
      });
    });

    batchRecordsFinal.forEach((rec, idx) => {
      const empId = rec.employeeId || rec.id || `EMP-${idx + 1}`;
      const timingInfo = employeeTimingsMs[idx] || {};
      const stepTs = formatAuditTimestamp(timingInfo.completedAt || new Date());
      const durationSec = timingInfo.durationSec ? timingInfo.durationSec.toFixed(2) : '0.15';

      const esiEnabled = statutory?.esi?.enabled !== false;
      const pfEnabled = statutory?.pf?.enabled !== false;
      const ptEnabled = statutory?.pt?.enabled !== false;
      const lwfEnabled = statutory?.lwf?.enabled !== false;

      const esiMsg = !esiEnabled
        ? 'ESI is disabled for company.'
        : (rec.esiApplicable || (rec.deductions?.esiEmployee || 0) > 0)
        ? 'Completed successfully'
        : 'ESI is not applicable for employee for this period.';

      const pfMsg = !pfEnabled
        ? 'PF is disabled for company.'
        : (rec.pfApplicable || (rec.deductions?.pfEmployee || 0) > 0)
        ? 'Completed successfully'
        : 'PF is not applicable for employee for this period.';

      const ptMsg = !ptEnabled
        ? 'Professional tax is disabled for company.'
        : (rec.deductions?.pt || 0) > 0
        ? `Completed successfully (INR ${rec.deductions.pt})`
        : 'Professional tax is not applicable for employee for this period based on state rules.';

      const lwfMsg = !lwfEnabled
        ? 'Labour Welfare Fund is disabled for company.'
        : (rec.deductions?.lwf || 0) > 0
        ? `Completed successfully (INR ${rec.deductions.lwf})`
        : 'Labour Welfare Fund is not applicable for employee for this period based on state rules.';

      const steps = [
        `Preparing to run for Employee Id ${empId}`,
        'Preparation completed',
        'Processing time data...',
        'Time data processing completed',
        'Processing attendance...',
        'Attendance processing completed',
        'Processing leave policies...',
        'Leave policies processing completed',
        'Calculating attendance summary...',
        'Attendance summary calculation completed',
        'Calculating earnings...',
        'Earnings calculation completed',
        'Calculating deductions...',
        'Deductions calculation completed',
        'Starting ESI calculations...',
        `ESI calculation result: ${esiMsg}`,
        'Starting PF calculations...',
        `PF calculation result: ${pfMsg}`,
        'Calculating Professional Tax deductions...',
        `Professional Tax calculation result: ${ptMsg}`,
        'Calculating Labour Welfare Fund deductions...',
        `Labour Welfare Fund calculation result: ${lwfMsg}`,
        'Calculating Income Tax deductions...',
        'Income Tax calculation completed',
        'Summarizing data for reporting...',
        'Data summarization completed',
        `Payroll run completed for Employee Id ${empId} in ${durationSec} seconds`,
      ];

      steps.forEach((desc) => {
        traceLogs.push({
          sn: snCounter++,
          description: desc,
          timestamp: stepTs,
        });
      });
    });

    traceLogs.push({
      sn: snCounter++,
      description: 'Payroll processing completed',
      timestamp: formatAuditTimestamp(new Date()),
    });

    const runLog = await PayrollExecutionLog.findOneAndUpdate(
      { companyId, runId: activeRunId },
      {
        $set: {
          status: 'Completed',
          tookSecs,
          employeeCount: batchRecordsFinal.length,
          netTotal: batchNetTotal,
          description: `Payroll processed for ${batchRecordsFinal.length} employee(s)${holdSuffix} (${resolvedScopeLabel}) by ${initiatedBy}`,
          traceLogs,
          employeesSummary: batchRecordsFinal.map((r) => ({
            id: r.employeeId || '',
            name: r.employeeName || 'Employee',
            gross: Number(r.earnings?.totalGross ?? r.grossSalary) || 0,
            deductions: Number(r.deductions?.totalDeductions ?? r.totalDeductions) || 0,
            net: Number(r.netSalary) || 0,
            pfEmployee: Number(r.deductions?.pfEmployee) || 0,
            esiEmployee: Number(r.deductions?.esiEmployee) || 0,
            pt: Number(r.deductions?.pt) || 0,
            lwf: Number(r.deductions?.lwf) || 0,
            pfApplicable: Boolean(r.pfApplicable),
            esiApplicable: Boolean(r.esiApplicable),
          })),
        },
      },
      { returnDocument: 'after' }
    );

    return res.status(200).json({
      success: true,
      message: `✓ Payroll for ${getMonthLabel(month)} (${batchRecordsFinal.length} employee${batchRecordsFinal.length === 1 ? '' : 's'}) calculated and saved successfully!${heldEmployees.length > 0 ? ` (${heldEmployees.length} on salary hold excluded)` : ''}`,
      excludedOnHoldCount: heldEmployees.length,
      excludedOnHoldIds: heldEmployees.map(({ emp }) => emp.employeeId || emp.employeeCode || String(emp._id)),
      payrollRun: updatedRun.toJSON(),
      runLog: runLog?.toJSON(),
    });
  } catch (error) {
    console.error('Error running payroll calculation:', error);
    if (activeRunId && scopedCompanyIdForCatch) {
      const tookSecs = Math.max(1, Math.round((Date.now() - startMs) / 1000));
      await PayrollExecutionLog.findOneAndUpdate(
        { companyId: scopedCompanyIdForCatch, runId: activeRunId },
        {
          $set: {
            status: 'Failed',
            tookSecs,
            errorMessage: error.message || 'Execution failed',
          },
        }
      ).exec().catch(() => {});
    }
    return res.status(500).json({
      success: false,
      message: 'Failed to process payroll calculation.',
      error: error.message,
    });
  }
};

/**
 * @desc    Approve or reject monthly payroll run
 * @route   POST /api/payroll/approve
 * @access  Private (Admin)
 */
export const approvePayroll = async (req, res) => {
  try {
    const user = req.user;
    const companyId = resolveScopedCompanyId(req, req.body.companyId);
    const { month, action, remarks } = req.body;

    if (await rejectIfPeriodClosed({ companyId, month }, res, 'approve or alter payroll')) {
      return;
    }

    const isApproved = action !== 'reject';
    const timestamp = new Date().toISOString();

    const payrollRun = await PayrollRun.findOneAndUpdate(
      { companyId, month },
      {
        $set: {
          status: isApproved ? 'Approved' : 'Draft',
          approvalStatus: isApproved ? 'Approved' : 'Rejected',
          approvedBy: isApproved ? user?.name || user?.email || 'Admin' : '',
          approvedAt: isApproved ? timestamp : '',
        },
      },
      { returnDocument: 'after' }
    );

    if (!payrollRun) {
      return res.status(404).json({ success: false, message: 'Payroll run record not found for this month.' });
    }

    return res.status(200).json({
      success: true,
      message: isApproved ? `✓ Payroll for ${getMonthLabel(month)} approved successfully.` : `Payroll for ${getMonthLabel(month)} returned to draft.`,
      payrollRun: payrollRun.toJSON(),
    });
  } catch (error) {
    console.error('Error approving payroll:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to approve payroll.',
      error: error.message,
    });
  }
};

/**
 * @desc    Generate Salary Slips in MongoDB for selected client, selective employees, or all
 * @route   POST /api/payroll/generate-slips
 * @access  Private (Admin)
 */
export const generateSalarySlips = async (req, res) => {
  try {
    const user = req.user;
    const companyId = resolveScopedCompanyId(req, req.body.companyId);
    const { month, client, clientName, clientId, department, generationType, employeeIds } = req.body;

    if (!month) {
      return res.status(400).json({ success: false, message: 'Month is required to generate salary slips.' });
    }

    const periodCfg = await getPeriodConfigForMonth(companyId, month);
    if (periodCfg.isClosed) {
      return res.status(400).json({
        success: false,
        code: 'PERIOD_CLOSED',
        message: `Period ${periodCfg.period?.label || formatShortPeriodLabel(month)} is Closed. Open the period in Payroll > Periods before generating slips.`,
      });
    }

    const holdMap = await buildHoldOverlayMap(companyId, month, periodCfg.endDate);
    let payrollRun = await PayrollRun.findOne({ companyId, month });

    // If no saved payroll run exists for this month, compute on the fly from active non-held employees & attendance
    if (!payrollRun || !payrollRun.records || payrollRun.records.length === 0) {
      const allActiveEmployees = await Employee.find({
        companyId,
        status: { $regex: /^active$/i },
      }).sort({ employeeId: 1 });
      const employees = allActiveEmployees.filter((emp) => !findHoldForEntity(emp, holdMap));

      if (!employees || employees.length === 0) {
        return res.status(allActiveEmployees.length > 0 ? 400 : 404).json({
          success: false,
          message: allActiveEmployees.length > 0
            ? 'All active employees are currently on Salary Hold for this period.'
            : 'No active employees found to generate salary slips.',
        });
      }

      const totalDaysInMonth = periodCfg.totalDaysInMonth;
      const [attendanceList, statutoryRes] = await Promise.all([
        Attendance.find({
          companyId,
          $or: [
            { date: { $gte: periodCfg.startDate, $lte: periodCfg.endDate } },
            { month },
          ],
        }).lean(),
        resolveStatutoryConfig(companyId, req.user?.email),
      ]);

      const statutory = statutoryRes?.config;

      const attendanceMap = new Map();
      for (const a of attendanceList) {
        if (!a.employeeId) continue;
        const key = normalizeId(a.employeeId);
        let list = attendanceMap.get(key);
        if (!list) {
          list = [];
          attendanceMap.set(key, list);
        }
        list.push(a);
      }

      const calculatedRecords = employees.map((emp) => {
        return computeEmployeePayrollCalculations({
          emp,
          attendanceMap,
          statutoryConfig: statutory,
          month,
          totalDaysInMonth,
        });
      });

      const totalGross = calculatedRecords.reduce((sum, r) => sum + (r.earnings?.totalGross || 0), 0);
      const totalDeductions = calculatedRecords.reduce((sum, r) => sum + (r.deductions?.totalDeductions || 0), 0);
      const totalNet = calculatedRecords.reduce((sum, r) => sum + (r.netSalary || 0), 0);

      payrollRun = await PayrollRun.findOneAndUpdate(
        { companyId, month },
        {
          $set: {
            companyId,
            month,
            adminEmail: user?.email || '',
            status: 'Calculated',
            approvalStatus: 'Pending Approval',
            totalEmployees: calculatedRecords.length,
            totalGross,
            totalDeductions,
            totalNet,
            records: calculatedRecords,
          },
        },
        { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
      );
    }

    // Fetch month attendance to ensure only employees with valid attendance records get salary slips generated
    const monthAttendance = await Attendance.find({
      companyId,
      $or: [
        { date: { $gte: periodCfg.startDate, $lte: periodCfg.endDate } },
        { month },
      ],
    }).select('employeeId date status present halfDay late').lean();
    const attendedNormIds = new Set();
    monthAttendance.forEach((a) => {
      if (a.employeeId) attendedNormIds.add(normalizeId(a.employeeId));
    });

    const allEmps = await Employee.find({ companyId })
      .select('-documents -documentList -drivingLicenseCopy')
      .lean();
    const empMap = new Map();
    const attendedEmpIdSet = new Set();

    allEmps.forEach((e) => {
      if (e.employeeId) empMap.set(String(e.employeeId).toLowerCase(), e);
      if (e.employeeCode) empMap.set(String(e.employeeCode).toLowerCase(), e);
      if (e._id) empMap.set(String(e._id).toLowerCase(), e);

      const normId = normalizeId(e.employeeId);
      const normCode = normalizeId(e.employeeCode);
      const normMongoId = normalizeId(e._id);
      if (
        attendedNormIds.has(normId) ||
        attendedNormIds.has(normCode) ||
        attendedNormIds.has(normMongoId)
      ) {
        if (normId) attendedEmpIdSet.add(normId);
        if (normCode) attendedEmpIdSet.add(normCode);
        if (normMongoId) attendedEmpIdSet.add(normMongoId);
      }
    });

    // Filter candidate records as per client, department, selective selection, and active salary holds
    let candidateRecords = [...(payrollRun.records || [])].filter(
      (rec) => !findHoldForEntity(rec, holdMap)
    );

    // 1. Client filter
    const clientTarget = (clientName || client || clientId || '').toString().trim();
    if (clientTarget && !['all', 'all clients', 'all_clients'].includes(clientTarget.toLowerCase())) {
      const ctLower = clientTarget.toLowerCase();
      candidateRecords = candidateRecords.filter((rec) => {
        const cName = (rec.clientName || rec.companyName || '').toLowerCase().trim();
        const cId = (rec.clientId || '').toLowerCase().trim();
        return cName === ctLower || cName.includes(ctLower) || cId === ctLower;
      });
    }

    // 2. Department filter
    const deptTarget = (department || '').toString().trim();
    if (deptTarget && !['all', 'all departments', 'all_departments'].includes(deptTarget.toLowerCase())) {
      const dtLower = deptTarget.toLowerCase();
      candidateRecords = candidateRecords.filter((rec) => {
        return (rec.department || '').toLowerCase().trim() === dtLower;
      });
    }

    // 3. Selective Employees filter
    if (generationType === 'selective' || (Array.isArray(employeeIds) && employeeIds.length > 0)) {
      if (Array.isArray(employeeIds) && employeeIds.length > 0) {
        const idSet = new Set(employeeIds.map((id) => normalizeId(id)));
        candidateRecords = candidateRecords.filter((rec) =>
          idSet.has(normalizeId(rec.employeeId))
        );
      }
      // Strictly verify attendance for selective generation
      const missingAttendance = candidateRecords.filter(
        (rec) => !attendedEmpIdSet.has(normalizeId(rec.employeeId))
      );
      if (missingAttendance.length > 0) {
        const names = missingAttendance.map((r) => `${r.employeeName || r.employeeId} (${r.employeeId})`).join(', ');
        return res.status(400).json({
          success: false,
          message: `Cannot generate salary slip: Attendance data is not present in the database for ${names} for ${getMonthLabel(month)}. Please upload attendance first.`,
        });
      }
    }

    if (candidateRecords.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'No matching employees found for the selected client or criteria to generate salary slips.',
      });
    }

    // Filter candidate records to only those who have recorded attendance and paidDays > 0
    const eligibleRecords = candidateRecords.filter(
      (rec) => attendedEmpIdSet.has(normalizeId(rec.employeeId)) && (rec.paidDays || 0) > 0
    );

    if (eligibleRecords.length === 0) {
      return res.status(400).json({
        success: false,
        message: `Cannot generate salary slips: None of the matching employees have attendance records in the database for ${getMonthLabel(month)}. Please upload or record attendance in Workforce > Attendance before generating salary slips.`,
      });
    }

    // Clean up only the invalid slips previously generated without attendance
    const existingMonthSlips = await SalarySlip.find({ companyId, month });
    const invalidSlipIds = existingMonthSlips
      .filter((s) => !attendedEmpIdSet.has(normalizeId(s.employeeId)))
      .map((s) => s._id);

    if (invalidSlipIds.length > 0) {
      await SalarySlip.deleteMany({ _id: { $in: invalidSlipIds } });
    }

    // Resolve official company details strictly for active tenant
    const companyDoc = await resolveScopedCompanyDoc(companyId);

    const formattedCompAddress = [
      companyDoc?.address,
      companyDoc?.city,
      companyDoc?.state,
      companyDoc?.pinCode,
    ]
      .filter(Boolean)
      .join(', ') || companyDoc?.address || 'Corporate Office';

    const createdSlips = [];
    const generatedDate = new Date().toISOString().split('T')[0];
    const generatedEmpIds = new Set();

    // Fetch statutory configuration & active employees to validate deductions
    const statutory = (await resolveStatutoryConfig(companyId, req.user?.email)).config;
    const pfEnabled = statutory?.pf?.enabled !== false;
    const esiEnabled = statutory?.esi?.enabled !== false;
    const ptEnabled = statutory?.pt?.enabled !== false;
    const ptSlabs = statutory?.ptSlabs || [];
    allEmps.forEach((e) => {
      if (e.employeeId) empMap.set(String(e.employeeId).toLowerCase(), e);
      if (e.employeeCode) empMap.set(String(e.employeeCode).toLowerCase(), e);
    });

    for (let i = 0; i < eligibleRecords.length; i++) {
      const rec = eligibleRecords[i];
      const empDoc = empMap.get(String(rec.employeeId).toLowerCase());
      if (empDoc) {
        if (!rec.deductions) rec.deductions = {};

        const earnedGross = rec.earnings?.totalGross || 0;
        const wageGross = Math.max(0, earnedGross - (Number(rec.earnings?.loanDisbursement) || 0));
        const earnedBasic = rec.earnings?.basic || 0;
        const earnedVda = rec.earnings?.vda || 0;
        const empState = empDoc.state || empDoc.workState || empDoc.siteState || empDoc.siteLocation || empDoc.site || empDoc.presentAddress || empDoc.address || '';

        // PF
        const pfCalc = calculatePF(earnedBasic, earnedVda, empDoc, statutory?.pf, rec.earnings, statutory?.salaryComponents);
        rec.deductions.pfEmployee = pfCalc.employee;
        rec.deductions.pfEmployer = pfCalc.employer;

        // ESI
        const esiCalc = calculateESI(wageGross, Number(empDoc.grossSalary) || wageGross, rec.paidDays || 0, empDoc, statutory?.esi, rec.earnings, statutory?.salaryComponents);
        rec.deductions.esiEmployee = esiCalc.employee;
        rec.deductions.esiEmployer = esiCalc.employer;

        // PT
        const ptWage3 = computePTWageBase({
          emp: empDoc,
          statutoryPt: statutory?.pt,
          monthlyGross: Number(empDoc.grossSalary) || wageGross,
          earnedGross: wageGross,
          monthlyEarnings: { basic: empDoc.basic, vda: empDoc.vda, hra: empDoc.hra, conveyance: empDoc.conveyance, specialAllowance: empDoc.specialAllowance, otherAllowance: empDoc.otherAllowance },
          earnedEarnings: rec.earnings,
          salaryComponentsMaster: statutory?.salaryComponents,
        });
        rec.deductions.pt = calculatePT(ptWage3, empState, ptSlabs, month, ptEnabled, empDoc.gender);

        // TDS
        rec.deductions.tds = calculateTDS(wageGross, empDoc, statutory?.tds);

        // LWF
        const isLwfApplicable = empDoc.lwfApplicable !== false && String(empDoc.lwfApplicable).toLowerCase() !== 'no';
        const lwfCalc = calculateLWF(wageGross, empState, statutory?.lwfRules, month, isLwfApplicable, statutory?.lwf?.enabled !== false);
        rec.deductions.lwf = lwfCalc.employee;

        rec.deductions.totalDeductions =
          (Number(rec.deductions.pfEmployee) || 0) +
          (Number(rec.deductions.esiEmployee) || 0) +
          (Number(rec.deductions.pt) || 0) +
          (Number(rec.deductions.tds) || 0) +
          (Number(rec.deductions.lwf) || 0) +
          (Number(rec.deductions.advances) || 0) +
          (Number(rec.deductions.loanEmi) || 0) +
          (Number(rec.deductions.otherDeductions) || 0);

        rec.netSalary = Math.max(0, (rec.earnings?.totalGross || 0) - rec.deductions.totalDeductions);

        if (!rec.pan && empDoc.pan) rec.pan = empDoc.pan;
        if (!rec.uan && empDoc.uan) rec.uan = empDoc.uan;
        if (!rec.bankName && empDoc.bankName) rec.bankName = empDoc.bankName;
        if (!rec.bankAccountNo && (empDoc.bankAccountNo || empDoc.accountNumber || empDoc.accountNo)) {
          rec.bankAccountNo = empDoc.bankAccountNo || empDoc.accountNumber || empDoc.accountNo;
        }
        if (!rec.ifscCode && (empDoc.ifscCode || empDoc.ifsc)) {
          rec.ifscCode = empDoc.ifscCode || empDoc.ifsc;
        }
      }
    }

    // Sequentially assign company-configured PF (<companyPfCode>/001) & ESI (<companyEsiCode>/001) codes
    applySequentialCompanyStatutoryCodes(eligibleRecords, companyDoc, empMap);

    for (let i = 0; i < eligibleRecords.length; i++) {
      const rec = eligibleRecords[i];
      const empDoc = empMap.get(String(rec.employeeId).toLowerCase());

      const slipNumber = `SLIP-${month.replace('-', '')}-${String(rec.employeeId || i + 1).padStart(4, '0')}`;

      const slip = await SalarySlip.findOneAndUpdate(
        { companyId, employeeId: rec.employeeId, month },
        {
          $set: {
            companyId,
            slipNumber,
            employeeId: rec.employeeId,
            employeeName: rec.employeeName,
            initials: rec.initials || rec.employeeName?.slice(0, 2)?.toUpperCase() || 'EM',
            month,
            monthLabel: getMonthLabel(month),
            designation: rec.designation,
            department: rec.department,
            clientName: rec.clientName,
            site: rec.site,
            bankName: rec.bankName || empDoc?.bankName || '',
            bankAccountNo: rec.bankAccountNo || empDoc?.bankAccountNo || empDoc?.accountNumber || empDoc?.accountNo || '',
            ifscCode: rec.ifscCode || empDoc?.ifscCode || empDoc?.ifsc || '',
            pan: rec.pan || empDoc?.pan || '',
            uan: rec.uan || empDoc?.uan || '',
            pfNo: rec.pfNo,
            pfNumber: rec.pfNumber || rec.pfNo,
            esicNo: rec.esicNo,
            esiNumber: rec.esiNumber || rec.esicNo,
            employerPfCode: companyDoc?.employerPfCode || '',
            employerEsiCode: companyDoc?.employerEsiCode || '',
            pfApplicable: rec.pfApplicable,
            esiApplicable: rec.esiApplicable,
            workingDays: rec.totalDaysInMonth,
            presentDays: rec.presentDays,
            paidDays: rec.paidDays,
            lopDays: rec.lopDays,
            grossSalary: rec.earnings?.totalGross || 0,
            totalDeductions: rec.deductions?.totalDeductions || 0,
            netSalary: rec.netSalary || 0,
            earningsBreakdown: rec.earnings || {},
            deductionsBreakdown: rec.deductions || {},
            companyName: companyDoc?.name || rec.companyName || '',
            companyAddress: formattedCompAddress,
            companyEmail: companyDoc?.email || '',
            companyPhone: companyDoc?.phone || '',
            companyGstin: companyDoc?.gstin || '',
            companyPan: companyDoc?.pan || '',
            companyLogo: companyDoc?.logo || null,
            status: 'Generated',
            generatedDate,
          },
        },
        { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
      );

      createdSlips.push(slip.toJSON());
      generatedEmpIds.add(rec.employeeId);
    }

    // Update the status and corrected deductions in the payrollRun document to 'Processed'
    if (payrollRun && payrollRun.records) {
      payrollRun.records.forEach((r) => {
        if (generatedEmpIds.has(r.employeeId)) {
          r.status = 'Processed';
          const updatedCandidate = candidateRecords.find((c) => c.employeeId === r.employeeId);
          if (updatedCandidate) {
            r.deductions = updatedCandidate.deductions;
            r.netSalary = updatedCandidate.netSalary;
          }
        }
      });
      payrollRun.totalDeductions = payrollRun.records.reduce((sum, r) => sum + (r.deductions?.totalDeductions || 0), 0);
      payrollRun.totalNet = payrollRun.records.reduce((sum, r) => sum + (r.netSalary || 0), 0);
      const allProcessed = payrollRun.records.every((r) => r.status === 'Processed' || r.status === 'processed');
      if (allProcessed) {
        payrollRun.status = 'Processed';
      }
      await payrollRun.save();
    }

    return res.status(200).json({
      success: true,
      message: `✓ Generated ${createdSlips.length} salary slip${createdSlips.length === 1 ? '' : 's'} for ${getMonthLabel(month)} successfully!`,
      count: createdSlips.length,
      slips: createdSlips,
    });
  } catch (error) {
    console.error('Error generating salary slips:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to generate salary slips.',
      error: error.message,
    });
  }
};

/**
 * @desc    Get Salary Slips from MongoDB
 * @route   GET /api/payroll/salary-slips
 * @access  Private
 */
export const getSalarySlips = async (req, res) => {
  try {
    const user = req.user;
    const companyId = resolveScopedCompanyId(req, req.query.companyId);
    const { month, employeeId, search, client, clientName, department } = req.query;

    const query = {};
    if (month) query.month = month;

    if (user.role === 'employee') {
      const empId = (user.employeeId || user.id || employeeId || '').toString().trim();
      if (empId) {
        query.employeeId = { $regex: new RegExp(`^${empId}$`, 'i') };
      }
      query.companyId = user.companyId || companyId;
    } else {
      if (companyId) query.companyId = companyId;
      if (employeeId) {
        query.employeeId = { $regex: new RegExp(`^${employeeId.trim()}$`, 'i') };
      }
    }

    const cTarget = (clientName || client || '').toString().trim();
    if (cTarget && !['all', 'all clients', 'all_clients'].includes(cTarget.toLowerCase())) {
      query.clientName = { $regex: new RegExp(cTarget, 'i') };
    }

    if (department && !['all', 'all departments', 'all_departments'].includes(department.toLowerCase().trim())) {
      query.department = { $regex: new RegExp(`^${department.trim()}$`, 'i') };
    }

    if (search) {
      const searchRegex = new RegExp(search, 'i');
      query.$or = [{ employeeName: searchRegex }, { employeeId: searchRegex }, { slipNumber: searchRegex }];
    }

    // Resolve official company details strictly for active tenant
    const companyDoc = await resolveScopedCompanyDoc(companyId);

    const formattedCompAddress = [
      companyDoc?.address,
      companyDoc?.city,
      companyDoc?.state,
      companyDoc?.pinCode,
    ]
      .filter(Boolean)
      .join(', ') || companyDoc?.address || '';

    // Fetch month attendance to ensure only employees with valid attendance records have salary slips displayed
    const attQuery = { companyId };
    if (month) attQuery.date = { $gte: `${month}-01`, $lte: `${month}-31` };
    const monthAttendance = await Attendance.find(attQuery).select('employeeId date status present halfDay late').lean();

    const attendedNormIds = new Set();
    monthAttendance.forEach((a) => {
      if (a.employeeId) attendedNormIds.add(normalizeId(a.employeeId));
    });

    const allEmpsList = await Employee.find({ companyId })
      .select('-documents -documentList -drivingLicenseCopy')
      .lean();
    const attendedEmpIdSet = new Set();
    allEmpsList.forEach((e) => {
      const normId = normalizeId(e.employeeId);
      const normCode = normalizeId(e.employeeCode);
      const normMongoId = normalizeId(e._id);
      if (
        attendedNormIds.has(normId) ||
        attendedNormIds.has(normCode) ||
        attendedNormIds.has(normMongoId)
      ) {
        if (normId) attendedEmpIdSet.add(normId);
        if (normCode) attendedEmpIdSet.add(normCode);
        if (normMongoId) attendedEmpIdSet.add(normMongoId);
      }
    });

    // Query salary slips from database
    const rawSlips = await SalarySlip.find(query).sort({ month: -1, employeeId: 1 });

    // Clean up only the invalid slips whose employee has NO attendance in this month
    if (month && attendedNormIds.size > 0) {
      const invalidSlipIds = rawSlips
        .filter((s) => s.month === month && !attendedEmpIdSet.has(normalizeId(s.employeeId)))
        .map((s) => s._id);

      if (invalidSlipIds.length > 0) {
        await SalarySlip.deleteMany({ _id: { $in: invalidSlipIds } });
      }
    }

    // Filter out slips belonging to employees without attendance
    const slips = rawSlips.filter((s) => {
      if (month && attendedNormIds.size > 0) {
        return attendedEmpIdSet.has(normalizeId(s.employeeId));
      }
      return true;
    });

    const existingMonths = new Set(slips.map((s) => s.month));

    // Also check if live PayrollRun has calculated/approved records for this employee that are not yet in SalarySlip
    const targetEmpId = (user.role === 'employee' ? (user.employeeId || user.id) : (employeeId || '')).toString().trim();
    const synthesizedFromPayroll = [];

    if (targetEmpId) {
      const runQuery = {
        companyId,
        'records.employeeId': { $regex: new RegExp(`^${targetEmpId}$`, 'i') },
      };
      if (month) runQuery.month = month;

      const payrollRuns = await PayrollRun.find(runQuery).sort({ month: -1 });

      for (const pr of payrollRuns) {
        if (!existingMonths.has(pr.month)) {
          const rec = (pr.records || []).find(
            (r) => String(r.employeeId).toLowerCase() === targetEmpId.toLowerCase()
          );
          if (rec && rec.hasAttendance !== false && (rec.paidDays || 0) > 0 && attendedEmpIdSet.has(normalizeId(rec.employeeId))) {
            synthesizedFromPayroll.push({
              _id: `slip-run-${pr.month}-${rec.employeeId}`,
              id: `slip-run-${pr.month}-${rec.employeeId}`,
              companyId: pr.companyId || companyId,
              slipNumber: `PAY-${pr.month.replace('-', '')}-${String(rec.employeeId).replace(/[^A-Za-z0-9]/g, '')}`,
              employeeId: rec.employeeId,
              employeeName: rec.employeeName,
              initials: rec.initials || (rec.employeeName || 'EM').slice(0, 2).toUpperCase(),
              month: pr.month,
              monthLabel: pr.monthLabel || getMonthLabel(pr.month),
              salaryMonth: pr.monthLabel || getMonthLabel(pr.month),
              designation: rec.designation || 'Staff',
              department: rec.department || 'Operations',
              clientName: rec.clientName || companyDoc?.name || '',
              site: rec.site || 'Main Site',
              bankName: rec.bankName || '',
              bankAccountNo: rec.bankAccountNo || '',
              pan: rec.pan || '',
              uan: rec.uan || '',
              pfNo: rec.pfNo || '',
              esicNo: rec.esicNo || '',
              workingDays: rec.totalDaysInMonth || 30,
              presentDays: rec.presentDays || 0,
              paidDays: rec.paidDays || 0,
              lopDays: rec.lopDays || 0,
              grossSalary: rec.earnings?.totalGross || 0,
              totalDeductions: rec.deductions?.totalDeductions || 0,
              netSalary: rec.netSalary || 0,
              earningsBreakdown: rec.earnings || {},
              deductionsBreakdown: rec.deductions || {},
              status: pr.approvalStatus === 'Approved' || pr.status === 'Processed' ? 'Generated' : 'Pending',
              generatedDate: pr.approvedAt ? pr.approvedAt.split('T')[0] : (pr.updatedAt ? pr.updatedAt.toISOString().split('T')[0] : ''),
            });
            existingMonths.add(pr.month);
          }
        }
      }
    }

    const allSlips = [...slips.map((s) => s.toJSON()), ...synthesizedFromPayroll].sort((a, b) => (b.month || '').localeCompare(a.month || ''));

    // Fetch statutory configuration & active employees to sanitize any old stale slips
    const statutory = (await resolveStatutoryConfig(companyId, req.user?.email)).config;
    const pfEnabled = statutory?.pf?.enabled !== false;
    const esiEnabled = statutory?.esi?.enabled !== false;
    const ptEnabled = statutory?.pt?.enabled !== false;
    const ptSlabs = statutory?.ptSlabs || [];

    const employees = allEmpsList;
    const empMap = new Map();
    employees.forEach((e) => {
      if (e.employeeId) empMap.set(String(e.employeeId).toLowerCase(), e);
      if (e.employeeCode) empMap.set(String(e.employeeCode).toLowerCase(), e);
    });

    // Fetch all PayrollPeriod configurations for this company to resolve Provisional status and Reporting visibility
    const companyPeriods = await PayrollPeriod.find({ companyId, isDeleted: { $ne: true } }).lean();
    const periodByMonthMap = new Map();
    companyPeriods.forEach((p) => {
      if (p.monthCode) periodByMonthMap.set(p.monthCode, p);
    });

    const enrichedSlips = allSlips
      .filter((json) => {
        // Employee Portal / Workman Application visibility check:
        // Only show months where Reporting option is toggled ON under Payroll > Periods
        if (user.role === 'employee') {
          const p = periodByMonthMap.get(json.month);
          return Boolean(p?.reporting);
        }
        return true;
      })
      .map((json) => {
        const periodInfo = periodByMonthMap.get(json.month);
        const periodStatus = periodInfo?.status || 'Open';
        const isProvisional = periodStatus !== 'Closed';
        const reportingEnabled = Boolean(periodInfo?.reporting);

        const empDoc = empMap.get(String(json.employeeId).toLowerCase());
      const earnings = json.earningsBreakdown || json.earnings || {};
      const deductions = { ...(json.deductionsBreakdown || json.deductions || {}) };
      let grossSalary = json.grossSalary || earnings.totalGross || 0;

      if (empDoc) {
        if (!json.bankAccountNo && (empDoc.bankAccountNo || empDoc.accountNumber || empDoc.accountNo)) {
          json.bankAccountNo = empDoc.bankAccountNo || empDoc.accountNumber || empDoc.accountNo;
        }
        if (!json.bankName && empDoc.bankName) {
          json.bankName = empDoc.bankName;
        }
        if (!json.ifscCode && (empDoc.ifscCode || empDoc.ifsc)) {
          json.ifscCode = empDoc.ifscCode || empDoc.ifsc;
        }
        if (!json.pan && empDoc.pan) json.pan = empDoc.pan;
        if (!json.uan && empDoc.uan) json.uan = empDoc.uan;
        if (!json.pfNo && empDoc.pfNo) json.pfNo = empDoc.pfNo;
        if (!json.esicNo && empDoc.esicNo) json.esicNo = empDoc.esicNo;

        const earnedBasic = earnings.basic || 0;
        const earnedVda = earnings.vda || 0;
        const empState = empDoc.state || empDoc.workState || empDoc.siteState || empDoc.siteLocation || empDoc.site || empDoc.presentAddress || empDoc.address || '';

        let modified = false;

        // PF
        const pfCalc = calculatePF(earnedBasic, earnedVda, empDoc, statutory?.pf, earnings, statutory?.salaryComponents);
        if (Number(deductions.pfEmployee || 0) !== pfCalc.employee || Number(deductions.pfEmployer || 0) !== pfCalc.employer) {
          deductions.pfEmployee = pfCalc.employee;
          deductions.pfEmployer = pfCalc.employer;
          modified = true;
        }

        // ESI
        const esiCalc = calculateESI(grossSalary, Number(empDoc.grossSalary) || grossSalary, json.paidDays || 30, empDoc, statutory?.esi, earnings, statutory?.salaryComponents);
        if (Number(deductions.esiEmployee || 0) !== esiCalc.employee || Number(deductions.esiEmployer || 0) !== esiCalc.employer) {
          deductions.esiEmployee = esiCalc.employee;
          deductions.esiEmployer = esiCalc.employer;
          modified = true;
        }

        // PT
        const ptWage4 = computePTWageBase({
          emp: empDoc,
          statutoryPt: statutory?.pt,
          monthlyGross: Number(empDoc.grossSalary) || grossSalary,
          earnedGross: grossSalary,
          monthlyEarnings: { basic: empDoc.basic, vda: empDoc.vda, hra: empDoc.hra, conveyance: empDoc.conveyance, specialAllowance: empDoc.specialAllowance, otherAllowance: empDoc.otherAllowance },
          earnedEarnings: earnings,
          salaryComponentsMaster: statutory?.salaryComponents,
        });
        const correctPt = calculatePT(ptWage4, empState, ptSlabs, json.month, ptEnabled, empDoc.gender);
        if ((Number(deductions.pt) || 0) !== correctPt) {
          deductions.pt = correctPt;
          modified = true;
        }

        // TDS
        const correctTds = calculateTDS(grossSalary, empDoc, statutory?.tds);
        if ((Number(deductions.tds) || 0) !== correctTds) {
          deductions.tds = correctTds;
          modified = true;
        }

        // LWF
        const isLwfApplicable = empDoc.lwfApplicable !== false && String(empDoc.lwfApplicable).toLowerCase() !== 'no';
        const lwfCalc = calculateLWF(grossSalary, empState, statutory?.lwfRules, json.month, isLwfApplicable, statutory?.lwf?.enabled !== false);
        if ((Number(deductions.lwf) || 0) !== lwfCalc.employee) {
          deductions.lwf = lwfCalc.employee;
          modified = true;
        }

        if (modified) {
          const totalDeductions =
            (Number(deductions.pfEmployee) || 0) +
            (Number(deductions.esiEmployee) || 0) +
            (Number(deductions.pt) || 0) +
            (Number(deductions.tds) || 0) +
            (Number(deductions.lwf) || 0) +
            (Number(deductions.advances) || 0) +
            (Number(deductions.loanEmi) || 0) +
            (Number(deductions.otherDeductions) || 0);

          json.totalDeductions = totalDeductions;
          json.netSalary = Math.max(0, grossSalary - totalDeductions);
          json.deductionsBreakdown = deductions;
          json.deductions = deductions;

          // Asynchronously persist the correction back to the SalarySlip collection in MongoDB
          if (json._id && !String(json._id).startsWith('slip-run-')) {
            SalarySlip.findByIdAndUpdate(json._id, {
              $set: {
                totalDeductions,
                netSalary: json.netSalary,
                deductionsBreakdown: deductions,
                bankAccountNo: json.bankAccountNo,
                bankName: json.bankName,
                ifscCode: json.ifscCode,
                pan: json.pan,
                uan: json.uan,
                pfNo: json.pfNo,
                esicNo: json.esicNo,
              },
            }).exec().catch(() => { });
          }
        }
      }

      return {
        ...json,
        periodStatus,
        isProvisional,
        reportingEnabled,
        salaryMonth: json.monthLabel || (json.month ? getMonthLabel(json.month) : 'Current Month'),
        companyName: json.companyName || companyDoc?.name || '',
        companyAddress: json.companyAddress || formattedCompAddress,
        companyEmail: json.companyEmail || companyDoc?.email || '',
        companyPhone: json.companyPhone || companyDoc?.phone || '',
        companyGstin: json.companyGstin || companyDoc?.gstin || '',
        companyPan: json.companyPan || companyDoc?.pan || '',
        companyLogo: json.companyLogo || companyDoc?.logo || null,
        earnings,
        deductions,
      };
    });

    // Sequentially assign company PF and ESI codes to all retrieved slips
    applySequentialCompanyStatutoryCodes(enrichedSlips, companyDoc, empMap);

    // Asynchronously synchronize sequential statutory codes back to MongoDB SalarySlip collection
    enrichedSlips.forEach((s) => {
      if (s._id && !String(s._id).startsWith('slip-run-')) {
        SalarySlip.findByIdAndUpdate(s._id, {
          $set: {
            pfNo: s.pfNo,
            pfNumber: s.pfNumber || s.pfNo,
            esicNo: s.esicNo,
            esiNumber: s.esiNumber || s.esicNo,
            employerPfCode: s.employerPfCode,
            employerEsiCode: s.employerEsiCode,
            pfApplicable: s.pfApplicable,
            esiApplicable: s.esiApplicable,
          },
        }).exec().catch(() => { });
      }
    });

    return res.status(200).json({
      success: true,
      count: enrichedSlips.length,
      slips: enrichedSlips,
    });
  } catch (error) {
    console.error('Error fetching salary slips:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch salary slips.',
      error: error.message,
    });
  }
};

/**
 * @desc    Get Rate Revisions from MongoDB
 * @route   GET /api/payroll/rate-revisions
 * @access  Private
 */
export const getRateRevisions = async (req, res) => {
  try {
    const companyId = resolveScopedCompanyId(req, req.query.companyId);
    const revisions = await RateRevision.find({ companyId }).sort({ createdAt: -1 });

    return res.status(200).json({
      success: true,
      count: revisions.length,
      revisions: revisions.map((r) => r.toJSON()),
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to fetch rate revisions.', error: error.message });
  }
};

/**
 * @desc    Create / Update Rate Revision in MongoDB
 * @route   POST /api/payroll/rate-revisions
 * @access  Private (Admin)
 */
export const saveRateRevision = async (req, res) => {
  try {
    const user = req.user;
    const companyId = resolveScopedCompanyId(req, req.body.companyId);
    const data = req.body;

    const revisionId = data.revisionId || `REV-${Date.now()}`;
    if (data.effectiveDate && (await rejectIfPeriodClosed({ companyId, date: data.effectiveDate }, res, 'modify rate revisions'))) {
      return;
    }
    const previousGross = Number(data.previousGross) || 0;
    const revisedGross = Number(data.revisedGross) || 0;
    const incrementAmount = Math.max(0, revisedGross - previousGross);
    const incrementPercentage = previousGross > 0 ? Number(((incrementAmount / previousGross) * 100).toFixed(2)) : 0;

    const revision = await RateRevision.findOneAndUpdate(
      { companyId, revisionId },
      {
        $set: {
          companyId,
          revisionId,
          employeeId: data.employeeId,
          employeeName: data.employeeName,
          designation: data.designation,
          department: data.department,
          clientName: data.clientName,
          previousGross,
          revisedGross,
          incrementAmount,
          incrementPercentage,
          effectiveDate: data.effectiveDate || new Date().toISOString().split('T')[0],
          reason: data.reason || 'Wage Revision',
          approvedBy: user?.name || 'Admin',
          status: data.status || 'Approved',
          remarks: data.remarks || '',
        },
      },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
    );

    // If applied, update Employee collection gross salary as well
    if (revision.status === 'Approved' || revision.status === 'Applied') {
      const cb = data.componentBreakdown;
      const componentUpdate = cb
        ? {
            grossSalary: revisedGross,
            basic: Number(cb.basic) || 0,
            vda: Number(cb.vda) || 0,
            hra: Number(cb.hra) || 0,
            conveyance: Number(cb.conveyance) || 0,
            specialAllowance: Number(cb.specialAllowance) || 0,
            otherAllowance: Number(cb.otherAllowance) || 0,
            salaryEffectiveFrom: data.effectiveDate,
          }
        : {
            grossSalary: revisedGross,
            basic: Math.round(revisedGross * 0.5),
            hra: Math.round(revisedGross * 0.2),
            vda: Math.round(revisedGross * 0.15),
            otherAllowance: Math.round(revisedGross * 0.15),
            salaryEffectiveFrom: data.effectiveDate,
          };

      await Employee.findOneAndUpdate(
        { companyId, employeeId: data.employeeId },
        { $set: componentUpdate }
      );
    }

    return res.status(200).json({
      success: true,
      message: '✓ Rate revision saved and employee salary updated in database.',
      revision: revision.toJSON(),
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to save rate revision.', error: error.message });
  }
};

/**
 * @desc    Delete Rate Revision from MongoDB
 * @route   DELETE /api/payroll/rate-revisions/:id
 * @access  Private (Admin)
 */
export const deleteRateRevision = async (req, res) => {
  try {
    const companyId = resolveScopedCompanyId(req, req.query.companyId);
    const { id } = req.params;

    await RateRevision.deleteOne({ companyId, $or: [{ _id: mongoose.Types.ObjectId.isValid(id) ? id : null }, { revisionId: id }] });
    return res.status(200).json({ success: true, message: '✓ Rate revision deleted.' });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to delete rate revision.', error: error.message });
  }
};

/**
 * @desc    Get Arrears from MongoDB
 * @route   GET /api/payroll/arrears
 * @access  Private
 */
export const getArrears = async (req, res) => {
  try {
    const companyId = resolveScopedCompanyId(req, req.query.companyId);
    const arrears = await Arrear.find({ companyId }).sort({ createdAt: -1 });

    return res.status(200).json({
      success: true,
      count: arrears.length,
      arrears: arrears.map((a) => a.toJSON()),
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to fetch arrears.', error: error.message });
  }
};

/**
 * @desc    Save Arrear Record in MongoDB
 * @route   POST /api/payroll/arrears
 * @access  Private (Admin)
 */
export const saveArrear = async (req, res) => {
  try {
    const user = req.user;
    const companyId = resolveScopedCompanyId(req, req.body.companyId);
    const data = req.body;

    const arrearId = data.arrearId || `ARR-${Date.now()}`;
    const monthlyDifference = Number(data.monthlyDifference) || 0;
    const monthsCount = Number(data.monthsCount) || 1;
    const totalArrearAmount = Number(data.totalArrearAmount) || (monthlyDifference * monthsCount);

    const arrear = await Arrear.findOneAndUpdate(
      { companyId, arrearId },
      {
        $set: {
          companyId,
          arrearId,
          employeeId: data.employeeId,
          employeeName: data.employeeName,
          designation: data.designation,
          department: data.department,
          fromMonth: data.fromMonth,
          toMonth: data.toMonth,
          monthsCount,
          monthlyDifference,
          totalArrearAmount,
          disbursementMonth: data.disbursementMonth,
          payoutMode: data.payoutMode || 'payroll',
          payoutDate: data.payoutDate || '',
          componentBreakdown: data.componentBreakdown || {},
          monthlyBreakdown: Array.isArray(data.monthlyBreakdown) ? data.monthlyBreakdown : [],
          reason: data.reason || 'Retrospective Wage Revision',
          status: data.status || 'Pending',
          approvedBy: user?.name || 'Admin',
          remarks: data.remarks || '',
        },
      },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
    );

    return res.status(200).json({
      success: true,
      message: '✓ Arrear calculation saved to database.',
      arrear: arrear.toJSON(),
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to save arrear record.', error: error.message });
  }
};

/**
 * @desc    Delete Arrear Record from MongoDB
 * @route   DELETE /api/payroll/arrears/:id
 * @access  Private (Admin)
 */
export const deleteArrear = async (req, res) => {
  try {
    const companyId = resolveScopedCompanyId(req, req.query.companyId);
    const { id } = req.params;

    await Arrear.deleteOne({ companyId, $or: [{ _id: mongoose.Types.ObjectId.isValid(id) ? id : null }, { arrearId: id }] });
    return res.status(200).json({ success: true, message: '✓ Arrear record deleted.' });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to delete arrear record.', error: error.message });
  }
};

/**
 * @desc    Delete a Salary Slip from MongoDB
 * @route   DELETE /api/payroll/salary-slips/:id
 * @access  Private (Admin, Superadmin, HR)
 */
export const deleteSalarySlip = async (req, res) => {
  try {
    const companyId = resolveScopedCompanyId(req, req.query.companyId);
    const { id } = req.params;

    const query = { companyId };
    if (mongoose.isValidObjectId(id)) {
      query._id = id;
    } else {
      query.$or = [{ slipNumber: id }, { employeeId: id }];
    }

    const deleted = await SalarySlip.findOneAndDelete(query);
    if (!deleted) {
      return res.status(404).json({ success: false, message: 'Salary slip not found.' });
    }

    return res.status(200).json({
      success: true,
      message: 'Salary slip deleted successfully from database.',
    });
  } catch (error) {
    console.error('Error deleting salary slip:', error);
    return res.status(500).json({ success: false, message: 'Failed to delete salary slip.', error: error.message });
  }
};

// =========================================================================
// PAYROLL PERIODS ("NEW MONTH CREATE") — 100% Dynamic & Company-Isolated
// =========================================================================

/**
 * Helper: find a PayrollPeriod belonging strictly to companyId by _id or monthCode
 */
const findScopedPeriod = async (companyId, idOrMonthCode) => {
  const orConditions = [{ monthCode: idOrMonthCode }];
  if (mongoose.isValidObjectId(idOrMonthCode)) {
    orConditions.unshift({ _id: idOrMonthCode });
  }
  return PayrollPeriod.findOne({ companyId, isDeleted: { $ne: true }, $or: orConditions });
};

/**
 * @desc    Get all payroll periods for the active company (bootstrapping from real DB months only on first ever load)
 * @route   GET /api/payroll/periods
 * @access  Private
 */
export const getPayrollPeriods = async (req, res) => {
  try {
    const companyId = resolveScopedCompanyId(req, req.query.companyId);
    const { year } = req.query;

    // One-time bootstrap per company: only if ZERO PayrollPeriod docs exist at all (even deleted ones)
    const anyExistingCount = await PayrollPeriod.countDocuments({ companyId });
    if (anyExistingCount === 0) {
      const [attRecords, payrollRuns] = await Promise.all([
        Attendance.find({ companyId }).select('month date').lean(),
        PayrollRun.find({ companyId }).select('month status approvalStatus').lean(),
      ]);

      const discoveredMonths = new Map();
      payrollRuns.forEach((pr) => {
        if (pr.month && /^\d{4}-\d{2}$/.test(pr.month)) {
          discoveredMonths.set(pr.month, {
            isClosed: false,
            reporting: pr.approvalStatus === 'Approved' || pr.status === 'Processed',
          });
        }
      });

      attRecords.forEach((a) => {
        const m = (a.month && /^\d{4}-\d{2}$/.test(a.month))
          ? a.month
          : (a.date && /^\d{4}-\d{2}/.test(a.date) ? a.date.slice(0, 7) : '');
        if (m && !discoveredMonths.has(m)) {
          discoveredMonths.set(m, { isClosed: false, reporting: false });
        }
      });

      if (discoveredMonths.size > 0) {
        const docs = Array.from(discoveredMonths.entries()).map(([monthCode, meta]) => {
          const [y, m] = monthCode.split('-').map(Number);
          const daysInM = getDaysInMonthString(monthCode);
          return {
            companyId,
            monthCode,
            label: formatShortPeriodLabel(monthCode),
            year: y,
            month: m,
            startDate: `${monthCode}-01`,
            endDate: `${monthCode}-${String(daysInM).padStart(2, '0')}`,
            days: daysInM,
            customDays: false,
            differentCalendarMonth: false,
            isEdited: false,
            status: meta.isClosed ? 'Closed' : 'Open',
            reporting: Boolean(meta.reporting),
            isDeleted: false,
            createdBy: req.user?.email || '',
          };
        });
        await PayrollPeriod.insertMany(docs, { ordered: false }).catch(() => {});
      }
    }

    const query = { companyId, isDeleted: { $ne: true } };
    if (year) query.year = Number(year);

    const periods = await PayrollPeriod.find(query).sort({ monthCode: -1 });
    return res.status(200).json({
      success: true,
      companyId,
      count: periods.length,
      periods: periods.map((p) => p.toJSON()),
    });
  } catch (error) {
    console.error('Error fetching payroll periods:', error);
    return res.status(500).json({ success: false, message: 'Failed to fetch payroll periods.', error: error.message });
  }
};

/**
 * @desc    Create a new payroll period for the active company
 * @route   POST /api/payroll/periods
 * @access  Private (Admin)
 */
export const createPayrollPeriod = async (req, res) => {
  try {
    const companyId = resolveScopedCompanyId(req, req.body.companyId);
    const {
      label,
      monthCode: bodyMonthCode,
      year: bodyYear,
      month: bodyMonth,
      startDate,
      endDate,
      days,
      customDays = false,
      differentCalendarMonth = false,
    } = req.body;

    if (!startDate || !endDate || endDate < startDate) {
      return res.status(400).json({ success: false, message: 'End date must be on or after start date.' });
    }

    const [startY, startM] = startDate.split('-').map(Number);
    const finalYear = differentCalendarMonth && bodyYear ? Number(bodyYear) : startY;
    const finalMonth = differentCalendarMonth && bodyMonth ? Number(bodyMonth) : startM;
    const monthCode = bodyMonthCode || `${finalYear}-${String(finalMonth).padStart(2, '0')}`;

    const duplicate = await PayrollPeriod.findOne({ companyId, monthCode, isDeleted: { $ne: true } });
    if (duplicate) {
      return res.status(400).json({
        success: false,
        message: `Period ${duplicate.label || formatShortPeriodLabel(monthCode)} already exists for this company.`,
      });
    }

    const spanDays = computePeriodDaySpan(startDate, endDate);
    const finalDays = customDays && days ? Number(days) : spanDays;

    if (customDays && (!Number.isInteger(finalDays) || finalDays < 20 || finalDays > 31)) {
      return res.status(400).json({ success: false, message: 'Custom days must be between 20 and 31.' });
    }

    const period = await PayrollPeriod.findOneAndUpdate(
      { companyId, monthCode },
      {
        $set: {
          companyId,
          monthCode,
          label: (label && label.trim()) || formatShortPeriodLabel(monthCode),
          year: finalYear,
          month: finalMonth,
          startDate,
          endDate,
          days: finalDays,
          customDays: Boolean(customDays),
          differentCalendarMonth: Boolean(differentCalendarMonth),
          isEdited: false,
          status: 'Open',
          reporting: false,
          isDeleted: false,
          createdBy: req.user?.email || '',
        },
      },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
    );

    return res.status(201).json({
      success: true,
      message: `Period ${period.label} created successfully.`,
      period: period.toJSON(),
    });
  } catch (error) {
    console.error('Error creating payroll period:', error);
    return res.status(500).json({ success: false, message: 'Failed to create payroll period.', error: error.message });
  }
};

/**
 * @desc    Update an existing payroll period for the active company
 * @route   PUT /api/payroll/periods/:id
 * @access  Private (Admin)
 */
export const updatePayrollPeriod = async (req, res) => {
  try {
    const companyId = resolveScopedCompanyId(req, req.body.companyId);
    const { id } = req.params;
    const period = await findScopedPeriod(companyId, id);

    if (!period) {
      return res.status(404).json({ success: false, message: 'Payroll period not found for this company.' });
    }

    const {
      label,
      year: bodyYear,
      month: bodyMonth,
      startDate,
      endDate,
      days,
      customDays = false,
      differentCalendarMonth = false,
    } = req.body;

    if (!startDate || !endDate || endDate < startDate) {
      return res.status(400).json({ success: false, message: 'End date must be on or after start date.' });
    }

    const [startY, startM] = startDate.split('-').map(Number);
    const nextYear = differentCalendarMonth && bodyYear ? Number(bodyYear) : startY;
    const nextMonth = differentCalendarMonth && bodyMonth ? Number(bodyMonth) : startM;
    const nextMonthCode = `${nextYear}-${String(nextMonth).padStart(2, '0')}`;

    if (nextMonthCode !== period.monthCode) {
      const collision = await PayrollPeriod.findOne({
        companyId,
        monthCode: nextMonthCode,
        isDeleted: { $ne: true },
        _id: { $ne: period._id },
      });
      if (collision) {
        return res.status(400).json({
          success: false,
          message: `Period ${formatShortPeriodLabel(nextMonthCode)} already exists for this company.`,
        });
      }
    }

    const spanDays = computePeriodDaySpan(startDate, endDate);
    const finalDays = customDays && days ? Number(days) : spanDays;

    if (customDays && (!Number.isInteger(finalDays) || finalDays < 20 || finalDays > 31)) {
      return res.status(400).json({ success: false, message: 'Custom days must be between 20 and 31.' });
    }

    period.monthCode = nextMonthCode;
    period.year = nextYear;
    period.month = nextMonth;
    period.label = (label && label.trim()) || formatShortPeriodLabel(nextMonthCode);
    period.startDate = startDate;
    period.endDate = endDate;
    period.days = finalDays;
    period.customDays = Boolean(customDays);
    period.differentCalendarMonth = Boolean(differentCalendarMonth);
    period.isEdited = true;
    await period.save();

    return res.status(200).json({
      success: true,
      message: `Period ${period.label} updated successfully.`,
      period: period.toJSON(),
    });
  } catch (error) {
    console.error('Error updating payroll period:', error);
    return res.status(500).json({ success: false, message: 'Failed to update payroll period.', error: error.message });
  }
};

/**
 * @desc    Toggle Open / Closed status for a payroll period (auto-creating if toggled from RunPayroll by monthCode)
 * @route   PATCH /api/payroll/periods/:id/status
 * @access  Private (Admin)
 */
export const togglePayrollPeriodStatus = async (req, res) => {
  try {
    const companyId = resolveScopedCompanyId(req, req.body.companyId);
    const { id } = req.params;
    let period = await findScopedPeriod(companyId, id);

    if (!period && /^\d{4}-\d{2}$/.test(id)) {
      const [y, m] = id.split('-').map(Number);
      const daysInM = getDaysInMonthString(id);
      period = await PayrollPeriod.findOneAndUpdate(
        { companyId, monthCode: id },
        {
          $set: {
            companyId,
            monthCode: id,
            label: formatShortPeriodLabel(id),
            year: y,
            month: m,
            startDate: `${id}-01`,
            endDate: `${id}-${String(daysInM).padStart(2, '0')}`,
            days: daysInM,
            status: 'Open',
            reporting: false,
            isDeleted: false,
            createdBy: req.user?.email || '',
          },
        },
        { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
      );
    }

    if (!period) {
      return res.status(404).json({ success: false, message: 'Payroll period not found.' });
    }

    const nextStatus = req.body.status || (period.status === 'Closed' ? 'Open' : 'Closed');
    period.status = nextStatus;
    await period.save();

    return res.status(200).json({
      success: true,
      message: `Period ${period.label} is now ${nextStatus}.`,
      period: period.toJSON(),
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to update period status.', error: error.message });
  }
};

/**
 * @desc    Toggle Reporting visibility for a payroll period
 * @route   PATCH /api/payroll/periods/:id/reporting
 * @access  Private (Admin)
 */
export const togglePayrollPeriodReporting = async (req, res) => {
  try {
    const companyId = resolveScopedCompanyId(req, req.body.companyId);
    const { id } = req.params;
    let period = await findScopedPeriod(companyId, id);

    if (!period && /^\d{4}-\d{2}$/.test(id)) {
      const [y, m] = id.split('-').map(Number);
      const daysInM = getDaysInMonthString(id);
      period = await PayrollPeriod.findOneAndUpdate(
        { companyId, monthCode: id },
        {
          $set: {
            companyId,
            monthCode: id,
            label: formatShortPeriodLabel(id),
            year: y,
            month: m,
            startDate: `${id}-01`,
            endDate: `${id}-${String(daysInM).padStart(2, '0')}`,
            days: daysInM,
            status: 'Open',
            reporting: false,
            isDeleted: false,
            createdBy: req.user?.email || '',
          },
        },
        { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
      );
    }

    if (!period) {
      return res.status(404).json({ success: false, message: 'Payroll period not found.' });
    }

    const nextReporting = req.body.reporting !== undefined ? Boolean(req.body.reporting) : !period.reporting;
    period.reporting = nextReporting;
    await period.save();

    // Sync SalarySlip status between Published and Generated for this tenant & month
    await SalarySlip.updateMany(
      { companyId, month: period.monthCode, status: { $in: ['Generated', 'Published'] } },
      { $set: { status: nextReporting ? 'Published' : 'Generated' } }
    ).catch(() => {});

    return res.status(200).json({
      success: true,
      message: `Reporting ${nextReporting ? 'enabled' : 'disabled'} for ${period.label}.`,
      period: period.toJSON(),
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to update reporting state.', error: error.message });
  }
};

/**
 * @desc    Reset selected month-level records for a period strictly within active companyId
 * @route   POST /api/payroll/periods/:id/reset
 * @access  Private (Admin)
 */
export const resetPayrollPeriod = async (req, res) => {
  try {
    const companyId = resolveScopedCompanyId(req, req.body.companyId);
    const { id } = req.params;
    const { items = [] } = req.body;

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, message: 'Please select at least one item to reset.' });
    }

    const period = await findScopedPeriod(companyId, id);
    if (!period) {
      return res.status(404).json({ success: false, message: 'Payroll period not found.' });
    }

    const { monthCode, startDate, endDate, label } = period;
    const tasks = [];

    // 1. Duplicate Time Punches (±2 minute duplicate checkIn/checkOut cleanup)
    if (items.includes('duplicateTimePunches')) {
      const attDocs = await Attendance.find({
        companyId,
        $or: [{ month: monthCode }, { date: { $gte: startDate, $lte: endDate } }],
      }).sort({ createdAt: 1 });

      const parsePunchMins = (t) => {
        if (!t) return null;
        const clean = String(t).trim().toUpperCase();
        const isPM = clean.includes('PM');
        const isAM = clean.includes('AM');
        const nums = clean.replace(/[^0-9:]/g, '');
        let [h, m] = nums.split(':').map(Number);
        if (Number.isNaN(h)) return null;
        if (Number.isNaN(m)) m = 0;
        if (isPM && h < 12) h += 12;
        if (isAM && h === 12) h = 0;
        return h * 60 + m;
      };

      const seenByEmpDate = new Map();
      const duplicateIdsToDelete = [];

      attDocs.forEach((doc) => {
        const key = `${doc.employeeId}_${doc.date}`;
        const inM = parsePunchMins(doc.checkIn);
        const existing = seenByEmpDate.get(key) || [];
        const isDup = existing.some((prev) => {
          if (inM === null || prev.inM === null) return false;
          return Math.abs(inM - prev.inM) <= 2;
        });
        if (isDup) {
          duplicateIdsToDelete.push(doc._id);
        } else {
          existing.push({ inM });
          seenByEmpDate.set(key, existing);
        }

        // Also clear checkOut if within ±2 mins of checkIn on the same record
        const outM = parsePunchMins(doc.checkOut);
        if (inM !== null && outM !== null && Math.abs(outM - inM) <= 2) {
          tasks.push(
            Attendance.updateOne({ _id: doc._id }, { $set: { checkOut: null, workingHours: null } })
          );
        }
      });

      if (duplicateIdsToDelete.length > 0) {
        tasks.push(Attendance.deleteMany({ _id: { $in: duplicateIdsToDelete } }));
      }
    }

    // 2. Daily Attendance (deletes Present/Absent/Leave data while preserving time punches)
    if (items.includes('dailyAttendance')) {
      const monthFilter = {
        companyId,
        $or: [{ month: monthCode }, { date: { $gte: startDate, $lte: endDate } }],
      };
      // Delete rows that have NO time punches
      tasks.push(
        Attendance.deleteMany({
          ...monthFilter,
          $and: [
            { $or: [{ checkIn: null }, { checkIn: '' }] },
            { $or: [{ checkOut: null }, { checkOut: '' }] },
          ],
        }),
        // Keep punches intact on rows that have checkIn/checkOut, resetting attendance status counts
        Attendance.updateMany(
          {
            ...monthFilter,
            $or: [{ checkIn: { $nin: [null, ''] } }, { checkOut: { $nin: [null, ''] } }],
          },
          {
            $set: {
              present: 0,
              weekOff: 0,
              holidays: 0,
              cl: 0,
              sl: 0,
              el: 0,
              lwp: 0,
              totalPaidDays: 0,
            },
          }
        )
      );
    }

    // 3. Daily Time Data (deletes time punches for entire month)
    if (items.includes('dailyTimeData') || items.includes('dailyPunches')) {
      tasks.push(
        Attendance.updateMany(
          {
            companyId,
            $or: [{ month: monthCode }, { date: { $gte: startDate, $lte: endDate } }],
          },
          {
            $set: {
              checkIn: null,
              checkOut: null,
              workingHours: null,
              lateMinutes: 0,
              earlyOutMinutes: 0,
            },
          }
        )
      );
    }

    // 4. Variable Salary Capture (Units & Amount)
    if (items.includes('variableSalaryCapture') || items.includes('arrears')) {
      tasks.push(
        Arrear.deleteMany({
          companyId,
          $or: [{ disbursementMonth: monthCode }, { disbursementMonth: label }],
        }),
        PayrollRun.updateOne(
          { companyId, month: monthCode },
          {
            $set: {
              'records.$[].earnings.arrears': 0,
              'records.$[].earnings.specialAllowance': 0,
              'records.$[].earnings.otherAllowance': 0,
            },
          }
        ).exec().catch(() => {})
      );
    }

    // 5. Variable Deduction Capture
    if (items.includes('variableDeductionCapture') || items.includes('loans') || items.includes('reimbursements')) {
      tasks.push(
        DeductionHistory.deleteMany({
          companyId,
          $or: [{ month: monthCode }, { salaryMonth: monthCode }],
        }),
        DeductionSchedule.updateMany(
          { companyId, 'installments.month': monthCode },
          { $set: { 'installments.$[inst].status': 'pending', 'installments.$[inst].deductionDate': null } },
          { arrayFilters: [{ 'inst.month': monthCode }] }
        ),
        ReimbursementClaim.updateMany(
          { companyId, $or: [{ payrollMonth: monthCode }, { claimMonth: monthCode }] },
          { $set: { includedInPayroll: false, payrollMonth: '' } }
        ),
        PayrollRun.updateOne(
          { companyId, month: monthCode },
          {
            $set: {
              'records.$[].deductions.advances': 0,
              'records.$[].deductions.loanEmi': 0,
              'records.$[].deductions.otherDeductions': 0,
            },
          }
        ).exec().catch(() => {})
      );
    }

    // 6. Extra Days
    if (items.includes('extraDays')) {
      tasks.push(
        Attendance.updateMany(
          {
            companyId,
            $or: [{ month: monthCode }, { date: { $gte: startDate, $lte: endDate } }],
          },
          { $set: { weekOff: 0, holidays: 0 } }
        ),
        PayrollRun.updateOne(
          { companyId, month: monthCode },
          { $set: { 'records.$[].extraDays': 0 } }
        ).exec().catch(() => {})
      );
    }

    // 7. Extra Hours (Overtime)
    if (items.includes('extraHours') || items.includes('overtime')) {
      tasks.push(
        Overtime.deleteMany({
          companyId,
          date: { $gte: startDate, $lte: endDate },
        }),
        PayrollRun.updateOne(
          { companyId, month: monthCode },
          {
            $set: {
              totalOvertime: 0,
              'records.$[].overtimeHours': 0,
              'records.$[].overtimePay': 0,
              'records.$[].earnings.overtime': 0,
            },
          }
        ).exec().catch(() => {})
      );
    }

    // 8. Statutory Bonus
    if (items.includes('statutoryBonus') || items.includes('bonus')) {
      tasks.push(
        BonusBatch.deleteMany({
          companyId,
          $or: [{ monthCode }, { period: label }],
        }),
        PayrollRun.updateOne(
          { companyId, month: monthCode },
          { $set: { 'records.$[].earnings.bonus': 0 } }
        ).exec().catch(() => {})
      );
    }

    // 9. Payroll Calculations
    if (items.includes('payrollCalculations')) {
      const daysInM = getDaysInMonthString(monthCode);
      period.startDate = `${monthCode}-01`;
      period.endDate = `${monthCode}-${String(daysInM).padStart(2, '0')}`;
      period.days = daysInM;
      period.customDays = false;
      period.isEdited = false;
      period.status = 'Open';
      period.reporting = false;

      tasks.push(
        PayrollRun.deleteOne({ companyId, month: monthCode }),
        SalarySlip.deleteMany({ companyId, month: monthCode }),
        PayrollExecutionLog.deleteMany({ companyId, monthCode }),
        period.save()
      );
    }

    await Promise.all(tasks);

    return res.status(200).json({
      success: true,
      message: `Reset completed for ${period.label}.`,
      period: period.toJSON(),
    });
  } catch (error) {
    console.error('Error resetting payroll period:', error);
    return res.status(500).json({ success: false, message: 'Failed to reset payroll period.', error: error.message });
  }
};

/**
 * @desc    Delete a payroll period and its saved run/slips for active companyId
 * @route   DELETE /api/payroll/periods/:id
 * @access  Private (Admin)
 */
export const deletePayrollPeriod = async (req, res) => {
  try {
    const companyId = resolveScopedCompanyId(req, req.query.companyId);
    const { id } = req.params;
    const period = await findScopedPeriod(companyId, id);

    if (!period) {
      return res.status(404).json({ success: false, message: 'Payroll period not found.' });
    }

    period.isDeleted = true;
    await period.save();

    // Clean up monthly payroll run, slips & logs for this company + month
    await Promise.all([
      PayrollRun.deleteOne({ companyId, month: period.monthCode }),
      SalarySlip.deleteMany({ companyId, month: period.monthCode }),
      PayrollExecutionLog.deleteMany({ companyId, monthCode: period.monthCode }),
    ]);

    return res.status(200).json({
      success: true,
      message: `Period ${period.label} deleted.`,
    });
  } catch (error) {
    console.error('Error deleting payroll period:', error);
    return res.status(500).json({ success: false, message: 'Failed to delete payroll period.', error: error.message });
  }
};

// =========================================================================
// PAYROLL EXECUTION LOGS ("RECENT PAYROLL RUNS")
// =========================================================================

export const getPayrollExecutionLogs = async (req, res) => {
  try {
    const companyId = resolveScopedCompanyId(req, req.query.companyId);
    const runs = await PayrollExecutionLog.find({ companyId }).sort({ createdAt: -1 }).limit(50);
    return res.status(200).json({
      success: true,
      count: runs.length,
      runs: runs.map((r) => r.toJSON()),
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to fetch payroll execution logs.', error: error.message });
  }
};

export const createPayrollExecutionLog = async (req, res) => {
  try {
    const companyId = resolveScopedCompanyId(req, req.body.companyId);
    const data = req.body;
    const runId = data.runId || `run-${companyId}-${Date.now()}`;

    const log = await PayrollExecutionLog.findOneAndUpdate(
      { companyId, runId },
      {
        $set: {
          companyId,
          runId,
          monthCode: data.monthCode || '',
          periodLabel: data.periodLabel || formatShortPeriodLabel(data.monthCode),
          description: data.description || '',
          status: data.status || 'Completed',
          tookSecs: Number(data.tookSecs) || 1,
          employeeCount: Number(data.employeeCount) || 0,
          netTotal: Number(data.netTotal) || 0,
          scope: data.scope || 'All Employees',
          employeesSummary: Array.isArray(data.employeesSummary) ? data.employeesSummary : [],
          errorMessage: data.errorMessage || '',
          executedBy: req.user?.name || req.user?.email || 'Admin',
          timestamp: data.timestamp || new Date().toISOString(),
        },
      },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
    );

    return res.status(201).json({
      success: true,
      run: log.toJSON(),
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to save payroll execution log.', error: error.message });
  }
};

// =========================================================================
// SALARY HOLDS ("HOLD SALARY")
// =========================================================================

export const getSalaryHolds = async (req, res) => {
  try {
    const companyId = resolveScopedCompanyId(req, req.query.companyId);
    const holds = await SalaryHold.find({ companyId, status: 'Active' }).sort({ createdAt: -1 });
    return res.status(200).json({
      success: true,
      count: holds.length,
      holds: holds.map((h) => h.toJSON()),
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to fetch salary holds.', error: error.message });
  }
};

export const createSalaryHold = async (req, res) => {
  try {
    const companyId = resolveScopedCompanyId(req, req.body.companyId);
    const { employeeId, employeeName, holdFrom, holdReason } = req.body;

    if (!employeeId || !holdFrom) {
      return res.status(400).json({ success: false, message: 'Employee and Hold Start date are required.' });
    }

    const trimmedEmpId = String(employeeId).trim();
    const cleanedReason = String(holdReason || '').trim();

    const existing = await SalaryHold.findOne({ companyId, employeeId: trimmedEmpId, status: 'Active' });
    if (existing) {
      return res.status(400).json({ success: false, message: `${employeeName || trimmedEmpId} is already on salary hold.` });
    }

    const hold = await SalaryHold.findOneAndUpdate(
      { companyId, employeeId: trimmedEmpId },
      {
        $set: {
          companyId,
          employeeId: trimmedEmpId,
          employeeName: employeeName || trimmedEmpId,
          holdFrom,
          holdReason: cleanedReason,
          status: 'Active',
          createdBy: req.user?.email || '',
        },
      },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
    );

    return res.status(201).json({
      success: true,
      message: `Salary held for ${hold.employeeName}.`,
      hold: hold.toJSON(),
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to save salary hold.', error: error.message });
  }
};

export const updateSalaryHold = async (req, res) => {
  try {
    const companyId = resolveScopedCompanyId(req, req.body.companyId);
    const { id } = req.params;
    const { holdFrom, holdReason } = req.body;

    if (!holdFrom) {
      return res.status(400).json({ success: false, message: 'Hold Start date is required.' });
    }

    const query = { companyId };
    if (mongoose.isValidObjectId(id)) query._id = id;
    else query.employeeId = id;

    const hold = await SalaryHold.findOneAndUpdate(
      query,
      { $set: { holdFrom, holdReason: String(holdReason || '').trim() } },
      { returnDocument: 'after' }
    );

    if (!hold) {
      return res.status(404).json({ success: false, message: 'Salary hold record not found.' });
    }

    return res.status(200).json({
      success: true,
      message: `Salary hold updated for ${hold.employeeName}.`,
      hold: hold.toJSON(),
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to update salary hold.', error: error.message });
  }
};

export const deleteSalaryHold = async (req, res) => {
  try {
    const companyId = resolveScopedCompanyId(req, req.query.companyId);
    const { id } = req.params;
    const query = { companyId };
    if (mongoose.isValidObjectId(id)) query._id = id;
    else query.employeeId = id;

    const deleted = await SalaryHold.findOneAndDelete(query);
    if (!deleted) {
      return res.status(404).json({ success: false, message: 'Salary hold record not found.' });
    }

    return res.status(200).json({
      success: true,
      message: `Salary hold removed for ${deleted.employeeName}.`,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to remove salary hold.', error: error.message });
  }
};

// =========================================================================
// BONUS & GRATUITY PROCESSED BATCHES
// =========================================================================

export const getBonusBatches = async (req, res) => {
  try {
    const companyId = resolveScopedCompanyId(req, req.query.companyId);
    const batches = await BonusBatch.find({ companyId }).sort({ createdAt: -1 }).limit(20);
    return res.status(200).json({ success: true, batches: batches.map((b) => b.toJSON()) });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to fetch bonus batches.', error: error.message });
  }
};

export const saveBonusBatch = async (req, res) => {
  try {
    const companyId = resolveScopedCompanyId(req, req.body.companyId);
    const { period, monthCode, client, bonusRate, records = [] } = req.body;
    const totalPayable = records.reduce((s, r) => s + (Number(r.bonusAmount) || 0), 0);

    const batch = await BonusBatch.create({
      companyId,
      period,
      monthCode: monthCode || '',
      client: client || 'All Clients',
      bonusRate: Number(bonusRate) || 8.33,
      eligibleCount: records.length,
      totalPayable,
      records,
      processedBy: req.user?.name || req.user?.email || 'Admin',
      processedAt: new Date().toISOString(),
    });

    return res.status(201).json({
      success: true,
      message: `Bonus processed successfully for ${records.length} employee(s) for ${period}.`,
      batch: batch.toJSON(),
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to save bonus batch.', error: error.message });
  }
};

const parseFlexDateYmd = (val) => {
  if (!val) return '';
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return val.toISOString().slice(0, 10);
  }
  const s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const dmy = s.match(/^(\d{2})[-/](\d{2})[-/](\d{4})$/);
  if (dmy) return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
  const dt = new Date(s);
  if (!Number.isNaN(dt.getTime())) return dt.toISOString().slice(0, 10);
  return '';
};

const computeCompletedYearsAndMonths = (joinYmd, endYmd) => {
  if (!joinYmd || !endYmd || endYmd < joinYmd) {
    return { fullYears: 0, remainderMonths: 0, totalMonths: 0 };
  }
  const [jy, jm, jd] = joinYmd.split('-').map(Number);
  const [ey, em, ed] = endYmd.split('-').map(Number);
  let totalMonths = (ey - jy) * 12 + (em - jm);
  if (ed < jd) {
    totalMonths -= 1;
  }
  if (totalMonths < 0) totalMonths = 0;
  return {
    fullYears: Math.floor(totalMonths / 12),
    remainderMonths: totalMonths % 12,
    totalMonths,
  };
};

export const generateGratuitySummary = async (req, res) => {
  try {
    const companyId = resolveScopedCompanyId(req, req.body.companyId);
    const {
      monthCode: rawMonthCode,
      client = 'All Clients',
      location = 'All Locations',
      costCenter = '',
      department = 'All Departments',
      designation = 'All Designations',
      employeeId = 'All Employees',
      exitEmployeesOnly = true,
      minYears,
      payableDays = 15,
      monthDays = 30,
      yearRounding = 'roundDown',
      components = { basicSalary: true },
    } = req.body;

    const monthCode =
      rawMonthCode && /^\d{4}-\d{2}$/.test(rawMonthCode)
        ? rawMonthCode
        : new Date().toISOString().slice(0, 7);

    const numPayableDays = Number(payableDays);
    const numMonthDays = Number(monthDays);
    if (!Number.isFinite(numPayableDays) || numPayableDays <= 0 || !Number.isFinite(numMonthDays) || numMonthDays <= numPayableDays) {
      return res.status(400).json({
        success: false,
        message: 'Invalid request. Month days should be more than Payable days.',
      });
    }

    const activeComponentSelected =
      components &&
      typeof components === 'object' &&
      Object.values(components).some(Boolean);
    if (!activeComponentSelected) {
      return res.status(400).json({
        success: false,
        message: 'Please select at least one salary component to calculate gratuity.',
      });
    }

    const [employees, separations, statutoryRes, periodCfg] = await Promise.all([
      Employee.find({ companyId })
        .select('-documents -documentList -drivingLicenseCopy -photo')
        .sort({ employeeId: 1 })
        .lean(),
      Separation.find({ companyId }).lean(),
      resolveStatutoryConfig(companyId, req.user?.email),
      getPeriodConfigForMonth(companyId, monthCode),
    ]);

    const statutoryGratuity = statutoryRes?.config?.gratuity || {};
    const numMinYears = Math.max(
      1,
      Number(minYears !== undefined && minYears !== '' ? minYears : (statutoryGratuity.eligibilityYears || 5))
    );

    const sepByEmpKey = new Map();
    (separations || []).forEach((s) => {
      [s.employeeId, s.employeeCode, s._id].forEach((k) => {
        const nk = normalizeId(k);
        if (nk) sepByEmpKey.set(nk, s);
      });
    });

    const periodStartYmd = periodCfg.startDate || `${monthCode}-01`;
    const periodEndYmd = periodCfg.endDate || `${monthCode}-31`;

    const isAllVal = (v, defaultWord) => !v || v === defaultWord || /^all/i.test(String(v).trim());

    const filtered = (employees || []).filter((emp) => {
      const empIdNorm = normalizeId(emp.employeeId);
      const empCodeNorm = normalizeId(emp.employeeCode);
      const sep = sepByEmpKey.get(empIdNorm) || sepByEmpKey.get(empCodeNorm) || null;

      if (!isAllVal(client, 'All Clients')) {
        const cVal = String(emp.clientName || emp.companyName || sep?.client || '').trim().toLowerCase();
        if (cVal !== String(client).trim().toLowerCase()) return false;
      }

      if (!isAllVal(location, 'All Locations')) {
        const lVal = String(emp.location || emp.workLocation || emp.joiningLocation || emp.siteLocation || emp.site || sep?.site || '').trim().toLowerCase();
        if (lVal !== String(location).trim().toLowerCase()) return false;
      }

      if (!isAllVal(costCenter, 'All Cost Centers')) {
        const ccVal = String(emp.costCenter || emp.site || '').trim().toLowerCase();
        if (ccVal !== String(costCenter).trim().toLowerCase()) return false;
      }

      if (!isAllVal(department, 'All Departments')) {
        const dVal = String(emp.department || sep?.department || '').trim().toLowerCase();
        if (dVal !== String(department).trim().toLowerCase()) return false;
      }

      if (!isAllVal(designation, 'All Designations')) {
        const desVal = String(emp.designation || sep?.designation || '').trim().toLowerCase();
        if (desVal !== String(designation).trim().toLowerCase()) return false;
      }

      if (!isAllVal(employeeId, 'All Employees')) {
        const targetNorm = normalizeId(employeeId);
        const matches =
          empIdNorm === targetNorm ||
          empCodeNorm === targetNorm ||
          normalizeId(emp._id) === targetNorm;
        if (!matches) return false;
      }

      const exitYmd = parseFlexDateYmd(
        sep?.lastWorkingDay || emp.exitDate || emp.dateOfLeaving || emp.relievingDate
      );

      if (exitEmployeesOnly) {
        // Only employees exiting within the selected Active Period
        const inSelectedPeriod =
          Boolean(exitYmd) &&
          ((exitYmd >= periodStartYmd && exitYmd <= periodEndYmd) || exitYmd.startsWith(monthCode));
        if (!inSelectedPeriod) return false;
      } else {
        // Exclude employees who exited before this payroll period started
        if (exitYmd && exitYmd < periodStartYmd) return false;
        if (!exitYmd && ['exited', 'inactive', 'terminated'].includes(String(emp.status || '').toLowerCase())) {
          return false;
        }
      }

      return true;
    });

    const records = [];
    let sn = 1;

    filtered.forEach((emp) => {
      const empIdNorm = normalizeId(emp.employeeId);
      const empCodeNorm = normalizeId(emp.employeeCode);
      const sep = sepByEmpKey.get(empIdNorm) || sepByEmpKey.get(empCodeNorm) || null;

      const joinYmd = parseFlexDateYmd(emp.joiningDate || emp.dateOfJoining || sep?.dateOfJoining);
      if (!joinYmd) return;

      const exitYmd = parseFlexDateYmd(
        sep?.lastWorkingDay || emp.exitDate || emp.dateOfLeaving || emp.relievingDate
      );
      const serviceEndYmd = exitYmd || periodEndYmd;

      const { fullYears, remainderMonths } = computeCompletedYearsAndMonths(joinYmd, serviceEndYmd);
      const yearsInService =
        yearRounding === 'roundUp'
          ? remainderMonths >= 6
            ? fullYears + 1
            : fullYears
          : fullYears;

      if (yearsInService < numMinYears) return;

      const basicVal = Number(emp.basic || emp.basicSalary || emp.salary?.basic || emp.salaryStructure?.basic || sep?.basicSalary || 0);
      const daVal = Number(emp.da || emp.vda || emp.salary?.da || emp.salaryStructure?.vda || 0);
      const hraVal = Number(emp.hra || emp.salary?.hra || emp.salaryStructure?.hra || 0);
      const convVal = Number(emp.conveyance || emp.transportAllowance || emp.salary?.conveyance || emp.salaryStructure?.conveyance || 0);
      const specVal = Number(emp.specialAllowance || emp.salary?.specialAllowance || emp.salaryStructure?.specialAllowance || 0);
      const otherVal = Number(emp.otherAllowance || emp.salary?.otherAllowance || emp.salaryStructure?.otherAllowance || 0);

      let baseSalary = 0;
      if (components.basicSalary) baseSalary += basicVal;
      if (components.dearnessAllowance) baseSalary += daVal;
      if (components.houseRentAllowance) baseSalary += hraVal;
      if (components.conveyanceAllowance) baseSalary += convVal;
      if (components.specialAllowance) baseSalary += specVal;
      if (components.otherAllowance) baseSalary += otherVal;

      if (baseSalary <= 0) return;

      const gratuityAmount = Math.round((baseSalary * numPayableDays * yearsInService) / numMonthDays);
      const code = emp.employeeId || emp.employeeCode || String(emp._id);

      records.push({
        sn: sn++,
        employeeId: code,
        eCode: emp.employeeCode || code,
        employeeName: emp.name || emp.employeeName || sep?.employeeName || code,
        joiningDate: joinYmd,
        exitDate: exitYmd || '',
        completedYears: fullYears,
        remainderMonths,
        baseSalary,
        yearsInService,
        gratuityAmount,
      });
    });

    const totalPayable = records.reduce((s, r) => s + (Number(r.gratuityAmount) || 0), 0);

    return res.status(200).json({
      success: true,
      companyId,
      monthCode,
      period: periodCfg.period?.label || formatShortPeriodLabel(monthCode),
      periodClosed: Boolean(periodCfg.isClosed),
      eligibleCount: records.length,
      totalPayable,
      records,
    });
  } catch (error) {
    console.error('Error generating gratuity summary:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to calculate gratuity summary.',
      error: error.message,
    });
  }
};

export const getGratuityBatches = async (req, res) => {
  try {
    const companyId = resolveScopedCompanyId(req, req.query.companyId);
    const { monthCode } = req.query;
    const query = { companyId };
    if (monthCode) query.monthCode = String(monthCode).trim();

    const [batches, statutoryRes] = await Promise.all([
      GratuityBatch.find(query).sort({ createdAt: -1 }).limit(20),
      resolveStatutoryConfig(companyId, req.user?.email),
    ]);

    return res.status(200).json({
      success: true,
      batches: batches.map((b) => b.toJSON()),
      statutoryGratuity: statutoryRes?.config?.gratuity || null,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to fetch gratuity batches.', error: error.message });
  }
};

export const saveGratuityBatch = async (req, res) => {
  try {
    const companyId = resolveScopedCompanyId(req, req.body.companyId);
    const {
      period,
      monthCode,
      client = 'All Clients',
      location = 'All Locations',
      department = 'All Departments',
      designation = 'All Designations',
      costCenter = '',
      employeeId = 'All Employees',
      minYears = 1,
      payableDays = 15,
      monthDays = 30,
      exitEmployeesOnly = true,
      yearRounding = 'roundDown',
      components = {},
      records = [],
    } = req.body;

    if (!Array.isArray(records) || records.length === 0) {
      return res.status(400).json({ success: false, message: 'No gratuity records provided to process.' });
    }

    if (monthCode && (await rejectIfPeriodClosed({ companyId, month: monthCode }, res, 'process gratuity'))) {
      return;
    }

    const totalPayable = records.reduce((s, r) => s + (Number(r.gratuityAmount) || 0), 0);

    // Clear any manually entered variable gratuity entries for processed employees (per specification)
    const processedEmpIds = [];
    records.forEach((r) => {
      if (r.employeeId) processedEmpIds.push(String(r.employeeId).trim());
      if (r.eCode && r.eCode !== r.employeeId) processedEmpIds.push(String(r.eCode).trim());
    });
    if (processedEmpIds.length > 0) {
      await Employee.updateMany(
        {
          companyId,
          $or: [
            { employeeId: { $in: processedEmpIds } },
            { employeeCode: { $in: processedEmpIds } },
          ],
        },
        { $set: { gratuity: 0 } }
      );
    }

    const batch = await GratuityBatch.create({
      companyId,
      period,
      monthCode: monthCode || '',
      client,
      location,
      department,
      designation,
      costCenter,
      employeeId,
      minYears: Number(minYears) || 1,
      payableDays: Number(payableDays) || 15,
      monthDays: Number(monthDays) || 30,
      exitEmployeesOnly: Boolean(exitEmployeesOnly),
      yearRounding: yearRounding === 'roundUp' ? 'roundUp' : 'roundDown',
      components: components || {},
      eligibleCount: records.length,
      totalPayable,
      records,
      processedBy: req.user?.name || req.user?.email || 'Admin',
      processedAt: new Date().toISOString(),
    });

    if (monthCode) {
      await syncOpenPayrollRunGratuity(companyId, monthCode);
    }

    return res.status(201).json({
      success: true,
      message: `Gratuity processed successfully for ${records.length} employee(s) for ${period}. Any manual variable gratuity entries were replaced.`,
      batch: batch.toJSON(),
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to save gratuity batch.', error: error.message });
  }
};

export const deleteGratuityBatch = async (req, res) => {
  try {
    const companyId = resolveScopedCompanyId(req, req.query.companyId);
    const { id } = req.params;
    const query = { companyId };
    if (mongoose.isValidObjectId(id)) query._id = id;
    else query.monthCode = id;

    const existing = await GratuityBatch.findOne(query).lean();
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Gratuity batch not found.' });
    }

    if (existing.monthCode && (await rejectIfPeriodClosed({ companyId, month: existing.monthCode }, res, 'delete processed gratuity'))) {
      return;
    }

    await GratuityBatch.deleteOne({ _id: existing._id, companyId });
    if (existing.monthCode) {
      await syncOpenPayrollRunGratuity(companyId, existing.monthCode);
    }

    return res.status(200).json({
      success: true,
      message: `Gratuity batch for ${existing.period || existing.monthCode} deleted successfully.`,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to delete gratuity batch.', error: error.message });
  }
};

// =========================================================================
// RECALCULATION (ATTENDANCE, LEAVE & PAYROLL SYNC)
// =========================================================================

const RECALC_WINDOW_MS = 30 * 60 * 1000;
const MAX_ALL_EMP_RECALC_RUNS = 3;

const parseClockToMinutes = (timeStr) => {
  if (!timeStr) return null;
  const clean = String(timeStr).trim().toUpperCase();
  const isPM = clean.includes('PM');
  const isAM = clean.includes('AM');
  const numeric = clean.replace(/[^0-9:]/g, '');
  if (!numeric) return null;
  const parts = numeric.split(':');
  let h = Number(parts[0]);
  let m = Number(parts[1] || 0);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  if (isPM && h < 12) h += 12;
  if (isAM && h === 12) h = 0;
  return h * 60 + m;
};

const iterateIsoDateRange = (startIso, endIso) => {
  const dates = [];
  const start = new Date(`${startIso}T00:00:00Z`);
  const end = new Date(`${endIso}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) return dates;
  const cursor = new Date(start);
  let safety = 0;
  while (cursor <= end && safety < 62) {
    dates.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    safety++;
  }
  return dates;
};

/**
 * @desc    Get rolling 30-min recalculation execution quota status for active companyId
 * @route   GET /api/payroll/recalculate/status
 * @access  Private
 */
export const getRecalculationStatus = async (req, res) => {
  try {
    const companyId = resolveScopedCompanyId(req, req.query.companyId);
    const cutoff = new Date(Date.now() - RECALC_WINDOW_MS);

    const recentAllRuns = await RecalculationLog.find({
      companyId,
      scope: 'all',
      createdAt: { $gte: cutoff },
    })
      .sort({ createdAt: 1 })
      .lean();

    const used = recentAllRuns.length;
    const remaining = Math.max(0, MAX_ALL_EMP_RECALC_RUNS - used);
    const nextAvailableAt =
      used >= MAX_ALL_EMP_RECALC_RUNS && recentAllRuns[0]?.createdAt
        ? new Date(new Date(recentAllRuns[0].createdAt).getTime() + RECALC_WINDOW_MS).toISOString()
        : null;

    return res.status(200).json({
      success: true,
      companyId,
      usedInWindow: used,
      maxInWindow: MAX_ALL_EMP_RECALC_RUNS,
      remainingInWindow: remaining,
      windowMinutes: 30,
      nextAvailableAt,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to load recalculation quota status.', error: error.message });
  }
};

/**
 * @desc    Recalculate system attendance & approved leave data (preserving manual records) for a date range inside a single payroll period
 * @route   POST /api/payroll/recalculate
 * @access  Private (Admin)
 */
export const recalculateAttendancePayroll = async (req, res) => {
  try {
    const user = req.user;
    const companyId = resolveScopedCompanyId(req, req.body.companyId);
    const { startDate, endDate, allEmployees = false, employeeId = '' } = req.body;

    if (!startDate || !endDate || !/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
      return res.status(400).json({ success: false, message: 'Valid From Date and To Date (YYYY-MM-DD) are required.' });
    }
    if (endDate < startDate) {
      return res.status(400).json({ success: false, message: 'To Date must be on or after From Date.' });
    }
    if (!allEmployees && !employeeId) {
      return res.status(400).json({ success: false, message: 'Select an employee or turn ON All Employees.' });
    }

    // 1. Validate that [startDate, endDate] falls strictly inside a SINGLE payroll period
    const companyPeriods = await PayrollPeriod.find({ companyId, isDeleted: { $ne: true } }).lean();
    const overlappingPeriods = companyPeriods.filter(
      (p) => p.startDate && p.endDate && startDate <= p.endDate && endDate >= p.startDate
    );

    if (overlappingPeriods.length > 1) {
      return res.status(400).json({
        success: false,
        message: 'The selected date range spans across multiple payroll periods. Recalculation must fall within a single payroll period.',
      });
    }

    let matchedPeriod = overlappingPeriods[0] || null;
    if (matchedPeriod) {
      if (startDate < matchedPeriod.startDate || endDate > matchedPeriod.endDate) {
        return res.status(400).json({
          success: false,
          message: `The selected date range extends outside payroll period ${matchedPeriod.label} (${matchedPeriod.startDate} to ${matchedPeriod.endDate}).`,
        });
      }
      if (matchedPeriod.status === 'Closed') {
        return res.status(400).json({
          success: false,
          code: 'PERIOD_CLOSED',
          message: `Period ${matchedPeriod.label} is Closed. Open it under Payroll > Periods before recalculating.`,
        });
      }
    } else if (startDate.slice(0, 7) !== endDate.slice(0, 7)) {
      return res.status(400).json({
        success: false,
        message: 'The selected date range must fall within a single payroll period.',
      });
    }

    const targetMonthCode = matchedPeriod?.monthCode || startDate.slice(0, 7);

    // 2. Enforce rolling 30-minute limit for All Employees recalculation (3 runs max; Single Employee unlimited)
    const cutoff = new Date(Date.now() - RECALC_WINDOW_MS);
    const recentAllRuns = await RecalculationLog.find({
      companyId,
      scope: 'all',
      createdAt: { $gte: cutoff },
    })
      .sort({ createdAt: 1 })
      .lean();

    if (allEmployees && recentAllRuns.length >= MAX_ALL_EMP_RECALC_RUNS) {
      const resetTime = recentAllRuns[0]?.createdAt
        ? new Date(new Date(recentAllRuns[0].createdAt).getTime() + RECALC_WINDOW_MS).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        : 'soon';
      return res.status(429).json({
        success: false,
        code: 'RECALC_LIMIT_EXCEEDED',
        message: `Recalculation for all employees is limited to ${MAX_ALL_EMP_RECALC_RUNS} executions in a rolling 30-minute window. Try again around ${resetTime} or run for a single employee.`,
      });
    }

    // 3. Load target active employees strictly for this company
    const empQuery = {
      companyId,
      status: { $regex: /^active$/i },
    };
    if (!allEmployees) {
      const empIdStr = String(employeeId).trim();
      empQuery.$or = [
        { employeeId: empIdStr },
        { employeeCode: empIdStr },
        ...(mongoose.isValidObjectId(empIdStr) ? [{ _id: empIdStr }] : []),
      ];
    }

    const targetEmployees = await Employee.find(empQuery)
      .select('-documents -documentList -drivingLicenseCopy')
      .lean();

    if (!targetEmployees || targetEmployees.length === 0) {
      return res.status(404).json({
        success: false,
        message: allEmployees ? 'No active employees found for this company.' : 'Selected employee not found in this company.',
      });
    }

    const dateList = iterateIsoDateRange(startDate, endDate);
    if (dateList.length === 0) {
      return res.status(400).json({ success: false, message: 'Invalid date range for recalculation.' });
    }

    // 4. Concurrently load Attendance, Approved Leaves, Shifts, Rosters & Approved Corrections for companyId
    const [existingAttendance, approvedLeaves, shiftsList, rostersList, approvedCorrections] = await Promise.all([
      Attendance.find({
        companyId,
        date: { $gte: startDate, $lte: endDate },
      }).lean(),
      Leave.find({
        companyId,
        status: 'Approved',
        fromDate: { $lte: endDate },
        toDate: { $gte: startDate },
      }).lean(),
      Shift.find({ companyId, status: 'active' }).lean(),
      ShiftRoster.find({
        companyId,
        date: { $gte: startDate, $lte: endDate },
        status: 'active',
      }).lean(),
      AttendanceCorrection.find({
        companyId,
        status: 'approved',
        date: { $gte: startDate, $lte: endDate },
      })
        .select('employeeId date')
        .lean(),
    ]);

    const attendanceByEmpDate = new Map();
    existingAttendance.forEach((doc) => {
      const key = `${normalizeId(doc.employeeId)}_${doc.date}`;
      attendanceByEmpDate.set(key, doc);
    });

    const manualProtectedSet = new Set();
    approvedCorrections.forEach((c) => {
      if (c.employeeId && c.date) {
        manualProtectedSet.add(`${normalizeId(c.employeeId)}_${c.date}`);
      }
    });

    // Map Approved Leaves to each (employeeId, date)
    const leaveByEmpDate = new Map();
    approvedLeaves.forEach((lv) => {
      const empKey = normalizeId(lv.employeeId);
      if (!empKey) return;
      if (Array.isArray(lv.dateBreakdown) && lv.dateBreakdown.length > 0) {
        lv.dateBreakdown.forEach((bd) => {
          if (bd.date >= startDate && bd.date <= endDate) {
            leaveByEmpDate.set(`${empKey}_${bd.date}`, {
              leaveCode: lv.leaveCode || 'CL',
              category: lv.category || 'Paid',
              units: Number(bd.units) || (bd.dayType === 'Half Day' ? 0.5 : 1),
            });
          }
        });
      } else {
        dateList.forEach((d) => {
          if (d >= lv.fromDate && d <= (lv.toDate || lv.fromDate)) {
            leaveByEmpDate.set(`${empKey}_${d}`, {
              leaveCode: lv.leaveCode || 'CL',
              category: lv.category || 'Paid',
              units: lv.durationType === 'Half Day' ? 0.5 : 1,
            });
          }
        });
      }
    });

    const shiftByIdMap = new Map();
    const shiftByNameMap = new Map();
    shiftsList.forEach((s) => {
      shiftByIdMap.set(String(s._id), s);
      if (s.shiftId) shiftByIdMap.set(String(s.shiftId), s);
      if (s.name) shiftByNameMap.set(s.name.toLowerCase().trim(), s);
    });

    const rosterByEmpDate = new Map();
    rostersList.forEach((r) => {
      rosterByEmpDate.set(`${normalizeId(r.employeeId)}_${r.date}`, r);
    });

    const bulkOps = [];
    let recalculatedRecords = 0;
    let syncedLeaves = 0;
    let skippedManualRecords = 0;
    const adminEmail = (user?.email || 'admin@system.local').toLowerCase();

    for (const emp of targetEmployees) {
      const empId = emp.employeeId || emp.employeeCode;
      const empNorm = normalizeId(empId);
      const empName = emp.name || 'Employee';
      const empShiftDefault = emp.shift ? shiftByNameMap.get(String(emp.shift).toLowerCase().trim()) : null;
      const initials =
        empName
          .split(' ')
          .map((n) => n[0])
          .join('')
          .substring(0, 2)
          .toUpperCase() || 'EM';

      for (const d of dateList) {
        const key = `${empNorm}_${d}`;
        const existingDoc = attendanceByEmpDate.get(key);
        const approvedLeave = leaveByEmpDate.get(key);

        // Rule 1: Protect manually updated records and approved corrections
        if (existingDoc?.isManual === true || manualProtectedSet.has(key)) {
          skippedManualRecords++;
          continue;
        }

        // Rule 2: Approved leaves remain untouched & are synced if missing
        if (approvedLeave) {
          if (existingDoc && existingDoc.status === 'onLeave') {
            continue;
          }
          const codeLower = String(approvedLeave.leaveCode || 'cl').toLowerCase();
          const unit = Number(approvedLeave.units) || 1;
          const isUnpaid = approvedLeave.category === 'Unpaid' || codeLower === 'lwp';
          bulkOps.push({
            updateOne: {
              filter: { companyId, employeeId: empId, date: d },
              update: {
                $set: {
                  employeeName: empName,
                  initials,
                  clientId: emp.clientId || '',
                  clientName: emp.clientName || emp.companyName || '',
                  companyName: emp.companyName || '',
                  site: emp.site || emp.siteLocation || 'Main Site',
                  department: emp.department || 'Security',
                  date: d,
                  month: d.slice(0, 7),
                  year: Number(d.slice(0, 4)),
                  status: 'onLeave',
                  present: 0,
                  weekOff: 0,
                  holidays: 0,
                  cl: codeLower === 'cl' ? unit : 0,
                  sl: codeLower === 'sl' ? unit : 0,
                  el: codeLower === 'el' ? unit : 0,
                  lwp: isUnpaid ? unit : 0,
                  totalPaidDays: isUnpaid ? 0 : unit,
                  checkIn: null,
                  checkOut: null,
                  workingHours: null,
                  adminEmail,
                  companyId,
                },
              },
              upsert: true,
            },
          });
          syncedLeaves++;
          continue;
        }

        // Rule 3: Recalculate system-computed attendance from punches & latest shift/roster rules
        if (existingDoc && (existingDoc.checkIn || existingDoc.checkOut)) {
          const roster = rosterByEmpDate.get(key);
          const shiftCfg =
            (roster?.shiftId && shiftByIdMap.get(String(roster.shiftId))) ||
            (roster?.shiftName && shiftByNameMap.get(roster.shiftName.toLowerCase().trim())) ||
            empShiftDefault;

          const shiftStartMins = parseClockToMinutes(roster?.startTime || shiftCfg?.startTime || '09:00') ?? 540;
          const shiftEndMins = parseClockToMinutes(roster?.endTime || shiftCfg?.endTime || '18:00') ?? 1080;
          const graceMins = Number(shiftCfg?.gracePeriod) || 15;

          const inMins = parseClockToMinutes(existingDoc.checkIn);
          const outMins = parseClockToMinutes(existingDoc.checkOut);

          let lateMinutes = 0;
          let earlyOutMinutes = 0;
          let workingHours = existingDoc.workingHours || '8h 00m';
          let nextStatus = existingDoc.status || 'present';
          let presentUnit = 1;

          if (inMins !== null) {
            lateMinutes = Math.max(0, inMins - shiftStartMins);
          }

          if (inMins !== null && outMins !== null) {
            let workedMins = outMins - inMins;
            if (workedMins < 0) workedMins += 1440; // overnight shift support
            const h = Math.floor(workedMins / 60);
            const m = workedMins % 60;
            workingHours = `${h}h ${String(m).padStart(2, '0')}m`;

            let expectedEnd = shiftEndMins;
            if (expectedEnd < shiftStartMins) expectedEnd += 1440;
            let adjOut = outMins;
            if (adjOut < inMins) adjOut += 1440;
            earlyOutMinutes = Math.max(0, expectedEnd - adjOut);

            if (workedMins < 270) {
              nextStatus = 'halfDay';
              presentUnit = 0.5;
            } else if (lateMinutes > graceMins) {
              nextStatus = 'late';
              presentUnit = 1;
            } else {
              nextStatus = 'present';
              presentUnit = 1;
            }
          } else if (inMins !== null) {
            nextStatus = lateMinutes > graceMins ? 'late' : 'present';
            presentUnit = 1;
          }

          if (
            existingDoc.status !== nextStatus ||
            existingDoc.workingHours !== workingHours ||
            (existingDoc.lateMinutes || 0) !== lateMinutes ||
            (existingDoc.earlyOutMinutes || 0) !== earlyOutMinutes ||
            (existingDoc.present || 0) !== presentUnit
          ) {
            bulkOps.push({
              updateOne: {
                filter: { _id: existingDoc._id },
                update: {
                  $set: {
                    status: nextStatus,
                    present: presentUnit,
                    totalPaidDays: presentUnit,
                    workingHours,
                    lateMinutes,
                    earlyOutMinutes,
                  },
                },
              },
            });
            recalculatedRecords++;
          }
          continue;
        }

        // Rule 4: Fill missing system Sunday Week-Off when no record exists on Sunday
        if (!existingDoc) {
          const dt = new Date(`${d}T00:00:00Z`);
          if (dt.getUTCDay() === 0) {
            bulkOps.push({
              updateOne: {
                filter: { companyId, employeeId: empId, date: d },
                update: {
                  $set: {
                    employeeName: empName,
                    initials,
                    clientId: emp.clientId || '',
                    clientName: emp.clientName || emp.companyName || '',
                    companyName: emp.companyName || '',
                    site: emp.site || emp.siteLocation || 'Main Site',
                    department: emp.department || 'Security',
                    date: d,
                    month: d.slice(0, 7),
                    year: Number(d.slice(0, 4)),
                    status: 'weekOff',
                    present: 0,
                    weekOff: 1,
                    holidays: 0,
                    cl: 0,
                    sl: 0,
                    el: 0,
                    lwp: 0,
                    totalPaidDays: 1,
                    checkIn: null,
                    checkOut: null,
                    workingHours: null,
                    adminEmail,
                    companyId,
                  },
                },
                upsert: true,
              },
            });
            recalculatedRecords++;
          }
        }
      }
    }

    if (bulkOps.length > 0) {
      await Attendance.bulkWrite(bulkOps, { ordered: false });
    }

    // 5. Refresh existing PayrollRun records for target employees if an open run exists for targetMonthCode
    const existingPayrollRun = await PayrollRun.findOne({ companyId, month: targetMonthCode });
    if (existingPayrollRun && Array.isArray(existingPayrollRun.records) && existingPayrollRun.records.length > 0) {
      const periodCfg = await getPeriodConfigForMonth(companyId, targetMonthCode);
      const [refreshedAttendance, statutoryRes, companyDoc, holdMap, gratuityMap] = await Promise.all([
        Attendance.find({
          companyId,
          $or: [
            { date: { $gte: periodCfg.startDate, $lte: periodCfg.endDate } },
            { month: targetMonthCode },
          ],
        })
          .select('employeeId date status present halfDay late overtimeHours weekOff holidays cl sl el lwp')
          .lean(),
        resolveStatutoryConfig(companyId, user?.email),
        resolveScopedCompanyDoc(companyId),
        buildHoldOverlayMap(companyId, targetMonthCode, periodCfg.endDate),
        buildGratuityMapForMonth(companyId, targetMonthCode),
      ]);

      const attMap = new Map();
      refreshedAttendance.forEach((a) => {
        if (!a.employeeId) return;
        const k = normalizeId(a.employeeId);
        if (!attMap.has(k)) attMap.set(k, []);
        attMap.get(k).push(a);
      });

      const recalcMap = new Map();
      targetEmployees.forEach((emp) => {
        if (findHoldForEntity(emp, holdMap)) return;
        const normEmpId = normalizeId(emp.employeeId);
        const normCode = normalizeId(emp.employeeCode);
        const gratuityAmt = gratuityMap.get(normEmpId) || gratuityMap.get(normCode) || 0;
        const rec = computeEmployeePayrollCalculations({
          emp,
          attendanceMap: attMap,
          statutoryConfig: statutoryRes?.config,
          month: targetMonthCode,
          totalDaysInMonth: periodCfg.totalDaysInMonth,
          overrides: gratuityAmt > 0 ? { gratuity: gratuityAmt } : {},
        });
        recalcMap.set(normalizeId(rec.employeeId), rec);
      });

      const empMap = new Map();
      targetEmployees.forEach((e) => {
        if (e.employeeId) empMap.set(String(e.employeeId).toLowerCase(), e);
        if (e.employeeCode) empMap.set(String(e.employeeCode).toLowerCase(), e);
      });

      const updatedRecords = existingPayrollRun.records
        .filter((r) => !findHoldForEntity(r, holdMap))
        .map((r) => {
          const nk = normalizeId(r.employeeId);
          return recalcMap.has(nk) ? recalcMap.get(nk) : r;
        });
      applySequentialCompanyStatutoryCodes(updatedRecords, companyDoc, empMap);

      existingPayrollRun.records = updatedRecords;
      existingPayrollRun.totalEmployees = updatedRecords.length;
      existingPayrollRun.totalGross = updatedRecords.reduce((s, r) => s + (r.earnings?.totalGross || 0), 0);
      existingPayrollRun.totalDeductions = updatedRecords.reduce((s, r) => s + (r.deductions?.totalDeductions || 0), 0);
      existingPayrollRun.totalNet = updatedRecords.reduce((s, r) => s + (r.netSalary || 0), 0);
      existingPayrollRun.markModified('records');
      await existingPayrollRun.save();
    }

    // 6. Log recalculation execution in MongoDB per companyId
    await RecalculationLog.create({
      companyId,
      scope: allEmployees ? 'all' : 'single',
      employeeId: allEmployees ? '' : String(targetEmployees[0].employeeId || employeeId),
      employeeName: allEmployees ? '' : targetEmployees[0].name || '',
      startDate,
      endDate,
      monthCode: targetMonthCode,
      processedEmployees: targetEmployees.length,
      recalculatedRecords,
      syncedLeaves,
      skippedManualRecords,
      executedBy: user?.name || user?.email || 'Admin',
    });

    const newUsed = allEmployees ? recentAllRuns.length + 1 : recentAllRuns.length;
    const remaining = Math.max(0, MAX_ALL_EMP_RECALC_RUNS - newUsed);

    return res.status(200).json({
      success: true,
      message: `Recalculation completed for ${targetEmployees.length} employee(s).`,
      summary: {
        companyId,
        monthCode: targetMonthCode,
        processedEmployees: targetEmployees.length,
        recalculatedRecords,
        syncedLeaves,
        skippedManualRecords,
        usedInWindow: newUsed,
        maxInWindow: MAX_ALL_EMP_RECALC_RUNS,
        remainingInWindow: remaining,
      },
    });
  } catch (error) {
    console.error('Error during recalculation:', error);
    return res.status(500).json({ success: false, message: 'Failed to recalculate attendance and payroll.', error: error.message });
  }
};


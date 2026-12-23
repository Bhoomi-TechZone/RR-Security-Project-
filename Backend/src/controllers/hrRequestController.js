import mongoose from 'mongoose';
import HRRequest from '../models/hrRequestModel.js';
import AttendanceCorrection from '../models/attendanceCorrectionModel.js';
import Leave from '../models/leaveModel.js';
import Overtime from '../models/overtimeModel.js';
import { AdvanceLoanRequest, DeductionSchedule } from '../models/advanceLoanModel.js';
import { ReimbursementClaim } from '../models/reimbursementModel.js';
import InventoryRequest from '../models/inventoryRequestModel.js';
import Separation from '../models/separationModel.js';
import Transfer from '../models/transferModel.js';
import Employee from '../models/employeeModel.js';
import { createSystemNotification } from './notificationController.js';
import {
  getCompanyApprovalWorkflow,
  canUserViewReimbursementClaim,
  canUserActOnReimbursementClaim,
  buildReimbursementStageLabel,
  applyReimbursementApprovalStep,
} from '../services/approvalWorkflowService.js';

const isMasterRRUser = (user) => {
  if (!user || !user.email) return false;
  const email = String(user.email).toLowerCase();
  return (
    email === 'rrsecurity@gmail.com' ||
    email === 'admin@rrsecurity.com' ||
    email.includes('rrsecurity')
  );
};

const resolveScopedCompanyId = (req, candidate = null) => {
  const user = req.user;
  const requested = req.headers['x-company-id'] || candidate || '';
  if (isMasterRRUser(user)) {
    return requested || user?.companyId || 'RRS8392014SEC';
  }
  return user?.companyId || requested || 'RRS8392014SEC';
};

const getEmployeeFilter = (user) => {
  if (!user || user.role !== 'employee') return {};
  const empId = user.employeeId || user.id;
  return empId ? { $or: [{ employeeId: empId }, { employeeCode: empId }] } : {};
};

const formatDateShort = (dateStr) => {
  if (!dateStr) return '—';
  const d = new Date(dateStr.includes('T') ? dateStr : `${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return String(dateStr);
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d);
};

const formatActionTimestamp = () =>
  new Date().toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });

const isAssetInventoryItem = (inv) => {
  const cat = String(inv?.category || '').toLowerCase();
  return (
    inv?.requestType === 'asset' ||
    ['equipment', 'safety gear', 'id card', 'security kit'].includes(cat)
  );
};

const generateHrRequestId = async (companyId, categoryId = 'REQ') => {
  const prefixMap = {
    'attendance-correction': 'REQ-ATT',
    'time-relaxation': 'REQ-TRL',
    leaves: 'REQ-LVE',
    'leave-encashment': 'REQ-ENC',
    'comp-off': 'REQ-CMP',
    overtime: 'REQ-OT',
    'shift-change': 'REQ-SHF',
    'week-off-change': 'REQ-WOC',
    loans: 'REQ-LON',
    reimbursement: 'REQ-RMB',
    'it-declaration': 'REQ-TAX',
    'bank-change': 'REQ-BNK',
    'asset-requisition': 'REQ-AST',
    uniform: 'REQ-UNI',
    'letter-request': 'REQ-LTR',
    'transfer-request': 'REQ-TRF',
    resignation: 'REQ-RSG',
  };
  const prefix = prefixMap[categoryId] || 'REQ-HR';
  const regex = new RegExp(`^${prefix}-(\\d+)$`, 'i');
  const existing = await HRRequest.find({ companyId, requestId: regex })
    .select('requestId')
    .lean();
  let maxNum = 1000;
  for (const doc of existing) {
    const m = String(doc.requestId || '').match(regex);
    if (m) {
      const n = parseInt(m[1], 10);
      if (!Number.isNaN(n) && n > maxNum) maxNum = n;
    }
  }
  return `${prefix}-${maxNum + 1}`;
};

const ALL_CATEGORY_IDS = [
  'attendance-correction',
  'time-relaxation',
  'leaves',
  'leave-encashment',
  'comp-off',
  'overtime',
  'shift-change',
  'week-off-change',
  'loans',
  'reimbursement',
  'it-declaration',
  'bank-change',
  'asset-requisition',
  'uniform',
  'letter-request',
  'transfer-request',
  'resignation',
];

const WORKFLOW_CATEGORIES = new Set([
  'time-relaxation',
  'leave-encashment',
  'comp-off',
  'shift-change',
  'week-off-change',
  'it-declaration',
  'bank-change',
  'letter-request',
]);

/**
 * Normalizers from underlying MongoDB models to unified Request Hub item shape
 */
const normalizeAttendanceCorrection = (doc) => {
  const status =
    doc.status === 'approved'
      ? 'Approved'
      : doc.status === 'rejected'
        ? 'Rejected'
        : 'Pending';
  return {
    id: doc.correctionId || doc._id.toString(),
    _id: doc._id.toString(),
    sourceModel: 'AttendanceCorrection',
    categoryId: 'attendance-correction',
    categoryLabel: 'Attendance Correction',
    employeeId: doc.employeeId,
    employeeName: doc.employeeName,
    designation: 'Staff',
    site: doc.site || 'Main Site',
    submittedDate: (doc.submittedAt || doc.date || doc.createdAt?.toISOString() || '').slice(0, 10),
    summary: `${doc.category || 'Correction'} on ${formatDateShort(doc.date)} (${doc.requestedCheckIn || '—'} → ${doc.requestedCheckOut || '—'})`,
    amountOrMetric: doc.requestedStatus || 'Regularisation',
    priority: 'Normal',
    stage:
      status === 'Pending'
        ? 'HR / Admin Review'
        : `${status} by HR / Admin`,
    status,
    reason: doc.reason || '',
    remarks: doc.adminRemarks || doc.rejectReason || '',
    actionBy: doc.reviewedBy || '',
    actionAt: doc.reviewedAt || '',
    details: {
      Date: formatDateShort(doc.date),
      Category: doc.category || 'General',
      'Original Punch': `${doc.originalCheckIn || '—'} → ${doc.originalCheckOut || 'Missing'}`,
      'Requested Punch': `${doc.requestedCheckIn || '—'} → ${doc.requestedCheckOut || '—'}`,
      'Requested Status': doc.requestedStatus || 'Present',
    },
  };
};

const normalizeLeave = (doc) => {
  const raw = String(doc.status || 'Pending');
  const status =
    raw === 'Approved'
      ? 'Approved'
      : raw === 'Rejected'
        ? 'Rejected'
        : raw === 'Cancelled'
          ? 'Cancelled'
          : 'Pending';
  return {
    id: doc.leaveId || doc._id.toString(),
    _id: doc._id.toString(),
    sourceModel: 'Leave',
    categoryId: 'leaves',
    categoryLabel: 'Leaves',
    employeeId: doc.employeeId,
    employeeName: doc.employeeName,
    designation: doc.employeeRole || 'Staff',
    site: doc.site || 'Main Site',
    submittedDate: (doc.appliedOn || doc.fromDate || doc.createdAt?.toISOString() || '').slice(0, 10),
    summary: `${doc.leaveType || 'Leave'} for ${doc.days || 1} day(s) (${formatDateShort(doc.fromDate)} – ${formatDateShort(doc.toDate)})`,
    amountOrMetric: `${doc.days || 1} ${(doc.days || 1) === 1 ? 'Day' : 'Days'}`,
    priority: 'Normal',
    stage:
      status === 'Pending'
        ? `Pending ${doc.currentApprover || 'HR / Supervisor'} Approval`
        : `${status} by HR / Admin`,
    status,
    reason: doc.reason || '',
    remarks: doc.remarks || '',
    actionBy: doc.approvedBy || doc.rejectedBy || '',
    actionAt: doc.processedOn || '',
    details: {
      'Leave Type': doc.leaveType || 'Casual Leave',
      'Duration Mode': doc.durationType || 'Full Day',
      Duration: `${formatDateShort(doc.fromDate)} – ${formatDateShort(doc.toDate)}`,
      'Total Days': `${doc.days || 1} Days (${doc.category || 'Paid'})`,
    },
  };
};

const normalizeOvertime = (doc) => {
  const raw = String(doc.status || 'pending').toLowerCase();
  const status =
    raw === 'approved' ? 'Approved' : raw === 'rejected' ? 'Rejected' : 'Pending';
  return {
    id: doc.overtimeId || doc._id.toString(),
    _id: doc._id.toString(),
    sourceModel: 'Overtime',
    categoryId: 'overtime',
    categoryLabel: 'Overtime',
    employeeId: doc.employeeId,
    employeeName: doc.employeeName,
    designation: doc.designation || 'Staff',
    site: doc.site || 'Main Site',
    submittedDate: (doc.date || doc.createdAt?.toISOString() || '').slice(0, 10),
    summary: `${doc.overtimeHours || 0} hrs overtime on ${doc.shift || 'Shift'} (${formatDateShort(doc.date)})`,
    amountOrMetric: `${doc.overtimeHours || 0} hrs`,
    priority: Number(doc.overtimeHours || 0) >= 4 ? 'High' : 'Normal',
    stage:
      status === 'Pending'
        ? 'Pending Manager Approval'
        : `${status} by Manager`,
    status,
    reason: doc.reason || '',
    remarks: doc.remarks || '',
    actionBy: doc.approvedBy || '',
    actionAt: doc.approvedAt || '',
    details: {
      Date: formatDateShort(doc.date),
      Shift: doc.shift || 'Day Shift',
      'Site / Post': doc.site || 'Main Site',
      'OT Hours': `${doc.overtimeHours || 0} hrs (@ ₹${doc.overtimeRate || 150}/hr = ₹${doc.overtimeAmount || 0})`,
    },
  };
};

const normalizeLoan = (doc) => {
  const raw = String(doc.status || 'pending').toLowerCase();
  const status =
    raw === 'approved' || raw === 'completed'
      ? 'Approved'
      : raw === 'rejected'
        ? 'Rejected'
        : 'Pending';
  return {
    id: doc.requestId || doc._id.toString(),
    _id: doc._id.toString(),
    sourceModel: 'AdvanceLoanRequest',
    categoryId: 'loans',
    categoryLabel: 'Loans',
    employeeId: doc.employeeId,
    employeeName: doc.employeeName,
    designation: doc.designation || 'Staff',
    site: doc.site || 'Main Site',
    submittedDate: (doc.issueDate || doc.requestDate || doc.createdAt?.toISOString() || '').slice(0, 10),
    summary: `Loan ₹${Number(doc.amount || 0).toLocaleString('en-IN')} (${doc.numberOfMonths || 1} Months)`,
    amountOrMetric: `₹${Number(doc.amount || 0).toLocaleString('en-IN')}`,
    priority: Number(doc.amount || 0) > 20000 ? 'High' : 'Normal',
    stage:
      status === 'Pending'
        ? 'Pending Finance / HR Approval'
        : `${status} by HR / Finance`,
    status,
    reason: doc.reason || '',
    remarks: doc.remarks || doc.rejectionReason || '',
    actionBy: doc.approvedBy || '',
    actionAt: doc.approvedDate || '',
    details: {
      'Loan Principal': `₹${Number(doc.amount || 0).toLocaleString('en-IN')}`,
      Tenure: `${doc.numberOfMonths || 1} Months`,
      'Interest Method': doc.interestMethod || 'Interest Free',
      'Monthly EMI': `₹${Number(doc.emiAmount || 0).toLocaleString('en-IN')}`,
    },
  };
};

const normalizeReimbursement = (doc, viewerUser = null, fallbackWorkflow = null, employeeDoc = null) => {
  const raw = String(doc.approvalStatus || 'Pending Approval').toLowerCase();
  const status = raw.includes('approved')
    ? 'Approved'
    : raw.includes('rejected')
      ? 'Rejected'
      : raw.includes('withdrawn')
        ? 'Cancelled'
        : 'Pending';
  const stage = buildReimbursementStageLabel(doc, fallbackWorkflow);
  const canApproveCurrentLevel = viewerUser
    ? canUserActOnReimbursementClaim(viewerUser, doc, fallbackWorkflow, employeeDoc)
    : false;
  return {
    id: doc.claimId || doc._id.toString(),
    _id: doc._id.toString(),
    sourceModel: 'ReimbursementClaim',
    categoryId: 'reimbursement',
    categoryLabel: 'Reimbursement',
    employeeId: doc.employeeId,
    employeeName: doc.employeeName,
    designation: doc.designation || 'Staff',
    site: doc.site || 'Main Site',
    submittedDate: (doc.expenseDate || doc.createdAt?.toISOString() || '').slice(0, 10),
    summary: `${doc.expenseType || 'Expense'}${doc.merchantName ? ` – ${doc.merchantName}` : ''}`,
    amountOrMetric: `₹${Number(doc.claimedAmount || 0).toLocaleString('en-IN')}`,
    priority: Number(doc.claimedAmount || 0) >= 5000 ? 'High' : 'Normal',
    stage,
    status,
    workflowType: doc.workflowType || 'multi',
    approvalLevels: Array.isArray(doc.approvalLevels) && doc.approvalLevels.length > 0
      ? doc.approvalLevels
      : (fallbackWorkflow?.approvalLevels || []),
    currentApprovalLevel: doc.currentApprovalLevel || null,
    pendingApproverRole: doc.pendingApproverRole || '',
    canApproveCurrentLevel,
    billAttachmentUrl: doc.billAttachmentUrl || '',
    reason: doc.description || doc.purpose || '',
    remarks: doc.approverRemarks || doc.rejectionReason || '',
    actionBy: doc.approverName || '',
    actionAt: doc.approvedDate || '',
    details: {
      'Expense Date': formatDateShort(doc.expenseDate),
      'Expense Type': doc.expenseType || 'General',
      'Merchant / Vendor': doc.merchantName || '—',
      'Claimed Amount': `₹${Number(doc.claimedAmount || 0).toLocaleString('en-IN')}`,
      ...(doc.payrollMonth ? { 'Payroll Month': doc.payrollMonth } : {}),
      'Bill / Receipt': doc.receiptName || (doc.billAttachmentUrl ? 'Attached' : '—'),
    },
  };
};

const normalizeInventory = (doc) => {
  const isAsset = isAssetInventoryItem(doc);
  const raw = String(doc.status || 'Pending Review').toLowerCase();
  const status =
    raw === 'approved' || raw === 'assigned'
      ? 'Approved'
      : raw === 'rejected'
        ? 'Rejected'
        : raw === 'cancelled'
          ? 'Cancelled'
          : 'Pending';
  return {
    id: doc.requestId || doc._id.toString(),
    _id: doc._id.toString(),
    sourceModel: 'InventoryRequest',
    categoryId: isAsset ? 'asset-requisition' : 'uniform',
    categoryLabel: isAsset ? 'Asset Requisition' : 'Uniform',
    employeeId: doc.employeeId,
    employeeName: doc.employeeName,
    designation: doc.designation || 'Staff',
    site: doc.site || doc.deliveryLocation || 'Main Site',
    submittedDate: (doc.requestDate || doc.createdAt?.toISOString() || '').slice(0, 10),
    summary: `${doc.itemName || 'Item'} – Qty ${doc.quantity || 1}`,
    amountOrMetric: `${doc.quantity || 1} ${doc.unit || 'Pcs'}`,
    priority: doc.urgency || 'Normal',
    stage:
      status === 'Pending'
        ? 'Pending Store / Operations Approval'
        : `${status} by Store / HR`,
    status,
    reason: doc.reason || '',
    remarks: doc.adminRemarks || '',
    actionBy: doc.reviewedBy || '',
    actionAt: doc.reviewedAt || '',
    details: {
      Item: doc.itemName || '—',
      Category: doc.category || (isAsset ? 'Equipment' : 'Uniform'),
      'Size / Color': `${doc.size || 'Standard'} / ${doc.color || 'N/A'}`,
      Quantity: `${doc.quantity || 1} ${doc.unit || 'Pcs'}`,
    },
  };
};

const normalizeSeparation = (doc) => {
  const raw = String(doc.settlementStatus || 'Pending Clearance');
  const status =
    raw === 'Approved for Payout' || raw === 'Settled / Disbursed'
      ? 'Approved'
      : raw === 'Cancelled'
        ? 'Cancelled'
        : 'Pending';
  return {
    id: doc.settlementId || doc._id.toString(),
    _id: doc._id.toString(),
    sourceModel: 'Separation',
    categoryId: 'resignation',
    categoryLabel: 'Resignation / Exit',
    employeeId: doc.employeeId,
    employeeName: doc.employeeName,
    designation: doc.designation || 'Staff',
    site: doc.siteLocation || doc.site || 'Main Site',
    submittedDate: (doc.resignationDate || doc.createdAt?.toISOString() || '').slice(0, 10),
    summary: `${doc.separationReason || 'Resignation'} (LWD: ${formatDateShort(doc.lastWorkingDate)})`,
    amountOrMetric: `LWD: ${formatDateShort(doc.lastWorkingDate)}`,
    priority: 'High',
    stage: raw,
    status,
    reason: doc.separationReason || 'Resignation',
    remarks: doc.remarks || '',
    actionBy: '',
    actionAt: '',
    details: {
      'Resignation Date': formatDateShort(doc.resignationDate),
      'Last Working Date': formatDateShort(doc.lastWorkingDate),
      'Settlement Status': raw,
      'Reason of Exit': doc.separationReason || 'Resignation',
    },
  };
};

const normalizeTransfer = (doc) => {
  const status =
    doc.status === 'Completed'
      ? 'Approved'
      : doc.status === 'Cancelled'
        ? 'Cancelled'
        : 'Pending';
  return {
    id: doc.transferId || doc._id.toString(),
    _id: doc._id.toString(),
    sourceModel: 'Transfer',
    categoryId: 'transfer-request',
    categoryLabel: 'Transfer Request',
    employeeId: doc.employeeId,
    employeeName: doc.employeeName,
    designation: doc.designation || 'Staff',
    site: doc.fromSite || doc.toSite || 'Main Site',
    submittedDate: (doc.effectiveDate || doc.createdAt?.toISOString() || '').slice(0, 10),
    summary: `Transfer: ${doc.fromSite || 'Current'} → ${doc.toSite || 'Target Site'}`,
    amountOrMetric: 'Site Change',
    priority: 'Normal',
    stage: status === 'Pending' ? 'Pending Operations Review' : `${status} by HR / Ops`,
    status,
    reason: doc.reason || '',
    remarks: doc.remarks || '',
    actionBy: doc.transferredBy || '',
    actionAt: doc.effectiveDate || '',
    details: {
      'Current Site': doc.fromSite || '—',
      'Target Site': doc.toSite || '—',
      'Target Client': doc.toClient || '—',
      'Effective Date': formatDateShort(doc.effectiveDate),
    },
  };
};

const normalizeHrRequest = (doc) => ({
  id: doc.requestId || doc._id.toString(),
  _id: doc._id.toString(),
  sourceModel: 'HRRequest',
  categoryId: doc.categoryId,
  categoryLabel: doc.categoryLabel || doc.categoryId,
  employeeId: doc.employeeId,
  employeeName: doc.employeeName,
  designation: doc.designation || 'Staff',
  site: doc.site || 'Main Site',
  submittedDate: (doc.submittedDate || doc.createdAt?.toISOString() || '').slice(0, 10),
  summary: doc.summary || `${doc.categoryLabel || doc.categoryId} Request`,
  amountOrMetric: doc.amountOrMetric || '',
  priority: doc.priority || 'Normal',
  stage: doc.stage || 'Pending HR / Admin Review',
  status: doc.status || 'Pending',
  reason: doc.reason || '',
  remarks: doc.remarks || '',
  actionBy: doc.actionBy || '',
  actionAt: doc.actionAt || '',
  details: doc.details || {},
});

/**
 * @desc    Get live per-category pending counts for HR Requests Hub cards
 * @route   GET /api/hr-requests/summary
 * @access  Private
 */
export const getHrRequestsSummary = async (req, res) => {
  try {
    const user = req.user;
    const companyId = resolveScopedCompanyId(req, req.query.companyId);
    const empFilter = getEmployeeFilter(user);

    const [
      attCorrCount,
      leaveCount,
      overtimeCount,
      loanCount,
      pendingReimbs,
      pendingInv,
      sepCount,
      transferCount,
      hrReqAgg,
    ] = await Promise.all([
      AttendanceCorrection.countDocuments({ companyId, status: 'pendingCorrection', ...empFilter }),
      Leave.countDocuments({ companyId, status: { $regex: /^pending/i }, ...empFilter }),
      Overtime.countDocuments({ companyId, status: { $regex: /^pending$/i }, ...empFilter }),
      AdvanceLoanRequest.countDocuments({ companyId, type: 'loan', status: { $regex: /^pending$/i }, ...empFilter }),
      ReimbursementClaim.find({ companyId, approvalStatus: { $regex: /^pending|sent back|submitted/i }, ...empFilter }).lean(),
      InventoryRequest.find({ companyId, recordType: 'request', status: { $regex: /^pending/i }, ...empFilter })
        .select('requestType category')
        .lean(),
      Separation.countDocuments({
        companyId,
        settlementStatus: { $in: ['Pending Clearance', 'Pending Approval'] },
        ...empFilter,
      }),
      Transfer.countDocuments({ companyId, status: 'Pending', ...empFilter }),
      HRRequest.aggregate([
        { $match: { companyId, status: 'Pending', ...empFilter } },
        { $group: { _id: '$categoryId', count: { $sum: 1 } } },
      ]),
    ]);

    let reimbCount = Array.isArray(pendingReimbs) ? pendingReimbs.length : 0;
    if (user?.role === 'user' && Array.isArray(pendingReimbs) && pendingReimbs.length > 0) {
      const fallbackWorkflow = await getCompanyApprovalWorkflow(companyId, 'reimbursement');
      const empIds = Array.from(new Set(pendingReimbs.map((c) => c.employeeId).filter(Boolean)));
      const empMap = new Map();
      if (empIds.length > 0) {
        const emps = await Employee.find({
          companyId,
          $or: [{ employeeId: { $in: empIds } }, { employeeCode: { $in: empIds } }],
        })
          .select('employeeId employeeCode reportingManager')
          .lean();
        emps.forEach((e) => {
          if (e.employeeId) empMap.set(e.employeeId, e);
          if (e.employeeCode) empMap.set(e.employeeCode, e);
        });
      }
      reimbCount = pendingReimbs.filter((c) =>
        canUserActOnReimbursementClaim(user, c, fallbackWorkflow, empMap.get(c.employeeId))
      ).length;
    }

    let assetCount = 0;
    let uniformCount = 0;
    for (const inv of pendingInv) {
      if (isAssetInventoryItem(inv)) assetCount += 1;
      else uniformCount += 1;
    }

    const hrMap = {};
    for (const row of hrReqAgg) {
      hrMap[row._id] = row.count;
    }

    const counts = {};
    for (const id of ALL_CATEGORY_IDS) {
      counts[id] = hrMap[id] || 0;
    }

    counts['attendance-correction'] += attCorrCount;
    counts.leaves += leaveCount;
    counts.overtime += overtimeCount;
    counts.loans += loanCount;
    counts.reimbursement += reimbCount;
    counts['asset-requisition'] += assetCount;
    counts.uniform += uniformCount;
    counts.resignation += sepCount;
    counts['transfer-request'] += transferCount;

    return res.status(200).json({
      success: true,
      companyId,
      counts,
    });
  } catch (error) {
    console.error('Error in getHrRequestsSummary:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * @desc    Get live requests for a specific category (or all categories)
 * @route   GET /api/hr-requests
 * @access  Private
 */
export const getHrRequests = async (req, res) => {
  try {
    const user = req.user;
    const companyId = resolveScopedCompanyId(req, req.query.companyId);
    const { categoryId } = req.query;
    const empFilter = getEmployeeFilter(user);

    const targets = categoryId && categoryId !== 'all' ? [categoryId] : ALL_CATEGORY_IDS;
    const results = [];

    const tasks = [];

    if (targets.includes('attendance-correction')) {
      tasks.push(
        AttendanceCorrection.find({ companyId, ...empFilter })
          .sort({ createdAt: -1 })
          .lean()
          .then((docs) => results.push(...docs.map(normalizeAttendanceCorrection)))
      );
    }

    if (targets.includes('leaves')) {
      tasks.push(
        Leave.find({ companyId, ...empFilter })
          .sort({ createdAt: -1 })
          .lean()
          .then((docs) => results.push(...docs.map(normalizeLeave)))
      );
    }

    if (targets.includes('overtime')) {
      tasks.push(
        Overtime.find({ companyId, ...empFilter })
          .sort({ createdAt: -1 })
          .lean()
          .then((docs) => results.push(...docs.map(normalizeOvertime)))
      );
    }

    if (targets.includes('loans')) {
      tasks.push(
        AdvanceLoanRequest.find({ companyId, type: 'loan', ...empFilter })
          .sort({ createdAt: -1 })
          .lean()
          .then((docs) => results.push(...docs.map(normalizeLoan)))
      );
    }

    if (targets.includes('reimbursement')) {
      tasks.push(
        (async () => {
          const docs = await ReimbursementClaim.find({ companyId, ...empFilter })
            .sort({ createdAt: -1 })
            .lean();
          const fallbackWorkflow = await getCompanyApprovalWorkflow(companyId, 'reimbursement');
          const empMap = new Map();
          if (user?.role === 'user' && docs.length > 0) {
            const empIds = Array.from(new Set(docs.map((c) => c.employeeId).filter(Boolean)));
            if (empIds.length > 0) {
              const emps = await Employee.find({
                companyId,
                $or: [{ employeeId: { $in: empIds } }, { employeeCode: { $in: empIds } }],
              })
                .select('employeeId employeeCode reportingManager')
                .lean();
              emps.forEach((e) => {
                if (e.employeeId) empMap.set(e.employeeId, e);
                if (e.employeeCode) empMap.set(e.employeeCode, e);
              });
            }
          }
          const visibleDocs = user?.role === 'user'
            ? docs.filter((c) => canUserViewReimbursementClaim(user, c, fallbackWorkflow, empMap.get(c.employeeId)))
            : docs;
          results.push(
            ...visibleDocs.map((c) =>
              normalizeReimbursement(c, user, fallbackWorkflow, empMap.get(c.employeeId))
            )
          );
        })()
      );
    }

    if (targets.includes('asset-requisition') || targets.includes('uniform')) {
      tasks.push(
        InventoryRequest.find({ companyId, recordType: 'request', ...empFilter })
          .sort({ createdAt: -1 })
          .lean()
          .then((docs) => {
            for (const doc of docs) {
              const norm = normalizeInventory(doc);
              if (targets.includes(norm.categoryId)) {
                results.push(norm);
              }
            }
          })
      );
    }

    if (targets.includes('resignation')) {
      tasks.push(
        Separation.find({ companyId, ...empFilter })
          .sort({ createdAt: -1 })
          .lean()
          .then((docs) => results.push(...docs.map(normalizeSeparation)))
      );
    }

    if (targets.includes('transfer-request')) {
      tasks.push(
        Transfer.find({ companyId, ...empFilter })
          .sort({ createdAt: -1 })
          .lean()
          .then((docs) => results.push(...docs.map(normalizeTransfer)))
      );
    }

    const hrReqCategories = targets.filter((t) => WORKFLOW_CATEGORIES.has(t) || t === 'resignation' || t === 'transfer-request');
    if (hrReqCategories.length > 0) {
      tasks.push(
        HRRequest.find({ companyId, categoryId: { $in: hrReqCategories }, ...empFilter })
          .sort({ createdAt: -1 })
          .lean()
          .then((docs) => results.push(...docs.map(normalizeHrRequest)))
      );
    }

    await Promise.all(tasks);

    // Sort newest first
    results.sort((a, b) => String(b.submittedDate || '').localeCompare(String(a.submittedDate || '')));

    return res.status(200).json({
      success: true,
      companyId,
      count: results.length,
      requests: results,
    });
  } catch (error) {
    console.error('Error in getHrRequests:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * @desc    Create a new request in MongoDB (routed to the appropriate collection)
 * @route   POST /api/hr-requests
 * @access  Private
 */
export const createHrRequest = async (req, res) => {
  try {
    const user = req.user;
    const companyId = resolveScopedCompanyId(req, req.body?.companyId);
    const body = req.body || {};
    const categoryId = body.categoryId;

    if (!categoryId) {
      return res.status(400).json({ success: false, message: 'categoryId is required' });
    }

    const empId = user?.role === 'employee'
      ? (user.employeeId || user.id || body.employeeId)
      : (body.employeeId || user?.employeeId || user?.id);

    let empDoc = null;
    if (empId) {
      const empOr = [{ employeeId: empId }, { employeeCode: empId }];
      if (mongoose.isValidObjectId(empId)) empOr.push({ _id: empId });
      empDoc = await Employee.findOne({ companyId, $or: empOr }).lean();
    }

    const employeeId = empDoc?.employeeId || empId || 'EMP';
    const employeeName = empDoc?.name || body.employeeName || user?.name || 'Employee';
    const designation = empDoc?.designation || body.designation || 'Staff';
    const department = empDoc?.department || body.department || 'Operations';
    const site = body.site || empDoc?.siteLocation || empDoc?.site || 'Main Site';
    const todayStr = new Date().toISOString().slice(0, 10);

    let createdNormalized = null;

    if (categoryId === 'attendance-correction') {
      const correctionId = `COR-${Date.now().toString().slice(-6)}`;
      const doc = await AttendanceCorrection.create({
        correctionId,
        employeeId,
        employeeName,
        clientName: empDoc?.clientName || empDoc?.companyName || '',
        companyName: empDoc?.companyName || '',
        site,
        date: body.date || todayStr,
        originalCheckIn: body.originalCheckIn || null,
        originalCheckOut: body.originalCheckOut || null,
        requestedCheckIn: body.requestedCheckIn || '09:00',
        requestedCheckOut: body.requestedCheckOut || '18:00',
        requestedStatus: body.requestedStatus || 'Present',
        category: body.subType || body.category || 'Missed Punch',
        reason: body.reason || 'Attendance regularisation request',
        status: 'pendingCorrection',
        submittedAt: todayStr,
        submittedBy: employeeName,
        companyId,
        adminEmail: user?.adminEmail || user?.email || 'admin@rrsecurity.com',
      });
      createdNormalized = normalizeAttendanceCorrection(doc);
    } else if (categoryId === 'overtime') {
      const hours = Number(body.hours || body.amountOrValue || 2);
      const rate = Number(empDoc?.overtimeRate) || 150;
      const overtimeId = `OT-${Date.now().toString().slice(-6)}`;
      const doc = await Overtime.create({
        overtimeId,
        companyId,
        adminEmail: user?.adminEmail || user?.email || 'admin@rrsecurity.com',
        employeeId,
        employeeName,
        clientName: empDoc?.clientName || empDoc?.companyName || '',
        site,
        department,
        designation,
        date: body.date || todayStr,
        shift: body.shift || body.subType || 'Day Shift',
        overtimeHours: hours,
        overtimeRate: rate,
        overtimeAmount: Math.round(hours * rate),
        reason: body.reason || 'Extra duty coverage',
        status: 'pending',
      });
      createdNormalized = normalizeOvertime(doc);
    } else if (categoryId === 'loans') {
      const amount = Number(String(body.amount || body.extraField1 || 10000).replace(/[^\d.]/g, '')) || 10000;
      const months = Math.max(1, parseInt(String(body.numberOfMonths || body.amountOrValue || 6), 10) || 6);
      const requestId = `LN-${new Date().getFullYear()}-${Date.now().toString().slice(-4)}`;
      const doc = await AdvanceLoanRequest.create({
        companyId,
        adminEmail: user?.adminEmail || user?.email || 'admin@rrsecurity.com',
        requestId,
        employeeId,
        employeeCode: empDoc?.employeeCode || employeeId,
        employeeName,
        department,
        designation,
        site,
        clientName: empDoc?.clientName || empDoc?.companyName || '',
        type: 'loan',
        amount,
        interestRate: 0,
        totalInterest: 0,
        totalRepayable: amount,
        reason: body.reason || body.subType || 'Personal Loan',
        requestDate: todayStr,
        issueDate: todayStr,
        deductionMethod: 'monthly-emi',
        emiAmount: Math.ceil(amount / months),
        numberOfMonths: months,
        remainingAmount: amount,
        status: 'pending',
      });
      createdNormalized = normalizeLoan(doc);
    } else if (categoryId === 'reimbursement') {
      const claimedAmount = Number(String(body.claimedAmount || body.amountOrValue || 0).replace(/[^\d.]/g, '')) || 0;
      const claimId = `CLM-${new Date().getFullYear()}-${Date.now().toString().slice(-4)}`;
      const workflow = await getCompanyApprovalWorkflow(companyId, 'reimbursement');
      const doc = await ReimbursementClaim.create({
        companyId,
        adminEmail: user?.adminEmail || user?.email || 'admin@rrsecurity.com',
        claimId,
        employeeId,
        employeeCode: empDoc?.employeeCode || employeeId,
        employeeName,
        department,
        designation,
        site,
        clientName: empDoc?.clientName || empDoc?.companyName || '',
        expenseType: body.expenseType || body.subType || 'Travel & Conveyance',
        expenseDate: body.date || todayStr,
        claimMonth: (body.date || todayStr).slice(0, 7),
        payrollMonth: body.payrollMonth || (body.date || todayStr).slice(0, 7),
        claimedAmount,
        merchantName: body.merchantName || body.extraField1 || '',
        receiptName: body.receiptName || body.extraField2 || '',
        billAttachmentUrl: body.billAttachmentUrl || '',
        description: body.reason || '',
        purpose: body.reason || '',
        approvalStatus: 'Pending Approval',
        workflowType: workflow.workflowType,
        approvalLevels: workflow.approvalLevels,
        currentApprovalLevel: workflow.currentApprovalLevel,
        pendingApproverRole: workflow.pendingApproverRole,
        paymentStatus: 'Unpaid',
        auditTrail: [
          {
            action: 'Claim Submitted',
            by: employeeName,
            date: todayStr,
            notes: `Expense of ₹${claimedAmount.toLocaleString('en-IN')} submitted. Routed to Level 1 (${workflow.pendingApproverRole}).`,
          },
        ],
      });
      createdNormalized = normalizeReimbursement(doc, user, workflow, empDoc);
    } else if (categoryId === 'asset-requisition' || categoryId === 'uniform') {
      const isAsset = categoryId === 'asset-requisition';
      const requestId = `INV-${Date.now().toString().slice(-6)}`;
      const doc = await InventoryRequest.create({
        recordType: 'request',
        companyId,
        adminEmail: user?.adminEmail || user?.email || 'admin@rrsecurity.com',
        requestId,
        requestDate: todayStr,
        requestType: isAsset ? 'asset' : 'uniform',
        employeeId,
        employeeName,
        designation,
        department,
        clientName: empDoc?.clientName || empDoc?.companyName || '',
        site,
        itemName: body.itemName || (isAsset ? body.extraField1 : body.subType) || (isAsset ? 'Field Equipment' : 'Uniform Set'),
        category: isAsset ? (body.subType || 'Equipment') : 'Uniform',
        size: !isAsset ? (body.extraField1 || 'Standard') : 'N/A',
        quantity: Math.max(1, parseInt(body.quantity || body.amountOrValue || 1, 10) || 1),
        reason: body.reason || 'Operational Requirement',
        urgency: body.priority || 'Normal',
        deliveryLocation: site,
        status: 'Pending Review',
      });
      createdNormalized = normalizeInventory(doc);
    } else if (categoryId === 'leaves') {
      const fromDate = body.fromDate || body.date || todayStr;
      const toDate = body.toDate || fromDate;
      const days = Math.max(1, Number(body.days) || 1);
      const leaveId = `LVE-${Date.now().toString().slice(-6)}`;
      const doc = await Leave.create({
        leaveId,
        companyId,
        adminEmail: user?.adminEmail || user?.email || 'admin@rrsecurity.com',
        employeeId,
        employeeName,
        employeeRole: designation,
        department,
        site,
        clientName: empDoc?.clientName || empDoc?.companyName || '',
        leaveCode: body.leaveCode || 'CL',
        leaveType: body.leaveType || body.subType || 'Casual Leave',
        category: body.category || 'Paid',
        durationType: body.durationType || 'Full Day',
        fromDate,
        toDate,
        days,
        reason: body.reason || 'Leave request',
        remarks: body.remarks || '',
        status: 'Pending',
        appliedBy: employeeName,
      });
      createdNormalized = normalizeLeave(doc);
    } else {
      const requestId = await generateHrRequestId(companyId, categoryId);
      const doc = await HRRequest.create({
        companyId,
        requestId,
        categoryId,
        categoryLabel: body.categoryLabel || categoryId,
        employeeId,
        employeeName,
        designation,
        department,
        site,
        submittedDate: body.submittedDate || todayStr,
        summary: body.summary || `${body.categoryLabel || categoryId} Request`,
        amountOrMetric: body.amountOrMetric || '',
        priority: body.priority || 'Normal',
        stage: body.stage || 'Pending HR / Admin Review',
        status: 'Pending',
        reason: body.reason || '',
        remarks: '',
        details: body.details || {},
        metadata: body.metadata || {},
      });
      createdNormalized = normalizeHrRequest(doc);
    }

    // Non-blocking admin notification
    try {
      const isReimbursement = categoryId === 'reimbursement';
      const pendingRoleText = createdNormalized.pendingApproverRole
        ? ` • Pending Level ${createdNormalized.currentApprovalLevel || 1} (${createdNormalized.pendingApproverRole})`
        : '';
      await createSystemNotification({
        companyId,
        adminEmail: user?.adminEmail || user?.email || 'admin@rrsecurity.com',
        recipientRole: 'admin',
        recipientId: 'admin',
        type: isReimbursement ? 'reimbursement' : 'hr-request',
        title: `New ${createdNormalized.categoryLabel} Request`,
        message: `${employeeName} (${employeeId}) submitted: ${createdNormalized.summary}${pendingRoleText}`,
        employeeId,
        employeeName,
        targetModule: isReimbursement ? 'reimbursements' : 'hr-requests',
        targetUrl: isReimbursement
          ? '/admin/reimbursements'
          : `/admin/hr-management/requests/${categoryId}`,
        referenceId: createdNormalized.id,
        priority: createdNormalized.priority === 'High' ? 'important' : 'normal',
      });
    } catch {
      // ignore non-fatal notification failure
    }

    return res.status(201).json({
      success: true,
      message: `${createdNormalized.categoryLabel} request submitted successfully.`,
      request: createdNormalized,
    });
  } catch (error) {
    console.error('Error in createHrRequest:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * @desc    Approve, Reject, or Cancel a request across any HR Hub category
 * @route   PUT /api/hr-requests/:id/action
 * @access  Private
 */
export const actionHrRequest = async (req, res) => {
  try {
    const user = req.user;
    const companyId = resolveScopedCompanyId(req, req.body?.companyId);
    const { id } = req.params;
    const { action, remarks = '', sourceModel, categoryId } = req.body || {};

    if (!['Approved', 'Rejected', 'Cancelled'].includes(action)) {
      return res.status(400).json({ success: false, message: 'Invalid action. Use Approved, Rejected, or Cancelled.' });
    }

    if (user?.role === 'employee' && action !== 'Cancelled') {
      return res.status(403).json({ success: false, message: 'Employees can only withdraw their own pending requests.' });
    }

    const adminName = user?.name || user?.email || 'HR / Admin';
    const actionAt = formatActionTimestamp();
    const todayStr = new Date().toISOString().slice(0, 10);
    const isValidObjId = mongoose.isValidObjectId(id);

    // 1. Check HRRequest first (or when sourceModel === 'HRRequest')
    if (!sourceModel || sourceModel === 'HRRequest') {
      const hrDoc = await HRRequest.findOne({
        companyId,
        $or: [...(isValidObjId ? [{ _id: id }] : []), { requestId: id }],
      });
      if (hrDoc) {
        if (user?.role === 'employee' && hrDoc.employeeId !== (user.employeeId || user.id)) {
          return res.status(403).json({ success: false, message: 'Not authorized to modify this request.' });
        }
        hrDoc.status = action;
        hrDoc.remarks = remarks || hrDoc.remarks;
        hrDoc.actionBy = adminName;
        hrDoc.actionAt = actionAt;
        hrDoc.stage =
          action === 'Approved'
            ? 'Approved by HR / Admin'
            : action === 'Rejected'
              ? 'Rejected by HR / Admin'
              : 'Withdrawn by Employee';
        await hrDoc.save();

        // If Bank Change is approved and metadata has bank details, update employee record in MongoDB
        if (action === 'Approved' && hrDoc.categoryId === 'bank-change' && hrDoc.metadata?.accountNumber) {
          await Employee.findOneAndUpdate(
            { companyId, employeeId: hrDoc.employeeId },
            {
              $set: {
                ...(hrDoc.metadata.bankName ? { bankName: hrDoc.metadata.bankName } : {}),
                bankAccountNo: hrDoc.metadata.accountNumber,
                ...(hrDoc.metadata.ifscCode ? { ifscCode: hrDoc.metadata.ifscCode } : {}),
              },
            }
          ).catch(() => {});
        }

        return res.status(200).json({ success: true, request: normalizeHrRequest(hrDoc) });
      }
    }

    // 2. Route to the specific underlying model
    if (sourceModel === 'AttendanceCorrection' || categoryId === 'attendance-correction') {
      const doc = await AttendanceCorrection.findOne({
        companyId,
        $or: [...(isValidObjId ? [{ _id: id }] : []), { correctionId: id }],
      });
      if (doc) {
        doc.status = action === 'Approved' ? 'approved' : 'rejected';
        doc.adminRemarks = remarks || doc.adminRemarks;
        if (action === 'Rejected') doc.rejectReason = remarks;
        doc.reviewedBy = adminName;
        doc.reviewedAt = actionAt;
        await doc.save();
        return res.status(200).json({ success: true, request: normalizeAttendanceCorrection(doc) });
      }
    }

    if (sourceModel === 'Leave' || categoryId === 'leaves') {
      const doc = await Leave.findOne({
        companyId,
        $or: [...(isValidObjId ? [{ _id: id }] : []), { leaveId: id }],
      });
      if (doc) {
        doc.status = action;
        if (remarks) doc.remarks = remarks;
        doc.processedOn = todayStr;
        if (action === 'Approved') doc.approvedBy = adminName;
        if (action === 'Rejected') doc.rejectedBy = adminName;
        await doc.save();
        return res.status(200).json({ success: true, request: normalizeLeave(doc) });
      }
    }

    if (sourceModel === 'Overtime' || categoryId === 'overtime') {
      const doc = await Overtime.findOne({
        companyId,
        $or: [...(isValidObjId ? [{ _id: id }] : []), { overtimeId: id }],
      });
      if (doc) {
        doc.status = action === 'Approved' ? 'approved' : 'rejected';
        if (remarks) doc.remarks = remarks;
        doc.approvedBy = adminName;
        doc.approvedAt = actionAt;
        await doc.save();
        return res.status(200).json({ success: true, request: normalizeOvertime(doc) });
      }
    }

    if (sourceModel === 'AdvanceLoanRequest' || categoryId === 'loans') {
      const doc = await AdvanceLoanRequest.findOne({
        companyId,
        $or: [...(isValidObjId ? [{ _id: id }] : []), { requestId: id }],
      });
      if (doc) {
        doc.status = action === 'Approved' ? 'approved' : 'rejected';
        if (remarks) doc.remarks = remarks;
        if (action === 'Rejected') doc.rejectionReason = remarks || 'Rejected by HR';
        if (action === 'Approved') {
          doc.approvedAmount = doc.totalRepayable || doc.amount;
          doc.approvedDate = todayStr;
          doc.approvedBy = adminName;
        }
        await doc.save();
        if (action === 'Rejected') {
          await DeductionSchedule.deleteMany({ requestId: doc.requestId, companyId });
        }
        return res.status(200).json({ success: true, request: normalizeLoan(doc) });
      }
    }

    if (sourceModel === 'ReimbursementClaim' || categoryId === 'reimbursement') {
      const doc = await ReimbursementClaim.findOne({
        companyId,
        $or: [...(isValidObjId ? [{ _id: id }] : []), { claimId: id }],
      });
      if (doc) {
        if (action === 'Cancelled') {
          doc.approvalStatus = 'Withdrawn';
          doc.currentApprovalLevel = null;
          doc.pendingApproverRole = '';
          doc.approverName = adminName;
          doc.approvedDate = todayStr;
          await doc.save();
          return res.status(200).json({ success: true, request: normalizeReimbursement(doc, user) });
        }

        const stepAction = action === 'Approved' ? 'approve' : 'reject';
        const stepResult = await applyReimbursementApprovalStep({
          claim: doc,
          user,
          action: stepAction,
          remarks,
        });

        if (!stepResult.ok) {
          return res.status(stepResult.statusCode || 403).json({
            success: false,
            message: stepResult.message,
          });
        }

        await doc.save();

        const fallbackWorkflow = await getCompanyApprovalWorkflow(companyId, 'reimbursement');
        return res.status(200).json({
          success: true,
          message: stepResult.isFinalApproval
            ? `Claim ${doc.claimId} ${doc.approvalStatus.toLowerCase()}.`
            : `Level approved by ${stepResult.completedRole}. Forwarded to ${stepResult.nextRole} (Level ${stepResult.nextLevel}).`,
          request: normalizeReimbursement(doc, user, fallbackWorkflow),
        });
      }
    }

    if (sourceModel === 'InventoryRequest' || categoryId === 'asset-requisition' || categoryId === 'uniform') {
      const doc = await InventoryRequest.findOne({
        companyId,
        $or: [...(isValidObjId ? [{ _id: id }] : []), { requestId: id }],
      });
      if (doc) {
        doc.status = action === 'Approved' ? 'Approved' : action === 'Rejected' ? 'Rejected' : 'Cancelled';
        if (remarks) doc.adminRemarks = remarks;
        doc.reviewedBy = adminName;
        doc.reviewedAt = actionAt;
        await doc.save();
        return res.status(200).json({ success: true, request: normalizeInventory(doc) });
      }
    }

    if (sourceModel === 'Separation' || categoryId === 'resignation') {
      const doc = await Separation.findOne({
        companyId,
        $or: [...(isValidObjId ? [{ _id: id }] : []), { settlementId: id }],
      });
      if (doc) {
        doc.settlementStatus =
          action === 'Approved'
            ? 'Approved for Payout'
            : 'Cancelled';
        if (remarks) doc.remarks = remarks;
        await doc.save();
        return res.status(200).json({ success: true, request: normalizeSeparation(doc) });
      }
    }

    if (sourceModel === 'Transfer' || categoryId === 'transfer-request') {
      const doc = await Transfer.findOne({
        companyId,
        $or: [...(isValidObjId ? [{ _id: id }] : []), { transferId: id }],
      });
      if (doc) {
        doc.status = action === 'Approved' ? 'Completed' : 'Cancelled';
        if (remarks) doc.remarks = remarks;
        await doc.save();
        return res.status(200).json({ success: true, request: normalizeTransfer(doc) });
      }
    }

    return res.status(404).json({ success: false, message: 'Request not found for this company.' });
  } catch (error) {
    console.error('Error in actionHrRequest:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * @desc    Delete a request from MongoDB (Admin / HR)
 * @route   DELETE /api/hr-requests/:id
 * @access  Private (Admin / HR / Manager)
 */
export const deleteHrRequest = async (req, res) => {
  try {
    const companyId = resolveScopedCompanyId(req, req.query?.companyId);
    const { id } = req.params;
    const { sourceModel, categoryId } = req.query || {};
    const isValidObjId = mongoose.isValidObjectId(id);

    if (!sourceModel || sourceModel === 'HRRequest') {
      const deleted = await HRRequest.findOneAndDelete({
        companyId,
        $or: [...(isValidObjId ? [{ _id: id }] : []), { requestId: id }],
      });
      if (deleted) {
        return res.status(200).json({ success: true, message: 'Request deleted.' });
      }
    }

    if (sourceModel === 'AttendanceCorrection' || categoryId === 'attendance-correction') {
      const deleted = await AttendanceCorrection.findOneAndDelete({
        companyId,
        $or: [...(isValidObjId ? [{ _id: id }] : []), { correctionId: id }],
      });
      if (deleted) return res.status(200).json({ success: true, message: 'Request deleted.' });
    }

    if (sourceModel === 'Leave' || categoryId === 'leaves') {
      const deleted = await Leave.findOneAndDelete({
        companyId,
        $or: [...(isValidObjId ? [{ _id: id }] : []), { leaveId: id }],
      });
      if (deleted) return res.status(200).json({ success: true, message: 'Request deleted.' });
    }

    if (sourceModel === 'Overtime' || categoryId === 'overtime') {
      const deleted = await Overtime.findOneAndDelete({
        companyId,
        $or: [...(isValidObjId ? [{ _id: id }] : []), { overtimeId: id }],
      });
      if (deleted) return res.status(200).json({ success: true, message: 'Request deleted.' });
    }

    if (sourceModel === 'AdvanceLoanRequest' || categoryId === 'loans') {
      const deleted = await AdvanceLoanRequest.findOneAndDelete({
        companyId,
        $or: [...(isValidObjId ? [{ _id: id }] : []), { requestId: id }],
      });
      if (deleted) {
        await DeductionSchedule.deleteMany({ requestId: deleted.requestId, companyId });
        return res.status(200).json({ success: true, message: 'Request deleted.' });
      }
    }

    if (sourceModel === 'ReimbursementClaim' || categoryId === 'reimbursement') {
      const deleted = await ReimbursementClaim.findOneAndDelete({
        companyId,
        $or: [...(isValidObjId ? [{ _id: id }] : []), { claimId: id }],
      });
      if (deleted) return res.status(200).json({ success: true, message: 'Request deleted.' });
    }

    if (sourceModel === 'InventoryRequest' || categoryId === 'asset-requisition' || categoryId === 'uniform') {
      const deleted = await InventoryRequest.findOneAndDelete({
        companyId,
        $or: [...(isValidObjId ? [{ _id: id }] : []), { requestId: id }],
      });
      if (deleted) return res.status(200).json({ success: true, message: 'Request deleted.' });
    }

    return res.status(404).json({ success: false, message: 'Request not found.' });
  } catch (error) {
    console.error('Error in deleteHrRequest:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

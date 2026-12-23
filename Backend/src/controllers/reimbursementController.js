import mongoose from 'mongoose';
import { ReimbursementClaim, ExpenseType } from '../models/reimbursementModel.js';
import Employee from '../models/employeeModel.js';
import { createSystemNotification } from './notificationController.js';
import { rejectIfPeriodClosed } from '../services/periodLockService.js';
import {
  getCompanyApprovalWorkflow,
  canUserViewReimbursementClaim,
  canUserActOnReimbursementClaim,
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

/**
 * Strictly resolve tenant companyId for all reimbursement operations.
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

const buildIdOrClaimFilter = (companyId, id) => {
  const or = [{ claimId: id }];
  if (mongoose.isValidObjectId(id)) {
    or.unshift({ _id: id });
  }
  return { companyId, $or: or };
};

const DEFAULT_EXPENSE_TYPES = [
  { name: 'Travel / Conveyance', code: 'TRV', category: 'Travel', maxLimit: 15000, requiresReceipt: true, taxExempt: true, status: 'Active', description: 'Fuel, cab, public transit, and travel expenses incurred during official duty.' },
  { name: 'Mobile / Internet', code: 'MOB', category: 'Utilities', maxLimit: 3000, requiresReceipt: true, taxExempt: true, status: 'Active', description: 'Monthly phone bill and broadband internet expenses for communication.' },
  { name: 'Food & Meals', code: 'FOD', category: 'Meals', maxLimit: 5000, requiresReceipt: true, taxExempt: false, status: 'Active', description: 'Meal allowance during overtime, client meetings, or off-site assignments.' },
  { name: 'Client Entertainment', code: 'ENT', category: 'Business', maxLimit: 20000, requiresReceipt: true, taxExempt: false, status: 'Active', description: 'Client meeting expenses, lunches, and hospitality.' },
  { name: 'Uniform & Safety Gear', code: 'UNI', category: 'Operations', maxLimit: 10000, requiresReceipt: true, taxExempt: true, status: 'Active', description: 'Security uniform replacements, safety boots, torches, and equipment.' },
  { name: 'Office Supplies & Courier', code: 'OFF', category: 'Admin', maxLimit: 5000, requiresReceipt: true, taxExempt: true, status: 'Active', description: 'Stationery, site registers, courier and postal dispatches.' },
  { name: 'Medical / Emergency', code: 'MED', category: 'Health', maxLimit: 25000, requiresReceipt: true, taxExempt: true, status: 'Active', description: 'Emergency medical aid, first aid consumables, and duty accident care.' },
  { name: 'Relocation / Transfer', code: 'REL', category: 'Travel', maxLimit: 50000, requiresReceipt: true, taxExempt: true, status: 'Active', description: 'Site relocation allowance, packing, and temporary transit lodging.' },
];

/**
 * Helper to generate sequential Claim ID per company: CLM-YYYY-XXX
 */
const generateClaimId = async (companyId) => {
  const currentYear = new Date().getFullYear();
  const regex = new RegExp(`^CLM-${currentYear}-(\\d+)$`, 'i');
  const existing = await ReimbursementClaim.find({ companyId, claimId: regex })
    .select('claimId')
    .lean();

  let maxNum = 0;
  for (const doc of existing) {
    const m = String(doc.claimId || '').match(regex);
    if (m) {
      const n = parseInt(m[1], 10);
      if (!Number.isNaN(n) && n > maxNum) maxNum = n;
    }
  }
  return `CLM-${currentYear}-${String(maxNum + 1).padStart(3, '0')}`;
};

/**
 * @desc    Get all reimbursement claims for company (with filters)
 * @route   GET /api/reimbursements
 * @access  Private
 */
export const getReimbursementClaims = async (req, res) => {
  try {
    const user = req.user;
    const companyId = resolveScopedCompanyId(req, req.query.companyId);
    const { status, paymentStatus, department, site, expenseType, month, search, employeeId } = req.query;

    const query = { companyId };

    // Employee isolation: If employee logs in, only view own claims
    if (user.role === 'employee') {
      const empId = user.employeeId || user.id;
      if (empId) {
        query.employeeId = empId;
      }
    } else if (employeeId) {
      query.employeeId = employeeId;
    }

    if (status && status !== 'All') {
      query.approvalStatus = status;
    }

    if (paymentStatus && paymentStatus !== 'All') {
      query.paymentStatus = paymentStatus;
    }

    if (department && department !== 'All') {
      query.department = department;
    }

    if (site && site !== 'All') {
      query.site = site;
    }

    if (expenseType && expenseType !== 'All') {
      query.expenseType = expenseType;
    }

    if (month) {
      query.expenseDate = { $regex: new RegExp(`^${month}`, 'i') };
    }

    if (search) {
      const s = search.trim();
      const regex = new RegExp(s, 'i');
      query.$or = [
        { claimId: regex },
        { employeeId: regex },
        { employeeCode: regex },
        { employeeName: regex },
        { expenseType: regex },
        { merchantName: regex },
        { description: regex },
      ];
    }

    const claims = await ReimbursementClaim.find(query).sort({ createdAt: -1 });

    let filteredClaims = claims;
    let fallbackWorkflow = null;
    const empMap = new Map();

    if (user.role === 'user') {
      fallbackWorkflow = await getCompanyApprovalWorkflow(companyId, 'reimbursement');
      const empIds = Array.from(new Set(claims.map((c) => c.employeeId).filter(Boolean)));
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
      filteredClaims = claims.filter((c) =>
        canUserViewReimbursementClaim(user, c, fallbackWorkflow, empMap.get(c.employeeId))
      );
    }

    return res.status(200).json({
      success: true,
      count: filteredClaims.length,
      claims: filteredClaims.map((c) => {
        const obj = c.toJSON();
        obj.canApproveCurrentLevel = canUserActOnReimbursementClaim(
          user,
          c,
          fallbackWorkflow,
          empMap.get(c.employeeId)
        );
        return obj;
      }),
    });
  } catch (error) {
    console.error('Error fetching reimbursement claims:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve reimbursement claims from database.',
      error: error.message,
    });
  }
};

/**
 * @desc    Create new reimbursement claim
 * @route   POST /api/reimbursements
 * @access  Private
 */
export const createReimbursementClaim = async (req, res) => {
  try {
    const user = req.user;
    const companyId = resolveScopedCompanyId(req, req.body.companyId);
    const adminEmail = user?.email || 'admin@rrsecurity.com';
    const data = req.body;

    // Resolve employee details strictly scoped to this company
    let empCode = data.employeeCode || data.employeeId || '';
    let empName = data.employeeName || '';
    let dept = data.department || 'General';
    let desig = data.designation || 'Staff';
    let site = data.site || 'Main Site';
    let clientName = data.clientName || '';

    const lookupEmpId = data.employeeId || data.employeeCode;
    if (lookupEmpId) {
      const empOr = [{ employeeId: lookupEmpId }, { employeeCode: lookupEmpId }];
      if (mongoose.isValidObjectId(lookupEmpId)) {
        empOr.push({ _id: lookupEmpId });
      }
      const emp = await Employee.findOne({ companyId, $or: empOr }).lean();
      if (emp) {
        empCode = emp.employeeId || emp.employeeCode || empCode;
        empName = emp.name || empName;
        dept = emp.department || dept;
        desig = emp.designation || desig;
        site = emp.site || emp.siteLocation || site;
        clientName = emp.clientName || emp.companyName || clientName;
      }
    }

    const claimId = data.claimId || await generateClaimId(companyId);
    const claimedAmt = Number(data.claimedAmount ?? data.amount) || 0;
    const expenseDate = data.expenseDate || new Date().toISOString().slice(0, 10);
    const claimMonth = expenseDate ? expenseDate.slice(0, 7) : new Date().toISOString().slice(0, 7);
    const claimYear = Number(claimMonth.split('-')[0]) || new Date().getFullYear();

    if (await rejectIfPeriodClosed({ companyId, date: expenseDate, month: claimMonth }, res, 'submit reimbursement claims')) {
      return;
    }

    const workflow = await getCompanyApprovalWorkflow(companyId, 'reimbursement');

    const newClaim = await ReimbursementClaim.create({
      companyId,
      adminEmail,
      claimId,
      employeeId: empCode || data.employeeId,
      employeeCode: empCode,
      employeeName: empName,
      department: dept,
      designation: desig,
      site,
      clientName,
      expenseType: data.expenseType || 'General Expense',
      expenseCategory: data.expenseCategory || 'Operations',
      expenseDate,
      claimMonth,
      claimYear,
      claimedAmount: claimedAmt,
      approvedAmount: data.approvedAmount !== undefined ? Number(data.approvedAmount) : 0,
      description: data.description || data.purpose || '',
      purpose: data.purpose || data.description || '',
      receiptNumber: data.receiptNumber || '',
      merchantName: data.merchantName || '',
      billAttachmentUrl: data.billAttachmentUrl || data.receipt?.url || data.receipt?.previewUrl || '',
      receiptName: data.receiptName || data.receipt?.fileName || '',
      receiptsCount: data.receiptsCount || 1,
      payrollMonth: data.payrollMonth || '',
      payrollIncluded: Boolean(data.payrollIncluded),
      includedInPayroll: Boolean(data.includedInPayroll || data.payrollIncluded),
      reimbursementHead: data.reimbursementHead || '',
      taxable: Boolean(data.taxable),
      approvalStatus: data.approvalStatus || 'Pending Approval',
      workflowType: workflow.workflowType,
      approvalLevels: workflow.approvalLevels,
      currentApprovalLevel: workflow.currentApprovalLevel,
      pendingApproverRole: workflow.pendingApproverRole,
      paymentStatus: 'Unpaid',
      paymentMethod: '—',
      auditTrail: [
        {
          action: 'Claim Submitted',
          by: user?.name || user?.email || 'Employee / Admin',
          date: new Date().toISOString().slice(0, 10),
          notes: `Expense of ₹${claimedAmt.toLocaleString('en-IN')} submitted for ${data.expenseType}. Routed to Level 1 (${workflow.pendingApproverRole}).`,
        },
      ],
    });

    // Dynamically notify Company Admin (non-blocking)
    try {
      await createSystemNotification({
        companyId,
        adminEmail,
        recipientRole: 'admin',
        recipientId: 'admin',
        type: 'reimbursement',
        title: `New Reimbursement Claim: ${data.expenseType || 'Expense'}`,
        message: `${empName} (${empCode || data.employeeId}) submitted a claim of ₹${claimedAmt.toLocaleString('en-IN')} for ${data.expenseType}. Awaiting Level 1 (${workflow.pendingApproverRole}) approval.`,
        employeeId: empCode || data.employeeId,
        employeeName: empName,
        clientName: clientName || '',
        targetModule: 'reimbursements',
        targetUrl: '/admin/reimbursements',
        referenceId: claimId,
        priority: claimedAmt > 10000 ? 'important' : 'normal'
      });
    } catch (notifErr) {
      console.warn('Non-fatal notification error in createReimbursementClaim:', notifErr.message);
    }

    return res.status(201).json({
      success: true,
      message: `✓ Reimbursement claim ${claimId} created successfully.`,
      claim: newClaim.toJSON(),
    });
  } catch (error) {
    console.error('Error creating reimbursement claim:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to create reimbursement claim in database.',
      error: error.message,
    });
  }
};

/**
 * @desc    Update an existing reimbursement claim
 * @route   PUT /api/reimbursements/:id
 * @access  Private
 */
export const updateReimbursementClaim = async (req, res) => {
  try {
    const user = req.user;
    const companyId = resolveScopedCompanyId(req, req.body?.companyId);
    const { id } = req.params;
    const updateData = req.body;

    const claim = await ReimbursementClaim.findOne(buildIdOrClaimFilter(companyId, id));

    if (!claim) {
      return res.status(404).json({
        success: false,
        message: 'Reimbursement claim not found.',
      });
    }

    const isEmployeeUser = user?.role === 'employee';
    if (isEmployeeUser) {
      const empId = user.employeeId || user.id;
      if (empId && claim.employeeId !== empId && claim.employeeCode !== empId) {
        return res.status(403).json({
          success: false,
          message: 'Not authorized to modify this claim.',
        });
      }
      if (claim.approvalStatus !== 'Pending Approval') {
        return res.status(400).json({
          success: false,
          message: 'Only pending claims can be modified or withdrawn.',
        });
      }
    }

    if (await rejectIfPeriodClosed({ companyId, date: updateData.expenseDate || claim.expenseDate, month: claim.claimMonth }, res, 'modify reimbursement claims')) {
      return;
    }

    if (isEmployeeUser && updateData.approvalStatus === 'Withdrawn') {
      claim.approvalStatus = 'Withdrawn';
      claim.auditTrail = claim.auditTrail || [];
      claim.auditTrail.push({
        action: 'Claim Withdrawn',
        by: user?.name || user?.email || 'Employee',
        date: new Date().toISOString().slice(0, 10),
        notes: 'Withdrawn by employee.',
      });
      await claim.save();
      return res.status(200).json({
        success: true,
        message: `✓ Claim ${claim.claimId} withdrawn.`,
        claim: claim.toJSON(),
      });
    }

    // Apply allowed updates
    const fields = isEmployeeUser
      ? ['expenseType', 'expenseCategory', 'expenseDate', 'claimedAmount', 'description', 'purpose', 'receiptNumber', 'merchantName', 'billAttachmentUrl', 'receiptName']
      : ['expenseType', 'expenseCategory', 'expenseDate', 'claimedAmount', 'approvedAmount', 'description', 'purpose', 'receiptNumber', 'merchantName', 'billAttachmentUrl', 'receiptName', 'receiptsCount', 'department', 'site', 'clientName', 'payrollMonth', 'payrollIncluded', 'reimbursementHead', 'taxable'];

    fields.forEach((f) => {
      if (updateData[f] !== undefined) {
        claim[f] = updateData[f];
      }
    });

    claim.auditTrail = claim.auditTrail || [];
    claim.auditTrail.push({
      action: 'Claim Updated',
      by: user?.name || user?.email || 'Admin',
      date: new Date().toISOString().slice(0, 10),
      notes: 'Claim details modified.',
    });

    await claim.save();

    return res.status(200).json({
      success: true,
      message: `✓ Reimbursement claim ${claim.claimId} updated successfully.`,
      claim: claim.toJSON(),
    });
  } catch (error) {
    console.error('Error updating reimbursement claim:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to update reimbursement claim in database.',
      error: error.message,
    });
  }
};

/**
 * @desc    Delete reimbursement claim permanently
 * @route   DELETE /api/reimbursements/:id
 * @access  Private (Admin)
 */
export const deleteReimbursementClaim = async (req, res) => {
  try {
    const user = req.user;
    const companyId = resolveScopedCompanyId(req, req.query?.companyId);
    const { id } = req.params;

    const claim = await ReimbursementClaim.findOne(buildIdOrClaimFilter(companyId, id));

    if (!claim) {
      return res.status(404).json({
        success: false,
        message: 'Reimbursement claim not found.',
      });
    }

    if (await rejectIfPeriodClosed({ companyId, date: claim.expenseDate, month: claim.claimMonth }, res, 'delete reimbursement claims')) {
      return;
    }

    await ReimbursementClaim.deleteOne({ _id: claim._id });

    return res.status(200).json({
      success: true,
      message: `✓ Claim ${claim.claimId} permanently deleted from database.`,
    });
  } catch (error) {
    console.error('Error deleting reimbursement claim:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to delete reimbursement claim.',
      error: error.message,
    });
  }
};

/**
 * @desc    Review claim: Approve, Reject, or Send Back
 * @route   PUT /api/reimbursements/:id/review
 * @access  Private (Admin / Approver)
 */
export const reviewReimbursementClaim = async (req, res) => {
  try {
    const user = req.user;
    const companyId = resolveScopedCompanyId(req, req.body?.companyId);
    const { id } = req.params;
    const { action, approvedAmount, remarks, rejectionReason, sendBackReason } = req.body;

    const claim = await ReimbursementClaim.findOne(buildIdOrClaimFilter(companyId, id));

    if (!claim) {
      return res.status(404).json({
        success: false,
        message: 'Reimbursement claim not found.',
      });
    }

    if (await rejectIfPeriodClosed({ companyId, date: claim.expenseDate, month: claim.claimMonth }, res, 'review reimbursement claims')) {
      return;
    }

    const actionRemarks =
      action === 'reject'
        ? rejectionReason || remarks
        : action === 'send_back'
          ? sendBackReason || remarks
          : remarks;

    const stepResult = await applyReimbursementApprovalStep({
      claim,
      user,
      action,
      approvedAmount,
      remarks: actionRemarks,
    });

    if (!stepResult.ok) {
      return res.status(stepResult.statusCode || 403).json({
        success: false,
        message: stepResult.message,
      });
    }

    await claim.save();

    if (action === 'approve' && !stepResult.isFinalApproval) {
      try {
        await createSystemNotification({
          companyId: claim.companyId,
          adminEmail: claim.adminEmail,
          recipientRole: 'admin',
          recipientId: 'admin',
          employeeId: claim.employeeId,
          employeeName: claim.employeeName,
          type: 'reimbursement',
          title: `Reimbursement Escalated to ${stepResult.nextRole} (Level ${stepResult.nextLevel})`,
          message: `Claim ${claim.claimId} (${claim.expenseType}) approved by ${stepResult.completedRole}. Now awaiting ${stepResult.nextRole} approval.`,
          targetModule: 'reimbursements',
          targetUrl: '/admin/reimbursements',
          referenceId: claim.claimId,
          priority: 'normal'
        });
      } catch {}

      return res.status(200).json({
        success: true,
        message: `✓ Level approved by ${stepResult.completedRole}. Forwarded to ${stepResult.nextRole} (Level ${stepResult.nextLevel}).`,
        claim: claim.toJSON(),
      });
    }

    // Dynamically notify employee of final review outcome (Approved / Rejected / Sent Back)
    if (claim.employeeId) {
      await createSystemNotification({
        companyId: claim.companyId,
        adminEmail: claim.adminEmail,
        recipientRole: 'employee',
        recipientId: claim.employeeId,
        employeeId: claim.employeeId,
        employeeName: claim.employeeName,
        type: 'reimbursement',
        title: `Reimbursement Claim ${claim.approvalStatus}: ${claim.expenseType}`,
        message: action === 'approve'
          ? `Your claim ${claim.claimId} of ₹${Number(claim.approvedAmount || claim.claimedAmount).toLocaleString('en-IN')} for ${claim.expenseType} has been approved.`
          : `Your claim ${claim.claimId} for ${claim.expenseType} was ${claim.approvalStatus.toLowerCase()}.`,
        targetUrl: '/employee/notifications',
        referenceId: claim.claimId,
        priority: action === 'approve' ? 'normal' : 'important'
      });
    }

    // Sync admin notification status
    try {
      const Notification = (await import('../models/notificationModel.js')).default;
      await Notification.updateMany(
        { companyId: claim.companyId, referenceId: claim.claimId },
        { $set: { actionStatus: action === 'approve' ? 'approved' : 'rejected', status: 'read' } }
      );
    } catch {}

    return res.status(200).json({
      success: true,
      message: `✓ Claim ${claim.claimId} ${claim.approvalStatus.toLowerCase()} successfully.`,
      claim: claim.toJSON(),
    });
  } catch (error) {
    console.error('Error reviewing reimbursement claim:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to review reimbursement claim.',
      error: error.message,
    });
  }
};

/**
 * @desc    Process payment for approved reimbursement claim
 * @route   POST /api/reimbursements/:id/pay
 * @access  Private (Admin / Finance)
 */
export const processReimbursementPayment = async (req, res) => {
  try {
    const user = req.user;
    const companyId = resolveScopedCompanyId(req, req.body?.companyId);
    const { id } = req.params;
    const { paymentMethod, paymentReference, paymentDate, paidAmount, payrollMonth, remarks } = req.body;

    const claim = await ReimbursementClaim.findOne(buildIdOrClaimFilter(companyId, id));

    if (!claim) {
      return res.status(404).json({
        success: false,
        message: 'Reimbursement claim not found.',
      });
    }

    const today = paymentDate || new Date().toISOString().slice(0, 10);
    const adminName = user?.name || user?.email || 'Finance Administrator';
    const amount = Number(paidAmount !== undefined ? paidAmount : (claim.approvedAmount || claim.claimedAmount));

    claim.paymentStatus = 'Paid';
    claim.paymentMethod = paymentMethod || 'Bank Transfer';
    claim.paymentReference = paymentReference || `TXN-${Date.now().toString().slice(-6)}`;
    claim.paymentDate = today;
    claim.paidAmount = amount;
    claim.payrollMonth = payrollMonth || claim.claimMonth || '';
    if (payrollMonth || paymentMethod === 'Payroll Adjustment') {
      claim.includedInPayroll = true;
    }

    claim.auditTrail.push({
      action: 'Payment Processed',
      by: adminName,
      date: today,
      notes: `Disbursed ₹${amount.toLocaleString('en-IN')} via ${claim.paymentMethod} (Ref: ${claim.paymentReference}). ${remarks || ''}`,
    });

    await claim.save();

    return res.status(200).json({
      success: true,
      message: `✓ Payment of ₹${amount.toLocaleString('en-IN')} recorded for ${claim.claimId}.`,
      claim: claim.toJSON(),
    });
  } catch (error) {
    console.error('Error processing reimbursement payment:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to record reimbursement payment in database.',
      error: error.message,
    });
  }
};

/**
 * @desc    Get expense types
 * @route   GET /api/reimbursements/expense-types
 * @access  Private
 */
export const getExpenseTypes = async (req, res) => {
  try {
    const companyId = resolveScopedCompanyId(req, req.query.companyId);

    let types = await ExpenseType.find({ companyId }).sort({ updatedAt: -1, createdAt: -1 });

    if (!types || types.length === 0) {
      // Idempotently seed default expense categories per company without race-condition duplicates
      await ExpenseType.bulkWrite(
        DEFAULT_EXPENSE_TYPES.map((t) => ({
          updateOne: {
            filter: { companyId, code: t.code },
            update: { $setOnInsert: { ...t, companyId } },
            upsert: true,
          },
        }))
      );
      types = await ExpenseType.find({ companyId }).sort({ name: 1 });
    } else {
      // Clean up any historical duplicate expense categories within this company
      const seenCodes = new Set();
      const seenNames = new Set();
      const duplicateIds = [];
      const uniqueTypes = [];

      for (const t of types) {
        const normCode = String(t.code || '').trim().toUpperCase();
        const normName = String(t.name || '').trim().toLowerCase();
        if ((normCode && seenCodes.has(normCode)) || (normName && seenNames.has(normName))) {
          duplicateIds.push(t._id);
        } else {
          if (normCode) seenCodes.add(normCode);
          if (normName) seenNames.add(normName);
          uniqueTypes.push(t);
        }
      }

      if (duplicateIds.length > 0) {
        await ExpenseType.deleteMany({ _id: { $in: duplicateIds }, companyId });
      }

      types = uniqueTypes.sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
    }

    return res.status(200).json({
      success: true,
      count: types.length,
      expenseTypes: types.map((t) => t.toJSON()),
    });
  } catch (error) {
    console.error('Error fetching expense types:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve expense types from database.',
      error: error.message,
    });
  }
};

/**
 * @desc    Create or update expense type
 * @route   POST /api/reimbursements/expense-types
 * @access  Private (Admin)
 */
export const saveExpenseType = async (req, res) => {
  try {
    const companyId = resolveScopedCompanyId(req, req.body?.companyId);
    const data = req.body || {};

    const cleanName = String(data.name || '').trim();
    const cleanCode = String(data.code || '').trim().toUpperCase();

    if (!cleanName || !cleanCode) {
      return res.status(400).json({
        success: false,
        message: 'Expense type name and code are required.',
      });
    }

    const updatePayload = {
      name: cleanName,
      code: cleanCode,
      category: data.category || 'Operations',
      maxLimit: Number(data.maxLimit) || 0,
      requiresReceipt: data.requiresReceipt !== undefined ? Boolean(data.requiresReceipt) : true,
      taxExempt: data.taxExempt !== undefined ? Boolean(data.taxExempt) : true,
      status: data.status === 'Inactive' ? 'Inactive' : 'Active',
      description: String(data.description || '').trim(),
    };

    const targetId = data._id || data.id;
    let type = null;

    if (targetId && mongoose.isValidObjectId(targetId)) {
      const conflict = await ExpenseType.findOne({
        companyId,
        _id: { $ne: targetId },
        $or: [
          { code: cleanCode },
          { name: new RegExp(`^${cleanName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') },
        ],
      }).lean();

      if (conflict) {
        return res.status(400).json({
          success: false,
          message: `Another expense category already uses code '${cleanCode}' or name '${cleanName}'.`,
        });
      }

      type = await ExpenseType.findOneAndUpdate(
        { _id: targetId, companyId },
        { $set: updatePayload },
        { new: true }
      );
    } else {
      const existing = await ExpenseType.findOne({
        companyId,
        $or: [
          { code: cleanCode },
          { name: new RegExp(`^${cleanName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') },
        ],
      }).lean();

      if (existing) {
        return res.status(400).json({
          success: false,
          message: `Expense category '${cleanName}' (${cleanCode}) already exists for this company.`,
        });
      }

      type = await ExpenseType.create({
        companyId,
        ...updatePayload,
      });
    }

    if (!type) {
      return res.status(404).json({
        success: false,
        message: 'Expense category not found for this company.',
      });
    }

    return res.status(200).json({
      success: true,
      message: `✓ Expense type '${type.name}' saved successfully.`,
      expenseType: type.toJSON(),
    });
  } catch (error) {
    console.error('Error saving expense type:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to save expense type in database.',
      error: error.message,
    });
  }
};

/**
 * @desc    Delete expense type
 * @route   DELETE /api/reimbursements/expense-types/:id
 * @access  Private (Admin)
 */
export const deleteExpenseType = async (req, res) => {
  try {
    const companyId = resolveScopedCompanyId(req, req.query?.companyId);
    const { id } = req.params;

    const orFilters = [{ code: String(id).toUpperCase() }];
    if (mongoose.isValidObjectId(id)) {
      orFilters.unshift({ _id: id });
    }

    const type = await ExpenseType.findOneAndDelete({
      companyId,
      $or: orFilters,
    });

    if (!type) {
      return res.status(404).json({
        success: false,
        message: 'Expense type not found.',
      });
    }

    return res.status(200).json({
      success: true,
      message: `✓ Expense type '${type.name}' deleted.`,
    });
  } catch (error) {
    console.error('Error deleting expense type:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to delete expense type.',
      error: error.message,
    });
  }
};

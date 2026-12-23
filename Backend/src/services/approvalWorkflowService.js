import mongoose from 'mongoose';
import Company from '../models/companyModel.js';
import Employee from '../models/employeeModel.js';

const DEFAULT_REIMBURSEMENT_LEVELS = [
  { level: 1, role: 'Reporting Manager' },
  { level: 2, role: 'HR' },
  { level: 3, role: 'Accounts' },
];

const normalizeRoleStr = (val) => String(val || '').trim().toLowerCase();

/**
 * Load company's active approval workflow configuration for a module from MongoDB.
 */
export async function getCompanyApprovalWorkflow(companyId, moduleKey = 'reimbursement') {
  try {
    const orConds = [];
    if (companyId) {
      orConds.push({ companyId });
      if (mongoose.isValidObjectId(companyId)) {
        orConds.push({ _id: companyId });
      }
    }
    let company = orConds.length
      ? await Company.findOne({ $or: orConds })
          .select('preferences.approvalConfig companyId')
          .lean()
      : null;

    if (!company) {
      company =
        (await Company.findOne({ isDefault: true })
          .select('preferences.approvalConfig companyId')
          .lean()) ||
        (await Company.findOne({})
          .select('preferences.approvalConfig companyId')
          .lean());
    }

    const cfg = company?.preferences?.approvalConfig?.[moduleKey];
    const workflowType = cfg?.type === 'single' ? 'single' : 'multi';

    let rawLevels = Array.isArray(cfg?.levels) && cfg.levels.length > 0
      ? [...cfg.levels].sort((a, b) => Number(a.level || 0) - Number(b.level || 0))
      : DEFAULT_REIMBURSEMENT_LEVELS;

    if (workflowType === 'single') {
      rawLevels = rawLevels.slice(0, 1);
    }

    const approvalLevels = rawLevels.map((lvl, idx) => ({
      level: idx + 1,
      role: String(lvl.role || 'Admin').trim() || 'Admin',
      status: 'Pending',
      actionBy: '',
      actionByRole: '',
      actionAt: '',
      remarks: '',
    }));

    return {
      workflowType,
      approvalLevels,
      currentApprovalLevel: 1,
      pendingApproverRole: approvalLevels[0]?.role || 'Admin',
    };
  } catch (err) {
    console.warn('getCompanyApprovalWorkflow fallback:', err.message);
    const approvalLevels = DEFAULT_REIMBURSEMENT_LEVELS.map((l) => ({
      ...l,
      status: 'Pending',
      actionBy: '',
      actionByRole: '',
      actionAt: '',
      remarks: '',
    }));
    return {
      workflowType: 'multi',
      approvalLevels,
      currentApprovalLevel: 1,
      pendingApproverRole: approvalLevels[0].role,
    };
  }
}

/**
 * Check if an authenticated user matches a configured workflow approver role.
 */
export function doesUserMatchApproverRole(user, targetRole, employeeDoc = null) {
  if (!user) return false;
  if (user.role === 'admin') return true;
  if (user.role !== 'user') return false;

  const target = normalizeRoleStr(targetRole);
  if (!target) return false;

  const userRoleName = normalizeRoleStr(user.roleName);
  if (userRoleName && userRoleName === target) {
    return true;
  }

  // Match 'Reporting Manager' against employee's assigned reportingManager OR a role named 'Manager'
  if (target === 'reporting manager') {
    if (userRoleName === 'manager' || userRoleName === 'reporting manager') {
      return true;
    }
    if (employeeDoc?.reportingManager) {
      const rm = normalizeRoleStr(employeeDoc.reportingManager);
      if (
        rm === normalizeRoleStr(user.name) ||
        rm === normalizeRoleStr(user.email) ||
        rm === normalizeRoleStr(user.userId)
      ) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Determine whether a claim should be visible to the current user in the Requests / Reimbursements list.
 */
export function canUserViewReimbursementClaim(user, claim, fallbackWorkflow = null, employeeDoc = null) {
  if (!user) return false;
  if (user.role === 'admin') return true;

  if (user.role === 'employee') {
    const empId = user.employeeId || user.id;
    return Boolean(empId && (claim.employeeId === empId || claim.employeeCode === empId));
  }

  if (user.role !== 'user') return false;

  const rawStatus = String(claim.approvalStatus || 'Pending Approval').toLowerCase();
  const isPending = rawStatus.includes('pending') || rawStatus === 'submitted' || rawStatus === 'sent back';

  const levels = Array.isArray(claim.approvalLevels) && claim.approvalLevels.length > 0
    ? claim.approvalLevels
    : (fallbackWorkflow?.approvalLevels || []);

  if (isPending) {
    const activeRole = claim.pendingApproverRole || levels[0]?.role || fallbackWorkflow?.pendingApproverRole || '';
    if (!activeRole) return true;
    // Also allow users who already acted on an earlier level to keep seeing the claim in history
    const alreadyActed = levels.some(
      (l) => l.status !== 'Pending' && doesUserMatchApproverRole(user, l.role, employeeDoc)
    );
    return alreadyActed || doesUserMatchApproverRole(user, activeRole, employeeDoc);
  }

  // Completed claims (Approved / Rejected): visible to roles in the claim's approval chain
  if (levels.length > 0) {
    return levels.some((l) => doesUserMatchApproverRole(user, l.role, employeeDoc));
  }

  return true;
}

/**
 * Determine whether a user is authorized to take the pending approval action right now.
 */
export function canUserActOnReimbursementClaim(user, claim, fallbackWorkflow = null, employeeDoc = null) {
  if (!user) return false;
  if (user.role === 'admin') return true;
  if (user.role !== 'user') return false;

  const rawStatus = String(claim.approvalStatus || 'Pending Approval').toLowerCase();
  const isPending = rawStatus.includes('pending') || rawStatus === 'submitted' || rawStatus === 'sent back';
  if (!isPending) return false;

  const activeRole =
    claim.pendingApproverRole ||
    claim.approvalLevels?.find((l) => l.status === 'Pending')?.role ||
    fallbackWorkflow?.pendingApproverRole ||
    '';

  if (!activeRole) return true;
  return doesUserMatchApproverRole(user, activeRole, employeeDoc);
}

/**
 * Build a human-readable stage label for UI cards & tables.
 */
export function buildReimbursementStageLabel(claim, fallbackWorkflow = null) {
  const rawStatus = String(claim.approvalStatus || 'Pending Approval').toLowerCase();
  const levels = Array.isArray(claim.approvalLevels) && claim.approvalLevels.length > 0
    ? claim.approvalLevels
    : (fallbackWorkflow?.approvalLevels || []);
  const totalLevels = levels.length;

  if (rawStatus.includes('approved')) {
    if (levels.length > 0) {
      const chain = levels.map((l) => l.role).join(' → ');
      return `Approved (${chain})`;
    }
    return `Approved by ${claim.approverName || 'Approver'}`;
  }

  if (rawStatus.includes('rejected')) {
    const rejLvl = levels.find((l) => l.status === 'Rejected');
    return rejLvl
      ? `Rejected at Level ${rejLvl.level} (${rejLvl.role})`
      : `Rejected by ${claim.approverName || 'Approver'}`;
  }

  if (rawStatus.includes('sent back')) {
    return claim.pendingApproverRole
      ? `Sent Back by ${claim.pendingApproverRole}`
      : 'Sent Back for Clarification';
  }

  if (rawStatus.includes('withdrawn')) {
    return 'Withdrawn by Employee';
  }

  const activeRole =
    claim.pendingApproverRole ||
    levels.find((l) => l.status === 'Pending')?.role ||
    fallbackWorkflow?.pendingApproverRole ||
    'HR / Admin';

  if (totalLevels > 1 && claim.currentApprovalLevel) {
    return `Pending Level ${claim.currentApprovalLevel}/${totalLevels}: ${activeRole} Approval`;
  }
  return `Pending ${activeRole} Approval`;
}

/**
 * Apply approve / reject / send_back step sequentially according to Approval Settings.
 */
export async function applyReimbursementApprovalStep({
  claim,
  user,
  action,
  approvedAmount,
  remarks = '',
}) {
  const fallbackWorkflow = await getCompanyApprovalWorkflow(claim.companyId, 'reimbursement');
  const employeeDoc = claim.employeeId
    ? await Employee.findOne({
        companyId: claim.companyId,
        $or: [{ employeeId: claim.employeeId }, { employeeCode: claim.employeeId }],
      })
        .select('reportingManager name employeeId')
        .lean()
        .catch(() => null)
    : null;

  if (!Array.isArray(claim.approvalLevels) || claim.approvalLevels.length === 0) {
    claim.workflowType = fallbackWorkflow.workflowType;
    claim.approvalLevels = fallbackWorkflow.approvalLevels;
    claim.currentApprovalLevel = fallbackWorkflow.currentApprovalLevel;
    claim.pendingApproverRole = fallbackWorkflow.pendingApproverRole;
  }

  if (user?.role === 'user' && !canUserActOnReimbursementClaim(user, claim, fallbackWorkflow, employeeDoc)) {
    const requiredRole = claim.pendingApproverRole || fallbackWorkflow.pendingApproverRole || 'Configured Approver';
    return {
      ok: false,
      statusCode: 403,
      message: `Access denied. This request is currently awaiting approval from "${requiredRole}" (Level ${claim.currentApprovalLevel || 1}). Your role is "${user.roleName || user.role}".`,
    };
  }

  const today = new Date().toISOString().slice(0, 10);
  const actionAt = new Date().toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
  const approverName = user?.name || user?.email || 'Approver';
  const approverRole = user?.role === 'admin' ? 'Administrator' : (user?.roleName || 'Approver');

  const levels = claim.approvalLevels;
  const activeIdx = levels.findIndex(
    (l) => l.level === claim.currentApprovalLevel || l.status === 'Pending'
  );
  const targetIdx = activeIdx >= 0 ? activeIdx : 0;
  const currentLvl = levels[targetIdx];

  claim.auditTrail = Array.isArray(claim.auditTrail) ? claim.auditTrail : [];

  if (action === 'approve') {
    const finalAmt = Number(approvedAmount !== undefined ? approvedAmount : (claim.approvedAmount || claim.claimedAmount));
    if (currentLvl) {
      currentLvl.status = 'Approved';
      currentLvl.actionBy = approverName;
      currentLvl.actionByRole = approverRole;
      currentLvl.actionAt = actionAt;
      currentLvl.remarks = remarks || 'Approved';
    }
    claim.markModified('approvalLevels');

    const nextLevel = levels.find((l, idx) => idx > targetIdx && l.status === 'Pending');
    if (nextLevel) {
      claim.approvalStatus = 'Pending Approval';
      claim.currentApprovalLevel = nextLevel.level;
      claim.pendingApproverRole = nextLevel.role;
      if (approvedAmount !== undefined) {
        claim.approvedAmount = finalAmt;
      }
      claim.approverName = approverName;
      claim.approverRemarks = remarks || `Level ${currentLvl?.level || 1} (${currentLvl?.role || approverRole}) approved.`;

      claim.auditTrail.push({
        action: `Level ${currentLvl?.level || 1} (${currentLvl?.role || approverRole}) Approved`,
        by: `${approverName} (${approverRole})`,
        date: today,
        notes: `Forwarded to Level ${nextLevel.level} (${nextLevel.role}). ${remarks || ''}`.trim(),
      });

      return {
        ok: true,
        isFinalApproval: false,
        completedRole: currentLvl?.role || approverRole,
        nextRole: nextLevel.role,
        nextLevel: nextLevel.level,
      };
    }

    // Single-level or final multi-level approval completed
    claim.approvalStatus = 'Approved';
    claim.approvedAmount = finalAmt;
    claim.paymentStatus = 'Ready for Payment';
    claim.currentApprovalLevel = null;
    claim.pendingApproverRole = '';
    claim.approverName = approverName;
    claim.approverRemarks = remarks || 'Approved after workflow verification.';
    claim.approvedDate = today;
    claim.rejectionReason = '';
    claim.sendBackReason = '';

    claim.auditTrail.push({
      action: 'Final Approval Completed',
      by: `${approverName} (${approverRole})`,
      date: today,
      notes: `Approved for ₹${finalAmt.toLocaleString('en-IN')}. ${remarks || ''}`.trim(),
    });

    return {
      ok: true,
      isFinalApproval: true,
      completedRole: currentLvl?.role || approverRole,
      nextRole: null,
    };
  }

  if (action === 'reject') {
    if (currentLvl) {
      currentLvl.status = 'Rejected';
      currentLvl.actionBy = approverName;
      currentLvl.actionByRole = approverRole;
      currentLvl.actionAt = actionAt;
      currentLvl.remarks = remarks || 'Rejected';
    }
    claim.markModified('approvalLevels');

    claim.approvalStatus = 'Rejected';
    claim.approvedAmount = 0;
    claim.paymentStatus = 'Unpaid';
    claim.currentApprovalLevel = null;
    claim.pendingApproverRole = '';
    claim.approverName = approverName;
    claim.rejectionReason = remarks || 'Claim rejected due to policy non-compliance.';
    claim.approvedDate = today;

    claim.auditTrail.push({
      action: `Rejected at Level ${currentLvl?.level || 1} (${currentLvl?.role || approverRole})`,
      by: `${approverName} (${approverRole})`,
      date: today,
      notes: `Rejected: ${claim.rejectionReason}`,
    });

    return { ok: true, isFinalApproval: true, completedRole: currentLvl?.role || approverRole };
  }

  // send_back
  if (currentLvl) {
    currentLvl.status = 'Sent Back';
    currentLvl.actionBy = approverName;
    currentLvl.actionByRole = approverRole;
    currentLvl.actionAt = actionAt;
    currentLvl.remarks = remarks || 'Clarification required.';
  }
  claim.markModified('approvalLevels');

  claim.approvalStatus = 'Sent Back';
  claim.approverName = approverName;
  claim.sendBackReason = remarks || 'Clarification / original receipt required.';

  claim.auditTrail.push({
    action: `Sent Back at Level ${currentLvl?.level || 1} (${currentLvl?.role || approverRole})`,
    by: `${approverName} (${approverRole})`,
    date: today,
    notes: `Sent Back: ${claim.sendBackReason}`,
  });

  return { ok: true, isFinalApproval: false, completedRole: currentLvl?.role || approverRole };
}

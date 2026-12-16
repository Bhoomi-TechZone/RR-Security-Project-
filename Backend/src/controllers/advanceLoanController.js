import { AdvanceLoanRequest, DeductionSchedule, DeductionHistory } from '../models/advanceLoanModel.js';
import Employee from '../models/employeeModel.js';
import { createSystemNotification } from './notificationController.js';
import { rejectIfPeriodClosed } from '../services/periodLockService.js';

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
 * Strictly resolve tenant companyId for all advance/loan operations.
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
 * Generate sequential Request ID per company: ADV-YYYY-XXX or LN-YYYY-XXX
 */
const generateRequestId = async (companyId, type) => {
  const currentYear = new Date().getFullYear();
  const prefix = type === 'loan' ? 'LN' : 'ADV';
  const regex = new RegExp(`^${prefix}-${currentYear}-(\\d+)$`, 'i');

  const existing = await AdvanceLoanRequest.find({
    companyId,
    requestId: regex
  })
    .select('requestId')
    .lean();

  let maxNum = 0;
  for (const doc of existing) {
    const match = String(doc.requestId || '').match(regex);
    if (match) {
      const n = parseInt(match[1], 10);
      if (!Number.isNaN(n) && n > maxNum) maxNum = n;
    }
  }

  return `${prefix}-${currentYear}-${String(maxNum + 1).padStart(3, '0')}`;
};

const addMonthsToIso = (isoDate, offset) => {
  const base = isoDate ? new Date(`${isoDate}T00:00:00`) : new Date();
  if (Number.isNaN(base.getTime())) return isoDate || new Date().toISOString().slice(0, 10);
  const d = new Date(base);
  d.setMonth(d.getMonth() + offset);
  return d.toISOString().slice(0, 10);
};

const parseInterestRateFromMethod = (interestMethod = '', explicitRate = 0) => {
  if (String(interestMethod).toLowerCase() === 'interest free') return 0;
  const numericExplicit = Number(explicitRate);
  if (!Number.isNaN(numericExplicit) && numericExplicit > 0) return numericExplicit;
  const match = String(interestMethod || '').match(/(\d+(?:\.\d+)?)\s*%/);
  return match ? Number(match[1]) : 0;
};

const generateLoanScheduleRows = ({
  loanAmount,
  issueDate,
  deductionStart,
  installmentsCount,
  interestMethod = 'Interest Free',
  interestRate = 0
}) => {
  const principalTotal = Math.max(0, Number(loanAmount) || 0);
  const count = Math.max(1, Number(installmentsCount) || 1);
  const isReducing = String(interestMethod || '').startsWith('Monthly Reducing');
  const isFixed = String(interestMethod || '').startsWith('Fixed Rate');
  const rate =
    interestMethod === 'Interest Free'
      ? 0
      : parseInterestRateFromMethod(interestMethod, interestRate);

  const rows = [
    {
      id: 'disbursement-0',
      isDisbursement: true,
      isPrepayment: false,
      date: issueDate,
      opening: 0,
      principal: 0,
      interest: 0,
      installment: 0,
      balance: 0,
      deductible: false
    }
  ];

  if (isReducing && rate > 0) {
    const r = rate / 100 / 12;
    const emi =
      (principalTotal * r * Math.pow(1 + r, count)) / (Math.pow(1 + r, count) - 1);
    let remaining = principalTotal;
    for (let i = 0; i < count; i += 1) {
      const isLast = i === count - 1;
      const opening = Number(remaining.toFixed(2));
      const intr = Number((opening * r).toFixed(2));
      const p = isLast ? opening : Number(Math.min(opening, emi - intr).toFixed(2));
      const nextBalance = Math.max(0, Number((opening - p).toFixed(2)));
      rows.push({
        id: `inst-${i + 1}`,
        isDisbursement: false,
        isPrepayment: false,
        date: addMonthsToIso(deductionStart || issueDate, i),
        opening,
        principal: p,
        interest: intr,
        installment: Number((p + intr).toFixed(2)),
        balance: nextBalance,
        deductible: true
      });
      remaining = nextBalance;
    }
    return rows;
  }

  const totalInterest = isFixed ? Math.round((principalTotal * rate * (count / 12)) / 100) : 0;
  const basePrincipal = Math.floor((principalTotal / count) * 100) / 100;
  const baseInterest = Math.floor((totalInterest / count) * 100) / 100;

  let remainingPrincipal = principalTotal;
  for (let i = 0; i < count; i += 1) {
    const isLast = i === count - 1;
    const p = isLast ? Number(remainingPrincipal.toFixed(2)) : basePrincipal;
    const intr = isLast
      ? Number((totalInterest - baseInterest * (count - 1)).toFixed(2))
      : baseInterest;
    const opening = Number(remainingPrincipal.toFixed(2));
    const nextBalance = Math.max(0, Number((opening - p).toFixed(2)));
    rows.push({
      id: `inst-${i + 1}`,
      isDisbursement: false,
      isPrepayment: false,
      date: addMonthsToIso(deductionStart || issueDate, i),
      opening,
      principal: p,
      interest: intr,
      installment: Number((p + intr).toFixed(2)),
      balance: nextBalance,
      deductible: true
    });
    remainingPrincipal = nextBalance;
  }

  return rows;
};

const normalizeScheduleInput = (schedule = []) => {
  if (!Array.isArray(schedule)) return [];
  return schedule.map((r, idx) => ({
    id: String(r.id || (r.isDisbursement ? 'disbursement-0' : `inst-${idx}`)),
    isDisbursement: Boolean(r.isDisbursement),
    isPrepayment: Boolean(r.isPrepayment || String(r.id || '').startsWith('prepay-')),
    date: String(r.date || ''),
    opening: Number(r.opening) || 0,
    principal: Number(r.principal) || 0,
    interest: Number(r.interest) || 0,
    installment: Number(r.installment) || 0,
    balance: Number(r.balance) || 0,
    deductible: r.isDisbursement ? false : r.deductible !== false
  }));
};

const syncDeductionScheduleForRequest = async (request) => {
  const instRows = (request.schedule || []).filter((r) => !r.isDisbursement);
  const existingSchedule = await DeductionSchedule.findOne({
    requestId: request.requestId,
    companyId: request.companyId
  });

  const existingById = new Map();
  const existingByMonth = new Map();
  if (existingSchedule?.installments?.length) {
    for (const inst of existingSchedule.installments) {
      if (inst.id) existingById.set(inst.id, inst);
      if (inst.month && !existingByMonth.has(inst.month)) existingByMonth.set(inst.month, inst);
    }
  }

  let installments = [];
  if (instRows.length > 0) {
    installments = instRows.map((row) => {
      const month = String(row.date || '').slice(0, 7) || request.firstDeductionMonth || new Date().toISOString().slice(0, 7);
      const prev = existingById.get(row.id) || existingByMonth.get(month);
      const isAlreadyDeducted = prev?.status === 'deducted';
      const status = isAlreadyDeducted ? 'deducted' : row.deductible !== false ? 'pending' : 'skipped';
      return {
        id: row.id,
        date: row.date,
        month,
        principal: Number(row.principal) || 0,
        interest: Number(row.interest) || 0,
        amount: Number(row.installment) || 0,
        deductible: row.deductible !== false,
        isPrepayment: Boolean(row.isPrepayment),
        status,
        deductionDate: isAlreadyDeducted ? prev.deductionDate : null,
        payslipId: isAlreadyDeducted ? prev.payslipId : null
      };
    });
  } else {
    const months = request.deductionMethod === 'monthly-emi' ? Math.max(1, request.numberOfMonths || 1) : 1;
    const totalRepayable = request.approvedAmount || request.totalRepayable || request.amount;
    const monthlyDeduction = request.deductionMethod === 'monthly-emi'
      ? (request.emiAmount || Math.ceil(totalRepayable / months))
      : totalRepayable;
    const nextMonthStr = request.firstDeductionMonth || request.adjustmentMonth || new Date(new Date().setMonth(new Date().getMonth() + 1)).toISOString().slice(0, 7);
    const [year, month] = nextMonthStr.split('-').map(Number);
    const startYear = year || new Date().getFullYear();
    const startMonth = month || (new Date().getMonth() + 2);
    for (let i = 0; i < months; i += 1) {
      let instMonth = startMonth + i;
      let instYear = startYear;
      while (instMonth > 12) {
        instMonth -= 12;
        instYear += 1;
      }
      installments.push({
        id: `inst-${i + 1}`,
        date: `${instYear}-${String(instMonth).padStart(2, '0')}-01`,
        month: `${instYear}-${String(instMonth).padStart(2, '0')}`,
        principal: monthlyDeduction,
        interest: 0,
        amount: monthlyDeduction,
        deductible: true,
        isPrepayment: false,
        status: 'pending',
        deductionDate: null,
        payslipId: null
      });
    }
  }

  const pendingInsts = installments.filter((i) => i.status === 'pending');
  const nextDeductionMonth = pendingInsts[0]?.month || installments[0]?.month || request.firstDeductionMonth || '';
  const monthlyDeduction = pendingInsts[0]?.amount || request.emiAmount || 0;
  const approvedAmount = request.approvedAmount || request.totalRepayable || request.amount;
  const deductedAmount = request.deductedAmount || 0;
  const remainingAmount = Math.max(0, approvedAmount - deductedAmount);

  return DeductionSchedule.findOneAndUpdate(
    { requestId: request.requestId, companyId: request.companyId },
    {
      companyId: request.companyId,
      requestId: request.requestId,
      employeeId: request.employeeId,
      employeeName: request.employeeName,
      initials: request.initials || getInitials(request.employeeName),
      clientName: request.clientName,
      type: request.type,
      approvedAmount,
      monthlyDeduction,
      totalMonths: Math.max(1, installments.length),
      deductedAmount,
      remainingAmount,
      nextDeductionMonth,
      status: remainingAmount <= 0 ? 'completed' : 'active',
      installments
    },
    { upsert: true, new: true }
  );
};

/**
 * Helper to get initials from a full name
 */
const getInitials = (name = '') => {
  return name
    .split(' ')
    .filter(Boolean)
    .map(part => part[0])
    .join('')
    .toUpperCase()
    .slice(0, 2) || 'EM';
};

/**
 * @desc    Get all advance and loan requests
 * @route   GET /api/advances-loans
 * @access  Private
 */
export const getAdvanceLoanRequests = async (req, res) => {
  try {
    const user = req.user;
    const companyId = resolveScopedCompanyId(req, req.query.companyId);
    const { type, status, client, employee, fromDate, toDate, search } = req.query;

    const query = { companyId };

    // Employee isolation: If employee logs in, only view own requests
    if (user && user.role === 'employee') {
      const empId = user.employeeId || user.id;
      if (empId) {
        query.employeeId = empId;
      }
    } else if (employee) {
      query.employeeId = employee;
    }

    if (type && type !== 'all') {
      query.type = type;
    }

    if (status && status !== 'all') {
      query.status = status;
    }

    if (client && client !== 'All Clients') {
      query.clientName = client;
    }

    if (fromDate && toDate) {
      query.$or = [
        { issueDate: { $gte: fromDate, $lte: toDate } },
        { issueDate: { $in: ['', null] }, requestDate: { $gte: fromDate, $lte: toDate } }
      ];
    } else if (fromDate) {
      query.$or = [
        { issueDate: { $gte: fromDate } },
        { issueDate: { $in: ['', null] }, requestDate: { $gte: fromDate } }
      ];
    } else if (toDate) {
      query.$or = [
        { issueDate: { $lte: toDate } },
        { issueDate: { $in: ['', null] }, requestDate: { $lte: toDate } }
      ];
    }

    if (search && search.trim()) {
      const s = search.trim();
      const searchCond = [
        { requestId: { $regex: s, $options: 'i' } },
        { employeeName: { $regex: s, $options: 'i' } },
        { employeeId: { $regex: s, $options: 'i' } },
        { reason: { $regex: s, $options: 'i' } }
      ];
      if (query.$or) {
        query.$and = [{ $or: query.$or }, { $or: searchCond }];
        delete query.$or;
      } else {
        query.$or = searchCond;
      }
    }

    const requests = await AdvanceLoanRequest.find(query).sort({ createdAt: -1 });

    res.status(200).json({
      success: true,
      count: requests.length,
      data: requests
    });
  } catch (error) {
    console.error('Error in getAdvanceLoanRequests:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * @desc    Get single advance/loan request by ID or requestId
 * @route   GET /api/advances-loans/:id
 * @access  Private
 */
export const getAdvanceLoanRequestById = async (req, res) => {
  try {
    const { id } = req.params;
    const companyId = resolveScopedCompanyId(req, req.query.companyId);

    let request = null;
    if (id.match(/^[0-9a-fA-F]{24}$/)) {
      request = await AdvanceLoanRequest.findOne({ _id: id, companyId });
    }
    if (!request) {
      request = await AdvanceLoanRequest.findOne({ requestId: id, companyId });
    }

    if (!request) {
      return res.status(404).json({ success: false, message: 'Request not found' });
    }

    if (req.user?.role === 'employee') {
      const empId = req.user.employeeId || req.user.id;
      if (empId && request.employeeId !== empId) {
        return res.status(403).json({ success: false, message: 'Not authorized to view this request' });
      }
    }

    res.status(200).json({ success: true, data: request });
  } catch (error) {
    console.error('Error in getAdvanceLoanRequestById:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * @desc    Create advance or loan request (or direct admin loan issuance)
 * @route   POST /api/advances-loans
 * @access  Private
 */
export const createAdvanceLoanRequest = async (req, res) => {
  try {
    const user = req.user;
    const companyId = resolveScopedCompanyId(req, req.body.companyId);
    const body = req.body;

    const reqType = body.type || 'loan';
    const reasonText = (body.reason || (reqType === 'loan' ? 'Employee Loan' : '')).trim();

    if (!body.employeeId || !body.amount || !reqType || !reasonText) {
      return res.status(400).json({
        success: false,
        message: 'Employee, amount, request type, and reason are required'
      });
    }

    // Lookup employee details strictly scoped to this companyId
    let employeeData = null;
    if (body.employeeId) {
      const empOr = [
        { employeeId: body.employeeId },
        { employeeCode: body.employeeId }
      ];
      if (typeof body.employeeId === 'string' && body.employeeId.match(/^[0-9a-fA-F]{24}$/)) {
        empOr.push({ _id: body.employeeId });
      }
      employeeData = await Employee.findOne({ companyId, $or: empOr }).lean();
    }

    const employeeName =
      body.employeeName ||
      employeeData?.name ||
      (employeeData?.personalInfo
        ? `${employeeData.personalInfo.firstName || ''} ${employeeData.personalInfo.lastName || ''}`.trim()
        : '') ||
      'Employee';
    const employeeId = employeeData?.employeeId || body.employeeId;
    const clientName =
      body.clientName ||
      employeeData?.clientName ||
      employeeData?.employmentDetails?.clientName ||
      employeeData?.companyName ||
      '';
    const clientId = body.clientId || employeeData?.clientId || '';
    const department =
      body.department ||
      employeeData?.department ||
      employeeData?.employmentDetails?.department ||
      'Operations';
    const designation =
      body.designation ||
      employeeData?.designation ||
      employeeData?.employmentDetails?.designation ||
      'Staff';
    const currentSalary =
      body.currentSalary ||
      employeeData?.basic ||
      employeeData?.grossSalary ||
      employeeData?.salaryDetails?.basic ||
      employeeData?.salaryStructure?.basic ||
      0;
    const initials = getInitials(employeeName);

    const amount = Number(body.amount);
    if (Number.isNaN(amount) || amount <= 0) {
      return res.status(400).json({ success: false, message: 'Valid loan amount is required' });
    }

    const isLoan = reqType === 'loan';
    const issueDate = body.issueDate || body.requestDate || new Date().toISOString().slice(0, 10);
    const deductionStart =
      body.deductionStart ||
      (body.firstDeductionMonth && body.firstDeductionMonth.length === 7
        ? `${body.firstDeductionMonth}-01`
        : addMonthsToIso(issueDate, 1));
    const firstDeductionMonth = body.firstDeductionMonth || deductionStart.slice(0, 7);
    const deductionMethod = body.deductionMethod || (isLoan ? 'monthly-emi' : 'salary-adjustment');

    const interestMethod = body.interestMethod || (Number(body.interestRate) > 0 ? `Fixed Rate ${body.interestRate}%` : 'Interest Free');
    const interestRate = isLoan ? parseInterestRateFromMethod(interestMethod, body.interestRate) : 0;

    let schedule = normalizeScheduleInput(body.schedule);
    const inputInstRows = schedule.filter((r) => !r.isDisbursement);
    const numberOfMonths =
      inputInstRows.length > 0
        ? inputInstRows.length
        : deductionMethod === 'monthly-emi'
          ? Math.max(1, Number(body.numberOfMonths || 1))
          : 1;

    if (isLoan && schedule.length === 0) {
      schedule = generateLoanScheduleRows({
        loanAmount: amount,
        issueDate,
        deductionStart,
        installmentsCount: numberOfMonths,
        interestMethod,
        interestRate
      });
    }

    const instRows = schedule.filter((r) => !r.isDisbursement);
    const totalInterest = isLoan
      ? instRows.length > 0
        ? Number(instRows.reduce((sum, r) => sum + (Number(r.interest) || 0), 0).toFixed(2))
        : Math.round((amount * interestRate * (numberOfMonths / 12)) / 100)
      : 0;
    const totalRepayable = Number((amount + totalInterest).toFixed(2));

    let emiAmount = body.emiAmount;
    if (deductionMethod === 'monthly-emi') {
      if (!emiAmount || Number(emiAmount) <= 0) {
        const firstInst = instRows.find((r) => r.deductible !== false);
        emiAmount = firstInst ? Number(firstInst.installment) : Math.ceil(totalRepayable / numberOfMonths);
      } else {
        emiAmount = Number(emiAmount);
      }
    } else {
      emiAmount = amount;
    }

    const requestId = body.requestId || await generateRequestId(companyId, reqType);
    const requestDate = issueDate;

    if (await rejectIfPeriodClosed({ companyId, date: requestDate, month: body.adjustmentMonth || firstDeductionMonth }, res, 'submit advance/loan requests')) {
      return;
    }

    const isAdminAutoApprove =
      user?.role !== 'employee' &&
      (body.autoApprove === true || body.status === 'approved');

    const newRequest = new AdvanceLoanRequest({
      companyId,
      adminEmail: user?.email || 'admin@rrsecurity.com',
      requestId,
      employeeId,
      employeeCode: employeeData?.employeeCode || employeeId,
      employeeName,
      initials,
      department,
      designation,
      site: body.site || employeeData?.siteLocation || employeeData?.site || 'Main Site',
      clientId,
      clientName,
      currentSalary,
      type: reqType,
      amount,
      interestRate,
      totalInterest,
      totalRepayable,
      reason: reasonText,
      otherReason: body.otherReason || '',
      requestDate,
      issueDate,
      deductionStart,
      addedInSalary: Boolean(body.addedInSalary),
      interestMethod,
      schedule,
      deductionMethod,
      adjustmentMonth: body.adjustmentMonth || firstDeductionMonth,
      emiAmount,
      numberOfMonths,
      firstDeductionMonth,
      approvedAmount: isAdminAutoApprove ? totalRepayable : 0,
      approvedDate: isAdminAutoApprove ? issueDate : null,
      approvedBy: isAdminAutoApprove ? (user?.name || user?.email || 'Admin') : null,
      deductedAmount: 0,
      remainingAmount: totalRepayable,
      status: isAdminAutoApprove ? 'approved' : 'pending',
      remarks: body.remarks || '',
      auditTrail: [
        {
          action: isAdminAutoApprove ? 'Issued Loan' : 'Created Request',
          by: user?.name || user?.email || 'Admin',
          date: new Date().toISOString().slice(0, 10),
          notes: isAdminAutoApprove
            ? `Issued ${reqType} of ₹${amount} (${interestMethod})`
            : `Created ${reqType} request of ₹${amount}`
        }
      ]
    });

    const savedRequest = await newRequest.save();

    if (isAdminAutoApprove) {
      await syncDeductionScheduleForRequest(savedRequest);
    }

    // Dynamically notify Company Admin or Employee (non-blocking if notification fails)
    try {
      if (isAdminAutoApprove && employeeId) {
        await createSystemNotification({
          companyId,
          adminEmail: user?.email || 'admin@rrsecurity.com',
          recipientRole: 'employee',
          recipientId: employeeId,
          type: 'advance-loan',
          title: `Loan Issued: ₹${amount.toLocaleString('en-IN')}`,
          message: `A loan of ₹${amount.toLocaleString('en-IN')} (${interestMethod}) has been issued to your account.`,
          employeeId,
          employeeName,
          clientName: clientName || '',
          targetModule: 'advances-loans',
          targetUrl: '/employee/loans',
          referenceId: requestId,
          priority: 'normal'
        });
      } else {
        await createSystemNotification({
          companyId,
          adminEmail: user?.email || 'admin@rrsecurity.com',
          recipientRole: 'admin',
          recipientId: 'admin',
          type: 'advance-loan',
          title: `New Loan Application: ₹${amount.toLocaleString('en-IN')}`,
          message: `${employeeName} (${employeeId}) applied for a loan of ₹${amount.toLocaleString('en-IN')} for ${reasonText}.`,
          employeeId,
          employeeName,
          clientName: clientName || '',
          targetModule: 'advances-loans',
          targetUrl: '/admin/loans',
          referenceId: requestId,
          priority: amount > 50000 ? 'urgent' : amount > 20000 ? 'important' : 'normal'
        });
      }
    } catch (notifErr) {
      console.warn('Non-fatal notification error in createAdvanceLoanRequest:', notifErr.message);
    }

    res.status(201).json({
      success: true,
      message: isAdminAutoApprove ? 'Loan issued and saved successfully' : 'Loan request submitted successfully',
      data: savedRequest
    });
  } catch (error) {
    console.error('Error in createAdvanceLoanRequest:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * @desc    Update advance/loan request & repayment schedule
 * @route   PUT /api/advances-loans/:id
 * @access  Private
 */
export const updateAdvanceLoanRequest = async (req, res) => {
  try {
    const { id } = req.params;
    const user = req.user;
    const companyId = resolveScopedCompanyId(req, req.body?.companyId);
    const body = req.body;

    const request = await AdvanceLoanRequest.findOne({
      $or: [{ _id: id.match(/^[0-9a-fA-F]{24}$/) ? id : null }, { requestId: id }].filter(Boolean),
      companyId
    });

    if (!request) {
      return res.status(404).json({ success: false, message: 'Request not found' });
    }

    const isEmployeeUser = user?.role === 'employee';
    if (isEmployeeUser) {
      const empId = user.employeeId || user.id;
      if (empId && request.employeeId !== empId) {
        return res.status(403).json({ success: false, message: 'Not authorized to edit this request' });
      }
      if (request.status !== 'pending' && body.status === undefined) {
        return res.status(400).json({
          success: false,
          message: 'Only pending requests can be edited'
        });
      }
    }

    if (body.amount !== undefined) request.amount = Number(body.amount);
    if (body.interestMethod !== undefined) request.interestMethod = body.interestMethod;
    if (body.interestRate !== undefined) {
      request.interestRate = Number(body.interestRate);
    } else if (body.interestMethod !== undefined) {
      request.interestRate = parseInterestRateFromMethod(body.interestMethod, request.interestRate);
    }
    if (body.issueDate !== undefined) {
      request.issueDate = body.issueDate;
      request.requestDate = body.issueDate;
    }
    if (body.requestDate !== undefined) {
      request.requestDate = body.requestDate;
      if (!request.issueDate) request.issueDate = body.requestDate;
    }
    if (body.deductionStart !== undefined) {
      request.deductionStart = body.deductionStart;
      if (body.deductionStart) {
        request.firstDeductionMonth = String(body.deductionStart).slice(0, 7);
      }
    }
    if (body.addedInSalary !== undefined && !isEmployeeUser) {
      request.addedInSalary = Boolean(body.addedInSalary);
    }
    if (body.numberOfMonths !== undefined) request.numberOfMonths = Number(body.numberOfMonths);
    if (body.reason !== undefined) request.reason = body.reason;
    if (body.otherReason !== undefined) request.otherReason = body.otherReason;
    if (body.deductionMethod !== undefined) request.deductionMethod = body.deductionMethod;
    if (body.adjustmentMonth !== undefined) request.adjustmentMonth = body.adjustmentMonth;
    if (body.firstDeductionMonth !== undefined) request.firstDeductionMonth = body.firstDeductionMonth;
    if (body.remarks !== undefined) request.remarks = body.remarks;

    if (Array.isArray(body.schedule) && !isEmployeeUser) {
      request.schedule = normalizeScheduleInput(body.schedule);
      const instRows = request.schedule.filter((r) => !r.isDisbursement);
      request.numberOfMonths = Math.max(1, instRows.length);
    }

    // Recalculate totals
    const isLoan = request.type === 'loan';
    const instRows = (request.schedule || []).filter((r) => !r.isDisbursement);
    const months = instRows.length > 0
      ? instRows.length
      : (request.deductionMethod === 'monthly-emi' ? Math.max(1, request.numberOfMonths || 1) : 1);

    request.totalInterest = isLoan
      ? instRows.length > 0
        ? Number(instRows.reduce((sum, r) => sum + (Number(r.interest) || 0), 0).toFixed(2))
        : Math.round((request.amount * (request.interestRate || 0) * (months / 12)) / 100)
      : 0;
    request.totalRepayable = Number((request.amount + request.totalInterest).toFixed(2));

    if (request.deductionMethod === 'monthly-emi') {
      const firstInst = instRows.find((r) => r.deductible !== false);
      request.emiAmount = body.emiAmount
        ? Number(body.emiAmount)
        : firstInst
          ? Number(firstInst.installment)
          : Math.ceil(request.totalRepayable / months);
    } else {
      request.emiAmount = request.amount;
    }

    if (request.status === 'approved') {
      request.approvedAmount = request.totalRepayable;
      request.remainingAmount = Math.max(0, request.totalRepayable - (request.deductedAmount || 0));
    } else if (request.status === 'pending') {
      request.remainingAmount = request.totalRepayable;
    }

    request.auditTrail = request.auditTrail || [];
    request.auditTrail.push({
      action: 'Updated Request',
      by: user?.name || user?.email || 'Admin',
      date: new Date().toISOString().slice(0, 10),
      notes: body.schedule ? 'Loan schedule updated' : 'Request details modified'
    });

    const updated = await request.save();

    if (updated.status === 'approved') {
      await syncDeductionScheduleForRequest(updated);
    }

    res.status(200).json({
      success: true,
      message: 'Request updated successfully',
      data: updated
    });
  } catch (error) {
    console.error('Error in updateAdvanceLoanRequest:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * @desc    Delete advance/loan request
 * @route   DELETE /api/advances-loans/:id
 * @access  Private
 */
export const deleteAdvanceLoanRequest = async (req, res) => {
  try {
    const { id } = req.params;
    const companyId = resolveScopedCompanyId(req, req.query?.companyId);

    const request = await AdvanceLoanRequest.findOneAndDelete({
      $or: [{ _id: id.match(/^[0-9a-fA-F]{24}$/) ? id : null }, { requestId: id }].filter(Boolean),
      companyId
    });

    if (!request) {
      return res.status(404).json({ success: false, message: 'Request not found' });
    }

    // Also delete any associated deduction schedules
    await DeductionSchedule.deleteMany({ requestId: request.requestId, companyId });

    res.status(200).json({
      success: true,
      message: 'Request deleted successfully'
    });
  } catch (error) {
    console.error('Error in deleteAdvanceLoanRequest:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * @desc    Approve advance/loan request & create Deduction Schedule
 * @route   POST /api/advances-loans/:id/approve
 * @access  Private
 */
export const approveAdvanceLoanRequest = async (req, res) => {
  try {
    const { id } = req.params;
    const user = req.user;
    const companyId = resolveScopedCompanyId(req, req.body?.companyId);
    const { approvedAmount, remarks } = req.body;

    const request = await AdvanceLoanRequest.findOne({
      $or: [{ _id: id.match(/^[0-9a-fA-F]{24}$/) ? id : null }, { requestId: id }].filter(Boolean),
      companyId
    });

    if (!request) {
      return res.status(404).json({ success: false, message: 'Request not found' });
    }

    if (request.status === 'approved') {
      return res.status(400).json({ success: false, message: 'Request is already approved' });
    }

    if (await rejectIfPeriodClosed({ companyId, date: request.requestDate, month: request.adjustmentMonth || request.firstDeductionMonth }, res, 'approve advance/loan requests')) {
      return;
    }

    const isLoan = request.type === 'loan';
    const finalAmount = approvedAmount ? Number(approvedAmount) : request.amount;
    const months = request.deductionMethod === 'monthly-emi' ? Math.max(1, request.numberOfMonths || 1) : 1;
    const interest = isLoan ? Math.round((finalAmount * (request.interestRate || 0) * (months / 12)) / 100) : 0;
    const totalRepayable = finalAmount + interest;

    const todayStr = new Date().toISOString().slice(0, 10);
    const nextMonthStr = request.firstDeductionMonth || request.adjustmentMonth || new Date(new Date().setMonth(new Date().getMonth() + 1)).toISOString().slice(0, 7);
    const issueDate = request.issueDate || request.requestDate || todayStr;
    const deductionStart = request.deductionStart || `${nextMonthStr}-01`;

    if (isLoan && (!request.schedule || request.schedule.length === 0)) {
      request.schedule = generateLoanScheduleRows({
        loanAmount: finalAmount,
        issueDate,
        deductionStart,
        installmentsCount: months,
        interestMethod: request.interestMethod || 'Interest Free',
        interestRate: request.interestRate || 0
      });
    }

    request.issueDate = issueDate;
    request.deductionStart = deductionStart;
    request.status = 'approved';
    request.approvedAmount = totalRepayable;
    request.approvedDate = todayStr;
    request.approvedBy = user?.name || user?.email || 'Admin';
    request.remainingAmount = totalRepayable;
    request.deductedAmount = 0;
    if (remarks) request.remarks = remarks;

    request.auditTrail = request.auditTrail || [];
    request.auditTrail.push({
      action: 'Approved Request',
      by: user?.name || user?.email || 'Admin',
      date: todayStr,
      notes: `Approved for ₹${totalRepayable}`
    });

    await request.save();

    await syncDeductionScheduleForRequest(request);

    // Notify employee of approval
    if (request.employeeId) {
      try {
        await createSystemNotification({
          companyId: request.companyId,
          adminEmail: user?.email || 'admin@rrsecurity.com',
          recipientRole: 'employee',
          recipientId: request.employeeId,
          employeeId: request.employeeId,
          employeeName: request.employeeName,
          type: 'advance-loan',
          title: `Loan Application Approved`,
          message: `Your loan request of ₹${totalRepayable.toLocaleString('en-IN')} has been approved.`,
          targetUrl: '/employee/loans',
          referenceId: request.requestId,
          priority: 'normal'
        });
      } catch (notifErr) {
        console.warn('Non-fatal notification error in approveAdvanceLoanRequest:', notifErr.message);
      }
    }

    res.status(200).json({
      success: true,
      message: `Loan request approved successfully`,
      data: request
    });
  } catch (error) {
    console.error('Error in approveAdvanceLoanRequest:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * @desc    Reject advance/loan request
 * @route   POST /api/advances-loans/:id/reject
 * @access  Private
 */
export const rejectAdvanceLoanRequest = async (req, res) => {
  try {
    const { id } = req.params;
    const user = req.user;
    const companyId = resolveScopedCompanyId(req, req.body?.companyId);
    const { reason } = req.body;

    if (!reason || !reason.trim()) {
      return res.status(400).json({ success: false, message: 'Rejection reason is required' });
    }

    const request = await AdvanceLoanRequest.findOne({
      $or: [{ _id: id.match(/^[0-9a-fA-F]{24}$/) ? id : null }, { requestId: id }].filter(Boolean),
      companyId
    });

    if (!request) {
      return res.status(404).json({ success: false, message: 'Request not found' });
    }

    const todayStr = new Date().toISOString().slice(0, 10);
    request.status = 'rejected';
    request.rejectionReason = reason.trim();
    request.approvedAmount = 0;
    request.remainingAmount = 0;

    request.auditTrail.push({
      action: 'Rejected Request',
      by: user?.name || user?.email || 'Admin',
      date: todayStr,
      notes: `Rejected: ${reason.trim()}`
    });

    await request.save();

    // Deactivate / Remove any scheduled deduction
    await DeductionSchedule.deleteMany({ requestId: request.requestId, companyId });

    // Notify employee of rejection
    if (request.employeeId) {
      await createSystemNotification({
        companyId: request.companyId,
        adminEmail: user?.email || 'admin@rrsecurity.com',
        recipientRole: 'employee',
        recipientId: request.employeeId,
        employeeId: request.employeeId,
        employeeName: request.employeeName,
        type: 'advance-loan',
        title: `Loan Application Rejected`,
        message: `Your loan request was rejected.${reason ? ` Reason: ${reason}` : ''}`,
        targetUrl: '/employee/notifications',
        referenceId: request.requestId,
        priority: 'important'
      });
    }

    res.status(200).json({
      success: true,
      message: 'Request rejected',
      data: request
    });
  } catch (error) {
    console.error('Error in rejectAdvanceLoanRequest:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * @desc    Get all deduction schedules
 * @route   GET /api/advances-loans/schedules
 * @access  Private
 */
export const getDeductionSchedules = async (req, res) => {
  try {
    const user = req.user;
    const companyId = resolveScopedCompanyId(req, req.query.companyId);
    const { employee, client, type, status } = req.query;

    const query = { companyId };

    if (user && user.role === 'employee') {
      const empId = user.employeeId || user.id;
      if (empId) query.employeeId = empId;
    } else if (employee) {
      query.employeeId = employee;
    }

    if (client && client !== 'All Clients') query.clientName = client;
    if (type && type !== 'all') query.type = type;
    if (status && status !== 'all') query.status = status;

    const schedules = await DeductionSchedule.find(query).sort({ createdAt: -1 });

    res.status(200).json({
      success: true,
      count: schedules.length,
      data: schedules
    });
  } catch (error) {
    console.error('Error in getDeductionSchedules:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * @desc    Get deduction history
 * @route   GET /api/advances-loans/history
 * @access  Private
 */
export const getDeductionHistory = async (req, res) => {
  try {
    const user = req.user;
    const companyId = resolveScopedCompanyId(req, req.query.companyId);
    const { employee, client, type } = req.query;

    const query = { companyId };

    if (user && user.role === 'employee') {
      const empId = user.employeeId || user.id;
      if (empId) query.employeeId = empId;
    } else if (employee) {
      query.employeeId = employee;
    }

    if (type && type !== 'all') query.type = type;

    const history = await DeductionHistory.find(query).sort({ deductionDate: -1, createdAt: -1 });

    res.status(200).json({
      success: true,
      count: history.length,
      data: history
    });
  } catch (error) {
    console.error('Error in getDeductionHistory:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * @desc    Record manual or payroll deduction payment
 * @route   POST /api/advances-loans/deductions/record
 * @access  Private
 */
export const recordDeductionPayment = async (req, res) => {
  try {
    const user = req.user;
    const companyId = resolveScopedCompanyId(req, req.body.companyId);
    const { requestId, employeeId, amount, salaryMonth, payrollCycleId, remarks } = req.body;

    if (!requestId || !amount || Number(amount) <= 0) {
      return res.status(400).json({ success: false, message: 'Request ID and valid amount are required' });
    }

    const request = await AdvanceLoanRequest.findOne({ requestId, companyId });
    if (!request) {
      return res.status(404).json({ success: false, message: 'Associated request not found' });
    }

    const todayStr = new Date().toISOString().slice(0, 10);
    const monthName = salaryMonth || new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric' }).format(new Date());
    const deductAmt = Number(amount);

    // Save deduction history record
    const historyItem = new DeductionHistory({
      companyId,
      requestId: request.requestId,
      employeeId: request.employeeId,
      employeeName: request.employeeName,
      type: request.type,
      month: monthName,
      deductionDate: todayStr,
      amount: deductAmt,
      salaryMonth: salaryMonth || monthName,
      status: 'deducted',
      payrollCycleId: payrollCycleId || '',
      remarks: remarks || `Salary deduction for ${monthName}`
    });
    await historyItem.save();

    // Update Request
    request.deductedAmount = (request.deductedAmount || 0) + deductAmt;
    request.remainingAmount = Math.max(0, (request.approvedAmount || request.totalRepayable) - request.deductedAmount);
    if (request.remainingAmount === 0) {
      request.status = 'completed';
    }
    await request.save();

    // Update Schedule
    const schedule = await DeductionSchedule.findOne({ requestId: request.requestId, companyId });
    if (schedule) {
      schedule.deductedAmount = (schedule.deductedAmount || 0) + deductAmt;
      schedule.remainingAmount = Math.max(0, schedule.approvedAmount - schedule.deductedAmount);
      if (schedule.remainingAmount === 0) {
        schedule.status = 'completed';
      }
      await schedule.save();
    }

    res.status(201).json({
      success: true,
      message: 'Deduction recorded successfully',
      data: historyItem
    });
  } catch (error) {
    console.error('Error in recordDeductionPayment:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * @desc    Get high-level statistics for Advance & Loan module
 * @route   GET /api/advances-loans/stats
 * @access  Private
 */
export const getAdvanceLoanStats = async (req, res) => {
  try {
    const user = req.user;
    const companyId = resolveScopedCompanyId(req, req.query.companyId);

    const requests = await AdvanceLoanRequest.find({ companyId });
    const schedules = await DeductionSchedule.find({ companyId });
    const history = await DeductionHistory.find({ companyId });

    const totalRequests = requests.length;
    const pendingRequests = requests.filter(r => r.status === 'pending').length;
    const approvedRequests = requests.filter(r => ['approved', 'completed'].includes(r.status));
    const approvedAmount = approvedRequests.reduce((sum, r) => sum + (r.approvedAmount || 0), 0);
    const outstandingAmount = approvedRequests.reduce((sum, r) => sum + (r.remainingAmount || 0), 0);

    const advanceList = requests.filter(r => r.type === 'advance');
    const loanList = requests.filter(r => r.type === 'loan');

    // Calculate monthly deduction expected vs actual
    const currentMonthKey = new Date().toISOString().slice(0, 7); // YYYY-MM
    let monthlyExpected = 0;
    schedules.forEach(s => {
      if (s.status === 'active' && s.remainingAmount > 0) {
        monthlyExpected += (s.monthlyDeduction || 0);
      }
    });

    const monthlyDeducted = history.reduce((sum, h) => sum + (h.amount || 0), 0);
    const monthlyRemaining = Math.max(0, monthlyExpected - monthlyDeducted);

    res.status(200).json({
      success: true,
      data: {
        summary: {
          totalRequests,
          pendingRequests,
          approvedAmount,
          outstandingAmount
        },
        advanceOverview: {
          count: advanceList.length,
          amount: advanceList.reduce((sum, r) => sum + (r.amount || 0), 0),
          approved: advanceList.filter(r => ['approved', 'completed'].includes(r.status)).length,
          pending: advanceList.filter(r => r.status === 'pending').length,
          rejected: advanceList.filter(r => r.status === 'rejected').length
        },
        loanOverview: {
          count: loanList.length,
          amount: loanList.reduce((sum, r) => sum + (r.amount || 0), 0),
          approved: loanList.filter(r => ['approved', 'completed'].includes(r.status)).length,
          pending: loanList.filter(r => r.status === 'pending').length,
          rejected: loanList.filter(r => r.status === 'rejected').length
        },
        monthlyDeduction: {
          expected: monthlyExpected,
          deducted: monthlyDeducted,
          remaining: monthlyRemaining
        },
        pendingApprovals: requests
          .filter(r => r.status === 'pending')
          .slice(0, 5)
      }
    });
  } catch (error) {
    console.error('Error in getAdvanceLoanStats:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

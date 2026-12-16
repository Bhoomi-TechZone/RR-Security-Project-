import mongoose from 'mongoose';

// Employee Payroll Breakdown Schema
const payrollRecordSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    employeeId: { type: String, required: true, index: true },
    employeeName: { type: String, required: true },
    initials: { type: String, default: 'EM' },
    designation: { type: String, default: 'Staff' },
    department: { type: String, default: 'Operations' },
    clientName: { type: String, default: '' },
    companyName: { type: String, default: '' },
    site: { type: String, default: 'Main Site' },
    dutyPost: { type: String, default: '' },
    joiningDate: { type: String, default: '' },
    pan: { type: String, default: '' },
    uan: { type: String, default: '' },
    pfNo: { type: String, default: '' },
    pfNumber: { type: String, default: '' },
    esicNo: { type: String, default: '' },
    esiNumber: { type: String, default: '' },
    employerPfCode: { type: String, default: '' },
    employerEsiCode: { type: String, default: '' },
    pfApplicable: { type: Boolean, default: false },
    esiApplicable: { type: Boolean, default: false },
    bankName: { type: String, default: '' },
    bankAccountNo: { type: String, default: '' },
    ifscCode: { type: String, default: '' },

    // Attendance & Working Days Metrics
    totalDaysInMonth: { type: Number, default: 30 },
    presentDays: { type: Number, default: 0 },
    paidDays: { type: Number, default: 0 },
    lopDays: { type: Number, default: 0 },
    overtimeHours: { type: Number, default: 0 },
    overtimeRate: { type: Number, default: 0 },
    overtimePay: { type: Number, default: 0 },

    // Earnings
    earnings: {
      basic: { type: Number, default: 0 },
      vda: { type: Number, default: 0 },
      hra: { type: Number, default: 0 },
      conveyance: { type: Number, default: 0 },
      otherAllowance: { type: Number, default: 0 },
      specialAllowance: { type: Number, default: 0 },
      bonus: { type: Number, default: 0 },
      gratuity: { type: Number, default: 0 },
      overtime: { type: Number, default: 0 },
      arrears: { type: Number, default: 0 },
      loanDisbursement: { type: Number, default: 0 },
      totalGross: { type: Number, default: 0 },
    },

    // Deductions
    deductions: {
      pfEmployee: { type: Number, default: 0 },
      pfEmployer: { type: Number, default: 0 },
      esiEmployee: { type: Number, default: 0 },
      esiEmployer: { type: Number, default: 0 },
      pt: { type: Number, default: 0 },
      tds: { type: Number, default: 0 },
      lwf: { type: Number, default: 0 },
      advances: { type: Number, default: 0 },
      loanEmi: { type: Number, default: 0 },
      otherDeductions: { type: Number, default: 0 },
      totalDeductions: { type: Number, default: 0 },
    },

    netSalary: { type: Number, default: 0 },
    status: {
      type: String,
      enum: [
        'Calculated', 'calculated',
        'Processed', 'processed',
        'Pending', 'pending',
        'Pending Attendance', 'pending attendance',
        'On Hold', 'on hold', 'on_hold',
        'Paid', 'paid'
      ],
      default: 'Calculated',
    },
    remarks: { type: String, default: '' },
  },
  { _id: false, strict: false }
);

// Monthly Payroll Run Schema
const payrollRunSchema = new mongoose.Schema(
  {
    companyId: {
      type: String,
      required: true,
      index: true,
    },
    month: {
      type: String, // Format: YYYY-MM (e.g., "2026-08")
      required: true,
      index: true,
    },
    adminEmail: {
      type: String,
      default: '',
      lowercase: true,
    },
    status: {
      type: String,
      enum: ['Draft', 'draft', 'Calculated', 'calculated', 'Pending Approval', 'pending approval', 'Approved', 'approved', 'Processed', 'processed', 'Paid', 'paid', 'Pending Attendance', 'pending attendance'],
      default: 'Calculated',
    },
    approvalStatus: {
      type: String,
      enum: ['Draft', 'Pending Approval', 'Approved', 'Rejected'],
      default: 'Draft',
    },
    approvedBy: { type: String, default: '' },
    approvedAt: { type: String, default: '' },
    totalEmployees: { type: Number, default: 0 },
    totalGross: { type: Number, default: 0 },
    totalDeductions: { type: Number, default: 0 },
    totalNet: { type: Number, default: 0 },
    totalOvertime: { type: Number, default: 0 },
    totalPF: { type: Number, default: 0 },
    totalESI: { type: Number, default: 0 },
    totalPT: { type: Number, default: 0 },
    totalTDS: { type: Number, default: 0 },
    totalLWF: { type: Number, default: 0 },
    records: [payrollRecordSchema],
  },
  {
    timestamps: true,
    toJSON: {
      transform: function (doc, ret) {
        ret.id = ret._id.toString();
        delete ret.__v;
        return ret;
      },
    },
  }
);

payrollRunSchema.index({ companyId: 1, month: 1 }, { unique: true });

// Salary Slip Schema
const salarySlipSchema = new mongoose.Schema(
  {
    companyId: { type: String, required: true, index: true },
    slipNumber: { type: String, required: true, index: true },
    employeeId: { type: String, required: true, index: true },
    employeeName: { type: String, required: true },
    month: { type: String, required: true }, // "2026-08"
    monthLabel: { type: String, default: '' }, // "August 2026"
    designation: { type: String, default: '' },
    department: { type: String, default: '' },
    clientName: { type: String, default: '' },
    site: { type: String, default: '' },
    bankName: { type: String, default: '' },
    bankAccountNo: { type: String, default: '' },
    ifscCode: { type: String, default: '' },
    pan: { type: String, default: '' },
    uan: { type: String, default: '' },
    pfNo: { type: String, default: '' },
    pfNumber: { type: String, default: '' },
    esicNo: { type: String, default: '' },
    esiNumber: { type: String, default: '' },
    employerPfCode: { type: String, default: '' },
    employerEsiCode: { type: String, default: '' },
    pfApplicable: { type: Boolean, default: false },
    esiApplicable: { type: Boolean, default: false },
    workingDays: { type: Number, default: 30 },
    presentDays: { type: Number, default: 0 },
    paidDays: { type: Number, default: 0 },
    lopDays: { type: Number, default: 0 },
    grossSalary: { type: Number, default: 0 },
    totalDeductions: { type: Number, default: 0 },
    netSalary: { type: Number, default: 0 },
    netSalaryInWords: { type: String, default: '' },
    earningsBreakdown: { type: mongoose.Schema.Types.Mixed, default: {} },
    deductionsBreakdown: { type: mongoose.Schema.Types.Mixed, default: {} },
    companyName: { type: String, default: '' },
    companyAddress: { type: String, default: '' },
    companyEmail: { type: String, default: '' },
    companyPhone: { type: String, default: '' },
    companyGstin: { type: String, default: '' },
    companyPan: { type: String, default: '' },
    companyLogo: { type: String, default: null },
    pdfUrl: { type: String, default: '' },
    fileKey: { type: String, default: '' },
    status: { type: String, enum: ['Draft', 'Generated', 'Published', 'Emailed'], default: 'Generated' },
    generatedDate: { type: String, default: '' },
  },
  {
    timestamps: true,
    toJSON: {
      transform: function (doc, ret) {
        ret.id = ret._id.toString();
        delete ret.__v;
        return ret;
      },
    },
  }
);

salarySlipSchema.index({ companyId: 1, employeeId: 1, month: 1 }, { unique: true });

// Rate Revision Schema
const rateRevisionSchema = new mongoose.Schema(
  {
    companyId: { type: String, required: true, index: true },
    revisionId: { type: String, required: true, unique: true },
    employeeId: { type: String, required: true, index: true },
    employeeName: { type: String, required: true },
    designation: { type: String, default: '' },
    department: { type: String, default: '' },
    clientName: { type: String, default: '' },
    previousGross: { type: Number, required: true, default: 0 },
    revisedGross: { type: Number, required: true, default: 0 },
    incrementAmount: { type: Number, default: 0 },
    incrementPercentage: { type: Number, default: 0 },
    effectiveDate: { type: String, required: true },
    reason: { type: String, default: 'Annual Performance Appraisal' },
    approvedBy: { type: String, default: 'Management' },
    status: { type: String, enum: ['Draft', 'Pending Approval', 'Approved', 'Applied', 'Rejected'], default: 'Approved' },
    remarks: { type: String, default: '' },
  },
  {
    timestamps: true,
    toJSON: {
      transform: function (doc, ret) {
        ret.id = ret._id.toString();
        delete ret.__v;
        return ret;
      },
    },
  }
);

// Arrears Schema
const arrearSchema = new mongoose.Schema(
  {
    companyId: { type: String, required: true, index: true },
    arrearId: { type: String, required: true, unique: true },
    employeeId: { type: String, required: true, index: true },
    employeeName: { type: String, required: true },
    designation: { type: String, default: '' },
    department: { type: String, default: '' },
    fromMonth: { type: String, required: true }, // "2026-04"
    toMonth: { type: String, required: true },   // "2026-06"
    monthsCount: { type: Number, default: 1 },
    monthlyDifference: { type: Number, default: 0 },
    totalArrearAmount: { type: Number, required: true, default: 0 },
    disbursementMonth: { type: String, required: true }, // "2026-08" or "DEC-2026"
    payoutMode: { type: String, enum: ['payroll', 'individual'], default: 'payroll' },
    payoutDate: { type: String, default: '' },
    componentBreakdown: { type: mongoose.Schema.Types.Mixed, default: {} },
    monthlyBreakdown: { type: Array, default: [] },
    reason: { type: String, default: 'Retrospective Wage Revision' },
    status: {
      type: String,
      enum: ['Pending', 'Approved', 'Paid', 'Cancelled', 'Included in Payroll', 'Individual Payout'],
      default: 'Pending',
    },
    approvedBy: { type: String, default: '' },
    remarks: { type: String, default: '' },
  },
  {
    timestamps: true,
    toJSON: {
      transform: function (doc, ret) {
        ret.id = ret._id.toString();
        delete ret.__v;
        return ret;
      },
    },
  }
);

// Payroll Period ("New Month Create") Schema
const payrollPeriodSchema = new mongoose.Schema(
  {
    companyId: { type: String, required: true, index: true },
    monthCode: { type: String, required: true }, // "YYYY-MM"
    label: { type: String, required: true, trim: true }, // "DEC-2026"
    year: { type: Number, required: true, index: true },
    month: { type: Number, required: true }, // 1..12
    startDate: { type: String, required: true }, // "YYYY-MM-DD"
    endDate: { type: String, required: true },   // "YYYY-MM-DD"
    days: { type: Number, required: true, default: 30 },
    customDays: { type: Boolean, default: false },
    differentCalendarMonth: { type: Boolean, default: false },
    isEdited: { type: Boolean, default: false },
    status: { type: String, enum: ['Open', 'Closed'], default: 'Open', index: true },
    reporting: { type: Boolean, default: false },
    isDeleted: { type: Boolean, default: false, index: true },
    createdBy: { type: String, default: '' },
  },
  {
    timestamps: true,
    toJSON: {
      transform: function (doc, ret) {
        ret.id = ret._id.toString();
        delete ret.__v;
        return ret;
      },
    },
  }
);

payrollPeriodSchema.index({ companyId: 1, monthCode: 1 }, { unique: true });

// Payroll Execution Log Schema ("Recent Payroll Runs")
const payrollExecutionLogSchema = new mongoose.Schema(
  {
    companyId: { type: String, required: true, index: true },
    runId: { type: String, required: true, unique: true },
    monthCode: { type: String, required: true, index: true },
    periodLabel: { type: String, required: true },
    description: { type: String, default: '' },
    status: { type: String, enum: ['Running', 'Completed', 'Failed'], default: 'Completed' },
    tookSecs: { type: Number, default: 1 },
    employeeCount: { type: Number, default: 0 },
    netTotal: { type: Number, default: 0 },
    scope: { type: String, default: 'All Employees' },
    employeesSummary: { type: Array, default: [] },
    traceLogs: { type: Array, default: [] },
    errorMessage: { type: String, default: '' },
    executedBy: { type: String, default: '' },
    timestamp: { type: String, default: () => new Date().toISOString() },
  },
  {
    timestamps: true,
    toJSON: {
      transform: function (doc, ret) {
        ret.id = ret.runId || ret._id.toString();
        delete ret.__v;
        return ret;
      },
    },
  }
);

// Salary Hold Schema
const salaryHoldSchema = new mongoose.Schema(
  {
    companyId: { type: String, required: true, index: true },
    employeeId: { type: String, required: true, index: true },
    employeeName: { type: String, required: true, trim: true },
    holdFrom: { type: String, required: true }, // "YYYY-MM-DD"
    holdReason: { type: String, default: '', trim: true },
    status: { type: String, enum: ['Active', 'Released'], default: 'Active', index: true },
    createdBy: { type: String, default: '' },
  },
  {
    timestamps: true,
    toJSON: {
      transform: function (doc, ret) {
        ret.id = ret._id.toString();
        delete ret.__v;
        return ret;
      },
    },
  }
);

salaryHoldSchema.index({ companyId: 1, employeeId: 1 }, { unique: true });

// Bonus & Gratuity Processed Batches
const bonusBatchSchema = new mongoose.Schema(
  {
    companyId: { type: String, required: true, index: true },
    period: { type: String, required: true },
    monthCode: { type: String, default: '' },
    client: { type: String, default: 'All Clients' },
    bonusRate: { type: Number, default: 8.33 },
    eligibleCount: { type: Number, default: 0 },
    totalPayable: { type: Number, default: 0 },
    records: { type: Array, default: [] },
    processedBy: { type: String, default: '' },
    processedAt: { type: String, default: () => new Date().toISOString() },
  },
  {
    timestamps: true,
    toJSON: {
      transform: function (doc, ret) {
        ret.id = ret._id.toString();
        delete ret.__v;
        return ret;
      },
    },
  }
);

const gratuityBatchSchema = new mongoose.Schema(
  {
    companyId: { type: String, required: true, index: true },
    period: { type: String, required: true },
    monthCode: { type: String, default: '', index: true },
    client: { type: String, default: 'All Clients' },
    location: { type: String, default: 'All Locations' },
    department: { type: String, default: 'All Departments' },
    designation: { type: String, default: 'All Designations' },
    costCenter: { type: String, default: '' },
    employeeId: { type: String, default: 'All Employees' },
    minYears: { type: Number, default: 1 },
    payableDays: { type: Number, default: 15 },
    monthDays: { type: Number, default: 30 },
    exitEmployeesOnly: { type: Boolean, default: true },
    yearRounding: { type: String, enum: ['roundUp', 'roundDown'], default: 'roundDown' },
    components: { type: Object, default: {} },
    eligibleCount: { type: Number, default: 0 },
    totalPayable: { type: Number, default: 0 },
    records: { type: Array, default: [] },
    processedBy: { type: String, default: '' },
    processedAt: { type: String, default: () => new Date().toISOString() },
  },
  {
    timestamps: true,
    toJSON: {
      transform: function (doc, ret) {
        ret.id = ret._id.toString();
        delete ret.__v;
        return ret;
      },
    },
  }
);

gratuityBatchSchema.index({ companyId: 1, monthCode: 1, createdAt: -1 });

// Recalculation Log Schema (Tracks rolling 30-min execution limit per company)
const recalculationLogSchema = new mongoose.Schema(
  {
    companyId: { type: String, required: true, index: true },
    scope: { type: String, enum: ['all', 'single'], required: true, index: true },
    employeeId: { type: String, default: '' },
    employeeName: { type: String, default: '' },
    startDate: { type: String, required: true },
    endDate: { type: String, required: true },
    monthCode: { type: String, default: '' },
    processedEmployees: { type: Number, default: 0 },
    recalculatedRecords: { type: Number, default: 0 },
    syncedLeaves: { type: Number, default: 0 },
    skippedManualRecords: { type: Number, default: 0 },
    executedBy: { type: String, default: '' },
  },
  {
    timestamps: true,
    toJSON: {
      transform: function (doc, ret) {
        ret.id = ret._id.toString();
        delete ret.__v;
        return ret;
      },
    },
  }
);

recalculationLogSchema.index({ companyId: 1, scope: 1, createdAt: -1 });

export const PayrollRun = mongoose.model('PayrollRun', payrollRunSchema);
export const SalarySlip = mongoose.model('SalarySlip', salarySlipSchema);
export const RateRevision = mongoose.model('RateRevision', rateRevisionSchema);
export const Arrear = mongoose.model('Arrear', arrearSchema);
export const PayrollPeriod = mongoose.model('PayrollPeriod', payrollPeriodSchema);
export const PayrollExecutionLog = mongoose.model('PayrollExecutionLog', payrollExecutionLogSchema);
export const SalaryHold = mongoose.model('SalaryHold', salaryHoldSchema);
export const BonusBatch = mongoose.model('BonusBatch', bonusBatchSchema);
export const GratuityBatch = mongoose.model('GratuityBatch', gratuityBatchSchema);
export const RecalculationLog = mongoose.model('RecalculationLog', recalculationLogSchema);

export default {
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
};

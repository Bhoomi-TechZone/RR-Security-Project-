import mongoose from 'mongoose';

const auditTrailSchema = new mongoose.Schema({
  action: { type: String, required: true },
  by: { type: String, default: 'Admin' },
  date: { type: String, default: () => new Date().toISOString().slice(0, 10) },
  notes: { type: String, default: '' },
}, { _id: false });

const approvalLevelSchema = new mongoose.Schema({
  level: { type: Number, required: true },
  role: { type: String, required: true, trim: true },
  status: {
    type: String,
    enum: ['Pending', 'Approved', 'Rejected', 'Sent Back'],
    default: 'Pending',
  },
  actionBy: { type: String, default: '' },
  actionByRole: { type: String, default: '' },
  actionAt: { type: String, default: '' },
  remarks: { type: String, default: '' },
}, { _id: false });

const reimbursementClaimSchema = new mongoose.Schema({
  companyId: {
    type: String,
    required: true,
    index: true,
  },
  adminEmail: {
    type: String,
    lowercase: true,
    trim: true,
  },
  claimId: {
    type: String,
    required: true,
    index: true,
  },
  employeeId: {
    type: String,
    required: true,
    index: true,
  },
  employeeCode: {
    type: String,
    default: '',
  },
  employeeName: {
    type: String,
    required: true,
  },
  department: {
    type: String,
    default: 'General',
  },
  designation: {
    type: String,
    default: 'Staff',
  },
  site: {
    type: String,
    default: 'Main Site',
  },
  clientName: {
    type: String,
    default: '',
  },
  expenseType: {
    type: String,
    required: true,
  },
  expenseCategory: {
    type: String,
    default: 'Operations',
  },
  expenseDate: {
    type: String,
    required: true,
  },
  claimMonth: {
    type: String,
    default: '',
  },
  claimYear: {
    type: Number,
    default: () => new Date().getFullYear(),
  },
  claimedAmount: {
    type: Number,
    required: true,
    min: 0,
  },
  approvedAmount: {
    type: Number,
    default: 0,
    min: 0,
  },
  currency: {
    type: String,
    default: 'INR',
  },
  description: {
    type: String,
    default: '',
  },
  receiptNumber: {
    type: String,
    default: '',
  },
  merchantName: {
    type: String,
    default: '',
  },
  billAttachmentUrl: {
    type: String,
    default: '',
  },
  receiptName: {
    type: String,
    default: '',
  },
  receiptsCount: {
    type: Number,
    default: 1,
  },
  purpose: {
    type: String,
    default: '',
  },
  approvalStatus: {
    type: String,
    enum: ['Pending Approval', 'Approved', 'Rejected', 'Sent Back', 'Draft', 'Withdrawn'],
    default: 'Pending Approval',
    index: true,
  },
  workflowType: {
    type: String,
    enum: ['single', 'multi'],
    default: 'multi',
  },
  approvalLevels: {
    type: [approvalLevelSchema],
    default: [],
  },
  currentApprovalLevel: {
    type: Number,
    default: 1,
  },
  pendingApproverRole: {
    type: String,
    default: '',
    trim: true,
  },
  paymentStatus: {
    type: String,
    enum: ['Unpaid', 'Ready for Payment', 'Processing', 'Paid'],
    default: 'Unpaid',
    index: true,
  },
  paymentMethod: {
    type: String,
    enum: ['Bank Transfer', 'Direct Deposit', 'Cash', 'Payroll Adjustment', 'UPI', 'Cheque', '—'],
    default: '—',
  },
  paymentReference: {
    type: String,
    default: '',
  },
  paymentDate: {
    type: String,
    default: '',
  },
  paidAmount: {
    type: Number,
    default: 0,
  },
  payrollMonth: {
    type: String,
    default: '',
  },
  includedInPayroll: {
    type: Boolean,
    default: false,
  },
  payrollIncluded: {
    type: Boolean,
    default: false,
  },
  reimbursementHead: {
    type: String,
    default: '',
  },
  taxable: {
    type: Boolean,
    default: false,
  },
  approverName: {
    type: String,
    default: '',
  },
  approverRemarks: {
    type: String,
    default: '',
  },
  approvedDate: {
    type: String,
    default: '',
  },
  rejectionReason: {
    type: String,
    default: '',
  },
  sendBackReason: {
    type: String,
    default: '',
  },
  auditTrail: [auditTrailSchema],
}, {
  timestamps: true,
});

const expenseTypeSchema = new mongoose.Schema({
  companyId: {
    type: String,
    required: true,
    index: true,
  },
  name: {
    type: String,
    required: true,
  },
  code: {
    type: String,
    required: true,
  },
  category: {
    type: String,
    default: 'Operations',
  },
  maxLimit: {
    type: Number,
    default: 50000,
  },
  requiresReceipt: {
    type: Boolean,
    default: true,
  },
  taxExempt: {
    type: Boolean,
    default: true,
  },
  status: {
    type: String,
    enum: ['Active', 'Inactive'],
    default: 'Active',
  },
  description: {
    type: String,
    default: '',
  },
}, {
  timestamps: true,
});

reimbursementClaimSchema.index({ companyId: 1, claimId: 1 }, { unique: true });
expenseTypeSchema.index({ companyId: 1, code: 1 }, { unique: true });

export const ReimbursementClaim = mongoose.model('ReimbursementClaim', reimbursementClaimSchema);
export const ExpenseType = mongoose.model('ExpenseType', expenseTypeSchema);

// Clean up legacy global claimId unique index and any duplicate (companyId, code) ExpenseTypes on DB open
mongoose.connection.once('open', async () => {
  try {
    const claimIndexes = await ReimbursementClaim.collection.indexes();
    const legacyClaimIdx = claimIndexes.find((idx) => idx.name === 'claimId_1' && idx.unique);
    if (legacyClaimIdx) {
      await ReimbursementClaim.collection.dropIndex('claimId_1');
    }
  } catch {
    // Ignore if collection not created yet
  }

  try {
    const allTypes = await ExpenseType.find({}).sort({ updatedAt: -1, createdAt: -1 }).lean();
    const seen = new Set();
    const duplicateIds = [];
    for (const doc of allTypes) {
      const key = `${doc.companyId}::${String(doc.code || doc.name || '').trim().toUpperCase()}`;
      if (seen.has(key)) {
        duplicateIds.push(doc._id);
      } else {
        seen.add(key);
      }
    }
    if (duplicateIds.length > 0) {
      await ExpenseType.deleteMany({ _id: { $in: duplicateIds } });
    }
    await ExpenseType.syncIndexes();
  } catch {
    // Ignore startup cleanup errors
  }
});

export default {
  ReimbursementClaim,
  ExpenseType,
};

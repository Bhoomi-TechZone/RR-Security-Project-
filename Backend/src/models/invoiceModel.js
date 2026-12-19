import mongoose from 'mongoose';

const invoiceSchema = new mongoose.Schema(
  {
    invoiceId: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    invoiceNo: {
      type: String,
      required: [true, 'Invoice number is required'],
      trim: true,
      index: true,
    },
    companyId: {
      type: String,
      required: [true, 'Company ID is required for tenant isolation'],
      trim: true,
      index: true,
    },
    adminEmail: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    clientId: {
      type: String,
      default: '',
      trim: true,
      index: true,
    },
    clientName: {
      type: String,
      required: [true, 'Client name is required'],
      trim: true,
    },
    gstin: { type: String, default: '', trim: true, uppercase: true },
    placeOfSupply: { type: String, default: '09 - Uttar Pradesh' },
    address: { type: String, default: '' },
    billingAddress: { type: String, default: '' },
    shippingAddress: { type: String, default: '' },
    sameAsBilling: { type: Boolean, default: true },
    billingPeriod: { type: String, default: '' },
    issueDate: { type: String, default: '' },
    dueDate: { type: String, default: '' },
    paymentTerm: { type: String, default: '15 Days' },
    referenceNo: { type: String, default: '' },
    invoiceType: { type: String, default: 'Regular' },
    rateTier: { type: String, default: 'baserate' },
    discountType: { type: String, default: 'percent' },
    taxMode: { type: String, default: 'exclusive' },
    reverseCharge: { type: Boolean, default: false },
    roundOff: { type: Number, default: 0 },

    items: { type: Array, default: [] },
    guardCount: { type: Number, default: 0 },
    ratePerGuard: { type: Number, default: 0 },
    slaCharges: { type: Number, default: 0 },

    baseAmount: { type: Number, default: 0 },
    gstAmount: { type: Number, default: 0 },
    cgstAmount: { type: Number, default: 0 },
    sgstAmount: { type: Number, default: 0 },
    igstAmount: { type: Number, default: 0 },
    isIntraState: { type: Boolean, default: true },
    grossAmount: { type: Number, default: 0 },

    paidAmount: { type: Number, default: 0 },
    receivedAmount: { type: Number, default: 0 },
    tdsAmount: { type: Number, default: 0 },
    pendingAmount: { type: Number, default: 0 },

    status: {
      type: String,
      enum: ['Draft', 'Pending', 'Partially Paid', 'Overdue', 'Paid', 'Cancelled'],
      default: 'Draft',
      index: true,
    },

    notes: { type: String, default: '' },
    termsConditions: { type: String, default: '' },
    bankId: { type: String, default: '' },
    bankName: { type: String, default: '' },
    bankDetails: { type: mongoose.Schema.Types.Mixed, default: null },
    paymentMode: { type: String, default: '' },
    paymentRef: { type: String, default: '' },
    receiverBank: { type: String, default: '' },
    paymentHistory: { type: Array, default: [] },

    // Cloudflare R2 Storage metadata
    pdfUrl: { type: String, default: '' },
    pdfKey: { type: String, default: '' },
    attachments: { type: Array, default: [] },
  },
  {
    timestamps: true,
    strict: false,
    toJSON: {
      transform: function (_doc, ret) {
        ret.id = ret.invoiceId || ret._id.toString();
        delete ret.__v;
        return ret;
      },
    },
  }
);

invoiceSchema.index({ companyId: 1, invoiceNo: 1 }, { unique: true });
invoiceSchema.index({ companyId: 1, createdAt: -1 });
invoiceSchema.index({ companyId: 1, clientId: 1 });

const Invoice = mongoose.model('Invoice', invoiceSchema);
export default Invoice;

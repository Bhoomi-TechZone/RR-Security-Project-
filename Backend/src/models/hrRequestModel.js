import mongoose from 'mongoose';

const hrRequestSchema = new mongoose.Schema(
  {
    companyId: {
      type: String,
      required: true,
      index: true,
      trim: true,
    },
    requestId: {
      type: String,
      required: true,
      trim: true,
    },
    categoryId: {
      type: String,
      required: true,
      index: true,
      trim: true,
    },
    categoryLabel: {
      type: String,
      default: '',
      trim: true,
    },
    employeeId: {
      type: String,
      required: true,
      index: true,
      trim: true,
    },
    employeeName: {
      type: String,
      required: true,
      trim: true,
    },
    designation: {
      type: String,
      default: 'Staff',
      trim: true,
    },
    department: {
      type: String,
      default: 'Operations',
      trim: true,
    },
    site: {
      type: String,
      default: 'Main Site',
      trim: true,
    },
    submittedDate: {
      type: String,
      default: () => new Date().toISOString().slice(0, 10),
    },
    summary: {
      type: String,
      default: '',
      trim: true,
    },
    amountOrMetric: {
      type: String,
      default: '',
      trim: true,
    },
    priority: {
      type: String,
      default: 'Normal',
      trim: true,
    },
    stage: {
      type: String,
      default: 'Pending HR / Admin Review',
      trim: true,
    },
    status: {
      type: String,
      enum: ['Pending', 'Approved', 'Rejected', 'Cancelled'],
      default: 'Pending',
      index: true,
    },
    reason: {
      type: String,
      default: '',
      trim: true,
    },
    remarks: {
      type: String,
      default: '',
      trim: true,
    },
    actionBy: {
      type: String,
      default: '',
      trim: true,
    },
    actionAt: {
      type: String,
      default: '',
      trim: true,
    },
    details: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform: function (doc, ret) {
        ret.id = ret.requestId || ret._id.toString();
        delete ret.__v;
        return ret;
      },
    },
  }
);

hrRequestSchema.index({ companyId: 1, requestId: 1 }, { unique: true });
hrRequestSchema.index({ companyId: 1, categoryId: 1, status: 1 });

const HRRequest = mongoose.model('HRRequest', hrRequestSchema);
export default HRRequest;

import mongoose from 'mongoose';

const letterTemplateSchema = new mongoose.Schema(
  {
    templateId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    companyId: {
      type: String,
      required: true,
      index: true,
    },
    letterType: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    templateName: {
      type: String,
      required: true,
      trim: true,
    },
    code: {
      type: String,
      default: '',
      trim: true,
    },
    status: {
      type: String,
      enum: ['Active', 'Inactive', 'Draft'],
      default: 'Active',
    },
    isDefault: {
      type: Boolean,
      default: true,
    },
    isCustom: {
      type: Boolean,
      default: false,
    },
    headerTitle: {
      type: String,
      default: '',
    },
    subject: {
      type: String,
      default: '',
    },
    content: {
      type: String,
      default: '',
    },
    config: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  {
    timestamps: true,
  }
);

letterTemplateSchema.index({ companyId: 1, letterType: 1 }, { unique: true });

const LetterTemplate = mongoose.model('LetterTemplate', letterTemplateSchema);
export default LetterTemplate;

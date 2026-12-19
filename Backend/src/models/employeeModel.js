import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

const employeeSchema = new mongoose.Schema(
  {
    employeeId: {
      type: String,
      required: [true, 'Employee ID is required'],
      trim: true,
      index: true,
    },
    employeeCode: {
      type: String,
      trim: true,
      index: true,
    },
    companyId: {
      type: String,
      required: [true, 'Admin Company ID is required for employee association'],
      index: true,
      trim: true,
    },
    companyName: {
      type: String,
      default: '',
      trim: true,
    },
    clientId: {
      type: String,
      default: '',
      index: true,
      trim: true,
    },
    clientName: {
      type: String,
      default: '',
      trim: true,
    },
    adminEmail: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    name: {
      type: String,
      required: [true, 'Employee Name is required'],
      trim: true,
    },
    firstName: { type: String, default: '', trim: true },
    middleName: { type: String, default: '', trim: true },
    lastName: { type: String, default: '', trim: true },
    biometricCode: { type: String, default: '', trim: true },
    confirmationDate: { type: String, default: '' },
    businessUnit: { type: String, default: '', trim: true },
    costCenter: { type: String, default: '', trim: true },
    grade: { type: String, default: '', trim: true },
    shiftPolicy: { type: String, default: '', trim: true },
    weekOffPolicy: { type: String, default: '', trim: true },
    sendMobileLogin: { type: Boolean, default: true },
    sendWebLogin: { type: Boolean, default: true },
    fatherHusbandName: { type: String, default: '' },
    fatherName: { type: String, default: '' },
    fatherHusbandRelation: { type: String, default: '' },
    noticePeriod: { type: String, default: '30 days' },
    gender: { type: String, default: 'Male' },
    dob: { type: String, default: '' },
    contact: { type: String, default: '' },
    mobile: { type: String, default: '' },
    alternateMobile: { type: String, default: '' },
    emergencyMobile: { type: String, default: '' },
    email: { type: String, default: '' },
    maritalStatus: { type: String, default: '' },
    marriedDate: { type: String, default: '' },
    marriageDate: { type: String, default: '' },
    spouseName: { type: String, default: '' },
    bloodGroup: { type: String, default: '' },
    religion: { type: String, default: '' },
    nationality: { type: String, default: 'Indian' },
    employeePhoto: { type: String, default: '' },
    photo: { type: String, default: '' },

    // Portal Access & Authentication Credentials
    password: {
      type: String,
      default: '',
      select: false,
    },
    savedPassword: {
      type: String,
      default: '',
    },
    enablePortalAccess: {
      type: Boolean,
      default: true,
    },
    role: {
      type: String,
      default: 'employee',
    },

    // Employment
    employeeType: { type: String, default: 'Permanent' },
    department: { type: String, default: '' },
    designation: { type: String, default: '' },
    siteLocation: { type: String, default: '' },
    site: { type: String, default: '' },
    dutyPost: { type: String, default: '' },
    shift: { type: String, default: '' },
    attendanceMethod: { type: String, default: 'Manual' },
    joiningDate: { type: String, default: '' },
    reportingSupervisor: { type: String, default: '' },
    reportingManager: { type: String, default: '' },
    joiningLocation: { type: String, default: '' },
    previousExperience: { type: String, default: '' },
    language: { type: String, default: '' },
    qualification: { type: String, default: '' },
    technicalQualification: { type: String, default: '' },
    employeeStatus: { type: String, default: 'Active' },
    status: {
      type: String,
      default: 'Active',
    },
    exitDate: { type: String, default: '' },
    exitReason: { type: String, default: '' },
    exitDateReason: { type: String, default: '' },

    // Attendance Methods & Mobile Tracking Configuration
    attendanceMethods: {
      type: [String],
      default: ['Default / WiFi / Geolocation']
    },
    allowMobileAppLogin: {
      type: Boolean,
      default: true
    },
    attendanceHolidayOfficeOff: {
      type: Boolean,
      default: false
    },
    autoPunchOutLocationOff: {
      type: Boolean,
      default: false
    },

    // Salary & Statutory
    salaryType: { type: String, default: 'Monthly' },
    salaryStructureType: { type: String, default: 'Regular' },
    grossSalary: { type: Number, default: 0 },
    basic: { type: Number, default: 0 },
    vda: { type: Number, default: 0 },
    hra: { type: Number, default: 0 },
    conveyance: { type: Number, default: 0 },
    otherAllowance: { type: Number, default: 0 },
    specialAllowance: { type: Number, default: 0 },
    minimumWageCategory: { type: String, default: '' },
    overtimeRate: { type: Number, default: 0 },
    bonus: { type: Number, default: 0 },
    gratuity: { type: Number, default: 0 },
    salaryEffectiveFrom: { type: String, default: '' },
    pan: { type: String, default: '' },
    aadhaar: { type: String, default: '' },
    uan: { type: String, default: '' },
    pfNo: { type: String, default: '' },
    esicNo: { type: String, default: '' },
    dispensaryNo: { type: String, default: '' },
    pfApplicable: { type: mongoose.Schema.Types.Mixed, default: false },
    esiApplicable: { type: mongoose.Schema.Types.Mixed, default: false },
    ptApplicable: { type: mongoose.Schema.Types.Mixed, default: false },
    lwf: { type: String, default: '' },
    lwfApplicable: { type: mongoose.Schema.Types.Mixed, default: false },
    tdsApplicable: { type: mongoose.Schema.Types.Mixed, default: false },

    // Dynamic Salary Revisions & Calculations
    netSalary: { type: Number, default: 0 },
    totalSalary: { type: Number, default: 0 },
    ctc: { type: Number, default: 0 },
    totalCtc: { type: Number, default: 0 },
    isIncrement: { type: Boolean, default: false },
    salaryRevisions: { type: Array, default: [] },
    customEarnings: { type: mongoose.Schema.Types.Mixed, default: {} },
    deductions: { type: mongoose.Schema.Types.Mixed, default: {} },
    employerContributions: { type: mongoose.Schema.Types.Mixed, default: {} },

    // Statutory Toggles & Rules
    doNotDeductEsi: { type: Boolean, default: false },
    deductEsi: { type: Boolean, default: true },
    deductEsiAboveCeiling: { type: Boolean, default: true },
    doNotDeductPf: { type: Boolean, default: false },
    deductPf: { type: Boolean, default: true },
    doNotDeductPension: { type: Boolean, default: false },
    deductPfAboveCeilingEmployee: { type: Boolean, default: false },
    deductPfAboveCeilingEmployer: { type: Boolean, default: false },
    deductPfOnGrossSalary: { type: Boolean, default: false },
    deductPfExtraContribution: { type: Boolean, default: false },
    minPfDeduction: { type: Number, default: 0 },
    doNotDeductPt: { type: Boolean, default: false },
    deductPt: { type: Boolean, default: true },
    ptNo: { type: String, default: '' },
    ptTaxState: { type: String, default: 'Delhi' },
    doNotDeductTds: { type: Boolean, default: true },
    deductTds: { type: Boolean, default: false },
    metroCityResident: { type: Boolean, default: false },
    doNotDeductLwf: { type: Boolean, default: true },
    deductLwf: { type: Boolean, default: false },
    lwfTaxState: { type: String, default: 'Delhi' },
    lwfNo: { type: String, default: '' },

    // Licenses
    licenseList: { type: Array, default: [] },
    licenseType: { type: String, default: '' },
    drivingLicenseType: { type: String, default: '' },
    drivingLicenseNo: { type: String, default: '' },
    dlExpiryDate: { type: String, default: '' },
    drivingLicenseCopy: { type: String, default: '' },
    armedLicenseNo: { type: String, default: '' },
    alExpiryDate: { type: String, default: '' },

    // Bank Details
    bankName: { type: String, default: '' },
    branchName: { type: String, default: '' },
    accountNumber: { type: String, default: '' },
    ifsc: { type: String, default: '' },
    accountHolder: { type: String, default: '' },
    paymentMode: { type: String, default: '' },

    // Addresses & Family
    presentAddress: { type: String, default: '' },
    permanentAddress: { type: String, default: '' },
    sameAsPresentAddress: { type: Boolean, default: false },
    familyMembers: { type: Array, default: [] },
    familyMemberName: { type: String, default: '' },
    relation: { type: String, default: '' },
    dobAge: { type: String, default: '' },
    address: { type: String, default: '' },
    nomineeYesNo: { type: String, default: '' },
    nomineeSharePercent: { type: String, default: '' },
    residentWith: { type: String, default: 'Yes' },
    residingWith: { type: String, default: 'Yes' },

    // Documents & Notes
    documentList: { type: Array, default: [] },
    documents: { type: mongoose.Schema.Types.Mixed, default: {} },
    remarks: { type: String, default: '' },

    // Issued Assets
    assets: { type: Array, default: [] },
    assetList: { type: Array, default: [] },

    // Additional Info (Customizable Fields)
    notes: { type: String, default: '' },
    otherInfo1: { type: String, default: '' },
    otherInfo2: { type: String, default: '' },
    otherInfo3: { type: String, default: '' },
    otherInfo4: { type: String, default: '' },
    otherInfo5: { type: String, default: '' },
    otherInfo6: { type: String, default: '' },
    otherInfo7: { type: String, default: '' },
    otherInfo8: { type: String, default: '' },
    otherInfo9: { type: String, default: '' },
    otherInfo10: { type: String, default: '' },
    additionalInfo: { type: mongoose.Schema.Types.Mixed, default: {} },

    // Audit & Activity Logs
    activityLogs: { type: Array, default: [] },
  },
  {
    timestamps: true,
    strict: false,
    toJSON: {
      transform: function (doc, ret) {
        ret.id = ret.employeeId || ret._id.toString();
        ret.photo = ret.employeePhoto || ret.photo || '';
        ret.employeePhoto = ret.employeePhoto || ret.photo || '';
        ret.companyName = ret.companyName || ret.clientName || '';
        ret.clientName = ret.clientName || ret.companyName || '';
        ret.siteLocation = ret.siteLocation || ret.site || '';
        ret.site = ret.siteLocation || ret.site || '';
        ret.contact = ret.contact || ret.mobile || '';
        ret.mobile = ret.mobile || ret.contact || '';
        ret.enablePortalAccess = doc.enablePortalAccess !== false && doc.enablePortalAccess !== 'false';
        ret.password = doc.savedPassword || ret.savedPassword || '';
        ret.savedPassword = doc.savedPassword || ret.savedPassword || '';
        delete ret.__v;
        return ret;
      },
    },
  }
);

// Compound Indexes for high-speed queries and sorting
employeeSchema.index({ companyId: 1, adminEmail: 1, createdAt: -1 });
employeeSchema.index({ adminEmail: 1, createdAt: -1 });
employeeSchema.index({ clientId: 1, createdAt: -1 });
employeeSchema.index({ adminEmail: 1, employeeId: 1 });
employeeSchema.index({ adminEmail: 1, employeeCode: 1 });

// Auto-hash password before saving
employeeSchema.pre('save', async function () {
  if (this.isModified('password') && this.password) {
    const salt = await bcrypt.genSalt(10);
    this.password = await bcrypt.hash(this.password, salt);
  }
});

// Method to verify password on employee login
employeeSchema.methods.comparePassword = async function (enteredPassword) {
  if (!this.password && !this.savedPassword) return false;
  if (this.password) {
    try {
      const isMatch = await bcrypt.compare(enteredPassword, this.password);
      if (isMatch) return true;
    } catch (_) {}
    if (this.password === enteredPassword) return true;
  }
  return this.savedPassword === enteredPassword;
};

const Employee = mongoose.model('Employee', employeeSchema);
export default Employee;

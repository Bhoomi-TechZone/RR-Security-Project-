import mongoose from 'mongoose';

const attendanceSchema = new mongoose.Schema(
  {
    attendanceId: {
      type: String,
      trim: true,
      index: true,
    },
    employeeId: {
      type: String,
      required: [true, 'Employee ID is required'],
      trim: true,
      index: true,
    },
    employeeName: {
      type: String,
      required: [true, 'Employee Name is required'],
      trim: true,
    },
    initials: {
      type: String,
      default: 'EM',
      trim: true,
    },
    clientId: {
      type: String,
      default: '',
      trim: true,
      index: true,
    },
    clientName: {
      type: String,
      default: '',
      trim: true,
    },
    companyName: {
      type: String,
      default: '',
      trim: true,
    },
    site: {
      type: String,
      default: 'Main Site',
      trim: true,
    },
    department: {
      type: String,
      default: 'Security',
      trim: true,
    },
    date: {
      type: String, // YYYY-MM-DD
      required: [true, 'Date is required'],
      index: true,
    },
    checkIn: {
      type: String, // e.g. "09:05 AM"
      default: null,
    },
    checkOut: {
      type: String, // e.g. "05:00 PM"
      default: null,
    },
    workingHours: {
      type: String, // e.g. "8h 00m"
      default: null,
    },
    status: {
      type: String,
      enum: ['present', 'absent', 'halfDay', 'onLeave', 'late', 'pendingCorrection', 'weekOff', 'holiday'],
      default: 'present',
      index: true,
    },
    lateMinutes: {
      type: Number,
      default: 0,
    },
    earlyOutMinutes: {
      type: Number,
      default: 0,
    },
    fatherName: {
      type: String,
      default: '',
      trim: true,
    },
    month: {
      type: String,
      default: '',
      trim: true,
    },
    year: {
      type: Number,
      default: null,
    },
    present: {
      type: Number,
      default: 0,
    },
    absent: {
      type: Number,
      default: 0,
    },
    weekOff: {
      type: Number,
      default: 0,
    },
    holidays: {
      type: Number,
      default: 0,
    },
    cl: {
      type: Number,
      default: 0,
    },
    sl: {
      type: Number,
      default: 0,
    },
    el: {
      type: Number,
      default: 0,
    },
    co: {
      type: Number,
      default: 0,
    },
    lwp: {
      type: Number,
      default: 0,
    },
    leaveCode: {
      type: String,
      default: '',
      trim: true,
      uppercase: true,
    },
    isHalfDay: {
      type: Boolean,
      default: false,
    },
    firstHalfStatus: {
      type: String,
      default: '',
      trim: true,
    },
    firstHalfLeaveCode: {
      type: String,
      default: '',
      trim: true,
      uppercase: true,
    },
    secondHalfStatus: {
      type: String,
      default: '',
      trim: true,
    },
    secondHalfLeaveCode: {
      type: String,
      default: '',
      trim: true,
      uppercase: true,
    },
    punchMethod: {
      type: String,
      default: '',
      trim: true,
    },
    deviceName: {
      type: String,
      default: '',
      trim: true,
    },
    punches: [
      {
        time: { type: String, default: '' },
        type: { type: String, default: 'Biometric' },
        direction: { type: String, default: '' },
        terminal: { type: String, default: '' },
        note: { type: String, default: '' },
      },
    ],
    strikes: {
      type: [String],
      default: [],
    },
    overtimeMinutes: {
      type: Number,
      default: 0,
    },
    overtimeHours: {
      type: Number,
      default: 0,
    },
    shiftId: {
      type: String,
      default: '',
      trim: true,
    },
    shiftName: {
      type: String,
      default: '',
      trim: true,
    },
    shiftTiming: {
      type: String,
      default: '',
      trim: true,
    },
    systemRemarks: {
      type: String,
      default: '',
      trim: true,
    },
    internalRemarks: {
      type: String,
      default: '',
      trim: true,
    },
    totalPaidDays: {
      type: Number,
      default: 0,
    },
    workingDays: {
      type: Number,
      default: null,
    },
    isManual: {
      type: Boolean,
      default: false,
      index: true,
    },
    isMonthlyManual: {
      type: Boolean,
      default: false,
      index: true,
    },
    remarks: {
      type: String,
      default: '',
      trim: true,
    },
    companyId: {
      type: String,
      required: true,
      index: true,
    },
    adminEmail: {
      type: String,
      required: true,
      lowercase: true,
      index: true,
    },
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

// Compound index to ensure uniqueness per employee per date per company
attendanceSchema.index({ companyId: 1, employeeId: 1, date: 1 }, { unique: false });
attendanceSchema.index({ companyId: 1, date: 1 });

const Attendance = mongoose.model('Attendance', attendanceSchema);
export default Attendance;

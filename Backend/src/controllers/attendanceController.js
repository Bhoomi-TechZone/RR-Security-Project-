import mongoose from 'mongoose';
import Attendance from '../models/attendanceModel.js';
import AttendanceCorrection from '../models/attendanceCorrectionModel.js';
import Employee from '../models/employeeModel.js';
import Client from '../models/clientModel.js';
import WorkLocation from '../models/workLocationModel.js';
import Master from '../models/masterModel.js';
import Shift from '../models/shiftModel.js';
import ShiftRoster from '../models/shiftRosterModel.js';
import Leave from '../models/leaveModel.js';
import LeaveType from '../models/leaveTypeModel.js';
import LeaveBalance from '../models/leaveBalanceModel.js';
import Separation from '../models/separationModel.js';
import Overtime from '../models/overtimeModel.js';
import Company from '../models/companyModel.js';
import { resolveClient, buildAssignedEmployeeFilter } from './clientPortalController.js';
import { rejectIfPeriodClosed, getPeriodConfigForMonth, findClosedPeriod } from '../services/periodLockService.js';
import { reconcileEmployeeLeaveBalance } from './leaveController.js';

const escapeRegex = (s) => String(s || '').replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&');

/**
 * Distribute monthly muster counts into individual daily attendance records for each day of the month.
 */
export const generateDailyAttendanceForMonth = ({
  empId,
  empName,
  fatherName,
  initials,
  clientId,
  client,
  site,
  department,
  targetCompanyId,
  adminEmail,
  targetYear,
  targetMonthNum,
  present = 0,
  weekOff = 0,
  holidays = 0,
  cl = 0,
  sl = 0,
  el = 0,
  lwp = 0,
  checkIn,
  checkOut,
  workingHours,
}) => {
  const y = Number(targetYear) || new Date().getFullYear();
  const m = String(targetMonthNum).padStart(2, '0');
  const daysInMonth = new Date(y, Number(m), 0).getDate();
  const monthKey = `${y}-${m}`;

  // Build calendar days array for the month
  const days = [];
  for (let d = 1; d <= daysInMonth; d++) {
    const dayDate = new Date(y, Number(m) - 1, d);
    const dayOfWeek = dayDate.getDay(); // 0 = Sunday, 6 = Saturday
    const dateStr = `${y}-${m}-${String(d).padStart(2, '0')}`;
    days.push({
      day: d,
      dateStr,
      dayOfWeek,
      status: null,
      leaveType: null,
    });
  }

  // Parse count numbers
  let remWO = Math.max(0, Number(weekOff) || 0);
  let remHol = Math.max(0, Number(holidays) || 0);
  let remCL = Math.max(0, Number(cl) || 0);
  let remSL = Math.max(0, Number(sl) || 0);
  let remEL = Math.max(0, Number(el) || 0);
  let remPresent = Math.max(0, Number(present) || 0);
  let remLWP = Math.max(0, Number(lwp) || 0);

  // 1. Allocate Week Offs (Priority 1: Sundays)
  if (remWO > 0) {
    for (const item of days) {
      if (item.dayOfWeek === 0 && !item.status && remWO > 0) {
        item.status = 'weekOff';
        remWO--;
      }
    }
  }
  // Allocate Week Offs (Priority 2: Saturdays)
  if (remWO > 0) {
    for (const item of days) {
      if (item.dayOfWeek === 6 && !item.status && remWO > 0) {
        item.status = 'weekOff';
        remWO--;
      }
    }
  }
  // Allocate any excess Week Offs to unassigned days
  if (remWO > 0) {
    for (const item of days) {
      if (!item.status && remWO > 0) {
        item.status = 'weekOff';
        remWO--;
      }
    }
  }

  // 2. Allocate Public Holidays
  if (remHol > 0) {
    for (const item of days) {
      if (!item.status && remHol > 0) {
        item.status = 'holiday';
        remHol--;
      }
    }
  }

  // 3. Allocate Leaves (Casual, Sick, Earned)
  if (remCL > 0) {
    for (const item of days) {
      if (!item.status && remCL > 0) {
        item.status = 'onLeave';
        item.leaveType = 'cl';
        remCL--;
      }
    }
  }
  if (remSL > 0) {
    for (const item of days) {
      if (!item.status && remSL > 0) {
        item.status = 'onLeave';
        item.leaveType = 'sl';
        remSL--;
      }
    }
  }
  if (remEL > 0) {
    for (const item of days) {
      if (!item.status && remEL > 0) {
        item.status = 'onLeave';
        item.leaveType = 'el';
        remEL--;
      }
    }
  }

  // 4. Allocate Presents
  if (remPresent > 0) {
    for (const item of days) {
      if (!item.status && remPresent > 0) {
        item.status = 'present';
        remPresent--;
      }
    }
  }

  // 5. Allocate LWP (Leave Without Pay / Unpaid)
  if (remLWP > 0) {
    for (const item of days) {
      if (!item.status && remLWP > 0) {
        item.status = 'absent';
        item.leaveType = 'lwp';
        remLWP--;
      }
    }
  }

  // 6. Any remaining unassigned days in the month
  for (const item of days) {
    if (!item.status) {
      if (remPresent > 0) {
        item.status = 'present';
        remPresent--;
      } else if (
        present > 0 &&
        Number(weekOff || 0) === 0 &&
        Number(holidays || 0) === 0 &&
        Number(cl || 0) === 0 &&
        Number(sl || 0) === 0 &&
        Number(el || 0) === 0 &&
        Number(lwp || 0) === 0
      ) {
        // Full month present upload (e.g. 30 presents in 30 days)
        item.status = 'present';
      } else {
        item.status = 'absent';
      }
    }
  }

  // Construct individual daily documents
  return days.map((item) => {
    const isPres = item.status === 'present';
    const isWO = item.status === 'weekOff';
    const isHol = item.status === 'holiday';
    const isLeave = item.status === 'onLeave';
    const isAbs = item.status === 'absent';

    return {
      companyId: targetCompanyId,
      employeeId: empId,
      employeeName: empName,
      fatherName: fatherName || '',
      initials: initials || 'EM',
      clientId: clientId || '',
      clientName: client,
      companyName: client,
      site: site || 'Main Site',
      department: department || 'Security',
      date: item.dateStr,
      month: monthKey,
      year: y,
      present: isPres ? 1 : 0,
      weekOff: isWO ? 1 : 0,
      holidays: isHol ? 1 : 0,
      cl: item.leaveType === 'cl' ? 1 : 0,
      sl: item.leaveType === 'sl' ? 1 : 0,
      el: item.leaveType === 'el' ? 1 : 0,
      lwp: item.leaveType === 'lwp' ? 1 : 0,
      totalPaidDays: (isPres || isWO || isHol || isLeave) ? 1 : 0,
      workingDays: 1,
      checkIn: isPres ? (checkIn || '09:00 AM') : null,
      checkOut: isPres ? (checkOut || '05:00 PM') : null,
      workingHours: isPres ? (workingHours || '8h 00m') : '-',
      status: item.status,
      lateMinutes: 0,
      earlyOutMinutes: 0,
      adminEmail: adminEmail || '',
    };
  });
};

/**
 * @desc    Get attendance records (filtered by date, client, site, dept, status) directly from MongoDB
 * @route   GET /api/attendance
 * @access  Private (Admin & Employee)
 */
export const getAttendanceRecords = async (req, res) => {
  try {
    const user = req.user;
    const companyId = req.headers['x-company-id'] || req.query.companyId || user?.companyId;
    const {
      date,
      month,
      year,
      fromDate,
      toDate,
      clientName,
      companyName,
      site,
      department,
      status,
      search,
      employeeId,
    } = req.query;

    const query = {};
    if (companyId) {
      query.companyId = companyId;
    }

    // Strict Role-based security & isolation:
    if (user && user.role === 'employee') {
      const empId = user.employeeId || user.id;
      const empName = user.name;

      const userConditions = [];
      if (empId) {
        userConditions.push({ employeeId: { $regex: new RegExp(`^${escapeRegex(empId)}$`, 'i') } });
      }
      if (empName) {
        userConditions.push({ employeeName: { $regex: new RegExp(`^${escapeRegex(empName)}$`, 'i') } });
      }
      if (user._id) {
        userConditions.push({ employeeId: user._id.toString() });
      }

      if (userConditions.length > 0) {
        query.$or = userConditions;
      }
    } else if (user && user.role === 'client') {
      const client = await resolveClient(req);
      if (client) {
        const empFilter = buildAssignedEmployeeFilter(client);
        const assignedEmps = await Employee.find(empFilter).select('employeeId employeeCode').lean();
        const empIds = Array.from(new Set(assignedEmps.map(e => e.employeeId).concat(assignedEmps.map(e => e.employeeCode)).filter(Boolean)));

        const clientConditions = [];
        if (empIds.length > 0) {
          clientConditions.push({ employeeId: { $in: empIds } });
        }
        if (client.clientId) {
          clientConditions.push({ clientId: client.clientId });
        }
        if (client.name) {
          const esc = escapeRegex(client.name);
          clientConditions.push({ clientName: { $regex: new RegExp(`^\\s*${esc}\\s*$`, 'i') } });
          clientConditions.push({ companyName: { $regex: new RegExp(`^\\s*${esc}\\s*$`, 'i') } });
        }

        if (clientConditions.length > 0) {
          query.$or = clientConditions;
        }
      }
    } else {
      // Admin / Manager query filtering
      if (employeeId) {
        query.employeeId = { $regex: new RegExp(`^${escapeRegex(employeeId)}$`, 'i') };
      }

      if (search) {
        const searchRegex = new RegExp(escapeRegex(search), 'i');
        query.$or = [
          { employeeName: { $regex: searchRegex } },
          { employeeId: { $regex: searchRegex } },
          { clientName: { $regex: searchRegex } },
          { site: { $regex: searchRegex } },
          { department: { $regex: searchRegex } },
        ];
      }
    }

    // Date / Month / Year / Range Filtering
    if (date) {
      query.date = date;
    } else if (fromDate && toDate) {
      query.date = { $gte: fromDate, $lte: toDate };
    } else if (month) {
      const monthConditions = [{ date: { $regex: new RegExp(`^${escapeRegex(month)}`) } }];
      if (month.includes('-')) {
        const [y, m] = month.split('-');
        const monthNum = parseInt(m, 10);
        const monthNames = [
          'January', 'February', 'March', 'April', 'May', 'June',
          'July', 'August', 'September', 'October', 'November', 'December'
        ];
        const mName = monthNames[monthNum - 1];
        if (mName) {
          monthConditions.push({ month: { $regex: new RegExp(mName, 'i') } });
          monthConditions.push({ date: { $regex: new RegExp(mName, 'i') } });
        }
        monthConditions.push({ month: { $regex: new RegExp(`^${escapeRegex(month)}`) } });
      } else {
        monthConditions.push({ month: { $regex: new RegExp(escapeRegex(month), 'i') } });
      }
      query.$or = query.$or ? [...query.$or, ...monthConditions] : monthConditions;
    } else if (year) {
      const yearConditions = [
        { date: { $regex: new RegExp(`^${escapeRegex(year)}`) } },
        { year: Number(year) }
      ];
      query.$or = query.$or ? [...query.$or, ...yearConditions] : yearConditions;
    }

    const clientFilter = clientName || companyName;
    if (clientFilter && clientFilter !== 'All Clients' && clientFilter !== 'all') {
      const clientRegex = new RegExp(escapeRegex(clientFilter), 'i');
      if (query.$or && user?.role !== 'employee') {
        query.$and = query.$and || [];
        query.$and.push({
          $or: [
            { clientName: { $regex: clientRegex } },
            { companyName: { $regex: clientRegex } },
          ],
        });
      } else {
        query.$or = [
          { clientName: { $regex: clientRegex } },
          { companyName: { $regex: clientRegex } },
        ];
      }
    }

    if (site && site !== 'All Sites' && site !== 'all') {
      query.site = { $regex: new RegExp(escapeRegex(site), 'i') };
    }

    if (department && department !== 'All Departments' && department !== 'all') {
      query.department = { $regex: new RegExp(escapeRegex(department), 'i') };
    }

    if (status && status !== 'All' && status !== 'All Statuses' && status !== 'all') {
      query.status = status.toLowerCase();
    }

    let records = await Attendance.find(query).sort({ date: -1, employeeId: 1 });

    // Fallback for employee if companyId was strictly filtered but records exist without matching companyId
    if (user?.role === 'employee' && records.length === 0 && companyId) {
      const fallbackQuery = { ...query };
      delete fallbackQuery.companyId;
      records = await Attendance.find(fallbackQuery).sort({ date: -1, employeeId: 1 });
    }

    // Auto-expand any monthly summary muster records in the queried month/date range into daily records
    let expandedAny = false;
    let targetMonthPrefix = null;
    if (date && typeof date === 'string' && date.includes('-')) {
      const parts = date.split('-');
      targetMonthPrefix = `${parts[0]}-${parts[1]}`;
    } else if (fromDate && typeof fromDate === 'string' && fromDate.includes('-')) {
      const parts = fromDate.split('-');
      targetMonthPrefix = `${parts[0]}-${parts[1]}`;
    } else if (month && typeof month === 'string') {
      if (month.includes('-')) {
        targetMonthPrefix = month.slice(0, 7);
      } else {
        const monthsMap = {
          january: '01', jan: '01',
          february: '02', feb: '02',
          march: '03', mar: '03',
          april: '04', apr: '04',
          may: '05',
          june: '06', jun: '06',
          july: '07', jul: '07',
          august: '08', aug: '08',
          september: '09', sept: '09', sep: '09',
          october: '10', oct: '10',
          november: '11', nov: '11',
          december: '12', dec: '12'
        };
        const mNum = monthsMap[month.toLowerCase()] || (parseInt(month, 10) ? String(month).padStart(2, '0') : null);
        const yNum = year || new Date().getFullYear();
        if (mNum) {
          targetMonthPrefix = `${yNum}-${mNum}`;
        }
      }
    }

    if (targetMonthPrefix) {
      const monthNames = [
        'January', 'February', 'March', 'April', 'May', 'June',
        'July', 'August', 'September', 'October', 'November', 'December'
      ];
      const mIdx = parseInt(targetMonthPrefix.split('-')[1], 10) - 1;
      const engMonthName = (mIdx >= 0 && mIdx < 12) ? monthNames[mIdx] : '';

      const summaryQueryConditions = [
        { date: { $regex: new RegExp(`^${escapeRegex(targetMonthPrefix)}`) } },
        { month: { $regex: new RegExp(`^${escapeRegex(targetMonthPrefix)}`) } },
      ];
      if (engMonthName) {
        summaryQueryConditions.push({ month: { $regex: new RegExp(engMonthName, 'i') } });
      }

      const summaryRecords = await Attendance.find({
        ...(companyId ? { companyId } : {}),
        isMonthlyManual: { $ne: true },
        $and: [
          { $or: summaryQueryConditions },
          {
            $or: [
              { present: { $gt: 1 } },
              { workingDays: { $gt: 1 } },
            ],
          },
        ],
      }).lean();

      if (summaryRecords.length > 0) {
        const [tYear, tMonth] = targetMonthPrefix.split('-');
        for (const sRec of summaryRecords) {
          const dailyRecs = generateDailyAttendanceForMonth({
            empId: sRec.employeeId,
            empName: sRec.employeeName,
            fatherName: sRec.fatherName,
            initials: sRec.initials,
            clientId: sRec.clientId,
            client: sRec.clientName || sRec.companyName,
            site: sRec.site,
            department: sRec.department,
            targetCompanyId: sRec.companyId || companyId,
            adminEmail: sRec.adminEmail,
            targetYear: Number(tYear),
            targetMonthNum: tMonth,
            present: sRec.present,
            weekOff: sRec.weekOff,
            holidays: sRec.holidays,
            cl: sRec.cl,
            sl: sRec.sl,
            el: sRec.el,
            lwp: sRec.lwp,
            checkIn: sRec.checkIn,
            checkOut: sRec.checkOut,
            workingHours: sRec.workingHours,
          });

          if (sRec._id) {
            await Attendance.deleteOne({ _id: sRec._id });
          }

          const bulkOps = dailyRecs.map((dRec) => ({
            updateOne: {
              filter: {
                companyId: sRec.companyId || companyId,
                employeeId: sRec.employeeId,
                date: dRec.date,
              },
              update: { $set: dRec },
              upsert: true,
            },
          }));

          await Attendance.bulkWrite(bulkOps);
          expandedAny = true;
        }

        if (expandedAny) {
          records = await Attendance.find(query).sort({ date: -1, employeeId: 1 });
        }
      }
    }

    // Auto-seed for queried date if database has employees and zero records for that specific date
    if (
      records.length === 0 &&
      date &&
      !search &&
      !clientFilter &&
      !site &&
      !department &&
      (!status || status === 'All' || status === 'All Statuses') &&
      (!user || user.role !== 'employee')
    ) {
      const employees = await Employee.find(companyId ? { companyId } : {}).limit(50).lean();
      if (employees.length > 0) {
        const seeded = [];
        for (let i = 0; i < employees.length; i++) {
          const emp = employees[i];
          const rawEmpId = emp.employeeId || emp.employeeCode || `EMP${String(i + 1).padStart(3, '0')}`;
          const rawEmpName = emp.name || emp.employeeName || `Security Guard ${i + 1}`;
          const rawFatherName = emp.fatherName || emp.fatherHusbandName || '';
          const client = emp.clientName || emp.companyName || 'RR Security & Facilities';
          const siteName = emp.siteLocation || emp.site || 'Main Gate';
          const dept = emp.department || 'Security';

          const stat =
            i % 14 === 0
              ? 'absent'
              : i % 9 === 0
                ? 'leave'
                : i % 6 === 0
                  ? 'late'
                  : i % 18 === 0
                    ? 'half_day'
                    : 'present';

          const checkInTime = stat === 'present' ? '08:00 AM' : stat === 'late' ? '08:45 AM' : stat === 'half_day' ? '01:00 PM' : null;
          const checkOutTime = (stat === 'present' || stat === 'late' || stat === 'half_day') ? '08:00 PM' : null;
          const hrs = stat === 'present' ? '12h 00m' : stat === 'late' ? '11h 15m' : stat === 'half_day' ? '7h 00m' : null;

          const newAtt = new Attendance({
            companyId: companyId || emp.companyId || 'RRS8392014SEC',
            adminEmail: user?.email || 'admin@rrsecurity.com',
            employeeId: rawEmpId,
            employeeName: rawEmpName,
            fatherName: rawFatherName,
            initials: rawEmpName
              .split(' ')
              .map((n) => n[0])
              .join('')
              .substring(0, 2)
              .toUpperCase() || 'EM',
            clientName: client,
            companyName: client,
            site: siteName,
            department: dept,
            date,
            month: date.slice(0, 7),
            year: Number(date.slice(0, 4)),
            checkIn: checkInTime,
            checkOut: checkOutTime,
            workingHours: hrs,
            status: stat,
            lateMinutes: stat === 'late' ? 45 : 0,
            earlyOutMinutes: 0,
            present: stat === 'present' || stat === 'late' ? 1 : stat === 'half_day' ? 0.5 : 0,
            workingDays: 1,
            totalPaidDays: stat === 'present' || stat === 'late' ? 1 : stat === 'half_day' ? 0.5 : 0,
          });

          await newAtt.save();
          seeded.push(newAtt.toJSON());
        }
        records = seeded;
      }
    }

    // When querying by month or range, preserve all individual daily records for every employee so both daily, weekly, and monthly views display all days.

    // Calculate dynamic summary metrics
    const total = records.length;
    const presentCount = records.filter((r) => r.status === 'present').length;
    const absentCount = records.filter((r) => r.status === 'absent').length;
    const halfDayCount = records.filter((r) => r.status === 'half_day' || r.status === 'half-day' || r.status === 'halfDay').length;
    const leaveCount = records.filter((r) => r.status === 'leave' || r.status === 'on_leave' || r.status === 'on-leave' || r.status === 'onLeave').length;
    const lateCount = records.filter((r) => r.status === 'late' || Number(r.lateMinutes || 0) > 0).length;

    const summary = {
      total,
      presentCount,
      absentCount,
      halfDayCount,
      leaveCount,
      lateCount,
      presentPct: total > 0 ? Math.round((presentCount / total) * 100) : 0,
      absentPct: total > 0 ? Math.round((absentCount / total) * 100) : 0,
      halfDayPct: total > 0 ? Math.round((halfDayCount / total) * 100) : 0,
      leavePct: total > 0 ? Math.round((leaveCount / total) * 100) : 0,
      latePct: total > 0 ? Math.round((lateCount / total) * 100) : 0,
    };

    return res.status(200).json({
      success: true,
      count: records.length,
      summary,
      records: records.map((r) => {
        const obj = typeof r.toJSON === 'function' ? r.toJSON() : { ...r };
        if (user?.role === 'employee') delete obj.internalRemarks;
        return obj;
      }),
    });
  } catch (error) {
    console.error('Error fetching attendance from database:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve attendance records from database.',
      error: error.message,
    });
  }
};

/**
 * @desc    Import/bulk upsert attendance records into MongoDB Atlas
 * @route   POST /api/attendance/bulk-import
 * @access  Private (Admin)
 */
export const bulkImportAttendance = async (req, res) => {
  try {
    const adminEmail = req.user.email.toLowerCase();
    const companyId = req.headers['x-company-id'] || req.body.companyId || req.user.companyId || 'RRS8392014SEC';
    const { records, defaultDate, month: reqMonth, isMonthly, year: reqYear } = req.body;

    if (!Array.isArray(records) || records.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'No attendance records provided to import.',
      });
    }

    const savedRecords = [];

    for (let i = 0; i < records.length; i++) {
      const rec = records[i];
      const rawEmpId = (rec.employeeId || `EMP${String(i + 1).padStart(3, '0')}`).trim();
      const rawEmpName = (rec.employeeName || 'Employee').trim();
      const rawFatherName = (rec.fatherName || '').trim();

      // Normalize employee ID (e.g. RR001 matches RR-001 or RR_001)
      const cleanEmpId = rawEmpId.replace(/[-_ ]/g, '');
      const flexIdRegex = cleanEmpId ? new RegExp(`^${cleanEmpId.split('').join('[-_ ]?')}$`, 'i') : null;
      const cleanEmpName = rawEmpName.trim();
      const flexNameRegex = new RegExp(`^${escapeRegex(cleanEmpName)}$`, 'i');

      const empSearchConditions = [
        { name: { $regex: flexNameRegex } },
      ];
      if (flexIdRegex) {
        empSearchConditions.push({ employeeId: { $regex: flexIdRegex } });
        empSearchConditions.push({ employeeCode: { $regex: flexIdRegex } });
      }
      empSearchConditions.push({ employeeId: { $regex: new RegExp(`^${escapeRegex(rawEmpId)}$`, 'i') } });
      empSearchConditions.push({ employeeCode: { $regex: new RegExp(`^${escapeRegex(rawEmpId)}$`, 'i') } });

      const matchedEmp = await Employee.findOne({
        $or: empSearchConditions,
      });

      // Standardize employee code into system configured format (RR001, RR_001, RR 001 -> RR-001)
      let formattedEmpCode = matchedEmp?.employeeId || matchedEmp?.employeeCode || '';
      if (!formattedEmpCode) {
        const match = rawEmpId.match(/^([A-Za-z]+)?[-_/\s]*(\d+)$/);
        if (match) {
          const prefix = match[1] ? match[1].toUpperCase() : 'RR';
          const num = match[2].padStart(3, '0');
          formattedEmpCode = `${prefix}-${num}`;
        } else {
          formattedEmpCode = rawEmpId;
        }
      }

      const empId = formattedEmpCode;
      const empName = matchedEmp?.name || rawEmpName;
      const fatherName = rawFatherName || matchedEmp?.fatherName || matchedEmp?.fatherHusbandName || '';
      const targetCompanyId = matchedEmp?.companyId || companyId;
      const client = (rec.clientName || rec.companyName || matchedEmp?.clientName || 'RR Security').trim();
      const clientId = (rec.clientId || matchedEmp?.clientId || '').trim();
      const site = (rec.site || matchedEmp?.site || 'Main Site').trim();
      const department = (rec.department || matchedEmp?.department || 'Security').trim();

      const initials =
        rec.initials ||
        empName
          .split(' ')
          .map((n) => n[0])
          .join('')
          .substring(0, 2)
          .toUpperCase() ||
        'EM';

      // Parse monthly attendance numbers if provided
      const present = rec.present !== undefined ? Number(rec.present) : (rec.status === 'present' ? 1 : 0);
      const weekOff = rec.weekOff !== undefined ? Number(rec.weekOff) : 0;
      const holidays = rec.holidays !== undefined ? Number(rec.holidays) : 0;
      const cl = rec.cl !== undefined ? Number(rec.cl) : 0;
      const sl = rec.sl !== undefined ? Number(rec.sl) : 0;
      const el = rec.el !== undefined ? Number(rec.el) : 0;
      const lwp = rec.lwp !== undefined ? Number(rec.lwp) : 0;
      const totalPaidDays = rec.totalPaidDays !== undefined ? Number(rec.totalPaidDays) : (present + weekOff + holidays + cl + sl + el);

      // Determine month, year and standard format
      let targetYear = rec.year ? Number(rec.year) : (reqYear ? Number(reqYear) : new Date().getFullYear());
      let rawMonth = String(rec.month || reqMonth || defaultDate?.slice(0, 7) || '').trim();
      let targetMonthNum = '01';

      if (/^\d{4}-\d{1,2}$/.test(rawMonth)) {
        const [y, m] = rawMonth.split('-');
        targetYear = Number(y);
        targetMonthNum = String(m).padStart(2, '0');
      } else if (/^\d{1,2}$/.test(rawMonth)) {
        targetMonthNum = String(rawMonth).padStart(2, '0');
      } else if (rawMonth) {
        const monthsMap = {
          january: '01', jan: '01',
          february: '02', feb: '02',
          march: '03', mar: '03',
          april: '04', apr: '04',
          may: '05',
          june: '06', jun: '06',
          july: '07', jul: '07',
          august: '08', aug: '08',
          september: '09', sept: '09', sep: '09',
          october: '10', oct: '10',
          november: '11', nov: '11',
          december: '12', dec: '12'
        };
        targetMonthNum = monthsMap[rawMonth.toLowerCase()] || String(new Date().getMonth() + 1).padStart(2, '0');
      } else {
        targetMonthNum = String(new Date().getMonth() + 1).padStart(2, '0');
      }

      const monthKey = `${targetYear}-${targetMonthNum}`;
      const monthDateKey = `${targetYear}-${targetMonthNum}-01`;
      const recordDate = rec.date || defaultDate || monthDateKey;

      if (await rejectIfPeriodClosed({ companyId: targetCompanyId, month: monthKey, date: recordDate }, res, 'import attendance')) {
        return;
      }

      const daysInThisMonth = new Date(targetYear, Number(targetMonthNum), 0).getDate();
      const workingDays = (rec.workingDays !== undefined && Number(rec.workingDays) > 1)
        ? Number(rec.workingDays)
        : daysInThisMonth;

      const isMonthlyRecord = isMonthly || Boolean(reqMonth) || Boolean(rec.month) || (rec.workingDays && rec.workingDays > 1) || (rec.present && rec.present > 1);

      let updated;
      if (isMonthlyRecord) {
        // Generate daily attendance records for every day of the month as per presents, absent, leaves, holidays, weekOff
        const dailyRecords = generateDailyAttendanceForMonth({
          empId,
          empName,
          fatherName,
          initials,
          clientId,
          client,
          site,
          department,
          targetCompanyId,
          adminEmail,
          targetYear,
          targetMonthNum,
          present,
          weekOff,
          holidays,
          cl,
          sl,
          el,
          lwp,
          checkIn: rec.checkIn,
          checkOut: rec.checkOut,
          workingHours: rec.workingHours,
        });

        // Clean up previous records for this employee for this month
        await Attendance.deleteMany({
          date: { $regex: new RegExp(`^${monthKey}`) },
          $or: [
            { employeeId: empId },
            { employeeId: rawEmpId },
            ...(flexIdRegex ? [{ employeeId: { $regex: flexIdRegex } }] : []),
          ],
        });

        // Insert all individual daily records into MongoDB
        if (dailyRecords.length > 0) {
          const inserted = await Attendance.insertMany(dailyRecords, { ordered: false });
          savedRecords.push(...inserted.map((d) => (typeof d.toJSON === 'function' ? d.toJSON() : d)));
        }
      } else {
        // Daily attendance record import
        updated = await Attendance.findOneAndUpdate(
          {
            companyId: targetCompanyId,
            employeeId: empId,
            date: recordDate,
          },
          {
            $set: {
              employeeName: empName,
              fatherName,
              initials,
              clientId,
              clientName: client,
              companyName: client,
              site,
              department,
              date: recordDate,
              month: monthKey,
              year: targetYear,
              present,
              weekOff,
              holidays,
              cl,
              sl,
              el,
              lwp,
              totalPaidDays,
              workingDays,
              checkIn: rec.checkIn || null,
              checkOut: rec.checkOut || null,
              workingHours: rec.workingHours || (present > 0 ? `${present} days` : null),
              status: rec.status || (present > 0 ? 'present' : 'present'),
              lateMinutes: rec.lateMinutes || (rec.status === 'late' ? 15 : 0),
              earlyOutMinutes: rec.earlyOutMinutes || 0,
              adminEmail,
              companyId: targetCompanyId,
            },
          },
          { upsert: true, new: true, setDefaultsOnInsert: true }
        );
      }

      if (updated) {
        savedRecords.push(typeof updated.toJSON === 'function' ? updated.toJSON() : updated);
      }
    }

    return res.status(200).json({
      success: true,
      message: `Successfully imported & consolidated ${savedRecords.length} attendance records directly in MongoDB Atlas!`,
      count: savedRecords.length,
      records: savedRecords,
    });
  } catch (error) {
    console.error('Error importing attendance bulk to database:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to import attendance records to database.',
      error: error.message,
    });
  }
};

/**
 * @desc    Save/update single attendance record in MongoDB
 * @route   POST /api/attendance
 * @access  Private (Admin)
 */
export const saveAttendanceRecord = async (req, res) => {
  try {
    const adminEmail = req.user.email.toLowerCase();
    const companyId = req.headers['x-company-id'] || req.body.companyId;
    const {
      employeeId,
      employeeName,
      fatherName: reqFatherName,
      clientName,
      companyName,
      site,
      department,
      date,
      month,
      year,
      present,
      weekOff,
      holidays,
      cl,
      sl,
      el,
      lwp,
      totalPaidDays,
      workingDays,
      checkIn,
      checkOut,
      workingHours,
      status,
      lateMinutes,
      earlyOutMinutes,
    } = req.body;

    if (!employeeId || !date) {
      return res.status(400).json({
        success: false,
        message: 'Employee ID and Date are required.',
      });
    }

    let computedHours = workingHours;
    if (!computedHours && checkIn && checkOut) {
      try {
        const parseMins = (t) => {
          const clean = String(t).trim().toUpperCase();
          const isPM = clean.includes('PM');
          const isAM = clean.includes('AM');
          const numbers = clean.replace(/[^0-9:]/g, '');
          let [h, m] = numbers.split(':').map(Number);
          if (isNaN(h)) return null;
          if (isNaN(m)) m = 0;
          if (isPM && h < 12) h += 12;
          if (isAM && h === 12) h = 0;
          return h * 60 + m;
        };
        const inM = parseMins(checkIn);
        const outM = parseMins(checkOut);
        if (inM !== null && outM !== null && outM >= inM) {
          const diff = outM - inM;
          const h = Math.floor(diff / 60);
          const m = diff % 60;
          computedHours = `${h}h ${String(m).padStart(2, '0')}m`;
        }
      } catch {
        // ignore
      }
    }

    const rawEmpId = String(employeeId).trim();
    const rawEmpName = String(employeeName || 'Employee').trim();
    const rawFatherName = String(reqFatherName || '').trim();

    const matchedEmp = await Employee.findOne({
      $or: [
        { employeeId: { $regex: new RegExp(`^${escapeRegex(rawEmpId)}$`, 'i') } },
        { employeeCode: { $regex: new RegExp(`^${escapeRegex(rawEmpId)}$`, 'i') } },
        { name: { $regex: new RegExp(`^${escapeRegex(rawEmpName)}$`, 'i') } },
      ],
    });

    const finalEmpId = matchedEmp?.employeeId || rawEmpId;
    const finalEmpName = matchedEmp?.name || rawEmpName;
    const finalFatherName = rawFatherName || matchedEmp?.fatherName || '';
    const finalCompanyId = matchedEmp?.companyId || companyId || 'RRS8392014SEC';

    if (await rejectIfPeriodClosed({ companyId: finalCompanyId, date, month }, res, 'modify attendance')) {
      return;
    }

    const initials =
      (finalEmpName || 'EM')
        .split(' ')
        .map((n) => n[0])
        .join('')
        .substring(0, 2)
        .toUpperCase();

    const record = await Attendance.findOneAndUpdate(
      { companyId: finalCompanyId, employeeId: finalEmpId, date },
      {
        $set: {
          employeeName: finalEmpName,
          fatherName: finalFatherName,
          initials,
          clientId: req.body.clientId || matchedEmp?.clientId || '',
          clientName: clientName || companyName || matchedEmp?.clientName || 'RR Security',
          companyName: clientName || companyName || matchedEmp?.clientName || 'RR Security',
          site: site || matchedEmp?.site || 'Main Site',
          department: department || matchedEmp?.department || 'Security',
          date,
          month: month || '',
          year: year ? Number(year) : (date ? Number(date.split('-')[0]) : new Date().getFullYear()),
          present: present !== undefined ? Number(present) : (status === 'present' ? 1 : 0),
          weekOff: weekOff !== undefined ? Number(weekOff) : 0,
          holidays: holidays !== undefined ? Number(holidays) : 0,
          cl: cl !== undefined ? Number(cl) : 0,
          sl: sl !== undefined ? Number(sl) : 0,
          el: el !== undefined ? Number(el) : 0,
          lwp: lwp !== undefined ? Number(lwp) : 0,
          totalPaidDays: totalPaidDays !== undefined ? Number(totalPaidDays) : undefined,
          workingDays: workingDays !== undefined ? Number(workingDays) : undefined,
          checkIn: checkIn || null,
          checkOut: checkOut || null,
          workingHours: computedHours || (status === 'absent' || status === 'onLeave' ? null : '8h 00m'),
          status: status || 'present',
          lateMinutes: Number(lateMinutes) || 0,
          earlyOutMinutes: Number(earlyOutMinutes) || 0,
          remarks: req.body.remarks !== undefined ? req.body.remarks : '',
          isManual: true,
          adminEmail,
          companyId: finalCompanyId,
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    return res.status(200).json({
      success: true,
      message: 'Attendance record stored in database successfully.',
      record: record.toJSON(),
    });
  } catch (error) {
    console.error('Error saving attendance record to database:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to save attendance record to database.',
      error: error.message,
    });
  }
};

/**
 * @desc    Delete attendance record permanently from MongoDB
 * @route   DELETE /api/attendance/:id
 * @access  Private (Admin)
 */
export const deleteAttendanceRecord = async (req, res) => {
  try {
    const { id } = req.params;
    const companyId = req.headers['x-company-id'] || req.query.companyId;
    const { month, employeeId, deleteAllMonth } = req.query;

    const shouldDeleteAllMonth = deleteAllMonth === 'true' || deleteAllMonth === true;

    // 1. If deleteAllMonth is requested with month and employeeId
    if (shouldDeleteAllMonth && (month || employeeId)) {
      const targetEmpId = employeeId || id;
      const targetMonth = month || '';

      if (await rejectIfPeriodClosed({ companyId, month: targetMonth }, res, 'delete attendance')) {
        return;
      }

      const cleanEmpId = String(targetEmpId).replace(/[-_ ]/g, '');
      const flexIdRegex = cleanEmpId ? new RegExp(`^${cleanEmpId.split('').join('[-_ ]?')}$`, 'i') : null;

      let monthRegex = null;
      if (targetMonth && /^\d{4}-\d{1,2}$/.test(targetMonth)) {
        monthRegex = new RegExp(`^${escapeRegex(targetMonth)}`);
      } else if (targetMonth) {
        const parts = String(targetMonth).trim().split(' ');
        const mName = parts[0];
        const yName = parts[1] || new Date().getFullYear();
        const monthsMap = {
          january: '01', jan: '01',
          february: '02', feb: '02',
          march: '03', mar: '03',
          april: '04', apr: '04',
          may: '05',
          june: '06', jun: '06',
          july: '07', jul: '07',
          august: '08', aug: '08',
          september: '09', sept: '09', sep: '09',
          october: '10', oct: '10',
          november: '11', nov: '11',
          december: '12', dec: '12'
        };
        const mNum = monthsMap[mName.toLowerCase()] || (parseInt(mName, 10) ? String(mName).padStart(2, '0') : null);
        if (mNum) {
          monthRegex = new RegExp(`^${yName}-${mNum}`);
        } else {
          monthRegex = new RegExp(`^${escapeRegex(targetMonth)}`);
        }
      }

      const conditions = [
        {
          $or: [
            { employeeId: targetEmpId },
            ...(flexIdRegex ? [{ employeeId: { $regex: flexIdRegex } }] : []),
          ],
        },
      ];

      if (monthRegex) {
        conditions.push({
          $or: [
            { date: { $regex: monthRegex } },
            { month: { $regex: monthRegex } },
            { month: new RegExp(escapeRegex(targetMonth), 'i') },
          ],
        });
      }

      const filter = {
        ...(companyId ? { companyId } : {}),
        $and: conditions,
      };

      const delResult = await Attendance.deleteMany(filter);

      return res.status(200).json({
        success: true,
        message: `Successfully deleted all ${delResult.deletedCount} daily attendance records for ${targetEmpId} (${targetMonth || 'month'}).`,
        deletedCount: delResult.deletedCount,
      });
    }

    // 2. Look up record by ID or employee ID
    let record = null;
    try {
      record = await Attendance.findById(id);
    } catch {
      record = await Attendance.findOne({
        ...(companyId ? { companyId } : {}),
        $or: [{ id }, { employeeId: id }],
      });
    }

    if (!record) {
      const cleanId = String(id).replace(/[-_ ]/g, '');
      const flexRegex = cleanId ? new RegExp(`^${cleanId.split('').join('[-_ ]?')}$`, 'i') : null;
      record = await Attendance.findOne({
        ...(companyId ? { companyId } : {}),
        $or: [
          { employeeId: id },
          ...(flexRegex ? [{ employeeId: { $regex: flexRegex } }] : []),
        ],
      });
    }

    if (!record) {
      return res.status(404).json({
        success: false,
        message: 'Attendance record not found in database.',
      });
    }

    if (await rejectIfPeriodClosed({ companyId: record.companyId || companyId, date: record.date, month: record.month }, res, 'delete attendance')) {
      return;
    }

    // 3. If deleteAllMonth was requested without explicit month param, use the found record's month
    if (shouldDeleteAllMonth) {
      const recDate = record.date || '';
      const recMonth = record.month || (recDate.includes('-') ? recDate.slice(0, 7) : '');
      const recEmpId = record.employeeId;

      const cleanEmpId = String(recEmpId).replace(/[-_ ]/g, '');
      const flexIdRegex = cleanEmpId ? new RegExp(`^${cleanEmpId.split('').join('[-_ ]?')}$`, 'i') : null;

      const delResult = await Attendance.deleteMany({
        ...(companyId ? { companyId } : {}),
        $or: [
          { employeeId: recEmpId },
          ...(flexIdRegex ? [{ employeeId: { $regex: flexIdRegex } }] : []),
        ],
        $and: [
          {
            $or: [
              { date: { $regex: new RegExp(`^${escapeRegex(recMonth)}`) } },
              { month: { $regex: new RegExp(`^${escapeRegex(recMonth)}`) } },
              { month: new RegExp(escapeRegex(recMonth), 'i') },
            ],
          },
        ],
      });

      return res.status(200).json({
        success: true,
        message: `Successfully deleted all ${delResult.deletedCount} daily attendance records for ${record.employeeName || recEmpId} (${recMonth}).`,
        deletedCount: delResult.deletedCount,
      });
    }

    // 4. Default: single record deletion
    await Attendance.deleteOne({ _id: record._id });

    return res.status(200).json({
      success: true,
      message: `Attendance record for ${record.employeeName || record.employeeId} (${record.date}) deleted successfully from database.`,
    });
  } catch (error) {
    console.error('Error deleting attendance record from database:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to delete attendance record.',
      error: error.message,
    });
  }
};

/**
 * @desc    Get all distinct months that have attendance records in MongoDB
 * @route   GET /api/attendance/months
 * @access  Private
 */
export const getAttendanceMonths = async (req, res) => {
  try {
    const companyId = req.headers['x-company-id'] || req.query.companyId;
    const records = await Attendance.find(companyId ? { companyId } : {}).select('date month employeeId').lean();

    const monthMap = new Map();
    records.forEach((r) => {
      let m = '';
      if (r.month && /^\d{4}-\d{2}$/.test(r.month)) {
        m = r.month;
      } else if (r.date && /^\d{4}-\d{2}/.test(r.date)) {
        m = r.date.slice(0, 7);
      }
      if (m) {
        monthMap.set(m, (monthMap.get(m) || 0) + 1);
      }
    });

    const months = Array.from(monthMap.entries())
      .map(([month, count]) => {
        const [y, mNum] = month.split('-');
        const d = new Date(Number(y), Number(mNum) - 1, 1);
        const label = d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
        return {
          month,
          label,
          count,
        };
      })
      .sort((a, b) => b.month.localeCompare(a.month));

    return res.status(200).json({
      success: true,
      months,
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * @desc    Get all correction requests
 * @route   GET /api/attendance/corrections
 * @access  Private
 */
export const getCorrectionRequests = async (req, res) => {
  try {
    const companyId = req.headers['x-company-id'] || req.query.companyId || req.user?.companyId;
    const { status, employeeId } = req.query;

    const query = {};
    if (companyId) {
      query.companyId = companyId;
    }
    if (employeeId) {
      query.employeeId = employeeId;
    }
    if (status && status !== 'all') {
      query.status = status;
    }

    const corrections = await AttendanceCorrection.find(query).sort({ createdAt: -1 });

    return res.status(200).json({
      success: true,
      count: corrections.length,
      corrections: corrections.map((c) => c.toJSON()),
    });
  } catch (error) {
    console.error('Error fetching correction requests:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve correction requests.',
    });
  }
};

/**
 * @desc    Submit a new correction request
 * @route   POST /api/attendance/corrections
 * @access  Private
 */
export const submitCorrectionRequest = async (req, res) => {
  try {
    const adminEmail = (req.user?.adminEmail || req.user?.email || 'admin@rrsecurity.com').toLowerCase();
    const companyId = req.headers['x-company-id'] || req.body.companyId || req.user?.companyId || 'RRS8392014SEC';
    const {
      attendanceId,
      employeeId,
      employeeName,
      clientName,
      companyName,
      site,
      date,
      originalCheckIn,
      originalCheckOut,
      originalStatus,
      requestedCheckIn,
      requestedCheckOut,
      requestedStatus,
      category,
      reason,
    } = req.body;

    if (!date) {
      return res.status(400).json({ success: false, message: 'Date is required for correction request.' });
    }

    if (await rejectIfPeriodClosed({ companyId, date }, res, 'submit attendance correction requests')) {
      return;
    }

    const empName = employeeName || req.user?.name || 'Employee';
    const initials =
      empName
        .split(' ')
        .map((n) => n[0])
        .join('')
        .substring(0, 2)
        .toUpperCase();

    const correction = await AttendanceCorrection.create({
      correctionId: `CORR${String(Date.now()).slice(-4)}`,
      attendanceId: attendanceId || `att_${Date.now()}`,
      employeeId: employeeId || req.user?.employeeId || req.user?.id,
      employeeName: empName,
      initials,
      clientName: clientName || companyName || req.user?.clientName || '',
      companyName: companyName || clientName || req.user?.companyName || '',
      site: site || req.user?.site || 'Main Site',
      date,
      originalCheckIn: originalCheckIn || 'Missing',
      originalCheckOut: originalCheckOut || 'Missing',
      originalStatus: originalStatus || 'present',
      requestedCheckIn,
      requestedCheckOut,
      requestedStatus: requestedStatus || 'Present',
      category: category || 'General',
      reason,
      submittedBy: req.user?.name || empName || 'Employee',
      status: 'pendingCorrection',
      companyId,
      adminEmail,
    });

    // Mark attendance record as pendingCorrection in MongoDB
    if (attendanceId) {
      await Attendance.findByIdAndUpdate(attendanceId, { status: 'pendingCorrection' }).catch(() => { });
    } else if (employeeId && date) {
      await Attendance.findOneAndUpdate(
        { companyId, employeeId, date },
        { status: 'pendingCorrection' }
      ).catch(() => { });
    }

    return res.status(201).json({
      success: true,
      message: 'Correction request submitted for review and stored in database.',
      correction: correction.toJSON(),
    });
  } catch (error) {
    console.error('Error submitting correction request:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to submit correction request.',
      error: error.message,
    });
  }
};

/**
 * @desc    Review (Approve/Reject) correction request
 * @route   PUT /api/attendance/corrections/:id
 * @access  Private (Admin)
 */
export const reviewCorrectionRequest = async (req, res) => {
  try {
    const { id } = req.params;
    const { action, rejectReason, adminRemarks } = req.body; // 'approve' or 'reject'

    let correction = null;
    try {
      correction = await AttendanceCorrection.findById(id);
    } catch {
      correction = await AttendanceCorrection.findOne({
        $or: [{ correctionId: id }, { id }],
      });
    }

    if (!correction) {
      return res.status(404).json({
        success: false,
        message: 'Correction request not found in database.',
      });
    }

    if (await rejectIfPeriodClosed({ companyId: correction.companyId, date: correction.date }, res, 'review attendance correction requests')) {
      return;
    }

    correction.reviewedBy = req.user?.name || 'Admin';
    correction.reviewedAt = new Date().toISOString();

    if (action === 'approve') {
      correction.status = 'approved';
      correction.adminRemarks = adminRemarks || 'Approved by administrator';
      await correction.save();

      // Calculate approximate working hours if in & out provided
      let workingHours = null;
      if (correction.requestedCheckIn && correction.requestedCheckOut) {
        try {
          const parseMins = (t) => {
            const clean = t.trim().toUpperCase();
            const isPM = clean.includes('PM');
            const isAM = clean.includes('AM');
            const [h, m] = clean.replace(/[^0-9:]/g, '').split(':').map(Number);
            let hours = h || 0;
            if (isPM && hours < 12) hours += 12;
            if (isAM && hours === 12) hours = 0;
            return hours * 60 + (m || 0);
          };
          const totalMins = parseMins(correction.requestedCheckOut) - parseMins(correction.requestedCheckIn);
          if (totalMins > 0) {
            const h = Math.floor(totalMins / 60);
            const m = totalMins % 60;
            workingHours = `${h}h ${String(m).padStart(2, '0')}m`;
          }
        } catch {
          // ignore
        }
      }

      await Attendance.findOneAndUpdate(
        {
          companyId: correction.companyId,
          employeeId: correction.employeeId,
          date: correction.date,
        },
        {
          $set: {
            checkIn: correction.requestedCheckIn,
            checkOut: correction.requestedCheckOut,
            workingHours: workingHours || '8h 00m',
            status: (correction.requestedStatus || 'present').toLowerCase().replace(/\s+/g, ''),
            lateMinutes: 0,
            earlyOutMinutes: 0,
            isManual: true,
            remarks: `Correction approved: ${correction.reason || ''}`.trim(),
          },
        },
        { upsert: true, new: true }
      );

      return res.status(200).json({
        success: true,
        message: `Correction request approved for ${correction.employeeName}. Attendance updated in database.`,
        correction: correction.toJSON(),
      });
    } else {
      correction.status = 'rejected';
      correction.rejectReason = rejectReason || 'Correction request rejected by admin.';
      correction.adminRemarks = rejectReason || 'Rejected by administrator';
      await correction.save();

      // Revert attendance status
      await Attendance.findOneAndUpdate(
        {
          companyId: correction.companyId,
          employeeId: correction.employeeId,
          date: correction.date,
        },
        {
          $set: {
            status: (correction.originalStatus || 'present').toLowerCase().replace(/\s+/g, ''),
          },
        }
      );

      return res.status(200).json({
        success: true,
        message: `Correction request rejected for ${correction.employeeName}.`,
        correction: correction.toJSON(),
      });
    }
  } catch (error) {
    console.error('Error reviewing correction request:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to review correction request.',
      error: error.message,
    });
  }
};

// =========================================================================
// MONTHLY ATTENDANCE MODULE (100% DYNAMIC, COMPANY ISOLATED)
// =========================================================================

const parsePunchTimeToMinutes = (t) => {
  if (!t) return null;
  const clean = String(t).trim().toUpperCase();
  const isPM = clean.includes('PM');
  const isAM = clean.includes('AM');
  const numeric = clean.replace(/[^0-9:]/g, '');
  if (!numeric) return null;
  const parts = numeric.split(':');
  let h = Number(parts[0]);
  const m = Number(parts[1] || 0);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  if (isPM && h < 12) h += 12;
  if (isAM && h === 12) h = 0;
  return h * 60 + m;
};

const PAID_LEAVE_CODES = new Set(['CL', 'SL', 'EL', 'CO']);

const extractLeaveUnitsFromRecord = (rec) => {
  const units = {};
  if (!rec) return units;
  if (Number(rec.cl) > 0) units.CL = (units.CL || 0) + Number(rec.cl);
  if (Number(rec.sl) > 0) units.SL = (units.SL || 0) + Number(rec.sl);
  if (Number(rec.el) > 0) units.EL = (units.EL || 0) + Number(rec.el);
  if (Number(rec.co) > 0) units.CO = (units.CO || 0) + Number(rec.co);
  if (rec.leaveCode && !['CL', 'SL', 'EL', 'CO', 'UL', 'LWP'].includes(String(rec.leaveCode).toUpperCase())) {
    const code = String(rec.leaveCode).toUpperCase();
    units[code] = (units[code] || 0) + (rec.isHalfDay ? 0.5 : 1);
  }
  return units;
};

const buildAttendancePayloadFromMonthlyForm = ({
  companyId,
  adminEmail,
  emp,
  date,
  monthCode,
  attendanceType = 'present',
  leaveCode = '',
  isHalfDay = false,
  firstHalfStatus = 'present',
  firstHalfLeaveCode = '',
  secondHalfStatus = 'absent',
  secondHalfLeaveCode = '',
  punches = [],
  shiftId = '',
  shiftName = '',
  shiftTiming = '',
  shiftGraceMinutes = 15,
  overtimeMinutes = 0,
  systemRemarks = '',
  internalRemarks = '',
  strikes: reqStrikes = null,
}) => {
  const normalizedPunches = Array.isArray(punches)
    ? punches
      .filter((p) => p && String(p.time || '').trim())
      .map((p) => ({
        time: String(p.time).trim(),
        type: String(p.type || 'Manual').trim(),
        direction: String(p.direction || '').trim(),
        terminal: String(p.terminal || '').trim(),
        note: String(p.note || '').trim(),
      }))
    : [];

  const punchMinutes = normalizedPunches
    .map((p) => ({ ...p, mins: parsePunchTimeToMinutes(p.time) }))
    .filter((p) => p.mins !== null)
    .sort((a, b) => a.mins - b.mins);

  const checkIn = punchMinutes.length > 0 ? punchMinutes[0].time : (normalizedPunches[0]?.time || null);
  const checkOut = punchMinutes.length > 1 ? punchMinutes[punchMinutes.length - 1].time : null;

  let workingHours = null;
  if (punchMinutes.length >= 2) {
    const diff = punchMinutes[punchMinutes.length - 1].mins - punchMinutes[0].mins;
    if (diff > 0) {
      workingHours = `${Math.floor(diff / 60)}h ${String(diff % 60).padStart(2, '0')}m`;
    }
  }

  let lateMinutes = 0;
  const computedStrikes = Array.isArray(reqStrikes) ? [...reqStrikes] : [];
  if (punchMinutes.length > 0 && shiftTiming && shiftTiming.includes('-')) {
    const startPart = shiftTiming.split('-')[0].trim();
    const shiftStartMins = parsePunchTimeToMinutes(startPart);
    if (shiftStartMins !== null && punchMinutes[0].mins > shiftStartMins + (Number(shiftGraceMinutes) || 15)) {
      lateMinutes = punchMinutes[0].mins - shiftStartMins;
      if (!computedStrikes.some((s) => /late/i.test(s))) {
        computedStrikes.push(`Late Coming (${lateMinutes} mins)`);
      }
    }
  }
  if (normalizedPunches.length === 1 && !computedStrikes.some((s) => /missing/i.test(s))) {
    computedStrikes.push('Single Punch (Missing Out Punch)');
  }

  let present = 0;
  let weekOff = 0;
  let holidays = 0;
  let cl = 0;
  let sl = 0;
  let el = 0;
  let co = 0;
  let lwp = 0;
  let finalStatus = 'absent';
  let finalLeaveCode = '';

  const applyHalfUnit = (hStatus, hLeaveCode) => {
    const hs = String(hStatus || 'absent').toLowerCase();
    const hc = String(hLeaveCode || 'CL').toUpperCase();
    if (hs === 'present' || hs === 'p') {
      present += 0.5;
    } else if (hs === 'onleave' || hs === 'leave') {
      if (hc === 'CL') cl += 0.5;
      else if (hc === 'SL') sl += 0.5;
      else if (hc === 'EL') el += 0.5;
      else if (hc === 'CO') co += 0.5;
      else lwp += 0.5;
      if (!finalLeaveCode) finalLeaveCode = hc;
    } else if (hs === 'weekoff') {
      weekOff += 0.5;
    } else if (hs === 'holiday') {
      holidays += 0.5;
    }
  };

  if (isHalfDay) {
    finalStatus = 'halfDay';
    applyHalfUnit(firstHalfStatus, firstHalfLeaveCode);
    applyHalfUnit(secondHalfStatus, secondHalfLeaveCode);
  } else {
    const t = String(attendanceType || 'present').toLowerCase();
    const lc = String(leaveCode || '').toUpperCase();
    if (t === 'present' || t === 'p') {
      finalStatus = 'present';
      present = 1;
    } else if (t === 'late' || t === 'l') {
      finalStatus = 'late';
      present = 1;
    } else if (t === 'holiday' || t === 'h') {
      finalStatus = 'holiday';
      holidays = 1;
    } else if (t === 'weekoff' || t === 'week-off' || t === 'w') {
      finalStatus = 'weekOff';
      weekOff = 1;
    } else if (t === 'compoff' || t === 'co') {
      finalStatus = 'onLeave';
      finalLeaveCode = 'CO';
      co = 1;
    } else if (t === 'onleave' || t === 'leave' || ['cl', 'sl', 'el', 'ul', 'lwp'].includes(t)) {
      const code = ['CL', 'SL', 'EL', 'CO', 'UL', 'LWP'].includes(lc) ? lc : (t.toUpperCase() === 'ONLEAVE' || t.toUpperCase() === 'LEAVE' ? 'CL' : t.toUpperCase());
      finalLeaveCode = code;
      if (code === 'CL') {
        finalStatus = 'onLeave';
        cl = 1;
      } else if (code === 'SL') {
        finalStatus = 'onLeave';
        sl = 1;
      } else if (code === 'EL') {
        finalStatus = 'onLeave';
        el = 1;
      } else if (code === 'CO') {
        finalStatus = 'onLeave';
        co = 1;
      } else {
        finalStatus = 'onLeave';
        lwp = 1;
      }
    } else if (t === 'halfday' || t === 'hd') {
      finalStatus = 'halfDay';
      present = 0.5;
    } else {
      finalStatus = 'absent';
    }
  }

  const totalPaidDays = Number((present + weekOff + holidays + cl + sl + el + co).toFixed(2));
  const otMins = Math.max(0, Number(overtimeMinutes) || 0);
  const empName = emp?.name || emp?.employeeName || 'Employee';
  const empId = emp?.employeeId || emp?.employeeCode || '';
  const initials = empName
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase() || 'EM';

  const autoSystemRemark =
    systemRemarks && systemRemarks.trim()
      ? systemRemarks.trim()
      : isHalfDay
        ? `Half Day (${firstHalfStatus}${firstHalfLeaveCode ? `-${firstHalfLeaveCode}` : ''} / ${secondHalfStatus}${secondHalfLeaveCode ? `-${secondHalfLeaveCode}` : ''})`
        : finalStatus === 'onLeave'
          ? `Leave marked (${finalLeaveCode || 'CL'})`
          : finalStatus === 'holiday'
            ? 'Holiday marked'
            : finalStatus === 'weekOff'
              ? 'Week Off'
              : '';

  return {
    companyId,
    adminEmail: adminEmail || 'admin@company.com',
    employeeId: empId,
    employeeName: empName,
    fatherName: emp?.fatherName || '',
    initials,
    clientId: emp?.clientId || '',
    clientName: emp?.clientName || emp?.companyName || '',
    companyName: emp?.clientName || emp?.companyName || '',
    site: emp?.site || emp?.workLocation || emp?.joiningLocation || emp?.siteLocation || 'Main Site',
    department: emp?.department || 'Operations',
    date,
    month: monthCode,
    year: Number(monthCode.slice(0, 4)) || new Date().getFullYear(),
    present,
    weekOff,
    holidays,
    cl,
    sl,
    el,
    co,
    lwp,
    leaveCode: finalLeaveCode,
    isHalfDay: Boolean(isHalfDay),
    firstHalfStatus: isHalfDay ? firstHalfStatus : '',
    firstHalfLeaveCode: isHalfDay && firstHalfStatus === 'onLeave' ? firstHalfLeaveCode : '',
    secondHalfStatus: isHalfDay ? secondHalfStatus : '',
    secondHalfLeaveCode: isHalfDay && secondHalfStatus === 'onLeave' ? secondHalfLeaveCode : '',
    totalPaidDays,
    workingDays: 1,
    checkIn,
    checkOut,
    workingHours,
    punchMethod: normalizedPunches[0]?.type || 'Manual',
    deviceName: normalizedPunches[0]?.terminal || '',
    punches: normalizedPunches,
    strikes: computedStrikes,
    lateMinutes,
    earlyOutMinutes: 0,
    overtimeMinutes: otMins,
    overtimeHours: Number((otMins / 60).toFixed(2)),
    shiftId: shiftId || '',
    shiftName: shiftName || emp?.shift || 'Morning Shift',
    shiftTiming: shiftTiming || '',
    status: finalStatus,
    systemRemarks: autoSystemRemark,
    internalRemarks: String(internalRemarks || '').trim(),
    remarks: autoSystemRemark,
    isManual: true,
  };
};

const codeToAttendanceArgs = (code) => {
  const c = String(code || 'P').trim().toUpperCase();
  if (c === 'P') return { attendanceType: 'present' };
  if (c === 'A') return { attendanceType: 'absent' };
  if (c === 'L') return { attendanceType: 'late' };
  if (c === 'HD') return { isHalfDay: true, firstHalfStatus: 'present', secondHalfStatus: 'absent' };
  if (c === 'H') return { attendanceType: 'holiday' };
  if (c === 'W') return { attendanceType: 'weekOff' };
  if (c === 'CO') return { attendanceType: 'onLeave', leaveCode: 'CO' };
  if (c === 'CL') return { attendanceType: 'onLeave', leaveCode: 'CL' };
  if (c === 'EL') return { attendanceType: 'onLeave', leaveCode: 'EL' };
  if (c === 'SL') return { attendanceType: 'onLeave', leaveCode: 'SL' };
  if (c === 'UL' || c === 'LWP') return { attendanceType: 'onLeave', leaveCode: 'UL' };
  return { attendanceType: 'present' };
};

/**
 * @desc    Fetch complete dynamic Monthly Attendance context scoped by companyId
 * @route   GET /api/attendance/monthly-context
 * @access  Private (Admin & Manager)
 */
export const getMonthlyAttendanceContext = async (req, res) => {
  try {
    const companyId = req.headers['x-company-id'] || req.query.companyId || req.user?.companyId;
    if (!companyId) {
      return res.status(400).json({ success: false, message: 'companyId is required.' });
    }

    const rawMonth = String(req.query.month || new Date().toISOString().slice(0, 7)).trim();
    const monthCode = /^\d{4}-\d{2}$/.test(rawMonth) ? rawMonth : new Date().toISOString().slice(0, 7);

    const [
      employees,
      clients,
      workLocations,
      deptMasters,
      holidayMasters,
      shifts,
      rosters,
      leaveTypes,
      leaveBalances,
      separations,
      periodCfg,
      records,
      approvedLeaves,
    ] = await Promise.all([
      Employee.find({ companyId })
        .select('employeeId employeeCode name employeeName department designation clientName companyName workLocation joiningLocation siteLocation site costCenter joiningDate exitDate status shift photo avatar profilePhoto costCenter')
        .sort({ employeeId: 1 })
        .lean(),
      Client.find({ companyId }).select('clientId name companyName clientName status').lean(),
      WorkLocation.find({ companyId }).select('locationName city state site').lean(),
      Master.find({ companyId, type: 'departments' }).select('name').lean(),
      Master.find({ companyId, type: 'holidays' }).select('name date holidayType applicableLocation').lean(),
      Shift.find({ companyId, status: { $ne: 'inactive' } }).select('shiftId name startTime endTime gracePeriod breakDuration').lean(),
      ShiftRoster.find({ companyId, date: { $regex: new RegExp(`^${escapeRegex(monthCode)}`) } }).select('employeeId date shiftName startTime endTime').lean(),
      LeaveType.find({ companyId, status: { $ne: 'Inactive' } }).select('code name category quota').lean(),
      LeaveBalance.find({ companyId }).lean(),
      Separation.find({ companyId }).select('employeeId employeeCode lastWorkingDay').lean(),
      getPeriodConfigForMonth(companyId, monthCode),
      Attendance.find({
        companyId,
        $or: [
          { date: { $gte: periodCfgPreStart(monthCode), $lte: periodCfgPreEnd(monthCode) } },
          { month: monthCode },
        ],
      })
        .sort({ date: 1, employeeId: 1 })
        .lean()
        .catch(() => []),
      Leave.find({
        companyId,
        status: 'Approved',
        fromDate: { $lte: `${monthCode}-31` },
        toDate: { $gte: `${monthCode}-01` },
      }).lean(),
    ]);

    function periodCfgPreStart(m) {
      return `${m}-01`;
    }
    function periodCfgPreEnd(m) {
      const [yy, mm] = m.split('-').map(Number);
      const last = new Date(yy, mm, 0).getDate();
      return `${m}-${String(last).padStart(2, '0')}`;
    }

    // Re-query records cleanly if custom period spans across months
    let finalRecords = records;
    if (periodCfg.startDate && periodCfg.endDate && (periodCfg.startDate !== `${monthCode}-01` || periodCfg.endDate !== periodCfgPreEnd(monthCode))) {
      finalRecords = await Attendance.find({
        companyId,
        $or: [
          { date: { $gte: periodCfg.startDate, $lte: periodCfg.endDate } },
          { month: monthCode },
        ],
      })
        .sort({ date: 1, employeeId: 1 })
        .lean();
    }

    // Build separation exit-date lookup
    const sepExitMap = new Map();
    separations.forEach((s) => {
      if (!s.lastWorkingDay) return;
      [s.employeeId, s.employeeCode].forEach((k) => {
        if (k) sepExitMap.set(String(k).toLowerCase(), s.lastWorkingDay);
      });
    });

    // Build shift map
    const shiftByName = new Map();
    shifts.forEach((sh) => {
      if (sh.name) shiftByName.set(String(sh.name).toLowerCase(), sh);
    });

    const enrichedEmployees = employees
      .filter((e) => {
        const exitDt = e.exitDate || sepExitMap.get(String(e.employeeId || '').toLowerCase()) || sepExitMap.get(String(e.employeeCode || '').toLowerCase()) || '';
        if (String(e.status || '').toLowerCase() === 'inactive' && !exitDt) return false;
        return true;
      })
      .map((e) => {
        const code = e.employeeCode || e.employeeId || String(e._id);
        const exitDate = e.exitDate || sepExitMap.get(String(e.employeeId || '').toLowerCase()) || sepExitMap.get(String(code).toLowerCase()) || '';
        const shiftName = e.shift || e.shiftName || (shifts[0]?.name || 'General Shift');
        const shiftObj = shiftByName.get(String(shiftName).toLowerCase()) || shifts[0] || null;
        const shiftTiming = shiftObj && shiftObj.startTime && shiftObj.endTime ? `${shiftObj.startTime} - ${shiftObj.endTime}` : '';
        return {
          id: String(e._id),
          employeeId: e.employeeId || code,
          code,
          name: e.name || e.employeeName || code,
          department: e.department || 'Operations',
          designation: e.designation || 'Staff',
          clientName: e.clientName || e.companyName || '',
          location: e.workLocation || e.joiningLocation || e.siteLocation || e.site || '',
          costCenter: e.costCenter || e.site || '',
          joiningDate: e.joiningDate || '',
          exitDate,
          status: e.status || 'Active',
          shiftId: shiftObj?.shiftId || shiftObj?._id?.toString() || '',
          shiftName,
          shiftTiming,
          shiftGracePeriod: shiftObj?.gracePeriod ?? 15,
          photo: e.profilePhoto || e.photo || e.avatar || '',
        };
      });

    // Collect distinct filters cleanly from DB
    const locationSet = new Set();
    workLocations.forEach((wl) => wl.locationName && locationSet.add(wl.locationName));
    enrichedEmployees.forEach((e) => e.location && locationSet.add(e.location));

    const deptSet = new Set();
    deptMasters.forEach((d) => d.name && deptSet.add(d.name));
    enrichedEmployees.forEach((e) => e.department && deptSet.add(e.department));

    const costCenterSet = new Set();
    enrichedEmployees.forEach((e) => e.costCenter && costCenterSet.add(e.costCenter));

    const terminalSet = new Set();
    const methodSet = new Set(['Biometric', 'QR', 'Remote', 'Face', 'Manual']);
    finalRecords.forEach((r) => {
      if (r.deviceName) terminalSet.add(r.deviceName);
      if (r.punchMethod) methodSet.add(r.punchMethod);
      if (Array.isArray(r.punches)) {
        r.punches.forEach((p) => {
          if (p.terminal) terminalSet.add(p.terminal);
          if (p.type) methodSet.add(p.type);
        });
      }
    });

    const leaveBalanceMap = {};
    leaveBalances.forEach((b) => {
      if (b.employeeId) leaveBalanceMap[b.employeeId] = b.balances || {};
    });

    const monthHolidays = holidayMasters.filter((h) => {
      if (!h.date) return false;
      const d = String(h.date).slice(0, 10);
      return d >= (periodCfg.startDate || `${monthCode}-01`) && d <= (periodCfg.endDate || `${monthCode}-31`);
    });

    const stripInternal = req.user?.role === 'employee';
    const sanitizedRecords = finalRecords.map((r) => {
      const obj = { ...r, id: r._id?.toString() || r.id };
      if (stripInternal) delete obj.internalRemarks;
      return obj;
    });

    return res.status(200).json({
      success: true,
      companyId,
      monthCode,
      period: periodCfg,
      employees: enrichedEmployees,
      clients: clients.map((c) => c.clientName || c.name || c.companyName).filter(Boolean),
      locations: Array.from(locationSet).sort(),
      departments: Array.from(deptSet).sort(),
      costCenters: Array.from(costCenterSet).sort(),
      terminals: Array.from(terminalSet).sort(),
      punchMethods: Array.from(methodSet),
      shifts,
      rosters,
      leaveTypes,
      leaveBalances: leaveBalanceMap,
      holidays: monthHolidays,
      approvedLeaves,
      records: sanitizedRecords,
    });
  } catch (error) {
    console.error('Error loading monthly attendance context:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to load monthly attendance data.',
      error: error.message,
    });
  }
};

/**
 * @desc    Save / Update single day attendance from Monthly Attendance modal (with Half Day, Punches, Strikes, Leave Balance Check & Overtime)
 * @route   POST /api/attendance/monthly/day
 * @access  Private (Admin)
 */
export const saveMonthlyDayAttendance = async (req, res) => {
  try {
    const adminEmail = req.user?.email?.toLowerCase() || 'admin@company.com';
    const companyId = req.headers['x-company-id'] || req.body.companyId || req.user?.companyId;
    if (!companyId) {
      return res.status(400).json({ success: false, message: 'companyId is required.' });
    }

    const {
      employeeId,
      date,
      attendanceType,
      leaveCode,
      isHalfDay = false,
      firstHalfStatus = 'present',
      firstHalfLeaveCode = '',
      secondHalfStatus = 'absent',
      secondHalfLeaveCode = '',
      checkBalance = true,
      punches = [],
      shiftId = '',
      shiftName = '',
      shiftTiming = '',
      overtimeMinutes = 0,
      systemRemarks = '',
      internalRemarks = '',
      strikes = null,
    } = req.body;

    if (!employeeId || !date || !/^\d{4}-\d{2}-\d{2}$/.test(String(date))) {
      return res.status(400).json({ success: false, message: 'Valid employeeId and date (YYYY-MM-DD) are required.' });
    }

    const monthCode = String(date).slice(0, 7);
    if (await rejectIfPeriodClosed({ companyId, date, month: monthCode }, res, 'update attendance')) {
      return;
    }

    const empRegex = new RegExp(`^${escapeRegex(String(employeeId).trim())}$`, 'i');
    const emp = await Employee.findOne({
      companyId,
      $or: [{ employeeId: empRegex }, { employeeCode: empRegex }, ...(mongoose.isValidObjectId(employeeId) ? [{ _id: employeeId }] : [])],
    }).lean();

    if (!emp) {
      return res.status(404).json({ success: false, message: `Employee "${employeeId}" not found in active company.` });
    }

    const canonicalEmpId = emp.employeeId || emp.employeeCode || String(employeeId).trim();

    let shiftGraceMinutes = 15;
    if (shiftName) {
      const sh = await Shift.findOne({ companyId, name: new RegExp(`^${escapeRegex(shiftName)}$`, 'i') }).lean();
      if (sh) shiftGraceMinutes = sh.gracePeriod ?? 15;
    }

    const payload = buildAttendancePayloadFromMonthlyForm({
      companyId,
      adminEmail,
      emp,
      date,
      monthCode,
      attendanceType,
      leaveCode,
      isHalfDay,
      firstHalfStatus,
      firstHalfLeaveCode,
      secondHalfStatus,
      secondHalfLeaveCode,
      punches,
      shiftId,
      shiftName,
      shiftTiming,
      shiftGraceMinutes,
      overtimeMinutes,
      systemRemarks,
      internalRemarks,
      strikes,
    });

    // Check existing record + live leave balances before saving when Check Balance is enabled
    const existingRec = await Attendance.findOne({ companyId, employeeId: canonicalEmpId, date }).lean();
    const prevUnits = extractLeaveUnitsFromRecord(existingRec);
    const nextUnits = extractLeaveUnitsFromRecord(payload);

    // Fetch company leave types so we know which codes are paid leaves vs unpaid (UL/LWP)
    const companyLeaveTypes = await LeaveType.find({ companyId }).lean();
    const unpaidSet = new Set(['UL', 'LWP']);
    companyLeaveTypes.forEach((lt) => {
      if (lt.category === 'Unpaid' && lt.code) unpaidSet.add(lt.code.toUpperCase());
    });

    if (checkBalance !== false) {
      const requestedPaidCodes = Object.keys(nextUnits).filter((c) => !unpaidSet.has(c));
      if (requestedPaidCodes.length > 0) {
        const currentBalDoc = await reconcileEmployeeLeaveBalance({ companyId, employeeId: canonicalEmpId, adminEmail });
        const balancesObj = currentBalDoc?.balances || {};
        for (const code of requestedPaidCodes) {
          const prevAmt = Number(prevUnits[code] || 0);
          const nextAmt = Number(nextUnits[code] || 0);
          const netNeeded = Number((nextAmt - prevAmt).toFixed(2));
          if (netNeeded > 0) {
            const curAvail = Number(balancesObj[code]?.available ?? 0);
            if (curAvail < netNeeded) {
              return res.status(400).json({
                success: false,
                code: 'INSUFFICIENT_LEAVE_BALANCE',
                leaveCode: code,
                availableBalance: curAvail,
                requiredDays: netNeeded,
                message: `Not enough leaves available to process this request. Leave balance: ${curAvail.toFixed(2)}`,
              });
            }
          }
        }
      }
    }

    const saved = await Attendance.findOneAndUpdate(
      { companyId, employeeId: canonicalEmpId, date },
      { $set: payload },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    // Sync Overtime collection if overtimeMinutes > 0 (or remove manual monthly overtime entry if 0)
    if (Number(overtimeMinutes) > 0) {
      await Overtime.findOneAndUpdate(
        { companyId, employeeId: canonicalEmpId, date },
        {
          $set: {
            companyId,
            employeeId: canonicalEmpId,
            employeeName: emp.name || emp.employeeName || canonicalEmpId,
            department: emp.department || 'Operations',
            date,
            overtimeHours: Number((Number(overtimeMinutes) / 60).toFixed(2)),
            status: 'approved',
            reason: payload.systemRemarks || 'Updated from Monthly Attendance',
          },
        },
        { upsert: true, setDefaultsOnInsert: true }
      ).catch(() => { });
    }

    const updatedBalDoc = await reconcileEmployeeLeaveBalance({ companyId, employeeId: canonicalEmpId, adminEmail });

    return res.status(200).json({
      success: true,
      message: `Attendance updated for ${emp.name || canonicalEmpId} (${date}).`,
      record: saved.toJSON(),
      leaveBalances: updatedBalDoc?.balances || {},
    });
  } catch (error) {
    console.error('Error saving monthly day attendance:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to save attendance details.',
      error: error.message,
    });
  }
};

/**
 * @desc    Bulk Replace status codes across a month for a specific employee (persisted in MongoDB)
 * @route   POST /api/attendance/monthly/replace
 * @access  Private (Admin)
 */
export const replaceMonthlyStatus = async (req, res) => {
  try {
    const adminEmail = req.user?.email?.toLowerCase() || 'admin@company.com';
    const companyId = req.headers['x-company-id'] || req.body.companyId || req.user?.companyId;
    const { employeeId, monthCode, fromCode, toCode, internalRemarks = '' } = req.body;

    if (!companyId || !employeeId || !monthCode || !fromCode || !toCode) {
      return res.status(400).json({ success: false, message: 'companyId, employeeId, monthCode, fromCode and toCode are required.' });
    }

    if (await rejectIfPeriodClosed({ companyId, month: monthCode }, res, 'replace attendance status')) {
      return;
    }

    const empRegex = new RegExp(`^${escapeRegex(String(employeeId).trim())}$`, 'i');
    const emp = await Employee.findOne({
      companyId,
      $or: [{ employeeId: empRegex }, { employeeCode: empRegex }, ...(mongoose.isValidObjectId(employeeId) ? [{ _id: employeeId }] : [])],
    }).lean();

    if (!emp) {
      return res.status(404).json({ success: false, message: 'Employee not found in company.' });
    }

    const canonicalEmpId = emp.employeeId || emp.employeeCode;
    const periodCfg = await getPeriodConfigForMonth(companyId, monthCode);
    const existingRecords = await Attendance.find({
      companyId,
      employeeId: canonicalEmpId,
      date: { $gte: periodCfg.startDate, $lte: periodCfg.endDate },
    }).lean();

    const recByDate = new Map(existingRecords.map((r) => [String(r.date).slice(0, 10), r]));
    const holidays = await Master.find({ companyId, type: 'holidays' }).select('date').lean();
    const holidaySet = new Set(holidays.map((h) => String(h.date || '').slice(0, 10)));
    const todayIso = new Date().toISOString().slice(0, 10);

    const recordMatchesCode = (rec, iso) => {
      let currentCode = '';
      if (rec) {
        const s = String(rec.status || '').toLowerCase();
        if (s === 'present') currentCode = 'P';
        else if (s === 'late') currentCode = 'L';
        else if (s === 'halfday' || s === 'half-day') currentCode = 'HD';
        else if (s === 'holiday') currentCode = 'H';
        else if (s === 'weekoff' || s === 'week-off') currentCode = 'W';
        else if (s === 'onleave' || s === 'leave') {
          currentCode = (rec.leaveCode || (rec.cl > 0 ? 'CL' : rec.sl > 0 ? 'SL' : rec.el > 0 ? 'EL' : rec.co > 0 ? 'CO' : 'UL')).toUpperCase();
        } else if (s === 'absent') currentCode = 'A';
      } else {
        const d = new Date(`${iso}T00:00:00Z`);
        if (holidaySet.has(iso)) currentCode = 'H';
        else if (d.getUTCDay() === 0) currentCode = 'W';
        else if (iso <= todayIso) currentCode = 'A';
      }
      return currentCode === String(fromCode).toUpperCase();
    };

    const bulkOps = [];
    let cur = new Date(`${periodCfg.startDate}T00:00:00Z`);
    const end = new Date(`${periodCfg.endDate}T00:00:00Z`);
    const targetArgs = codeToAttendanceArgs(toCode);

    while (cur <= end) {
      const iso = cur.toISOString().slice(0, 10);
      const existing = recByDate.get(iso);
      if (recordMatchesCode(existing, iso)) {
        const doc = buildAttendancePayloadFromMonthlyForm({
          companyId,
          adminEmail,
          emp,
          date: iso,
          monthCode,
          ...targetArgs,
          punches: existing?.punches || [],
          shiftId: existing?.shiftId || '',
          shiftName: existing?.shiftName || emp.shift || 'Morning Shift',
          shiftTiming: existing?.shiftTiming || '',
          overtimeMinutes: existing?.overtimeMinutes || 0,
          internalRemarks: internalRemarks || existing?.internalRemarks || `Replaced ${fromCode} -> ${toCode}`,
        });
        bulkOps.push({
          updateOne: {
            filter: { companyId, employeeId: canonicalEmpId, date: iso },
            update: { $set: doc },
            upsert: true,
          },
        });
      }
      cur.setUTCDate(cur.getUTCDate() + 1);
    }

    if (bulkOps.length > 0) {
      await Attendance.bulkWrite(bulkOps);
    }

    const updatedBalDoc = await reconcileEmployeeLeaveBalance({ companyId, employeeId: canonicalEmpId, adminEmail });

    return res.status(200).json({
      success: true,
      replacedCount: bulkOps.length,
      message: `Replaced ${bulkOps.length} day(s) from ${fromCode} to ${toCode}.`,
      leaveBalances: updatedBalDoc?.balances || {},
    });
  } catch (error) {
    console.error('Error replacing monthly attendance status:', error);
    return res.status(500).json({ success: false, message: 'Failed to replace status.', error: error.message });
  }
};

/**
 * @desc    Recalculate single employee monthly attendance (syncing leaves, shifts, holidays, punches while protecting manual edits)
 * @route   POST /api/attendance/monthly/recalculate
 * @access  Private (Admin)
 */
export const recalculateEmployeeMonth = async (req, res) => {
  try {
    const adminEmail = req.user?.email?.toLowerCase() || 'admin@company.com';
    const companyId = req.headers['x-company-id'] || req.body.companyId || req.user?.companyId;
    const { employeeId, monthCode } = req.body;

    if (!companyId || !employeeId || !monthCode) {
      return res.status(400).json({ success: false, message: 'companyId, employeeId and monthCode are required.' });
    }

    if (await rejectIfPeriodClosed({ companyId, month: monthCode }, res, 'recalculate attendance')) {
      return;
    }

    const empRegex = new RegExp(`^${escapeRegex(String(employeeId).trim())}$`, 'i');
    const emp = await Employee.findOne({
      companyId,
      $or: [{ employeeId: empRegex }, { employeeCode: empRegex }, ...(mongoose.isValidObjectId(employeeId) ? [{ _id: employeeId }] : [])],
    }).lean();

    if (!emp) {
      return res.status(404).json({ success: false, message: 'Employee not found in company.' });
    }

    const canonicalEmpId = emp.employeeId || emp.employeeCode;
    const periodCfg = await getPeriodConfigForMonth(companyId, monthCode);
    const [existingRecords, approvedLeaves, holidays, rosters, shifts] = await Promise.all([
      Attendance.find({
        companyId,
        employeeId: canonicalEmpId,
        date: { $gte: periodCfg.startDate, $lte: periodCfg.endDate },
      }).lean(),
      Leave.find({
        companyId,
        employeeId: empRegex,
        status: 'Approved',
        fromDate: { $lte: periodCfg.endDate },
        toDate: { $gte: periodCfg.startDate },
      }).lean(),
      Master.find({ companyId, type: 'holidays', date: { $gte: periodCfg.startDate, $lte: periodCfg.endDate } }).lean(),
      ShiftRoster.find({ companyId, employeeId: empRegex, date: { $gte: periodCfg.startDate, $lte: periodCfg.endDate } }).lean(),
      Shift.find({ companyId }).lean(),
    ]);

    const recMap = new Map(existingRecords.map((r) => [String(r.date).slice(0, 10), r]));
    const holidaySet = new Set(holidays.map((h) => String(h.date || '').slice(0, 10)));
    const rosterMap = new Map(rosters.map((r) => [String(r.date).slice(0, 10), r]));
    const defaultShift = shifts.find((s) => s.name && emp.shift && s.name.toLowerCase() === emp.shift.toLowerCase()) || shifts[0] || null;

    const leaveDateMap = new Map();
    approvedLeaves.forEach((lv) => {
      const code = String(lv.leaveCode || 'CL').toUpperCase();
      const sIso = String(lv.fromDate || '').slice(0, 10);
      const eIso = String(lv.toDate || sIso).slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(sIso)) return;
      const cur = new Date(`${sIso}T00:00:00Z`);
      const end = new Date(`${eIso}T00:00:00Z`);
      while (cur <= end) {
        leaveDateMap.set(cur.toISOString().slice(0, 10), code);
        cur.setUTCDate(cur.getUTCDate() + 1);
      }
    });

    const todayIso = new Date().toISOString().slice(0, 10);
    const bulkOps = [];
    let skippedManual = 0;

    let cur = new Date(`${periodCfg.startDate}T00:00:00Z`);
    const end = new Date(`${periodCfg.endDate}T00:00:00Z`);
    while (cur <= end) {
      const iso = cur.toISOString().slice(0, 10);
      const existing = recMap.get(iso);
      if (existing?.isManual) {
        skippedManual += 1;
        cur.setUTCDate(cur.getUTCDate() + 1);
        continue;
      }

      const roster = rosterMap.get(iso);
      const shiftStart = roster?.startTime || defaultShift?.startTime || '09:00 AM';
      const shiftEnd = roster?.endTime || defaultShift?.endTime || '06:00 PM';
      const shiftTiming = `${shiftStart} - ${shiftEnd}`;
      const shiftName = roster?.shiftName || defaultShift?.name || emp.shift || 'Morning Shift';

      let targetType = null;
      let targetLeaveCode = '';

      if (leaveDateMap.has(iso)) {
        targetType = 'onLeave';
        targetLeaveCode = leaveDateMap.get(iso);
      } else if (holidaySet.has(iso)) {
        targetType = 'holiday';
      } else if (cur.getUTCDay() === 0 || (roster && String(roster.status || '').toLowerCase() === 'weekoff')) {
        targetType = 'weekOff';
      } else if (existing && (existing.checkIn || (Array.isArray(existing.punches) && existing.punches.length > 0))) {
        const punches = Array.isArray(existing.punches) && existing.punches.length > 0
          ? existing.punches
          : [
            ...(existing.checkIn ? [{ time: existing.checkIn, type: existing.punchMethod || 'Biometric' }] : []),
            ...(existing.checkOut ? [{ time: existing.checkOut, type: existing.punchMethod || 'Biometric' }] : []),
          ];
        const firstMin = parsePunchTimeToMinutes(punches[0]?.time);
        const startMin = parsePunchTimeToMinutes(shiftStart);
        const grace = defaultShift?.gracePeriod ?? 15;
        targetType = firstMin !== null && startMin !== null && firstMin > startMin + grace ? 'late' : 'present';
      } else if (iso <= todayIso) {
        targetType = 'absent';
      }

      if (targetType) {
        const doc = buildAttendancePayloadFromMonthlyForm({
          companyId,
          adminEmail,
          emp,
          date: iso,
          monthCode,
          attendanceType: targetType,
          leaveCode: targetLeaveCode,
          punches: existing?.punches || (existing?.checkIn ? [{ time: existing.checkIn, type: existing.punchMethod || 'Biometric' }, ...(existing.checkOut ? [{ time: existing.checkOut, type: existing.punchMethod || 'Biometric' }] : [])] : []),
          shiftName,
          shiftTiming,
          shiftGraceMinutes: defaultShift?.gracePeriod ?? 15,
        });
        doc.isManual = false; // preserve system-recalculated flag
        bulkOps.push({
          updateOne: {
            filter: { companyId, employeeId: canonicalEmpId, date: iso },
            update: { $set: doc },
            upsert: true,
          },
        });
      }
      cur.setUTCDate(cur.getUTCDate() + 1);
    }

    if (bulkOps.length > 0) {
      await Attendance.bulkWrite(bulkOps);
    }

    const updatedBalDoc = await reconcileEmployeeLeaveBalance({ companyId, employeeId: canonicalEmpId, adminEmail });

    return res.status(200).json({
      success: true,
      recalculatedDays: bulkOps.length,
      skippedManual,
      message: `Recalculated ${bulkOps.length} day(s) for ${emp.name || canonicalEmpId}${skippedManual > 0 ? ` (${skippedManual} manual edit(s) preserved)` : ''}.`,
      leaveBalances: updatedBalDoc?.balances || {},
    });
  } catch (error) {
    console.error('Error recalculating monthly attendance:', error);
    return res.status(500).json({ success: false, message: 'Failed to recalculate attendance.', error: error.message });
  }
};

/**
 * @desc    Bulk import daily monthly attendance rows from Excel (persists to MongoDB, allows negative leave balances per spec)
 * @route   POST /api/attendance/monthly/bulk-upload
 * @access  Private (Admin)
 */
export const uploadMonthlyAttendanceExcel = async (req, res) => {
  try {
    const adminEmail = req.user?.email?.toLowerCase() || 'admin@company.com';
    const companyId = req.headers['x-company-id'] || req.body.companyId || req.user?.companyId;
    const { rows = [], allowedTypes = {} } = req.body;

    if (!companyId) {
      return res.status(400).json({ success: false, message: 'companyId is required.' });
    }
    if (!Array.isArray(rows) || rows.length === 0) {
      return res.status(400).json({ success: false, message: 'No attendance rows provided for upload.' });
    }

    const employees = await Employee.find({ companyId }).lean();
    const empById = new Map();
    employees.forEach((e) => {
      if (e.employeeId) empById.set(String(e.employeeId).trim().toLowerCase(), e);
      if (e.employeeCode) empById.set(String(e.employeeCode).trim().toLowerCase(), e);
      if (e._id) empById.set(String(e._id).trim().toLowerCase(), e);
    });

    // Check period locks across all distinct months in payload before writing
    const monthSet = new Set();
    rows.forEach((r) => {
      const d = String(r.date || '').slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(d)) monthSet.add(d.slice(0, 7));
    });
    for (const m of monthSet) {
      if (await rejectIfPeriodClosed({ companyId, month: m }, res, 'upload monthly attendance')) {
        return;
      }
    }

    const bulkOps = [];
    const touchedEmpIds = new Set();

    rows.forEach((r) => {
      const rawEmpId = String(r.employeeId || '').trim();
      const dateStr = String(r.date || '').slice(0, 10);
      const statusCode = String(r.statusCode || 'P').trim().toUpperCase();
      if (!rawEmpId || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return;
      if (Object.keys(allowedTypes).length > 0 && !allowedTypes[statusCode]) return;

      const emp = empById.get(rawEmpId.toLowerCase());
      if (!emp) return;

      const canonicalEmpId = emp.employeeId || emp.employeeCode;
      const punches = [];
      if (r.checkIn) punches.push({ time: String(r.checkIn).trim(), type: r.method || 'Manual' });
      if (r.checkOut) punches.push({ time: String(r.checkOut).trim(), type: r.method || 'Manual' });

      const payload = buildAttendancePayloadFromMonthlyForm({
        companyId,
        adminEmail,
        emp,
        date: dateStr,
        monthCode: dateStr.slice(0, 7),
        ...codeToAttendanceArgs(statusCode),
        punches,
        internalRemarks: r.remarks || 'Imported via Monthly Attendance Excel',
      });

      touchedEmpIds.add(canonicalEmpId);
      bulkOps.push({
        updateOne: {
          filter: { companyId, employeeId: canonicalEmpId, date: dateStr },
          update: { $set: payload },
          upsert: true,
        },
      });
    });

    if (bulkOps.length > 0) {
      await Attendance.bulkWrite(bulkOps);
    }

    for (const eid of touchedEmpIds) {
      await reconcileEmployeeLeaveBalance({ companyId, employeeId: eid, adminEmail });
    }

    return res.status(200).json({
      success: true,
      importedCount: bulkOps.length,
      message: `Successfully uploaded and saved ${bulkOps.length} attendance record(s) to MongoDB.`,
    });
  } catch (error) {
    console.error('Error uploading monthly attendance Excel:', error);
    return res.status(500).json({ success: false, message: 'Failed to import monthly attendance.', error: error.message });
  }
};

// =========================================================================
// MANUAL ATTENDANCE MODULE (MONTHLY SUMMARY MODE, COMPANY ISOLATED)
// =========================================================================

const isManualAttendanceEnabledForCompany = async (companyId) => {
  if (!companyId) return false;
  const company = await Company.findOne({
    $or: [
      { companyId },
      ...(mongoose.isValidObjectId(companyId) ? [{ _id: companyId }] : []),
    ],
  })
    .select('preferences')
    .lean();
  return Boolean(company?.preferences?.attendanceSettings?.enableManualAttendance);
};

/**
 * @desc    Get Manual Attendance context + consolidated monthly summary records strictly for companyId
 * @route   GET /api/attendance/manual-summary
 * @access  Private (Admin)
 */
export const getManualAttendanceContext = async (req, res) => {
  try {
    const companyId = req.headers['x-company-id'] || req.query.companyId || req.user?.companyId;
    if (!companyId) {
      return res.status(400).json({ success: false, message: 'companyId is required.' });
    }

    const rawMonth = String(req.query.month || new Date().toISOString().slice(0, 7)).trim();
    const monthCode = /^\d{4}-\d{2}$/.test(rawMonth) ? rawMonth : new Date().toISOString().slice(0, 7);

    const [
      enableManualAttendance,
      employees,
      clients,
      workLocations,
      deptMasters,
      periodCfg,
      rawRecords,
    ] = await Promise.all([
      isManualAttendanceEnabledForCompany(companyId),
      Employee.find({
        companyId,
        status: { $regex: /^active$/i },
      })
        .select('employeeId employeeCode name employeeName fatherName department designation clientName companyName workLocation joiningLocation siteLocation site costCenter status photo avatar profilePhoto')
        .sort({ employeeId: 1 })
        .lean(),
      Client.find({ companyId }).select('clientId name companyName clientName status').lean(),
      WorkLocation.find({ companyId }).select('locationName city state site').lean(),
      Master.find({ companyId, type: 'departments' }).select('name').lean(),
      getPeriodConfigForMonth(companyId, monthCode),
      Attendance.find({
        companyId,
        $or: [
          { month: monthCode },
          { date: { $regex: new RegExp(`^${escapeRegex(monthCode)}`) } },
        ],
      })
        .sort({ isMonthlyManual: -1, date: 1 })
        .lean(),
    ]);

    const daysInMonth = periodCfg.totalDaysInMonth || new Date(Number(monthCode.slice(0, 4)), Number(monthCode.slice(5, 7)), 0).getDate();

    const empMap = new Map();
    const enrichedEmployees = employees.map((e) => {
      const code = e.employeeId || e.employeeCode || String(e._id);
      const item = {
        id: String(e._id),
        employeeId: code,
        employeeCode: e.employeeCode || code,
        employeeName: e.name || e.employeeName || code,
        fatherName: e.fatherName || e.fatherHusbandName || '',
        initials:
          (e.name || e.employeeName || 'EM')
            .split(' ')
            .filter(Boolean)
            .slice(0, 2)
            .map((p) => p[0])
            .join('')
            .toUpperCase() || 'EM',
        clientName: e.clientName || e.companyName || '',
        location: e.workLocation || e.joiningLocation || e.siteLocation || e.site || '',
        site: e.site || e.siteLocation || e.workLocation || '',
        costCenter: e.costCenter || e.site || '',
        department: e.department || 'Operations',
        designation: e.designation || 'Staff',
        status: e.status || 'Active',
        photo: e.profilePhoto || e.photo || e.avatar || '',
      };
      empMap.set(code.toLowerCase(), item);
      if (e.employeeCode) empMap.set(String(e.employeeCode).toLowerCase(), item);
      return item;
    });

    // Group attendance rows by normalized employeeId; prioritize isMonthlyManual summary if saved
    const grouped = new Map();
    rawRecords.forEach((r) => {
      const key = String(r.employeeId || '').replace(/[-_ ]/g, '').toLowerCase();
      if (!key) return;

      if (!grouped.has(key)) {
        grouped.set(key, { manual: null, daily: [] });
      }
      const bucket = grouped.get(key);
      if (r.isMonthlyManual) {
        if (!bucket.manual) bucket.manual = r;
      } else {
        bucket.daily.push(r);
      }
    });

    const summaryRecords = [];
    grouped.forEach((bucket, key) => {
      if (bucket.manual) {
        const m = bucket.manual;
        summaryRecords.push({
          ...m,
          id: m._id?.toString() || `manual-${key}`,
          absent: Number(m.absent) || 0,
          overtimeHours: Number(m.overtimeHours) || 0,
          isSaved: true,
          isMonthlyManual: true,
          workingDays: Number(m.workingDays) || daysInMonth,
        });
      } else if (bucket.daily.length > 0) {
        const first = bucket.daily[0];
        let present = 0;
        let absent = 0;
        let weekOff = 0;
        let holidays = 0;
        let cl = 0;
        let el = 0;
        let sl = 0;
        let co = 0;
        let lwp = 0;
        let overtimeHours = 0;

        bucket.daily.forEach((d) => {
          const st = String(d.status || '').toLowerCase();
          present += d.present !== undefined ? (Number(d.present) || 0) : (st === 'present' || st === 'late' ? 1 : st === 'halfday' ? 0.5 : 0);
          absent += d.absent !== undefined ? (Number(d.absent) || 0) : (st === 'absent' ? 1 : 0);
          weekOff += Number(d.weekOff) || (st === 'weekoff' ? 1 : 0);
          holidays += Number(d.holidays) || (st === 'holiday' ? 1 : 0);
          cl += Number(d.cl) || 0;
          el += Number(d.el) || 0;
          sl += Number(d.sl) || 0;
          co += Number(d.co) || 0;
          lwp += Number(d.lwp) || 0;
          overtimeHours += Number(d.overtimeHours) || (Number(d.overtimeMinutes) ? Number(d.overtimeMinutes) / 60 : 0);
        });

        summaryRecords.push({
          id: first._id?.toString() || `daily-${key}`,
          employeeId: first.employeeId,
          employeeName: first.employeeName,
          fatherName: first.fatherName || '',
          initials: first.initials || 'EM',
          clientName: first.clientName || first.companyName || '',
          companyName: first.companyName || first.clientName || '',
          site: first.site || '',
          department: first.department || '',
          month: monthCode,
          year: Number(monthCode.slice(0, 4)),
          date: `${monthCode}-01`,
          present: Number(present.toFixed(2)),
          absent: Number(absent.toFixed(2)),
          holidays: Number(holidays.toFixed(2)),
          weekOff: Number(weekOff.toFixed(2)),
          cl: Number(cl.toFixed(2)),
          el: Number(el.toFixed(2)),
          sl: Number(sl.toFixed(2)),
          co: Number(co.toFixed(2)),
          lwp: Number(lwp.toFixed(2)),
          overtimeHours: Number(overtimeHours.toFixed(2)),
          totalPaidDays: Number((present + weekOff + holidays + cl + el + sl + co).toFixed(2)),
          workingDays: daysInMonth,
          status: first.status || 'present',
          isSaved: true,
          isMonthlyManual: false,
        });
      }
    });

    const locationSet = new Set();
    workLocations.forEach((wl) => wl.locationName && locationSet.add(wl.locationName));
    enrichedEmployees.forEach((e) => {
      if (e.location) locationSet.add(e.location);
      if (e.site) locationSet.add(e.site);
    });

    const costCenterSet = new Set();
    enrichedEmployees.forEach((e) => e.costCenter && costCenterSet.add(e.costCenter));

    const deptSet = new Set();
    deptMasters.forEach((d) => d.name && deptSet.add(d.name));
    enrichedEmployees.forEach((e) => e.department && deptSet.add(e.department));

    return res.status(200).json({
      success: true,
      companyId,
      monthCode,
      enableManualAttendance,
      period: periodCfg,
      clients: clients.map((c) => c.clientName || c.name || c.companyName).filter(Boolean),
      locations: Array.from(locationSet).sort(),
      costCenters: Array.from(costCenterSet).sort(),
      departments: Array.from(deptSet).sort(),
      employees: enrichedEmployees,
      records: summaryRecords,
    });
  } catch (error) {
    console.error('Error fetching manual attendance context:', error);
    return res.status(500).json({ success: false, message: 'Failed to load manual attendance data.', error: error.message });
  }
};

/**
 * @desc    Save monthly summary row for an employee (replaces conflicting daily rows so Payroll reads exact manual totals)
 * @route   POST /api/attendance/manual-summary
 * @access  Private (Admin)
 */
export const saveManualAttendanceSummary = async (req, res) => {
  try {
    const adminEmail = req.user?.email?.toLowerCase() || 'admin@company.com';
    const companyId = req.headers['x-company-id'] || req.body.companyId || req.user?.companyId;
    if (!companyId) {
      return res.status(400).json({ success: false, message: 'companyId is required.' });
    }

    const enabled = await isManualAttendanceEnabledForCompany(companyId);
    if (!enabled) {
      return res.status(403).json({
        success: false,
        code: 'MANUAL_ATTENDANCE_DISABLED',
        message: 'Manual Attendance is disabled. Go to Setup > Attendance & Leaves > Attendance Settings and enable Manual Attendance first.',
      });
    }

    const {
      employeeId,
      month,
      present = 0,
      absent = 0,
      holidays = 0,
      weekOff = 0,
      cl = 0,
      el = 0,
      sl = 0,
      co = 0,
      lwp = 0,
      overtimeHours = 0,
      remarks = '',
    } = req.body;

    if (!employeeId || !month || !/^\d{4}-\d{2}$/.test(String(month))) {
      return res.status(400).json({ success: false, message: 'employeeId and valid month (YYYY-MM) are required.' });
    }

    if (await rejectIfPeriodClosed({ companyId, month }, res, 'save manual attendance')) {
      return;
    }

    const empRegex = new RegExp(`^${escapeRegex(String(employeeId).trim())}$`, 'i');
    const emp = await Employee.findOne({
      companyId,
      $or: [{ employeeId: empRegex }, { employeeCode: empRegex }, ...(mongoose.isValidObjectId(employeeId) ? [{ _id: employeeId }] : [])],
    }).lean();

    if (!emp) {
      return res.status(404).json({ success: false, message: `Employee "${employeeId}" not found in active company.` });
    }

    const canonicalEmpId = emp.employeeId || emp.employeeCode;
    const empName = emp.name || emp.employeeName || canonicalEmpId;
    const periodCfg = await getPeriodConfigForMonth(companyId, month);
    const daysInMonth = periodCfg.totalDaysInMonth || new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();

    const pNum = Math.max(0, Number(present) || 0);
    const aNum = Math.max(0, Number(absent) || 0);
    const hNum = Math.max(0, Number(holidays) || 0);
    const wNum = Math.max(0, Number(weekOff) || 0);
    const clNum = Math.max(0, Number(cl) || 0);
    const elNum = Math.max(0, Number(el) || 0);
    const slNum = Math.max(0, Number(sl) || 0);
    const coNum = Math.max(0, Number(co) || 0);
    const lwpNum = Math.max(0, Number(lwp) || 0);
    const otHrs = Math.max(0, Number(overtimeHours) || 0);
    const totalPaidDays = Number((pNum + hNum + wNum + clNum + elNum + slNum + coNum).toFixed(2));

    const cleanEmpId = String(canonicalEmpId).replace(/[-_ ]/g, '');
    const flexRegex = cleanEmpId ? new RegExp(`^${cleanEmpId.split('').join('[-_ ]?')}$`, 'i') : null;

    // Remove previous daily or manual rows for this employee & month so payroll computes strictly from these manual totals
    await Attendance.deleteMany({
      companyId,
      $or: [
        { employeeId: canonicalEmpId },
        ...(flexRegex ? [{ employeeId: { $regex: flexRegex } }] : []),
      ],
      $and: [
        {
          $or: [
            { month },
            { date: { $regex: new RegExp(`^${escapeRegex(month)}`) } },
          ],
        },
      ],
    });

    const summaryDate = `${month}-01`;
    const initials = empName
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0])
      .join('')
      .toUpperCase() || 'EM';

    const saved = await Attendance.create({
      companyId,
      adminEmail,
      employeeId: canonicalEmpId,
      employeeName: empName,
      fatherName: emp.fatherName || emp.fatherHusbandName || '',
      initials,
      clientId: emp.clientId || '',
      clientName: emp.clientName || emp.companyName || '',
      companyName: emp.clientName || emp.companyName || '',
      site: emp.site || emp.siteLocation || emp.workLocation || 'Main Site',
      department: emp.department || 'Operations',
      date: summaryDate,
      month,
      year: Number(month.slice(0, 4)),
      present: pNum,
      absent: aNum,
      holidays: hNum,
      weekOff: wNum,
      cl: clNum,
      el: elNum,
      sl: slNum,
      co: coNum,
      lwp: lwpNum,
      totalPaidDays,
      workingDays: daysInMonth,
      overtimeHours: otHrs,
      overtimeMinutes: Math.round(otHrs * 60),
      status: pNum > 0 ? 'present' : (aNum > 0 ? 'absent' : 'weekOff'),
      isManual: true,
      isMonthlyManual: true,
      remarks: String(remarks || 'Manual monthly attendance entry').trim(),
    });

    await reconcileEmployeeLeaveBalance({ companyId, employeeId: canonicalEmpId, adminEmail });

    return res.status(200).json({
      success: true,
      message: `Manual attendance saved for ${empName} (${month}).`,
      record: { ...saved.toJSON(), isSaved: true },
    });
  } catch (error) {
    console.error('Error saving manual attendance summary:', error);
    return res.status(500).json({ success: false, message: 'Failed to save manual attendance.', error: error.message });
  }
};

/**
 * @desc    Delete manual/monthly attendance summary for an employee in MongoDB
 * @route   DELETE /api/attendance/manual-summary/:employeeId
 * @access  Private (Admin)
 */
export const deleteManualAttendanceSummary = async (req, res) => {
  try {
    const adminEmail = req.user?.email?.toLowerCase() || 'admin@company.com';
    const companyId = req.headers['x-company-id'] || req.query.companyId || req.user?.companyId;
    const { employeeId } = req.params;
    const month = String(req.query.month || '').trim();

    if (!companyId || !employeeId || !/^\d{4}-\d{2}$/.test(month)) {
      return res.status(400).json({ success: false, message: 'companyId, employeeId and month (YYYY-MM) are required.' });
    }

    if (await rejectIfPeriodClosed({ companyId, month }, res, 'delete manual attendance')) {
      return;
    }

    const cleanEmpId = String(employeeId).replace(/[-_ ]/g, '');
    const flexRegex = cleanEmpId ? new RegExp(`^${cleanEmpId.split('').join('[-_ ]?')}$`, 'i') : null;

    const delRes = await Attendance.deleteMany({
      companyId,
      $or: [
        { employeeId },
        ...(flexRegex ? [{ employeeId: { $regex: flexRegex } }] : []),
      ],
      $and: [
        {
          $or: [
            { month },
            { date: { $regex: new RegExp(`^${escapeRegex(month)}`) } },
          ],
        },
      ],
    });

    await reconcileEmployeeLeaveBalance({ companyId, employeeId, adminEmail });

    return res.status(200).json({
      success: true,
      deletedCount: delRes.deletedCount || 0,
      message: `Attendance summary cleared for ${employeeId} (${month}).`,
    });
  } catch (error) {
    console.error('Error deleting manual attendance summary:', error);
    return res.status(500).json({ success: false, message: 'Failed to delete manual attendance.', error: error.message });
  }
};

/**
 * @desc    Bulk upload Manual Attendance summary rows from Excel directly into MongoDB
 * @route   POST /api/attendance/manual-summary/bulk-upload
 * @access  Private (Admin)
 */
export const bulkUploadManualAttendance = async (req, res) => {
  try {
    const adminEmail = req.user?.email?.toLowerCase() || 'admin@company.com';
    const companyId = req.headers['x-company-id'] || req.body.companyId || req.user?.companyId;
    const { month, rows = [] } = req.body;

    if (!companyId || !month || !/^\d{4}-\d{2}$/.test(String(month))) {
      return res.status(400).json({ success: false, message: 'companyId and valid month (YYYY-MM) are required.' });
    }

    const enabled = await isManualAttendanceEnabledForCompany(companyId);
    if (!enabled) {
      return res.status(403).json({
        success: false,
        code: 'MANUAL_ATTENDANCE_DISABLED',
        message: 'Manual Attendance is disabled. Go to Setup > Attendance & Leaves > Attendance Settings and enable Manual Attendance first.',
      });
    }

    if (await rejectIfPeriodClosed({ companyId, month }, res, 'bulk upload manual attendance')) {
      return;
    }

    if (!Array.isArray(rows) || rows.length === 0) {
      return res.status(400).json({ success: false, message: 'No rows provided to import.' });
    }

    const [employees, periodCfg] = await Promise.all([
      Employee.find({ companyId }).lean(),
      getPeriodConfigForMonth(companyId, month),
    ]);
    const daysInMonth = periodCfg.totalDaysInMonth || new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();

    const empMap = new Map();
    employees.forEach((e) => {
      if (e.employeeId) empMap.set(String(e.employeeId).replace(/[-_ ]/g, '').toLowerCase(), e);
      if (e.employeeCode) empMap.set(String(e.employeeCode).replace(/[-_ ]/g, '').toLowerCase(), e);
      if (e.name) empMap.set(String(e.name).trim().toLowerCase(), e);
    });

    let importedCount = 0;
    const touchedEmpIds = new Set();

    for (const r of rows) {
      const rawKey = String(r.employeeId || r.employeeName || '').trim();
      if (!rawKey) continue;
      const emp =
        empMap.get(rawKey.replace(/[-_ ]/g, '').toLowerCase()) ||
        empMap.get(String(r.employeeName || '').trim().toLowerCase());
      if (!emp) continue;

      const canonicalEmpId = emp.employeeId || emp.employeeCode;
      const empName = emp.name || emp.employeeName || canonicalEmpId;
      const pNum = Math.max(0, Number(r.present) || 0);
      const aNum = Math.max(0, Number(r.absent) || 0);
      const hNum = Math.max(0, Number(r.holidays) || 0);
      const wNum = Math.max(0, Number(r.weekOff) || 0);
      const clNum = Math.max(0, Number(r.cl) || 0);
      const elNum = Math.max(0, Number(r.el) || 0);
      const slNum = Math.max(0, Number(r.sl) || 0);
      const coNum = Math.max(0, Number(r.co) || 0);
      const lwpNum = Math.max(0, Number(r.lwp) || 0);
      const otHrs = Math.max(0, Number(r.overtimeHours) || 0);
      const totalPaidDays = Number((pNum + hNum + wNum + clNum + elNum + slNum + coNum).toFixed(2));

      await Attendance.deleteMany({
        companyId,
        employeeId: canonicalEmpId,
        $or: [{ month }, { date: { $regex: new RegExp(`^${escapeRegex(month)}`) } }],
      });

      await Attendance.create({
        companyId,
        adminEmail,
        employeeId: canonicalEmpId,
        employeeName: empName,
        fatherName: emp.fatherName || '',
        initials: empName.split(' ').filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase() || 'EM',
        clientId: emp.clientId || '',
        clientName: emp.clientName || emp.companyName || '',
        companyName: emp.clientName || emp.companyName || '',
        site: emp.site || emp.siteLocation || emp.workLocation || 'Main Site',
        department: emp.department || 'Operations',
        date: `${month}-01`,
        month,
        year: Number(month.slice(0, 4)),
        present: pNum,
        absent: aNum,
        holidays: hNum,
        weekOff: wNum,
        cl: clNum,
        el: elNum,
        sl: slNum,
        co: coNum,
        lwp: lwpNum,
        totalPaidDays,
        workingDays: daysInMonth,
        overtimeHours: otHrs,
        overtimeMinutes: Math.round(otHrs * 60),
        status: pNum > 0 ? 'present' : (aNum > 0 ? 'absent' : 'weekOff'),
        isManual: true,
        isMonthlyManual: true,
        remarks: 'Imported via Manual Attendance Excel',
      });

      touchedEmpIds.add(canonicalEmpId);
      importedCount += 1;
    }

    for (const eid of touchedEmpIds) {
      await reconcileEmployeeLeaveBalance({ companyId, employeeId: eid, adminEmail });
    }

    return res.status(200).json({
      success: true,
      importedCount,
      message: `Successfully uploaded ${importedCount} manual attendance record(s) for ${month}.`,
    });
  } catch (error) {
    console.error('Error bulk uploading manual attendance:', error);
    return res.status(500).json({ success: false, message: 'Failed to import manual attendance.', error: error.message });
  }
};

// =========================================================================
// WEEKLY ATTENDANCE MODULE (100% DYNAMIC, COMPANY ISOLATED)
// =========================================================================

/**
 * @desc    Fetch complete dynamic Weekly Attendance context for [startDate, endDate] scoped by companyId
 * @route   GET /api/attendance/weekly-context
 * @access  Private (Admin & Manager)
 */
export const getWeeklyAttendanceContext = async (req, res) => {
  try {
    const companyId = req.headers['x-company-id'] || req.query.companyId || req.user?.companyId;
    if (!companyId) {
      return res.status(400).json({ success: false, message: 'companyId is required.' });
    }

    const startDate = String(req.query.startDate || '').slice(0, 10);
    const endDate = String(req.query.endDate || startDate).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
      return res.status(400).json({ success: false, message: 'Valid startDate and endDate (YYYY-MM-DD) are required.' });
    }

    const [
      enableManualAttendance,
      employees,
      clients,
      deptMasters,
      holidayMasters,
      shifts,
      leaveTypes,
      leaveBalances,
      records,
      approvedLeaves,
      closedPeriod,
    ] = await Promise.all([
      isManualAttendanceEnabledForCompany(companyId),
      Employee.find({
        companyId,
        status: { $regex: /^active$/i },
      })
        .select('employeeId employeeCode name employeeName department designation clientName companyName workLocation joiningLocation siteLocation site shift status')
        .sort({ employeeId: 1 })
        .lean(),
      Client.find({ companyId }).select('clientId name companyName clientName status').lean(),
      Master.find({ companyId, type: 'departments' }).select('name').lean(),
      Master.find({
        companyId,
        type: 'holidays',
        date: { $gte: startDate, $lte: endDate },
      })
        .select('name date holidayType applicableLocation')
        .lean(),
      Shift.find({ companyId, status: { $ne: 'inactive' } })
        .select('shiftId name startTime endTime gracePeriod breakDuration')
        .lean(),
      LeaveType.find({ companyId, status: { $ne: 'Inactive' } })
        .select('code name category quota')
        .lean(),
      LeaveBalance.find({ companyId }).lean(),
      Attendance.find({
        companyId,
        isMonthlyManual: { $ne: true },
        date: { $gte: startDate, $lte: endDate },
      })
        .sort({ date: 1, employeeId: 1 })
        .lean(),
      Leave.find({
        companyId,
        status: 'Approved',
        fromDate: { $lte: endDate },
        toDate: { $gte: startDate },
      }).lean(),
      findClosedPeriod({ companyId, startDate, endDate }),
    ]);

    const shiftByName = new Map();
    shifts.forEach((sh) => {
      if (sh.name) shiftByName.set(String(sh.name).toLowerCase(), sh);
    });

    const enrichedEmployees = employees.map((e) => {
      const code = e.employeeCode || e.employeeId || String(e._id);
      const shiftName = e.shift || e.shiftName || (shifts[0]?.name || 'General Shift');
      const shiftObj = shiftByName.get(String(shiftName).toLowerCase()) || shifts[0] || null;
      const shiftTiming = shiftObj && shiftObj.startTime && shiftObj.endTime ? `${shiftObj.startTime} - ${shiftObj.endTime}` : '';
      return {
        id: String(e._id),
        employeeId: e.employeeId || code,
        code,
        name: e.name || e.employeeName || code,
        department: e.department || 'Operations',
        designation: e.designation || 'Staff',
        clientName: e.clientName || e.companyName || '',
        location: e.workLocation || e.joiningLocation || e.siteLocation || e.site || '',
        shiftId: shiftObj?.shiftId || shiftObj?._id?.toString() || '',
        shiftName,
        shiftTiming,
      };
    });

    const deptSet = new Set();
    deptMasters.forEach((d) => d.name && deptSet.add(d.name));
    enrichedEmployees.forEach((e) => e.department && deptSet.add(e.department));

    const terminalSet = new Set();
    const methodSet = new Set(['Biometric', 'QR', 'Remote', 'Face', 'Manual']);
    records.forEach((r) => {
      if (r.deviceName) terminalSet.add(r.deviceName);
      if (r.punchMethod) methodSet.add(r.punchMethod);
      if (Array.isArray(r.punches)) {
        r.punches.forEach((p) => {
          if (p.terminal) terminalSet.add(p.terminal);
          if (p.type) methodSet.add(p.type);
        });
      }
    });

    const leaveBalanceMap = {};
    leaveBalances.forEach((b) => {
      if (b.employeeId) leaveBalanceMap[b.employeeId] = b.balances || {};
    });

    const stripInternal = req.user?.role === 'employee';
    const sanitizedRecords = records.map((r) => {
      const obj = { ...r, id: r._id?.toString() || r.id };
      if (stripInternal) delete obj.internalRemarks;
      return obj;
    });

    return res.status(200).json({
      success: true,
      companyId,
      startDate,
      endDate,
      enableManualAttendance,
      isClosed: Boolean(closedPeriod),
      closedPeriodLabel: closedPeriod?.periodName || closedPeriod?.monthCode || '',
      employees: enrichedEmployees,
      clients: clients.map((c) => c.clientName || c.name || c.companyName).filter(Boolean),
      departments: Array.from(deptSet).sort(),
      terminals: Array.from(terminalSet).sort(),
      punchMethods: Array.from(methodSet),
      shifts,
      leaveTypes,
      leaveBalances: leaveBalanceMap,
      holidays: holidayMasters,
      approvedLeaves,
      records: sanitizedRecords,
    });
  } catch (error) {
    console.error('Error fetching weekly attendance context:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to load weekly attendance data.',
      error: error.message,
    });
  }
};

// =========================================================================
// DAILY ATTENDANCE MODULE (100% DYNAMIC, COMPANY ISOLATED)
// =========================================================================

const format24HourSeconds = (val) => {
  if (!val) return '';
  const s = String(val).trim();
  const ampm = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)$/i);
  if (ampm) {
    let hh = parseInt(ampm[1], 10);
    const mm = ampm[2];
    const ss = ampm[3] || '00';
    const mer = ampm[4].toUpperCase();
    if (mer === 'PM' && hh < 12) hh += 12;
    if (mer === 'AM' && hh === 12) hh = 0;
    return `${String(hh).padStart(2, '0')}:${mm}:${ss}`;
  }
  const hms = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (hms) return `${hms[1].padStart(2, '0')}:${hms[2]}:${hms[3] || '00'}`;
  return s;
};

const sortAndComputePunchMetrics = (punchesList = [], shiftStart = '09:00 AM', graceMinutes = 15) => {
  const normalized = (Array.isArray(punchesList) ? punchesList : [])
    .filter((p) => p && String(p.time || '').trim())
    .map((p) => {
      const timeFormatted = format24HourSeconds(p.time);
      const mins = parsePunchTimeToMinutes(timeFormatted);
      return {
        time: timeFormatted,
        type: String(p.type || p.method || 'Manual').trim(),
        direction: p.direction || '',
        terminal: String(p.terminal || '').trim(),
        note: String(p.note || '').trim(),
        _mins: mins ?? 99999,
      };
    })
    .sort((a, b) => a._mins - b._mins)
    .map((p, idx, arr) => ({
      time: p.time,
      type: p.type,
      direction: p.direction || (idx === 0 ? 'Check-In' : idx === arr.length - 1 ? 'Check-Out' : idx % 2 === 0 ? 'Check-In' : 'Check-Out'),
      terminal: p.terminal,
      note: p.note,
    }));

  if (normalized.length === 0) {
    return {
      punches: [],
      checkIn: null,
      checkOut: null,
      workingHours: null,
      lateMinutes: 0,
      status: 'absent',
      present: 0,
      totalPaidDays: 0,
      strikes: [],
    };
  }

  const checkIn = normalized[0].time;
  const checkOut = normalized.length >= 2 ? normalized[normalized.length - 1].time : null;
  const inMin = parsePunchTimeToMinutes(checkIn);
  const outMin = checkOut ? parsePunchTimeToMinutes(checkOut) : null;

  let workingHours = null;
  if (inMin !== null && outMin !== null && outMin >= inMin) {
    const diff = outMin - inMin;
    workingHours = `${Math.floor(diff / 60)} h ${diff % 60} m`;
  }

  const shiftStartMins = parsePunchTimeToMinutes(shiftStart);
  let lateMinutes = 0;
  const strikes = [];
  if (inMin !== null && shiftStartMins !== null && inMin > shiftStartMins + (Number(graceMinutes) || 15)) {
    lateMinutes = inMin - shiftStartMins;
    strikes.push(`Late Coming (${lateMinutes} mins)`);
  }
  if (normalized.length === 1) {
    strikes.push('Single Punch (Missing Out Punch)');
  }

  return {
    punches: normalized,
    checkIn,
    checkOut,
    workingHours,
    lateMinutes,
    status: lateMinutes > 0 ? 'late' : 'present',
    present: 1,
    totalPaidDays: 1,
    strikes,
  };
};

/**
 * @desc    Fetch complete dynamic Daily Attendance context for a specific date scoped by companyId
 * @route   GET /api/attendance/daily-context
 * @access  Private (Admin & Manager)
 */
export const getDailyAttendanceContext = async (req, res) => {
  try {
    const companyId = req.headers['x-company-id'] || req.query.companyId || req.user?.companyId;
    if (!companyId) {
      return res.status(400).json({ success: false, message: 'companyId is required.' });
    }

    const rawDate = String(req.query.date || new Date().toISOString().slice(0, 10)).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
      return res.status(400).json({ success: false, message: 'Valid date (YYYY-MM-DD) is required.' });
    }

    const [
      enableManualAttendance,
      employees,
      clients,
      workLocations,
      deptMasters,
      holidayMasters,
      shifts,
      rosters,
      records,
      approvedLeaves,
      closedPeriod,
    ] = await Promise.all([
      isManualAttendanceEnabledForCompany(companyId),
      Employee.find({
        companyId,
        status: { $regex: /^active$/i },
      })
        .select('employeeId employeeCode name employeeName department designation clientName companyName workLocation joiningLocation siteLocation site costCenter shift status')
        .sort({ employeeId: 1 })
        .lean(),
      Client.find({ companyId }).select('clientId name companyName clientName status').lean(),
      WorkLocation.find({ companyId }).select('locationName city state site').lean(),
      Master.find({ companyId, type: 'departments' }).select('name').lean(),
      Master.find({ companyId, type: 'holidays', date: rawDate }).select('name date holidayType applicableLocation').lean(),
      Shift.find({ companyId, status: { $ne: 'inactive' } }).select('shiftId name startTime endTime gracePeriod breakDuration').lean(),
      ShiftRoster.find({ companyId, date: rawDate }).select('employeeId shiftName startTime endTime status').lean(),
      Attendance.find({
        companyId,
        isMonthlyManual: { $ne: true },
        date: rawDate,
      })
        .sort({ employeeId: 1 })
        .lean(),
      Leave.find({
        companyId,
        status: 'Approved',
        fromDate: { $lte: rawDate },
        toDate: { $gte: rawDate },
      }).lean(),
      findClosedPeriod({ companyId, date: rawDate }),
    ]);

    const shiftByName = new Map();
    shifts.forEach((sh) => {
      if (sh.name) shiftByName.set(String(sh.name).toLowerCase(), sh);
    });

    const rosterByEmp = new Map();
    rosters.forEach((r) => {
      if (r.employeeId) rosterByEmp.set(String(r.employeeId).toLowerCase(), r);
    });

    const enrichedEmployees = employees.map((e) => {
      const code = e.employeeCode || e.employeeId || String(e._id);
      const roster = rosterByEmp.get(String(e.employeeId || '').toLowerCase()) || rosterByEmp.get(String(code).toLowerCase());
      const shiftName = roster?.shiftName || e.shift || e.shiftName || (shifts[0]?.name || 'Morning Shift');
      const shiftObj = shiftByName.get(String(shiftName).toLowerCase()) || shifts[0] || null;
      const shiftStart = roster?.startTime || shiftObj?.startTime || '09:00 AM';
      const shiftEnd = roster?.endTime || shiftObj?.endTime || '06:00 PM';
      return {
        id: String(e._id),
        employeeId: e.employeeId || code,
        code,
        name: e.name || e.employeeName || code,
        department: e.department || 'Operations',
        designation: e.designation || 'Staff',
        clientName: e.clientName || e.companyName || '',
        location: e.workLocation || e.joiningLocation || e.siteLocation || e.site || '',
        costCenter: e.costCenter || e.site || '',
        shiftName,
        shiftStart,
        shiftEnd,
        shiftGracePeriod: shiftObj?.gracePeriod ?? 15,
        rosterStatus: roster?.status || '',
      };
    });

    const locationSet = new Set();
    workLocations.forEach((wl) => wl.locationName && locationSet.add(wl.locationName));
    enrichedEmployees.forEach((e) => e.location && locationSet.add(e.location));

    const costCenterSet = new Set();
    enrichedEmployees.forEach((e) => e.costCenter && costCenterSet.add(e.costCenter));

    const deptSet = new Set();
    deptMasters.forEach((d) => d.name && deptSet.add(d.name));
    enrichedEmployees.forEach((e) => e.department && deptSet.add(e.department));

    const terminalSet = new Set();
    const methodSet = new Set(['Biometric', 'QR', 'Remote', 'Face', 'Manual']);
    records.forEach((r) => {
      if (r.deviceName) terminalSet.add(r.deviceName);
      if (r.punchMethod) methodSet.add(r.punchMethod);
      if (Array.isArray(r.punches)) {
        r.punches.forEach((p) => {
          if (p.terminal) terminalSet.add(p.terminal);
          if (p.type) methodSet.add(p.type);
        });
      }
    });

    const stripInternal = req.user?.role === 'employee';
    const sanitizedRecords = records.map((r) => {
      const obj = { ...r, id: r._id?.toString() || r.id };
      if (stripInternal) delete obj.internalRemarks;
      return obj;
    });

    return res.status(200).json({
      success: true,
      companyId,
      date: rawDate,
      enableManualAttendance,
      isClosed: Boolean(closedPeriod),
      closedPeriodLabel: closedPeriod?.periodName || closedPeriod?.monthCode || '',
      employees: enrichedEmployees,
      clients: clients.map((c) => c.clientName || c.name || c.companyName).filter(Boolean),
      locations: Array.from(locationSet).sort(),
      costCenters: Array.from(costCenterSet).sort(),
      departments: Array.from(deptSet).sort(),
      terminals: Array.from(terminalSet).sort(),
      punchMethods: Array.from(methodSet),
      shifts,
      holidays: holidayMasters,
      approvedLeaves,
      records: sanitizedRecords,
    });
  } catch (error) {
    console.error('Error fetching daily attendance context:', error);
    return res.status(500).json({ success: false, message: 'Failed to load daily attendance data.', error: error.message });
  }
};

/**
 * @desc    Insert a time punch into MongoDB for an employee on a specific date
 * @route   POST /api/attendance/daily/punch
 * @access  Private (Admin)
 */
export const insertDailyPunch = async (req, res) => {
  try {
    const adminEmail = req.user?.email?.toLowerCase() || 'admin@company.com';
    const companyId = req.headers['x-company-id'] || req.body.companyId || req.user?.companyId;
    const { employeeId, date, time, method = 'Manual', terminal = 'Manual Entry', direction = '', remarks = '' } = req.body;

    if (!companyId || !employeeId || !date || !time) {
      return res.status(400).json({ success: false, message: 'companyId, employeeId, date, and time are required.' });
    }

    const dateStr = String(date).slice(0, 10);
    if (await rejectIfPeriodClosed({ companyId, date: dateStr }, res, 'insert attendance punch')) {
      return;
    }

    const empRegex = new RegExp(`^${escapeRegex(String(employeeId).trim())}$`, 'i');
    const emp = await Employee.findOne({
      companyId,
      $or: [{ employeeId: empRegex }, { employeeCode: empRegex }, ...(mongoose.isValidObjectId(employeeId) ? [{ _id: employeeId }] : [])],
    }).lean();

    if (!emp) {
      return res.status(404).json({ success: false, message: `Employee "${employeeId}" not found in active company.` });
    }

    const canonicalEmpId = emp.employeeId || emp.employeeCode;
    const [existingRec, shifts] = await Promise.all([
      Attendance.findOne({ companyId, employeeId: canonicalEmpId, date: dateStr }).lean(),
      Shift.find({ companyId, status: { $ne: 'inactive' } }).lean(),
    ]);

    const shiftObj = shifts.find((s) => s.name && emp.shift && s.name.toLowerCase() === emp.shift.toLowerCase()) || shifts[0] || null;
    const shiftStart = existingRec?.shiftTiming?.split('-')[0]?.trim() || shiftObj?.startTime || '09:00 AM';
    const gracePeriod = shiftObj?.gracePeriod ?? 15;

    const existingPunches = existingRec && Array.isArray(existingRec.punches) && existingRec.punches.length > 0
      ? existingRec.punches
      : [
          ...(existingRec?.checkIn ? [{ time: existingRec.checkIn, type: existingRec.punchMethod || 'Biometric', direction: 'Check-In', terminal: existingRec.deviceName || '' }] : []),
          ...(existingRec?.checkOut ? [{ time: existingRec.checkOut, type: existingRec.punchMethod || 'Biometric', direction: 'Check-Out', terminal: existingRec.deviceName || '' }] : []),
        ];

    const updatedPunches = [
      ...existingPunches,
      { time, type: method, direction, terminal, note: remarks },
    ];

    const metrics = sortAndComputePunchMetrics(updatedPunches, shiftStart, gracePeriod);
    const empName = emp.name || emp.employeeName || canonicalEmpId;
    const initials = empName.split(' ').filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase() || 'EM';

    const saved = await Attendance.findOneAndUpdate(
      { companyId, employeeId: canonicalEmpId, date: dateStr },
      {
        $set: {
          companyId,
          adminEmail,
          employeeId: canonicalEmpId,
          employeeName: empName,
          initials,
          clientId: emp.clientId || '',
          clientName: emp.clientName || emp.companyName || '',
          companyName: emp.clientName || emp.companyName || '',
          site: emp.site || emp.siteLocation || emp.workLocation || 'Main Site',
          department: emp.department || 'Operations',
          date: dateStr,
          month: dateStr.slice(0, 7),
          year: Number(dateStr.slice(0, 4)),
          punches: metrics.punches,
          checkIn: metrics.checkIn,
          checkOut: metrics.checkOut,
          workingHours: metrics.workingHours,
          lateMinutes: metrics.lateMinutes,
          status: metrics.status,
          present: metrics.present,
          absent: 0,
          totalPaidDays: metrics.totalPaidDays,
          workingDays: 1,
          strikes: metrics.strikes,
          punchMethod: method,
          deviceName: terminal,
          shiftName: existingRec?.shiftName || shiftObj?.name || emp.shift || 'Morning Shift',
          shiftTiming: existingRec?.shiftTiming || (shiftObj ? `${shiftObj.startTime} - ${shiftObj.endTime}` : ''),
          systemRemarks: remarks ? String(remarks).trim() : (existingRec?.systemRemarks || ''),
          remarks: remarks ? String(remarks).trim() : (existingRec?.remarks || ''),
          isManual: true,
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    return res.status(200).json({
      success: true,
      message: `Punch added for ${empName} (${dateStr}).`,
      record: saved.toJSON(),
    });
  } catch (error) {
    console.error('Error inserting daily punch:', error);
    return res.status(500).json({ success: false, message: 'Failed to insert attendance punch.', error: error.message });
  }
};

/**
 * @desc    Delete a single time punch from an employee's Attendance record in MongoDB
 * @route   DELETE /api/attendance/daily/punch
 * @access  Private (Admin)
 */
export const deleteDailyPunch = async (req, res) => {
  try {
    const companyId = req.headers['x-company-id'] || req.query.companyId || req.body.companyId || req.user?.companyId;
    const { employeeId, date, punchIndex, punchId } = req.body || req.query;

    if (!companyId || !employeeId || !date) {
      return res.status(400).json({ success: false, message: 'companyId, employeeId and date are required.' });
    }

    const dateStr = String(date).slice(0, 10);
    if (await rejectIfPeriodClosed({ companyId, date: dateStr }, res, 'delete attendance punch')) {
      return;
    }

    const empRegex = new RegExp(`^${escapeRegex(String(employeeId).trim())}$`, 'i');
    const existingRec = await Attendance.findOne({ companyId, employeeId: empRegex, date: dateStr });
    if (!existingRec) {
      return res.status(404).json({ success: false, message: 'Attendance record not found.' });
    }

    const existingPunches = Array.isArray(existingRec.punches) && existingRec.punches.length > 0
      ? existingRec.punches
      : [
          ...(existingRec.checkIn ? [{ time: existingRec.checkIn, type: existingRec.punchMethod || 'Biometric', direction: 'Check-In' }] : []),
          ...(existingRec.checkOut ? [{ time: existingRec.checkOut, type: existingRec.punchMethod || 'Biometric', direction: 'Check-Out' }] : []),
        ];

    const filteredPunches = existingPunches.filter((p, idx) => {
      if (punchId && p._id && String(p._id) === String(punchId)) return false;
      if (punchIndex !== undefined && idx === Number(punchIndex)) return false;
      return true;
    });

    const shiftStart = existingRec.shiftTiming?.split('-')[0]?.trim() || '09:00 AM';
    const metrics = sortAndComputePunchMetrics(filteredPunches, shiftStart, 15);

    existingRec.punches = metrics.punches;
    existingRec.checkIn = metrics.checkIn;
    existingRec.checkOut = metrics.checkOut;
    existingRec.workingHours = metrics.workingHours;
    existingRec.lateMinutes = metrics.lateMinutes;
    existingRec.status = metrics.status;
    existingRec.present = metrics.present;
    existingRec.absent = metrics.punches.length === 0 ? 1 : 0;
    existingRec.totalPaidDays = metrics.totalPaidDays;
    existingRec.strikes = metrics.strikes;
    existingRec.isManual = true;
    await existingRec.save();

    return res.status(200).json({
      success: true,
      message: 'Punch deleted and attendance recalculated in database.',
      record: existingRec.toJSON(),
    });
  } catch (error) {
    console.error('Error deleting daily punch:', error);
    return res.status(500).json({ success: false, message: 'Failed to delete punch.', error: error.message });
  }
};

/**
 * @desc    Bulk upload daily Check-In / Check-Out punches from Excel into MongoDB
 * @route   POST /api/attendance/daily/bulk-upload
 * @access  Private (Admin)
 */
export const uploadDailyPunchesExcel = async (req, res) => {
  try {
    const adminEmail = req.user?.email?.toLowerCase() || 'admin@company.com';
    const companyId = req.headers['x-company-id'] || req.body.companyId || req.user?.companyId;
    const { rows = [], defaultDate } = req.body;

    if (!companyId) {
      return res.status(400).json({ success: false, message: 'companyId is required.' });
    }
    if (!Array.isArray(rows) || rows.length === 0) {
      return res.status(400).json({ success: false, message: 'No daily punch rows provided.' });
    }

    const [employees, shifts] = await Promise.all([
      Employee.find({ companyId }).lean(),
      Shift.find({ companyId, status: { $ne: 'inactive' } }).lean(),
    ]);

    const empMap = new Map();
    employees.forEach((e) => {
      if (e.employeeId) empMap.set(String(e.employeeId).replace(/[-_ ]/g, '').toLowerCase(), e);
      if (e.employeeCode) empMap.set(String(e.employeeCode).replace(/[-_ ]/g, '').toLowerCase(), e);
    });

    const dateSet = new Set();
    rows.forEach((r) => {
      const d = String(r.date || defaultDate || '').slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(d)) dateSet.add(d);
    });
    for (const d of dateSet) {
      if (await rejectIfPeriodClosed({ companyId, date: d }, res, 'upload daily attendance punches')) {
        return;
      }
    }

    let importedCount = 0;
    for (const r of rows) {
      const rawId = String(r.employeeId || '').trim();
      const dateStr = String(r.date || defaultDate || '').slice(0, 10);
      if (!rawId || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) continue;

      const emp = empMap.get(rawId.replace(/[-_ ]/g, '').toLowerCase());
      if (!emp) continue;

      const canonicalEmpId = emp.employeeId || emp.employeeCode;
      const empName = emp.name || emp.employeeName || canonicalEmpId;
      const method = String(r.method || 'Manual').trim();
      const terminal = String(r.terminal || 'Excel Import').trim();

      const punches = [];
      if (r.checkIn) punches.push({ time: r.checkIn, type: method, direction: 'Check-In', terminal });
      if (r.checkOut) punches.push({ time: r.checkOut, type: method, direction: 'Check-Out', terminal });
      if (punches.length === 0) continue;

      const shiftObj = shifts.find((s) => s.name && emp.shift && s.name.toLowerCase() === emp.shift.toLowerCase()) || shifts[0] || null;
      const metrics = sortAndComputePunchMetrics(punches, shiftObj?.startTime || '09:00 AM', shiftObj?.gracePeriod ?? 15);
      const initials = empName.split(' ').filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase() || 'EM';

      await Attendance.findOneAndUpdate(
        { companyId, employeeId: canonicalEmpId, date: dateStr },
        {
          $set: {
            companyId,
            adminEmail,
            employeeId: canonicalEmpId,
            employeeName: empName,
            initials,
            clientId: emp.clientId || '',
            clientName: emp.clientName || emp.companyName || '',
            companyName: emp.clientName || emp.companyName || '',
            site: emp.site || emp.siteLocation || emp.workLocation || 'Main Site',
            department: emp.department || 'Operations',
            date: dateStr,
            month: dateStr.slice(0, 7),
            year: Number(dateStr.slice(0, 4)),
            punches: metrics.punches,
            checkIn: metrics.checkIn,
            checkOut: metrics.checkOut,
            workingHours: metrics.workingHours,
            lateMinutes: metrics.lateMinutes,
            status: metrics.status,
            present: metrics.present,
            absent: 0,
            totalPaidDays: metrics.totalPaidDays,
            workingDays: 1,
            strikes: metrics.strikes,
            punchMethod: method,
            deviceName: terminal,
            shiftName: shiftObj?.name || emp.shift || 'Morning Shift',
            shiftTiming: shiftObj ? `${shiftObj.startTime} - ${shiftObj.endTime}` : '',
            isManual: true,
          },
        },
        { upsert: true, setDefaultsOnInsert: true }
      );
      importedCount += 1;
    }

    return res.status(200).json({
      success: true,
      importedCount,
      message: `Successfully uploaded punches for ${importedCount} record(s) into MongoDB.`,
    });
  } catch (error) {
    console.error('Error uploading daily punches Excel:', error);
    return res.status(500).json({ success: false, message: 'Failed to import daily punches.', error: error.message });
  }
};


import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  AlertTriangle,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Fingerprint,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X
} from 'lucide-react';
import * as XLSX from 'xlsx';
import Toast from '../common/Toast';
import { useCompany } from '../../context/CompanyContext';
import attendanceService from '../../services/attendanceService';
import styles from './WeeklyAttendanceView.module.css';

const PAGE_SIZE = 10;

const ATTENDANCE_TYPES = [
  { value: 'present', label: 'Present (P)' },
  { value: 'absent', label: 'Absent (A)' },
  { value: 'late', label: 'Late (L)' },
  { value: 'holiday', label: 'Holiday (H)' },
  { value: 'weekOff', label: 'Week Off (W)' },
  { value: 'compOff', label: 'Comp Off (CO)' },
  { value: 'onLeave', label: 'Leave' }
];

const PUNCH_TYPES = ['Biometric', 'QR', 'Remote', 'Face', 'Manual'];

const getMondayOfWeek = (isoDate) => {
  const [y, m, day] = String(isoDate).split('-').map(Number);
  const d = new Date(y, m - 1, day);
  const wd = d.getDay();
  const diff = wd === 0 ? -6 : 1 - wd;
  d.setDate(d.getDate() + diff);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const shiftIsoDate = (isoDate, delta) => {
  const [y, m, day] = String(isoDate || '').split('-').map(Number);
  if (!y || !m || !day) return isoDate;
  const d = new Date(y, m - 1, day + delta);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const formatShortDay = (isoDate) => {
  const [y, m, day] = String(isoDate).split('-').map(Number);
  const d = new Date(y, m - 1, day);
  const dayNum = String(d.getDate()).padStart(2, '0');
  const mon = d.toLocaleString('en-US', { month: 'short' });
  return `${dayNum} ${mon}`;
};

const formatWeekdayShort = (isoDate) => {
  const [y, m, day] = String(isoDate).split('-').map(Number);
  const d = new Date(y, m - 1, day);
  return d.toLocaleString('en-US', { weekday: 'short' }).toUpperCase();
};

const mapRecordStatusToCode = (rec) => {
  const s = String(rec?.status || '').toLowerCase();
  if (rec?.isHalfDay || s === 'halfday' || s === 'half-day' || s === 'half day') return 'HD';
  if (s === 'present') return 'P';
  if (s === 'late') return 'L';
  if (s === 'holiday') return 'H';
  if (s === 'weekoff' || s === 'week-off' || s === 'week off') return 'W';
  if (s === 'compoff' || s === 'comp-off') return 'CO';
  if (s === 'onleave' || s === 'on-leave' || s === 'on_leave' || s === 'leave') {
    const lc = String(rec?.leaveCode || '').toUpperCase();
    if (lc) return lc;
    if (Number(rec?.co) > 0) return 'CO';
    if (Number(rec?.cl) > 0) return 'CL';
    if (Number(rec?.el) > 0) return 'EL';
    if (Number(rec?.sl) > 0) return 'SL';
    return 'UL';
  }
  if (s === 'cl') return 'CL';
  if (s === 'el') return 'EL';
  if (s === 'sl') return 'SL';
  if (s === 'co') return 'CO';
  if (s === 'ul' || s === 'lwp' || s === 'unpaid-leave') return 'UL';
  if (s === 'absent') return 'A';
  if (rec?.checkIn || rec?.inTime) return 'P';
  return 'A';
};

const getRecordAttendanceType = (rec, fallbackCode) => {
  if (!rec) {
    if (fallbackCode === 'W') return 'weekOff';
    if (fallbackCode === 'H') return 'holiday';
    if (fallbackCode === 'A') return 'absent';
    return 'present';
  }
  const s = String(rec.status || '').toLowerCase();
  if (s === 'holiday') return 'holiday';
  if (s === 'weekoff' || s === 'week-off') return 'weekOff';
  if (s === 'late') return 'late';
  if (s === 'absent') return 'absent';
  if (s === 'onleave' || s === 'leave' || rec.leaveCode || Number(rec.cl || rec.sl || rec.el || rec.co || rec.lwp) > 0) {
    if (String(rec.leaveCode || '').toUpperCase() === 'CO' || Number(rec.co) === 1) return 'compOff';
    return 'onLeave';
  }
  return 'present';
};

const calcHoursDecimal = (inT, outT) => {
  if (!inT || !outT) return 0;
  const toMin = (t) => {
    const clean = String(t).trim();
    const ampm = clean.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)$/i);
    if (ampm) {
      let hh = parseInt(ampm[1], 10);
      const mm = parseInt(ampm[2], 10);
      const mer = ampm[3].toUpperCase();
      if (mer === 'PM' && hh < 12) hh += 12;
      if (mer === 'AM' && hh === 12) hh = 0;
      return hh * 60 + mm;
    }
    const p = clean.split(':');
    return (parseInt(p[0], 10) || 0) * 60 + (parseInt(p[1], 10) || 0);
  };
  return Math.max(0, (toMin(outT) - toMin(inT)) / 60);
};

export default function WeeklyAttendanceView() {
  const location = useLocation();
  const isUserView = location.pathname.startsWith('/user');
  const { activeCompany } = useCompany();
  const companyId = activeCompany?.companyId || activeCompany?.id || activeCompany?._id || '';

  const [ctxData, setCtxData] = useState({
    employees: [],
    clients: [],
    departments: [],
    terminals: [],
    punchMethods: ['Biometric', 'QR', 'Remote', 'Face', 'Manual'],
    shifts: [],
    leaveTypes: [],
    leaveBalances: {},
    holidays: [],
    approvedLeaves: [],
    records: [],
    isClosed: false,
    closedPeriodLabel: '',
    enableManualAttendance: false
  });
  const [loading, setLoading] = useState(true);

  const [weekStart, setWeekStart] = useState(() =>
    getMondayOfWeek(new Date().toISOString().slice(0, 10))
  );
  const [clientFilter, setClientFilter] = useState('all');
  const [deptFilter, setDeptFilter] = useState('all');
  const [terminalFilter, setTerminalFilter] = useState('all');
  const [methodFilter, setMethodFilter] = useState('all');
  const [radioFilter, setRadioFilter] = useState('all');
  const [empFilter, setEmpFilter] = useState('all');
  const [appliedEmpFilter, setAppliedEmpFilter] = useState('all');

  const [page, setPage] = useState(1);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const optionsRef = useRef(null);

  const [dayModal, setDayModal] = useState(null);
  const [dayModalError, setDayModalError] = useState('');
  const [newPunchTime, setNewPunchTime] = useState('');
  const [newPunchType, setNewPunchType] = useState('Biometric');
  const [isSavingDay, setIsSavingDay] = useState(false);
  const [toast, setToast] = useState({ show: false, message: '', type: 'success' });

  useEffect(() => {
    const handleOutside = (e) => {
      if (optionsRef.current && !optionsRef.current.contains(e.target)) {
        setOptionsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const weekDays = useMemo(
    () => Array.from({ length: 7 }, (_, i) => shiftIsoDate(weekStart, i)),
    [weekStart]
  );

  const weekEnd = weekDays[6];

  const loadData = useCallback(async () => {
    if (!companyId) {
      setCtxData({
        employees: [],
        clients: [],
        departments: [],
        terminals: [],
        punchMethods: ['Biometric', 'QR', 'Remote', 'Face', 'Manual'],
        shifts: [],
        leaveTypes: [],
        leaveBalances: {},
        holidays: [],
        approvedLeaves: [],
        records: [],
        isClosed: false,
        closedPeriodLabel: '',
        enableManualAttendance: false
      });
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await attendanceService.getWeeklyAttendanceContext(companyId, weekStart, weekEnd);
      setCtxData({
        employees: Array.isArray(data?.employees) ? data.employees : [],
        clients: Array.isArray(data?.clients) ? data.clients : [],
        departments: Array.isArray(data?.departments) ? data.departments : [],
        terminals: Array.isArray(data?.terminals) ? data.terminals : [],
        punchMethods: Array.isArray(data?.punchMethods) ? data.punchMethods : ['Biometric', 'QR', 'Remote', 'Face', 'Manual'],
        shifts: Array.isArray(data?.shifts) ? data.shifts : [],
        leaveTypes: Array.isArray(data?.leaveTypes) ? data.leaveTypes : [],
        leaveBalances: data?.leaveBalances || {},
        holidays: Array.isArray(data?.holidays) ? data.holidays : [],
        approvedLeaves: Array.isArray(data?.approvedLeaves) ? data.approvedLeaves : [],
        records: Array.isArray(data?.records) ? data.records : [],
        isClosed: Boolean(data?.isClosed),
        closedPeriodLabel: data?.closedPeriodLabel || '',
        enableManualAttendance: Boolean(data?.enableManualAttendance)
      });
    } catch (err) {
      setToast({ show: true, message: err?.message || 'Failed to load weekly attendance.', type: 'error' });
    } finally {
      setLoading(false);
    }
  }, [companyId, weekStart, weekEnd]);

  // Reset company-scoped filters and state on company switch
  useEffect(() => {
    setClientFilter('all');
    setDeptFilter('all');
    setTerminalFilter('all');
    setMethodFilter('all');
    setRadioFilter('all');
    setEmpFilter('all');
    setAppliedEmpFilter('all');
    setDayModal(null);
    loadData();
  }, [companyId, loadData]);

  const leaveCodeOptions = useMemo(() => {
    const base = [
      { code: 'CL', label: 'Casual Leave (CL)', paid: true },
      { code: 'SL', label: 'Sick Leave (SL)', paid: true },
      { code: 'EL', label: 'Earned Leave (EL)', paid: true },
      { code: 'CO', label: 'Comp Off (CO)', paid: true },
      { code: 'UL', label: 'Unpaid Leave (UL / LWP)', paid: false }
    ];
    const seen = new Set(base.map((b) => b.code));
    (ctxData.leaveTypes || []).forEach((lt) => {
      const code = String(lt.code || '').toUpperCase();
      if (code && !seen.has(code)) {
        seen.add(code);
        base.push({
          code,
          label: `${lt.name || code} (${code})`,
          paid: lt.category !== 'Unpaid'
        });
      }
    });
    return base;
  }, [ctxData.leaveTypes]);

  const holidayDateMap = useMemo(() => {
    const map = new Map();
    (ctxData.holidays || []).forEach((h) => {
      if (h?.date) map.set(String(h.date).slice(0, 10), h.name || 'Holiday');
    });
    return map;
  }, [ctxData.holidays]);

  const weeklyRows = useMemo(() => {
    const todayIso = new Date().toISOString().slice(0, 10);

    return (ctxData.employees || []).map((emp) => {
      const code = emp.code || emp.employeeId;
      const empId = emp.employeeId || code;

      const empRecs = (ctxData.records || []).filter((r) => {
        const rCode = String(r.employeeCode || r.employeeId || '').toLowerCase();
        const rName = String(r.employeeName || '').toLowerCase();
        return (
          rCode === String(empId).toLowerCase() ||
          rCode === String(code).toLowerCase() ||
          rName === String(emp.name || '').toLowerCase()
        );
      });

      const approvedLeaveMap = new Map();
      (ctxData.approvedLeaves || []).forEach((lv) => {
        const lid = String(lv.employeeId || '').toLowerCase();
        if (lid !== String(empId).toLowerCase() && lid !== String(code).toLowerCase()) return;
        const sIso = String(lv.fromDate || '').slice(0, 10);
        const eIso = String(lv.toDate || sIso).slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(sIso)) return;
        const cur = new Date(`${sIso}T00:00:00Z`);
        const end = new Date(`${eIso}T00:00:00Z`);
        while (cur <= end) {
          approvedLeaveMap.set(cur.toISOString().slice(0, 10), String(lv.leaveCode || 'CL').toUpperCase());
          cur.setUTCDate(cur.getUTCDate() + 1);
        }
      });

      const summary = { P: 0, L: 0, A: 0, W: 0 };
      let totalHrs = 0;

      const days = weekDays.map((iso) => {
        const [y, m, d] = iso.split('-').map(Number);
        const weekday = new Date(y, m - 1, d).getDay();
        const rec = empRecs.find((r) => String(r.date || '').slice(0, 10) === iso) || null;

        let statusCode = '';
        let timeLabel = '';
        let hasPunch = false;

        if (rec) {
          statusCode = mapRecordStatusToCode(rec);
          const firstPunch = Array.isArray(rec.punches) && rec.punches.length > 0 ? rec.punches[0].time : '';
          const lastPunch = Array.isArray(rec.punches) && rec.punches.length > 1 ? rec.punches[rec.punches.length - 1].time : '';
          const inT = rec.checkIn || rec.inTime || firstPunch || '';
          const outT = rec.checkOut || rec.outTime || lastPunch || '';
          hasPunch = Boolean((Array.isArray(rec.punches) && rec.punches.length > 0) || inT || outT);
          if (inT && outT) timeLabel = `${String(inT).slice(0, 5)} - ${String(outT).slice(0, 5)}`;
          else if (inT) timeLabel = String(inT).slice(0, 5);
          totalHrs += calcHoursDecimal(inT, outT);
        } else if (approvedLeaveMap.has(iso)) {
          statusCode = approvedLeaveMap.get(iso);
        } else if (holidayDateMap.has(iso)) {
          statusCode = 'H';
        } else if (weekday === 0) {
          statusCode = 'W';
        } else if (iso <= todayIso) {
          statusCode = 'A';
        }

        if (statusCode === 'P') summary.P += 1;
        else if (statusCode === 'L') summary.L += 1;
        else if (statusCode === 'A') summary.A += 1;
        else if (statusCode === 'W') summary.W += 1;

        return {
          iso,
          statusCode,
          timeLabel,
          hasPunch,
          rec,
          deviceName: rec?.deviceName || '',
          method: rec?.punchMethod || rec?.method || ''
        };
      });

      return {
        id: emp.id || code,
        employeeId: empId,
        code,
        name: emp.name,
        department: emp.department || 'Operations',
        client: emp.clientName || '',
        shiftName: emp.shiftName || '',
        shiftTiming: emp.shiftTiming || '',
        days,
        summary,
        totalHrs: totalHrs.toFixed(1)
      };
    });
  }, [ctxData.employees, ctxData.records, ctxData.approvedLeaves, holidayDateMap, weekDays]);

  const filteredRows = useMemo(() => {
    return weeklyRows.filter((row) => {
      if (clientFilter !== 'all' && row.client !== clientFilter) return false;
      if (deptFilter !== 'all' && row.department !== deptFilter) return false;
      if (terminalFilter !== 'all' && !row.days.some((d) => d.deviceName === terminalFilter)) {
        return false;
      }
      if (methodFilter !== 'all' && !row.days.some((d) => d.method === methodFilter)) {
        return false;
      }
      if (radioFilter === 'late' && row.summary.L === 0) return false;
      if (radioFilter === 'absent' && row.summary.A === 0) return false;
      if (radioFilter === 'no_punches' && row.days.some((d) => d.hasPunch)) return false;
      if (appliedEmpFilter !== 'all' && row.code !== appliedEmpFilter) return false;
      return true;
    });
  }, [
    weeklyRows,
    clientFilter,
    deptFilter,
    terminalFilter,
    methodFilter,
    radioFilter,
    appliedEmpFilter
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const paginatedRows = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filteredRows.slice(start, start + PAGE_SIZE);
  }, [filteredRows, page]);

  useEffect(() => {
    setPage(1);
  }, [clientFilter, deptFilter, terminalFilter, methodFilter, radioFilter, appliedEmpFilter, weekStart]);

  const getCellClass = (code) => {
    if (code === 'P') return styles.cellPresent;
    if (code === 'A') return styles.cellAbsent;
    if (code === 'W') return styles.cellWeekOff;
    if (code === 'L') return styles.cellLate;
    if (code === 'HD') return styles.cellHalf;
    if (code === 'H') return styles.cellHoliday;
    if (['UL', 'CL', 'EL', 'SL', 'CO'].includes(code)) return styles.cellLeave;
    return '';
  };

  const openDayUpdateModal = (row, day) => {
    const rec = day.rec;
    const basePunches =
      rec && Array.isArray(rec.punches) && rec.punches.length > 0
        ? rec.punches
        : rec?.checkIn || rec?.checkOut
        ? [
            ...(rec.checkIn ? [{ time: rec.checkIn, type: rec.punchMethod || 'Biometric' }] : []),
            ...(rec.checkOut ? [{ time: rec.checkOut, type: rec.punchMethod || 'Biometric' }] : [])
          ]
        : [];

    const otTotalMins =
      rec?.overtimeMinutes !== undefined && Number(rec.overtimeMinutes) > 0
        ? Number(rec.overtimeMinutes)
        : Math.round((Number(rec?.overtimeHours) || 0) * 60);

    setDayModalError('');
    setNewPunchTime('');
    setNewPunchType('Biometric');
    setDayModal({
      emp: row,
      iso: day.iso,
      attendanceType: getRecordAttendanceType(rec, day.statusCode),
      leaveCode: rec?.leaveCode || (['CL', 'SL', 'EL', 'CO', 'UL'].includes(day.statusCode) ? day.statusCode : 'CL'),
      isHalfDay: Boolean(rec?.isHalfDay || day.statusCode === 'HD'),
      firstHalfStatus: rec?.firstHalfStatus || 'present',
      firstHalfLeaveCode: rec?.firstHalfLeaveCode || 'CL',
      secondHalfStatus: rec?.secondHalfStatus || 'absent',
      secondHalfLeaveCode: rec?.secondHalfLeaveCode || 'CL',
      checkBalance: true,
      shiftName: rec?.shiftName || row.shiftName || '',
      shiftTiming: rec?.shiftTiming || row.shiftTiming || '',
      punches: basePunches,
      strikes: Array.isArray(rec?.strikes)
        ? rec.strikes
        : Number(rec?.lateMinutes || 0) > 0
        ? [`Late Coming (${rec.lateMinutes} mins)`]
        : [],
      otHours: Math.floor(otTotalMins / 60),
      otMins: otTotalMins % 60,
      systemRemarks: rec?.systemRemarks || rec?.remarks || (holidayDateMap.has(day.iso) ? holidayDateMap.get(day.iso) : ''),
      internalRemarks: rec?.internalRemarks || ''
    });
  };

  const handleAddPunchInModal = () => {
    if (!newPunchTime.trim() || !dayModal) return;
    setDayModal((prev) => ({
      ...prev,
      punches: [...(prev.punches || []), { time: newPunchTime.trim(), type: newPunchType }]
    }));
    setNewPunchTime('');
  };

  const handleSaveDay = async (e) => {
    e.preventDefault();
    if (!dayModal || isSavingDay) return;
    if (ctxData.isClosed) {
      setDayModalError(`Period ${ctxData.closedPeriodLabel || 'for this week'} is Closed. Open it in Payroll > Periods before editing.`);
      return;
    }

    setIsSavingDay(true);
    setDayModalError('');
    try {
      const otMinutes = (Number(dayModal.otHours) || 0) * 60 + (Number(dayModal.otMins) || 0);
      const res = await attendanceService.saveMonthlyDayAttendance(companyId, {
        employeeId: dayModal.emp.employeeId || dayModal.emp.code,
        date: dayModal.iso,
        attendanceType: dayModal.attendanceType,
        leaveCode: dayModal.attendanceType === 'compOff' ? 'CO' : dayModal.leaveCode,
        isHalfDay: dayModal.isHalfDay,
        firstHalfStatus: dayModal.firstHalfStatus,
        firstHalfLeaveCode: dayModal.firstHalfLeaveCode,
        secondHalfStatus: dayModal.secondHalfStatus,
        secondHalfLeaveCode: dayModal.secondHalfLeaveCode,
        checkBalance: dayModal.checkBalance,
        punches: dayModal.punches,
        shiftName: dayModal.shiftName,
        shiftTiming: dayModal.shiftTiming,
        overtimeMinutes: otMinutes,
        systemRemarks: dayModal.systemRemarks,
        internalRemarks: dayModal.internalRemarks,
        strikes: dayModal.strikes
      });

      setDayModal(null);
      setToast({
        show: true,
        message: res?.message || `Updated ${dayModal.emp.name} (${formatShortDay(dayModal.iso)}) in database.`,
        type: 'success'
      });
      await loadData();
    } catch (err) {
      setDayModalError(err?.message || 'Failed to save attendance details.');
    } finally {
      setIsSavingDay(false);
    }
  };

  const handleExportExcel = () => {
    const exportRows = filteredRows.map((row, idx) => {
      const obj = {
        SN: idx + 1,
        'Employee ID': row.code,
        'Employee Name': row.name,
        Department: row.department,
        Client: row.client || '—'
      };
      row.days.forEach((d) => {
        obj[`${formatWeekdayShort(d.iso)} ${formatShortDay(d.iso)}`] = d.statusCode || '—';
      });
      obj['Present'] = row.summary.P;
      obj['Late'] = row.summary.L;
      obj['Absent'] = row.summary.A;
      obj['Total Hours'] = row.totalHrs;
      return obj;
    });
    const ws = XLSX.utils.json_to_sheet(exportRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Weekly Attendance');
    XLSX.writeFile(wb, `Weekly_Attendance_${weekStart}_to_${weekEnd}.xlsx`);
    setOptionsOpen(false);
    setToast({ show: true, message: 'Weekly Attendance report downloaded.', type: 'success' });
  };

  const activeDayEmpBalances = useMemo(() => {
    if (!dayModal?.emp) return {};
    const key = dayModal.emp.employeeId || dayModal.emp.code;
    return ctxData.leaveBalances[key] || ctxData.leaveBalances[dayModal.emp.code] || {};
  }, [dayModal, ctxData.leaveBalances]);

  const showLeaveInModal =
    dayModal &&
    (dayModal.isHalfDay
      ? dayModal.firstHalfStatus === 'onLeave' || dayModal.secondHalfStatus === 'onLeave'
      : dayModal.attendanceType === 'onLeave' || dayModal.attendanceType === 'compOff');

  return (
    <div className={styles.container}>
      {toast.show && (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast((prev) => ({ ...prev, show: false }))}
        />
      )}

      <header className={styles.pageHeader}>
        <div>
          <nav className={styles.breadcrumb} aria-label="Breadcrumb">
            <Link to={isUserView ? '/user/dashboard' : '/admin/dashboard'}>Home</Link>
            <span>/</span>
            <span>Workforce</span>
            <span>/</span>
            <span className={styles.activeBreadcrumb}>Weekly Attendance</span>
          </nav>
          <h1 className={styles.pageTitle}>
            <Fingerprint size={18} />
            <span>Weekly Attendance</span>
            {ctxData.isClosed && (
              <span
                style={{
                  fontSize: '11px',
                  fontWeight: 600,
                  padding: '2px 8px',
                  borderRadius: '999px',
                  background: '#fee2e2',
                  color: '#991b1b',
                  marginLeft: '8px'
                }}
              >
                Period Closed
              </span>
            )}
          </h1>
          <p className={styles.pageSubtitle}>
            View or edit weekly attendance and time punches across a 7-day range.
          </p>
        </div>

        <div className={styles.optionsWrap} ref={optionsRef}>
          <button
            type="button"
            className={styles.optionsBtn}
            onClick={() => setOptionsOpen((o) => !o)}
          >
            <span>Options</span>
            <ChevronDown size={13} />
          </button>
          {optionsOpen && (
            <div className={styles.optionsMenu}>
              <button type="button" className={styles.optionsMenuItem} onClick={handleExportExcel}>
                <Download size={14} />
                <span>Download</span>
              </button>
              <button
                type="button"
                className={styles.optionsMenuItem}
                onClick={() => {
                  setOptionsOpen(false);
                  loadData();
                }}
              >
                <RefreshCw size={14} />
                <span>Refresh</span>
              </button>
            </div>
          )}
        </div>
      </header>

      {ctxData.enableManualAttendance && (
        <div
          style={{
            background: '#eff6ff',
            border: '1px solid #bfdbfe',
            borderRadius: '8px',
            padding: '10px 14px',
            fontSize: '12.5px',
            color: '#1e3a8a'
          }}
        >
          <strong>Manual Attendance Mode Active:</strong> Monthly summary mode is enabled in Attendance Settings. Monthly payroll calculates from{' '}
          <Link to="/admin/attendance" style={{ fontWeight: 700, color: '#1d4ed8' }}>
            Attendance &gt; Manual Attendance
          </Link>
          .
        </div>
      )}

      {/* Dynamic Company-Isolated Dropdown Filters */}
      <div className={styles.dropdownsRow}>
        <div className={styles.filterField}>
          <label>Client</label>
          <select
            className={styles.filterSelect}
            value={clientFilter}
            onChange={(e) => setClientFilter(e.target.value)}
          >
            <option value="all">All Clients</option>
            {(ctxData.clients || []).map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </div>

        <div className={styles.filterField}>
          <label>Department</label>
          <select
            className={styles.filterSelect}
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
          >
            <option value="all">All Departments</option>
            {(ctxData.departments || []).map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>

        <div className={styles.filterField}>
          <label>Biometric Terminal</label>
          <select
            className={styles.filterSelect}
            value={terminalFilter}
            onChange={(e) => setTerminalFilter(e.target.value)}
          >
            <option value="all">All Terminals</option>
            {(ctxData.terminals || []).map((dev) => (
              <option key={dev} value={dev}>
                {dev}
              </option>
            ))}
          </select>
        </div>

        <div className={styles.filterField}>
          <label>Punch Method</label>
          <select
            className={styles.filterSelect}
            value={methodFilter}
            onChange={(e) => setMethodFilter(e.target.value)}
          >
            <option value="all">All Methods</option>
            {(ctxData.punchMethods || []).map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Radio Filters */}
      <div className={styles.radioRow}>
        {[
          { key: 'all', label: 'Show All' },
          { key: 'late', label: 'Late Coming Only' },
          { key: 'absent', label: 'Absent Only' },
          { key: 'no_punches', label: 'No Punches' }
        ].map((opt) => (
          <label key={opt.key} className={styles.radioLabel}>
            <input
              type="radio"
              name="weeklyAttendanceFilter"
              checked={radioFilter === opt.key}
              onChange={() => setRadioFilter(opt.key)}
            />
            <span>{opt.label}</span>
          </label>
        ))}
      </div>

      {/* Week Stepper + Employee Dropdown + View */}
      <div className={styles.controlsRow}>
        <div className={styles.stepperGroup}>
          <button
            type="button"
            className={styles.stepperBtn}
            onClick={() => setWeekStart((w) => shiftIsoDate(w, -7))}
            title="Previous Week"
          >
            <ChevronLeft size={15} />
          </button>
          <span className={styles.rangeLabel}>
            {formatShortDay(weekStart)} – {formatShortDay(weekEnd)}
          </span>
          <button
            type="button"
            className={styles.stepperBtn}
            onClick={() => setWeekStart((w) => shiftIsoDate(w, 7))}
            title="Next Week"
          >
            <ChevronRight size={15} />
          </button>
        </div>

        <div className={styles.searchGroup}>
          <select
            className={styles.empSelect}
            value={empFilter}
            onChange={(e) => {
              setEmpFilter(e.target.value);
              setAppliedEmpFilter(e.target.value);
            }}
            aria-label="Filter by employee"
          >
            <option value="all">All Employees</option>
            {weeklyRows.map((emp) => (
              <option key={emp.id} value={emp.code}>
                {emp.name} ({emp.code})
              </option>
            ))}
          </select>
          <button
            type="button"
            className={styles.viewBtn}
            onClick={() => {
              setAppliedEmpFilter(empFilter);
              loadData();
            }}
            disabled={loading}
          >
            {loading ? <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} /> : <Search size={14} />}
            <span>View</span>
          </button>
        </div>
      </div>

      {/* Weekly 7-Day Matrix Table */}
      <div className={styles.tableCard}>
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Employee</th>
                {weekDays.map((iso) => (
                  <th key={iso}>
                    {formatWeekdayShort(iso)}
                    <span className={styles.thSub}>{formatShortDay(iso)}</span>
                  </th>
                ))}
                <th>Summary</th>
                <th>Total Hrs</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={10} className={styles.emptyCell}>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', color: '#64748b' }}>
                      <Loader2 size={18} style={{ animation: 'spin 1s linear infinite' }} />
                      <span>Loading weekly attendance from database...</span>
                    </div>
                  </td>
                </tr>
              ) : paginatedRows.length === 0 ? (
                <tr>
                  <td colSpan={10} className={styles.emptyCell}>
                    No records found for the selected filters.
                  </td>
                </tr>
              ) : (
                paginatedRows.map((row) => (
                  <tr key={row.id}>
                    <td className={styles.empCell}>
                      <strong>{row.name}</strong>
                      <span>({row.code})</span>
                    </td>
                    {row.days.map((d) => (
                      <td
                        key={d.iso}
                        className={`${styles.dayCell} ${getCellClass(d.statusCode)}`}
                        onClick={() => openDayUpdateModal(row, d)}
                        title={`Click to edit ${row.name} (${formatShortDay(d.iso)})`}
                      >
                        {d.statusCode && (
                          <div className={styles.dayTop}>
                            <span>{d.statusCode}</span>
                            {d.hasPunch && <Clock size={11} />}
                          </div>
                        )}
                        {d.timeLabel && <span className={styles.dayTime}>{d.timeLabel}</span>}
                      </td>
                    ))}
                    <td className={styles.summaryCell}>
                      <div className={styles.summaryMini}>
                        <span className={styles.miniPill} style={{ background: '#73dbe7' }}>
                          P:{row.summary.P}
                        </span>
                        <span className={styles.miniPill} style={{ background: '#fde68a' }}>
                          L:{row.summary.L}
                        </span>
                        <span className={styles.miniPill} style={{ background: '#ff7777' }}>
                          A:{row.summary.A}
                        </span>
                      </div>
                    </td>
                    <td className={styles.hrsCell}>{row.totalHrs} hrs</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Icons & Legend */}
      <div className={styles.legendSection}>
        <span className={styles.legendLabel}>Icons &amp; Legend:</span>
        <div className={styles.legendBar}>
          <span className={styles.legendItem}>
            <Clock size={13} /> : Time punches exist
          </span>
          <span className={styles.legendItem} style={{ color: '#73dbe7' }}>P : Present</span>
          <span className={styles.legendItem} style={{ color: '#ff7777' }}>A : Absent</span>
          <span className={styles.legendItem} style={{ color: '#fde68a' }}>L : Late</span>
          <span className={styles.legendItem} style={{ color: '#93c5fd' }}>HD : Half Day</span>
          <span className={styles.legendItem} style={{ color: '#86efac' }}>H : Holiday</span>
          <span className={styles.legendItem} style={{ color: '#cbd5e1' }}>W : Week Off</span>
          <span className={styles.legendItem} style={{ color: '#facc15' }}>CO : Comp Off</span>
          <span className={styles.legendItem} style={{ color: '#fb923c' }}>CL : Casual Leave</span>
          <span className={styles.legendItem} style={{ color: '#a3e635' }}>EL : Earned Leave</span>
          <span className={styles.legendItem} style={{ color: '#f472b6' }}>SL : Sick Leave</span>
          <span className={styles.legendItem} style={{ color: '#fb7185' }}>UL : Unpaid Leave</span>
        </div>
      </div>

      {/* Pagination */}
      <div className={styles.paginationRow}>
        <button
          type="button"
          className={styles.pageCircleBtn}
          disabled={page <= 1}
          onClick={() => setPage((p) => Math.max(1, p - 1))}
          aria-label="Previous page"
        >
          <ChevronLeft size={14} />
        </button>
        {Array.from({ length: totalPages }, (_, i) => i + 1).map((num) => (
          <button
            key={num}
            type="button"
            className={`${styles.pageNumBtn} ${page === num ? styles.pageNumActive : ''}`}
            onClick={() => setPage(num)}
          >
            {num}
          </button>
        ))}
        <button
          type="button"
          className={styles.pageCircleBtn}
          disabled={page >= totalPages}
          onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
          aria-label="Next page"
        >
          <ChevronRight size={14} />
        </button>
      </div>

      {/* Full MongoDB-Persisted Update Attendance Modal */}
      {dayModal && (
        <div className={styles.modalBackdrop} onClick={() => !isSavingDay && setDayModal(null)}>
          <form
            className={styles.modalBox}
            style={{ maxWidth: '620px', maxHeight: '90vh', overflowY: 'auto' }}
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSaveDay}
          >
            <div className={styles.modalHeader}>
              <div>
                <h3>
                  {dayModal.emp.name} — {formatShortDay(dayModal.iso)}
                </h3>
                <span style={{ fontSize: '12px', color: '#64748b' }}>
                  {dayModal.emp.code} · Update Daily Attendance
                </span>
              </div>
              <button type="button" className={styles.closeBtn} onClick={() => !isSavingDay && setDayModal(null)}>
                <X size={18} />
              </button>
            </div>

            <div className={styles.modalBody} style={{ gap: '12px' }}>
              {dayModalError && (
                <div
                  style={{
                    background: '#fef2f2',
                    border: '1px solid #fecaca',
                    color: '#991b1b',
                    padding: '10px 12px',
                    borderRadius: '6px',
                    fontSize: '12.5px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px'
                  }}
                >
                  <AlertTriangle size={16} />
                  <span>{dayModalError}</span>
                </div>
              )}

              <div className={styles.modalRow}>
                <label>Assigned Shift</label>
                <select
                  className={styles.modalInput}
                  value={dayModal.shiftName}
                  onChange={(e) => {
                    const picked = (ctxData.shifts || []).find((s) => s.name === e.target.value);
                    setDayModal((d) => ({
                      ...d,
                      shiftName: e.target.value,
                      shiftTiming: picked?.startTime && picked?.endTime ? `${picked.startTime} - ${picked.endTime}` : d.shiftTiming
                    }));
                  }}
                >
                  <option value={dayModal.shiftName || 'Morning Shift'}>
                    {dayModal.shiftName || 'Morning Shift'}
                    {dayModal.shiftTiming ? ` (${dayModal.shiftTiming})` : ''}
                  </option>
                  {(ctxData.shifts || [])
                    .filter((s) => s.name !== dayModal.shiftName)
                    .map((s) => (
                      <option key={s.id || s.name} value={s.name}>
                        {s.name}{s.startTime && s.endTime ? ` (${s.startTime} - ${s.endTime})` : ''}
                      </option>
                    ))}
                </select>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '13px', fontWeight: 600, color: '#0f172a' }}>
                  <input
                    type="checkbox"
                    checked={dayModal.isHalfDay}
                    onChange={(e) => setDayModal((d) => ({ ...d, isHalfDay: e.target.checked }))}
                  />
                  <span>Mark Half-Day</span>
                </label>

                {showLeaveInModal && (
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '13px', fontWeight: 600, color: '#1e40af' }}>
                    <input
                      type="checkbox"
                      checked={dayModal.checkBalance}
                      onChange={(e) => setDayModal((d) => ({ ...d, checkBalance: e.target.checked }))}
                    />
                    <span>Check Balance</span>
                  </label>
                )}
              </div>

              {!dayModal.isHalfDay ? (
                <div style={{ display: 'grid', gridTemplateColumns: dayModal.attendanceType === 'onLeave' ? '1fr 1fr' : '1fr', gap: '10px' }}>
                  <div className={styles.modalRow}>
                    <label>Attendance Type</label>
                    <select
                      className={styles.modalInput}
                      value={dayModal.attendanceType}
                      onChange={(e) => setDayModal((d) => ({ ...d, attendanceType: e.target.value }))}
                    >
                      {ATTENDANCE_TYPES.map((t) => (
                        <option key={t.value} value={t.value}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {dayModal.attendanceType === 'onLeave' && (
                    <div className={styles.modalRow}>
                      <label>Leave Type</label>
                      <select
                        className={styles.modalInput}
                        value={dayModal.leaveCode}
                        onChange={(e) => setDayModal((d) => ({ ...d, leaveCode: e.target.value }))}
                      >
                        {leaveCodeOptions.map((opt) => (
                          <option key={opt.code} value={opt.code}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', background: '#f8fafc', padding: '10px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                  <div className={styles.modalRow}>
                    <label>First Half</label>
                    <select
                      className={styles.modalInput}
                      value={dayModal.firstHalfStatus}
                      onChange={(e) => setDayModal((d) => ({ ...d, firstHalfStatus: e.target.value }))}
                    >
                      <option value="present">Present</option>
                      <option value="absent">Absent</option>
                      <option value="onLeave">Leave</option>
                    </select>
                    {dayModal.firstHalfStatus === 'onLeave' && (
                      <select
                        className={styles.modalInput}
                        value={dayModal.firstHalfLeaveCode}
                        onChange={(e) => setDayModal((d) => ({ ...d, firstHalfLeaveCode: e.target.value }))}
                      >
                        {leaveCodeOptions.map((opt) => (
                          <option key={opt.code} value={opt.code}>
                            {opt.code}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                  <div className={styles.modalRow}>
                    <label>Second Half</label>
                    <select
                      className={styles.modalInput}
                      value={dayModal.secondHalfStatus}
                      onChange={(e) => setDayModal((d) => ({ ...d, secondHalfStatus: e.target.value }))}
                    >
                      <option value="present">Present</option>
                      <option value="absent">Absent</option>
                      <option value="onLeave">Leave</option>
                    </select>
                    {dayModal.secondHalfStatus === 'onLeave' && (
                      <select
                        className={styles.modalInput}
                        value={dayModal.secondHalfLeaveCode}
                        onChange={(e) => setDayModal((d) => ({ ...d, secondHalfLeaveCode: e.target.value }))}
                      >
                        {leaveCodeOptions.map((opt) => (
                          <option key={opt.code} value={opt.code}>
                            {opt.code}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>
              )}

              <div style={{ background: '#f8fafc', padding: '10px 12px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                <div style={{ fontSize: '12px', fontWeight: 600, color: '#475569', marginBottom: '6px' }}>
                  Leave Balances (as of {formatShortDay(dayModal.iso)})
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                  {['CL', 'SL', 'EL', 'CO'].map((code) => {
                    const avail = Number(activeDayEmpBalances?.[code]?.available ?? 0);
                    return (
                      <span
                        key={code}
                        style={{
                          fontSize: '12px',
                          fontWeight: 600,
                          padding: '3px 9px',
                          borderRadius: '6px',
                          background: avail < 0 ? '#fee2e2' : '#e0f2fe',
                          color: avail < 0 ? '#991b1b' : '#0369a1'
                        }}
                      >
                        {code}: {avail.toFixed(2)}
                      </span>
                    );
                  })}
                </div>
              </div>

              <div className={styles.modalRow}>
                <label>Time Punches</label>
                <div style={{ border: '1px solid #e2e8f0', borderRadius: '8px', padding: '10px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {(dayModal.punches || []).length === 0 ? (
                    <span style={{ fontSize: '12px', color: '#94a3b8' }}>No punches recorded for this date.</span>
                  ) : (
                    dayModal.punches.map((p, idx) => (
                      <div key={idx} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '12.5px', background: '#f8fafc', padding: '6px 10px', borderRadius: '6px' }}>
                        <span>
                          <strong>{p.time}</strong> <span style={{ color: '#64748b' }}>({p.type || 'Biometric'})</span>
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setDayModal((d) => ({
                              ...d,
                              punches: d.punches.filter((_, i) => i !== idx)
                            }))
                          }
                          style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer' }}
                          title="Delete punch"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))
                  )}
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center', marginTop: '4px' }}>
                    <input
                      type="text"
                      className={styles.modalInput}
                      style={{ flex: 1, height: '32px' }}
                      placeholder="e.g. 09:05 AM"
                      value={newPunchTime}
                      onChange={(e) => setNewPunchTime(e.target.value)}
                    />
                    <select
                      className={styles.modalInput}
                      style={{ width: '115px', height: '32px' }}
                      value={newPunchType}
                      onChange={(e) => setNewPunchType(e.target.value)}
                    >
                      {PUNCH_TYPES.map((pt) => (
                        <option key={pt} value={pt}>
                          {pt}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={handleAddPunchInModal}
                      style={{
                        height: '32px',
                        padding: '0 10px',
                        borderRadius: '6px',
                        border: 'none',
                        background: '#2563eb',
                        color: '#fff',
                        fontSize: '12px',
                        fontWeight: 600,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px'
                      }}
                    >
                      <Plus size={13} />
                      <span>Add</span>
                    </button>
                  </div>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <div className={styles.modalRow}>
                  <label>Overtime (Hours)</label>
                  <input
                    type="number"
                    min="0"
                    max="24"
                    className={styles.modalInput}
                    value={dayModal.otHours}
                    onChange={(e) => setDayModal((d) => ({ ...d, otHours: Math.max(0, Number(e.target.value)) }))}
                  />
                </div>
                <div className={styles.modalRow}>
                  <label>Overtime (Minutes)</label>
                  <input
                    type="number"
                    min="0"
                    max="59"
                    className={styles.modalInput}
                    value={dayModal.otMins}
                    onChange={(e) => setDayModal((d) => ({ ...d, otMins: Math.min(59, Math.max(0, Number(e.target.value))) }))}
                  />
                </div>
              </div>

              <div className={styles.modalRow}>
                <label>System Remarks</label>
                <input
                  type="text"
                  className={styles.modalInput}
                  value={dayModal.systemRemarks}
                  onChange={(e) => setDayModal((d) => ({ ...d, systemRemarks: e.target.value }))}
                />
              </div>

              <div className={styles.modalRow}>
                <label>Internal Remarks (HR / Admin Only)</label>
                <input
                  type="text"
                  className={styles.modalInput}
                  value={dayModal.internalRemarks}
                  onChange={(e) => setDayModal((d) => ({ ...d, internalRemarks: e.target.value }))}
                />
              </div>
            </div>

            <div className={styles.modalFooter}>
              <button
                type="button"
                className={styles.cancelBtn}
                onClick={() => setDayModal(null)}
                disabled={isSavingDay}
              >
                Cancel
              </button>
              <button
                type="submit"
                className={styles.saveBtn}
                disabled={isSavingDay || ctxData.isClosed}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              >
                {isSavingDay && <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} />}
                <span>{isSavingDay ? 'Saving...' : 'Save'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

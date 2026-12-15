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
  Upload,
  X,
  Zap
} from 'lucide-react';
import * as XLSX from 'xlsx';
import Toast from '../common/Toast';
import { useCompany } from '../../context/CompanyContext';
import attendanceService from '../../services/attendanceService';
import styles from './MonthlyAttendanceView.module.css';

const WEEKDAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

const STATUS_OPTIONS = [
  { code: 'P', label: 'Present' },
  { code: 'A', label: 'Absent' },
  { code: 'L', label: 'Late' },
  { code: 'HD', label: 'Half Day' },
  { code: 'W', label: 'Week Off' },
  { code: 'H', label: 'Holiday' },
  { code: 'CO', label: 'Comp Off' },
  { code: 'CL', label: 'Casual Leave' },
  { code: 'EL', label: 'Earned Leave' },
  { code: 'SL', label: 'Sick Leave' },
  { code: 'UL', label: 'Unpaid Leave' }
];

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

const shiftMonth = (ym, delta) => {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, (m || 1) - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

const formatMonthBadge = (ym) => {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, (m || 1) - 1, 1);
  return `${d.toLocaleString('en-US', { month: 'short' }).toUpperCase()}-${y}`;
};

const formatMixedDate = (dateStr) => {
  if (!dateStr) return '—';
  const d = new Date(String(dateStr).includes('T') ? dateStr : `${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return String(dateStr);
  const day = String(d.getDate()).padStart(2, '0');
  const mon = d.toLocaleString('en-US', { month: 'short' }).toUpperCase();
  const yr = d.getFullYear();
  return `${day}-${mon}-${yr}`;
};

const getInitials = (name = '') =>
  String(name || 'EM')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase() || 'EM';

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

export default function MonthlyAttendanceView() {
  const location = useLocation();
  const isUserView = location.pathname.startsWith('/user');
  const { activeCompany } = useCompany();
  const companyId = activeCompany?.companyId || activeCompany?.id || activeCompany?._id || '';

  const [ctxData, setCtxData] = useState({
    employees: [],
    clients: [],
    locations: [],
    departments: [],
    costCenters: [],
    terminals: [],
    punchMethods: ['Biometric', 'QR', 'Remote', 'Face', 'Manual'],
    shifts: [],
    leaveTypes: [],
    leaveBalances: {},
    holidays: [],
    approvedLeaves: [],
    records: [],
    period: null
  });
  const [isLoading, setIsLoading] = useState(false);

  // Top Filters
  const [clientFilter, setClientFilter] = useState('all');
  const [locationFilter, setLocationFilter] = useState('all');
  const [deptFilter, setDeptFilter] = useState('all');
  const [terminalFilter, setTerminalFilter] = useState('all');
  const [methodFilter, setMethodFilter] = useState('all');

  const [selectedMonth, setSelectedMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [selectedEmpCode, setSelectedEmpCode] = useState('');
  const [searchEmpText, setSearchEmpText] = useState('');
  const [viewMode, setViewMode] = useState('single'); // 'single' | 'all'

  const [optionsOpen, setOptionsOpen] = useState(false);
  const optionsRef = useRef(null);

  // Modals & Action States
  const [dayModal, setDayModal] = useState(null);
  const [dayModalError, setDayModalError] = useState('');
  const [newPunchTime, setNewPunchTime] = useState('');
  const [newPunchType, setNewPunchType] = useState('Biometric');
  const [isSavingDay, setIsSavingDay] = useState(false);

  const [replaceModalOpen, setReplaceModalOpen] = useState(false);
  const [replaceForm, setReplaceForm] = useState({ fromCode: 'A', toCode: 'P', internalRemarks: '' });
  const [isReplacing, setIsReplacing] = useState(false);
  const [isRecalculating, setIsRecalculating] = useState(false);

  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [exportFilters, setExportFilters] = useState({
    client: 'all',
    location: 'all',
    department: 'all'
  });

  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [uploadFile, setUploadFile] = useState(null);
  const [isUploading, setIsUploading] = useState(false);
  const [importTypes, setImportTypes] = useState(() =>
    STATUS_OPTIONS.reduce((acc, opt) => ({ ...acc, [opt.code]: true }), {})
  );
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

  const loadData = useCallback(async () => {
    if (!companyId) {
      setCtxData({
        employees: [],
        clients: [],
        locations: [],
        departments: [],
        costCenters: [],
        terminals: [],
        punchMethods: ['Biometric', 'QR', 'Remote', 'Face', 'Manual'],
        shifts: [],
        leaveTypes: [],
        leaveBalances: {},
        holidays: [],
        approvedLeaves: [],
        records: [],
        period: null
      });
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    try {
      const data = await attendanceService.getMonthlyAttendanceContext(companyId, selectedMonth);
      setCtxData({
        employees: Array.isArray(data?.employees) ? data.employees : [],
        clients: Array.isArray(data?.clients) ? data.clients : [],
        locations: Array.isArray(data?.locations) ? data.locations : [],
        departments: Array.isArray(data?.departments) ? data.departments : [],
        costCenters: Array.isArray(data?.costCenters) ? data.costCenters : [],
        terminals: Array.isArray(data?.terminals) ? data.terminals : [],
        punchMethods: Array.isArray(data?.punchMethods) ? data.punchMethods : ['Biometric', 'QR', 'Remote', 'Face', 'Manual'],
        shifts: Array.isArray(data?.shifts) ? data.shifts : [],
        leaveTypes: Array.isArray(data?.leaveTypes) ? data.leaveTypes : [],
        leaveBalances: data?.leaveBalances || {},
        holidays: Array.isArray(data?.holidays) ? data.holidays : [],
        approvedLeaves: Array.isArray(data?.approvedLeaves) ? data.approvedLeaves : [],
        records: Array.isArray(data?.records) ? data.records : [],
        period: data?.period || null
      });
    } catch (err) {
      setToast({ show: true, message: err?.message || 'Failed to load monthly attendance.', type: 'error' });
    } finally {
      setIsLoading(false);
    }
  }, [companyId, selectedMonth]);

  // Reset company-scoped state immediately when switching active company
  useEffect(() => {
    setClientFilter('all');
    setLocationFilter('all');
    setDeptFilter('all');
    setTerminalFilter('all');
    setMethodFilter('all');
    setSelectedEmpCode('');
    setSearchEmpText('');
    setViewMode('single');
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

  const filteredEmployees = useMemo(() => {
    return (ctxData.employees || []).filter((emp) => {
      if (clientFilter !== 'all' && emp.clientName !== clientFilter) return false;
      if (locationFilter !== 'all' && emp.location !== locationFilter) return false;
      if (deptFilter !== 'all' && emp.department !== deptFilter) return false;
      return true;
    });
  }, [ctxData.employees, clientFilter, locationFilter, deptFilter]);

  useEffect(() => {
    if (filteredEmployees.length === 0) {
      setSelectedEmpCode('');
      return;
    }
    if (!selectedEmpCode || !filteredEmployees.some((e) => e.code === selectedEmpCode)) {
      setSelectedEmpCode(filteredEmployees[0].code);
    }
  }, [filteredEmployees, selectedEmpCode]);

  const currentEmpIndex = useMemo(
    () => Math.max(0, filteredEmployees.findIndex((e) => e.code === selectedEmpCode)),
    [filteredEmployees, selectedEmpCode]
  );

  const selectedEmployee = filteredEmployees[currentEmpIndex] || filteredEmployees[0] || null;
  const isPeriodClosed = ctxData.period?.isClosed || ctxData.period?.status === 'Closed';

  const holidayDateMap = useMemo(() => {
    const map = new Map();
    (ctxData.holidays || []).forEach((h) => {
      if (h?.date) map.set(String(h.date).slice(0, 10), h.name || 'Holiday');
    });
    return map;
  }, [ctxData.holidays]);

  const buildEmployeeCalendar = useCallback(
    (emp) => {
      const [y, m] = selectedMonth.split('-').map(Number);
      const daysInMonth = new Date(y, m, 0).getDate();
      const firstWeekday = new Date(y, m - 1, 1).getDay();
      const todayIso = new Date().toISOString().slice(0, 10);

      const empRecords = (ctxData.records || []).filter((r) => {
        if (!emp) return false;
        const rCode = String(r.employeeCode || r.employeeId || '').toLowerCase();
        const rName = String(r.employeeName || '').toLowerCase();
        const matches =
          rCode === String(emp.employeeId || '').toLowerCase() ||
          rCode === String(emp.code || '').toLowerCase() ||
          rName === String(emp.name || '').toLowerCase();
        if (!matches) return false;
        if (terminalFilter !== 'all' && r.deviceName !== terminalFilter) return false;
        if (methodFilter !== 'all' && r.punchMethod !== methodFilter) return false;
        return true;
      });

      const approvedLeaveMap = new Map();
      (ctxData.approvedLeaves || []).forEach((lv) => {
        const lid = String(lv.employeeId || '').toLowerCase();
        const matches =
          lid === String(emp?.employeeId || '').toLowerCase() ||
          lid === String(emp?.code || '').toLowerCase();
        if (!matches) return;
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

      const summary = { A: 0, P: 0, L: 0, HD: 0, H: 0, UL: 0, W: 0 };
      const cells = [];

      for (let i = 0; i < firstWeekday; i += 1) {
        cells.push({ empty: true, key: `empty-start-${i}` });
      }

      for (let day = 1; day <= daysInMonth; day += 1) {
        const iso = `${selectedMonth}-${String(day).padStart(2, '0')}`;
        const weekday = new Date(y, m - 1, day).getDay();
        const rec = empRecords.find((r) => String(r.date || '').slice(0, 10) === iso) || null;

        let code = '';
        let hasPunch = false;
        if (rec) {
          code = mapRecordStatusToCode(rec);
          hasPunch = Boolean(
            (Array.isArray(rec.punches) && rec.punches.length > 0) ||
              rec.checkIn ||
              rec.inTime ||
              rec.checkOut ||
              rec.outTime
          );
        } else if (approvedLeaveMap.has(iso)) {
          code = approvedLeaveMap.get(iso);
        } else if (holidayDateMap.has(iso)) {
          code = 'H';
        } else if (weekday === 0) {
          code = 'W';
        } else if (iso <= todayIso) {
          code = 'A';
        }

        if (code === 'A') summary.A += 1;
        else if (code === 'P') summary.P += 1;
        else if (code === 'L') summary.L += 1;
        else if (code === 'HD') summary.HD += 1;
        else if (code === 'H') summary.H += 1;
        else if (['UL', 'CL', 'SL', 'EL', 'CO'].includes(code)) summary.UL += 1;
        else if (code === 'W') summary.W += 1;

        cells.push({
          empty: false,
          key: `${emp?.code || 'emp'}-${iso}`,
          iso,
          dayNum: String(day).padStart(2, '0'),
          code,
          hasPunch,
          rec
        });
      }

      while (cells.length % 7 !== 0) {
        cells.push({ empty: true, key: `empty-end-${cells.length}` });
      }

      const weeks = [];
      for (let i = 0; i < cells.length; i += 7) {
        weeks.push(cells.slice(i, i + 7));
      }

      return { calendarWeeks: weeks, monthlySummary: summary };
    },
    [selectedMonth, ctxData.records, ctxData.approvedLeaves, holidayDateMap, terminalFilter, methodFilter]
  );

  const singleEmpCalendar = useMemo(
    () => (selectedEmployee ? buildEmployeeCalendar(selectedEmployee) : { calendarWeeks: [], monthlySummary: { A: 0, P: 0, L: 0, HD: 0, H: 0, UL: 0, W: 0 } }),
    [selectedEmployee, buildEmployeeCalendar]
  );

  const handleStepEmployee = (delta) => {
    if (filteredEmployees.length === 0) return;
    const nextIdx =
      (currentEmpIndex + delta + filteredEmployees.length) % filteredEmployees.length;
    setSelectedEmpCode(filteredEmployees[nextIdx].code);
    setViewMode('single');
  };

  // Search + View handler matching specification:
  // With search term -> show matching single employee; Empty search -> show all filtered employees
  const handleViewClick = () => {
    const q = searchEmpText.trim().toLowerCase();
    if (!q) {
      setViewMode('all');
      loadData();
      return;
    }
    const matched = filteredEmployees.find(
      (e) =>
        e.name.toLowerCase().includes(q) ||
        e.code.toLowerCase().includes(q) ||
        e.employeeId.toLowerCase().includes(q)
    );
    if (!matched) {
      setToast({ show: true, message: `No employee matching "${searchEmpText}" found.`, type: 'error' });
      return;
    }
    setSelectedEmpCode(matched.code);
    setViewMode('single');
    loadData();
  };

  const getCellClass = (code) => {
    if (code === 'P') return styles.cellPresent;
    if (code === 'A') return styles.cellAbsent;
    if (code === 'W') return styles.cellWeekOff;
    if (code === 'L') return styles.cellLate;
    if (code === 'HD') return styles.cellHalf;
    if (code === 'H') return styles.cellHoliday;
    if (['UL', 'CL', 'EL', 'SL', 'CO'].includes(code)) return styles.cellLeave;
    return styles.cellFuture;
  };

  const openDayUpdateModal = (emp, cell) => {
    if (!emp || !cell) return;
    const rec = cell.rec;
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
      emp,
      iso: cell.iso,
      dayNum: cell.dayNum,
      attendanceType: getRecordAttendanceType(rec, cell.code),
      leaveCode: rec?.leaveCode || (['CL', 'SL', 'EL', 'CO', 'UL'].includes(cell.code) ? cell.code : 'CL'),
      isHalfDay: Boolean(rec?.isHalfDay || cell.code === 'HD'),
      firstHalfStatus: rec?.firstHalfStatus || 'present',
      firstHalfLeaveCode: rec?.firstHalfLeaveCode || 'CL',
      secondHalfStatus: rec?.secondHalfStatus || 'absent',
      secondHalfLeaveCode: rec?.secondHalfLeaveCode || 'CL',
      checkBalance: true,
      shiftName: rec?.shiftName || emp.shiftName || '',
      shiftTiming: rec?.shiftTiming || emp.shiftTiming || '',
      punches: basePunches,
      strikes: Array.isArray(rec?.strikes)
        ? rec.strikes
        : Number(rec?.lateMinutes || 0) > 0
        ? [`Late Coming (${rec.lateMinutes} mins)`]
        : [],
      otHours: Math.floor(otTotalMins / 60),
      otMins: otTotalMins % 60,
      systemRemarks: rec?.systemRemarks || rec?.remarks || (holidayDateMap.has(cell.iso) ? holidayDateMap.get(cell.iso) : ''),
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

  const handleSaveDayStatus = async (e) => {
    e.preventDefault();
    if (!dayModal || isSavingDay) return;
    if (isPeriodClosed) {
      setDayModalError(`Period ${formatMonthBadge(selectedMonth)} is Closed. Open it in Payroll > Periods before editing attendance.`);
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
        message: res?.message || `Updated ${formatMixedDate(dayModal.iso)} attendance in database.`,
        type: 'success'
      });
      await loadData();
    } catch (err) {
      setDayModalError(err?.message || 'Failed to save attendance details.');
    } finally {
      setIsSavingDay(false);
    }
  };

  const handleApplyReplace = async (e) => {
    e.preventDefault();
    if (!selectedEmployee || isReplacing) return;
    setIsReplacing(true);
    try {
      const res = await attendanceService.replaceMonthlyStatus(companyId, {
        employeeId: selectedEmployee.employeeId || selectedEmployee.code,
        monthCode: selectedMonth,
        fromCode: replaceForm.fromCode,
        toCode: replaceForm.toCode,
        internalRemarks: replaceForm.internalRemarks
      });
      setReplaceModalOpen(false);
      setToast({
        show: true,
        message: res?.message || `Replaced status from ${replaceForm.fromCode} to ${replaceForm.toCode}.`,
        type: 'success'
      });
      await loadData();
    } catch (err) {
      setToast({ show: true, message: err?.message || 'Failed to replace status.', type: 'error' });
    } finally {
      setIsReplacing(false);
    }
  };

  const handleRecalculate = async () => {
    if (!selectedEmployee || isRecalculating) return;
    setIsRecalculating(true);
    try {
      const res = await attendanceService.recalculateEmployeeMonth(companyId, {
        employeeId: selectedEmployee.employeeId || selectedEmployee.code,
        monthCode: selectedMonth
      });
      setToast({
        show: true,
        message: res?.message || `Monthly attendance recalculated for ${selectedEmployee.name}.`,
        type: 'success'
      });
      await loadData();
    } catch (err) {
      setToast({ show: true, message: err?.message || 'Recalculation failed.', type: 'error' });
    } finally {
      setIsRecalculating(false);
    }
  };

  const handleDownloadCurrentExcel = () => {
    const targetEmps = viewMode === 'all' ? filteredEmployees : (selectedEmployee ? [selectedEmployee] : []);
    if (targetEmps.length === 0) {
      setToast({ show: true, message: 'No employee attendance data to download.', type: 'info' });
      return;
    }
    const exportRows = [];
    targetEmps.forEach((emp) => {
      const { calendarWeeks } = buildEmployeeCalendar(emp);
      calendarWeeks
        .flat()
        .filter((c) => !c.empty)
        .forEach((c) => {
          exportRows.push({
            'Employee ID': emp.employeeId || emp.code,
            'Employee Name': emp.name,
            Department: emp.department,
            Location: emp.location,
            Date: c.iso,
            Status: c.code || '—',
            'Check-In': c.rec?.checkIn || '',
            'Check-Out': c.rec?.checkOut || '',
            'Overtime (Mins)': c.rec?.overtimeMinutes || 0,
            'System Remarks': c.rec?.systemRemarks || ''
          });
        });
    });

    const ws = XLSX.utils.json_to_sheet(exportRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Monthly Attendance');
    const fileLabel = viewMode === 'all' ? 'All_Employees' : (selectedEmployee?.code || 'Employee');
    XLSX.writeFile(wb, `Monthly_Attendance_${fileLabel}_${selectedMonth}.xlsx`);
    setOptionsOpen(false);
    setToast({ show: true, message: 'Attendance Excel downloaded.', type: 'success' });
  };

  const handleExportSubmit = (e) => {
    e.preventDefault();
    const targetEmps = (ctxData.employees || []).filter((emp) => {
      if (exportFilters.client !== 'all' && emp.clientName !== exportFilters.client) return false;
      if (exportFilters.location !== 'all' && emp.location !== exportFilters.location) return false;
      if (exportFilters.department !== 'all' && emp.department !== exportFilters.department) return false;
      return true;
    });

    const exportRows = [];
    targetEmps.forEach((emp) => {
      const { calendarWeeks } = buildEmployeeCalendar(emp);
      calendarWeeks
        .flat()
        .filter((c) => !c.empty)
        .forEach((c) => {
          exportRows.push({
            'Employee ID': emp.employeeId || emp.code,
            'Employee Name': emp.name,
            Department: emp.department,
            Location: emp.location,
            Date: c.iso,
            Status: c.code || 'A',
            'Check-In': c.rec?.checkIn || '',
            'Check-Out': c.rec?.checkOut || '',
            Remarks: c.rec?.internalRemarks || c.rec?.systemRemarks || ''
          });
        });
    });

    const ws = XLSX.utils.json_to_sheet(
      exportRows.length > 0
        ? exportRows
        : [{ 'Employee ID': '', 'Employee Name': '', Date: `${selectedMonth}-01`, Status: 'P', 'Check-In': '09:00 AM', 'Check-Out': '06:00 PM', Remarks: '' }]
    );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Monthly Attendance');
    XLSX.writeFile(wb, `Monthly_Attendance_Export_${formatMonthBadge(selectedMonth)}.xlsx`);
    setExportModalOpen(false);
    setToast({ show: true, message: `Exported ${exportRows.length} attendance day row(s).`, type: 'success' });
  };

  const handleUploadSubmit = async (e) => {
    e.preventDefault();
    if (!uploadFile) {
      setToast({ show: true, message: 'Please select an Excel/CSV file to upload.', type: 'error' });
      return;
    }
    setIsUploading(true);
    try {
      const buf = await uploadFile.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const firstSheet = wb.Sheets[wb.SheetNames[0]];
      const rawRows = XLSX.utils.sheet_to_json(firstSheet);

      const mappedRows = rawRows
        .map((r) => ({
          employeeId: r['Employee ID'] || r.employeeId || r.empId || r.Code || '',
          date: String(r.Date || r.date || '').slice(0, 10),
          statusCode: String(r.Status || r.status || 'P').trim().toUpperCase(),
          checkIn: r['Check-In'] || r.checkIn || '',
          checkOut: r['Check-Out'] || r.checkOut || '',
          remarks: r.Remarks || r.remarks || ''
        }))
        .filter((r) => r.employeeId && /^\d{4}-\d{2}-\d{2}$/.test(r.date));

      const res = await attendanceService.uploadMonthlyAttendanceExcel(companyId, {
        rows: mappedRows,
        allowedTypes: importTypes
      });

      setUploadModalOpen(false);
      setUploadFile(null);
      setToast({
        show: true,
        message: res?.message || `Imported ${res?.importedCount || 0} record(s) into database.`,
        type: 'success'
      });
      await loadData();
    } catch (err) {
      setToast({ show: true, message: err?.message || 'Failed to upload attendance file.', type: 'error' });
    } finally {
      setIsUploading(false);
    }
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
            <span className={styles.activeBreadcrumb}>Monthly Attendance</span>
          </nav>
          <h1 className={styles.pageTitle}>
            <Fingerprint size={18} />
            <span>Monthly Attendance</span>
            {isPeriodClosed && (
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
            View and manage employee monthly attendance, punches, half-days, holidays, and leave balances.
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
              <button
                type="button"
                className={styles.optionsMenuItem}
                onClick={() => {
                  setOptionsOpen(false);
                  setExportFilters({
                    client: clientFilter,
                    location: locationFilter,
                    department: deptFilter
                  });
                  setExportModalOpen(true);
                }}
              >
                <Download size={14} />
                <span>Export</span>
              </button>
              <button
                type="button"
                className={styles.optionsMenuItem}
                onClick={() => {
                  setOptionsOpen(false);
                  setUploadFile(null);
                  setUploadModalOpen(true);
                }}
              >
                <Upload size={14} />
                <span>Upload</span>
              </button>
              <button type="button" className={styles.optionsMenuItem} onClick={handleDownloadCurrentExcel}>
                <Download size={14} />
                <span>Download</span>
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Top Filters Row */}
      <div className={styles.dropdownsRow}>
        <div className={styles.filterField}>
          <label>Client / Business Unit</label>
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
          <label>Location</label>
          <select
            className={styles.filterSelect}
            value={locationFilter}
            onChange={(e) => setLocationFilter(e.target.value)}
          >
            <option value="all">All Locations</option>
            {(ctxData.locations || []).map((loc) => (
              <option key={loc} value={loc}>
                {loc}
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

      {/* Month Stepper + Employee Stepper + Search Employee Name + View */}
      <div className={styles.controlsRow}>
        <div className={styles.stepperGroup}>
          <button
            type="button"
            className={styles.stepperBtn}
            onClick={() => setSelectedMonth((m) => shiftMonth(m, -1))}
            title="Previous Month"
          >
            <ChevronLeft size={15} />
          </button>
          <span className={styles.monthLabel}>{formatMonthBadge(selectedMonth)}</span>
          <button
            type="button"
            className={styles.stepperBtn}
            onClick={() => setSelectedMonth((m) => shiftMonth(m, 1))}
            title="Next Month"
          >
            <ChevronRight size={15} />
          </button>
        </div>

        <div className={styles.stepperGroup}>
          <button
            type="button"
            className={styles.stepperBtn}
            onClick={() => handleStepEmployee(-1)}
            title="Previous Employee"
            disabled={filteredEmployees.length === 0}
          >
            <ChevronLeft size={15} />
          </button>
          <select
            className={styles.empSelect}
            value={selectedEmpCode}
            onChange={(e) => {
              setSelectedEmpCode(e.target.value);
              const picked = filteredEmployees.find((emp) => emp.code === e.target.value);
              if (picked) setSearchEmpText(picked.name);
              setViewMode('single');
            }}
            aria-label="Select employee"
          >
            {filteredEmployees.length === 0 ? (
              <option value="">No Employees</option>
            ) : (
              filteredEmployees.map((emp) => (
                <option key={emp.id} value={emp.code}>
                  {emp.name} ({emp.code})
                </option>
              ))
            )}
          </select>
          <button
            type="button"
            className={styles.stepperBtn}
            onClick={() => handleStepEmployee(1)}
            title="Next Employee"
            disabled={filteredEmployees.length === 0}
          >
            <ChevronRight size={15} />
          </button>
        </div>

        <input
          type="text"
          className={styles.empSelect}
          style={{ minWidth: '200px', maxWidth: '240px', borderRadius: '6px', border: '1px solid #cbd5e1', background: '#fff' }}
          placeholder="Search employee name (leave blank for all)"
          value={searchEmpText}
          onChange={(e) => setSearchEmpText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleViewClick();
            }
          }}
        />

        <button type="button" className={styles.viewBtn} onClick={handleViewClick} disabled={isLoading}>
          {isLoading ? <Loader2 size={14} className={styles.spinning} /> : <Search size={14} />}
          <span>View</span>
        </button>
      </div>

      {isLoading && ctxData.employees.length === 0 ? (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px', padding: '3rem', color: '#64748b' }}>
          <Loader2 size={22} style={{ animation: 'spin 1s linear infinite' }} />
          <span>Loading live monthly attendance from database...</span>
        </div>
      ) : filteredEmployees.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '2.5rem', color: '#64748b', background: '#fff', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
          No employees found matching the selected company filters.
        </div>
      ) : viewMode === 'all' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {filteredEmployees.map((emp) => {
            const { calendarWeeks, monthlySummary } = buildEmployeeCalendar(emp);
            return (
              <div
                key={emp.id}
                style={{
                  background: '#fff',
                  border: '1px solid #e2e8f0',
                  borderRadius: '10px',
                  padding: '16px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '12px'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
                  <div
                    style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer' }}
                    onClick={() => {
                      setSelectedEmpCode(emp.code);
                      setSearchEmpText(emp.name);
                      setViewMode('single');
                    }}
                  >
                    <div className={styles.empAvatar} style={{ width: 38, height: 38, fontSize: 13 }}>
                      {emp.photo ? <img src={emp.photo} alt={emp.name} /> : getInitials(emp.name)}
                    </div>
                    <div>
                      <strong style={{ fontSize: '14px', color: '#0f172a' }}>{emp.name}</strong>{' '}
                      <span style={{ fontSize: '12px', color: '#64748b' }}>({emp.code})</span>
                      <div style={{ fontSize: '11.5px', color: '#64748b' }}>
                        {emp.department} · {emp.designation} · {emp.location || '—'} · Shift: {emp.shiftName}
                      </div>
                    </div>
                  </div>
                  <div className={styles.summaryBar} style={{ margin: 0 }}>
                    <span className={styles.summaryPill} style={{ background: '#ff7777' }}>Absent: {monthlySummary.A}</span>
                    <span className={styles.summaryPill} style={{ background: '#73dbe7' }}>Present: {monthlySummary.P}</span>
                    <span className={styles.summaryPill} style={{ background: '#fde68a' }}>Late: {monthlySummary.L}</span>
                    <span className={styles.summaryPill} style={{ background: '#93c5fd' }}>Half Day: {monthlySummary.HD}</span>
                    <span className={styles.summaryPill} style={{ background: '#eb4888', color: '#fff' }}>Leave: {monthlySummary.UL}</span>
                    <span className={styles.summaryPill} style={{ background: '#b0b3b8' }}>Week Off: {monthlySummary.W}</span>
                  </div>
                </div>
                <div className={styles.calendarWrap}>
                  <table className={styles.calendarGrid}>
                    <thead>
                      <tr>
                        {WEEKDAYS.map((wd) => (
                          <th key={wd}>{wd}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {calendarWeeks.map((week, wIdx) => (
                        <tr key={`${emp.id}-w-${wIdx}`}>
                          {week.map((cell) => {
                            if (cell.empty) return <td key={cell.key} className={styles.emptyDayCell} />;
                            return (
                              <td
                                key={cell.key}
                                className={getCellClass(cell.code)}
                                onClick={() => openDayUpdateModal(emp, cell)}
                                title={`Click to edit ${formatMixedDate(cell.iso)}`}
                              >
                                <div className={styles.dayCellInner}>
                                  <span className={styles.dayCircle}>{cell.dayNum}</span>
                                  {cell.code && <span className={styles.dayStatusCode}>{cell.code}</span>}
                                </div>
                                {cell.hasPunch && <Clock size={12} className={styles.punchClockIcon} />}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* Single Employee Info Panel + Calendar */
        <div className={styles.mainGrid}>
          {selectedEmployee && (
            <div className={styles.empProfileCard}>
              <div className={styles.empProfileTop}>
                <div className={styles.empAvatar}>
                  {selectedEmployee.photo ? (
                    <img src={selectedEmployee.photo} alt={selectedEmployee.name} />
                  ) : (
                    getInitials(selectedEmployee.name)
                  )}
                </div>
                <div className={styles.empProfileName}>
                  <strong>{selectedEmployee.name}</strong>
                  <span>{selectedEmployee.code}</span>
                </div>
              </div>

              <div className={styles.empDetailsGrid}>
                <div className={styles.detailItem}>
                  <span className={styles.detailLabel}>Date of Joining</span>
                  <span className={styles.detailVal}>
                    {formatMixedDate(selectedEmployee.joiningDate)}
                  </span>
                </div>
                <div className={styles.detailItem}>
                  <span className={styles.detailLabel}>Date of Exit</span>
                  <span className={styles.detailVal}>
                    {selectedEmployee.exitDate ? formatMixedDate(selectedEmployee.exitDate) : '-'}
                  </span>
                </div>
                <div className={styles.detailItem}>
                  <span className={styles.detailLabel}>Location</span>
                  <span className={styles.detailVal}>{selectedEmployee.location || '—'}</span>
                </div>
                <div className={styles.detailItem}>
                  <span className={styles.detailLabel}>Department</span>
                  <span className={styles.detailVal}>{selectedEmployee.department}</span>
                </div>
                <div className={styles.detailItem}>
                  <span className={styles.detailLabel}>Designation</span>
                  <span className={styles.detailVal}>{selectedEmployee.designation}</span>
                </div>
                <div className={styles.detailItem}>
                  <span className={styles.detailLabel}>Default Shift</span>
                  <span className={styles.detailVal}>
                    {selectedEmployee.shiftName}
                    {selectedEmployee.shiftTiming ? ` (${selectedEmployee.shiftTiming})` : ''}
                  </span>
                </div>
              </div>

              <div className={styles.profileActions}>
                <button
                  type="button"
                  className={styles.replaceBtn}
                  onClick={() => setReplaceModalOpen(true)}
                  disabled={isPeriodClosed}
                >
                  <Zap size={14} />
                  <span>Replace</span>
                </button>
                <button
                  type="button"
                  className={styles.recalcBtn}
                  onClick={handleRecalculate}
                  disabled={isRecalculating || isPeriodClosed}
                >
                  {isRecalculating ? (
                    <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} />
                  ) : (
                    <RefreshCw size={14} />
                  )}
                  <span>{isRecalculating ? 'Recalculating...' : 'Recalculate'}</span>
                </button>
              </div>
            </div>
          )}

          {/* Right Calendar View + Monthly Summary */}
          <div className={styles.calendarArea}>
            <div className={styles.calendarWrap}>
              <table className={styles.calendarGrid}>
                <thead>
                  <tr>
                    {WEEKDAYS.map((wd) => (
                      <th key={wd}>{wd}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {singleEmpCalendar.calendarWeeks.map((week, wIdx) => (
                    <tr key={`week-${wIdx}`}>
                      {week.map((cell) => {
                        if (cell.empty) {
                          return <td key={cell.key} className={styles.emptyDayCell} />;
                        }
                        return (
                          <td
                            key={cell.key}
                            className={getCellClass(cell.code)}
                            onClick={() => openDayUpdateModal(selectedEmployee, cell)}
                            title={`Click to edit ${formatMixedDate(cell.iso)}`}
                          >
                            <div className={styles.dayCellInner}>
                              <span className={styles.dayCircle}>{cell.dayNum}</span>
                              {cell.code && (
                                <span className={styles.dayStatusCode}>{cell.code}</span>
                              )}
                            </div>
                            {cell.hasPunch && (
                              <Clock size={12} className={styles.punchClockIcon} />
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className={styles.summaryBar}>
              <span className={styles.summaryTitle}>Monthly Summary:</span>
              <span className={styles.summaryPill} style={{ background: '#ff7777' }}>
                Absent: {singleEmpCalendar.monthlySummary.A}
              </span>
              <span className={styles.summaryPill} style={{ background: '#73dbe7' }}>
                Present: {singleEmpCalendar.monthlySummary.P}
              </span>
              <span className={styles.summaryPill} style={{ background: '#fde68a' }}>
                Late: {singleEmpCalendar.monthlySummary.L}
              </span>
              <span className={styles.summaryPill} style={{ background: '#93c5fd' }}>
                Half Day: {singleEmpCalendar.monthlySummary.HD}
              </span>
              <span className={styles.summaryPill} style={{ background: '#86efac' }}>
                Holiday: {singleEmpCalendar.monthlySummary.H}
              </span>
              <span className={styles.summaryPill} style={{ background: '#eb4888', color: '#fff' }}>
                Leave: {singleEmpCalendar.monthlySummary.UL}
              </span>
              <span className={styles.summaryPill} style={{ background: '#b0b3b8' }}>
                Week Off: {singleEmpCalendar.monthlySummary.W}
              </span>
            </div>
          </div>
        </div>
      )}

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

      {/* Full Update Attendance Modal */}
      {dayModal && (
        <div className={styles.modalBackdrop} onClick={() => !isSavingDay && setDayModal(null)}>
          <form
            className={styles.modalBox}
            style={{ maxWidth: '640px', maxHeight: '90vh', overflowY: 'auto' }}
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSaveDayStatus}
          >
            <div className={styles.modalHeader}>
              <div>
                <h3>Update Attendance — {formatMixedDate(dayModal.iso)}</h3>
                <span style={{ fontSize: '12px', color: '#64748b' }}>
                  {dayModal.emp.name} ({dayModal.emp.code})
                </span>
              </div>
              <button
                type="button"
                className={styles.closeBtn}
                onClick={() => !isSavingDay && setDayModal(null)}
              >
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

              {/* Assigned Shift */}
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

              {/* Mark Half-Day Checkbox + Attendance Type */}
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

              {/* Live Leave Balances as of date */}
              <div style={{ background: '#f8fafc', padding: '10px 12px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                <div style={{ fontSize: '12px', fontWeight: 600, color: '#475569', marginBottom: '6px' }}>
                  Leave Balances (as of {formatMixedDate(dayModal.iso)})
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

              {/* Time Punches */}
              <div className={styles.modalRow}>
                <label>Time Punches</label>
                <div style={{ border: '1px solid #e2e8f0', borderRadius: '8px', padding: '10px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {(dayModal.punches || []).length === 0 ? (
                    <span style={{ fontSize: '12px', color: '#94a3b8' }}>No punches recorded for this date.</span>
                  ) : (
                    dayModal.punches.map((p, idx) => (
                      <div key={idx} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '12.5px', background: '#f8fafc', padding: '6px 10px', borderRadius: '6px' }}>
                        <span>
                          <strong>{p.time}</strong>{' '}
                          <span style={{ color: '#64748b' }}>({p.type || 'Biometric'})</span>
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

              {/* Time Strikes */}
              {Array.isArray(dayModal.strikes) && dayModal.strikes.length > 0 && (
                <div className={styles.modalRow}>
                  <label>Time Strikes</label>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                    {dayModal.strikes.map((st, idx) => (
                      <span
                        key={idx}
                        style={{
                          fontSize: '11.5px',
                          fontWeight: 600,
                          padding: '3px 8px',
                          borderRadius: '6px',
                          background: '#fef3c7',
                          color: '#92400e'
                        }}
                      >
                        {st}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Overtime Calculation (Hours & Minutes) */}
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

              {/* System Remarks & Internal Remarks */}
              <div className={styles.modalRow}>
                <label>System Remarks (Visible to Employee)</label>
                <input
                  type="text"
                  className={styles.modalInput}
                  placeholder="Auto-generated or employee-visible note"
                  value={dayModal.systemRemarks}
                  onChange={(e) => setDayModal((d) => ({ ...d, systemRemarks: e.target.value }))}
                />
              </div>

              <div className={styles.modalRow}>
                <label>Internal Remarks (HR / Admin Only)</label>
                <input
                  type="text"
                  className={styles.modalInput}
                  placeholder="Private audit note for HR/Admin"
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
                disabled={isSavingDay || isPeriodClosed}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              >
                {isSavingDay && <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} />}
                <span>{isSavingDay ? 'Saving...' : 'Save'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Replace Status Modal */}
      {replaceModalOpen && (
        <div className={styles.modalBackdrop} onClick={() => !isReplacing && setReplaceModalOpen(false)}>
          <form
            className={styles.modalBox}
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleApplyReplace}
          >
            <div className={styles.modalHeader}>
              <h3>Replace Attendance ({formatMonthBadge(selectedMonth)})</h3>
              <button
                type="button"
                className={styles.closeBtn}
                onClick={() => !isReplacing && setReplaceModalOpen(false)}
              >
                <X size={18} />
              </button>
            </div>
            <div className={styles.modalBody}>
              <div className={styles.modalRow}>
                <label>Replace From Status</label>
                <select
                  className={styles.modalInput}
                  value={replaceForm.fromCode}
                  onChange={(e) => setReplaceForm((f) => ({ ...f, fromCode: e.target.value }))}
                >
                  {STATUS_OPTIONS.map((opt) => (
                    <option key={opt.code} value={opt.code}>
                      {opt.code} - {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className={styles.modalRow}>
                <label>Replace With Status</label>
                <select
                  className={styles.modalInput}
                  value={replaceForm.toCode}
                  onChange={(e) => setReplaceForm((f) => ({ ...f, toCode: e.target.value }))}
                >
                  {STATUS_OPTIONS.map((opt) => (
                    <option key={opt.code} value={opt.code}>
                      {opt.code} - {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className={styles.modalRow}>
                <label>Internal Remarks</label>
                <input
                  type="text"
                  className={styles.modalInput}
                  placeholder="Optional reason for bulk status replace"
                  value={replaceForm.internalRemarks}
                  onChange={(e) => setReplaceForm((f) => ({ ...f, internalRemarks: e.target.value }))}
                />
              </div>
            </div>
            <div className={styles.modalFooter}>
              <button
                type="button"
                className={styles.cancelBtn}
                onClick={() => setReplaceModalOpen(false)}
                disabled={isReplacing}
              >
                Cancel
              </button>
              <button type="submit" className={styles.saveBtn} disabled={isReplacing}>
                {isReplacing ? 'Replacing...' : 'Replace All'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Export Modal */}
      {exportModalOpen && (
        <div className={styles.modalBackdrop} onClick={() => setExportModalOpen(false)}>
          <form
            className={styles.cleanModalBox}
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleExportSubmit}
          >
            <div className={styles.cleanModalHeader}>
              <button
                type="button"
                className={styles.closeBtn}
                onClick={() => setExportModalOpen(false)}
                aria-label="Close"
              >
                <X size={20} />
              </button>
            </div>
            <div className={styles.cleanModalBody}>
              <div className={styles.cleanRow}>
                <label>Period</label>
                <strong className={styles.periodBold}>{formatMonthBadge(selectedMonth)}</strong>
              </div>
              <div className={styles.cleanRow}>
                <label>Client / Business Unit</label>
                <select
                  className={styles.modalInput}
                  value={exportFilters.client}
                  onChange={(e) => setExportFilters((f) => ({ ...f, client: e.target.value }))}
                >
                  <option value="all">All Clients</option>
                  {(ctxData.clients || []).map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>
              <div className={styles.cleanRow}>
                <label>Location</label>
                <select
                  className={styles.modalInput}
                  value={exportFilters.location}
                  onChange={(e) => setExportFilters((f) => ({ ...f, location: e.target.value }))}
                >
                  <option value="all">All Locations</option>
                  {(ctxData.locations || []).map((loc) => (
                    <option key={loc} value={loc}>
                      {loc}
                    </option>
                  ))}
                </select>
              </div>
              <div className={styles.cleanRow}>
                <label>Department</label>
                <select
                  className={styles.modalInput}
                  value={exportFilters.department}
                  onChange={(e) => setExportFilters((f) => ({ ...f, department: e.target.value }))}
                >
                  <option value="all">All Departments</option>
                  {(ctxData.departments || []).map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className={styles.cleanModalFooter}>
              <button
                type="button"
                className={styles.closeLinkBtn}
                onClick={() => setExportModalOpen(false)}
              >
                Close
              </button>
              <button type="submit" className={styles.saveBtn} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Download size={14} />
                <span>Export</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Upload Modal */}
      {uploadModalOpen && (
        <div className={styles.modalBackdrop} onClick={() => !isUploading && setUploadModalOpen(false)}>
          <form
            className={styles.cleanModalBox}
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleUploadSubmit}
          >
            <div className={styles.cleanModalHeader}>
              <button
                type="button"
                className={styles.closeBtn}
                onClick={() => !isUploading && setUploadModalOpen(false)}
                aria-label="Close"
              >
                <X size={20} />
              </button>
            </div>
            <div className={styles.cleanModalBody}>
              <div className={styles.cleanRow}>
                <label>Select File</label>
                <label className={styles.filePickerBox}>
                  <input
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                  />
                  <span className={styles.fileChooseBtn}>Choose File</span>
                  <span className={styles.fileNameText}>
                    {uploadFile ? uploadFile.name : 'No file chosen'}
                  </span>
                </label>
              </div>

              <div className={styles.importTypesSection}>
                <div className={styles.importTypesHeading}>
                  <span>Select Attendance Types to Import</span>
                  <span
                    className={styles.infoDot}
                    title="Only toggled attendance types will be imported from the uploaded file."
                  >
                    i
                  </span>
                </div>
                <div className={styles.importTypesList}>
                  {STATUS_OPTIONS.map((opt) => {
                    const checked = Boolean(importTypes[opt.code]);
                    return (
                      <label key={opt.code} className={styles.importTypeItem}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setImportTypes((prev) => ({
                              ...prev,
                              [opt.code]: !prev[opt.code]
                            }))
                          }
                        />
                        <span
                          className={`${styles.toggleTrack} ${
                            checked ? styles.toggleTrackOn : ''
                          }`}
                        >
                          <span className={styles.toggleThumb} />
                        </span>
                        <span className={styles.importTypeLabel}>
                          {opt.code} - {opt.label}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className={styles.uploadNoteBanner}>
                <strong>Note:</strong> Uploading attendance here cannot check for available balance
                of leaves in employee&apos;s account. Even if there is no balance available, the
                leave(s) will be marked, resulting in negative balance.
              </div>
            </div>
            <div className={styles.cleanModalFooter}>
              <button
                type="button"
                className={styles.closeLinkBtn}
                onClick={() => setUploadModalOpen(false)}
                disabled={isUploading}
              >
                Close
              </button>
              <button
                type="submit"
                className={styles.saveBtn}
                disabled={isUploading}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
              >
                {isUploading ? (
                  <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} />
                ) : (
                  <Upload size={14} />
                )}
                <span>{isUploading ? 'Uploading...' : 'Upload'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

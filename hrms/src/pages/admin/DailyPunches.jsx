import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Building2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Download,
  Edit3,
  Fingerprint,
  Info,
  KeyRound,
  Loader2,
  Lock,
  MapPin,
  MoreHorizontal,
  Plus,
  QrCode,
  ScanFace,
  Search,
  Trash2,
  Upload,
  User,
  X
} from 'lucide-react';
import * as XLSX from 'xlsx';
import AdminLayout from '../../components/layout/AdminLayout';
import Toast from '../../components/common/Toast';
import { useCompany } from '../../context/CompanyContext';
import attendanceService from '../../services/attendanceService';
import styles from './DailyPunches.module.css';

const PAGE_SIZE = 10;
const DEFAULT_PUNCH_METHODS = ['Biometric', 'QR', 'Remote', 'Face', 'Manual'];

const shiftIsoDate = (isoDate, delta) => {
  const [y, m, day] = String(isoDate || '').split('-').map(Number);
  if (!y || !m || !day) return isoDate;
  const d = new Date(y, m - 1, day + delta);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const formatMixedDate = (isoDate) => {
  if (!isoDate) return '—';
  const d = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(d.getTime())) return isoDate;
  const day = String(d.getDate()).padStart(2, '0');
  const mon = d.toLocaleString('en-US', { month: 'short' });
  const yr = d.getFullYear();
  return `${day}-${mon}-${yr}`;
};

const formatTime24Sec = (val) => {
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
  if (hms) {
    return `${hms[1].padStart(2, '0')}:${hms[2]}:${hms[3] || '00'}`;
  }
  return s;
};

const toMinutes = (t) => {
  if (!t) return null;
  const clean = String(t).trim();
  const ampmMatch = clean.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)$/i);
  if (ampmMatch) {
    let hh = parseInt(ampmMatch[1], 10);
    const mm = parseInt(ampmMatch[2], 10);
    const mer = ampmMatch[3].toUpperCase();
    if (mer === 'PM' && hh < 12) hh += 12;
    if (mer === 'AM' && hh === 12) hh = 0;
    return hh * 60 + mm;
  }
  const hmsMatch = clean.match(/^(\d{1,2}):(\d{2})/);
  if (!hmsMatch) return null;
  return parseInt(hmsMatch[1], 10) * 60 + parseInt(hmsMatch[2], 10);
};

const calcDurationHHMM = (startTime, endTime, padHour = false) => {
  const sMin = toMinutes(startTime);
  const eMin = toMinutes(endTime);
  if (sMin === null || eMin === null) return '0:00';
  let diff = eMin - sMin;
  if (diff < 0) diff += 24 * 60;
  const hrs = Math.floor(diff / 60);
  const mins = diff % 60;
  const hLabel = padHour ? String(hrs).padStart(2, '0') : String(hrs);
  return `${hLabel}:${String(mins).padStart(2, '0')}`;
};

const formatWorkingHoursColon = (workingHoursStr, inTime, outTime) => {
  if (workingHoursStr) {
    const hm = String(workingHoursStr).match(/(\d+)\s*h\s*(\d+)\s*m/i);
    if (hm) {
      return `${Number(hm[1])}:${String(Number(hm[2])).padStart(2, '0')}`;
    }
    const colon = String(workingHoursStr).match(/^(\d+):(\d{2})$/);
    if (colon) return workingHoursStr;
  }
  if (inTime && outTime && inTime !== outTime) {
    return calcDurationHHMM(inTime, outTime, false);
  }
  return '0:00';
};

const getPunchIcon = (method) => {
  const m = String(method || '').toLowerCase();
  if (m.includes('qr')) return QrCode;
  if (m.includes('finger') || m.includes('bio')) return Fingerprint;
  if (m.includes('face')) return ScanFace;
  if (m.includes('rfid')) return CreditCard;
  if (m.includes('pin')) return KeyRound;
  if (m.includes('geo') || m.includes('mobile') || m.includes('remote')) return MapPin;
  return Edit3;
};

export default function DailyPunches() {
  const location = useLocation();
  const navigate = useNavigate();
  const isUserView = location.pathname.startsWith('/user');
  const { activeCompany } = useCompany();
  const companyId = activeCompany?.companyId || activeCompany?.id || activeCompany?._id || '';

  const [ctxData, setCtxData] = useState({
    employees: [],
    clients: [],
    locations: [],
    costCenters: [],
    departments: [],
    terminals: [],
    punchMethods: DEFAULT_PUNCH_METHODS,
    shifts: [],
    holidays: [],
    approvedLeaves: [],
    records: [],
    isClosed: false,
    closedPeriodLabel: ''
  });
  const [loading, setLoading] = useState(true);

  // Filters
  const [selectedDate, setSelectedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [clientFilter, setClientFilter] = useState('all');
  const [locationFilter, setLocationFilter] = useState('all');
  const [costCenterFilter, setCostCenterFilter] = useState('all');
  const [deptFilter, setDeptFilter] = useState('all');
  const [terminalFilter, setTerminalFilter] = useState('all');
  const [methodFilter, setMethodFilter] = useState('all');
  const [radioFilter, setRadioFilter] = useState('all'); // 'all' | 'late' | 'absent' | 'no_punches'
  const [empSearch, setEmpSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');

  const [page, setPage] = useState(1);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const optionsRef = useRef(null);

  // Add / View Punch Modals
  const [addModalRow, setAddModalRow] = useState(null);
  const [punchForm, setPunchForm] = useState({
    date: new Date().toISOString().slice(0, 10),
    hh: '09',
    mm: '00',
    ss: '00',
    method: 'Manual',
    direction: '',
    remarks: ''
  });
  const [isSavingPunch, setIsSavingPunch] = useState(false);

  const [viewModalRow, setViewModalRow] = useState(null);
  const [deletingPunchIdx, setDeletingPunchIdx] = useState(null);

  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [uploadPeriodDate, setUploadPeriodDate] = useState(() => new Date().toISOString().slice(0, 7));
  const [uploadFile, setUploadFile] = useState(null);
  const [uploadFormat, setUploadFormat] = useState('Excel Template');
  const [isUploading, setIsUploading] = useState(false);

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
        costCenters: [],
        departments: [],
        terminals: [],
        punchMethods: DEFAULT_PUNCH_METHODS,
        shifts: [],
        holidays: [],
        approvedLeaves: [],
        records: [],
        isClosed: false,
        closedPeriodLabel: ''
      });
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const data = await attendanceService.getDailyAttendanceContext(companyId, selectedDate);
      setCtxData({
        employees: Array.isArray(data?.employees) ? data.employees : [],
        clients: Array.isArray(data?.clients) ? data.clients : [],
        locations: Array.isArray(data?.locations) ? data.locations : [],
        costCenters: Array.isArray(data?.costCenters) ? data.costCenters : [],
        departments: Array.isArray(data?.departments) ? data.departments : [],
        terminals: Array.isArray(data?.terminals) ? data.terminals : [],
        punchMethods:
          Array.isArray(data?.punchMethods) && data.punchMethods.length > 0
            ? data.punchMethods
            : DEFAULT_PUNCH_METHODS,
        shifts: Array.isArray(data?.shifts) ? data.shifts : [],
        holidays: Array.isArray(data?.holidays) ? data.holidays : [],
        approvedLeaves: Array.isArray(data?.approvedLeaves) ? data.approvedLeaves : [],
        records: Array.isArray(data?.records) ? data.records : [],
        isClosed: Boolean(data?.isClosed),
        closedPeriodLabel: data?.closedPeriodLabel || ''
      });
    } catch (err) {
      console.error('Failed to load daily punches:', err);
      setToast({
        show: true,
        message: err?.message || 'Failed to load daily punches from database.',
        type: 'error'
      });
    } finally {
      setLoading(false);
    }
  }, [companyId, selectedDate]);

  // Reset filters & modals when company switches
  useEffect(() => {
    setClientFilter('all');
    setLocationFilter('all');
    setCostCenterFilter('all');
    setDeptFilter('all');
    setTerminalFilter('all');
    setMethodFilter('all');
    setRadioFilter('all');
    setEmpSearch('');
    setAppliedSearch('');
    setAddModalRow(null);
    setViewModalRow(null);
  }, [companyId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const combinedRows = useMemo(() => {
    const isCompanyHoliday = (ctxData.holidays || []).length > 0;
    const isSunday = new Date(`${selectedDate}T00:00:00`).getDay() === 0;

    return (ctxData.employees || []).map((emp) => {
      const code = emp.code || emp.employeeId;
      const empId = emp.employeeId || code;

      const rec =
        (ctxData.records || []).find((r) => {
          const rCode = String(r.employeeCode || r.employeeId || '').toLowerCase();
          const rName = String(r.employeeName || '').toLowerCase();
          return (
            rCode === String(empId).toLowerCase() ||
            rCode === String(code).toLowerCase() ||
            rName === String(emp.name || '').toLowerCase()
          );
        }) || null;

      const approvedLeave =
        (ctxData.approvedLeaves || []).find((lv) => {
          const lid = String(lv.employeeId || '').toLowerCase();
          return lid === String(empId).toLowerCase() || lid === String(code).toLowerCase();
        }) || null;

      let punches = [];
      if (rec) {
        if (Array.isArray(rec.punches) && rec.punches.length > 0) {
          punches = rec.punches.map((p, idx) => ({
            id: p._id || `p-${rec.id || code}-${idx}`,
            index: idx,
            direction: p.direction || (idx === 0 ? 'Check-In' : 'Check-Out'),
            time: formatTime24Sec(p.time),
            method: p.type || rec.punchMethod || 'Biometric',
            deviceName: p.terminal || rec.deviceName || 'Attendance Device',
            note: p.note || ''
          }));
        } else {
          const inT = rec.checkIn || rec.inTime;
          const outT = rec.checkOut || rec.outTime;
          if (inT) {
            punches.push({
              id: `in-${rec.id || code}`,
              index: 0,
              direction: 'Check-In',
              time: formatTime24Sec(inT),
              method: rec.punchMethod || 'Biometric',
              deviceName: rec.deviceName || 'Attendance Device',
              note: ''
            });
          }
          if (outT) {
            punches.push({
              id: `out-${rec.id || code}`,
              index: inT ? 1 : 0,
              direction: 'Check-Out',
              time: formatTime24Sec(outT),
              method: rec.punchMethod || 'Biometric',
              deviceName: rec.deviceName || 'Attendance Device',
              note: ''
            });
          }
        }
      }

      const inPunch = punches.find((p) => p.direction === 'Check-In') || punches[0] || null;
      const outPunch =
        punches.length >= 2
          ? [...punches].reverse().find((p) => p.direction === 'Check-Out') || punches[punches.length - 1]
          : null;

      const shiftStart = emp.shiftStart || '09:00 AM';
      const shiftEnd = emp.shiftEnd || '06:00 PM';
      const shiftTime = rec?.shiftTiming || `${shiftStart} - ${shiftEnd}`;
      const shiftDuration = calcDurationHHMM(shiftStart, shiftEnd, true);
      const workDuration = formatWorkingHoursColon(
        rec?.workingHours,
        inPunch?.time,
        outPunch?.time
      );

      // Attendance code mapping matching HRMS spec: P, PA, L, A, W, H, or leave code (CL, EL, SL, CO, UL)
      const recStatusLower = String(rec?.status || '').toLowerCase();
      let attendanceCode = 'A';
      let attendanceType = 'absent';

      if (rec) {
        if (recStatusLower === 'late' || Number(rec.lateMinutes || 0) > 0) {
          attendanceCode = 'L';
          attendanceType = 'late';
        } else if (recStatusLower === 'halfday' || recStatusLower === 'half-day' || rec.isHalfDay) {
          attendanceCode = 'PA';
          attendanceType = 'half';
        } else if (recStatusLower === 'present') {
          attendanceCode = 'P';
          attendanceType = 'present';
        } else if (recStatusLower === 'holiday') {
          attendanceCode = 'H';
          attendanceType = 'holiday';
        } else if (recStatusLower === 'weekoff' || recStatusLower === 'week-off') {
          attendanceCode = 'W';
          attendanceType = 'weekoff';
        } else if (recStatusLower === 'onleave' || recStatusLower === 'leave') {
          attendanceCode = String(rec.leaveCode || approvedLeave?.leaveCode || 'CL').toUpperCase();
          attendanceType = 'leave';
        } else if (punches.length > 0) {
          attendanceCode = 'P';
          attendanceType = 'present';
        }
      } else if (approvedLeave) {
        attendanceCode = String(approvedLeave.leaveCode || 'CL').toUpperCase();
        attendanceType = 'leave';
      } else if (isCompanyHoliday) {
        attendanceCode = 'H';
        attendanceType = 'holiday';
      } else if (isSunday || String(emp.rosterStatus || '').toLowerCase() === 'weekoff') {
        attendanceCode = 'W';
        attendanceType = 'weekoff';
      }

      return {
        id: emp.id || code,
        employeeId: empId,
        employeeCode: code,
        employeeName: emp.name || code,
        designation: emp.designation || 'Staff',
        department: emp.department || 'Operations',
        client: emp.clientName || '—',
        location: emp.location || '—',
        costCenter: emp.costCenter || '—',
        shiftName: rec?.shiftName || emp.shiftName || 'Morning Shift',
        shiftTime,
        shiftDuration,
        workDuration,
        punches,
        inPunch,
        outPunch,
        attendanceCode,
        attendanceType
      };
    });
  }, [ctxData, selectedDate]);

  // Keep viewModalRow synced with freshly saved MongoDB data
  useEffect(() => {
    if (!viewModalRow) return;
    const updated = combinedRows.find((r) => r.employeeCode === viewModalRow.employeeCode);
    if (updated) setViewModalRow(updated);
  }, [combinedRows, viewModalRow]);

  const filteredRows = useMemo(() => {
    const q = appliedSearch.trim().toLowerCase();
    return combinedRows.filter((row) => {
      if (clientFilter !== 'all' && row.client !== clientFilter) return false;
      if (locationFilter !== 'all' && row.location !== locationFilter) return false;
      if (costCenterFilter !== 'all' && row.costCenter !== costCenterFilter) return false;
      if (deptFilter !== 'all' && row.department !== deptFilter) return false;
      if (terminalFilter !== 'all' && !row.punches.some((p) => p.deviceName === terminalFilter)) {
        return false;
      }
      if (methodFilter !== 'all' && !row.punches.some((p) => p.method === methodFilter)) {
        return false;
      }
      if (radioFilter === 'late' && row.attendanceType !== 'late') return false;
      if (radioFilter === 'absent' && row.attendanceType !== 'absent') return false;
      if (radioFilter === 'no_punches' && row.punches.length > 0) return false;
      if (q) {
        const matchName = row.employeeName.toLowerCase().includes(q);
        const matchCode = row.employeeCode.toLowerCase().includes(q);
        if (!matchName && !matchCode) return false;
      }
      return true;
    });
  }, [
    combinedRows,
    clientFilter,
    locationFilter,
    costCenterFilter,
    deptFilter,
    terminalFilter,
    methodFilter,
    radioFilter,
    appliedSearch
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const paginatedRows = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filteredRows.slice(start, start + PAGE_SIZE);
  }, [filteredRows, page]);

  useEffect(() => {
    setPage(1);
  }, [
    clientFilter,
    locationFilter,
    costCenterFilter,
    deptFilter,
    terminalFilter,
    methodFilter,
    radioFilter,
    appliedSearch,
    selectedDate
  ]);

  const handleSearchSubmit = (e) => {
    e?.preventDefault();
    setAppliedSearch(empSearch.trim());
  };

  const handleOpenAddPunch = (row) => {
    setAddModalRow(row);
    setPunchForm({
      date: selectedDate,
      hh: '09',
      mm: '00',
      ss: '00',
      method: 'Manual',
      direction: '',
      remarks: ''
    });
  };

  const handleSaveManualPunch = async (e) => {
    e.preventDefault();
    if (!addModalRow || isSavingPunch) return;
    if (ctxData.isClosed) {
      setToast({
        show: true,
        message: `Period ${ctxData.closedPeriodLabel || ''} is Closed. Reopen it in Payroll > Periods first.`,
        type: 'error'
      });
      return;
    }

    setIsSavingPunch(true);
    try {
      const formatted = `${punchForm.hh}:${punchForm.mm}:${punchForm.ss}`;
      const res = await attendanceService.insertDailyPunch(companyId, {
        employeeId: addModalRow.employeeId || addModalRow.employeeCode,
        date: punchForm.date || selectedDate,
        time: formatted,
        method: punchForm.method || 'Manual',
        direction: punchForm.direction || '',
        terminal: 'Manual Entry',
        remarks: punchForm.remarks
      });
      setAddModalRow(null);
      setToast({
        show: true,
        message: res?.message || `Punch saved in database for ${addModalRow.employeeName}.`,
        type: 'success'
      });
      await loadData();
    } catch (err) {
      setToast({
        show: true,
        message: err?.message || 'Failed to save punch in database.',
        type: 'error'
      });
    } finally {
      setIsSavingPunch(false);
    }
  };

  const handleDeletePunch = async (row, punch) => {
    if (!row || deletingPunchIdx !== null) return;
    if (ctxData.isClosed) {
      setToast({
        show: true,
        message: `Period ${ctxData.closedPeriodLabel || ''} is Closed. Reopen it in Payroll > Periods first.`,
        type: 'error'
      });
      return;
    }

    setDeletingPunchIdx(punch.index);
    try {
      const res = await attendanceService.deleteDailyPunch(companyId, {
        employeeId: row.employeeId || row.employeeCode,
        date: selectedDate,
        punchIndex: punch.index,
        punchId: punch.id
      });
      setToast({
        show: true,
        message: res?.message || 'Punch deleted and attendance recalculated.',
        type: 'warning'
      });
      await loadData();
    } catch (err) {
      setToast({
        show: true,
        message: err?.message || 'Failed to delete punch.',
        type: 'error'
      });
    } finally {
      setDeletingPunchIdx(null);
    }
  };

  const handleExportExcel = () => {
    const rows = filteredRows.map((r, i) => ({
      SN: i + 1,
      'Employee ID': r.employeeCode,
      'Employee Name': r.employeeName,
      Designation: r.designation,
      Department: r.department,
      'Business Unit / Client': r.client,
      Location: r.location,
      Date: formatMixedDate(selectedDate),
      Shift: r.shiftTime,
      'First Punch (IN)': r.inPunch?.time || '—',
      'Last Punch (OUT)': r.outPunch?.time || '—',
      'All Punches':
        r.punches
          .map((p) => `${p.direction === 'Check-In' ? 'IN' : 'OUT'}: ${p.time} (${p.method || 'Manual'})`)
          .join(' | ') || 'No Punches',
      'Shift Duration': r.shiftDuration,
      'Work Duration': r.workDuration,
      Attendance: r.attendanceCode
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Daily Punches');
    XLSX.writeFile(wb, `Daily_Punches_${selectedDate}.xlsx`);
    setOptionsOpen(false);
    setToast({ show: true, message: 'Daily Punches Excel downloaded.', type: 'success' });
  };

  const shiftPeriodMonth = (ym, delta) => {
    const [y, m] = ym.split('-').map(Number);
    const d = new Date(y, (m || 1) - 1 + delta, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  };

  const formatPeriodLabel = (ym) => {
    const [y, m] = ym.split('-').map(Number);
    const d = new Date(y, (m || 1) - 1, 1);
    return `${d.toLocaleString('en-US', { month: 'short' }).toUpperCase()}-${y}`;
  };

  const handleDownloadTemplate = () => {
    const sampleEmp = ctxData.employees[0];
    const sample = [
      {
        'Employee ID': sampleEmp?.code || sampleEmp?.employeeId || 'EMP-001',
        Date: selectedDate,
        'Check-In': '09:00 AM',
        'Check-Out': '06:00 PM',
        Method: 'Manual',
        Terminal: 'Excel Import'
      }
    ];
    const ws = XLSX.utils.json_to_sheet(sample);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Punches Template');
    XLSX.writeFile(wb, `Daily_Punches_Template_${uploadPeriodDate}.xlsx`);
  };

  const handleUploadSubmit = async (e) => {
    e.preventDefault();
    if (!uploadFile || isUploading) {
      if (!uploadFile) {
        setToast({ show: true, message: 'Please select a file to upload.', type: 'error' });
      }
      return;
    }

    setIsUploading(true);
    try {
      const buf = await uploadFile.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const firstSheet = wb.Sheets[wb.SheetNames[0]];
      const rawRows = XLSX.utils.sheet_to_json(firstSheet);

      const formattedRows = rawRows
        .map((r) => ({
          employeeId: r['Employee ID'] || r.employeeId || r.empId || r.Code || '',
          date: r.Date || r.date || selectedDate,
          checkIn: r['Check-In'] || r.checkIn || r.inTime || '',
          checkOut: r['Check-Out'] || r.checkOut || r.outTime || '',
          method: r.Method || r.method || 'Manual',
          terminal: r.Terminal || r.terminal || 'Excel Import'
        }))
        .filter((r) => r.employeeId && (r.checkIn || r.checkOut));

      if (formattedRows.length === 0) {
        setToast({
          show: true,
          message: 'No valid rows with Employee ID and Check-In/Check-Out were found.',
          type: 'error'
        });
        setIsUploading(false);
        return;
      }

      const res = await attendanceService.uploadDailyPunchesExcel(companyId, {
        rows: formattedRows,
        defaultDate: selectedDate
      });
      setUploadModalOpen(false);
      setUploadFile(null);
      setToast({
        show: true,
        message: res?.message || `Imported ${res?.importedCount || formattedRows.length} punch record(s).`,
        type: 'success'
      });
      await loadData();
    } catch (err) {
      console.error('Upload parse/save error:', err);
      setToast({
        show: true,
        message: err?.message || 'Could not import the selected Excel file.',
        type: 'error'
      });
    } finally {
      setIsUploading(false);
    }
  };

  const getAttBadgeClass = (type) => {
    if (type === 'present') return styles.attPresent;
    if (type === 'late') return styles.attLate;
    if (type === 'half') return styles.attHalf;
    if (type === 'leave') return styles.attLeave;
    if (type === 'holiday') return styles.attHoliday;
    if (type === 'weekoff') return styles.attWeekOff;
    return styles.attAbsent;
  };

  const handleOpenEditMonthly = (row) => {
    const base = isUserView ? '/user/biometric-attendance' : '/admin/biometric-attendance';
    navigate(`${base}?tab=monthly&emp=${encodeURIComponent(row.employeeCode)}&date=${selectedDate}`);
  };

  return (
    <AdminLayout>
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
              <span className={styles.activeBreadcrumb}>Daily Punches</span>
            </nav>
            <h1 className={styles.pageTitle}>
              <Fingerprint size={18} />
              <span>Daily Punches</span>
            </h1>
            <p className={styles.pageSubtitle}>
              View, verify, and edit daily time punches for a single date.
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
                    setUploadFile(null);
                    setUploadModalOpen(true);
                  }}
                >
                  <Upload size={14} />
                  <span>Upload</span>
                </button>
                <button type="button" className={styles.optionsMenuItem} onClick={handleExportExcel}>
                  <Download size={14} />
                  <span>Download</span>
                </button>
              </div>
            )}
          </div>
        </header>

        {ctxData.isClosed && (
          <div className={styles.closedBanner}>
            <Lock size={15} />
            <span>
              Payroll Period <strong>{ctxData.closedPeriodLabel || selectedDate.slice(0, 7)}</strong> is Closed. Reopen it under Payroll &gt; Periods to add or delete punches.
            </span>
          </div>
        )}

        {/* Dynamic Company-Isolated Filter Dropdowns */}
        <div className={styles.dropdownsRow}>
          <div className={styles.filterField}>
            <label>Business Unit / Client</label>
            <select
              className={styles.filterSelect}
              value={clientFilter}
              onChange={(e) => setClientFilter(e.target.value)}
            >
              <option value="all">All Clients</option>
              {ctxData.clients.map((name) => (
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
              {ctxData.locations.map((loc) => (
                <option key={loc} value={loc}>
                  {loc}
                </option>
              ))}
            </select>
          </div>

          <div className={styles.filterField}>
            <label>Cost Center</label>
            <select
              className={styles.filterSelect}
              value={costCenterFilter}
              onChange={(e) => setCostCenterFilter(e.target.value)}
            >
              <option value="all">All Cost Centers</option>
              {ctxData.costCenters.map((cc) => (
                <option key={cc} value={cc}>
                  {cc}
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
              {ctxData.departments.map((d) => (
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
              {ctxData.terminals.map((dev) => (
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
              {ctxData.punchMethods.map((m) => (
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
                name="dailyPunchesFilter"
                checked={radioFilter === opt.key}
                onChange={() => setRadioFilter(opt.key)}
              />
              <span>{opt.label}</span>
            </label>
          ))}
        </div>

        {/* Date Stepper & Employee Search */}
        <form className={styles.actionFilterBar} onSubmit={handleSearchSubmit}>
          <div className={styles.dateStepper}>
            <button
              type="button"
              className={styles.stepperBtn}
              onClick={() => setSelectedDate((d) => shiftIsoDate(d, -1))}
              title="Previous Date"
            >
              <ChevronLeft size={15} />
            </button>
            <input
              type="date"
              className={styles.dateInput}
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
            />
            <button
              type="button"
              className={styles.stepperBtn}
              onClick={() => setSelectedDate((d) => shiftIsoDate(d, 1))}
              title="Next Date"
            >
              <ChevronRight size={15} />
            </button>
          </div>

          <div className={styles.searchGroup}>
            <input
              type="text"
              list="dailyPunchesEmpList"
              className={styles.empSearchInput}
              placeholder="Search Employee Name or ID..."
              value={empSearch}
              onChange={(e) => setEmpSearch(e.target.value)}
              aria-label="Search Employee Name"
            />
            <datalist id="dailyPunchesEmpList">
              {combinedRows.map((emp) => (
                <option key={emp.id} value={emp.employeeName}>
                  {emp.employeeName} ({emp.employeeCode})
                </option>
              ))}
            </datalist>
            <button type="submit" className={styles.viewBtn}>
              <Search size={14} />
              <span>View</span>
            </button>
          </div>
        </form>

        {/* Main Table */}
        <div className={styles.tableCard}>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>SN</th>
                  <th>EMPLOYEE</th>
                  <th>DEPUTATION</th>
                  <th style={{ textAlign: 'center' }}>SHIFT TIME &amp; PUNCHES</th>
                  <th style={{ textAlign: 'center' }}>DURATION</th>
                  <th style={{ textAlign: 'center' }}>ATTENDANCE</th>
                  <th style={{ textAlign: 'center' }}>ACTIONS</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={7} className={styles.emptyCell}>
                      <div className={styles.loadingWrap}>
                        <Loader2 size={18} className={styles.spinner} />
                        <span>Loading daily punches...</span>
                      </div>
                    </td>
                  </tr>
                ) : paginatedRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className={styles.emptyCell}>
                      No records found for the selected filters.
                    </td>
                  </tr>
                ) : (
                  paginatedRows.map((row, idx) => (
                    <tr key={`${row.id}-${idx}`}>
                      <td className={styles.snCell}>{(page - 1) * PAGE_SIZE + idx + 1}</td>
                      <td>
                        <div className={styles.empCell}>
                          <strong>{row.employeeName}</strong>
                          <span>{row.employeeCode}</span>
                        </div>
                      </td>
                      <td>
                        <div className={styles.deputationCell}>
                          <span className={styles.depLine}>
                            <User size={13} color="#0d9488" />
                            <span>{row.designation}</span>
                          </span>
                          <span className={styles.depLine}>
                            <Building2 size={13} color="#7c3aed" />
                            <span>{row.department}</span>
                          </span>
                          {(row.client !== '—' || row.location !== '—') && (
                            <span className={styles.depLine} style={{ color: '#64748b', fontSize: 12 }}>
                              <MapPin size={12} color="#64748b" />
                              <span>{row.client !== '—' ? row.client : row.location}</span>
                            </span>
                          )}
                        </div>
                      </td>
                      <td>
                        <div className={styles.shiftCell}>
                          <span className={styles.shiftPill} title={row.shiftName}>
                            {row.shiftTime}
                          </span>
                          {row.punches.length > 0 ? (
                            <div className={styles.punchPills}>
                              {row.punches.map((p) => {
                                const IconComp = getPunchIcon(p.method);
                                return (
                                  <span
                                    key={p.id}
                                    className={styles.punchChip}
                                    title={`${p.direction} • ${p.method || 'Manual'} (${p.deviceName || 'Attendance Device'})`}
                                  >
                                    <IconComp size={13} className={styles.punchIcon} />
                                    <span>{p.time}</span>
                                    <span className={styles.punchMethodTag}>
                                      ({p.direction === 'Check-In' ? 'IN' : 'OUT'} · {p.method || 'Manual'})
                                    </span>
                                  </span>
                                );
                              })}
                            </div>
                          ) : (
                            <span className={styles.noPunchHint}>No punch recorded</span>
                          )}
                        </div>
                      </td>
                      <td>
                        <div className={styles.durationCell}>
                          <span className={styles.shiftDur}>Shift: {row.shiftDuration}</span>
                          <span className={styles.workDur}>Work: {row.workDuration}</span>
                        </div>
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <span className={`${styles.attBadge} ${getAttBadgeClass(row.attendanceType)}`}>
                          {row.attendanceCode}
                        </span>
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <div className={styles.actionsCell}>
                          <button
                            type="button"
                            className={styles.addPunchBtn}
                            onClick={() => handleOpenAddPunch(row)}
                            title={ctxData.isClosed ? 'Period Closed' : 'Add Manual Punch / Edit'}
                          >
                            <Plus size={14} />
                          </button>
                          <button
                            type="button"
                            className={styles.moreBtn}
                            onClick={() => setViewModalRow(row)}
                            title="View Detailed Punch Information"
                          >
                            <MoreHorizontal size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Punch & Attendance Legend */}
        <div className={styles.legendSection}>
          <span className={styles.legendTitle}>Punch &amp; Attendance Legend:</span>
          <div className={styles.legendStrip}>
            <span className={styles.legendChip}>
              <Fingerprint size={12} color="#2563eb" /> Biometric
            </span>
            <span className={styles.legendChip}>
              <QrCode size={12} color="#0284c7" /> QR Code
            </span>
            <span className={styles.legendChip}>
              <MapPin size={12} color="#16a34a" /> Remote / Mobile
            </span>
            <span className={styles.legendChip}>
              <ScanFace size={12} color="#7c3aed" /> Face Recognition
            </span>
            <span className={styles.legendChip}>
              <Edit3 size={12} color="#475569" /> Manual
            </span>
          </div>

          <div className={styles.legendStrip}>
            <span className={styles.legendChip} style={{ color: '#166534' }}>
              P - Present
            </span>
            <span className={styles.legendChip} style={{ color: '#1d4ed8' }}>
              PA - Half Day
            </span>
            <span className={styles.legendChip} style={{ color: '#b45309' }}>
              L - Late
            </span>
            <span className={styles.legendChip} style={{ color: '#dc2626' }}>
              A - Absent
            </span>
            <span className={styles.legendChip} style={{ color: '#475569' }}>
              W - Week Off
            </span>
            <span className={styles.legendChip} style={{ color: '#0f766e' }}>
              H - Holiday
            </span>
            <span className={styles.legendChip} style={{ color: '#6d28d9' }}>
              CL / EL / SL - Approved Leave
            </span>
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

        {/* Add Manual Punch Modal */}
        {addModalRow && (
          <div className={styles.modalBackdrop} onClick={() => setAddModalRow(null)}>
            <form
              className={styles.uploadModalBox}
              onClick={(e) => e.stopPropagation()}
              onSubmit={handleSaveManualPunch}
            >
              <div className={styles.modalHeader}>
                <h3>Add Daily Punch</h3>
                <button
                  type="button"
                  className={styles.closeBtn}
                  onClick={() => setAddModalRow(null)}
                  aria-label="Close"
                >
                  <X size={20} />
                </button>
              </div>
              <div className={styles.uploadModalBody} style={{ paddingTop: 14 }}>
                <div className={styles.uploadRow}>
                  <label>Employee</label>
                  <strong className={styles.insertEmpName}>
                    {addModalRow.employeeName} ({addModalRow.employeeCode})
                  </strong>
                </div>

                <div className={styles.uploadRow}>
                  <label>
                    Punch Date <span className={styles.reqStar}>*</span>
                  </label>
                  <input
                    type="date"
                    required
                    className={styles.insertDateInput}
                    value={punchForm.date}
                    onChange={(e) => setPunchForm((p) => ({ ...p, date: e.target.value }))}
                  />
                </div>

                <div className={styles.uploadRow} style={{ alignItems: 'start' }}>
                  <label style={{ paddingTop: 9 }}>
                    Punch Time <span className={styles.reqStar}>*</span>
                  </label>
                  <div className={styles.timeSelectCol}>
                    <div className={styles.timeSelectsRow}>
                      <select
                        className={styles.timeSelect}
                        value={punchForm.hh}
                        onChange={(e) => setPunchForm((p) => ({ ...p, hh: e.target.value }))}
                      >
                        {Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0')).map((h) => (
                          <option key={h} value={h}>
                            {h}
                          </option>
                        ))}
                      </select>
                      <select
                        className={styles.timeSelect}
                        value={punchForm.mm}
                        onChange={(e) => setPunchForm((p) => ({ ...p, mm: e.target.value }))}
                      >
                        {Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0')).map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                      <select
                        className={styles.timeSelect}
                        value={punchForm.ss}
                        onChange={(e) => setPunchForm((p) => ({ ...p, ss: e.target.value }))}
                      >
                        {Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0')).map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </div>
                    <span className={styles.timeHelper}>(24-Hour format)</span>
                  </div>
                </div>

                <div className={styles.uploadRow}>
                  <label>Punch Method</label>
                  <select
                    className={styles.uploadSelect}
                    value={punchForm.method}
                    onChange={(e) => setPunchForm((p) => ({ ...p, method: e.target.value }))}
                  >
                    {ctxData.punchMethods.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>

                <div className={styles.uploadRow}>
                  <label>Direction</label>
                  <select
                    className={styles.uploadSelect}
                    value={punchForm.direction}
                    onChange={(e) => setPunchForm((p) => ({ ...p, direction: e.target.value }))}
                  >
                    <option value="">Auto (Sort by Time)</option>
                    <option value="Check-In">Check-In</option>
                    <option value="Check-Out">Check-Out</option>
                  </select>
                </div>

                <div className={styles.uploadRow}>
                  <label>Remarks</label>
                  <input
                    type="text"
                    className={styles.uploadSelect}
                    placeholder="Reason for manual punch..."
                    value={punchForm.remarks}
                    onChange={(e) => setPunchForm((p) => ({ ...p, remarks: e.target.value }))}
                  />
                </div>
              </div>
              <div className={styles.uploadModalFooter}>
                <button
                  type="button"
                  className={styles.closeLinkBtn}
                  onClick={() => handleOpenEditMonthly(addModalRow)}
                >
                  Edit Full Attendance
                </button>
                <button
                  type="button"
                  className={styles.closeLinkBtn}
                  onClick={() => setAddModalRow(null)}
                >
                  Cancel
                </button>
                <button type="submit" className={styles.uploadSubmitBtn} disabled={isSavingPunch}>
                  {isSavingPunch ? (
                    <>
                      <Loader2 size={14} className={styles.spinner} />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <span>Insert Punch</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* All Punches Detail Modal */}
        {viewModalRow && (
          <div className={styles.modalBackdrop} onClick={() => setViewModalRow(null)}>
            <div className={styles.allPunchesBox} onClick={(e) => e.stopPropagation()}>
              <div className={styles.modalHeader}>
                <h3>Detailed Punch Information</h3>
                <button
                  type="button"
                  className={styles.closeBtn}
                  onClick={() => setViewModalRow(null)}
                  aria-label="Close"
                >
                  <X size={20} />
                </button>
              </div>
              <div className={styles.allPunchesBody}>
                <div className={styles.allPunchesEmpWrap}>
                  <strong className={styles.allPunchesEmp}>
                    {viewModalRow.employeeName} ({viewModalRow.employeeCode})
                  </strong>
                  <span className={styles.allPunchesDate}>
                    {formatMixedDate(selectedDate)} · Shift: {viewModalRow.shiftTime} · Work: {viewModalRow.workDuration} · Status: {viewModalRow.attendanceCode}
                  </span>
                </div>

                <div className={styles.allPunchesCard}>
                  {viewModalRow.punches.length === 0 ? (
                    <div className={styles.allPunchesEmpty}>
                      No punches recorded for {formatMixedDate(selectedDate)}.
                    </div>
                  ) : (
                    viewModalRow.punches.map((p) => {
                      const IconComp = getPunchIcon(p.method);
                      const isIn = p.direction === 'Check-In';

                      return (
                        <div key={p.id} className={styles.allPunchItem}>
                          <div className={styles.allPunchLeft}>
                            <div className={styles.allPunchTimeRow}>
                              <IconComp size={15} className={styles.punchIcon} />
                              <strong>{p.time}</strong>
                            </div>
                            <span className={styles.allPunchSource}>
                              {p.method || 'Manual'} · {p.deviceName || 'Attendance Device'}
                              {p.note ? ` — ${p.note}` : ''}
                            </span>
                          </div>
                          <span className={isIn ? styles.inBadge : styles.outBadge}>
                            {isIn ? 'IN' : 'OUT'}
                          </span>
                          <button
                            type="button"
                            className={styles.punchDeleteBtn}
                            disabled={deletingPunchIdx !== null}
                            onClick={() => handleDeletePunch(viewModalRow, p)}
                            title="Delete Punch"
                            aria-label="Delete Punch"
                          >
                            {deletingPunchIdx === p.index ? (
                              <Loader2 size={13} className={styles.spinner} />
                            ) : (
                              <Trash2 size={14} />
                            )}
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>

                <div className={styles.allPunchesNote}>
                  <Info size={14} />
                  <span>All punches stored in database for {formatMixedDate(selectedDate)} are shown.</span>
                </div>
              </div>
              <div className={styles.uploadModalFooter}>
                <button
                  type="button"
                  className={styles.closeLinkBtn}
                  onClick={() => {
                    const target = viewModalRow;
                    setViewModalRow(null);
                    handleOpenAddPunch(target);
                  }}
                >
                  + Add Punch
                </button>
                <button
                  type="button"
                  className={styles.closeLinkBtn}
                  onClick={() => {
                    const target = viewModalRow;
                    setViewModalRow(null);
                    handleOpenEditMonthly(target);
                  }}
                >
                  Edit Attendance
                </button>
                <button
                  type="button"
                  className={styles.uploadSubmitBtn}
                  onClick={() => setViewModalRow(null)}
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Upload Punches Modal */}
        {uploadModalOpen && (
          <div className={styles.modalBackdrop} onClick={() => setUploadModalOpen(false)}>
            <form
              className={styles.uploadModalBox}
              onClick={(e) => e.stopPropagation()}
              onSubmit={handleUploadSubmit}
            >
              <div className={styles.modalHeader}>
                <h3>Upload Daily Punches</h3>
                <button
                  type="button"
                  className={styles.closeBtn}
                  onClick={() => setUploadModalOpen(false)}
                  aria-label="Close"
                >
                  <X size={20} />
                </button>
              </div>
              <div className={styles.uploadModalBody} style={{ paddingTop: 14 }}>
                <div className={styles.uploadRow}>
                  <label>
                    Select Period <span className={styles.reqStar}>*</span>
                  </label>
                  <div className={styles.periodStepper}>
                    <button
                      type="button"
                      className={styles.stepperBtn}
                      onClick={() => setUploadPeriodDate((p) => shiftPeriodMonth(p, -1))}
                    >
                      <ChevronLeft size={14} />
                    </button>
                    <span className={styles.periodLabel}>{formatPeriodLabel(uploadPeriodDate)}</span>
                    <button
                      type="button"
                      className={styles.stepperBtn}
                      onClick={() => setUploadPeriodDate((p) => shiftPeriodMonth(p, 1))}
                    >
                      <ChevronRight size={14} />
                    </button>
                  </div>
                </div>

                <div className={styles.uploadRow}>
                  <label>
                    Select File <span className={styles.reqStar}>*</span>
                  </label>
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

                <div className={styles.uploadRow}>
                  <label>
                    Select Format <span className={styles.reqStar}>*</span>
                  </label>
                  <select
                    className={styles.uploadSelect}
                    value={uploadFormat}
                    onChange={(e) => setUploadFormat(e.target.value)}
                  >
                    <option value="Excel Template">Excel Template</option>
                    <option value="CSV Format">CSV Format</option>
                  </select>
                </div>

                <div className={styles.uploadRow}>
                  <span />
                  <button
                    type="button"
                    className={styles.templateLinkBtn}
                    onClick={handleDownloadTemplate}
                  >
                    <Download size={14} />
                    <span>Download Excel Template</span>
                  </button>
                </div>
              </div>
              <div className={styles.uploadModalFooter}>
                <button
                  type="button"
                  className={styles.closeLinkBtn}
                  onClick={() => setUploadModalOpen(false)}
                >
                  Close
                </button>
                <button type="submit" className={styles.uploadSubmitBtn} disabled={isUploading}>
                  {isUploading ? (
                    <>
                      <Loader2 size={14} className={styles.spinner} />
                      <span>Uploading...</span>
                    </>
                  ) : (
                    <>
                      <Upload size={14} />
                      <span>Upload</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </AdminLayout>
  );
}

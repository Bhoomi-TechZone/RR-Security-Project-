import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Briefcase,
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
  MapPin,
  MoreHorizontal,
  Plus,
  QrCode,
  ScanFace,
  Search,
  Trash2,
  Upload,
  UserCheck,
  X
} from 'lucide-react';
import * as XLSX from 'xlsx';
import Toast from '../common/Toast';
import { useCompany } from '../../context/CompanyContext';
import attendanceService from '../../services/attendanceService';
import styles from './DailyAttendanceView.module.css';

const PAGE_SIZE = 10;

const PUNCH_METHODS = ['Biometric', 'QR', 'Remote', 'Face', 'Manual'];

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

const formatShortAmPm = (timeStr) => {
  if (!timeStr) return '';
  const clean24 = formatTime24Sec(timeStr);
  const [hStr, mStr] = String(clean24).split(':');
  const h = parseInt(hStr, 10);
  if (Number.isNaN(h)) return timeStr;
  const mer = h >= 12 ? 'P' : 'A';
  const h12 = h % 12 || 12;
  return `${String(h12).padStart(2, '0')}:${(mStr || '00').slice(0, 2)}${mer}`;
};

const calcInTimeLabel = (inTime, outTime) => {
  if (!inTime || !outTime) return '0 m';
  const toMin = (t) => {
    const clean24 = formatTime24Sec(t);
    const parts = String(clean24).split(':');
    return (parseInt(parts[0], 10) || 0) * 60 + (parseInt(parts[1], 10) || 0);
  };
  const diff = Math.max(0, toMin(outTime) - toMin(inTime));
  if (diff === 0) return '0 m';
  const hrs = Math.floor(diff / 60);
  const mins = diff % 60;
  return hrs > 0 ? `${hrs} h ${mins} m` : `${mins} m`;
};

const getMethodIcon = (method) => {
  const m = String(method || '').toLowerCase();
  if (m.includes('qr')) return QrCode;
  if (m.includes('finger') || m.includes('bio')) return Fingerprint;
  if (m.includes('face')) return ScanFace;
  if (m.includes('rfid')) return CreditCard;
  if (m.includes('pin')) return KeyRound;
  if (m.includes('geo') || m.includes('mobile') || m.includes('remote')) return MapPin;
  return Edit3;
};

export default function DailyAttendanceView() {
  const location = useLocation();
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
    punchMethods: PUNCH_METHODS,
    shifts: [],
    holidays: [],
    approvedLeaves: [],
    records: [],
    isClosed: false,
    closedPeriodLabel: '',
    enableManualAttendance: false
  });
  const [loading, setLoading] = useState(true);

  const [selectedDate, setSelectedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [clientFilter, setClientFilter] = useState('all');
  const [locationFilter, setLocationFilter] = useState('all');
  const [costCenterFilter, setCostCenterFilter] = useState('all');
  const [deptFilter, setDeptFilter] = useState('all');
  const [terminalFilter, setTerminalFilter] = useState('all');
  const [methodFilter, setMethodFilter] = useState('all');
  const [radioFilter, setRadioFilter] = useState('all');
  const [empSearch, setEmpSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');

  const [page, setPage] = useState(1);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const optionsRef = useRef(null);

  const [addModalRow, setAddModalRow] = useState(null);
  const [punchForm, setPunchForm] = useState({
    date: new Date().toISOString().slice(0, 10),
    hh: '09',
    mm: '00',
    ss: '00',
    method: 'Manual',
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
        punchMethods: PUNCH_METHODS,
        shifts: [],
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
      const data = await attendanceService.getDailyAttendanceContext(companyId, selectedDate);
      setCtxData({
        employees: Array.isArray(data?.employees) ? data.employees : [],
        clients: Array.isArray(data?.clients) ? data.clients : [],
        locations: Array.isArray(data?.locations) ? data.locations : [],
        costCenters: Array.isArray(data?.costCenters) ? data.costCenters : [],
        departments: Array.isArray(data?.departments) ? data.departments : [],
        terminals: Array.isArray(data?.terminals) ? data.terminals : [],
        punchMethods: Array.isArray(data?.punchMethods) ? data.punchMethods : PUNCH_METHODS,
        shifts: Array.isArray(data?.shifts) ? data.shifts : [],
        holidays: Array.isArray(data?.holidays) ? data.holidays : [],
        approvedLeaves: Array.isArray(data?.approvedLeaves) ? data.approvedLeaves : [],
        records: Array.isArray(data?.records) ? data.records : [],
        isClosed: Boolean(data?.isClosed),
        closedPeriodLabel: data?.closedPeriodLabel || '',
        enableManualAttendance: Boolean(data?.enableManualAttendance)
      });
    } catch (err) {
      setToast({ show: true, message: err?.message || 'Failed to load daily attendance.', type: 'error' });
    } finally {
      setLoading(false);
    }
  }, [companyId, selectedDate]);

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
    loadData();
  }, [companyId, loadData]);

  const combinedRows = useMemo(() => {
    const isCompanyHoliday = (ctxData.holidays || []).length > 0;
    const holidayName = ctxData.holidays?.[0]?.name || 'Holiday';
    const isSunday = new Date(`${selectedDate}T00:00:00`).getDay() === 0;

    return (ctxData.employees || []).map((emp) => {
      const code = emp.code || emp.employeeId;
      const empId = emp.employeeId || code;

      const rec = (ctxData.records || []).find((r) => {
        const rCode = String(r.employeeCode || r.employeeId || '').toLowerCase();
        const rName = String(r.employeeName || '').toLowerCase();
        return (
          rCode === String(empId).toLowerCase() ||
          rCode === String(code).toLowerCase() ||
          rName === String(emp.name || '').toLowerCase()
        );
      }) || null;

      const approvedLeave = (ctxData.approvedLeaves || []).find((lv) => {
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
            isLate: idx === 0 && Number(rec.lateMinutes || 0) > 0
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
              isLate: String(rec.status || '').toLowerCase() === 'late' || Number(rec.lateMinutes || 0) > 0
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
              isLate: false
            });
          }
        }
      }

      const inPunch = punches.find((p) => p.direction === 'Check-In') || punches[0] || null;
      const outPunch = punches.length >= 2 ? ( [...punches].reverse().find((p) => p.direction === 'Check-Out') || punches[punches.length - 1] ) : null;

      const recStatusLower = String(rec?.status || '').toLowerCase();
      let status = 'Absent';
      let note = 'No punches recorded';
      let isLate = false;

      if (rec) {
        if (recStatusLower === 'late') {
          status = 'Late';
          isLate = true;
          note = rec.systemRemarks || (rec.lateMinutes ? `Late coming (${rec.lateMinutes} mins)` : 'Late coming marked.');
        } else if (recStatusLower === 'present') {
          status = 'Present';
          note = rec.systemRemarks || (punches.length >= 2 ? 'Present marked from punches.' : 'Single punch recorded.');
        } else if (recStatusLower === 'halfday' || recStatusLower === 'half-day' || rec.isHalfDay) {
          status = 'Half Day';
          note = rec.systemRemarks || 'Half day marked.';
        } else if (recStatusLower === 'holiday') {
          status = 'Holiday';
          note = rec.systemRemarks || holidayName;
        } else if (recStatusLower === 'weekoff' || recStatusLower === 'week-off') {
          status = 'Week Off';
          note = rec.systemRemarks || 'Scheduled Week Off';
        } else if (recStatusLower === 'onleave' || recStatusLower === 'leave') {
          status = `On Leave (${rec.leaveCode || 'Leave'})`;
          note = rec.systemRemarks || 'Leave marked';
        } else {
          status = punches.length > 0 ? 'Present' : 'Absent';
          note = rec.systemRemarks || (punches.length > 0 ? 'Punch recorded' : 'Absent');
        }
      } else if (approvedLeave) {
        status = `On Leave (${approvedLeave.leaveCode || 'Leave'})`;
        note = approvedLeave.reason || 'Approved Leave';
      } else if (isCompanyHoliday) {
        status = 'Holiday';
        note = holidayName;
      } else if (isSunday || String(emp.rosterStatus || '').toLowerCase() === 'weekoff') {
        status = 'Week Off';
        note = 'Weekly Off';
      }

      const inTimeLabel =
        rec?.workingHours ||
        (inPunch && outPunch && inPunch.time !== outPunch.time
          ? calcInTimeLabel(inPunch.time, outPunch.time)
          : '0 m');

      return {
        id: emp.id || code,
        employeeId: empId,
        employeeCode: code,
        employeeName: emp.name,
        location: emp.location || '—',
        costCenter: emp.costCenter || '—',
        client: emp.clientName || '—',
        department: emp.department || 'Operations',
        designation: emp.designation || 'Staff',
        shiftName: rec?.shiftName || emp.shiftName || 'Morning Shift',
        shiftStartLabel: formatShortAmPm(emp.shiftStart || '09:00 AM'),
        shiftEndLabel: formatShortAmPm(emp.shiftEnd || '06:00 PM'),
        punches,
        inPunch,
        outPunch,
        status,
        note,
        isLate,
        inTimeLabel
      };
    });
  }, [ctxData, selectedDate]);

  // Keep viewModalRow synchronized after reload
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
      if (radioFilter === 'late' && !row.isLate) return false;
      if (radioFilter === 'absent' && row.status !== 'Absent') return false;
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

  const handleOpenAddPunch = (row) => {
    setAddModalRow(row);
    setPunchForm({
      date: selectedDate,
      hh: '09',
      mm: '00',
      ss: '00',
      method: 'Manual',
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
      setToast({ show: true, message: err?.message || 'Failed to save punch.', type: 'error' });
    } finally {
      setIsSavingPunch(false);
    }
  };

  const handleDeletePunch = async (row, punch) => {
    if (!row || deletingPunchIdx !== null) return;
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
        message: res?.message || 'Punch deleted from database.',
        type: 'warning'
      });
      await loadData();
    } catch (err) {
      setToast({ show: true, message: err?.message || 'Failed to delete punch.', type: 'error' });
    } finally {
      setDeletingPunchIdx(null);
    }
  };

  const handleExportExcel = () => {
    const rows = filteredRows.map((r, i) => ({
      SN: i + 1,
      'Employee ID': r.employeeCode,
      'Employee Name': r.employeeName,
      Location: r.location,
      Department: r.department,
      Designation: r.designation,
      Client: r.client,
      Date: formatMixedDate(selectedDate),
      Shift: r.shiftName,
      'First Punch (IN)': r.inPunch?.time || '—',
      'Last Punch (OUT)': r.outPunch?.time || '—',
      'All Punches': r.punches.map((p) => `${p.direction === 'Check-In' ? 'IN' : 'OUT'}: ${p.time} (${p.method || 'Manual'})`).join(' | ') || 'No Punches',
      'In-Time': r.inTimeLabel,
      Status: r.status
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Daily Attendance');
    XLSX.writeFile(wb, `Daily_Attendance_${selectedDate}.xlsx`);
    setOptionsOpen(false);
    setToast({ show: true, message: 'Daily Attendance report downloaded.', type: 'success' });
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
    const firstEmpId = ctxData.employees[0]?.employeeId || ctxData.employees[0]?.code || 'EMP-001';
    const sample = [
      {
        'Employee ID': firstEmpId,
        Date: selectedDate,
        'Check-In': '09:00 AM',
        'Check-Out': '06:00 PM',
        Method: 'Manual'
      }
    ];
    const ws = XLSX.utils.json_to_sheet(sample);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Attendance Template');
    XLSX.writeFile(wb, `Daily_Attendance_Template_${uploadPeriodDate}.xlsx`);
  };

  const handleUploadSubmit = async (e) => {
    e.preventDefault();
    if (!uploadFile) {
      setToast({ show: true, message: 'Please select a file to upload.', type: 'error' });
      return;
    }
    setIsUploading(true);
    try {
      const buf = await uploadFile.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const firstSheet = wb.Sheets[wb.SheetNames[0]];
      const rawRows = XLSX.utils.sheet_to_json(firstSheet);

      const mappedRows = rawRows.map((r) => ({
        employeeId: r['Employee ID'] || r.employeeId || r.empId || '',
        date: String(r.Date || r.date || selectedDate).slice(0, 10),
        checkIn: r['Check-In'] || r.checkIn || '',
        checkOut: r['Check-Out'] || r.checkOut || '',
        method: r.Method || r.method || 'Manual'
      }));

      const res = await attendanceService.uploadDailyPunchesExcel(companyId, {
        defaultDate: selectedDate,
        rows: mappedRows
      });

      setUploadModalOpen(false);
      setUploadFile(null);
      setToast({
        show: true,
        message: res?.message || `Uploaded ${res?.importedCount || 0} record(s) into MongoDB.`,
        type: 'success'
      });
      await loadData();
    } catch (err) {
      setToast({ show: true, message: err?.message || 'Failed to import Excel punches.', type: 'error' });
    } finally {
      setIsUploading(false);
    }
  };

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
            <span className={styles.activeBreadcrumb}>Daily Attendance</span>
          </nav>
          <h1 className={styles.pageTitle}>
            <Fingerprint size={18} />
            <span>Daily Attendance</span>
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
          <p className={styles.pageSubtitle}>View or edit daily time punches, shift timelines, and attendance status.</p>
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
                <span>Upload Data</span>
              </button>
              <button type="button" className={styles.optionsMenuItem} onClick={handleExportExcel}>
                <Download size={14} />
                <span>Download</span>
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
          <strong>Manual Attendance Mode Active:</strong> Monthly payroll currently uses totals from{' '}
          <Link to="/admin/attendance" style={{ fontWeight: 700, color: '#1d4ed8' }}>
            Attendance &gt; Manual Attendance
          </Link>
          .
        </div>
      )}

      {/* Dynamic Company-Isolated Dropdown Filters */}
      <div className={styles.dropdownsRow}>
        <div className={styles.filterField}>
          <label>Business Unit / Client</label>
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
          <label>Cost Center</label>
          <select
            className={styles.filterSelect}
            value={costCenterFilter}
            onChange={(e) => setCostCenterFilter(e.target.value)}
          >
            <option value="all">All Cost Centers</option>
            {(ctxData.costCenters || []).map((cc) => (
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
            {(ctxData.departments || []).map((d) => (
              <option key={d} value={d}>
                {d}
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
              name="dailyAttendanceFilter"
              checked={radioFilter === opt.key}
              onChange={() => setRadioFilter(opt.key)}
            />
            <span>{opt.label}</span>
          </label>
        ))}

        <select
          className={styles.filterSelect}
          style={{ width: '165px', height: '30px', marginLeft: 'auto', fontSize: '12px' }}
          value={methodFilter}
          onChange={(e) => setMethodFilter(e.target.value)}
          aria-label="Filter by punch method"
        >
          <option value="all">All Punch Methods</option>
          {(ctxData.punchMethods || []).map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>

        {ctxData.terminals.length > 0 && (
          <select
            className={styles.filterSelect}
            style={{ width: '165px', height: '30px', fontSize: '12px' }}
            value={terminalFilter}
            onChange={(e) => setTerminalFilter(e.target.value)}
            aria-label="Filter by terminal"
          >
            <option value="all">All Terminals</option>
            {ctxData.terminals.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Date Stepper & Search Employee Name + View */}
      <div className={styles.actionFilterBar}>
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
            className={styles.empSearchInput}
            style={{ background: '#fff' }}
            placeholder="Search Employee Name (blank for all)"
            value={empSearch}
            onChange={(e) => setEmpSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                setAppliedSearch(empSearch);
                loadData();
              }
            }}
            aria-label="Search Employee Name"
          />
          <button
            type="button"
            className={styles.viewBtn}
            onClick={() => {
              setAppliedSearch(empSearch);
              loadData();
            }}
            disabled={loading}
          >
            {loading ? <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} /> : <Search size={14} />}
            <span>View</span>
          </button>
        </div>
      </div>

      {/* Employee Cards List */}
      <div className={styles.cardsList}>
        {loading ? (
          <div className={styles.emptyCard} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
            <Loader2 size={18} style={{ animation: 'spin 1s linear infinite' }} />
            <span>Loading daily attendance from database...</span>
          </div>
        ) : paginatedRows.length === 0 ? (
          <div className={styles.emptyCard}>No attendance records found for the selected filters.</div>
        ) : (
          paginatedRows.map((row) => (
            <div key={row.id} className={styles.empCard}>
              <div className={styles.empCardTop}>
                <div className={styles.empTitle}>
                  {row.employeeName} <span className={styles.empCode}>({row.employeeCode})</span>
                </div>
                <div className={styles.empMetaRight}>
                  <span className={styles.metaTag}>
                    <MapPin size={13} color="#e11d48" />
                    <span>{row.location}</span>
                  </span>
                  <span className={styles.metaTag}>
                    <Building2 size={13} color="#d97706" />
                    <span>{row.client}</span>
                  </span>
                  <span className={styles.metaTag}>
                    <Briefcase size={13} color="#7c3aed" />
                    <span>{row.department}</span>
                  </span>
                  <span className={styles.metaTag}>
                    <UserCheck size={13} color="#0284c7" />
                    <span>{row.designation}</span>
                  </span>
                </div>
              </div>

              <div className={styles.empCardBottom}>
                <div className={styles.statusCol}>
                  <span className={styles.cardDate}>{formatMixedDate(selectedDate)}</span>
                  <span className={styles.statusText}>{row.status}</span>
                  <span className={styles.statusNote}>{row.note}</span>
                </div>

                <div className={styles.timelineCol}>
                  <span className={styles.shiftName}>{row.shiftName}</span>
                  <div className={styles.timelineMarkers}>
                    <span>03:00A</span>
                    <div className={styles.markerSplit}>
                      <span>{row.shiftStartLabel || '09:00A'}</span>
                      <span>{row.shiftEndLabel || '06:00P'}</span>
                    </div>
                    <span style={{ textAlign: 'right' }}>12:00A</span>
                  </div>
                  <div className={styles.timelineBar}>
                    <span className={styles.segPre} />
                    <span className={styles.segShift} />
                    <span className={styles.segPost} />
                  </div>
                  <div className={styles.timelinePunches}>
                    {row.punches.map((p) => {
                      const IconComp = getMethodIcon(p.method);
                      return (
                        <span key={p.id} className={styles.punchMark}>
                          <span>{formatShortAmPm(p.time)}</span>
                          <IconComp size={12} color="#64748b" />
                          <span style={{ fontSize: '10.5px', color: '#64748b' }}>{p.method}</span>
                        </span>
                      );
                    })}
                  </div>
                </div>

                <div className={styles.inTimeCol}>
                  In-Time: <strong>{row.inTimeLabel}</strong>
                </div>

                <div className={styles.actionsCell}>
                  <button
                    type="button"
                    className={styles.addPunchBtn}
                    onClick={() => handleOpenAddPunch(row)}
                    disabled={ctxData.isClosed}
                    title="Add Manual Punch"
                  >
                    <Plus size={14} />
                  </button>
                  <button
                    type="button"
                    className={styles.moreBtn}
                    onClick={() => setViewModalRow(row)}
                    title="View All Punches"
                  >
                    <MoreHorizontal size={14} />
                  </button>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Punch Legend */}
      <div className={styles.legendSection}>
        <span className={styles.legendTitle}>Punch Legend:</span>
        <div className={styles.legendStrip}>
          <span className={styles.legendChip}>
            <Fingerprint size={12} color="#2563eb" /> Biometric
          </span>
          <span className={styles.legendChip}>
            <QrCode size={12} color="#0284c7" /> QR Code
          </span>
          <span className={styles.legendChip}>
            <ScanFace size={12} color="#7c3aed" /> Face Recognition
          </span>
          <span className={styles.legendChip}>
            <MapPin size={12} color="#16a34a" /> Remote / Mobile Geo
          </span>
          <span className={styles.legendChip}>
            <Edit3 size={12} color="#475569" /> Manual
          </span>
        </div>

        <div className={styles.legendStrip}>
          <span className={styles.legendChip} style={{ color: '#166534' }}>P - Present</span>
          <span className={styles.legendChip} style={{ color: '#b45309' }}>L - Late</span>
          <span className={styles.legendChip} style={{ color: '#dc2626' }}>A - Absent</span>
          <span className={styles.legendChip} style={{ color: '#1d4ed8' }}>HD - Half Day</span>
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

      {/* Add Manual Punch Modal (Persisted in MongoDB) */}
      {addModalRow && (
        <div className={styles.modalBackdrop} onClick={() => !isSavingPunch && setAddModalRow(null)}>
          <form
            className={styles.uploadModalBox}
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSaveManualPunch}
          >
            <div className={styles.uploadModalHeader}>
              <button
                type="button"
                className={styles.closeBtn}
                onClick={() => !isSavingPunch && setAddModalRow(null)}
                aria-label="Close"
              >
                <X size={20} />
              </button>
            </div>
            <div className={styles.uploadModalBody}>
              <div className={styles.uploadRow}>
                <label>Employee Name</label>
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
                  {PUNCH_METHODS.map((pm) => (
                    <option key={pm} value={pm}>
                      {pm}
                    </option>
                  ))}
                </select>
              </div>
              <div className={styles.uploadRow}>
                <label>Remarks</label>
                <input
                  type="text"
                  className={styles.uploadSelect}
                  value={punchForm.remarks}
                  onChange={(e) => setPunchForm((p) => ({ ...p, remarks: e.target.value }))}
                />
              </div>
            </div>
            <div className={styles.uploadModalFooter}>
              <button
                type="button"
                className={styles.closeLinkBtn}
                onClick={() => setAddModalRow(null)}
                disabled={isSavingPunch}
              >
                Cancel
              </button>
              <button
                type="submit"
                className={styles.uploadSubmitBtn}
                disabled={isSavingPunch}
              >
                {isSavingPunch && <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} />}
                <span>{isSavingPunch ? 'Saving...' : 'Insert'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* All Punches Modal (Persisted Delete in MongoDB) */}
      {viewModalRow && (
        <div className={styles.modalBackdrop} onClick={() => setViewModalRow(null)}>
          <div className={styles.allPunchesBox} onClick={(e) => e.stopPropagation()}>
            <div className={styles.modalHeader}>
              <h3>All Punches</h3>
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
                <span className={styles.allPunchesDate}>{formatMixedDate(selectedDate)}</span>
              </div>

              <div className={styles.allPunchesCard}>
                {viewModalRow.punches.length === 0 ? (
                  <div className={styles.allPunchesEmpty}>
                    No punches recorded for {formatMixedDate(selectedDate)}.
                  </div>
                ) : (
                  viewModalRow.punches.map((p) => {
                    const IconComp = getMethodIcon(p.method);
                    const isIn = p.direction === 'Check-In';
                    return (
                      <div key={p.id} className={styles.allPunchItem}>
                        <div className={styles.allPunchLeft}>
                          <div className={styles.allPunchTimeRow}>
                            <IconComp size={15} color="#64748b" />
                            <strong>{p.time}</strong>
                          </div>
                          <span className={styles.allPunchSource}>
                            {p.deviceName || p.method || 'Manual Entry'} ({p.method || 'Manual'})
                          </span>
                        </div>
                        <span className={isIn ? styles.inBadge : styles.outBadge}>
                          {isIn ? 'IN' : 'OUT'}
                        </span>
                        <button
                          type="button"
                          className={styles.punchDeleteBtn}
                          onClick={() => handleDeletePunch(viewModalRow, p)}
                          disabled={ctxData.isClosed || deletingPunchIdx === p.index}
                          title="Delete Punch"
                          aria-label="Delete Punch"
                        >
                          {deletingPunchIdx === p.index ? (
                            <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} />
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
                <span>All punches for selected date are loaded live from MongoDB.</span>
              </div>
            </div>
            <div className={styles.uploadModalFooter}>
              <button
                type="button"
                className={styles.closeLinkBtn}
                onClick={() => setViewModalRow(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Upload Data Modal */}
      {uploadModalOpen && (
        <div className={styles.modalBackdrop} onClick={() => !isUploading && setUploadModalOpen(false)}>
          <form
            className={styles.uploadModalBox}
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleUploadSubmit}
          >
            <div className={styles.uploadModalHeader}>
              <button
                type="button"
                className={styles.closeBtn}
                onClick={() => !isUploading && setUploadModalOpen(false)}
                aria-label="Close"
              >
                <X size={20} />
              </button>
            </div>
            <div className={styles.uploadModalBody}>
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
                disabled={isUploading}
              >
                Close
              </button>
              <button type="submit" className={styles.uploadSubmitBtn} disabled={isUploading}>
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

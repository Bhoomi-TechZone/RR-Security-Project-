import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Fingerprint,
  RefreshCw,
  Search,
  Upload,
  X,
  Zap
} from 'lucide-react';
import * as XLSX from 'xlsx';
import Toast from '../common/Toast';
import { useCompany } from '../../context/CompanyContext';
import employeeService from '../../services/employeeService';
import { clientService } from '../../services/clientService';
import attendanceService from '../../services/attendanceService';
import {
  BIOMETRIC_DEVICES,
  BIOMETRIC_METHODS,
  DEFAULT_BIOMETRIC_DEPTS
} from '../../data/biometricAttendanceData';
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
  if (s === 'present') return 'P';
  if (s === 'late') return 'L';
  if (s === 'half-day' || s === 'half day') return 'HD';
  if (s === 'holiday') return 'H';
  if (s === 'week-off' || s === 'week off') return 'W';
  if (s === 'comp-off') return 'CO';
  if (s === 'cl') return 'CL';
  if (s === 'el') return 'EL';
  if (s === 'sl') return 'SL';
  if (s === 'ul' || s === 'unpaid-leave' || s === 'on-leave') return 'UL';
  if (s === 'absent') return 'A';
  if (rec?.checkIn || rec?.inTime) return 'P';
  return 'A';
};

export default function MonthlyAttendanceView() {
  const location = useLocation();
  const isUserView = location.pathname.startsWith('/user');
  const { activeCompany } = useCompany();
  const companyId = activeCompany?.companyId || activeCompany?.id || 'RRS8392014SEC';

  const [employees, setEmployees] = useState([]);
  const [clients, setClients] = useState([]);
  const [records, setRecords] = useState([]);
  const [overrides, setOverrides] = useState({}); // { `${empCode}_${isoDate}`: { code, hasPunch } }

  // Filters
  const [clientFilter, setClientFilter] = useState('all');
  const [deptFilter, setDeptFilter] = useState('all');
  const [terminalFilter, setTerminalFilter] = useState('all');
  const [methodFilter, setMethodFilter] = useState('all');
  const [selectedMonth, setSelectedMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [selectedEmpCode, setSelectedEmpCode] = useState('');

  const [optionsOpen, setOptionsOpen] = useState(false);
  const optionsRef = useRef(null);

  // Modals
  const [dayModal, setDayModal] = useState(null); // { date, dayNum, currentCode }
  const [replaceModalOpen, setReplaceModalOpen] = useState(false);
  const [replaceForm, setReplaceForm] = useState({ fromCode: 'A', toCode: 'P' });
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [exportFilters, setExportFilters] = useState({
    client: 'all',
    department: 'all',
    terminal: 'all'
  });
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [uploadFile, setUploadFile] = useState(null);
  const [importTypes, setImportTypes] = useState(() =>
    STATUS_OPTIONS.reduce((acc, opt) => ({ ...acc, [opt.code]: opt.code === 'P' || opt.code === 'A' }), {})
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
    try {
      const [yStr, mStr] = selectedMonth.split('-');
      const [empList, clientList, attList] = await Promise.all([
        employeeService.getEmployees(companyId).catch(() => []),
        clientService.getClients(companyId).catch(() => []),
        attendanceService
          .getAttendanceRecords(companyId, { month: mStr, year: yStr })
          .catch(() => [])
      ]);
      setEmployees(Array.isArray(empList) ? empList : []);
      setClients(Array.isArray(clientList) ? clientList : []);
      setRecords(Array.isArray(attList) ? attList : []);
    } catch (err) {
      console.error('Failed to load monthly attendance:', err);
    }
  }, [companyId, selectedMonth]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const departmentOptions = useMemo(() => {
    const set = new Set(DEFAULT_BIOMETRIC_DEPTS);
    employees.forEach((e) => {
      if (e.department) set.add(e.department);
    });
    return Array.from(set);
  }, [employees]);

  const filteredEmployees = useMemo(() => {
    const activeEmps =
      employees.length > 0
        ? employees.filter((e) => String(e.status || '').toLowerCase() !== 'inactive')
        : [
            {
              employeeId: 'RRS001',
              name: 'Bandna Rana',
              designation: 'HR Manager',
              department: 'Human Resources',
              clientName: 'RR Security & Facilities',
              workLocation: activeCompany?.address || 'Head Office',
              joiningDate: '2026-10-01'
            }
          ];

    return activeEmps
      .filter((emp) => {
        const cName = emp.clientName || emp.client || '';
        const dept = emp.department || '';
        if (clientFilter !== 'all' && cName !== clientFilter) return false;
        if (deptFilter !== 'all' && dept !== deptFilter) return false;
        return true;
      })
      .map((emp) => ({
        id: emp._id || emp.employeeId || emp.employeeCode,
        code: emp.employeeCode || emp.employeeId || emp.code || '—',
        name: emp.name || emp.employeeName || 'Staff',
        designation: emp.designation || 'Staff',
        department: emp.department || 'Operations',
        location: emp.workLocation || emp.site || activeCompany?.city || 'Head Office',
        joiningDate: emp.joiningDate || '',
        exitDate: emp.exitDate || '',
        shiftName: emp.shiftName || 'Morning Shift',
        photo: emp.photo || emp.avatar || ''
      }));
  }, [employees, clientFilter, deptFilter, activeCompany]);

  useEffect(() => {
    if (
      filteredEmployees.length > 0 &&
      !filteredEmployees.some((e) => e.code === selectedEmpCode)
    ) {
      setSelectedEmpCode(filteredEmployees[0].code);
    }
  }, [filteredEmployees, selectedEmpCode]);

  const currentEmpIndex = useMemo(
    () => Math.max(0, filteredEmployees.findIndex((e) => e.code === selectedEmpCode)),
    [filteredEmployees, selectedEmpCode]
  );

  const selectedEmployee = filteredEmployees[currentEmpIndex] || filteredEmployees[0] || null;

  const handleStepEmployee = (delta) => {
    if (filteredEmployees.length === 0) return;
    const nextIdx =
      (currentEmpIndex + delta + filteredEmployees.length) % filteredEmployees.length;
    setSelectedEmpCode(filteredEmployees[nextIdx].code);
  };

  // Build calendar weeks for selectedMonth & selectedEmployee
  const { calendarWeeks, monthlySummary } = useMemo(() => {
    const [y, m] = selectedMonth.split('-').map(Number);
    const daysInMonth = new Date(y, m, 0).getDate();
    const firstWeekday = new Date(y, m - 1, 1).getDay(); // 0=Sun
    const todayIso = new Date().toISOString().slice(0, 10);

    const empRecords = records.filter((r) => {
      if (!selectedEmployee) return false;
      const rCode = String(r.employeeCode || r.employeeId || '').toLowerCase();
      const rName = String(r.employeeName || r.name || '').toLowerCase();
      const matchEmp =
        rCode === selectedEmployee.code.toLowerCase() ||
        rName === selectedEmployee.name.toLowerCase();
      if (!matchEmp) return false;
      if (terminalFilter !== 'all' && r.deviceName !== terminalFilter) return false;
      if (methodFilter !== 'all' && r.method !== methodFilter) return false;
      return true;
    });

    const summary = { A: 0, P: 0, L: 0, HD: 0, UL: 0, W: 0 };
    const cells = [];

    for (let i = 0; i < firstWeekday; i += 1) {
      cells.push({ empty: true, key: `empty-start-${i}` });
    }

    for (let day = 1; day <= daysInMonth; day += 1) {
      const iso = `${selectedMonth}-${String(day).padStart(2, '0')}`;
      const weekday = new Date(y, m - 1, day).getDay();
      const ovKey = `${selectedEmployee?.code}_${iso}`;
      const rec = empRecords.find((r) => String(r.date || '').slice(0, 10) === iso);

      let code = '';
      let hasPunch = false;

      if (overrides[ovKey]) {
        code = overrides[ovKey].code;
        hasPunch = overrides[ovKey].hasPunch;
      } else if (rec) {
        code = mapRecordStatusToCode(rec);
        hasPunch = Boolean(rec.checkIn || rec.inTime || rec.checkOut || rec.outTime);
      } else if (weekday === 0) {
        code = 'W';
      } else if (iso <= todayIso) {
        code = 'A';
      }

      if (code === 'A') summary.A += 1;
      else if (code === 'P') summary.P += 1;
      else if (code === 'L') summary.L += 1;
      else if (code === 'HD') summary.HD += 1;
      else if (['UL', 'CL', 'SL', 'EL', 'CO'].includes(code)) summary.UL += 1;
      else if (code === 'W') summary.W += 1;

      cells.push({
        empty: false,
        key: iso,
        iso,
        dayNum: String(day).padStart(2, '0'),
        code,
        hasPunch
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
  }, [selectedMonth, selectedEmployee, records, overrides, terminalFilter, methodFilter]);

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

  const handleSaveDayStatus = (e) => {
    e.preventDefault();
    if (!dayModal || !selectedEmployee) return;
    const key = `${selectedEmployee.code}_${dayModal.iso}`;
    setOverrides((prev) => ({
      ...prev,
      [key]: { code: dayModal.code, hasPunch: dayModal.hasPunch }
    }));
    setDayModal(null);
    setToast({ show: true, message: `Updated ${formatMixedDate(dayModal.iso)} status to ${dayModal.code}.`, type: 'success' });
  };

  const handleApplyReplace = (e) => {
    e.preventDefault();
    if (!selectedEmployee) return;
    const nextOverrides = { ...overrides };
    let count = 0;
    calendarWeeks.flat().forEach((c) => {
      if (!c.empty && c.code === replaceForm.fromCode) {
        nextOverrides[`${selectedEmployee.code}_${c.iso}`] = {
          code: replaceForm.toCode,
          hasPunch: c.hasPunch
        };
        count += 1;
      }
    });
    setOverrides(nextOverrides);
    setReplaceModalOpen(false);
    setToast({
      show: true,
      message: `Replaced ${count} day(s) from ${replaceForm.fromCode} to ${replaceForm.toCode}.`,
      type: 'success'
    });
  };

  const handleRecalculate = () => {
    loadData();
    setToast({
      show: true,
      message: `Monthly attendance recalculated for ${selectedEmployee?.name || 'employee'}.`,
      type: 'success'
    });
  };

  const handleExportExcel = () => {
    if (!selectedEmployee) return;
    const exportRows = calendarWeeks
      .flat()
      .filter((c) => !c.empty)
      .map((c) => ({
        Employee: `${selectedEmployee.name} (${selectedEmployee.code})`,
        Date: formatMixedDate(c.iso),
        Status: c.code || '—',
        Punches: c.hasPunch ? 'Yes' : 'No'
      }));
    const ws = XLSX.utils.json_to_sheet(exportRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Monthly Attendance');
    XLSX.writeFile(wb, `Monthly_Attendance_${selectedEmployee.code}_${selectedMonth}.xlsx`);
    setOptionsOpen(false);
  };

  const handleExportSubmit = (e) => {
    e.preventDefault();
    const targetEmps = filteredEmployees.filter((emp) => {
      if (exportFilters.department !== 'all' && emp.department !== exportFilters.department) {
        return false;
      }
      return true;
    });
    const exportRows = targetEmps.map((emp, idx) => ({
      SN: idx + 1,
      'Employee ID': emp.code,
      'Employee Name': emp.name,
      Department: emp.department,
      Designation: emp.designation,
      Period: formatMonthBadge(selectedMonth),
      Shift: emp.shiftName
    }));
    const ws = XLSX.utils.json_to_sheet(exportRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Monthly Attendance');
    XLSX.writeFile(wb, `Monthly_Attendance_${formatMonthBadge(selectedMonth)}.xlsx`);
    setExportModalOpen(false);
    setToast({ show: true, message: 'Monthly Attendance exported.', type: 'success' });
  };

  const handleDownloadTemplate = () => {
    const sample = [
      {
        'Employee ID': 'RRS001',
        Date: `${uploadPeriodDate}-01`,
        Status: 'P',
        'Check-In': '09:00 AM',
        'Check-Out': '06:00 PM'
      }
    ];
    const ws = XLSX.utils.json_to_sheet(sample);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Monthly Template');
    XLSX.writeFile(wb, `Monthly_Attendance_Template_${uploadPeriodDate}.xlsx`);
  };

  const handleUploadSubmit = async (e) => {
    e.preventDefault();
    if (!uploadFile) {
      setToast({ show: true, message: 'Please select a file to upload.', type: 'error' });
      return;
    }
    try {
      const buf = await uploadFile.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const firstSheet = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(firstSheet);
      const nextOverrides = { ...overrides };
      let importedCount = 0;
      rows.forEach((r) => {
        const empId = r['Employee ID'] || r.employeeId || r.empId;
        const dateVal = String(r.Date || r.date || '').slice(0, 10);
        const statusVal = String(r.Status || r.status || 'P').toUpperCase();
        if (empId && dateVal && importTypes[statusVal]) {
          nextOverrides[`${empId}_${dateVal}`] = {
            code: statusVal,
            hasPunch: Boolean(r['Check-In'] || r['Check-Out'])
          };
          importedCount += 1;
        }
      });
      setOverrides(nextOverrides);
      setUploadModalOpen(false);
      setUploadFile(null);
      setToast({
        show: true,
        message: `Imported ${importedCount} record(s) from ${uploadFile.name}.`,
        type: 'success'
      });
    } catch (err) {
      console.error('Upload parse error:', err);
      setToast({ show: true, message: 'Could not read the selected file.', type: 'error' });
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
            <span className={styles.activeBreadcrumb}>Monthly Attendance</span>
          </nav>
          <h1 className={styles.pageTitle}>
            <Fingerprint size={18} />
            <span>Monthly Attendance</span>
          </h1>
          <p className={styles.pageSubtitle}>
            View monthly attendance at employee level in a calendar view.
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
                    department: deptFilter,
                    terminal: terminalFilter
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
              <button type="button" className={styles.optionsMenuItem} onClick={handleExportExcel}>
                <Download size={14} />
                <span>Download</span>
              </button>
            </div>
          )}
        </div>
      </header>

      {/* 4 Attendance Module Dropdown Filters */}
      <div className={styles.dropdownsRow}>
        <div className={styles.filterField}>
          <label>Client</label>
          <select
            className={styles.filterSelect}
            value={clientFilter}
            onChange={(e) => setClientFilter(e.target.value)}
          >
            <option value="all">All Clients</option>
            {clients.map((c) => {
              const name = c.clientName || c.name;
              return (
                <option key={c._id || name} value={name}>
                  {name}
                </option>
              );
            })}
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
            {departmentOptions.map((d) => (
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
            {BIOMETRIC_DEVICES.map((dev) => (
              <option key={dev.id} value={dev.name}>
                {dev.name}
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
            {BIOMETRIC_METHODS.filter((m) => m.value !== 'all').map((m) => (
              <option key={m.value} value={m.label}>
                {m.label}
              </option>
            ))}
            <option value="Manual">Manual</option>
          </select>
        </div>
      </div>

      {/* Month Stepper + Employee Stepper + View */}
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
          >
            <ChevronLeft size={15} />
          </button>
          <select
            className={styles.empSelect}
            value={selectedEmpCode}
            onChange={(e) => setSelectedEmpCode(e.target.value)}
            aria-label="Select employee"
          >
            {filteredEmployees.map((emp) => (
              <option key={emp.id} value={emp.code}>
                {emp.name} ({emp.code})
              </option>
            ))}
          </select>
          <button
            type="button"
            className={styles.stepperBtn}
            onClick={() => handleStepEmployee(1)}
            title="Next Employee"
          >
            <ChevronRight size={15} />
          </button>
        </div>

        <button type="button" className={styles.viewBtn} onClick={loadData}>
          <Search size={14} />
          <span>View</span>
        </button>
      </div>

      {/* Main 2-Column Content */}
      <div className={styles.mainGrid}>
        {/* Left Employee Profile Card */}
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
                <span className={styles.detailVal}>{selectedEmployee.location}</span>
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
                <span className={styles.detailVal}>{selectedEmployee.shiftName}</span>
              </div>
            </div>

            <div className={styles.profileActions}>
              <button
                type="button"
                className={styles.replaceBtn}
                onClick={() => setReplaceModalOpen(true)}
              >
                <Zap size={14} />
                <span>Replace</span>
              </button>
              <button type="button" className={styles.recalcBtn} onClick={handleRecalculate}>
                <RefreshCw size={14} />
                <span>Recalculate</span>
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
                {calendarWeeks.map((week, wIdx) => (
                  <tr key={`week-${wIdx}`}>
                    {week.map((cell) => {
                      if (cell.empty) {
                        return <td key={cell.key} className={styles.emptyDayCell} />;
                      }
                      return (
                        <td
                          key={cell.key}
                          className={getCellClass(cell.code)}
                          onClick={() =>
                            setDayModal({
                              iso: cell.iso,
                              dayNum: cell.dayNum,
                              code: cell.code || 'P',
                              hasPunch: cell.hasPunch
                            })
                          }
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
              Absent: {monthlySummary.A}
            </span>
            <span className={styles.summaryPill} style={{ background: '#73dbe7' }}>
              Present: {monthlySummary.P}
            </span>
            <span className={styles.summaryPill} style={{ background: '#fde68a' }}>
              Late: {monthlySummary.L}
            </span>
            <span className={styles.summaryPill} style={{ background: '#93c5fd' }}>
              Half Day: {monthlySummary.HD}
            </span>
            <span className={styles.summaryPill} style={{ background: '#eb4888', color: '#fff' }}>
              Leave: {monthlySummary.UL}
            </span>
            <span className={styles.summaryPill} style={{ background: '#b0b3b8' }}>
              Week Off: {monthlySummary.W}
            </span>
          </div>
        </div>
      </div>

      {/* Icons & Legend matching our Attendance Module */}
      <div className={styles.legendSection}>
        <span className={styles.legendLabel}>Icons &amp; Legend:</span>
        <div className={styles.legendBar}>
          <span className={styles.legendItem}>
            <Clock size={13} /> : Time punches exist
          </span>
          <span className={styles.legendItem} style={{ color: '#73dbe7' }}>
            P : Present
          </span>
          <span className={styles.legendItem} style={{ color: '#ff7777' }}>
            A : Absent
          </span>
          <span className={styles.legendItem} style={{ color: '#fde68a' }}>
            L : Late
          </span>
          <span className={styles.legendItem} style={{ color: '#93c5fd' }}>
            HD : Half Day
          </span>
          <span className={styles.legendItem} style={{ color: '#86efac' }}>
            H : Holiday
          </span>
          <span className={styles.legendItem} style={{ color: '#cbd5e1' }}>
            W : Week Off
          </span>
          <span className={styles.legendItem} style={{ color: '#facc15' }}>
            CO : Comp Off
          </span>
          <span className={styles.legendItem} style={{ color: '#fb923c' }}>
            CL : Casual Leave
          </span>
          <span className={styles.legendItem} style={{ color: '#a3e635' }}>
            EL : Earned Leave
          </span>
          <span className={styles.legendItem} style={{ color: '#f472b6' }}>
            SL : Sick Leave
          </span>
          <span className={styles.legendItem} style={{ color: '#fb7185' }}>
            UL : Unpaid Leave
          </span>
        </div>
      </div>

      {/* Edit Day Status Modal */}
      {dayModal && (
        <div className={styles.modalBackdrop} onClick={() => setDayModal(null)}>
          <form
            className={styles.modalBox}
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSaveDayStatus}
          >
            <div className={styles.modalHeader}>
              <h3>Edit Attendance — {formatMixedDate(dayModal.iso)}</h3>
              <button type="button" className={styles.closeBtn} onClick={() => setDayModal(null)}>
                <X size={18} />
              </button>
            </div>
            <div className={styles.modalBody}>
              <div className={styles.modalRow}>
                <label>Attendance Status</label>
                <select
                  className={styles.modalInput}
                  value={dayModal.code}
                  onChange={(e) => setDayModal((d) => ({ ...d, code: e.target.value }))}
                >
                  {STATUS_OPTIONS.map((opt) => (
                    <option key={opt.code} value={opt.code}>
                      {opt.code} - {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className={styles.modalFooter}>
              <button type="button" className={styles.cancelBtn} onClick={() => setDayModal(null)}>
                Cancel
              </button>
              <button type="submit" className={styles.saveBtn}>
                Save
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Replace Status Modal */}
      {replaceModalOpen && (
        <div className={styles.modalBackdrop} onClick={() => setReplaceModalOpen(false)}>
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
                onClick={() => setReplaceModalOpen(false)}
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
            </div>
            <div className={styles.modalFooter}>
              <button
                type="button"
                className={styles.cancelBtn}
                onClick={() => setReplaceModalOpen(false)}
              >
                Cancel
              </button>
              <button type="submit" className={styles.saveBtn}>
                Replace All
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
                <label>Client</label>
                <select
                  className={styles.modalInput}
                  value={exportFilters.client}
                  onChange={(e) => setExportFilters((f) => ({ ...f, client: e.target.value }))}
                >
                  <option value="all">All Clients</option>
                  {clients.map((c) => {
                    const name = c.clientName || c.name;
                    return (
                      <option key={c._id || name} value={name}>
                        {name}
                      </option>
                    );
                  })}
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
                  {departmentOptions.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <div className={styles.cleanRow}>
                <label>Biometric Terminal</label>
                <select
                  className={styles.modalInput}
                  value={exportFilters.terminal}
                  onChange={(e) => setExportFilters((f) => ({ ...f, terminal: e.target.value }))}
                >
                  <option value="all">All Terminals</option>
                  {BIOMETRIC_DEVICES.map((dev) => (
                    <option key={dev.id} value={dev.name}>
                      {dev.name}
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
        <div className={styles.modalBackdrop} onClick={() => setUploadModalOpen(false)}>
          <form
            className={styles.cleanModalBox}
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleUploadSubmit}
          >
            <div className={styles.cleanModalHeader}>
              <button
                type="button"
                className={styles.closeBtn}
                onClick={() => setUploadModalOpen(false)}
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
              >
                Close
              </button>
              <button type="submit" className={styles.saveBtn} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Upload size={14} />
                <span>Upload</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

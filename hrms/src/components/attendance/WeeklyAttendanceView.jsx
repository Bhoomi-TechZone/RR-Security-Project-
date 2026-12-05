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
  X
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
import styles from './WeeklyAttendanceView.module.css';

const PAGE_SIZE = 10;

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
  const companyId = activeCompany?.companyId || activeCompany?.id || 'RRS8392014SEC';

  const [employees, setEmployees] = useState([]);
  const [clients, setClients] = useState([]);
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [overrides, setOverrides] = useState({});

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
    setLoading(true);
    try {
      const [empList, clientList, attList] = await Promise.all([
        employeeService.getEmployees(companyId).catch(() => []),
        clientService.getClients(companyId).catch(() => []),
        attendanceService
          .getAttendanceRecords(companyId, { fromDate: weekStart, toDate: weekEnd })
          .catch(() => [])
      ]);
      setEmployees(Array.isArray(empList) ? empList : []);
      setClients(Array.isArray(clientList) ? clientList : []);
      setRecords(Array.isArray(attList) ? attList : []);
    } catch (err) {
      console.error('Failed to load weekly attendance:', err);
    } finally {
      setLoading(false);
    }
  }, [companyId, weekStart, weekEnd]);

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

  const weeklyRows = useMemo(() => {
    const baseEmployees =
      employees.length > 0
        ? employees.filter((e) => String(e.status || '').toLowerCase() !== 'inactive')
        : [
            {
              employeeId: 'RRS001',
              name: 'Bandna Rana',
              designation: 'HR Manager',
              department: 'Human Resources',
              clientName: 'RR Security & Facilities'
            }
          ];

    const todayIso = new Date().toISOString().slice(0, 10);

    return baseEmployees.map((emp) => {
      const code = emp.employeeCode || emp.employeeId || emp.code || '—';
      const empName = emp.name || emp.employeeName || 'Staff';
      const empClient = emp.clientName || emp.client || 'General';
      const empDept = emp.department || 'Operations';

      const empRecs = records.filter((r) => {
        const rCode = String(r.employeeCode || r.employeeId || '').toLowerCase();
        const rName = String(r.employeeName || r.name || '').toLowerCase();
        return rCode === code.toLowerCase() || rName === empName.toLowerCase();
      });

      const summary = { P: 0, L: 0, A: 0, W: 0 };
      let totalHrs = 0;

      const days = weekDays.map((iso) => {
        const [y, m, d] = iso.split('-').map(Number);
        const weekday = new Date(y, m - 1, d).getDay();
        const ovKey = `${code}_${iso}`;
        const rec = empRecs.find((r) => String(r.date || '').slice(0, 10) === iso);

        let statusCode = '';
        let timeLabel = '';
        let hasPunch = false;

        if (overrides[ovKey]) {
          statusCode = overrides[ovKey].code;
          hasPunch = overrides[ovKey].hasPunch;
          timeLabel = overrides[ovKey].timeLabel || '';
        } else if (rec) {
          statusCode = mapRecordStatusToCode(rec);
          const inT = rec.checkIn || rec.inTime || '';
          const outT = rec.checkOut || rec.outTime || '';
          hasPunch = Boolean(inT || outT);
          if (inT && outT) timeLabel = `${String(inT).slice(0, 5)} - ${String(outT).slice(0, 5)}`;
          else if (inT) timeLabel = String(inT).slice(0, 5);
          totalHrs += calcHoursDecimal(inT, outT);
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
          deviceName: rec?.deviceName || '',
          method: rec?.method || ''
        };
      });

      return {
        id: emp._id || code,
        code,
        name: empName,
        department: empDept,
        client: empClient,
        days,
        summary,
        totalHrs: totalHrs.toFixed(1)
      };
    });
  }, [employees, records, weekDays, overrides]);

  const filteredRows = useMemo(() => {
    return weeklyRows.filter((row) => {
      if (clientFilter !== 'all' && row.client !== clientFilter) return false;
      if (deptFilter !== 'all' && row.department !== deptFilter) return false;
      if (
        terminalFilter !== 'all' &&
        !row.days.some((d) => d.deviceName === terminalFilter)
      ) {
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
    if (['UL', 'CL', 'EL', 'SL', 'CO'].includes(code)) return styles.cellLeave;
    return '';
  };

  const handleSaveDay = (e) => {
    e.preventDefault();
    if (!dayModal) return;
    setOverrides((prev) => ({
      ...prev,
      [`${dayModal.empCode}_${dayModal.iso}`]: {
        code: dayModal.code,
        hasPunch: dayModal.hasPunch,
        timeLabel: dayModal.timeLabel
      }
    }));
    setDayModal(null);
    setToast({
      show: true,
      message: `Updated ${dayModal.empName} (${formatShortDay(dayModal.iso)}) to ${dayModal.code}.`,
      type: 'success'
    });
  };

  const handleExportExcel = () => {
    const exportRows = filteredRows.map((row, idx) => {
      const obj = {
        SN: idx + 1,
        'Employee ID': row.code,
        'Employee Name': row.name,
        Department: row.department,
        Client: row.client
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
          >
            <Search size={14} />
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
                    Loading weekly attendance...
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
                        onClick={() =>
                          setDayModal({
                            empCode: row.code,
                            empName: row.name,
                            iso: d.iso,
                            code: d.statusCode || 'P',
                            hasPunch: d.hasPunch,
                            timeLabel: d.timeLabel
                          })
                        }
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

      {/* Edit Day Status Modal */}
      {dayModal && (
        <div className={styles.modalBackdrop} onClick={() => setDayModal(null)}>
          <form
            className={styles.modalBox}
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSaveDay}
          >
            <div className={styles.modalHeader}>
              <h3>
                {dayModal.empName} — {formatShortDay(dayModal.iso)}
              </h3>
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
    </div>
  );
}

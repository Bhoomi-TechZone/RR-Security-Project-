import React from 'react';
import {
  Search,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import styles from './AttendanceFilters.module.css';

const DEFAULT_SITES = ['Main Gate', 'Warehouse', 'Office Building', 'Hospital Block', 'Parking Area', 'Main Site', 'HQ Tower'];
const DEFAULT_DEPTS = ['Security', 'Operations', 'Administration', 'HR', 'Accounts', 'Housekeeping', 'Facility Management'];
const STATUS_OPTIONS = [
  { value: '', label: 'All Statuses' },
  { value: 'present', label: 'Present' },
  { value: 'absent', label: 'Absent' },
  { value: 'half_day', label: 'Half Day' },
  { value: 'leave', label: 'On Leave' },
  { value: 'late', label: 'Late / Early' },
];

const addMonths = (monthStr, n) => {
  const [y, m] = (monthStr || new Date().toISOString().slice(0, 7)).split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  const nextY = d.getFullYear();
  const nextM = String(d.getMonth() + 1).padStart(2, '0');
  return `${nextY}-${nextM}`;
};

function AttendanceFilters({
  filters,
  onChange,
  selectedMonth,
  onMonthChange,
  records = [],
  clients = [],
  sites = [],
  departments = [],
  employees = [],
}) {
  const handleChange = (key, value) => onChange({ ...filters, [key]: value });

  const dynamicClients = Array.from(
    new Set([
      ...clients.map((c) => c.clientName || c.name || c),
      ...records.map((r) => r.companyName || r.clientName).filter(Boolean),
    ])
  ).filter(Boolean);

  const dynamicSites = Array.from(
    new Set([
      ...DEFAULT_SITES,
      ...sites.map((s) => s.name || s),
      ...records.map((r) => r.site).filter(Boolean),
    ])
  ).filter(Boolean);

  const dynamicDepts = Array.from(
    new Set([
      ...DEFAULT_DEPTS,
      ...departments.map((d) => d.name || d),
      ...records.map((r) => r.department).filter(Boolean),
    ])
  ).filter(Boolean);

  const dynamicEmployees = React.useMemo(() => {
    const map = new Map();
    (employees || []).forEach((e) => {
      const id = String(e.employeeId || e.employeeCode || e._id || '').trim();
      if (!id) return;
      const fullName = `${e.firstName || ''} ${e.lastName || ''}`.trim() || e.name || e.employeeName || id;
      map.set(id, { id, name: fullName, code: e.employeeId || e.employeeCode || '' });
    });
    (records || []).forEach((r) => {
      const id = String(r.employeeId || '').trim();
      if (!id) return;
      if (!map.has(id)) {
        map.set(id, { id, name: r.employeeName || id, code: id });
      }
    });
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [employees, records]);

  return (
    <div className={styles.filterContainer}>
      {/* Row 1: Labeled Dropdown Grid matching Biometric Attendance */}
      <div className={styles.dropdownsRow}>
        <div className={styles.filterField}>
          <label>Client</label>
          <select
            className={styles.filterSelect}
            value={filters.companyId || ''}
            onChange={(e) => handleChange('companyId', e.target.value)}
          >
            <option value="">All Clients</option>
            {dynamicClients.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>

        <div className={styles.filterField}>
          <label>Site</label>
          <select
            className={styles.filterSelect}
            value={filters.site || ''}
            onChange={(e) => handleChange('site', e.target.value)}
          >
            <option value="">All Sites</option>
            {dynamicSites.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>

        <div className={styles.filterField}>
          <label>Department</label>
          <select
            className={styles.filterSelect}
            value={filters.department || ''}
            onChange={(e) => handleChange('department', e.target.value)}
          >
            <option value="">All Departments</option>
            {dynamicDepts.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
        </div>

        <div className={styles.filterField}>
          <label>Status</label>
          <select
            className={styles.filterSelect}
            value={filters.status || ''}
            onChange={(e) => handleChange('status', e.target.value)}
          >
            {STATUS_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Row 2: Month Stepper + Employee Filter + View */}
      <div className={styles.controlsRow}>
        <div className={styles.controlsLeft}>
          <div className={styles.stepperGroup}>
            <button
              type="button"
              className={styles.stepperBtn}
              onClick={() => onMonthChange(addMonths(selectedMonth, -1))}
              title="Previous month"
            >
              <ChevronLeft size={15} />
            </button>
            <input
              type="month"
              className={styles.dateInput}
              value={selectedMonth}
              onChange={(e) => onMonthChange(e.target.value)}
              aria-label="Select month"
            />
            <button
              type="button"
              className={styles.stepperBtn}
              onClick={() => onMonthChange(addMonths(selectedMonth, 1))}
              title="Next month"
            >
              <ChevronRight size={15} />
            </button>
          </div>
        </div>

        {/* Joined Employee Dropdown + View Button */}
        <div className={styles.searchGroup}>
          <select
            className={styles.empSelect}
            value={filters.employeeId || ''}
            onChange={(e) => handleChange('employeeId', e.target.value)}
            title="Filter by Employee"
          >
            <option value="">All Employees</option>
            {dynamicEmployees.map((emp) => (
              <option key={emp.id} value={emp.id}>
                {emp.name} {emp.code && emp.code !== emp.name ? `(${emp.code})` : ''}
              </option>
            ))}
          </select>

          <button
            type="button"
            className={styles.viewBtn}
            onClick={() => handleChange('employeeId', filters.employeeId || '')}
            title="View filtered attendance"
          >
            <Search size={14} />
            <span>View</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export default AttendanceFilters;

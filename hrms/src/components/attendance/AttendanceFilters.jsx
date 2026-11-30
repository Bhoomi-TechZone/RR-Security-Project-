import React from 'react';
import {
  Search,
  RotateCcw,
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

const MONTH_OPTIONS = [
  { value: '', label: 'All Months' },
  { value: '01', label: 'January' },
  { value: '02', label: 'February' },
  { value: '03', label: 'March' },
  { value: '04', label: 'April' },
  { value: '05', label: 'May' },
  { value: '06', label: 'June' },
  { value: '07', label: 'July' },
  { value: '08', label: 'August' },
  { value: '09', label: 'September' },
  { value: '10', label: 'October' },
  { value: '11', label: 'November' },
  { value: '12', label: 'December' },
];

const TIMEFRAME_OPTIONS = [
  { value: 'month', label: 'Current Month' },
  { value: 'date', label: 'Single Date' },
  { value: 'range', label: 'Date Range' },
  { value: 'year', label: 'Specific Year' },
  { value: 'all', label: 'All Records' },
];

const formatDisplayMonth = (monthStr) => {
  if (!monthStr) return '—';
  const [y, m] = monthStr.split('-').map(Number);
  const d = new Date(y, (m || 1) - 1, 1);
  return d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
};

const addMonths = (monthStr, n) => {
  const [y, m] = (monthStr || new Date().toISOString().slice(0, 7)).split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  const nextY = d.getFullYear();
  const nextM = String(d.getMonth() + 1).padStart(2, '0');
  return `${nextY}-${nextM}`;
};

const addDays = (dateStr, n) => {
  const base = dateStr || `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}-${String(new Date().getDate()).padStart(2, '0')}`;
  const [y, m, day] = base.split('-').map(Number);
  const d = new Date(y, (m || 1) - 1, (day || 1) + n);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
};

const formatDisplayWeek = (startStr, endStr) => {
  if (!startStr || !endStr) return '—';
  const d1 = new Date(startStr + 'T00:00:00');
  const d2 = new Date(endStr + 'T00:00:00');
  if (isNaN(d1.getTime()) || isNaN(d2.getTime())) return `${startStr} - ${endStr}`;
  const p1 = d1.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
  const p2 = d2.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  return `${p1} – ${p2}`;
};

function AttendanceFilters({
  filters,
  onChange,
  onReset,
  timeframe = 'month',
  onTimeframeChange,
  activeTab,
  selectedMonth,
  onMonthChange,
  selectedDate,
  onDateChange,
  selectedWeekDate,
  onWeekDateChange,
  weekRange,
  onPrevWeek,
  onNextWeek,
  selectedYear,
  onYearChange,
  fromDate,
  toDate,
  onRangeChange,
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

  const yearsList = ['2024', '2025', '2026', '2027', '2028', '2029', '2030'];

  const selectedMonthNum = React.useMemo(() => {
    if (selectedMonth) {
      const parts = selectedMonth.split('-');
      return parts.length === 2 ? parts[1] : selectedMonth;
    }
    if (selectedDate && selectedDate.length >= 7) {
      return selectedDate.slice(5, 7);
    }
    return '';
  }, [selectedDate, selectedMonth]);

  const selectedYearVal = React.useMemo(() => {
    if (selectedMonth && selectedMonth.length >= 4) {
      return selectedMonth.slice(0, 4);
    }
    if (selectedYear) return String(selectedYear);
    if (selectedDate && selectedDate.length >= 4) {
      return selectedDate.slice(0, 4);
    }
    return '';
  }, [selectedDate, selectedYear, selectedMonth]);

  const handleMonthSelect = (mVal) => {
    const currentY = selectedYearVal || String(new Date().getFullYear());
    const fullMonthStr = mVal ? `${currentY}-${mVal}` : '';
    if (onMonthChange) onMonthChange(fullMonthStr);

    if (activeTab === 'daily' || activeTab === 'monthly') {
      if (mVal) {
        const baseDate = selectedDate || `${currentY}-${mVal}-01`;
        const [y, , d] = baseDate.split('-').map(Number);
        const mIdx = parseInt(mVal, 10) - 1;
        const maxD = new Date(y, mIdx + 1, 0).getDate();
        const safeD = Math.min(d || 1, maxD);
        const newDate = `${y}-${mVal}-${String(safeD).padStart(2, '0')}`;
        if (onDateChange) onDateChange(newDate);
      }
    }
  };

  const handleYearSelect = (yVal) => {
    if (onYearChange) onYearChange(yVal);

    if (activeTab === 'daily' || activeTab === 'monthly') {
      if (yVal) {
        const currentM = selectedMonthNum || String(new Date().getMonth() + 1).padStart(2, '0');
        const baseDate = selectedDate || `${yVal}-${currentM}-01`;
        const [, m, d] = baseDate.split('-').map(Number);
        const mIdx = (m || 1) - 1;
        const maxD = new Date(Number(yVal), mIdx + 1, 0).getDate();
        const safeD = Math.min(d || 1, maxD);
        const newDate = `${yVal}-${String(mIdx + 1).padStart(2, '0')}-${String(safeD).padStart(2, '0')}`;
        if (onDateChange) onDateChange(newDate);
      }
    }
  };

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

      {/* Row 2: Stepper + Employee Filter + Search + Reset */}
      <div className={styles.controlsRow}>
        {/* Timeframe Stepper */}
        <div className={styles.controlsLeft}>
          {activeTab === 'daily' && (
            <div className={styles.stepperGroup}>
              <button
                type="button"
                className={styles.stepperBtn}
                onClick={() => onDateChange && onDateChange(addDays(selectedDate, -1))}
                title="Previous day"
              >
                <ChevronLeft size={15} />
              </button>
              <input
                type="date"
                className={styles.dateInput}
                value={selectedDate || ''}
                onChange={(e) => onDateChange(e.target.value)}
                aria-label="Filter by Date"
              />
              <button
                type="button"
                className={styles.stepperBtn}
                onClick={() => onDateChange && onDateChange(addDays(selectedDate, 1))}
                title="Next day"
              >
                <ChevronRight size={15} />
              </button>
            </div>
          )}

          {activeTab === 'weekly' && (
            <div className={styles.stepperGroup}>
              <button
                type="button"
                className={styles.stepperBtn}
                onClick={onPrevWeek}
                title="Previous week"
              >
                <ChevronLeft size={15} />
              </button>
              <span className={styles.rangeLabel}>
                {formatDisplayWeek(weekRange?.start, weekRange?.end)}
              </span>
              <button
                type="button"
                className={styles.stepperBtn}
                onClick={onNextWeek}
                title="Next week"
              >
                <ChevronRight size={15} />
              </button>
            </div>
          )}

          {(activeTab === 'overview' || activeTab === 'monthly') && (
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
          )}

          {!activeTab && (
            <div className={styles.stepperGroup}>
              <select
                className={styles.timeframeSelect}
                value={timeframe}
                onChange={(e) => onTimeframeChange(e.target.value)}
              >
                {TIMEFRAME_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
              {timeframe === 'month' && (
                <>
                  <button
                    type="button"
                    className={styles.stepperBtn}
                    onClick={() => onMonthChange(addMonths(selectedMonth, -1))}
                  >
                    <ChevronLeft size={15} />
                  </button>
                  <span className={styles.rangeLabel}>{formatDisplayMonth(selectedMonth)}</span>
                  <button
                    type="button"
                    className={styles.stepperBtn}
                    onClick={() => onMonthChange(addMonths(selectedMonth, 1))}
                  >
                    <ChevronRight size={15} />
                  </button>
                </>
              )}
              {timeframe === 'date' && (
                <input
                  type="date"
                  className={styles.dateInput}
                  value={selectedDate || ''}
                  onChange={(e) => onDateChange(e.target.value)}
                />
              )}
              {timeframe === 'range' && (
                <div className={styles.rangeInputs}>
                  <input
                    type="date"
                    className={styles.inlineDatePicker}
                    value={fromDate || ''}
                    onChange={(e) => onRangeChange({ fromDate: e.target.value, toDate })}
                  />
                  <span className={styles.rangeText}>to</span>
                  <input
                    type="date"
                    className={styles.inlineDatePicker}
                    value={toDate || ''}
                    onChange={(e) => onRangeChange({ fromDate, toDate: e.target.value })}
                  />
                </div>
              )}
              {timeframe === 'year' && (
                <select
                  className={styles.timeframeSelect}
                  value={selectedYear}
                  onChange={(e) => onYearChange(e.target.value)}
                >
                  {yearsList.map((y) => (
                    <option key={y} value={y}>{y}</option>
                  ))}
                </select>
              )}
            </div>
          )}
        </div>

        {/* Employee Dropdown + Search + Reset */}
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

          <div className={styles.searchWrap}>
            <Search size={14} className={styles.searchIcon} />
            <input
              className={styles.search}
              placeholder="Search name or ID..."
              value={filters.search || ''}
              onChange={(e) => handleChange('search', e.target.value)}
            />
          </div>

          <button
            type="button"
            className={styles.resetBtn}
            onClick={onReset}
            title="Reset all filters"
          >
            <RotateCcw size={14} />
            <span>Reset</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export default AttendanceFilters;

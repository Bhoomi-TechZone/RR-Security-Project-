import React, { useState, useEffect } from 'react';
import {
  Search,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import styles from './AttendanceFilters.module.css';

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
  costCenters = [],
  departments = [],
  employees = [],
  onViewSubmit,
}) {
  const [searchDraft, setSearchDraft] = useState(filters.search || '');

  useEffect(() => {
    setSearchDraft(filters.search || '');
  }, [filters.search]);

  const handleChange = (key, value) => onChange({ ...filters, [key]: value });

  const dynamicClients = Array.from(
    new Set([
      ...clients.map((c) => c.clientName || c.name || c).filter(Boolean),
      ...employees.map((e) => e.clientName || e.companyName).filter(Boolean),
      ...records.map((r) => r.companyName || r.clientName).filter(Boolean),
    ])
  ).filter(Boolean).sort();

  const dynamicSites = Array.from(
    new Set([
      ...sites.map((s) => s.locationName || s.name || s).filter(Boolean),
      ...employees.map((e) => e.location || e.site).filter(Boolean),
      ...records.map((r) => r.site).filter(Boolean),
    ])
  ).filter(Boolean).sort();

  const dynamicCostCenters = Array.from(
    new Set([
      ...costCenters.map((cc) => cc.name || cc).filter(Boolean),
      ...employees.map((e) => e.costCenter).filter(Boolean),
    ])
  ).filter(Boolean).sort();

  const dynamicDepts = Array.from(
    new Set([
      ...departments.map((d) => d.name || d).filter(Boolean),
      ...employees.map((e) => e.department).filter(Boolean),
      ...records.map((r) => r.department).filter(Boolean),
    ])
  ).filter(Boolean).sort();

  const handleApplyView = () => {
    const updated = { ...filters, search: searchDraft.trim() };
    onChange(updated);
    if (onViewSubmit) onViewSubmit(updated);
  };

  return (
    <div className={styles.filterContainer}>
      {/* Row 1: Dynamic Company-Isolated Filters */}
      <div className={styles.dropdownsRow}>
        <div className={styles.filterField}>
          <label>Business Unit / Client</label>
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
          <label>Location</label>
          <select
            className={styles.filterSelect}
            value={filters.site || ''}
            onChange={(e) => handleChange('site', e.target.value)}
          >
            <option value="">All Locations</option>
            {dynamicSites.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>

        <div className={styles.filterField}>
          <label>Cost Center</label>
          <select
            className={styles.filterSelect}
            value={filters.costCenter || ''}
            onChange={(e) => handleChange('costCenter', e.target.value)}
          >
            <option value="">All Cost Centers</option>
            {dynamicCostCenters.map((cc) => (
              <option key={cc} value={cc}>{cc}</option>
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
      </div>

      {/* Row 2: Month Stepper + Search Employee Name + View Button */}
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

        {/* Search Employee Name + View Button (blank shows all employees; name shows matching employee) */}
        <div className={styles.searchGroup}>
          <input
            type="text"
            className={styles.empSelect}
            style={{ background: '#fff' }}
            placeholder="Search Employee Name (blank for all)"
            value={searchDraft}
            onChange={(e) => setSearchDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleApplyView();
              }
            }}
            aria-label="Search Employee Name"
          />

          <button
            type="button"
            className={styles.viewBtn}
            onClick={handleApplyView}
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

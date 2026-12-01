import React, { useState } from 'react';
import { X, Download } from 'lucide-react';
import styles from './AttendanceExportModal.module.css';

const FORMAT_OPTIONS = [
  { value: 'excel', label: 'Excel (.xlsx)' },
  { value: 'csv', label: 'CSV (.csv)' },
  { value: 'pdf', label: 'PDF (.pdf)' }
];

const formatPeriodDisplay = (ym) => {
  if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return ym || '—';
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, (m || 1) - 1, 1);
  return `${d.toLocaleDateString('en-US', { month: 'short' }).toUpperCase()}-${y}`;
};

function AttendanceExportModal({
  isOpen,
  onClose,
  onExport,
  records = [],
  clients = [],
  currentMonth,
  activeCompanyName = 'RR Security'
}) {
  if (!isOpen) return null;

  const today = new Date().toISOString().split('T')[0];
  const displayMonth = currentMonth || today.slice(0, 7);

  const [form, setForm] = useState({
    fromDate: today,
    toDate: today,
    companyId: '',
    site: '',
    department: '',
    status: '',
    format: 'excel'
  });

  const dynamicClients = Array.from(
    new Set([
      activeCompanyName,
      ...clients.filter(c => !c.status || c.status === 'active').map(c => c.clientName || c.name),
      ...records.map(r => r.companyName || r.clientName)
    ].filter(Boolean))
  );

  const dynamicSites = Array.from(
    new Set(records.map(r => r.site).filter(Boolean))
  );

  const dynamicDepartments = Array.from(
    new Set(records.map(r => r.department).filter(Boolean))
  );

  const handleChange = (key, value) => setForm((prev) => ({ ...prev, [key]: value }));

  const handleExport = (e) => {
    e.preventDefault();
    onExport(form);
  };

  return (
    <div className={styles.overlay} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={styles.modal}>
        {/* Minimal Close Header */}
        <div className={styles.header}>
          <button type="button" className={styles.closeBtn} onClick={onClose} aria-label="Close modal">
            <X size={18} />
          </button>
        </div>

        <form className={styles.formWrap} onSubmit={handleExport}>
          <div className={styles.body}>
            {/* Row 1: Period */}
            <div className={styles.formRow}>
              <label className={styles.rowLabel}>Period</label>
              <div className={styles.periodValue}>{formatPeriodDisplay(displayMonth)}</div>
            </div>

            {/* Row 2: Date Range */}
            <div className={styles.formRow}>
              <label className={styles.rowLabel}>Date Range</label>
              <div className={styles.datePair}>
                <input
                  type="date"
                  className={styles.input}
                  value={form.fromDate}
                  onChange={(e) => handleChange('fromDate', e.target.value)}
                  aria-label="From Date"
                />
                <span className={styles.dateSep}>to</span>
                <input
                  type="date"
                  className={styles.input}
                  value={form.toDate}
                  min={form.fromDate}
                  onChange={(e) => handleChange('toDate', e.target.value)}
                  aria-label="To Date"
                />
              </div>
            </div>

            {/* Row 3: Client */}
            <div className={styles.formRow}>
              <label className={styles.rowLabel}>Client</label>
              <select
                className={styles.input}
                value={form.companyId}
                onChange={(e) => handleChange('companyId', e.target.value)}
              >
                <option value="">All Clients</option>
                {dynamicClients.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>

            {/* Row 4: Site */}
            <div className={styles.formRow}>
              <label className={styles.rowLabel}>Site</label>
              <select
                className={styles.input}
                value={form.site}
                onChange={(e) => handleChange('site', e.target.value)}
              >
                <option value="">All Sites</option>
                {dynamicSites.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>

            {/* Row 5: Department */}
            <div className={styles.formRow}>
              <label className={styles.rowLabel}>Department</label>
              <select
                className={styles.input}
                value={form.department}
                onChange={(e) => handleChange('department', e.target.value)}
              >
                <option value="">All Departments</option>
                {dynamicDepartments.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>

            {/* Row 6: Format */}
            <div className={styles.formRow}>
              <label className={styles.rowLabel}>Format</label>
              <select
                className={styles.input}
                value={form.format}
                onChange={(e) => handleChange('format', e.target.value)}
              >
                {FORMAT_OPTIONS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
              </select>
            </div>
          </div>

          <div className={styles.footer}>
            <button type="button" className={styles.cancelBtn} onClick={onClose}>
              Close
            </button>
            <button type="submit" className={styles.exportBtn}>
              <Download size={15} />
              <span>Download</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default AttendanceExportModal;

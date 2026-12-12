import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  ArrowLeftCircle,
  ArrowRightCircle,
  Info,
  Pencil,
  FileLock2,
  Unlock,
  RotateCcw,
  Trash2,
  X,
  Loader2
} from 'lucide-react';
import payrollService from '../../services/payrollService';
import styles from './PayrollPeriodsTab.module.css';

const SHORT_MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const TITLE_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const FULL_MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

const getDaysInMonth = (year, monthIndex1Based) => new Date(year, monthIndex1Based, 0).getDate();

const toIsoDate = (year, month1Based, day) =>
  `${year}-${String(month1Based).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

const formatDisplayDate = (isoStr) => {
  if (!isoStr || !/^\d{4}-\d{2}-\d{2}$/.test(isoStr)) return isoStr || '';
  const [y, m, d] = isoStr.split('-').map(Number);
  return `${String(d).padStart(2, '0')}-${TITLE_MONTHS[m - 1]}-${y}`;
};

const computeDaySpan = (startIso, endIso) => {
  if (!startIso || !endIso) return 30;
  const s = new Date(startIso);
  const e = new Date(endIso);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime()) || e < s) return 0;
  return Math.round((e - s) / (1000 * 60 * 60 * 24)) + 1;
};

const CUSTOM_DAYS_INFO =
  'Days are calculated from the selected date range by default. Enable to set custom payable days (20 to 31) for salary calculation.';
const DIFF_MONTH_INFO =
  'Enable when payroll dates span outside a calendar month, and pick the payroll month for this period.';

const RESET_PAYROLL_ITEMS = [
  {
    key: 'duplicateTimePunches',
    label: 'Duplicate Time Punches',
    info: 'Automatically deletes duplicate time punches within a ±2 minute time difference.'
  },
  {
    key: 'dailyAttendance',
    label: 'Daily Attendance',
    info: 'Deletes Present/Absent/Leave data for the entire month while keeping time punches.'
  },
  {
    key: 'dailyTimeData',
    label: 'Daily Time Data',
    info: 'Deletes time punches for the entire month (biometric, Gatekeeper, Remote, or Missed punches).'
  },
  {
    key: 'variableSalaryCapture',
    label: 'Variable Salary Capture (Units & Amount)',
    info: 'All variable salary data captured for the current month will be deleted.'
  },
  {
    key: 'variableDeductionCapture',
    label: 'Variable Deduction Capture',
    info: 'All variable deduction data captured for the current month will be deleted.'
  },
  {
    key: 'extraDays',
    label: 'Extra Days',
    info: 'All extra days captured for this month will be deleted.'
  },
  {
    key: 'extraHours',
    label: 'Extra Hours',
    info: 'All extra hours and overtime captured for this month will be deleted.'
  },
  {
    key: 'statutoryBonus',
    label: 'Statutory Bonus',
    info: 'Resets statutory bonus calculations prepared for this month.'
  },
  {
    key: 'payrollCalculations',
    label: 'Payroll Calculations'
  }
];

function InfoPopover({ text, ariaLabel = 'More information' }) {
  return (
    <span className={styles.infoWrap} tabIndex={0} role="note" aria-label={ariaLabel}>
      <span className={styles.plumInfoBadge}>i</span>
      <span className={styles.infoPopoverBox}>{text}</span>
    </span>
  );
}

const sanitizeCustomDaysInput = (rawValue) => {
  const digits = String(rawValue ?? '').replace(/\D/g, '').replace(/^0+/, '');
  return digits.slice(0, 2);
};

const getCustomDaysError = (enabled, valueStr) => {
  if (!enabled) return '';
  if (!valueStr) return 'Enter payable days between 20 and 31.';
  const num = Number(valueStr);
  if (!Number.isInteger(num) || num < 20 || num > 31) {
    return 'Custom days must be between 20 and 31.';
  }
  return '';
};

function CustomDaysControl({
  enabled,
  value,
  onToggle,
  onChangeValue
}) {
  return (
    <div className={styles.optionControlRow}>
      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        className={`${styles.switchBtn} ${enabled ? styles.switchOn : ''}`}
        onClick={onToggle}
      >
        <span className={styles.switchKnob} />
      </button>
      <span className={styles.optionText}>Custom Days</span>
      <input
        type="text"
        inputMode="numeric"
        maxLength={2}
        className={styles.customDaysBox}
        value={enabled ? value : '0'}
        disabled={!enabled}
        onChange={(e) => onChangeValue(sanitizeCustomDaysInput(e.target.value))}
      />
      <InfoPopover text={CUSTOM_DAYS_INFO} ariaLabel="Custom Days info" />
    </div>
  );
}

const createPeriodObject = (year, month1Based, overrides = {}) => {
  const daysInMonth = getDaysInMonth(year, month1Based);
  const monthCode = `${year}-${String(month1Based).padStart(2, '0')}`;
  const startDate = overrides.startDate || toIsoDate(year, month1Based, 1);
  const endDate = overrides.endDate || toIsoDate(year, month1Based, daysInMonth);
  const days = overrides.days !== undefined ? Number(overrides.days) : computeDaySpan(startDate, endDate);

  return {
    id: overrides.id || `period-${monthCode}`,
    monthCode,
    label: (overrides.label && overrides.label.trim()) || `${SHORT_MONTHS[month1Based - 1]}-${year}`,
    year,
    month: month1Based,
    startDate,
    endDate,
    days,
    customDays: Boolean(overrides.customDays),
    differentCalendarMonth: Boolean(overrides.differentCalendarMonth),
    isEdited: Boolean(overrides.isEdited),
    status: overrides.status || 'Open',
    reporting: Boolean(overrides.reporting)
  };
};

export default function PayrollPeriodsTab({
  companyId,
  selectedMonth,
  periods: parentPeriods,
  isPeriodsLoading: parentLoading,
  onPeriodsChange,
  addPeriodTrigger = 0,
  onResetMonthPayroll,
  onNotify
}) {
  const [selectedYear, setSelectedYear] = useState(() => {
    if (selectedMonth && /^\d{4}-\d{2}$/.test(selectedMonth)) {
      return parseInt(selectedMonth.split('-')[0], 10);
    }
    return new Date().getFullYear();
  });

  const [localPeriods, setLocalPeriods] = useState([]);
  const [localLoading, setLocalLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  const periods = parentPeriods !== undefined ? parentPeriods : localPeriods;
  const isLoading = parentPeriods !== undefined ? Boolean(parentLoading) : localLoading;

  const updatePeriodsState = useCallback(
    (updaterOrList) => {
      if (parentPeriods !== undefined && onPeriodsChange) {
        onPeriodsChange(updaterOrList);
      } else {
        setLocalPeriods((prev) =>
          typeof updaterOrList === 'function' ? updaterOrList(prev) : updaterOrList
        );
      }
    },
    [parentPeriods, onPeriodsChange]
  );

  const [isAddOpen, setIsAddOpen] = useState(false);
  const [editingPeriod, setEditingPeriod] = useState(null);
  const [statusToggleTarget, setStatusToggleTarget] = useState(null);
  const [resetTarget, setResetTarget] = useState(null);
  const [selectedResetItems, setSelectedResetItems] = useState([]);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');

  // Add Period Form State
  const [newName, setNewName] = useState('');
  const [newNameDirty, setNewNameDirty] = useState(false);
  const [newMonth, setNewMonth] = useState(() => new Date().getMonth() + 1);
  const [newYear, setNewYear] = useState(() => selectedYear);
  const [newStartDate, setNewStartDate] = useState('');
  const [newEndDate, setNewEndDate] = useState('');
  const [newCustomDaysEnabled, setNewCustomDaysEnabled] = useState(false);
  const [newCustomDays, setNewCustomDays] = useState('0');
  const [newDiffCalendarMonth, setNewDiffCalendarMonth] = useState(false);

  // Edit Period Form State
  const [editName, setEditName] = useState('');
  const [editMonth, setEditMonth] = useState(1);
  const [editYear, setEditYear] = useState(selectedYear);
  const [editStartDate, setEditStartDate] = useState('');
  const [editEndDate, setEditEndDate] = useState('');
  const [editCustomDaysEnabled, setEditCustomDaysEnabled] = useState(false);
  const [editCustomDays, setEditCustomDays] = useState('0');
  const [editDiffCalendarMonth, setEditDiffCalendarMonth] = useState(false);

  // Load live company-isolated payroll periods from MongoDB when not managed by parent
  useEffect(() => {
    if (parentPeriods !== undefined) return;
    let cancelled = false;

    const loadPeriods = async () => {
      if (!companyId) {
        setLocalPeriods([]);
        setLocalLoading(false);
        return;
      }
      setLocalPeriods([]);
      setLocalLoading(true);
      try {
        const list = await payrollService.getPayrollPeriods(companyId);
        if (!cancelled) {
          setLocalPeriods(Array.isArray(list) ? list : []);
        }
      } catch (err) {
        if (!cancelled) {
          setLocalPeriods([]);
          onNotify?.(err?.message || 'Failed to load payroll periods.', 'error');
        }
      } finally {
        if (!cancelled) setLocalLoading(false);
      }
    };

    loadPeriods();
    return () => {
      cancelled = true;
    };
  }, [companyId, parentPeriods, onNotify]);

  const yearPeriods = useMemo(() => {
    return periods
      .filter((p) => Number(p.year) === Number(selectedYear))
      .sort((a, b) => Number(b.month) - Number(a.month));
  }, [periods, selectedYear]);

  // Open Add Modal with smart default month not yet created in selectedYear
  const handleOpenAddModal = useCallback(() => {
    const existingMonths = new Set(yearPeriods.map((p) => Number(p.month)));
    let defaultM = new Date().getMonth() + 1;
    if (existingMonths.has(defaultM)) {
      for (let m = 12; m >= 1; m--) {
        if (!existingMonths.has(m)) {
          defaultM = m;
          break;
        }
      }
    }
    const y = selectedYear;
    const lastDay = getDaysInMonth(y, defaultM);
    setNewYear(y);
    setNewMonth(defaultM);
    setNewName(`${SHORT_MONTHS[defaultM - 1]}-${y}`);
    setNewNameDirty(false);
    setNewStartDate(toIsoDate(y, defaultM, 1));
    setNewEndDate(toIsoDate(y, defaultM, lastDay));
    setNewCustomDaysEnabled(false);
    setNewCustomDays('0');
    setNewDiffCalendarMonth(false);
    setIsAddOpen(true);
  }, [yearPeriods, selectedYear]);

  useEffect(() => {
    if (addPeriodTrigger > 0) {
      handleOpenAddModal();
    }
  }, [addPeriodTrigger, handleOpenAddModal]);

  const handleSaveNewPeriod = async (e) => {
    e.preventDefault();
    if (isSaving) return;
    if (!newStartDate || !newEndDate || newEndDate < newStartDate) {
      onNotify?.('End date must be on or after start date.', 'error');
      return;
    }

    const [startY, startM] = newStartDate.split('-').map(Number);
    const y = newDiffCalendarMonth ? Number(newYear) : startY;
    const m = newDiffCalendarMonth ? Number(newMonth) : startM;
    const monthCode = `${y}-${String(m).padStart(2, '0')}`;

    if (periods.some((p) => p.monthCode === monthCode)) {
      onNotify?.(`Period ${SHORT_MONTHS[m - 1]}-${y} already exists.`, 'error');
      return;
    }

    const spanDays = computeDaySpan(newStartDate, newEndDate);
    const customDaysErr = getCustomDaysError(newCustomDaysEnabled, newCustomDays);
    if (customDaysErr) {
      onNotify?.(customDaysErr, 'error');
      return;
    }

    const finalDays = newCustomDaysEnabled ? Number(newCustomDays) : spanDays;
    setIsSaving(true);
    try {
      const created = await payrollService.createPayrollPeriod(companyId, {
        monthCode,
        year: y,
        month: m,
        label: newName.trim() || `${SHORT_MONTHS[m - 1]}-${y}`,
        startDate: newStartDate,
        endDate: newEndDate,
        days: finalDays,
        customDays: newCustomDaysEnabled,
        differentCalendarMonth: newDiffCalendarMonth,
      });

      updatePeriodsState((prev) =>
        [created, ...prev.filter((p) => p.monthCode !== created.monthCode)].sort((a, b) =>
          b.monthCode.localeCompare(a.monthCode)
        )
      );
      setSelectedYear(y);
      setIsAddOpen(false);
      onNotify?.(`Period ${created.label} created successfully.`, 'success');
    } catch (err) {
      onNotify?.(err?.message || 'Failed to create payroll period.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleOpenEditModal = (period) => {
    const span = computeDaySpan(period.startDate, period.endDate);
    const hasCustomDays = Boolean(period.customDays) || Number(period.days) !== span;
    setEditingPeriod(period);
    setEditName(period.label || '');
    setEditMonth(Number(period.month));
    setEditYear(Number(period.year));
    setEditStartDate(period.startDate);
    setEditEndDate(period.endDate);
    setEditCustomDaysEnabled(hasCustomDays);
    setEditCustomDays(hasCustomDays ? String(period.days) : '0');
    setEditDiffCalendarMonth(Boolean(period.differentCalendarMonth));
  };

  const handleSaveEditPeriod = async (e) => {
    e.preventDefault();
    if (!editingPeriod || isSaving) return;
    if (!editStartDate || !editEndDate || editEndDate < editStartDate) {
      onNotify?.('End date must be on or after start date.', 'error');
      return;
    }

    const [startY, startM] = editStartDate.split('-').map(Number);
    const nextY = editDiffCalendarMonth ? Number(editYear) : startY;
    const nextM = editDiffCalendarMonth ? Number(editMonth) : startM;
    const nextMonthCode = `${nextY}-${String(nextM).padStart(2, '0')}`;

    if (
      nextMonthCode !== editingPeriod.monthCode &&
      periods.some((p) => p.id !== editingPeriod.id && p.monthCode === nextMonthCode)
    ) {
      onNotify?.(`Period ${SHORT_MONTHS[nextM - 1]}-${nextY} already exists.`, 'error');
      return;
    }

    const spanDays = computeDaySpan(editStartDate, editEndDate);
    const customDaysErr = getCustomDaysError(editCustomDaysEnabled, editCustomDays);
    if (customDaysErr) {
      onNotify?.(customDaysErr, 'error');
      return;
    }
    const finalDays = editCustomDaysEnabled ? Number(editCustomDays) : spanDays;

    setIsSaving(true);
    try {
      const updatedPeriod = await payrollService.updatePayrollPeriod(
        companyId,
        editingPeriod._id || editingPeriod.id || editingPeriod.monthCode,
        {
          year: nextY,
          month: nextM,
          label: editName.trim() || `${SHORT_MONTHS[nextM - 1]}-${nextY}`,
          startDate: editStartDate,
          endDate: editEndDate,
          days: finalDays,
          customDays: editCustomDaysEnabled,
          differentCalendarMonth: editDiffCalendarMonth,
        }
      );

      updatePeriodsState((prev) =>
        prev
          .map((p) => (p.id === editingPeriod.id || p.monthCode === editingPeriod.monthCode ? updatedPeriod : p))
          .sort((a, b) => b.monthCode.localeCompare(a.monthCode))
      );
      setSelectedYear(nextY);
      onNotify?.(`Period ${updatedPeriod.label} updated successfully.`, 'success');
      setEditingPeriod(null);
    } catch (err) {
      onNotify?.(err?.message || 'Failed to update payroll period.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleReporting = async (period) => {
    const nextVal = !period.reporting;
    // Optimistic update
    updatePeriodsState((prev) =>
      prev.map((p) => (p.id === period.id ? { ...p, reporting: nextVal } : p))
    );
    try {
      const updatedPeriod = await payrollService.togglePayrollPeriodReporting(
        companyId,
        period._id || period.id || period.monthCode,
        nextVal
      );
      updatePeriodsState((prev) =>
        prev.map((p) => (p.id === period.id ? updatedPeriod : p))
      );
      onNotify?.(
        `Reporting ${nextVal ? 'enabled' : 'disabled'} for ${period.label}.`,
        nextVal ? 'success' : 'info'
      );
    } catch (err) {
      // Revert on failure
      updatePeriodsState((prev) =>
        prev.map((p) => (p.id === period.id ? { ...p, reporting: period.reporting } : p))
      );
      onNotify?.(err?.message || 'Failed to update reporting state.', 'error');
    }
  };

  const handleConfirmStatusToggle = async () => {
    if (!statusToggleTarget || isSaving) return;
    const nextStatus = statusToggleTarget.status === 'Closed' ? 'Open' : 'Closed';
    setIsSaving(true);
    try {
      const updatedPeriod = await payrollService.togglePayrollPeriodStatus(
        companyId,
        statusToggleTarget._id || statusToggleTarget.id || statusToggleTarget.monthCode,
        nextStatus
      );
      updatePeriodsState((prev) =>
        prev.map((p) => (p.id === statusToggleTarget.id ? updatedPeriod : p))
      );
      onNotify?.(
        `Period ${statusToggleTarget.label} is now ${nextStatus}.`,
        nextStatus === 'Open' ? 'success' : 'info'
      );
      setStatusToggleTarget(null);
    } catch (err) {
      onNotify?.(err?.message || 'Failed to update period status.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleOpenResetModal = (period) => {
    setSelectedResetItems([]);
    setResetTarget(period);
  };

  const handleToggleResetItem = (itemKey) => {
    setSelectedResetItems((prev) =>
      prev.includes(itemKey) ? prev.filter((k) => k !== itemKey) : [...prev, itemKey]
    );
  };

  const handleConfirmReset = async () => {
    if (!resetTarget || isSaving) return;
    if (selectedResetItems.length === 0) {
      onNotify?.('Please select at least one item to reset.', 'error');
      return;
    }

    setIsSaving(true);
    try {
      const res = await payrollService.resetPayrollPeriod(
        companyId,
        resetTarget._id || resetTarget.id || resetTarget.monthCode,
        selectedResetItems
      );

      if (res?.period) {
        updatePeriodsState((prev) =>
          prev.map((p) => (p.id === resetTarget.id ? res.period : p))
        );
      }

      if (onResetMonthPayroll) {
        await onResetMonthPayroll(resetTarget.monthCode);
      }
      const chosenLabels = RESET_PAYROLL_ITEMS.filter((item) =>
        selectedResetItems.includes(item.key)
      ).map((item) => item.label);
      onNotify?.(
        `Reset completed for ${resetTarget.label}: ${chosenLabels.join(', ')}.`,
        'info'
      );
      setSelectedResetItems([]);
      setResetTarget(null);
    } catch (err) {
      onNotify?.(err?.message || 'Failed to reset payroll period.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleOpenDeleteModal = (period) => {
    setDeleteConfirmText('');
    setDeleteTarget(period);
  };

  const handleConfirmDelete = async (e) => {
    e?.preventDefault();
    if (!deleteTarget || isSaving) return;
    if (deleteConfirmText.trim().toLowerCase() !== 'delete') {
      onNotify?.("Please enter 'delete' to confirm.", 'error');
      return;
    }
    setIsSaving(true);
    try {
      await payrollService.deletePayrollPeriod(
        companyId,
        deleteTarget._id || deleteTarget.id || deleteTarget.monthCode
      );
      updatePeriodsState((prev) => prev.filter((p) => p.id !== deleteTarget.id));
      if (onResetMonthPayroll) {
        await onResetMonthPayroll(deleteTarget.monthCode);
      }
      onNotify?.(`Period ${deleteTarget.label} deleted.`, 'info');
      setDeleteConfirmText('');
      setDeleteTarget(null);
    } catch (err) {
      onNotify?.(err?.message || 'Failed to delete payroll period.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className={styles.wrapper}>
      {/* Year Stepper */}
      <div className={styles.yearSection}>
        <span className={styles.yearLabel}>Year</span>
        <div className={styles.yearStepper}>
          <button
            type="button"
            className={styles.yearNavBtn}
            onClick={() => setSelectedYear((y) => y - 1)}
            aria-label="Previous Year"
          >
            <ArrowLeftCircle size={17} />
          </button>
          <div className={styles.yearValueBox}>{selectedYear}</div>
          <button
            type="button"
            className={styles.yearNavBtn}
            onClick={() => setSelectedYear((y) => y + 1)}
            aria-label="Next Year"
          >
            <ArrowRightCircle size={17} />
          </button>
        </div>
      </div>

      {/* Periods Table */}
      <div className={styles.tableCard}>
        <div className={styles.tableScroll}>
          <table className={styles.periodsTable}>
            <thead>
              <tr>
                <th>PERIOD</th>
                <th className={styles.thCenter}>
                  <span className={styles.reportingHeader}>
                    <span>REPORTING</span>
                    <span
                      className={styles.infoTip}
                      title="Enable to publish salary slips and payroll statements for employees."
                    >
                      <Info size={14} />
                    </span>
                  </span>
                </th>
                <th className={styles.thRight}>ACTIONS</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr>
                  <td colSpan={3} className={styles.emptyRow}>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', color: '#64748b' }}>
                      <Loader2 size={18} style={{ animation: 'spin 1s linear infinite' }} />
                      <span>Loading company payroll periods...</span>
                    </div>
                  </td>
                </tr>
              ) : yearPeriods.length === 0 ? (
                <tr>
                  <td colSpan={3} className={styles.emptyRow}>
                    No payroll periods created for {selectedYear}. Click <strong>Add Period</strong> to create a new month.
                  </td>
                </tr>
              ) : (
                yearPeriods.map((period) => {
                  const isClosed = period.status === 'Closed';
                  return (
                    <tr key={period.id}>
                      <td>
                        <div className={styles.periodCell}>
                          <div className={styles.periodTopRow}>
                            <span className={styles.periodCodeText}>
                              {period.label}
                            </span>
                            <span
                              className={`${styles.statusPill} ${
                                isClosed ? styles.statusClosed : styles.statusOpen
                              }`}
                            >
                              {period.status}
                            </span>
                          </div>
                          <span className={styles.dateRangeText}>
                            {formatDisplayDate(period.startDate)} to {formatDisplayDate(period.endDate)}
                          </span>
                          <div className={styles.daysRow}>
                            <span>{period.days} days</span>
                            {(period.isEdited || period.customDays) && (
                              <span
                                className={styles.editedBadgeIcon}
                                title={
                                  period.customDays
                                    ? 'Custom days applied'
                                    : 'Period modified'
                                }
                              >
                                <Pencil size={12} />
                              </span>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className={styles.reportingCell}>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={Boolean(period.reporting)}
                          aria-label={`Toggle reporting for ${period.label}`}
                          className={`${styles.switchBtn} ${
                            period.reporting ? styles.switchOn : ''
                          }`}
                          onClick={() => handleToggleReporting(period)}
                        >
                          <span className={styles.switchKnob} />
                        </button>
                      </td>

                      <td className={styles.actionsCell}>
                        <div className={styles.actionGroup}>
                          <button
                            type="button"
                            className={`${styles.actionBtn} ${styles.btnEdit}`}
                            onClick={() => handleOpenEditModal(period)}
                          >
                            <Pencil size={11} />
                            <span>Edit</span>
                          </button>

                          <button
                            type="button"
                            className={`${styles.actionBtn} ${
                              isClosed ? styles.btnReopen : styles.btnClose
                            }`}
                            onClick={() => setStatusToggleTarget(period)}
                          >
                            {isClosed ? <Unlock size={11} /> : <FileLock2 size={11} />}
                            <span>{isClosed ? 'Open' : 'Close'}</span>
                          </button>

                          <button
                            type="button"
                            className={`${styles.actionBtn} ${styles.btnReset}`}
                            onClick={() => handleOpenResetModal(period)}
                          >
                            <RotateCcw size={11} />
                            <span>Reset</span>
                          </button>

                          <button
                            type="button"
                            className={`${styles.actionBtn} ${styles.btnDelete}`}
                            onClick={() => handleOpenDeleteModal(period)}
                          >
                            <Trash2 size={11} />
                            <span>Delete</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bottom Legend Notes */}
      <div className={styles.legendList}>
        <p className={styles.legendItem}>
          <span className={styles.legendLabel}>Reporting:</span> Enable to publish salary slips and payroll statements for employees.
        </p>
        <p className={styles.legendItem}>
          <span className={styles.legendLabel}>Open Period:</span> Allows payroll processing, attendance sync, and salary or overtime adjustments.
        </p>
        <p className={styles.legendItem}>
          <span className={styles.legendLabel}>Closed Period:</span> Locks finalized payroll data, attendance, and claims from further edits.
        </p>
      </div>

      {/* Add Period Modal */}
      {isAddOpen && (
        <div className={styles.modalOverlay} onClick={() => setIsAddOpen(false)}>
          <div className={styles.periodModalCard} onClick={(e) => e.stopPropagation()}>
            <div className={styles.periodModalTop}>
              <button
                type="button"
                className={styles.periodModalCloseBtn}
                onClick={() => setIsAddOpen(false)}
                aria-label="Close"
              >
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleSaveNewPeriod}>
              <div className={styles.periodModalBody}>
                <div className={styles.periodFormField}>
                  <label className={styles.upperLabel}>NAME</label>
                  <input
                    type="text"
                    className={styles.nameInput}
                    placeholder="e.g. DEC-2026"
                    value={newName}
                    onChange={(e) => {
                      setNewName(e.target.value);
                      setNewNameDirty(true);
                    }}
                    required
                  />
                </div>

                <div className={styles.periodFormField}>
                  <label className={styles.upperLabel}>DATE RANGE</label>
                  <div className={styles.dateRangePair}>
                    <input
                      type="date"
                      className={styles.dateInput}
                      value={newStartDate}
                      onChange={(e) => {
                        const val = e.target.value;
                        setNewStartDate(val);
                        if (!newNameDirty && val && /^\d{4}-\d{2}-\d{2}$/.test(val)) {
                          const [sy, sm] = val.split('-').map(Number);
                          setNewName(`${SHORT_MONTHS[sm - 1]}-${sy}`);
                        }
                        if (newCustomDaysEnabled) {
                          setNewCustomDays(
                            String(Math.min(31, Math.max(20, computeDaySpan(val, newEndDate))))
                          );
                        }
                      }}
                      required
                    />
                    <input
                      type="date"
                      className={styles.dateInput}
                      value={newEndDate}
                      onChange={(e) => {
                        const val = e.target.value;
                        setNewEndDate(val);
                        if (newCustomDaysEnabled) {
                          setNewCustomDays(
                            String(Math.min(31, Math.max(20, computeDaySpan(newStartDate, val))))
                          );
                        }
                      }}
                      required
                    />
                  </div>
                </div>

                <CustomDaysControl
                  enabled={newCustomDaysEnabled}
                  value={newCustomDays}
                  onToggle={() => {
                    const next = !newCustomDaysEnabled;
                    setNewCustomDaysEnabled(next);
                    const span = computeDaySpan(newStartDate, newEndDate);
                    setNewCustomDays(next ? String(Math.min(31, Math.max(20, span))) : '0');
                  }}
                  onChangeValue={setNewCustomDays}
                />

                <div className={styles.optionControlRow}>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={newDiffCalendarMonth}
                    className={`${styles.switchBtn} ${newDiffCalendarMonth ? styles.switchOn : ''}`}
                    onClick={() => setNewDiffCalendarMonth((v) => !v)}
                  >
                    <span className={styles.switchKnob} />
                  </button>
                  <span className={styles.optionText}>Different Calendar Month</span>
                  <InfoPopover text={DIFF_MONTH_INFO} ariaLabel="Different Calendar Month info" />
                </div>

                {newDiffCalendarMonth && (
                  <div className={styles.diffMonthPickerRow}>
                    <select
                      className={styles.formSelect}
                      value={newMonth}
                      onChange={(e) => setNewMonth(Number(e.target.value))}
                    >
                      {FULL_MONTHS.map((name, idx) => (
                        <option key={name} value={idx + 1}>
                          {name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      className={styles.formInput}
                      min={2020}
                      max={2035}
                      value={newYear}
                      onChange={(e) => setNewYear(Number(e.target.value) || selectedYear)}
                    />
                  </div>
                )}
              </div>

              <div className={styles.periodModalFooter}>
                <button
                  type="button"
                  className={styles.textCloseBtn}
                  onClick={() => setIsAddOpen(false)}
                >
                  Close
                </button>
                <button type="submit" className={styles.saveSolidBtn}>
                  Save
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Period Modal */}
      {editingPeriod && (
        <div className={styles.modalOverlay} onClick={() => setEditingPeriod(null)}>
          <div className={styles.periodModalCard} onClick={(e) => e.stopPropagation()}>
            <div className={styles.periodModalTop}>
              <button
                type="button"
                className={styles.periodModalCloseBtn}
                onClick={() => setEditingPeriod(null)}
                aria-label="Close"
              >
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleSaveEditPeriod}>
              <div className={styles.periodModalBody}>
                <div className={styles.periodFormField}>
                  <label className={styles.upperLabel}>NAME</label>
                  <input
                    type="text"
                    className={styles.nameInput}
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    required
                  />
                </div>

                <div className={styles.periodFormField}>
                  <label className={styles.upperLabel}>DATE RANGE</label>
                  <div className={styles.dateRangePair}>
                    <input
                      type="date"
                      className={styles.dateInput}
                      value={editStartDate}
                      onChange={(e) => {
                        const val = e.target.value;
                        setEditStartDate(val);
                        if (editCustomDaysEnabled) {
                          setEditCustomDays(
                            String(Math.min(31, Math.max(20, computeDaySpan(val, editEndDate))))
                          );
                        }
                      }}
                      required
                    />
                    <input
                      type="date"
                      className={styles.dateInput}
                      value={editEndDate}
                      onChange={(e) => {
                        const val = e.target.value;
                        setEditEndDate(val);
                        if (editCustomDaysEnabled) {
                          setEditCustomDays(
                            String(Math.min(31, Math.max(20, computeDaySpan(editStartDate, val))))
                          );
                        }
                      }}
                      required
                    />
                  </div>
                </div>

                <CustomDaysControl
                  enabled={editCustomDaysEnabled}
                  value={editCustomDays}
                  onToggle={() => {
                    const next = !editCustomDaysEnabled;
                    setEditCustomDaysEnabled(next);
                    const span = computeDaySpan(editStartDate, editEndDate);
                    setEditCustomDays(next ? String(Math.min(31, Math.max(20, span))) : '0');
                  }}
                  onChangeValue={setEditCustomDays}
                />

                <div className={styles.optionControlRow}>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={editDiffCalendarMonth}
                    className={`${styles.switchBtn} ${editDiffCalendarMonth ? styles.switchOn : ''}`}
                    onClick={() => setEditDiffCalendarMonth((v) => !v)}
                  >
                    <span className={styles.switchKnob} />
                  </button>
                  <span className={styles.optionText}>Different Calendar Month</span>
                  <InfoPopover text={DIFF_MONTH_INFO} ariaLabel="Different Calendar Month info" />
                </div>

                {editDiffCalendarMonth && (
                  <div className={styles.diffMonthPickerRow}>
                    <select
                      className={styles.formSelect}
                      value={editMonth}
                      onChange={(e) => setEditMonth(Number(e.target.value))}
                    >
                      {FULL_MONTHS.map((name, idx) => (
                        <option key={name} value={idx + 1}>
                          {name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      className={styles.formInput}
                      min={2020}
                      max={2035}
                      value={editYear}
                      onChange={(e) => setEditYear(Number(e.target.value) || selectedYear)}
                    />
                  </div>
                )}
              </div>

              <div className={styles.periodModalFooter}>
                <button
                  type="button"
                  className={styles.textCloseBtn}
                  onClick={() => setEditingPeriod(null)}
                >
                  Close
                </button>
                <button type="submit" className={styles.saveSolidBtn}>
                  Save
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Close / Reopen Period Confirmation Modal */}
      {statusToggleTarget && (() => {
        const isReopening = statusToggleTarget.status === 'Closed';
        return (
          <div className={styles.modalOverlay} onClick={() => setStatusToggleTarget(null)}>
            <div className={styles.closeModalCard} onClick={(e) => e.stopPropagation()}>
              <div className={styles.closeModalBody}>
                <div className={styles.closeModalHeaderRow}>
                  <h3 className={styles.closeModalHeading}>
                    {isReopening ? `Opening ${statusToggleTarget.label}` : `Closing ${statusToggleTarget.label}`}
                  </h3>
                  <button
                    type="button"
                    className={styles.periodModalCloseBtn}
                    onClick={() => setStatusToggleTarget(null)}
                    aria-label="Close"
                  >
                    <X size={20} />
                  </button>
                </div>
                <h4 className={styles.closeModalSubheading}>
                  {isReopening ? 'About Opening Period' : 'About Closing Period'}
                </h4>
                {isReopening ? (
                  <>
                    <p className={styles.closeModalText}>
                      Reopening this month enables attendance sync, overtime, reimbursements, and
                      salary updates again.
                    </p>
                    <p className={styles.closeModalText}>
                      If attendance or salary entries change, remember to re-run payroll for this
                      period.
                    </p>
                  </>
                ) : (
                  <>
                    <p className={styles.closeModalText}>
                      Closing this payroll month locks attendance, overtime, and salary updates so
                      finalized figures stay unchanged.
                    </p>
                    <p className={styles.closeModalWarning}>
                      Any unapproved requests or pending adjustments will not apply upon closure.
                    </p>
                  </>
                )}
                <p className={styles.closeModalQuestion}>
                  Are you sure you want to {isReopening ? 'open' : 'close'} this period?
                </p>
              </div>
              <div className={styles.closeModalFooter}>
                <button
                  type="button"
                  className={styles.closeCancelBtn}
                  onClick={() => setStatusToggleTarget(null)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className={styles.closeConfirmBtn}
                  onClick={handleConfirmStatusToggle}
                >
                  {isReopening ? 'Open Period' : 'Close Period'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Reset Confirmation Modal */}
      {resetTarget && (
        <div className={styles.modalOverlay} onClick={() => setResetTarget(null)}>
          <div className={styles.resetModalCard} onClick={(e) => e.stopPropagation()}>
            <div className={styles.periodModalTop}>
              <button
                type="button"
                className={styles.periodModalCloseBtn}
                onClick={() => setResetTarget(null)}
                aria-label="Close"
              >
                <X size={20} />
              </button>
            </div>
            <div className={styles.resetModalBody}>
              <h3 className={styles.resetModalTitle}>{resetTarget.label}</h3>

              <div className={styles.resetWarningBanner}>
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M10.29 2.86 2.86 10.29a2.4 2.4 0 0 0 0 3.42l7.43 7.43a2.4 2.4 0 0 0 3.42 0l7.43-7.43a2.4 2.4 0 0 0 0-3.42L13.71 2.86a2.4 2.4 0 0 0-3.42 0Z" />
                  <line x1="12" y1="8" x2="12" y2="12.5" />
                  <circle cx="12" cy="16" r="0.8" fill="currentColor" />
                </svg>
                <span>Once reset, selected items cannot be undone.</span>
              </div>

              <p className={styles.resetChecklistLabel}>Select items to reset:</p>

              <div className={styles.resetChecklist}>
                {RESET_PAYROLL_ITEMS.map((item) => {
                  const checked = selectedResetItems.includes(item.key);
                  return (
                    <div key={item.key} className={styles.resetCheckRow}>
                      <label className={styles.resetCheckLabelWrap}>
                        <input
                          type="checkbox"
                          className={styles.resetCheckbox}
                          checked={checked}
                          onChange={() => handleToggleResetItem(item.key)}
                        />
                        <span className={styles.resetCheckText}>{item.label}</span>
                      </label>
                      {item.info && <InfoPopover text={item.info} ariaLabel={`${item.label} info`} />}
                    </div>
                  );
                })}
              </div>
            </div>
            <div className={styles.periodModalFooter}>
              <button
                type="button"
                className={styles.textCloseBtn}
                onClick={() => setResetTarget(null)}
              >
                Close
              </button>
              <button
                type="button"
                className={styles.saveSolidBtn}
                onClick={handleConfirmReset}
                disabled={isSaving}
              >
                {isSaving ? 'Resetting...' : 'Reset Selected Items'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className={styles.modalOverlay} onClick={() => setDeleteTarget(null)}>
          <div className={styles.deleteModalCard} onClick={(e) => e.stopPropagation()}>
            <div className={styles.deleteWarningHeader}>
              <span>WARNING!</span>
              <button
                type="button"
                className={styles.deleteHeaderCloseBtn}
                onClick={() => setDeleteTarget(null)}
                aria-label="Close"
              >
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleConfirmDelete}>
              <div className={styles.deleteModalBody}>
                <span className={styles.deleteQuestionBadge} aria-hidden="true">
                  ?
                </span>
                <div className={styles.deleteModalContent}>
                  <h3 className={styles.deleteModalHeading}>Delete {deleteTarget.label}?</h3>
                  <p className={styles.closeModalText}>
                    Deleting a period removes month-level payroll entries including Daily
                    Attendance, Overtime, Arrears, Bonus, Loans, Reimbursements, and Payroll
                    Summaries.
                  </p>
                  <p className={styles.closeModalText}>
                    If you only want to change the date range or payable days, use Edit on the
                    period instead.
                  </p>
                  <p className={styles.closeModalWarning}>
                    Are you sure you want to delete this period?
                  </p>
                  <div className={styles.deleteInputGroup}>
                    <label htmlFor="delete-period-confirm" className={styles.deleteInputLabel}>
                      Enter &apos;delete&apos; below to continue:
                    </label>
                    <input
                      id="delete-period-confirm"
                      type="text"
                      className={styles.deleteConfirmInput}
                      value={deleteConfirmText}
                      onChange={(e) => setDeleteConfirmText(e.target.value)}
                      autoFocus
                    />
                  </div>
                </div>
              </div>
              <div className={styles.closeModalFooter}>
                <button
                  type="button"
                  className={styles.closeCancelBtn}
                  onClick={() => setDeleteTarget(null)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className={styles.closeConfirmBtn}
                  disabled={deleteConfirmText.trim().toLowerCase() !== 'delete'}
                >
                  Delete
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { CheckCircle2, Loader2, X } from 'lucide-react';
import payrollService from '../../services/payrollService';
import styles from './RecalculationTab.module.css';

const SHORT_MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const DEFAULT_QUOTA = {
  usedInWindow: 0,
  maxInWindow: 3,
  remainingInWindow: 3,
  windowMinutes: 30,
  nextAvailableAt: null
};

const toIsoDateOnly = (val) => {
  if (!val) return '';
  if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}/.test(val)) return val.slice(0, 10);
  const dt = new Date(val);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toISOString().slice(0, 10);
};

const formatTodayIso = () => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const formatYmLabel = (ym) => {
  if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return ym || '';
  const [y, m] = ym.split('-').map(Number);
  return `${SHORT_MONTHS[m - 1]}-${y}`;
};

export default function RecalculationTab({
  companyId,
  employees = [],
  records = [],
  periods = [],
  onRefreshData,
  onNotify
}) {
  const [startDate, setStartDate] = useState(formatTodayIso);
  const [endDate, setEndDate] = useState(formatTodayIso);
  const [allEmployees, setAllEmployees] = useState(false);

  const [selectedEmpValue, setSelectedEmpValue] = useState('');
  const [selectedEmpLabel, setSelectedEmpLabel] = useState('');

  const [isEmpModalOpen, setIsEmpModalOpen] = useState(false);
  const [empSearch, setEmpSearch] = useState('');
  const [draftEmpValue, setDraftEmpValue] = useState('');
  const [draftEmpLabel, setDraftEmpLabel] = useState('');
  const [isSuggestOpen, setIsSuggestOpen] = useState(false);

  const [isRecalculating, setIsRecalculating] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusMessage, setStatusMessage] = useState("Click 'Start' to begin recalculation");
  const [recalcQuota, setRecalcQuota] = useState(DEFAULT_QUOTA);

  const fetchRecalcQuota = useCallback(async () => {
    if (!companyId) {
      setRecalcQuota(DEFAULT_QUOTA);
      return;
    }
    try {
      const res = await payrollService.getRecalculationStatus(companyId);
      if (res && typeof res.maxInWindow === 'number') {
        setRecalcQuota({
          usedInWindow: Number(res.usedInWindow || 0),
          maxInWindow: Number(res.maxInWindow || 3),
          remainingInWindow: Number(res.remainingInWindow ?? Math.max(0, 3 - Number(res.usedInWindow || 0))),
          windowMinutes: Number(res.windowMinutes || 30),
          nextAvailableAt: res.nextAvailableAt || null
        });
      }
    } catch {
      // Non-fatal: backend still enforces authoritative quota on POST
    }
  }, [companyId]);

  useEffect(() => {
    setSelectedEmpValue('');
    setSelectedEmpLabel('');
    setDraftEmpValue('');
    setDraftEmpLabel('');
    setEmpSearch('');
    setIsEmpModalOpen(false);
    setProgress(0);
    setStatusMessage("Click 'Start' to begin recalculation");
    fetchRecalcQuota();
  }, [companyId, fetchRecalcQuota]);

  const employeeOptions = useMemo(() => {
    const q = empSearch.trim().toLowerCase();
    const source = employees.length > 0 ? employees : records;
    const seen = new Set();
    return source
      .map((emp) => {
        const id = emp.employeeId || emp.empId || emp.id || emp._id;
        const name = emp.employeeName || emp.name || emp.fullName || id;
        return {
          value: String(id || name),
          label: id && name !== id ? `${name} (${id})` : String(name)
        };
      })
      .filter((opt) => {
        if (!opt.value || seen.has(opt.value)) return false;
        seen.add(opt.value);
        return !q || opt.label.toLowerCase().includes(q);
      });
  }, [empSearch, employees, records]);

  const handleToggleAllEmployees = () => {
    const next = !allEmployees;
    setAllEmployees(next);
    if (next) {
      setSelectedEmpValue('');
      setSelectedEmpLabel('');
    }
  };

  const handleOpenEmpModal = () => {
    setAllEmployees(false);
    setDraftEmpValue(selectedEmpValue);
    setDraftEmpLabel(selectedEmpLabel);
    setEmpSearch(selectedEmpLabel);
    setIsSuggestOpen(false);
    setIsEmpModalOpen(true);
  };

  const handleConfirmEmpModal = () => {
    if (!draftEmpValue) {
      onNotify?.('Please select an employee.', 'error');
      return;
    }
    setSelectedEmpValue(draftEmpValue);
    setSelectedEmpLabel(draftEmpLabel || draftEmpValue);
    setIsEmpModalOpen(false);
  };

  const resolveTargetPeriod = (fromStr, toStr) => {
    const validPeriods = (Array.isArray(periods) ? periods : [])
      .map((p) => ({
        ...p,
        _startIso: toIsoDateOnly(p.startDate),
        _endIso: toIsoDateOnly(p.endDate)
      }))
      .filter((p) => p._startIso && p._endIso);

    const overlapping = validPeriods.filter((p) => p._startIso <= toStr && p._endIso >= fromStr);
    const containing = overlapping.filter((p) => p._startIso <= fromStr && p._endIso >= toStr);

    if (overlapping.length > 1 || (overlapping.length === 1 && containing.length === 0)) {
      return {
        error: 'The selected date range must fall within a single payroll period. Recalculation cannot span across multiple payroll periods.'
      };
    }

    if (containing.length === 1) {
      const target = containing[0];
      const periodName = target.periodName || formatYmLabel(target.monthCode);
      if (target.status === 'Closed') {
        return {
          error: `Period ${periodName} is Closed. Reopen it in Periods before recalculating.`
        };
      }
      return { period: target, monthCode: target.monthCode, label: periodName };
    }

    const startYm = fromStr.slice(0, 7);
    const endYm = toStr.slice(0, 7);
    if (startYm !== endYm) {
      return {
        error: 'The selected date range must fall within a single payroll period. Recalculation cannot span across multiple payroll periods.'
      };
    }

    const matchedMonth = validPeriods.find((p) => p.monthCode === startYm)
      || (Array.isArray(periods) ? periods.find((p) => p.monthCode === startYm) : null);
    const label = matchedMonth?.periodName || formatYmLabel(startYm);
    if (matchedMonth?.status === 'Closed') {
      return {
        error: `Period ${label} is Closed. Reopen it in Periods before recalculating.`
      };
    }
    return { period: matchedMonth || null, monthCode: startYm, label };
  };

  const handleStartRecalculation = async () => {
    if (isRecalculating) return;

    if (!companyId) {
      onNotify?.('Please select an active company first.', 'error');
      return;
    }

    if (!startDate || !endDate || endDate < startDate) {
      onNotify?.('End date must be on or after start date.', 'error');
      return;
    }

    const periodCheck = resolveTargetPeriod(startDate, endDate);
    if (periodCheck.error) {
      onNotify?.(periodCheck.error, 'error');
      return;
    }

    if (!allEmployees && !selectedEmpValue) {
      onNotify?.("Select an employee or turn ON 'All Employees' to begin recalculation.", 'error');
      return;
    }

    if (allEmployees && recalcQuota.remainingInWindow <= 0) {
      onNotify?.(
        `Recalculation for all employees is limited to ${recalcQuota.maxInWindow} executions within a rolling ${recalcQuota.windowMinutes}-minute window.`,
        'error'
      );
      return;
    }

    setIsRecalculating(true);
    setProgress(30);
    setStatusMessage(
      allEmployees
        ? `Recalculating attendance & leave data for All Employees (${startDate} to ${endDate})...`
        : `Recalculating attendance & leave data for ${selectedEmpLabel} (${startDate} to ${endDate})...`
    );

    try {
      const res = await payrollService.recalculateAttendancePayroll(companyId, {
        startDate,
        endDate,
        allEmployees,
        employeeId: allEmployees ? '' : selectedEmpValue
      });

      const summary = res?.summary || {};
      if (allEmployees && typeof summary.maxInWindow === 'number') {
        setRecalcQuota({
          usedInWindow: Number(summary.usedInWindow || 0),
          maxInWindow: Number(summary.maxInWindow || 3),
          remainingInWindow: Number(summary.remainingInWindow ?? 0),
          windowMinutes: Number(summary.windowMinutes || 30),
          nextAvailableAt: recalcQuota.nextAvailableAt
        });
      } else {
        fetchRecalcQuota();
      }

      setProgress(100);
      const empCount = summary.processedEmployees ?? (allEmployees ? employees.length : 1);
      const recCount = summary.recalculatedRecords ?? 0;
      const leaveCount = summary.syncedLeaves ?? 0;
      const skippedManual = summary.skippedManualRecords ?? 0;
      setStatusMessage(
        `Recalculation completed for ${allEmployees ? `${empCount} employee(s)` : selectedEmpLabel}: ${recCount} record(s) refreshed, ${leaveCount} leave(s) synced, ${skippedManual} manual override(s) preserved.`
      );
      onNotify?.(res?.message || '✓ Attendance and leave recalculation completed.', 'success');
      await onRefreshData?.();
    } catch (err) {
      setProgress(0);
      setStatusMessage("Click 'Start' to begin recalculation");
      fetchRecalcQuota();
      onNotify?.(err?.message || 'Failed to recalculate records.', 'error');
    } finally {
      setIsRecalculating(false);
    }
  };

  return (
    <div className={styles.wrapper}>
      {/* Left Card */}
      <div className={styles.recalcCard}>
        <div className={styles.dateRangeRow}>
          <span className={styles.dateRangeLabel}>Date Range</span>
          <div className={styles.dateInputsGroup}>
            <input
              type="date"
              className={styles.dateInput}
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
            <span className={styles.toSeparator}>to</span>
            <input
              type="date"
              className={styles.dateInput}
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </div>
        </div>

        <div className={styles.switchRow}>
          <button
            type="button"
            role="switch"
            aria-checked={allEmployees}
            className={`${styles.switchBtn} ${allEmployees ? styles.switchOn : ''}`}
            onClick={handleToggleAllEmployees}
          >
            <span className={styles.switchKnob} />
          </button>
          <span className={styles.allEmpLabel} onClick={handleToggleAllEmployees}>
            All Employees
          </span>
          {allEmployees && (
            <span
              className={styles.helperStatusText}
              style={{ marginLeft: 'auto', fontSize: '0.78rem' }}
            >
              {recalcQuota.remainingInWindow}/{recalcQuota.maxInWindow} runs left in {recalcQuota.windowMinutes}m
            </span>
          )}
        </div>

        <div>
          <button
            type="button"
            className={styles.selectEmpBtn}
            onClick={handleOpenEmpModal}
            disabled={allEmployees}
          >
            Select Employee
          </button>
        </div>

        {!allEmployees && selectedEmpValue && (
          <div className={styles.selectedEmpPill}>
            <span>
              <strong>Employee:</strong> {selectedEmpLabel}
            </span>
            <button
              type="button"
              className={styles.selectedEmpClearBtn}
              onClick={() => {
                setSelectedEmpValue('');
                setSelectedEmpLabel('');
              }}
              aria-label="Clear employee"
              title="Clear employee"
            >
              <X size={13} />
            </button>
          </div>
        )}

        <div className={styles.startSection}>
          <button
            type="button"
            className={styles.startEmeraldBtn}
            onClick={handleStartRecalculation}
            disabled={isRecalculating}
          >
            {isRecalculating ? (
              <Loader2 size={14} className={styles.spinning} />
            ) : (
              <CheckCircle2 size={14} />
            )}
            <span>{isRecalculating ? 'Recalculating...' : 'Start'}</span>
          </button>

          <div className={styles.progressTrack}>
            <div className={styles.progressFill} style={{ width: `${progress}%` }} />
          </div>

          <p className={styles.helperStatusText}>{statusMessage}</p>
        </div>
      </div>

      {/* Right Info Panel */}
      <div className={styles.guideSection}>
        <h2 className={styles.guideHeading}>How Recalculation Works?</h2>
        <ul className={styles.guideList}>
          <li>Pick start and end dates within one payroll cycle to re-sync Daily Attendance and Overtime totals.</li>
          <li>Date ranges cannot cross between two different monthly cycles.</li>
          <li>Make sure the target month is Open in New Month Create before starting recalculation.</li>
          <li>Existing manual attendance overrides and approved leaves stay untouched.</li>
          <li>
            For a single employee, keep All Employees OFF, pick the person via Select Employee, and press Start.
          </li>
          <li className={styles.guideHighlightItem}>
            Bulk recalculation for All Employees is capped at 3 runs every 30 minutes.
          </li>
        </ul>
      </div>

      {/* Select Employee Modal */}
      {isEmpModalOpen && (
        <div className={styles.modalOverlay} onClick={() => setIsEmpModalOpen(false)}>
          <div className={styles.empModalCard} onClick={(e) => e.stopPropagation()}>
            <div className={styles.empModalHeader}>
              <h3 className={styles.empModalTitle}>Select Employee</h3>
              <button
                type="button"
                className={styles.empModalCloseBtn}
                onClick={() => setIsEmpModalOpen(false)}
                aria-label="Close"
              >
                <X size={20} />
              </button>
            </div>

            <div className={styles.empModalBody}>
              <input
                type="text"
                className={styles.empModalInput}
                placeholder="Search an Employee"
                value={empSearch}
                onFocus={() => setIsSuggestOpen(true)}
                onChange={(e) => {
                  const val = e.target.value;
                  setEmpSearch(val);
                  setIsSuggestOpen(true);
                  if (draftEmpLabel && val !== draftEmpLabel) {
                    setDraftEmpValue('');
                    setDraftEmpLabel('');
                  }
                }}
                autoFocus
              />

              {isSuggestOpen && (
                <div className={styles.empModalList}>
                  {employeeOptions.length === 0 ? (
                    <div className={styles.empModalEmpty}>No matching employee found.</div>
                  ) : (
                    employeeOptions.map((opt) => {
                      const isPicked = draftEmpValue === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          className={`${styles.empOptionBtn} ${
                            isPicked ? styles.empOptionPicked : ''
                          }`}
                          onClick={() => {
                            setDraftEmpValue(opt.value);
                            setDraftEmpLabel(opt.label);
                            setEmpSearch(opt.label);
                            setIsSuggestOpen(false);
                          }}
                        >
                          {opt.label}
                        </button>
                      );
                    })
                  )}
                </div>
              )}
            </div>

            <div className={styles.empModalFooter}>
              <button
                type="button"
                className={styles.empOkBtn}
                onClick={handleConfirmEmpModal}
              >
                <CheckCircle2 size={14} />
                <span>OK</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

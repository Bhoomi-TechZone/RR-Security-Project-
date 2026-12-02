import React, { useState, useMemo } from 'react';
import { CheckCircle2, Loader2, X } from 'lucide-react';
import attendanceService from '../../services/attendanceService';
import payrollService from '../../services/payrollService';
import styles from './RecalculationTab.module.css';

const SHORT_MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const ROLLING_WINDOW_MS = 30 * 60 * 1000;
const MAX_ALL_EMP_RUNS_IN_WINDOW = 3;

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
  onRefreshData,
  onNotify
}) {
  const periodsStorageKey = `novaspark_payroll_periods_${companyId || 'default'}`;
  const recalcLimitKey = `novaspark_recalc_timestamps_${companyId || 'default'}`;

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

  const isPeriodClosed = (ym) => {
    try {
      const raw = localStorage.getItem(periodsStorageKey);
      const list = raw ? JSON.parse(raw) : [];
      const found = Array.isArray(list) && list.find((p) => p.monthCode === ym);
      return found?.status === 'Closed';
    } catch {
      return false;
    }
  };

  const getRecentAllEmpTimestamps = () => {
    try {
      const raw = localStorage.getItem(recalcLimitKey);
      const list = raw ? JSON.parse(raw) : [];
      const cutoff = Date.now() - ROLLING_WINDOW_MS;
      return Array.isArray(list) ? list.filter((ts) => Number(ts) > cutoff) : [];
    } catch {
      return [];
    }
  };

  const recordAllEmpTimestamp = () => {
    try {
      const valid = getRecentAllEmpTimestamps();
      valid.push(Date.now());
      localStorage.setItem(recalcLimitKey, JSON.stringify(valid));
    } catch {
      // Ignore storage error
    }
  };

  const handleStartRecalculation = async () => {
    if (isRecalculating) return;

    if (!startDate || !endDate || endDate < startDate) {
      onNotify?.('End date must be on or after start date.', 'error');
      return;
    }

    const startYm = startDate.slice(0, 7);
    const endYm = endDate.slice(0, 7);
    if (startYm !== endYm) {
      onNotify?.('The selected date range must fall within a single payroll period.', 'error');
      return;
    }

    if (isPeriodClosed(startYm)) {
      onNotify?.(
        `Period ${formatYmLabel(startYm)} is Closed. Reopen it in New Month Create before recalculating.`,
        'error'
      );
      return;
    }

    if (!allEmployees && !selectedEmpValue) {
      onNotify?.("Select an employee or turn ON 'All Employees' to begin recalculation.", 'error');
      return;
    }

    if (allEmployees && getRecentAllEmpTimestamps().length >= MAX_ALL_EMP_RUNS_IN_WINDOW) {
      onNotify?.(
        'Recalculation for all employees is limited to 3 times in a 30-minute rolling period.',
        'error'
      );
      return;
    }

    setIsRecalculating(true);
    setProgress(25);
    setStatusMessage(
      allEmployees
        ? `Recalculating attendance & payroll data for All Employees (${startDate} to ${endDate})...`
        : `Recalculating attendance & payroll data for ${selectedEmpLabel} (${startDate} to ${endDate})...`
    );

    try {
      const attParams = {
        month: startYm,
        fromDate: startDate,
        toDate: endDate,
        ...(allEmployees ? {} : { employeeId: selectedEmpValue })
      };

      const [, payrollRes] = await Promise.all([
        attendanceService.getAttendanceRecords(companyId, attParams).catch(() => null),
        payrollService.getPayrollRecords(companyId, startYm).catch(() => ({ records: [] }))
      ]);

      setProgress(65);
      const monthRecords = Array.isArray(payrollRes?.records) ? payrollRes.records : [];
      const scopedRecords = allEmployees
        ? monthRecords
        : monthRecords.filter(
            (r) => String(r.employeeId || r.empId || r.id || r._id) === selectedEmpValue
          );

      if (scopedRecords.length > 0) {
        await payrollService.runPayroll(companyId, startYm, scopedRecords);
      }

      if (allEmployees) {
        recordAllEmpTimestamp();
      }

      setProgress(100);
      setStatusMessage(
        `Recalculation completed for ${allEmployees ? `${scopedRecords.length || employees.length} employee(s)` : selectedEmpLabel}.`
      );
      onNotify?.('✓ Attendance and payroll recalculation completed.', 'success');
      await onRefreshData?.();
    } catch (err) {
      setProgress(0);
      setStatusMessage("Click 'Start' to begin recalculation");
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

import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  ArrowLeftCircle,
  ArrowRightCircle,
  ChevronDown,
  CheckCircle2,
  AlertCircle,
  Download,
  RefreshCw,
  Settings,
  Lightbulb,
  Plus,
  Minus,
  X,
  Loader2
} from 'lucide-react';
import payrollService from '../../services/payrollService';
import { exportPayrollRunLogExcel } from '../../utils/excelExportUtil';
import styles from './RunPayrollTab.module.css';

const SHORT_MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const RUNS_PAGE_SIZE = 5;

const formatMonthCodeLabel = (ym) => {
  if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return ym || '';
  const [y, m] = ym.split('-').map(Number);
  return `${SHORT_MONTHS[m - 1]}-${y}`;
};

const shiftMonthCode = (ym, delta) => {
  if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return ym;
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

const formatRunTimestamp = (dateObj = new Date()) => {
  const dd = String(dateObj.getDate()).padStart(2, '0');
  const mm = SHORT_MONTHS[dateObj.getMonth()];
  const yyyy = dateObj.getFullYear();
  const hh = String(dateObj.getHours()).padStart(2, '0');
  const min = String(dateObj.getMinutes()).padStart(2, '0');
  const sec = String(dateObj.getSeconds()).padStart(2, '0');
  return `${dd}-${mm}-${yyyy} ${hh}:${min}:${sec}`;
};

const FAQ_ITEMS = [
  {
    q: 'How do I create or reopen a monthly payroll period?',
    a: 'Open Payroll → New Month Create to add a new payroll cycle (with optional Custom Days or Different Calendar Month). If a month is closed, click Options → Reopen here or Reopen in New Month Create.'
  },
  {
    q: 'What should be verified before starting payroll?',
    a: 'Ensure employee wage components are set up under Organization Setup → All Masters → Salary Structure, and review Daily Attendance, Overtime, Reimbursements, and Loan EMIs for the selected month.'
  },
  {
    q: 'Can I process payroll for specific clients, departments, or employees?',
    a: 'Yes. Keep All Employees turned OFF and choose Clients, Locations, Designations, Departments, or Employee to filter only matching records, then click Start.'
  },
  {
    q: 'What happens when a payroll period is closed?',
    a: 'Closing a period via Options → Close or New Month Create locks that month so payroll runs and salary adjustments cannot be altered until reopened.'
  },
  {
    q: 'How are Rate Revisions and Arrears included in payroll?',
    a: 'Approve salary revisions under Payroll → Rate Revision and include pending arrears under Payroll → Arrears before clicking Start so arrears are added automatically.'
  },
  {
    q: 'How do I handle mid-month exits or FnF settlements?',
    a: 'Use the Separation (FnF) module to calculate pro-rata salary, leave encashment, and asset clearance for separated employees.'
  },
  {
    q: 'How do employees access their generated Salary Slips?',
    a: 'Once payroll is processed and slips are generated under Payroll → Salary Slips, turn ON Enable Reporting (via Options here or the Reporting switch in New Month Create).'
  },
  {
    q: 'Where can I download run logs and statutory compliance reports?',
    a: 'Click Logs in Recent Payroll Runs to download an Excel (.xlsx) summary and employee breakdown, or open Payroll → Statutory Reports for PF, ESI, and PT filings.'
  }
];

const SCOPE_MODES = [
  { key: 'client', label: 'Clients' },
  { key: 'location', label: 'Locations' },
  { key: 'designation', label: 'Designations' },
  { key: 'department', label: 'Departments' },
  { key: 'employee', label: 'Employee' }
];

export default function RunPayrollTab({
  companyId,
  selectedMonth,
  onMonthChange,
  records = [],
  employees = [],
  clientsList = [],
  departments = [],
  designations = [],
  payrollHistory = [],
  onRefreshData,
  onNotify
}) {
  const runsStorageKey = `novaspark_payroll_runs_${companyId || 'default'}`;
  const periodsStorageKey = `novaspark_payroll_periods_${companyId || 'default'}`;

  const [allEmployees, setAllEmployees] = useState(false);
  const [activeScopeMode, setActiveScopeMode] = useState(null); // 'client' | 'location' | 'designation' | 'department' | 'employee' | null
  const [selectedValues, setSelectedValues] = useState([]);
  const [selectedDisplayLabel, setSelectedDisplayLabel] = useState('');
  const [scopeModalMode, setScopeModalMode] = useState(null);
  const [draftScopeValues, setDraftScopeValues] = useState([]);
  const [draftEmployeeLabel, setDraftEmployeeLabel] = useState('');
  const [isEmpSuggestOpen, setIsEmpSuggestOpen] = useState(false);
  const [scopeSearch, setScopeSearch] = useState('');

  const [isOptionsOpen, setIsOptionsOpen] = useState(false);
  const optionsRef = useRef(null);

  const [isRunning, setIsRunning] = useState(false);
  const [runProgress, setRunProgress] = useState(0);

  const [runs, setRuns] = useState([]);
  const [isRefreshingRuns, setIsRefreshingRuns] = useState(false);
  const [runsPage, setRunsPage] = useState(1);
  const [openFaqIndex, setOpenFaqIndex] = useState(null);
  const [hoveredBar, setHoveredBar] = useState(null);
  const [periodVersion, setPeriodVersion] = useState(0);
  const [confirmModalType, setConfirmModalType] = useState(null); // 'status' | 'reporting' | null

  // Close Options dropdown on outside click
  useEffect(() => {
    const handleOutside = (e) => {
      if (optionsRef.current && !optionsRef.current.contains(e.target)) {
        setIsOptionsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  // Load persisted payroll runs for company
  useEffect(() => {
    try {
      const raw = localStorage.getItem(runsStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setRuns(parsed);
          return;
        }
      }
    } catch {
      // Ignore parse error
    }
    setRuns([]);
  }, [runsStorageKey]);

  const persistRuns = (nextRuns) => {
    setRuns(nextRuns);
    try {
      localStorage.setItem(runsStorageKey, JSON.stringify(nextRuns));
    } catch {
      // Ignore storage quota errors
    }
  };

  // Map employee IDs to their location so payroll records without location field still match
  const employeeLocationMap = useMemo(() => {
    const map = new Map();
    (employees || []).forEach((e) => {
      const loc = e.location || e.workLocation || e.siteLocation || e.site || e.branch;
      if (!loc) return;
      [e.employeeId, e.empId, e.employeeCode, e.id, e._id].forEach((k) => {
        if (k) map.set(String(k), loc);
      });
    });
    return map;
  }, [employees]);

  // Resolve options list for open scope modal
  const scopeOptions = useMemo(() => {
    const mode = scopeModalMode || activeScopeMode;
    const q = scopeSearch.trim().toLowerCase();
    if (mode === 'employee') {
      const source = employees.length > 0 ? employees : records;
      const seen = new Set();
      return source
        .map((emp) => {
          const id = emp.employeeId || emp.empId || emp.id || emp._id;
          const name = emp.employeeName || emp.name || emp.fullName || id;
          return { value: String(id || name), label: id && name !== id ? `${name} (${id})` : String(name) };
        })
        .filter((opt) => {
          if (!opt.value || seen.has(opt.value)) return false;
          seen.add(opt.value);
          return !q || opt.label.toLowerCase().includes(q);
        });
    }
    if (mode === 'client') {
      const names = new Set();
      (clientsList || []).forEach((c) => c?.name && names.add(c.name));
      (records || []).forEach((r) => r?.clientName && names.add(r.clientName));
      return Array.from(names)
        .filter((n) => !q || n.toLowerCase().includes(q))
        .map((n) => ({ value: n, label: n }));
    }
    if (mode === 'location') {
      const locs = new Set();
      (employees || []).forEach((e) => {
        const loc = e?.location || e?.workLocation || e?.siteLocation || e?.site || e?.branch;
        if (loc) locs.add(loc);
      });
      (records || []).forEach((r) => {
        const loc = r?.location || r?.workLocation || r?.siteLocation || r?.site;
        if (loc) locs.add(loc);
      });
      return Array.from(locs)
        .sort((a, b) => a.localeCompare(b))
        .filter((n) => !q || n.toLowerCase().includes(q))
        .map((n) => ({ value: n, label: n }));
    }
    if (mode === 'department') {
      const list = new Set([...(departments || [])]);
      (records || []).forEach((r) => r?.department && list.add(r.department));
      return Array.from(list)
        .filter((n) => !q || n.toLowerCase().includes(q))
        .map((n) => ({ value: n, label: n }));
    }
    if (mode === 'designation') {
      const list = new Set([...(designations || [])]);
      (records || []).forEach((r) => r?.designation && list.add(r.designation));
      return Array.from(list)
        .filter((n) => !q || n.toLowerCase().includes(q))
        .map((n) => ({ value: n, label: n }));
    }
    return [];
  }, [scopeModalMode, activeScopeMode, scopeSearch, employees, records, clientsList, departments, designations]);

  // Target records matched by current selection
  const targetRecords = useMemo(() => {
    if (!Array.isArray(records) || records.length === 0) return [];
    if (allEmployees) return records;
    if (!activeScopeMode || selectedValues.length === 0) return [];

    return records.filter((rec) => {
      if (activeScopeMode === 'employee') {
        const key = String(rec.employeeId || rec.empId || rec.id || rec._id || rec.employeeName);
        return selectedValues.includes(key);
      }
      if (activeScopeMode === 'client') {
        return selectedValues.includes(rec.clientName);
      }
      if (activeScopeMode === 'location') {
        const empKey = String(rec.employeeId || rec.empId || rec.employeeCode || rec.id || rec._id || '');
        const loc = rec.location || rec.workLocation || rec.siteLocation || rec.site || employeeLocationMap.get(empKey) || '';
        return selectedValues.includes(loc);
      }
      if (activeScopeMode === 'department') {
        return selectedValues.includes(rec.department);
      }
      if (activeScopeMode === 'designation') {
        return selectedValues.includes(rec.designation);
      }
      return false;
    });
  }, [records, allEmployees, activeScopeMode, selectedValues, employeeLocationMap]);

  // Read / sync selected period metadata (status & reporting) from New Month Create store
  const selectedPeriodMeta = useMemo(() => {
    try {
      const raw = localStorage.getItem(periodsStorageKey);
      const list = raw ? JSON.parse(raw) : [];
      if (Array.isArray(list)) {
        return list.find((p) => p.monthCode === selectedMonth) || null;
      }
    } catch {
      // Ignore storage read error
    }
    return null;
  }, [periodsStorageKey, selectedMonth, periodVersion]);

  const isSelectedPeriodClosed = selectedPeriodMeta?.status === 'Closed';
  const isReportingEnabled = Boolean(selectedPeriodMeta?.reporting);

  const updateSelectedPeriodField = (updater) => {
    try {
      const raw = localStorage.getItem(periodsStorageKey);
      const list = raw ? JSON.parse(raw) : [];
      const arr = Array.isArray(list) ? [...list] : [];
      const idx = arr.findIndex((p) => p.monthCode === selectedMonth);

      if (idx >= 0) {
        arr[idx] = updater(arr[idx]);
      } else if (selectedMonth && /^\d{4}-\d{2}$/.test(selectedMonth)) {
        const [y, m] = selectedMonth.split('-').map(Number);
        const lastDay = new Date(y, m, 0).getDate();
        const base = {
          id: `period-${selectedMonth}`,
          monthCode: selectedMonth,
          label: formatMonthCodeLabel(selectedMonth),
          year: y,
          month: m,
          startDate: `${selectedMonth}-01`,
          endDate: `${selectedMonth}-${String(lastDay).padStart(2, '0')}`,
          days: lastDay,
          status: 'Open',
          reporting: false
        };
        arr.unshift(updater(base));
      }

      localStorage.setItem(periodsStorageKey, JSON.stringify(arr));
      setPeriodVersion((v) => v + 1);
    } catch {
      // Ignore storage error
    }
  };

  const handleConfirmPeriodCloseOption = () => {
    const nextStatus = isSelectedPeriodClosed ? 'Open' : 'Closed';
    updateSelectedPeriodField((item) => ({ ...item, status: nextStatus }));
    setConfirmModalType(null);
    onNotify?.(
      `Period ${formatMonthCodeLabel(selectedMonth)} is now ${nextStatus}.`,
      nextStatus === 'Open' ? 'success' : 'info'
    );
  };

  const handleConfirmReportingOption = () => {
    const nextReporting = !isReportingEnabled;
    updateSelectedPeriodField((item) => ({ ...item, reporting: nextReporting }));
    setConfirmModalType(null);
    onNotify?.(
      `Reporting ${nextReporting ? 'enabled' : 'disabled'} for ${formatMonthCodeLabel(selectedMonth)}.`,
      nextReporting ? 'success' : 'info'
    );
  };

  const handleToggleAllEmployees = () => {
    const next = !allEmployees;
    setAllEmployees(next);
    if (next) {
      setActiveScopeMode(null);
      setSelectedValues([]);
      setSelectedDisplayLabel('');
      setScopeModalMode(null);
      setScopeSearch('');
    }
  };

  const handleOpenScopeModal = (modeKey) => {
    setAllEmployees(false);
    const isSameCommittedMode = activeScopeMode === modeKey;
    setDraftScopeValues(isSameCommittedMode ? [...selectedValues] : []);
    if (modeKey === 'employee') {
      const existingLabel = isSameCommittedMode ? selectedDisplayLabel : '';
      setScopeSearch(existingLabel);
      setDraftEmployeeLabel(existingLabel);
    } else {
      setScopeSearch('');
      setDraftEmployeeLabel('');
    }
    setIsEmpSuggestOpen(false);
    setScopeModalMode(modeKey);
  };

  const handleToggleDraftValue = (val) => {
    setDraftScopeValues((prev) =>
      prev.includes(val) ? prev.filter((item) => item !== val) : [...prev, val]
    );
  };

  const handleConfirmScopeModal = () => {
    if (!scopeModalMode) return;
    if (draftScopeValues.length === 0) {
      onNotify?.(
        `Please select ${scopeModalMode === 'employee' ? 'an employee' : `at least one ${scopeModalMode}`}.`,
        'error'
      );
      return;
    }
    setActiveScopeMode(scopeModalMode);
    setSelectedValues(draftScopeValues);
    if (scopeModalMode === 'employee') {
      setSelectedDisplayLabel(draftEmployeeLabel || draftScopeValues[0]);
    } else {
      setSelectedDisplayLabel(draftScopeValues.join(', '));
    }
    setScopeModalMode(null);
  };

  const handleClearScopeSelection = () => {
    setActiveScopeMode(null);
    setSelectedValues([]);
    setSelectedDisplayLabel('');
  };

  // Execute live payroll run via existing payrollService APIs
  const handleStartRunPayroll = async () => {
    if (isRunning) return;

    if (isSelectedPeriodClosed) {
      onNotify?.(
        `Period ${formatMonthCodeLabel(selectedMonth)} is Closed. Reopen it in New Month Create before running payroll.`,
        'error'
      );
      return;
    }

    if (!allEmployees && selectedValues.length === 0) {
      onNotify?.("Please make selections or choose 'All Employees' to run payroll.", 'error');
      return;
    }

    if (targetRecords.length === 0) {
      onNotify?.(`No payroll records available for selected scope in ${formatMonthCodeLabel(selectedMonth)}.`, 'error');
      return;
    }

    const startTime = Date.now();
    const runId = `run-${startTime}`;
    const periodLabel = formatMonthCodeLabel(selectedMonth);
    const adminName = (() => {
      try {
        const u = JSON.parse(localStorage.getItem('user') || '{}');
        return u.name || u.fullName || 'Admin';
      } catch {
        return 'Admin';
      }
    })();

    const scopeSummary = allEmployees
      ? 'All Employees'
      : SCOPE_MODES.find((m) => m.key === activeScopeMode)?.label || 'Selected';

    const runningEntry = {
      id: runId,
      monthCode: selectedMonth,
      periodLabel,
      description: `Payroll run started for ${targetRecords.length} employee(s) (${scopeSummary}) by ${adminName} at ${formatRunTimestamp(new Date(startTime))}`,
      status: 'Running',
      tookSecs: 0,
      employeeCount: targetRecords.length,
      netTotal: targetRecords.reduce((sum, r) => sum + (Number(r.netSalary) || 0), 0),
      scope: scopeSummary,
      timestamp: new Date(startTime).toISOString(),
      employeesSummary: targetRecords.map((r) => ({
        id: r.employeeId || r.empId || '',
        name: r.employeeName || r.name || 'Employee',
        gross: Number(r.grossSalary) || 0,
        deductions: Number(r.totalDeductions) || 0,
        net: Number(r.netSalary) || 0
      }))
    };

    const listWithRunning = [runningEntry, ...runs];
    persistRuns(listWithRunning);
    setRunsPage(1);
    setIsRunning(true);
    setRunProgress(28);

    try {
      setTimeout(() => setRunProgress((p) => (p < 72 ? 72 : p)), 250);
      await payrollService.runPayroll(companyId, selectedMonth, targetRecords);
      setRunProgress(90);
      await payrollService.generateSalarySlips(companyId, selectedMonth).catch(() => null);

      const elapsed = Math.max(1, Math.round((Date.now() - startTime) / 1000));
      const completedEntry = {
        ...runningEntry,
        status: 'Completed',
        tookSecs: elapsed
      };
      persistRuns(listWithRunning.map((r) => (r.id === runId ? completedEntry : r)));
      setRunProgress(100);
      onNotify?.(
        `Payroll processed for ${targetRecords.length} employee(s) in ${periodLabel}.`,
        'success'
      );
      await onRefreshData?.();
    } catch (err) {
      const elapsed = Math.max(1, Math.round((Date.now() - startTime) / 1000));
      const failedEntry = {
        ...runningEntry,
        status: 'Failed',
        tookSecs: elapsed,
        errorMessage: err?.message || 'Execution failed'
      };
      persistRuns(listWithRunning.map((r) => (r.id === runId ? failedEntry : r)));
      setRunProgress(0);
      onNotify?.(err?.message || 'Failed to run payroll.', 'error');
    } finally {
      setIsRunning(false);
    }
  };

  // Refresh Recent Payroll Runs and live backend data with visible spinner
  const handleRefreshRuns = async () => {
    if (isRefreshingRuns) return;
    setIsRefreshingRuns(true);
    const minSpin = new Promise((resolve) => setTimeout(resolve, 450));
    try {
      try {
        const raw = localStorage.getItem(runsStorageKey);
        const parsed = raw ? JSON.parse(raw) : [];
        if (Array.isArray(parsed)) setRuns(parsed);
      } catch {
        // Ignore parse error
      }
      await Promise.all([onRefreshData?.(), minSpin]);
      onNotify?.('✓ Recent payroll runs refreshed.', 'info');
    } finally {
      setIsRefreshingRuns(false);
    }
  };

  // Download run log as Excel (.xlsx) workbook
  const handleDownloadLog = (runItem) => {
    try {
      exportPayrollRunLogExcel(runItem);
      onNotify?.(`✓ Excel log downloaded for ${runItem.periodLabel}.`, 'success');
    } catch (err) {
      onNotify?.(err?.message || 'Failed to export Excel log.', 'error');
    }
  };

  // Build Net Payroll Chart bars (from history, current records, and completed runs)
  const chartBars = useMemo(() => {
    const map = new Map();

    // Preload recent completed local run snapshots
    runs.forEach((r) => {
      if (r.status === 'Completed' && r.monthCode && !map.has(r.monthCode)) {
        map.set(r.monthCode, Number(r.netTotal) || 0);
      }
    });

    // Backend payroll history
    (payrollHistory || []).forEach((h) => {
      const mCode = h.month || h.monthCode;
      if (mCode) {
        const netVal = Number(h.totalNet ?? h.netPayroll ?? h.netSalary ?? h.totalNetSalary ?? 0);
        if (!Number.isNaN(netVal)) map.set(mCode, netVal);
      }
    });

    // Live selectedMonth records total always reflects latest DB values
    if (selectedMonth) {
      const liveNet = (records || []).reduce((sum, r) => sum + (Number(r.netSalary) || 0), 0);
      if (liveNet > 0 || !map.has(selectedMonth)) {
        map.set(selectedMonth, liveNet);
      }
    }

    // Include at least 3 trailing months leading up to selectedMonth (up to 12)
    const months = [];
    const anchor = selectedMonth || `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;
    const [ay, am] = anchor.split('-').map(Number);
    for (let i = 11; i >= 0; i--) {
      const d = new Date(ay, am - 1 - i, 1);
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      if (map.has(ym) || i <= 2) {
        months.push({
          monthCode: ym,
          label: formatMonthCodeLabel(ym),
          value: map.get(ym) || 0
        });
      }
    }

    return months;
  }, [payrollHistory, records, runs, selectedMonth]);

  const maxChartVal = useMemo(() => {
    const peak = Math.max(...chartBars.map((b) => b.value), 0);
    if (peak <= 0) return 20000;
    const step = Math.pow(10, Math.floor(Math.log10(peak)));
    return Math.ceil(peak / step) * step;
  }, [chartBars]);

  // Pagination for Recent Payroll Runs
  const totalRunPages = Math.max(1, Math.ceil(runs.length / RUNS_PAGE_SIZE));
  const paginatedRuns = useMemo(() => {
    const start = (runsPage - 1) * RUNS_PAGE_SIZE;
    return runs.slice(start, start + RUNS_PAGE_SIZE);
  }, [runs, runsPage]);

  const helperStatusMessage = useMemo(() => {
    if (isRunning) {
      return `Running payroll calculation for ${targetRecords.length} employee(s) in ${formatMonthCodeLabel(selectedMonth)}...`;
    }
    if (isSelectedPeriodClosed) {
      return `${formatMonthCodeLabel(selectedMonth)} is currently Closed. Reopen it in New Month Create to process payroll.`;
    }
    if (allEmployees || selectedValues.length > 0) {
      return `Ready to process ${targetRecords.length} employee(s) for ${formatMonthCodeLabel(selectedMonth)}.`;
    }
    return "Click 'Start' to begin payroll processing";
  }, [isRunning, isSelectedPeriodClosed, allEmployees, selectedValues.length, targetRecords.length, selectedMonth]);

  return (
    <div className={styles.wrapper}>
      {/* Top Row: Execution Card + Net Payroll Chart */}
      <div className={styles.topRowGrid}>
        {/* Left Card */}
        <div className={styles.executionCard}>
          <Settings size={108} className={styles.gearWatermark} aria-hidden="true" />

          <div className={styles.execTopRow}>
            <div className={styles.periodStepper}>
              <button
                type="button"
                className={styles.stepperNavBtn}
                onClick={() => onMonthChange?.(shiftMonthCode(selectedMonth, -1))}
                aria-label="Previous Period"
              >
                <ArrowLeftCircle size={17} />
              </button>
              <div className={styles.stepperValueBox}>
                {formatMonthCodeLabel(selectedMonth)}
              </div>
              <button
                type="button"
                className={styles.stepperNavBtn}
                onClick={() => onMonthChange?.(shiftMonthCode(selectedMonth, 1))}
                aria-label="Next Period"
              >
                <ArrowRightCircle size={17} />
              </button>
            </div>

            <div className={styles.optionsWrap} ref={optionsRef}>
              <button
                type="button"
                className={styles.optionsBtn}
                onClick={() => setIsOptionsOpen((v) => !v)}
              >
                <span>Options</span>
                <ChevronDown size={14} />
              </button>

              {isOptionsOpen && (
                <div className={styles.optionsMenu}>
                  <button
                    type="button"
                    className={styles.optionsMenuItem}
                    onClick={() => {
                      setIsOptionsOpen(false);
                      setConfirmModalType('status');
                    }}
                  >
                    <svg
                      width="15"
                      height="15"
                      viewBox="0 0 24 24"
                      fill="#f44b74"
                      aria-hidden="true"
                    >
                      <path d="M5 3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v17h2v2H3v-2h2V3Zm10 8.5a1 1 0 1 0 0 2 1 1 0 0 0 0-2Z" />
                    </svg>
                    <span>{isSelectedPeriodClosed ? 'Reopen' : 'Close'}</span>
                  </button>
                  <button
                    type="button"
                    className={styles.optionsMenuItem}
                    onClick={() => {
                      setIsOptionsOpen(false);
                      setConfirmModalType('reporting');
                    }}
                  >
                    <svg
                      width="15"
                      height="15"
                      viewBox="0 0 24 24"
                      fill="#5b1948"
                      aria-hidden="true"
                    >
                      <path d="M6 2a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6H6Zm7 1.5L18.5 9H13V3.5ZM12 11l4 4h-2.5v4h-3v-4H8l4-4Z" />
                    </svg>
                    <span>{isReportingEnabled ? 'Disable Reporting' : 'Enable Reporting'}</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className={styles.allEmpRow}>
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

          <div className={styles.scopeButtonsRow}>
            {SCOPE_MODES.map((mode) => (
              <button
                key={mode.key}
                type="button"
                className={`${styles.scopePillBtn} ${
                  !allEmployees && activeScopeMode === mode.key && selectedValues.length > 0
                    ? styles.scopePillActive
                    : ''
                }`}
                onClick={() => handleOpenScopeModal(mode.key)}
              >
                {mode.label}
              </button>
            ))}
          </div>

          {!allEmployees && activeScopeMode && selectedValues.length > 0 && (
            <div className={styles.selectedScopeSummary}>
              <span className={styles.selectedScopeBadge}>
                <strong>
                  {SCOPE_MODES.find((m) => m.key === activeScopeMode)?.label}:
                </strong>{' '}
                {selectedDisplayLabel || `${selectedValues.length} selected`}
              </span>
              <button
                type="button"
                className={styles.selectedScopeClearBtn}
                onClick={handleClearScopeSelection}
                aria-label="Clear selection"
                title="Clear selection"
              >
                <X size={13} />
              </button>
            </div>
          )}

          <div className={styles.startSection}>
            <button
              type="button"
              className={styles.startBtn}
              onClick={handleStartRunPayroll}
              disabled={isRunning}
            >
              {isRunning ? <Loader2 size={14} className={styles.spinning} /> : <CheckCircle2 size={14} />}
              <span>{isRunning ? 'Processing...' : 'Start'}</span>
            </button>

            <div className={styles.progressTrack}>
              <div className={styles.progressFill} style={{ width: `${runProgress}%` }} />
            </div>

            <p className={styles.helperStatusText}>{helperStatusMessage}</p>
          </div>
        </div>

        {/* Right Card: Net Payroll Bar Chart */}
        <div className={styles.chartCard}>
          <h3 className={styles.chartTitle}>Net Payroll (Last 12 months)</h3>
          <div className={styles.chartLegend}>
            <span className={styles.legendSwatch} />
            <span>Net Payroll</span>
          </div>

          <div className={styles.chartSvgWrap}>
            {hoveredBar && (
              <div className={styles.chartTooltip}>
                {hoveredBar.label}: ₹{Number(hoveredBar.value || 0).toLocaleString('en-IN')}
              </div>
            )}
            <svg viewBox="0 0 500 210" className={styles.chartSvg} role="img" aria-label="Net Payroll Chart">
              {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                const y = 175 - ratio * 150;
                const val = Math.round(maxChartVal * ratio);
                return (
                  <g key={ratio}>
                    <line x1="56" y1={y} x2="486" y2={y} stroke="#e2e8f0" strokeWidth="1" />
                    <text x="48" y={y + 4} textAnchor="end" fontSize="10.5" fill="#64748b">
                      {val.toLocaleString('en-IN')}
                    </text>
                  </g>
                );
              })}

              <line x1="56" y1="25" x2="56" y2="175" stroke="#cbd5e1" strokeWidth="1" />

              {chartBars.map((bar, idx) => {
                const slotWidth = 430 / Math.max(chartBars.length, 1);
                const barWidth = Math.min(84, Math.max(16, slotWidth * 0.62));
                const x = 56 + idx * slotWidth + (slotWidth - barWidth) / 2;
                const barH = maxChartVal > 0 ? Math.max(bar.value > 0 ? 4 : 0, (bar.value / maxChartVal) * 150) : 0;
                const y = 175 - barH;
                const showLabel = chartBars.length <= 6 || idx % 2 === 0 || idx === chartBars.length - 1;

                return (
                  <g
                    key={bar.monthCode}
                    onMouseEnter={() => setHoveredBar(bar)}
                    onMouseLeave={() => setHoveredBar(null)}
                    style={{ cursor: 'pointer' }}
                  >
                    <rect
                      x={x}
                      y={y}
                      width={barWidth}
                      height={barH}
                      rx="2"
                      fill="#06a7b8"
                      opacity={hoveredBar && hoveredBar.monthCode !== bar.monthCode ? 0.72 : 1}
                    />
                    {showLabel && (
                      <text
                        x={x + barWidth / 2}
                        y="194"
                        textAnchor="middle"
                        fontSize="10.5"
                        fill="#475569"
                      >
                        {bar.label}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
        </div>
      </div>

      {/* Bottom Row: Recent Payroll Runs + FAQ */}
      <div className={styles.bottomRowGrid}>
        {/* Left: Recent Payroll Runs */}
        <div className={styles.panelCard}>
          <div className={styles.panelHeadRow}>
            <div>
              <h2 className={styles.panelTitle}>Recent Payroll Runs</h2>
              <p className={styles.panelSubtitle}>
                The list below displays recent payroll runs. Wait for any active run to finish before starting again.
              </p>
            </div>
            <button
              type="button"
              className={styles.refreshSquareBtn}
              onClick={handleRefreshRuns}
              disabled={isRefreshingRuns}
              title="Refresh payroll runs"
              aria-label="Refresh payroll runs"
            >
              <RefreshCw size={14} className={isRefreshingRuns ? styles.spinning : ''} />
            </button>
          </div>

          <div className={styles.runsTableWrap}>
            <table className={styles.runsTable}>
              <thead>
                <tr>
                  <th>DESCRIPTION</th>
                  <th>STATUS</th>
                  <th>LOG</th>
                </tr>
              </thead>
              <tbody>
                {paginatedRuns.length === 0 ? (
                  <tr>
                    <td colSpan={3} className={styles.emptyRunsRow}>
                      No payroll runs recorded yet. Select a scope above and click <strong>Start</strong> to run payroll.
                    </td>
                  </tr>
                ) : (
                  paginatedRuns.map((run) => (
                    <tr key={run.id}>
                      <td>
                        <span className={styles.runMonthTitle}>{run.periodLabel}</span>
                        <span className={styles.runDescText}>{run.description}</span>
                      </td>
                      <td>
                        <div className={styles.statusCellWrap}>
                          <span
                            className={`${styles.statusLine} ${
                              run.status === 'Completed'
                                ? styles.statusCompleted
                                : run.status === 'Running'
                                ? styles.statusRunning
                                : styles.statusFailed
                            }`}
                          >
                            {run.status === 'Completed' && <CheckCircle2 size={14} />}
                            {run.status === 'Running' && <Loader2 size={14} className={styles.spinning} />}
                            {run.status === 'Failed' && <AlertCircle size={14} />}
                            <span>{run.status}</span>
                          </span>
                          <span className={styles.tookText}>Took: {run.tookSecs || 1} secs</span>
                        </div>
                      </td>
                      <td>
                        <button
                          type="button"
                          className={styles.logsBtn}
                          onClick={() => handleDownloadLog(run)}
                        >
                          <Download size={12} />
                          <span>Logs</span>
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {runs.length > RUNS_PAGE_SIZE && (
            <div className={styles.runsPagination}>
              <button
                type="button"
                className={styles.pageNavBtn}
                disabled={runsPage <= 1}
                onClick={() => setRunsPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </button>
              {Array.from({ length: totalRunPages }, (_, i) => i + 1).map((pageNo) => (
                <button
                  key={pageNo}
                  type="button"
                  className={`${styles.pageNumBtn} ${runsPage === pageNo ? styles.pageNumActive : ''}`}
                  onClick={() => setRunsPage(pageNo)}
                >
                  {pageNo}
                </button>
              ))}
              <button
                type="button"
                className={styles.pageNavBtn}
                disabled={runsPage >= totalRunPages}
                onClick={() => setRunsPage((p) => Math.min(totalRunPages, p + 1))}
              >
                Next
              </button>
            </div>
          )}
        </div>

        {/* Right: Frequently Asked Questions */}
        <div className={styles.panelCard}>
          <div className={styles.faqHeader}>
            <Lightbulb size={18} color="#f59e0b" />
            <h2 className={styles.panelTitle}>Frequently Asked Questions</h2>
          </div>

          <div className={styles.faqList}>
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaqIndex === idx;
              return (
                <div key={item.q} className={styles.faqItem}>
                  <button
                    type="button"
                    className={styles.faqQuestionBtn}
                    onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                    aria-expanded={isOpen}
                  >
                    <span>{item.q}</span>
                    {isOpen ? <Minus size={14} /> : <Plus size={14} />}
                  </button>
                  {isOpen && <div className={styles.faqAnswer}>{item.a}</div>}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Scope Selection Modal (Select Clients / Locations / Designations / Departments / Employee) */}
      {scopeModalMode && (
        <div className={styles.modalOverlay} onClick={() => setScopeModalMode(null)}>
          <div className={styles.scopeModalCard} onClick={(e) => e.stopPropagation()}>
            <div className={styles.scopeModalHeader}>
              <h3 className={styles.scopeModalTitle}>
                {scopeModalMode === 'employee'
                  ? 'Select Employee'
                  : `Select ${SCOPE_MODES.find((m) => m.key === scopeModalMode)?.label}`}
              </h3>
              <button
                type="button"
                className={styles.scopeModalCloseBtn}
                onClick={() => setScopeModalMode(null)}
                aria-label="Close"
              >
                <X size={20} />
              </button>
            </div>

            <div className={styles.scopeModalBody}>
              {scopeModalMode === 'employee' ? (
                <>
                  <input
                    type="text"
                    className={styles.scopeModalInput}
                    placeholder="Search an Employee"
                    value={scopeSearch}
                    onFocus={() => setIsEmpSuggestOpen(true)}
                    onChange={(e) => {
                      const val = e.target.value;
                      setScopeSearch(val);
                      setIsEmpSuggestOpen(true);
                      if (draftEmployeeLabel && val !== draftEmployeeLabel) {
                        setDraftScopeValues([]);
                        setDraftEmployeeLabel('');
                      }
                    }}
                    autoFocus
                  />

                  {isEmpSuggestOpen && (
                    <div className={styles.scopeModalList}>
                      {scopeOptions.length === 0 ? (
                        <div className={styles.scopeModalEmpty}>No matching employee found.</div>
                      ) : (
                        scopeOptions.map((opt) => {
                          const isPicked = draftScopeValues.includes(opt.value);
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              className={`${styles.scopeModalOptionBtn} ${
                                isPicked ? styles.scopeModalOptionPicked : ''
                              }`}
                              onClick={() => {
                                setDraftScopeValues([opt.value]);
                                setDraftEmployeeLabel(opt.label);
                                setScopeSearch(opt.label);
                                setIsEmpSuggestOpen(false);
                              }}
                            >
                              {opt.label}
                            </button>
                          );
                        })
                      )}
                    </div>
                  )}
                </>
              ) : (
                <div className={styles.scopeSwitchBox}>
                  {scopeOptions.length === 0 ? (
                    <div className={styles.scopeModalEmpty}>No options available.</div>
                  ) : (
                    scopeOptions.map((opt) => {
                      const isOn = draftScopeValues.includes(opt.value);
                      return (
                        <div
                          key={opt.value}
                          className={styles.scopeSwitchRow}
                          onClick={() => handleToggleDraftValue(opt.value)}
                        >
                          <button
                            type="button"
                            role="switch"
                            aria-checked={isOn}
                            className={`${styles.switchBtn} ${isOn ? styles.switchOn : ''}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleToggleDraftValue(opt.value);
                            }}
                          >
                            <span className={styles.switchKnob} />
                          </button>
                          <span className={styles.scopeSwitchLabel}>{opt.label}</span>
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>

            <div className={styles.scopeModalFooter}>
              <button
                type="button"
                className={styles.scopeOkBtn}
                onClick={handleConfirmScopeModal}
              >
                <CheckCircle2 size={14} />
                <span>OK</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Options Confirmation Modal (Close/Reopen Period & Allow/Disable Reporting) */}
      {confirmModalType && (
        <div className={styles.modalOverlay} onClick={() => setConfirmModalType(null)}>
          <div className={styles.optionModalCard} onClick={(e) => e.stopPropagation()}>
            <div className={styles.optionModalHeader}>
              <span>
                {confirmModalType === 'status'
                  ? isSelectedPeriodClosed
                    ? 'Open Period'
                    : 'Close Period'
                  : isReportingEnabled
                  ? 'Disable Reporting'
                  : 'Allow Reporting'}
              </span>
              <button
                type="button"
                className={styles.optionModalCloseBtn}
                onClick={() => setConfirmModalType(null)}
                aria-label="Close"
              >
                <X size={19} />
              </button>
            </div>

            <div className={styles.optionModalBody}>
              <span className={styles.optionQuestionBadge} aria-hidden="true">
                ?
              </span>
              <div className={styles.optionModalContent}>
                {confirmModalType === 'status' ? (
                  <>
                    <h3 className={styles.optionPlumTitle}>
                      {isSelectedPeriodClosed
                        ? `Opening ${formatMonthCodeLabel(selectedMonth)}`
                        : `Closing ${formatMonthCodeLabel(selectedMonth)}`}
                    </h3>
                    <h4 className={styles.optionSubheading}>
                      {isSelectedPeriodClosed ? 'About Opening Period' : 'About Closing Period'}
                    </h4>
                    {isSelectedPeriodClosed ? (
                      <>
                        <p className={styles.optionBodyText}>
                          Reopening this month enables attendance sync, overtime, reimbursements,
                          and salary updates again.
                        </p>
                        <p className={styles.optionBodyText}>
                          If attendance or salary entries change, remember to re-run payroll for
                          this period.
                        </p>
                      </>
                    ) : (
                      <>
                        <p className={styles.optionBodyText}>
                          Closing this payroll month locks attendance, overtime, and salary updates
                          so finalized figures stay unchanged.
                        </p>
                        <p className={styles.optionPinkText}>
                          Any unapproved requests or pending adjustments will not apply upon
                          closure.
                        </p>
                      </>
                    )}
                    <p className={styles.optionBodyText}>
                      Are you sure you want to {isSelectedPeriodClosed ? 'open' : 'close'} this
                      period?
                    </p>
                  </>
                ) : (
                  <>
                    <p className={styles.optionBodyText}>
                      {isReportingEnabled
                        ? `Disabling reporting hides salary slips and payroll statements for ${formatMonthCodeLabel(selectedMonth)} from the Employee Portal.`
                        : `Enabling reporting allows employees to view and download salary slips and payroll statements for ${formatMonthCodeLabel(selectedMonth)} from the Employee Portal.`}
                    </p>
                    <p className={styles.optionPinkText}>
                      Are you sure you want to {isReportingEnabled ? 'disable' : 'enable'} reporting?
                    </p>
                  </>
                )}
              </div>
            </div>

            <div className={styles.optionModalFooter}>
              <button
                type="button"
                className={styles.optionCancelBtn}
                onClick={() => setConfirmModalType(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className={styles.optionConfirmBtn}
                onClick={
                  confirmModalType === 'status'
                    ? handleConfirmPeriodCloseOption
                    : handleConfirmReportingOption
                }
              >
                {confirmModalType === 'status'
                  ? isSelectedPeriodClosed
                    ? 'Open Period'
                    : 'Close Period'
                  : isReportingEnabled
                  ? 'Disable Reporting'
                  : 'Allow Reporting'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

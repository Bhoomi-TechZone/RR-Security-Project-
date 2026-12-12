import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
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
import authService from '../../services/authService';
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
  periods: parentPeriods,
  isDataLoading = false,
  onPeriodsChange,
  onRefreshData,
  onNotify
}) {
  const [allEmployees, setAllEmployees] = useState(false);
  const [scopeFilters, setScopeFilters] = useState({
    client: [],
    location: [],
    designation: [],
    department: [],
    employee: []
  });
  const [selectedEmployeeLabel, setSelectedEmployeeLabel] = useState('');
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
  const [activeHolds, setActiveHolds] = useState([]);
  const [localPeriods, setLocalPeriods] = useState([]);
  const [isRefreshingRuns, setIsRefreshingRuns] = useState(false);
  const [runsPage, setRunsPage] = useState(1);
  const [openFaqIndex, setOpenFaqIndex] = useState(null);
  const [hoveredBar, setHoveredBar] = useState(null);
  const [confirmModalType, setConfirmModalType] = useState(null); // 'status' | 'reporting' | null

  const periods = parentPeriods !== undefined ? parentPeriods : localPeriods;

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

  // Reset scope and fetch company-isolated runs, active salary holds & periods when companyId changes
  const fetchExecutionLogs = useCallback(async () => {
    if (!companyId) {
      setRuns([]);
      setActiveHolds([]);
      return;
    }
    setIsRefreshingRuns(true);
    try {
      const [logsRes, holdsRes] = await Promise.allSettled([
        payrollService.getPayrollExecutionLogs(companyId),
        payrollService.getSalaryHolds(companyId)
      ]);
      setRuns(logsRes.status === 'fulfilled' && Array.isArray(logsRes.value) ? logsRes.value : []);
      setActiveHolds(holdsRes.status === 'fulfilled' && Array.isArray(holdsRes.value) ? holdsRes.value : []);
    } catch {
      setRuns([]);
      setActiveHolds([]);
    } finally {
      setIsRefreshingRuns(false);
    }
  }, [companyId]);

  useEffect(() => {
    setScopeFilters({ client: [], location: [], designation: [], department: [], employee: [] });
    setSelectedEmployeeLabel('');
    setRuns([]);
    setActiveHolds([]);
    setRunsPage(1);
    fetchExecutionLogs();
  }, [companyId, fetchExecutionLogs]);

  useEffect(() => {
    if (parentPeriods !== undefined || !companyId) return;
    payrollService.getPayrollPeriods(companyId)
      .then((list) => setLocalPeriods(Array.isArray(list) ? list : []))
      .catch(() => setLocalPeriods([]));
  }, [companyId, parentPeriods]);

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
    const mode = scopeModalMode;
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
  }, [scopeModalMode, scopeSearch, employees, records, clientsList, departments, designations]);

  const activeFilterCount = useMemo(() => {
    return Object.values(scopeFilters).reduce((acc, arr) => acc + (Array.isArray(arr) ? arr.length : 0), 0);
  }, [scopeFilters]);

  // Read selected period metadata (status & reporting) from live MongoDB periods
  const selectedPeriodMeta = useMemo(() => {
    if (!Array.isArray(periods)) return null;
    return periods.find((p) => p.monthCode === selectedMonth) || null;
  }, [periods, selectedMonth]);

  const selectedPeriodEndIso = useMemo(() => {
    if (selectedPeriodMeta?.endDate) {
      const raw = String(selectedPeriodMeta.endDate);
      if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
      const dt = new Date(raw);
      if (!Number.isNaN(dt.getTime())) return dt.toISOString().slice(0, 10);
    }
    if (selectedMonth && /^\d{4}-\d{2}$/.test(selectedMonth)) {
      const [y, m] = selectedMonth.split('-').map(Number);
      const lastDay = new Date(y, m, 0).getDate();
      return `${selectedMonth}-${String(lastDay).padStart(2, '0')}`;
    }
    return '9999-12-31';
  }, [selectedPeriodMeta, selectedMonth]);

  const heldEmployeeIdSet = useMemo(() => {
    const set = new Set();
    (activeHolds || []).forEach((h) => {
      if (!h?.holdFrom || selectedPeriodEndIso >= h.holdFrom) {
        if (h.employeeId) set.add(String(h.employeeId).trim().toLowerCase());
      }
    });
    return set;
  }, [activeHolds, selectedPeriodEndIso]);

  // Combined active employee universe so releasing a hold immediately re-includes the employee even if absent from prior PayrollRun
  const combinedCandidateRecords = useMemo(() => {
    const list = Array.isArray(records) ? [...records] : [];
    const seen = new Set();
    list.forEach((r) => {
      [r.employeeId, r.empId, r.employeeCode, r.id, r._id].forEach((k) => {
        if (k) seen.add(String(k).trim().toLowerCase());
      });
    });
    (employees || []).forEach((emp) => {
      if (emp.status && String(emp.status).toLowerCase() !== 'active') return;
      const keys = [emp.employeeId, emp.empId, emp.employeeCode, emp.id, emp._id]
        .filter(Boolean)
        .map((k) => String(k).trim().toLowerCase());
      if (keys.some((k) => seen.has(k))) return;
      const eid = String(emp.employeeId || emp.empId || emp.employeeCode || emp.id || emp._id || '');
      if (!eid) return;
      list.push({
        id: eid,
        employeeId: eid,
        empId: eid,
        employeeCode: emp.employeeCode || '',
        employeeName: emp.name || emp.fullName || emp.employeeName || eid,
        clientName: emp.clientName || emp.client || '',
        location: emp.location || emp.workLocation || emp.siteLocation || emp.site || emp.branch || '',
        department: emp.department || '',
        designation: emp.designation || '',
        grossSalary: emp.grossSalary || 0,
        totalDeductions: 0,
        netSalary: 0,
      });
      keys.forEach((k) => seen.add(k));
    });
    return list;
  }, [records, employees]);

  const isRecordHeld = useCallback(
    (rec) => {
      if (!rec) return false;
      if (rec.isOnHold || rec.status === 'On Hold') return true;
      const keys = [rec.employeeId, rec.empId, rec.employeeCode, rec.id, rec._id];
      return keys.some((k) => k && heldEmployeeIdSet.has(String(k).trim().toLowerCase()));
    },
    [heldEmployeeIdSet]
  );

  // Scoped records before Hold Salary exclusion (to distinguish empty vs all-on-hold)
  const scopedMatchedRecords = useMemo(() => {
    if (combinedCandidateRecords.length === 0) return [];
    if (allEmployees) return combinedCandidateRecords;
    if (activeFilterCount === 0) return [];

    return combinedCandidateRecords.filter((rec) => {
      if (scopeFilters.employee.length > 0) {
        const key = String(rec.employeeId || rec.empId || rec.id || rec._id || rec.employeeName);
        if (!scopeFilters.employee.includes(key)) return false;
      }
      if (scopeFilters.client.length > 0) {
        if (!scopeFilters.client.includes(rec.clientName)) return false;
      }
      if (scopeFilters.location.length > 0) {
        const empKey = String(rec.employeeId || rec.empId || rec.employeeCode || rec.id || rec._id || '');
        const loc = rec.location || rec.workLocation || rec.siteLocation || rec.site || employeeLocationMap.get(empKey) || '';
        if (!scopeFilters.location.includes(loc)) return false;
      }
      if (scopeFilters.department.length > 0) {
        if (!scopeFilters.department.includes(rec.department)) return false;
      }
      if (scopeFilters.designation.length > 0) {
        if (!scopeFilters.designation.includes(rec.designation)) return false;
      }
      return true;
    });
  }, [combinedCandidateRecords, allEmployees, activeFilterCount, scopeFilters, employeeLocationMap]);

  // Target records after excluding employees on active Salary Hold for this period
  const targetRecords = useMemo(() => {
    return scopedMatchedRecords.filter((rec) => !isRecordHeld(rec));
  }, [scopedMatchedRecords, isRecordHeld]);

  const excludedHeldCount = Math.max(0, scopedMatchedRecords.length - targetRecords.length);

  const isSelectedPeriodClosed = selectedPeriodMeta?.status === 'Closed';
  const isReportingEnabled = Boolean(selectedPeriodMeta?.reporting);

  const handleConfirmPeriodCloseOption = async () => {
    const nextStatus = isSelectedPeriodClosed ? 'Open' : 'Closed';
    try {
      const targetId = selectedPeriodMeta?._id || selectedPeriodMeta?.id || selectedMonth;
      const updated = await payrollService.togglePayrollPeriodStatus(companyId, targetId, nextStatus);
      updatePeriodsState((prev) => {
        const exists = prev.some((p) => p.monthCode === updated.monthCode);
        return exists
          ? prev.map((p) => (p.monthCode === updated.monthCode ? updated : p))
          : [updated, ...prev].sort((a, b) => b.monthCode.localeCompare(a.monthCode));
      });
      setConfirmModalType(null);
      onNotify?.(
        `Period ${formatMonthCodeLabel(selectedMonth)} is now ${nextStatus}.`,
        nextStatus === 'Open' ? 'success' : 'info'
      );
    } catch (err) {
      onNotify?.(err?.message || 'Failed to update period status.', 'error');
    }
  };

  const handleConfirmReportingOption = async () => {
    const nextReporting = !isReportingEnabled;
    try {
      const targetId = selectedPeriodMeta?._id || selectedPeriodMeta?.id || selectedMonth;
      const updated = await payrollService.togglePayrollPeriodReporting(companyId, targetId, nextReporting);
      updatePeriodsState((prev) => {
        const exists = prev.some((p) => p.monthCode === updated.monthCode);
        return exists
          ? prev.map((p) => (p.monthCode === updated.monthCode ? updated : p))
          : [updated, ...prev].sort((a, b) => b.monthCode.localeCompare(a.monthCode));
      });
      setConfirmModalType(null);
      onNotify?.(
        `Reporting ${nextReporting ? 'enabled' : 'disabled'} for ${formatMonthCodeLabel(selectedMonth)}.`,
        nextReporting ? 'success' : 'info'
      );
    } catch (err) {
      onNotify?.(err?.message || 'Failed to update reporting state.', 'error');
    }
  };

  const handleToggleAllEmployees = () => {
    const next = !allEmployees;
    setAllEmployees(next);
    if (next) {
      setScopeFilters({ client: [], location: [], designation: [], department: [], employee: [] });
      setSelectedEmployeeLabel('');
      setScopeModalMode(null);
      setScopeSearch('');
    }
  };

  const handleOpenScopeModal = (modeKey) => {
    setAllEmployees(false);
    const existing = scopeFilters[modeKey] || [];
    setDraftScopeValues([...existing]);
    if (modeKey === 'employee') {
      const existingLabel = existing.length > 0 ? selectedEmployeeLabel : '';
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
    setScopeFilters((prev) => ({ ...prev, [scopeModalMode]: draftScopeValues }));
    if (scopeModalMode === 'employee') {
      setSelectedEmployeeLabel(draftEmployeeLabel || draftScopeValues[0]);
    }
    setScopeModalMode(null);
  };

  const handleClearScopeCategory = (modeKey) => {
    setScopeFilters((prev) => ({ ...prev, [modeKey]: [] }));
    if (modeKey === 'employee') setSelectedEmployeeLabel('');
  };

  const handleClearScopeSelection = () => {
    setScopeFilters({ client: [], location: [], designation: [], department: [], employee: [] });
    setSelectedEmployeeLabel('');
  };

  const hasRemoteRunningLog = useMemo(() => {
    return runs.some((r) => r.monthCode === selectedMonth && r.status === 'Running');
  }, [runs, selectedMonth]);

  // Execute live payroll run via payrollService APIs (with concurrent lock & batch merge support)
  const handleStartRunPayroll = async () => {
    if (isRunning || hasRemoteRunningLog) {
      onNotify?.('A payroll run is already in progress. Please wait until it completes.', 'info');
      return;
    }

    if (isSelectedPeriodClosed) {
      onNotify?.(
        `Period ${formatMonthCodeLabel(selectedMonth)} is Closed. Open it in Options or New Month Create before running payroll.`,
        'error'
      );
      return;
    }

    if (isDataLoading) {
      onNotify?.('Syncing employee data for this month. Please wait a moment.', 'info');
      return;
    }

    if (!allEmployees && activeFilterCount === 0) {
      onNotify?.("Please make selections or choose 'All Employees' to run payroll.", 'error');
      return;
    }

    if (targetRecords.length === 0) {
      if (excludedHeldCount > 0) {
        onNotify?.(
          `Selected employee(s) have an active Salary Hold for ${formatMonthCodeLabel(selectedMonth)} and are excluded from payroll processing.`,
          'error'
        );
        return;
      }
      onNotify?.(`No payroll records available for selected scope in ${formatMonthCodeLabel(selectedMonth)}.`, 'error');
      return;
    }

    const startTime = Date.now();
    const runId = `run-${companyId || 'cmp'}-${startTime}`;
    const periodLabel = formatMonthCodeLabel(selectedMonth);
    const currentUser = authService.getCurrentUser();
    const adminName = currentUser?.name || currentUser?.fullName || 'Admin';

    const activeModeLabels = SCOPE_MODES
      .filter((m) => (scopeFilters[m.key] || []).length > 0)
      .map((m) => m.label);
    const scopeSummary = allEmployees
      ? 'All Employees'
      : activeModeLabels.length > 0
      ? activeModeLabels.join(' + ')
      : 'Filtered Batch';

    const targetEmployeeIds = targetRecords
      .map((r) => r.employeeId || r.empId || r.id)
      .filter(Boolean);

    const runningEntry = {
      id: runId,
      runId,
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

    setRuns((prev) => [runningEntry, ...prev]);
    setRunsPage(1);
    setIsRunning(true);
    setRunProgress(28);

    try {
      setTimeout(() => setRunProgress((p) => (p < 72 ? 72 : p)), 250);
      const runRes = await payrollService.runPayroll(companyId, selectedMonth, targetRecords, {
        scope: allEmployees ? 'all' : 'filtered',
        employeeIds: allEmployees ? [] : targetEmployeeIds,
        runId,
        scopeLabel: scopeSummary,
      });
      setRunProgress(90);

      // Generate salary slips strictly for the processed scope
      await payrollService
        .generateSalarySlips(
          companyId,
          selectedMonth,
          allEmployees
            ? {}
            : { generationType: 'selective', employeeIds: targetEmployeeIds }
        )
        .catch(() => null);

      const savedLog = runRes?.runLog || {
        ...runningEntry,
        status: 'Completed',
        tookSecs: Math.max(1, Math.round((Date.now() - startTime) / 1000))
      };
      const processedCount = savedLog?.employeeCount ?? targetRecords.length;
      const skippedOnHold = runRes?.excludedOnHoldCount ?? excludedHeldCount;
      setRuns((prev) => prev.map((r) => (r.id === runId || r.runId === runId ? savedLog : r)));
      setRunProgress(100);
      onNotify?.(
        `Payroll processed for ${processedCount} employee(s) (${scopeSummary}) in ${periodLabel}.${skippedOnHold > 0 ? ` (${skippedOnHold} on salary hold excluded)` : ''}`,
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
      setRuns((prev) => prev.map((r) => (r.id === runId || r.runId === runId ? failedEntry : r)));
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
      await Promise.all([fetchExecutionLogs(), onRefreshData?.(), minSpin]);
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
    if (isDataLoading) {
      return `Loading payroll data for ${formatMonthCodeLabel(selectedMonth)}...`;
    }
    if (isRunning || hasRemoteRunningLog) {
      return `Running payroll calculation for ${targetRecords.length} employee(s) in ${formatMonthCodeLabel(selectedMonth)}...`;
    }
    if (isSelectedPeriodClosed) {
      return `${formatMonthCodeLabel(selectedMonth)} is currently Closed. Click Options → Open to unlock and run payroll.`;
    }
    if (allEmployees || activeFilterCount > 0) {
      const holdNote = excludedHeldCount > 0 ? ` (${excludedHeldCount} excluded on salary hold)` : '';
      return `Ready to process ${targetRecords.length} employee(s) for ${formatMonthCodeLabel(selectedMonth)}${holdNote}.`;
    }
    return "Select 'All Employees' or one or more filters, then click 'Start' to begin payroll processing";
  }, [isDataLoading, isRunning, hasRemoteRunningLog, isSelectedPeriodClosed, allEmployees, activeFilterCount, targetRecords.length, excludedHeldCount, selectedMonth]);

  return (
    <div className={styles.wrapper}>
      {/* Top Row: Execution Card + Net Payroll Chart */}
      <div className={styles.topRowGrid}>
        {/* Left Card */}
        <div className={styles.executionCard}>
          <Settings size={108} className={styles.gearWatermark} aria-hidden="true" />

          <div className={styles.execTopRow}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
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
              {selectedPeriodMeta && (
                <span
                  style={{
                    fontSize: '11px',
                    fontWeight: 700,
                    padding: '3px 8px',
                    borderRadius: '999px',
                    background: isSelectedPeriodClosed ? '#fee2e2' : '#dcfce7',
                    color: isSelectedPeriodClosed ? '#b91c1c' : '#166534'
                  }}
                >
                  {isSelectedPeriodClosed ? 'Closed' : 'Open'}
                </span>
              )}
              {isReportingEnabled && (
                <span
                  style={{
                    fontSize: '11px',
                    fontWeight: 600,
                    padding: '3px 8px',
                    borderRadius: '999px',
                    background: '#e0f2fe',
                    color: '#0369a1'
                  }}
                >
                  Reporting ON
                </span>
              )}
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
                    <span>{isSelectedPeriodClosed ? 'Open' : 'Close'}</span>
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
                  !allEmployees && (scopeFilters[mode.key] || []).length > 0
                    ? styles.scopePillActive
                    : ''
                }`}
                onClick={() => handleOpenScopeModal(mode.key)}
              >
                {mode.label}
                {!allEmployees && (scopeFilters[mode.key] || []).length > 0
                  ? ` (${scopeFilters[mode.key].length})`
                  : ''}
              </button>
            ))}
          </div>

          {!allEmployees && activeFilterCount > 0 && (
            <div className={styles.selectedScopeSummary} style={{ flexWrap: 'wrap', gap: '6px' }}>
              {SCOPE_MODES.map((mode) => {
                const vals = scopeFilters[mode.key] || [];
                if (vals.length === 0) return null;
                const display = mode.key === 'employee'
                  ? (selectedEmployeeLabel || vals[0])
                  : vals.join(', ');
                return (
                  <span key={mode.key} className={styles.selectedScopeBadge} style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                    <strong>{mode.label}:</strong> {display}
                    <button
                      type="button"
                      className={styles.selectedScopeClearBtn}
                      onClick={() => handleClearScopeCategory(mode.key)}
                      aria-label={`Remove ${mode.label} filter`}
                      title={`Remove ${mode.label} filter`}
                    >
                      <X size={12} />
                    </button>
                  </span>
                );
              })}
              {activeFilterCount > 1 && (
                <button
                  type="button"
                  className={styles.selectedScopeClearBtn}
                  onClick={handleClearScopeSelection}
                  aria-label="Clear all filters"
                  title="Clear all filters"
                  style={{ fontSize: '11px', padding: '2px 6px' }}
                >
                  Clear All
                </button>
              )}
            </div>
          )}

          <div className={styles.startSection}>
            <button
              type="button"
              className={styles.startBtn}
              onClick={handleStartRunPayroll}
              disabled={isRunning || hasRemoteRunningLog || isDataLoading}
            >
              {isRunning || hasRemoteRunningLog || isDataLoading ? <Loader2 size={14} className={styles.spinning} /> : <CheckCircle2 size={14} />}
              <span>{isRunning || hasRemoteRunningLog ? 'Processing...' : isDataLoading ? 'Loading...' : 'Start'}</span>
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

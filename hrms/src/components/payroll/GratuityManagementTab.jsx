import React, { useState, useMemo, useEffect, useCallback } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  Trash2,
  Check,
  Download,
  Loader2,
  X
} from 'lucide-react';
import payrollService from '../../services/payrollService';
import styles from './GratuityManagementTab.module.css';

const MONTH_NAMES = [
  'JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN',
  'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'
];

const toMonthCode = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

export default function GratuityManagementTab({
  activeCompanyId,
  employees = [],
  clients = [],
  departments = [],
  designations = [],
  periods = [],
  selectedMonth,
  onRefreshData,
  onNotify
}) {
  // Strictly company-isolated live employees
  const employeePool = useMemo(() => {
    const list = Array.isArray(employees) ? employees : [];
    if (!activeCompanyId) return [];
    return list.filter((e) => !e.companyId || String(e.companyId) === String(activeCompanyId));
  }, [employees, activeCompanyId]);

  // Dynamic filter option lists for active company only
  const clientOptions = useMemo(() => {
    const fromProps = Array.isArray(clients)
      ? clients
          .filter((c) => !c.companyId || !activeCompanyId || String(c.companyId) === String(activeCompanyId))
          .map((c) => c.name || c.companyName || c.clientName)
          .filter(Boolean)
      : [];
    const fromEmps = employeePool.map((e) => e.clientName || e.companyName).filter(Boolean);
    const combined = Array.from(new Set([...fromProps, ...fromEmps]));
    return ['All Clients', ...combined];
  }, [clients, employeePool, activeCompanyId]);

  const locationOptions = useMemo(() => {
    const fromEmps = employeePool
      .map((e) => e.location || e.workLocation || e.joiningLocation || e.siteLocation || e.site)
      .filter(Boolean);
    const combined = Array.from(new Set(fromEmps));
    return ['All Locations', ...combined];
  }, [employeePool]);

  const departmentOptions = useMemo(() => {
    const fromProps = Array.isArray(departments)
      ? departments.map((d) => d.name || d).filter(Boolean)
      : [];
    const fromEmps = employeePool.map((e) => e.department).filter(Boolean);
    const combined = Array.from(new Set([...fromProps, ...fromEmps]));
    return ['All Departments', ...combined];
  }, [departments, employeePool]);

  const designationOptions = useMemo(() => {
    const fromProps = Array.isArray(designations)
      ? designations.map((d) => d.name || d).filter(Boolean)
      : [];
    const fromEmps = employeePool.map((e) => e.designation).filter(Boolean);
    const combined = Array.from(new Set([...fromProps, ...fromEmps]));
    return ['All Designations', ...combined];
  }, [designations, employeePool]);

  // Dynamic Filters State
  const [selectedClient, setSelectedClient] = useState('All Clients');
  const [selectedLocation, setSelectedLocation] = useState('All Locations');
  const [selectedDepartment, setSelectedDepartment] = useState('All Departments');
  const [selectedDesignation, setSelectedDesignation] = useState('All Designations');
  const [selectedEmployee, setSelectedEmployee] = useState('All Employees');

  // Active Period state (defaults dynamically to selectedMonth or current month)
  const [periodDate, setPeriodDate] = useState(() => {
    if (selectedMonth && /^\d{4}-\d{2}$/.test(selectedMonth)) {
      const [y, m] = selectedMonth.split('-');
      return new Date(parseInt(y, 10), parseInt(m, 10) - 1, 1);
    }
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

  const activeMonthCode = useMemo(() => toMonthCode(periodDate), [periodDate]);

  const formattedPeriod = useMemo(() => {
    const month = MONTH_NAMES[periodDate.getMonth()];
    const year = periodDate.getFullYear();
    return `${month}-${year}`;
  }, [periodDate]);

  const isSelectedPeriodClosed = useMemo(() => {
    if (!Array.isArray(periods)) return false;
    const match = periods.find((p) => p.monthCode === activeMonthCode);
    return match?.status === 'Closed';
  }, [periods, activeMonthCode]);

  const handlePrevPeriod = () => {
    setPeriodDate((prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1));
  };

  const handleNextPeriod = () => {
    setPeriodDate((prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1));
  };

  // Gratuity Parameters
  const [minYears, setMinYears] = useState(1);
  const [payableDays, setPayableDays] = useState(15);
  const [monthDays, setMonthDays] = useState(30);
  const [exitEmployeesOnly, setExitEmployeesOnly] = useState(true);

  // Salary Components
  const [components, setComponents] = useState({
    basicSalary: true,
    dearnessAllowance: false,
    houseRentAllowance: false,
    conveyanceAllowance: false,
    specialAllowance: false,
    otherAllowance: false
  });

  const handleToggleComponent = (key) => {
    setComponents((prev) => ({
      ...prev,
      [key]: !prev[key]
    }));
  };

  // Year Rounding ('roundUp' or 'roundDown')
  const [yearRounding, setYearRounding] = useState('roundDown');

  // Validation state
  const isMonthDaysValid =
    monthDays !== '' && payableDays !== ''
      ? Number(monthDays) > Number(payableDays)
      : true;
  const hasSelectedComponent = Object.values(components).some(Boolean);

  // Narrow Employee select options dynamically by chosen Client/Location/Department/Designation
  const filteredEmployeeOptions = useMemo(() => {
    return employeePool.filter((e) => {
      if (selectedClient !== 'All Clients' && (e.clientName || e.companyName) !== selectedClient) {
        return false;
      }
      if (
        selectedLocation !== 'All Locations' &&
        (e.location || e.workLocation || e.joiningLocation || e.siteLocation || e.site) !== selectedLocation
      ) {
        return false;
      }
      if (selectedDepartment !== 'All Departments' && e.department !== selectedDepartment) {
        return false;
      }
      if (selectedDesignation !== 'All Designations' && e.designation !== selectedDesignation) {
        return false;
      }
      return true;
    });
  }, [employeePool, selectedClient, selectedLocation, selectedDepartment, selectedDesignation]);

  // Summary Rows & Async States (company-isolated from MongoDB)
  const [batchesList, setBatchesList] = useState([]);
  const [summaryRows, setSummaryRows] = useState([]);
  const [savedBatchMeta, setSavedBatchMeta] = useState(null);
  const [isLoadingBatches, setIsLoadingBatches] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false);

  const loadCompanyBatches = useCallback(async () => {
    if (!activeCompanyId) {
      setBatchesList([]);
      setSummaryRows([]);
      setSavedBatchMeta(null);
      setIsLoadingBatches(false);
      return;
    }
    setIsLoadingBatches(true);
    try {
      const batches = await payrollService.getGratuityBatches(activeCompanyId);
      setBatchesList(Array.isArray(batches) ? batches : []);
    } catch {
      setBatchesList([]);
    } finally {
      setIsLoadingBatches(false);
    }
  }, [activeCompanyId]);

  useEffect(() => {
    setSelectedClient('All Clients');
    setSelectedLocation('All Locations');
    setSelectedDepartment('All Departments');
    setSelectedDesignation('All Designations');
    setSelectedEmployee('All Employees');
    setBatchesList([]);
    setSummaryRows([]);
    setSavedBatchMeta(null);
    setIsDeleteConfirmOpen(false);
    loadCompanyBatches();
  }, [activeCompanyId, loadCompanyBatches]);

  // Sync summary table with persisted batch matching the Active Period when switching periods
  useEffect(() => {
    const matched = batchesList.find((b) => b.monthCode === activeMonthCode);
    if (matched) {
      setSummaryRows(Array.isArray(matched.records) ? matched.records : []);
      setSavedBatchMeta(matched);
    } else {
      setSummaryRows([]);
      setSavedBatchMeta(null);
    }
  }, [batchesList, activeMonthCode]);

  // Generate Summary Handler (100% Backend Dynamic Calculation via MongoDB)
  const handleGenerateSummary = async () => {
    if (isGenerating) return;
    if (!activeCompanyId) {
      onNotify?.('Please select an active company first.', 'error');
      return;
    }
    if (!isMonthDaysValid) {
      onNotify?.('Invalid request. Month days should be more than Payable days.', 'error');
      return;
    }
    if (!hasSelectedComponent) {
      onNotify?.('Please select at least one salary component to calculate gratuity.', 'error');
      return;
    }

    setIsGenerating(true);
    try {
      const res = await payrollService.generateGratuitySummary(activeCompanyId, {
        monthCode: activeMonthCode,
        client: selectedClient,
        location: selectedLocation,
        department: selectedDepartment,
        designation: selectedDesignation,
        employeeId: selectedEmployee,
        exitEmployeesOnly,
        minYears: Number(minYears || 1),
        payableDays: Number(payableDays || 15),
        monthDays: Number(monthDays || 30),
        yearRounding,
        components
      });

      const rows = Array.isArray(res?.records) ? res.records : [];
      setSummaryRows(rows);
      setSavedBatchMeta(null);
      if (rows.length === 0) {
        onNotify?.(`No eligible employees found for ${formattedPeriod}.`, 'info');
      } else {
        onNotify?.(`✓ Gratuity summary generated for ${rows.length} eligible employee(s) for ${formattedPeriod}.`, 'success');
      }
    } catch (err) {
      onNotify?.(err?.message || 'Failed to generate gratuity summary.', 'error');
    } finally {
      setIsGenerating(false);
    }
  };

  // Delete / Reset Summary Handler
  const handleConfirmDelete = async () => {
    if (isDeleting) return;
    setIsDeleting(true);
    try {
      if (savedBatchMeta && (savedBatchMeta._id || savedBatchMeta.id)) {
        const batchId = savedBatchMeta._id || savedBatchMeta.id;
        await payrollService.deleteGratuityBatch(activeCompanyId, batchId);
        setBatchesList((prev) =>
          prev.filter((b) => (b._id || b.id) !== batchId)
        );
        setSavedBatchMeta(null);
        setSummaryRows([]);
        onNotify?.(`Gratuity batch for ${formattedPeriod} removed from database.`, 'info');
        await onRefreshData?.();
      } else {
        setSummaryRows([]);
        onNotify?.('Gratuity preview cleared.', 'info');
      }
      setIsDeleteConfirmOpen(false);
    } catch (err) {
      onNotify?.(err?.message || 'Failed to delete gratuity batch.', 'error');
    } finally {
      setIsDeleting(false);
    }
  };

  // Process Gratuity (persisted in MongoDB per companyId and synced into Payroll)
  const handleProcess = async () => {
    if (isProcessing) return;
    if (!activeCompanyId) {
      onNotify?.('Please select an active company first.', 'error');
      return;
    }
    if (isSelectedPeriodClosed) {
      onNotify?.(`Period ${formattedPeriod} is Closed. Reopen it in Periods before processing gratuity.`, 'error');
      return;
    }
    if (summaryRows.length === 0) {
      onNotify?.('No gratuity records to process. Click Generate Summary first.', 'error');
      return;
    }

    setIsProcessing(true);
    try {
      const res = await payrollService.saveGratuityBatch(activeCompanyId, {
        period: formattedPeriod,
        monthCode: activeMonthCode,
        client: selectedClient,
        location: selectedLocation,
        department: selectedDepartment,
        designation: selectedDesignation,
        employeeId: selectedEmployee,
        minYears: Number(minYears || 1),
        payableDays: Number(payableDays || 15),
        monthDays: Number(monthDays || 30),
        exitEmployeesOnly,
        yearRounding,
        components,
        records: summaryRows
      });
      const saved = res?.batch || res;
      if (saved) {
        setSavedBatchMeta(saved);
        setBatchesList((prev) => [saved, ...prev.filter((b) => (b._id || b.id) !== (saved._id || saved.id))]);
      }
      onNotify?.(
        res?.message || `✓ Gratuity processed successfully for ${summaryRows.length} employee(s) for period ${formattedPeriod}!`,
        'success'
      );
      await onRefreshData?.();
    } catch (err) {
      onNotify?.(err?.message || 'Failed to save gratuity batch.', 'error');
    } finally {
      setIsProcessing(false);
    }
  };

  // Download Summary (CSV)
  const handleDownload = () => {
    if (summaryRows.length === 0) {
      onNotify?.('No gratuity records to download.', 'info');
      return;
    }

    const headers = ['SN', 'EMPLOYEE NAME', 'BASE SALARY', 'YEARS IN SERVICE', 'GRATUITY AMOUNT'];
    const rows = summaryRows.map((r) => [
      r.sn,
      `"${r.employeeName} (${r.eCode})"`,
      Number(r.baseSalary || 0).toFixed(2),
      r.yearsInService,
      Number(r.gratuityAmount || 0).toFixed(2)
    ]);

    const csvContent =
      'data:text/csv;charset=utf-8,' +
      [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Gratuity_Summary_${formattedPeriod}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    onNotify?.(`✓ Gratuity summary downloaded (${formattedPeriod}).`, 'info');
  };

  // Calculated Metrics for Summary Header
  const totalPayable = useMemo(() => {
    return summaryRows.reduce((acc, row) => acc + (Number(row.gratuityAmount) || 0), 0);
  }, [summaryRows]);

  const eligibleCount = summaryRows.length;

  return (
    <div className={styles.container}>
      <div className={styles.formSection}>
        {/* ROW 1: NovaSpark HRMS Filters (Client, Location, Department, Designation) */}
        <div className={styles.gridRow4}>
          <div className={styles.fieldGroup}>
            <label className={styles.fieldLabel}>Client</label>
            <select
              className={styles.selectInput}
              value={selectedClient}
              onChange={(e) => setSelectedClient(e.target.value)}
            >
              {clientOptions.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className={styles.fieldGroup}>
            <label className={styles.fieldLabel}>Location</label>
            <select
              className={styles.selectInput}
              value={selectedLocation}
              onChange={(e) => setSelectedLocation(e.target.value)}
            >
              {locationOptions.map((loc) => (
                <option key={loc} value={loc}>
                  {loc}
                </option>
              ))}
            </select>
          </div>

          <div className={styles.fieldGroup}>
            <label className={styles.fieldLabel}>Department</label>
            <select
              className={styles.selectInput}
              value={selectedDepartment}
              onChange={(e) => setSelectedDepartment(e.target.value)}
            >
              {departmentOptions.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          <div className={styles.fieldGroup}>
            <label className={styles.fieldLabel}>Designation</label>
            <select
              className={styles.selectInput}
              value={selectedDesignation}
              onChange={(e) => setSelectedDesignation(e.target.value)}
            >
              {designationOptions.map((desig) => (
                <option key={desig} value={desig}>
                  {desig}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* ROW 2: Active Period & Employee */}
        <div className={styles.gridRow2}>
          <div className={styles.fieldGroup}>
            <label className={styles.fieldLabel}>Active Period</label>
            <div className={styles.periodStepper}>
              <button
                type="button"
                className={styles.stepperBtn}
                onClick={handlePrevPeriod}
                title="Previous Month"
              >
                <ChevronLeft size={16} />
              </button>
              <div className={styles.periodDisplay}>{formattedPeriod}</div>
              <button
                type="button"
                className={styles.stepperBtn}
                onClick={handleNextPeriod}
                title="Next Month"
              >
                <ChevronRight size={16} />
              </button>
            </div>
          </div>

          <div className={styles.fieldGroup}>
            <label className={styles.fieldLabel}>Employee</label>
            <select
              className={styles.selectInput}
              value={selectedEmployee}
              onChange={(e) => setSelectedEmployee(e.target.value)}
            >
              <option value="All Employees">All Employees</option>
              {filteredEmployeeOptions.map((emp) => {
                const val = emp.employeeId || emp.employeeCode || emp.code || emp._id || emp.id;
                const code = emp.employeeId || emp.employeeCode || emp.code || val;
                return (
                  <option key={val} value={val}>
                    {code} — {emp.name || emp.employeeName}
                  </option>
                );
              })}
            </select>
          </div>
        </div>

        {/* ROW 3: Parameters (Min. Yrs, Payable Days, Month Days, Exit Employees Only) */}
        <div className={styles.paramsRow}>
          <div className={`${styles.fieldGroup} ${styles.paramBoxSmall}`}>
            <label className={styles.fieldLabel}>Min. Yrs.</label>
            <input
              type="number"
              min="1"
              max="50"
              className={`${styles.textInput} ${styles.paramInput}`}
              value={minYears}
              onChange={(e) => setMinYears(e.target.value === '' ? '' : Number(e.target.value))}
              onBlur={() => {
                if (minYears === '') setMinYears(1);
              }}
            />
          </div>

          <div className={`${styles.fieldGroup} ${styles.paramBoxSmall}`}>
            <label className={styles.fieldLabel}>Payable Days</label>
            <input
              type="number"
              min="1"
              max="31"
              className={`${styles.textInput} ${styles.paramInput}`}
              value={payableDays}
              onChange={(e) => setPayableDays(e.target.value === '' ? '' : Number(e.target.value))}
              onBlur={() => {
                if (payableDays === '') setPayableDays(15);
              }}
            />
          </div>

          <div className={`${styles.fieldGroup} ${styles.paramBoxSmall}`}>
            <label className={styles.fieldLabel}>Month Days</label>
            <input
              type="number"
              min="1"
              max="31"
              className={`${styles.textInput} ${styles.paramInput}`}
              value={monthDays}
              onChange={(e) => setMonthDays(e.target.value === '' ? '' : Number(e.target.value))}
              onBlur={() => {
                if (monthDays === '') setMonthDays(30);
              }}
            />
          </div>

          <div className={styles.exitToggleBox}>
            <label className={styles.componentRow} style={{ margin: 0 }}>
              <span className={styles.switch}>
                <input
                  type="checkbox"
                  checked={exitEmployeesOnly}
                  onChange={(e) => setExitEmployeesOnly(e.target.checked)}
                />
                <span className={styles.slider}></span>
              </span>
              <span className={styles.fieldLabel} style={{ cursor: 'pointer', margin: 0 }}>
                Exit Employees Only{' '}
                <span
                  className={styles.infoIcon}
                  title="Only include employees who have exited / resigned / separated"
                >
                  i
                </span>
              </span>
            </label>
          </div>
        </div>

        {/* ROW 4: Salary Components & Year Rounding Side-by-Side */}
        <div className={styles.componentsAndRoundingRow}>
          {/* Salary Components */}
          <div className={styles.sectionBoxWrapper}>
            <label className={styles.fieldLabel}>Salary Components</label>
            <div className={styles.componentsBox}>
              <label className={styles.componentRow}>
                <span className={styles.switch}>
                  <input
                    type="checkbox"
                    checked={components.basicSalary}
                    onChange={() => handleToggleComponent('basicSalary')}
                  />
                  <span className={styles.slider}></span>
                </span>
                <span className={styles.componentText}>Basic Salary</span>
              </label>

              <label className={styles.componentRow}>
                <span className={styles.switch}>
                  <input
                    type="checkbox"
                    checked={components.dearnessAllowance}
                    onChange={() => handleToggleComponent('dearnessAllowance')}
                  />
                  <span className={styles.slider}></span>
                </span>
                <span className={styles.componentText}>Dearness Allowance</span>
              </label>

              <label className={styles.componentRow}>
                <span className={styles.switch}>
                  <input
                    type="checkbox"
                    checked={components.houseRentAllowance}
                    onChange={() => handleToggleComponent('houseRentAllowance')}
                  />
                  <span className={styles.slider}></span>
                </span>
                <span className={styles.componentText}>House Rent Allowance</span>
              </label>

              <label className={styles.componentRow}>
                <span className={styles.switch}>
                  <input
                    type="checkbox"
                    checked={components.conveyanceAllowance}
                    onChange={() => handleToggleComponent('conveyanceAllowance')}
                  />
                  <span className={styles.slider}></span>
                </span>
                <span className={styles.componentText}>Conveyance Allowance</span>
              </label>

              <label className={styles.componentRow}>
                <span className={styles.switch}>
                  <input
                    type="checkbox"
                    checked={components.specialAllowance}
                    onChange={() => handleToggleComponent('specialAllowance')}
                  />
                  <span className={styles.slider}></span>
                </span>
                <span className={styles.componentText}>Special Allowance</span>
              </label>

              <label className={styles.componentRow}>
                <span className={styles.switch}>
                  <input
                    type="checkbox"
                    checked={components.otherAllowance}
                    onChange={() => handleToggleComponent('otherAllowance')}
                  />
                  <span className={styles.slider}></span>
                </span>
                <span className={styles.componentText}>Other Allowance</span>
              </label>
            </div>
          </div>

          {/* Year Rounding */}
          <div className={styles.sectionBoxWrapper}>
            <label className={styles.fieldLabel}>Year Rounding</label>
            <div className={styles.roundingBox}>
              <label className={styles.radioRow}>
                <input
                  type="radio"
                  name="gratuityYearRounding"
                  value="roundUp"
                  checked={yearRounding === 'roundUp'}
                  onChange={() => setYearRounding('roundUp')}
                />
                <span>Round Up</span>
                <span
                  className={styles.infoIcon}
                  title="If service is 6 months or more, round up to the next year (e.g. 5 yrs 7 mos = 6 yrs)"
                >
                  i
                </span>
              </label>

              <label className={styles.radioRow}>
                <input
                  type="radio"
                  name="gratuityYearRounding"
                  value="roundDown"
                  checked={yearRounding === 'roundDown'}
                  onChange={() => setYearRounding('roundDown')}
                />
                <span>Round Down</span>
                <span
                  className={styles.infoIcon}
                  title="Round down to completed years only (e.g. 5 yrs 7 mos = 5 yrs)"
                >
                  i
                </span>
              </label>
            </div>
          </div>
        </div>

        {/* ROW 5: Generate Summary (Left) & Delete (Right) */}
        <div className={styles.actionRow}>
          <div className={styles.actionLeft}>
            <button
              type="button"
              className={styles.btnGenerate}
              onClick={handleGenerateSummary}
              disabled={isGenerating}
            >
              {isGenerating ? (
                <Loader2 size={16} style={{ animation: 'spin 1s linear infinite' }} />
              ) : (
                <CheckCircle2 size={16} />
              )}
              <span>{isGenerating ? 'Calculating...' : 'Generate Summary'}</span>
            </button>

            {!isMonthDaysValid && (
              <span className={styles.validationMsgError}>
                Invalid request. Month days should be more than Payable days.
              </span>
            )}
            {isMonthDaysValid && !hasSelectedComponent && (
              <span className={styles.validationMsgError}>
                Select at least one salary component.
              </span>
            )}
          </div>

          <button
            type="button"
            className={styles.btnDelete}
            onClick={() => {
              if (summaryRows.length === 0 && !savedBatchMeta) {
                onNotify?.('No gratuity summary or saved batch to delete for this period.', 'info');
                return;
              }
              setIsDeleteConfirmOpen(true);
            }}
            disabled={isDeleting || (summaryRows.length === 0 && !savedBatchMeta)}
          >
            <Trash2 size={16} />
            <span>Delete</span>
          </button>
        </div>
      </div>

      {/* Gratuity Summary Card Section */}
      <div className={styles.summaryCard}>
        <div className={styles.summaryHeader}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <h3 className={styles.summaryTitle}>Gratuity Summary</h3>
            {savedBatchMeta && (
              <span
                style={{
                  fontSize: '11px',
                  fontWeight: 600,
                  padding: '3px 9px',
                  borderRadius: '999px',
                  background: '#dcfce7',
                  color: '#166534'
                }}
              >
                Processed ({formattedPeriod})
              </span>
            )}
            {isSelectedPeriodClosed && (
              <span
                style={{
                  fontSize: '11px',
                  fontWeight: 600,
                  padding: '3px 9px',
                  borderRadius: '999px',
                  background: '#fee2e2',
                  color: '#991b1b'
                }}
              >
                Period Closed
              </span>
            )}
          </div>

          <div className={styles.summaryBadges}>
            <div className={styles.badgeItem}>
              <span>Eligible Employees:</span>
              <span className={styles.pillGreen}>{eligibleCount}</span>
            </div>

            <div className={styles.badgeItem}>
              <span>Total Payable:</span>
              <span className={styles.pillCyan}>
                ₹{Number(totalPayable || 0).toLocaleString('en-IN', {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2
                })}
              </span>
            </div>
          </div>
        </div>

        <div className={styles.tableWrapper}>
          <table className={styles.gratuityTable}>
            <thead>
              <tr>
                <th style={{ width: '60px' }}>SN</th>
                <th>EMPLOYEE NAME</th>
                <th style={{ width: '180px', textAlign: 'right' }}>BASE SALARY</th>
                <th style={{ width: '180px', textAlign: 'right' }}>YEARS IN SERVICE</th>
                <th style={{ width: '180px', textAlign: 'right' }}>GRATUITY AMOUNT</th>
              </tr>
            </thead>
            <tbody>
              {isLoadingBatches || isGenerating ? (
                <tr>
                  <td colSpan="5" className={styles.emptyRow}>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', color: '#64748b' }}>
                      <Loader2 size={18} style={{ animation: 'spin 1s linear infinite' }} />
                      <span>{isGenerating ? 'Calculating gratuity from live records...' : 'Loading gratuity records...'}</span>
                    </div>
                  </td>
                </tr>
              ) : summaryRows.length === 0 ? (
                <tr>
                  <td colSpan="5" className={styles.emptyRow}>
                    No eligible employees found.
                  </td>
                </tr>
              ) : (
                summaryRows.map((row) => (
                  <tr key={`${row.sn}-${row.employeeId || row.eCode}`}>
                    <td>{row.sn}</td>
                    <td>
                      <strong>{row.employeeName}</strong>
                      <span style={{ fontSize: '11px', color: '#64748b', marginLeft: '6px' }}>
                        ({row.eCode})
                      </span>
                    </td>
                    <td className={row.baseSalary ? styles.numCol : ''}>
                      {Number(row.baseSalary).toLocaleString('en-IN', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2
                      })}
                    </td>
                    <td className={styles.numCol}>{row.yearsInService}</td>
                    <td className={row.gratuityAmount ? styles.numCol : ''}>
                      {Number(row.gratuityAmount).toLocaleString('en-IN', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2
                      })}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className={styles.summaryFooter} style={{ flexWrap: 'wrap', gap: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <button
              type="button"
              className={styles.btnProcess}
              onClick={handleProcess}
              disabled={isProcessing || isGenerating || summaryRows.length === 0 || isSelectedPeriodClosed}
            >
              {isProcessing ? (
                <Loader2 size={16} style={{ animation: 'spin 1s linear infinite' }} />
              ) : (
                <Check size={16} />
              )}
              <span>{isProcessing ? 'Processing...' : 'Process'}</span>
            </button>

            {summaryRows.length > 0 && (
              <button
                type="button"
                className={styles.btnDownload}
                onClick={handleDownload}
              >
                <Download size={16} />
                <span>Download</span>
              </button>
            )}
          </div>

          <span style={{ fontSize: '11.5px', color: '#64748b', marginLeft: 'auto' }}>
            Note: Processing gratuity finalizes payouts into payroll for {formattedPeriod} and replaces manually entered variable gratuity.
          </span>
        </div>
      </div>

      {/* Delete Confirmation Modal */}
      {isDeleteConfirmOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.45)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000
          }}
          onClick={() => !isDeleting && setIsDeleteConfirmOpen(false)}
        >
          <div
            style={{
              background: '#fff',
              borderRadius: '10px',
              width: '100%',
              maxWidth: '420px',
              boxShadow: '0 20px 25px -5px rgba(0,0,0,0.15)',
              overflow: 'hidden'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '14px 18px',
                borderBottom: '1px solid #e2e8f0'
              }}
            >
              <strong style={{ fontSize: '15px', color: '#0f172a' }}>Delete Gratuity Summary</strong>
              <button
                type="button"
                onClick={() => !isDeleting && setIsDeleteConfirmOpen(false)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b' }}
              >
                <X size={18} />
              </button>
            </div>
            <div style={{ padding: '18px', fontSize: '13.5px', color: '#334155', lineHeight: 1.5 }}>
              {savedBatchMeta
                ? `Are you sure you want to delete the processed gratuity batch for ${formattedPeriod}? This will also remove its gratuity entries from any open payroll run for this month.`
                : `Are you sure you want to clear the generated gratuity preview for ${formattedPeriod}?`}
            </div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'flex-end',
                gap: '10px',
                padding: '12px 18px',
                background: '#f8fafc',
                borderTop: '1px solid #e2e8f0'
              }}
            >
              <button
                type="button"
                onClick={() => setIsDeleteConfirmOpen(false)}
                disabled={isDeleting}
                style={{
                  padding: '7px 14px',
                  borderRadius: '6px',
                  border: '1px solid #cbd5e1',
                  background: '#fff',
                  color: '#334155',
                  fontSize: '13px',
                  cursor: 'pointer'
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={isDeleting}
                style={{
                  padding: '7px 14px',
                  borderRadius: '6px',
                  border: 'none',
                  background: '#ef4444',
                  color: '#fff',
                  fontSize: '13px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px'
                }}
              >
                {isDeleting && <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} />}
                <span>{isDeleting ? 'Deleting...' : 'Delete'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

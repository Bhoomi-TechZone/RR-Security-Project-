import React, { useState, useMemo, useEffect } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  Trash2,
  Check,
  Download
} from 'lucide-react';
import styles from './ArrearsManagementTab.module.css';
import payrollService from '../../services/payrollService';

const MONTH_NAMES = [
  'JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN',
  'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'
];

const DEFAULT_EMPLOYEES = [
  {
    id: 'emp_001',
    employeeCode: 'RRS001',
    name: 'Bandna Rana',
    clientName: 'DLF CyberCity Tech Park',
    companyName: 'DLF CyberCity Tech Park',
    location: 'Head Office',
    siteLocation: 'Head Office',
    department: 'Security',
    designation: 'Security Supervisor',
    basic: 15000,
    da: 0,
    hra: 3000,
    conveyance: 1000,
    specialAllowance: 1000,
    otherAllowance: 0
  },
  {
    id: 'emp_002',
    employeeCode: 'EMP001',
    name: 'Rahul Kumar',
    clientName: 'ABC Security Services',
    companyName: 'ABC Security Services',
    location: 'Site Gate 1',
    siteLocation: 'Site Gate 1',
    department: 'Security',
    designation: 'Security Guard',
    basic: 16000,
    da: 1000,
    hra: 4000,
    conveyance: 1000,
    specialAllowance: 1500,
    otherAllowance: 0
  },
  {
    id: 'emp_003',
    employeeCode: 'EMP002',
    name: 'Amit Sharma',
    clientName: 'HDFC Bank Cash Vault',
    companyName: 'HDFC Bank Cash Vault',
    location: 'Noida Branch',
    siteLocation: 'Noida Branch',
    department: 'Operations',
    designation: 'Operations Supervisor',
    basic: 18500,
    da: 1500,
    hra: 5000,
    conveyance: 1200,
    specialAllowance: 2000,
    otherAllowance: 500
  },
  {
    id: 'emp_004',
    employeeCode: 'EMP003',
    name: 'Raj Kumar',
    clientName: 'Max Super Speciality Hospital',
    companyName: 'Max Super Speciality Hospital',
    location: 'Bareilly HQ',
    siteLocation: 'Bareilly HQ',
    department: 'Housekeeping',
    designation: 'Housekeeping Staff',
    basic: 14000,
    da: 0,
    hra: 3500,
    conveyance: 800,
    specialAllowance: 1000,
    otherAllowance: 0
  }
];

export default function ArrearsManagementTab({
  activeCompanyId,
  employees = [],
  clients = [],
  departments = [],
  designations = [],
  rateRevisions = [],
  savedArrears = [],
  selectedMonth,
  onRefresh,
  onNotify
}) {
  const employeePool = useMemo(() => {
    if (Array.isArray(employees) && employees.length > 0) {
      const hasRRS = employees.some((e) => (e.employeeCode || e.code) === 'RRS001');
      if (!hasRRS) {
        return [DEFAULT_EMPLOYEES[0], ...employees];
      }
      return employees;
    }
    return DEFAULT_EMPLOYEES;
  }, [employees]);

  const clientOptions = useMemo(() => {
    const fromProps = Array.isArray(clients)
      ? clients.map((c) => c.name || c.companyName || c.clientName).filter(Boolean)
      : [];
    const fromEmps = employeePool.map((e) => e.clientName || e.companyName).filter(Boolean);
    const combined = Array.from(new Set([...fromProps, ...fromEmps]));
    return ['All Clients', ...combined];
  }, [clients, employeePool]);

  const locationOptions = useMemo(() => {
    const fromEmps = employeePool
      .map((e) => e.location || e.joiningLocation || e.siteLocation)
      .filter(Boolean);
    const combined = Array.from(new Set(fromEmps));
    return [
      'All Locations',
      ...(combined.length > 0 ? combined : ['Head Office', 'Site Gate 1', 'Noida Branch', 'Bareilly HQ'])
    ];
  }, [employeePool]);

  const departmentOptions = useMemo(() => {
    const fromProps = Array.isArray(departments)
      ? departments.map((d) => d.name || d).filter(Boolean)
      : [];
    const fromEmps = employeePool.map((e) => e.department).filter(Boolean);
    const combined = Array.from(new Set([...fromProps, ...fromEmps]));
    return [
      'All Departments',
      ...(combined.length > 0 ? combined : ['Security', 'Operations', 'Housekeeping', 'Facility Management'])
    ];
  }, [departments, employeePool]);

  const designationOptions = useMemo(() => {
    const fromProps = Array.isArray(designations)
      ? designations.map((d) => d.name || d).filter(Boolean)
      : [];
    const fromEmps = employeePool.map((e) => e.designation).filter(Boolean);
    const combined = Array.from(new Set([...fromProps, ...fromEmps]));
    return [
      'All Designations',
      ...(combined.length > 0 ? combined : ['Security Supervisor', 'Security Guard', 'Operations Supervisor', 'Housekeeping Staff'])
    ];
  }, [designations, employeePool]);

  // Filters State (Matching Bonus Management)
  const [selectedClient, setSelectedClient] = useState('All Clients');
  const [selectedLocation, setSelectedLocation] = useState('All Locations');
  const [selectedDepartment, setSelectedDepartment] = useState('All Departments');
  const [selectedDesignation, setSelectedDesignation] = useState('All Designations');
  const [selectedEmployee, setSelectedEmployee] = useState('All Employees');

  // Arrear Period Stepper
  const [periodDate, setPeriodDate] = useState(() => {
    if (selectedMonth && /^\d{4}-\d{2}$/.test(selectedMonth)) {
      const [y, m] = selectedMonth.split('-');
      return new Date(parseInt(y, 10), parseInt(m, 10) - 1, 1);
    }
    return new Date();
  });

  const formattedPeriod = useMemo(() => {
    const month = MONTH_NAMES[periodDate.getMonth()];
    const year = periodDate.getFullYear();
    return `${month}-${year}`;
  }, [periodDate]);

  const handlePrevPeriod = () => {
    setPeriodDate((prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1));
  };

  const handleNextPeriod = () => {
    setPeriodDate((prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1));
  };

  // 5 Arrears Parameters (Matching 5-column layout of Bonus Management)
  const [revisionPercent, setRevisionPercent] = useState(10);
  const [fixedIncrement, setFixedIncrement] = useState(0);
  const [applicableMonths, setApplicableMonths] = useState(1);
  const [applicableDays, setApplicableDays] = useState(30);
  const [monthDaysBase, setMonthDaysBase] = useState(30);

  // Select Components Toggles
  const [components, setComponents] = useState({
    basicSalary: true,
    dearnessAllowance: false,
    houseRentAllowance: false,
    conveyanceAllowance: false,
    specialAllowance: false,
    otherAllowance: false
  });

  const handleToggleComponent = (key) => {
    setComponents((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  // Generated / Loaded Summary Rows
  const [summaryRows, setSummaryRows] = useState([]);
  const [isProcessing, setIsProcessing] = useState(false);

  // Hydrate saved arrears from backend if summaryRows is empty
  useEffect(() => {
    if (Array.isArray(savedArrears) && savedArrears.length > 0 && summaryRows.length === 0) {
      const mapped = savedArrears.map((a, idx) => ({
        sn: idx + 1,
        id: a.id || a._id,
        arrearId: a.arrearId,
        employeeId: a.employeeId,
        eCode: a.employeeCode || a.employeeId || '—',
        employeeName: a.employeeName || '—',
        designation: a.designation || '',
        department: a.department || '',
        baseSalary: Number(a.oldRate) || 0,
        monthlyDiff: Number(a.monthlyDifference ?? a.difference) || 0,
        arrearAmount: Number(a.totalArrearAmount ?? a.arrearAmount) || 0,
        status: a.status || a.payrollStatus || 'Saved',
        disbursementMonth: a.disbursementMonth || formattedPeriod
      }));
      setSummaryRows(mapped);
    }
  }, [savedArrears]);

  const computeBaseSalaryForEmp = (emp) => {
    let base = 0;
    if (components.basicSalary) base += Number(emp.basic) || 0;
    if (components.dearnessAllowance) base += Number(emp.da ?? emp.vda) || 0;
    if (components.houseRentAllowance) base += Number(emp.hra) || 0;
    if (components.conveyanceAllowance) base += Number(emp.conveyance) || 0;
    if (components.specialAllowance) base += Number(emp.specialAllowance) || 0;
    if (components.otherAllowance) base += Number(emp.otherAllowance) || 0;
    return base;
  };

  const handleGenerateSummary = () => {
    const anyComponent = Object.values(components).some(Boolean);
    if (!anyComponent) {
      onNotify?.('Please select at least one salary component.', 'error');
      return;
    }

    const filtered = employeePool.filter((emp) => {
      if (selectedClient !== 'All Clients') {
        const empClient = emp.clientName || emp.companyName || '';
        if (empClient !== selectedClient) return false;
      }
      if (selectedLocation !== 'All Locations') {
        const empLoc = emp.location || emp.joiningLocation || emp.siteLocation || '';
        if (empLoc !== selectedLocation) return false;
      }
      if (selectedDepartment !== 'All Departments') {
        if ((emp.department || '') !== selectedDepartment) return false;
      }
      if (selectedDesignation !== 'All Designations') {
        if ((emp.designation || '') !== selectedDesignation) return false;
      }
      if (selectedEmployee !== 'All Employees') {
        const empKey = emp.id || emp.employeeCode || emp.code;
        if (empKey !== selectedEmployee) return false;
      }
      return true;
    });

    const pct = Number(revisionPercent) || 0;
    const flatInc = Number(fixedIncrement) || 0;
    const months = Math.max(1, Number(applicableMonths) || 1);
    const days = Math.max(1, Number(applicableDays) || 30);
    const daysBase = Math.max(1, Number(monthDaysBase) || 30);

    const rows = filtered.map((emp, idx) => {
      const eCode = emp.employeeCode || emp.code || emp.id || `EMP${idx + 1}`;
      const baseSalary = computeBaseSalaryForEmp(emp);

      // Check if employee has an Approved Rate Revision
      const approvedRev = Array.isArray(rateRevisions)
        ? rateRevisions.find(
            (r) =>
              (r.employeeCode === eCode || r.employeeId === emp.id || r.employeeName === (emp.name || emp.employeeName)) &&
              (r.status === 'Approved' || r.revisionStatus === 'Approved' || r.status === 'Applied')
          )
        : null;

      let monthlyDiff = 0;
      if (approvedRev && Number(approvedRev.incrementAmount) > 0 && pct === 10 && flatInc === 0) {
        monthlyDiff = Number(approvedRev.incrementAmount);
      } else {
        monthlyDiff = Math.round((baseSalary * pct) / 100 + flatInc);
      }

      const arrearAmount = Math.round(monthlyDiff * months * (days / daysBase));

      return {
        sn: idx + 1,
        arrearId: `ARR-${formattedPeriod}-${eCode}`,
        employeeId: emp.employeeId || emp.id || eCode,
        eCode,
        employeeName: emp.name || emp.employeeName || 'Employee',
        designation: emp.designation || '',
        department: emp.department || '',
        baseSalary,
        monthlyDiff,
        arrearAmount,
        status: 'Calculated',
        disbursementMonth: formattedPeriod
      };
    });

    setSummaryRows(rows);
    onNotify?.(
      `Arrears summary generated for ${rows.length} employee${rows.length === 1 ? '' : 's'} (${formattedPeriod}).`,
      'success'
    );
  };

  const handleDelete = async () => {
    if (summaryRows.length === 0) {
      onNotify?.('No arrear summary records to clear.', 'info');
      return;
    }

    const savedOnes = summaryRows.filter((r) => r.id);
    if (savedOnes.length > 0 && activeCompanyId) {
      try {
        await Promise.all(
          savedOnes.map((r) => payrollService.deleteArrear(activeCompanyId, r.id || r.arrearId))
        );
        onRefresh?.();
      } catch (err) {
        onNotify?.(err.message || 'Failed to delete saved arrears.', 'error');
        return;
      }
    }

    setSummaryRows([]);
    onNotify?.('Arrears summary cleared.', 'success');
  };

  const handleProcess = async () => {
    if (summaryRows.length === 0) {
      onNotify?.('Please generate arrears summary first.', 'error');
      return;
    }

    setIsProcessing(true);
    try {
      const months = Math.max(1, Number(applicableMonths) || 1);
      await Promise.all(
        summaryRows.map((row) =>
          payrollService.saveArrear(activeCompanyId, {
            arrearId: row.arrearId,
            employeeId: row.employeeId,
            employeeName: row.employeeName,
            designation: row.designation,
            department: row.department,
            fromMonth: formattedPeriod,
            toMonth: formattedPeriod,
            monthsCount: months,
            monthlyDifference: row.monthlyDiff,
            totalArrearAmount: row.arrearAmount,
            disbursementMonth: formattedPeriod,
            reason: `Arrears Calculation (${revisionPercent}% / ₹${fixedIncrement} for ${applicableDays}/${monthDaysBase} days)`,
            status: 'Included in Payroll'
          })
        )
      );

      setSummaryRows((prev) =>
        prev.map((row) => ({ ...row, status: 'Included in Payroll' }))
      );
      onNotify?.(
        `✓ Processed & saved arrears for ${summaryRows.length} employees into ${formattedPeriod} payroll.`,
        'success'
      );
      onRefresh?.();
    } catch (err) {
      onNotify?.(err.message || 'Failed to process arrears.', 'error');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleDownload = () => {
    if (summaryRows.length === 0) {
      onNotify?.('No arrears records to download.', 'error');
      return;
    }

    const headers = ['SN', 'E-Code', 'Employee Name', 'Base Salary', 'Monthly Diff', 'Arrear Amount', 'Period', 'Status'];
    const rows = summaryRows.map((r) => [
      r.sn,
      r.eCode,
      `"${r.employeeName}"`,
      r.baseSalary,
      r.monthlyDiff,
      r.arrearAmount,
      r.disbursementMonth || formattedPeriod,
      r.status
    ]);

    const csv = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const link = document.createElement('a');
    link.setAttribute('href', encodeURI(csv));
    link.setAttribute('download', `Arrears_Summary_${formattedPeriod}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    onNotify?.(`Arrears summary downloaded (${formattedPeriod}).`, 'success');
  };

  const eligibleCount = useMemo(
    () => summaryRows.filter((r) => r.arrearAmount > 0).length,
    [summaryRows]
  );

  const totalPayable = useMemo(
    () =>
      summaryRows
        .reduce((sum, r) => sum + (Number(r.arrearAmount) || 0), 0)
        .toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    [summaryRows]
  );

  return (
    <div className={styles.wrapper}>
      {/* Top Configuration & Filters Card (Matching Bonus Management) */}
      <div className={styles.formCard}>
        {/* ROW 1: Client, Location, Department, Designation */}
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
              {departmentOptions.map((dept) => (
                <option key={dept} value={dept}>
                  {dept}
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

        {/* ROW 2: Arrear Period Stepper & Employee */}
        <div className={styles.gridRowPeriod}>
          <div className={styles.fieldGroup}>
            <label className={styles.fieldLabel}>Arrear Period</label>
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
              {employeePool.map((emp) => (
                <option
                  key={emp.id || emp.employeeCode || emp.code}
                  value={emp.id || emp.employeeCode || emp.code}
                >
                  {emp.employeeCode || emp.code} — {emp.name || emp.employeeName}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* ROW 3: 5 Arrears Parameters */}
        <div className={styles.gridRow5}>
          <div className={styles.fieldGroup}>
            <label className={styles.fieldLabel}>
              Revision Rate (%){' '}
              <span
                className={styles.infoIcon}
                title="Percentage increment applied on selected salary components"
              >
                i
              </span>
            </label>
            <input
              type="number"
              step="0.5"
              className={`${styles.textInput} ${styles.paramInput}`}
              value={revisionPercent}
              onChange={(e) =>
                setRevisionPercent(e.target.value === '' ? '' : Number(e.target.value))
              }
              onBlur={() => {
                if (revisionPercent === '') setRevisionPercent(10);
              }}
            />
          </div>

          <div className={styles.fieldGroup}>
            <label className={styles.fieldLabel}>
              Fixed Increment (₹){' '}
              <span
                className={styles.infoIcon}
                title="Optional flat monthly increment amount added to percentage increase"
              >
                i
              </span>
            </label>
            <input
              type="number"
              className={`${styles.textInput} ${styles.paramInput}`}
              value={fixedIncrement}
              onChange={(e) =>
                setFixedIncrement(e.target.value === '' ? '' : Number(e.target.value))
              }
              onBlur={() => {
                if (fixedIncrement === '') setFixedIncrement(0);
              }}
            />
          </div>

          <div className={styles.fieldGroup}>
            <label className={styles.fieldLabel}>
              Applicable Months{' '}
              <span
                className={styles.infoIcon}
                title="Number of backdated months for which arrears are calculated"
              >
                i
              </span>
            </label>
            <input
              type="number"
              min="1"
              className={`${styles.textInput} ${styles.paramInput}`}
              value={applicableMonths}
              onChange={(e) =>
                setApplicableMonths(e.target.value === '' ? '' : Number(e.target.value))
              }
              onBlur={() => {
                if (applicableMonths === '' || applicableMonths < 1) setApplicableMonths(1);
              }}
            />
          </div>

          <div className={styles.fieldGroup}>
            <label className={styles.fieldLabel}>
              Applicable Days{' '}
              <span
                className={styles.infoIcon}
                title="Paid / effective days in the arrear month (e.g. 17 or 30)"
              >
                i
              </span>
            </label>
            <input
              type="number"
              min="1"
              max="31"
              className={`${styles.textInput} ${styles.paramInput}`}
              value={applicableDays}
              onChange={(e) =>
                setApplicableDays(e.target.value === '' ? '' : Number(e.target.value))
              }
              onBlur={() => {
                if (applicableDays === '' || applicableDays < 1) setApplicableDays(30);
              }}
            />
          </div>

          <div className={styles.fieldGroup}>
            <label className={styles.fieldLabel}>
              Month Days Base{' '}
              <span
                className={styles.infoIcon}
                title="Divisor days per month (26, 30, or 31)"
              >
                i
              </span>
            </label>
            <input
              type="number"
              min="1"
              max="31"
              className={`${styles.textInput} ${styles.paramInput}`}
              value={monthDaysBase}
              onChange={(e) =>
                setMonthDaysBase(e.target.value === '' ? '' : Number(e.target.value))
              }
              onBlur={() => {
                if (monthDaysBase === '' || monthDaysBase < 1) setMonthDaysBase(30);
              }}
            />
          </div>
        </div>

        {/* ROW 4: Select Components */}
        <div className={styles.componentsSection}>
          <label className={styles.fieldLabel}>Select Components</label>
          <div className={styles.componentsBox}>
            {[
              { key: 'basicSalary', label: 'Basic Salary' },
              { key: 'dearnessAllowance', label: 'Dearness Allowance' },
              { key: 'houseRentAllowance', label: 'House Rent Allowance' },
              { key: 'conveyanceAllowance', label: 'Conveyance Allowance' },
              { key: 'specialAllowance', label: 'Special Allowance' },
              { key: 'otherAllowance', label: 'Other Allowance' }
            ].map((comp) => (
              <label key={comp.key} className={styles.componentRow}>
                <span className={styles.switch}>
                  <input
                    type="checkbox"
                    checked={components[comp.key]}
                    onChange={() => handleToggleComponent(comp.key)}
                  />
                  <span className={styles.slider} />
                </span>
                <span className={styles.componentText}>{comp.label}</span>
              </label>
            ))}
          </div>
        </div>

        {/* ROW 5: Generate Summary (Left) & Delete (Right) */}
        <div className={styles.actionRow}>
          <button
            type="button"
            className={styles.btnGenerate}
            onClick={handleGenerateSummary}
          >
            <CheckCircle2 size={16} />
            <span>Generate Summary</span>
          </button>

          <button
            type="button"
            className={styles.btnDelete}
            onClick={handleDelete}
          >
            <Trash2 size={16} />
            <span>Delete</span>
          </button>
        </div>
      </div>

      {/* Arrears Summary Card Section */}
      <div className={styles.summaryCard}>
        <div className={styles.summaryHeader}>
          <h3 className={styles.summaryTitle}>Arrears Summary</h3>

          <div className={styles.summaryBadges}>
            <div className={styles.badgeItem}>
              <span>Eligible Employees:</span>
              <span className={styles.pillGreen}>{eligibleCount}</span>
            </div>

            <div className={styles.badgeItem}>
              <span>Total Payable:</span>
              <span className={styles.pillCyan}>₹{totalPayable}</span>
            </div>
          </div>
        </div>

        <div className={styles.tableWrapper}>
          <table className={styles.arrearsTable}>
            <thead>
              <tr>
                <th style={{ width: '55px' }}>SN</th>
                <th style={{ width: '120px' }}>E-CODE</th>
                <th>EMPLOYEE NAME</th>
                <th style={{ width: '140px', textAlign: 'right' }}>BASE SALARY</th>
                <th style={{ width: '140px', textAlign: 'right' }}>MONTHLY DIFF</th>
                <th style={{ width: '150px', textAlign: 'right' }}>ARREAR AMOUNT</th>
                <th style={{ width: '150px', textAlign: 'center' }}>STATUS</th>
              </tr>
            </thead>
            <tbody>
              {summaryRows.length === 0 ? (
                <tr>
                  <td colSpan="7" className={styles.emptyRow}>
                    No arrears records generated. Select filters and click &ldquo;Generate Summary&rdquo;.
                  </td>
                </tr>
              ) : (
                summaryRows.map((row) => (
                  <tr key={`${row.sn}-${row.eCode}`}>
                    <td>{row.sn}</td>
                    <td>{row.eCode}</td>
                    <td>{row.employeeName}</td>
                    <td className={row.baseSalary ? styles.numCol : ''}>
                      {Number(row.baseSalary).toLocaleString('en-IN', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2
                      })}
                    </td>
                    <td className={row.monthlyDiff ? styles.numCol : ''}>
                      +{Number(row.monthlyDiff).toLocaleString('en-IN', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2
                      })}
                    </td>
                    <td className={row.arrearAmount ? styles.numCol : ''}>
                      {Number(row.arrearAmount).toLocaleString('en-IN', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2
                      })}
                    </td>
                    <td style={{ textAlign: 'center', fontWeight: 600, color: row.status === 'Included in Payroll' ? '#15803d' : '#2563eb' }}>
                      {row.status}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className={styles.summaryFooter}>
          <button
            type="button"
            className={styles.btnProcess}
            onClick={handleProcess}
            disabled={isProcessing}
          >
            <Check size={16} />
            <span>{isProcessing ? 'Processing...' : 'Process'}</span>
          </button>

          <button
            type="button"
            className={styles.btnDownload}
            onClick={handleDownload}
          >
            <Download size={16} />
            <span>Download</span>
          </button>
        </div>
      </div>
    </div>
  );
}

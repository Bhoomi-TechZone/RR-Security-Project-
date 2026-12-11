import React, { useState, useMemo, useEffect } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  Trash2,
  Check,
  Download
} from 'lucide-react';
import styles from './RateRevisionManagementTab.module.css';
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

export default function RateRevisionManagementTab({
  activeCompanyId,
  employees = [],
  clients = [],
  departments = [],
  designations = [],
  savedRevisions = [],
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

  // Filters State
  const [selectedClient, setSelectedClient] = useState('All Clients');
  const [selectedLocation, setSelectedLocation] = useState('All Locations');
  const [selectedDepartment, setSelectedDepartment] = useState('All Departments');
  const [selectedDesignation, setSelectedDesignation] = useState('All Designations');
  const [selectedEmployee, setSelectedEmployee] = useState('All Employees');

  // Effective Period Stepper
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

  // 2 Rate Revision Parameters
  const [incrementPercent, setIncrementPercent] = useState(10);
  const [fixedIncrement, setFixedIncrement] = useState(0);
  const effectiveDate = useMemo(() => {
    const y = periodDate.getFullYear();
    const m = String(periodDate.getMonth() + 1).padStart(2, '0');
    return `${y}-${m}-01`;
  }, [periodDate]);

  // Select Components Toggles + Optional Component-Wise +₹ Increments
  const [components, setComponents] = useState({
    basicSalary: true,
    dearnessAllowance: false,
    houseRentAllowance: false,
    conveyanceAllowance: false,
    specialAllowance: false,
    otherAllowance: false
  });

  const [componentIncrements, setComponentIncrements] = useState({
    basicSalary: '',
    dearnessAllowance: '',
    houseRentAllowance: '',
    conveyanceAllowance: '',
    specialAllowance: '',
    otherAllowance: ''
  });

  const syncFixedFromComponents = (nextComps, nextIncs) => {
    const hasAnyCompInc = Object.keys(nextIncs).some(
      (k) => nextComps[k] && Number(nextIncs[k]) > 0
    );
    if (hasAnyCompInc) {
      const sum = Object.keys(nextIncs).reduce(
        (acc, k) => acc + (nextComps[k] ? Number(nextIncs[k]) || 0 : 0),
        0
      );
      setFixedIncrement(sum);
    }
  };

  const handleToggleComponent = (key) => {
    const nextComps = { ...components, [key]: !components[key] };
    setComponents(nextComps);
    if (!nextComps[key]) {
      const nextIncs = { ...componentIncrements, [key]: '' };
      setComponentIncrements(nextIncs);
      const hadOthers = Object.keys(nextIncs).some(
        (k) => nextComps[k] && Number(nextIncs[k]) > 0
      );
      if (hadOthers) {
        syncFixedFromComponents(nextComps, nextIncs);
      } else if (Number(componentIncrements[key]) > 0) {
        setFixedIncrement(0);
      }
    }
  };

  const handleComponentIncrementChange = (key, val) => {
    const nextIncs = { ...componentIncrements, [key]: val };
    setComponentIncrements(nextIncs);
    const sum = Object.keys(nextIncs).reduce(
      (acc, k) => acc + (components[k] ? Number(nextIncs[k]) || 0 : 0),
      0
    );
    setFixedIncrement(sum);
  };

  // Summary Rows
  const [summaryRows, setSummaryRows] = useState([]);
  const [isProcessing, setIsProcessing] = useState(false);

  // Hydrate saved revisions from backend
  useEffect(() => {
    if (Array.isArray(savedRevisions) && savedRevisions.length > 0 && summaryRows.length === 0) {
      const mapped = savedRevisions.map((r, idx) => {
        const prevGross = Number(r.previousGross ?? r.oldRate) || 0;
        const revGross = Number(r.revisedGross ?? r.newRate) || 0;
        const incAmt = Number(r.incrementAmount ?? (revGross - prevGross)) || 0;
        return {
          sn: idx + 1,
          id: r.id || r._id,
          revisionId: r.revisionId,
          employeeId: r.employeeId,
          eCode: r.employeeCode || r.employeeId || '—',
          employeeName: r.employeeName || '—',
          designation: r.designation || '',
          department: r.department || '',
          clientName: r.clientName || r.client || '',
          previousGross: prevGross,
          incrementAmount: incAmt,
          revisedGross: revGross,
          effectiveDate: r.effectiveDate || r.effectiveFrom || '—',
          reason: r.reason || 'Wage Revision',
          status: r.status || r.revisionStatus || 'Approved'
        };
      });
      setSummaryRows(mapped);
    }
  }, [savedRevisions]);

  const computeTotalGrossForEmp = (emp) => {
    const fullGross =
      Number(emp.grossSalary) ||
      (Number(emp.basic) || 0) +
        (Number(emp.da ?? emp.vda) || 0) +
        (Number(emp.hra) || 0) +
        (Number(emp.conveyance) || 0) +
        (Number(emp.specialAllowance) || 0) +
        (Number(emp.otherAllowance) || 0);
    return fullGross;
  };

  const computeSelectedBaseForEmp = (emp) => {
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

    const pct = Number(incrementPercent) || 0;
    const flatInc = Number(fixedIncrement) || 0;
    const compIncTotal = Object.keys(componentIncrements).reduce(
      (acc, k) => acc + (components[k] ? Number(componentIncrements[k]) || 0 : 0),
      0
    );

    const rows = filtered.map((emp, idx) => {
      const eCode = emp.employeeCode || emp.code || emp.id || `EMP${idx + 1}`;
      const previousGross = computeTotalGrossForEmp(emp);
      const selectedBase = computeSelectedBaseForEmp(emp);
      const effectiveFlat = compIncTotal > 0 ? compIncTotal : flatInc;
      const incrementAmount = Math.round((selectedBase * pct) / 100 + effectiveFlat);
      const revisedGross = previousGross + incrementAmount;

      const oldBasic = Number(emp.basic) || 0;
      const oldVda = Number(emp.vda ?? emp.da) || 0;
      const oldHra = Number(emp.hra) || 0;
      const oldConv = Number(emp.conveyance) || 0;
      const oldSpecial = Number(emp.specialAllowance) || 0;
      const oldOther = Number(emp.otherAllowance) || 0;

      const compVal = (key, oldVal) =>
        components[key]
          ? oldVal + Math.round((oldVal * pct) / 100) + (Number(componentIncrements[key]) || 0)
          : oldVal;

      const newBasic =
        compVal('basicSalary', oldBasic) +
        (compIncTotal === 0 && flatInc > 0 && components.basicSalary ? flatInc : 0);
      const newVda = compVal('dearnessAllowance', oldVda);
      const newHra = compVal('houseRentAllowance', oldHra);
      const newConv = compVal('conveyanceAllowance', oldConv);
      const newSpecial = compVal('specialAllowance', oldSpecial);
      const newOther =
        compVal('otherAllowance', oldOther) +
        (compIncTotal === 0 && flatInc > 0 && !components.basicSalary ? flatInc : 0);

      return {
        sn: idx + 1,
        revisionId: `REV-${formattedPeriod}-${eCode}`,
        employeeId: emp.employeeId || emp.id || eCode,
        eCode,
        employeeName: emp.name || emp.employeeName || 'Employee',
        designation: emp.designation || '',
        department: emp.department || '',
        clientName: emp.clientName || emp.companyName || '',
        previousGross,
        incrementAmount,
        revisedGross,
        componentBreakdown: {
          basic: newBasic,
          vda: newVda,
          hra: newHra,
          conveyance: newConv,
          specialAllowance: newSpecial,
          otherAllowance: newOther
        },
        effectiveDate,
        reason: 'Wage Revision',
        remarks: '',
        status: 'Pending Approval'
      };
    });

    setSummaryRows(rows);
    onNotify?.(
      `Rate revision summary generated for ${rows.length} employee${rows.length === 1 ? '' : 's'} (${formattedPeriod}).`,
      'success'
    );
  };

  const handleDelete = async () => {
    if (summaryRows.length === 0) {
      onNotify?.('No rate revision summary records to clear.', 'info');
      return;
    }

    const savedOnes = summaryRows.filter((r) => r.id);
    if (savedOnes.length > 0 && activeCompanyId) {
      try {
        await Promise.all(
          savedOnes.map((r) => payrollService.deleteRateRevision(activeCompanyId, r.id || r.revisionId))
        );
        onRefresh?.();
      } catch (err) {
        onNotify?.(err.message || 'Failed to delete saved rate revisions.', 'error');
        return;
      }
    }

    setSummaryRows([]);
    onNotify?.('Rate revision summary cleared.', 'success');
  };

  const handleProcess = async () => {
    if (summaryRows.length === 0) {
      onNotify?.('Please generate rate revision summary first.', 'error');
      return;
    }

    setIsProcessing(true);
    try {
      await Promise.all(
        summaryRows.map((row) =>
          payrollService.saveRateRevision(activeCompanyId, {
            revisionId: row.revisionId,
            employeeId: row.employeeId,
            employeeName: row.employeeName,
            designation: row.designation,
            department: row.department,
            clientName: row.clientName,
            previousGross: row.previousGross,
            revisedGross: row.revisedGross,
            incrementAmount: row.incrementAmount,
            incrementPercentage:
              row.previousGross > 0
                ? Number(((row.incrementAmount / row.previousGross) * 100).toFixed(2))
                : 0,
            effectiveDate: row.effectiveDate,
            reason: row.reason,
            remarks: row.remarks || '',
            componentBreakdown: row.componentBreakdown,
            status: row.status
          })
        )
      );

      onNotify?.(
        `✓ Processed & saved rate revisions for ${summaryRows.length} employees.`,
        'success'
      );
      onRefresh?.();
    } catch (err) {
      onNotify?.(err.message || 'Failed to process rate revisions.', 'error');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleRowStatusChange = async (rowIndex, newStatus) => {
    const targetRow = summaryRows[rowIndex];
    if (!targetRow) return;

    setSummaryRows((prev) =>
      prev.map((r, idx) => (idx === rowIndex ? { ...r, status: newStatus } : r))
    );

    if (targetRow.id && activeCompanyId) {
      try {
        await payrollService.saveRateRevision(activeCompanyId, {
          revisionId: targetRow.revisionId,
          employeeId: targetRow.employeeId,
          employeeName: targetRow.employeeName,
          designation: targetRow.designation,
          department: targetRow.department,
          clientName: targetRow.clientName,
          previousGross: targetRow.previousGross,
          revisedGross: targetRow.revisedGross,
          incrementAmount: targetRow.incrementAmount,
          incrementPercentage:
            targetRow.previousGross > 0
              ? Number(((targetRow.incrementAmount / targetRow.previousGross) * 100).toFixed(2))
              : 0,
          effectiveDate: targetRow.effectiveDate,
          reason: targetRow.reason,
          remarks: targetRow.remarks || '',
          componentBreakdown: targetRow.componentBreakdown,
          status: newStatus
        });
        onNotify?.(
          `✓ Status updated to ${newStatus} for ${targetRow.employeeName}.`,
          'success'
        );
        onRefresh?.();
      } catch (err) {
        onNotify?.(err.message || 'Failed to update status.', 'error');
      }
    }
  };

  const handleDownload = () => {
    if (summaryRows.length === 0) {
      onNotify?.('No rate revision records to download.', 'error');
      return;
    }

    const headers = [
      'SN',
      'E-Code',
      'Employee Name',
      'Previous Gross',
      'Increment',
      'Revised Gross',
      'Effective From',
      'Status'
    ];
    const rows = summaryRows.map((r) => [
      r.sn,
      r.eCode,
      `"${r.employeeName}"`,
      r.previousGross,
      r.incrementAmount,
      r.revisedGross,
      r.effectiveDate,
      r.status
    ]);

    const csv =
      'data:text/csv;charset=utf-8,' +
      [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const link = document.createElement('a');
    link.setAttribute('href', encodeURI(csv));
    link.setAttribute('download', `Rate_Revision_Summary_${formattedPeriod}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    onNotify?.(`Rate revision summary downloaded (${formattedPeriod}).`, 'success');
  };

  const revisedCount = useMemo(
    () => summaryRows.filter((r) => r.incrementAmount > 0).length,
    [summaryRows]
  );

  const totalMonthlyIncrement = useMemo(
    () =>
      summaryRows
        .reduce((sum, r) => sum + (Number(r.incrementAmount) || 0), 0)
        .toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    [summaryRows]
  );

  return (
    <div className={styles.wrapper}>
      {/* Top Configuration & Filters Card */}
      <div className={styles.formCard}>
        {/* ROW 1: Client, Location, Department, Designation, Employee */}
        <div className={styles.gridRow5}>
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

        {/* ROW 2: Revision Period Stepper + 3 Rate Revision Parameters */}
        <div className={styles.gridRowPeriodParams}>
          <div className={styles.fieldGroup}>
            <label className={styles.fieldLabel}>Revision Period</label>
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
            <label className={styles.fieldLabel}>
              Increment Rate (%){' '}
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
              value={incrementPercent}
              onChange={(e) =>
                setIncrementPercent(e.target.value === '' ? '' : Number(e.target.value))
              }
              onBlur={() => {
                if (incrementPercent === '') setIncrementPercent(10);
              }}
            />
          </div>

          <div className={styles.fieldGroup}>
            <label className={styles.fieldLabel}>
              Fixed Increment (₹){' '}
              <span
                className={styles.infoIcon}
                title="Flat monthly increment added on top of percentage increment"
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
        </div>

        {/* ROW 4: Select Components */}
        <div className={styles.componentsSection}>
          <label className={styles.fieldLabel}>Select Components</label>
          <div className={styles.componentsOuterRow}>
            <div className={styles.componentsBox}>
              {[
                { key: 'basicSalary', label: 'Basic Salary' },
                { key: 'dearnessAllowance', label: 'Dearness Allowance' },
                { key: 'houseRentAllowance', label: 'House Rent Allowance' },
                { key: 'conveyanceAllowance', label: 'Conveyance Allowance' },
                { key: 'specialAllowance', label: 'Special Allowance' },
                { key: 'otherAllowance', label: 'Other Allowance' }
              ].map((comp) => (
                <div key={comp.key} className={styles.componentRow}>
                  <label className={styles.componentToggleLabel}>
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
                </div>
              ))}
            </div>

            {Object.values(components).some(Boolean) && (
              <div className={styles.componentInputsCol}>
                {[
                  { key: 'basicSalary', label: 'Basic Salary' },
                  { key: 'dearnessAllowance', label: 'Dearness Allowance' },
                  { key: 'houseRentAllowance', label: 'House Rent Allowance' },
                  { key: 'conveyanceAllowance', label: 'Conveyance Allowance' },
                  { key: 'specialAllowance', label: 'Special Allowance' },
                  { key: 'otherAllowance', label: 'Other Allowance' }
                ].map((comp) => (
                  <div key={comp.key} className={styles.componentInputSlot}>
                    {components[comp.key] && (
                      <input
                        type="number"
                        min="0"
                        className={styles.componentIncInput}
                        placeholder="+₹ 0"
                        value={componentIncrements[comp.key]}
                        onChange={(e) => handleComponentIncrementChange(comp.key, e.target.value)}
                        title={`Fixed increment in ₹ for ${comp.label}`}
                      />
                    )}
                  </div>
                ))}
              </div>
            )}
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

      {/* Rate Revision Summary Card Section */}
      <div className={styles.summaryCard}>
        <div className={styles.summaryHeader}>
          <h3 className={styles.summaryTitle}>Rate Revision Summary</h3>

          <div className={styles.summaryBadges}>
            <div className={styles.badgeItem}>
              <span>Revised Employees:</span>
              <span className={styles.pillGreen}>{revisedCount}</span>
            </div>

            <div className={styles.badgeItem}>
              <span>Total Increment:</span>
              <span className={styles.pillCyan}>₹{totalMonthlyIncrement}</span>
            </div>
          </div>
        </div>

        <div className={styles.tableWrapper}>
          <table className={styles.revisionTable}>
            <thead>
              <tr>
                <th style={{ width: '55px' }}>SN</th>
                <th style={{ width: '115px' }}>E-CODE</th>
                <th>EMPLOYEE NAME</th>
                <th style={{ width: '135px', textAlign: 'right' }}>OLD RATE</th>
                <th style={{ width: '125px', textAlign: 'right' }}>INCREMENT</th>
                <th style={{ width: '135px', textAlign: 'right' }}>NEW RATE</th>
                <th style={{ width: '125px', textAlign: 'center' }}>EFFECTIVE FROM</th>
                <th style={{ width: '110px', textAlign: 'center' }}>STATUS</th>
              </tr>
            </thead>
            <tbody>
              {summaryRows.length === 0 ? (
                <tr>
                  <td colSpan="8" className={styles.emptyRow}>
                    No rate revision records generated. Select filters and click &ldquo;Generate Summary&rdquo;.
                  </td>
                </tr>
              ) : (
                summaryRows.map((row, rowIndex) => (
                  <tr key={`${row.sn}-${row.eCode}`}>
                    <td>{row.sn}</td>
                    <td>{row.eCode}</td>
                    <td>{row.employeeName}</td>
                    <td className={styles.numCol}>
                      {Number(row.previousGross).toLocaleString('en-IN', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2
                      })}
                    </td>
                    <td className={`${styles.numCol} ${styles.incPositive}`}>
                      +{Number(row.incrementAmount).toLocaleString('en-IN', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2
                      })}
                    </td>
                    <td className={styles.numCol}>
                      {Number(row.revisedGross).toLocaleString('en-IN', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2
                      })}
                    </td>
                    <td style={{ textAlign: 'center' }}>{row.effectiveDate}</td>
                    <td style={{ textAlign: 'center' }}>
                      {row.id && (row.status === 'Approved' || row.status === 'Applied') ? (
                        <span className={styles.statusLockedApproved}>
                          {row.status}
                        </span>
                      ) : (
                        <select
                          className={`${styles.statusSelect} ${
                            row.status === 'Approved' || row.status === 'Applied'
                              ? styles.statusApproved
                              : row.status === 'Draft'
                                ? styles.statusDraft
                                : styles.statusPending
                          }`}
                          value={row.status}
                          onChange={(e) => handleRowStatusChange(rowIndex, e.target.value)}
                          aria-label={`Status for ${row.employeeName}`}
                        >
                          <option value="Draft">Draft</option>
                          <option value="Pending Approval">Pending Approval</option>
                          <option value="Approved">Approved</option>
                        </select>
                      )}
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

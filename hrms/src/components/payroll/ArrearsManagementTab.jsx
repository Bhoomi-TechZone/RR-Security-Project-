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

const COMPONENT_LABELS = {
  basicSalary: 'Basic',
  dearnessAllowance: 'DA',
  houseRentAllowance: 'HRA',
  conveyanceAllowance: 'Conv',
  specialAllowance: 'Special',
  otherAllowance: 'Other'
};

const getMonthsInRange = (startD, endD) => {
  const list = [];
  const start = new Date(startD.getFullYear(), startD.getMonth(), 1);
  const end = new Date(endD.getFullYear(), endD.getMonth(), 1);
  const cursor = new Date(start);
  while (cursor <= end) {
    const y = cursor.getFullYear();
    const m = cursor.getMonth();
    list.push({
      year: y,
      monthIndex: m,
      monthKey: `${y}-${String(m + 1).padStart(2, '0')}`,
      label: `${MONTH_NAMES[m]}-${y}`,
      calendarDays: new Date(y, m + 1, 0).getDate()
    });
    cursor.setMonth(cursor.getMonth() + 1);
  }
  return list;
};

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

  // Multi-Month Arrear Period Steppers (From Period -> To Period)
  const initialDate = useMemo(() => {
    if (selectedMonth && /^\d{4}-\d{2}$/.test(selectedMonth)) {
      const [y, m] = selectedMonth.split('-');
      return new Date(parseInt(y, 10), parseInt(m, 10) - 1, 1);
    }
    return new Date();
  }, [selectedMonth]);

  const [fromPeriodDate, setFromPeriodDate] = useState(initialDate);
  const [toPeriodDate, setToPeriodDate] = useState(initialDate);

  const formatPeriod = (d) => `${MONTH_NAMES[d.getMonth()]}-${d.getFullYear()}`;
  const formattedFromPeriod = useMemo(() => formatPeriod(fromPeriodDate), [fromPeriodDate]);
  const formattedToPeriod = useMemo(() => formatPeriod(toPeriodDate), [toPeriodDate]);
  const formattedPeriod =
    formattedFromPeriod === formattedToPeriod
      ? formattedFromPeriod
      : `${formattedFromPeriod}_to_${formattedToPeriod}`;

  const computeMonthsBetween = (startD, endD) => {
    const diff =
      (endD.getFullYear() - startD.getFullYear()) * 12 +
      (endD.getMonth() - startD.getMonth()) +
      1;
    return Math.max(1, diff);
  };

  const handleStepFrom = (delta) => {
    const nextFrom = new Date(fromPeriodDate.getFullYear(), fromPeriodDate.getMonth() + delta, 1);
    setFromPeriodDate(nextFrom);
    if (nextFrom > toPeriodDate) {
      setToPeriodDate(nextFrom);
    }
  };

  const handleStepTo = (delta) => {
    const nextTo = new Date(toPeriodDate.getFullYear(), toPeriodDate.getMonth() + delta, 1);
    if (nextTo < fromPeriodDate) {
      setFromPeriodDate(nextTo);
      setToPeriodDate(nextTo);
    } else {
      setToPeriodDate(nextTo);
    }
  };

  const applicableMonths = useMemo(
    () => computeMonthsBetween(fromPeriodDate, toPeriodDate),
    [fromPeriodDate, toPeriodDate]
  );

  // Payout Mode: '' (Select Payout Mode) | 'payroll' (Include in Payroll) | 'individual' (Only Arrear)
  const [payoutMode, setPayoutMode] = useState('');
  const [targetPayrollDate, setTargetPayrollDate] = useState(initialDate);
  const [payoutDate, setPayoutDate] = useState(() => new Date().toISOString().slice(0, 10));

  const formattedTargetPayroll = useMemo(
    () => formatPeriod(targetPayrollDate),
    [targetPayrollDate]
  );

  const handleStepTargetPayroll = (delta) => {
    setTargetPayrollDate(
      (prev) => new Date(prev.getFullYear(), prev.getMonth() + delta, 1)
    );
  };

  // Select Components Toggles + Toggle-Revealed +₹ Inputs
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

  const handleToggleComponent = (key) => {
    const nextComps = { ...components, [key]: !components[key] };
    setComponents(nextComps);
    if (!nextComps[key]) {
      setComponentIncrements((prev) => ({ ...prev, [key]: '' }));
    }
  };

  const handleComponentIncrementChange = (key, val) => {
    setComponentIncrements((prev) => ({ ...prev, [key]: val }));
  };

  // Generated / Loaded Summary Rows
  const [summaryRows, setSummaryRows] = useState([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);

  // Hydrate saved arrears from backend if summaryRows is empty
  useEffect(() => {
    if (Array.isArray(savedArrears) && savedArrears.length > 0 && summaryRows.length === 0) {
      const mapped = savedArrears.map((a, idx) => {
        const mBreakdown = Array.isArray(a.monthlyBreakdown) ? a.monthlyBreakdown : [];
        const totalPaidDays = mBreakdown.reduce((s, m) => s + (Number(m.paidDays) || 0), 0);
        const totalMonthDays = mBreakdown.reduce((s, m) => s + (Number(m.monthDays) || 0), 0);
        return {
          sn: idx + 1,
          id: a.id || a._id,
          arrearId: a.arrearId,
          employeeId: a.employeeId,
          eCode: a.employeeCode || a.employeeId || '—',
          employeeName: a.employeeName || '—',
          designation: a.designation || '',
          department: a.department || '',
          fromMonth: a.fromMonth || '',
          toMonth: a.toMonth || '',
          monthsCount: Number(a.monthsCount) || mBreakdown.length || 1,
          baseSalary: Number(a.oldRate) || 0,
          monthlyDiff: Number(a.monthlyDifference ?? a.difference) || 0,
          arrearAmount: Number(a.totalArrearAmount ?? a.arrearAmount) || 0,
          status: a.status || a.payrollStatus || 'Saved',
          payoutMode: a.payoutMode || 'payroll',
          payoutDate: a.payoutDate || '',
          disbursementMonth: a.disbursementMonth || formattedPeriod,
          componentBreakdown: a.componentBreakdown || {},
          monthlyBreakdown: mBreakdown,
          totalPaidDays,
          totalMonthDays
        };
      });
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

  const handleGenerateSummary = async () => {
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

    const activeComponentBreakdown = {};
    let compIncTotal = 0;
    Object.keys(componentIncrements).forEach((k) => {
      if (components[k]) {
        const val = Number(componentIncrements[k]) || 0;
        activeComponentBreakdown[k] = val;
        compIncTotal += val;
      }
    });

    const monthsList = getMonthsInRange(fromPeriodDate, toPeriodDate);
    setIsGenerating(true);

    try {
      // Fetch per-month payroll/attendance records so paidDays & totalDaysInMonth match actual attendance
      const payrollByMonth = {};
      if (activeCompanyId) {
        const results = await Promise.allSettled(
          monthsList.map((m) => payrollService.getPayrollRecords(activeCompanyId, m.monthKey))
        );
        results.forEach((res, idx) => {
          const mKey = monthsList[idx].monthKey;
          if (res.status === 'fulfilled' && Array.isArray(res.value?.records)) {
            payrollByMonth[mKey] = res.value.records;
          } else {
            payrollByMonth[mKey] = [];
          }
        });
      }

      const targetDisp =
        payoutMode === 'payroll'
          ? formattedTargetPayroll
          : payoutMode === 'individual'
          ? payoutDate
          : '';

      const rows = filtered.map((emp, idx) => {
        const eCode = emp.employeeCode || emp.code || emp.id || `EMP${idx + 1}`;
        const empIdStr = String(emp.employeeId || emp.id || eCode).toLowerCase();
        const eCodeLower = String(eCode).toLowerCase();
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
        if (compIncTotal > 0) {
          monthlyDiff = Math.round(compIncTotal);
        } else if (approvedRev && Number(approvedRev.incrementAmount) > 0) {
          monthlyDiff = Number(approvedRev.incrementAmount);
        }

        const monthlyBreakdown = monthsList.map((m) => {
          const monthRecords = payrollByMonth[m.monthKey] || [];
          const rec = monthRecords.find((r) => {
            const rId = String(r.employeeId || '').toLowerCase();
            const rCode = String(r.employeeCode || '').toLowerCase();
            return (rId && (rId === empIdStr || rId === eCodeLower)) || (rCode && rCode === eCodeLower);
          });

          const monthDays = Number(rec?.totalDaysInMonth) || m.calendarDays;
          const paidDays =
            rec && rec.paidDays !== undefined && rec.paidDays !== null
              ? Number(rec.paidDays)
              : monthDays;
          const ratio = monthDays > 0 ? paidDays / monthDays : 1;
          const earnedSalary = Math.round(baseSalary * ratio);
          const monthArrear = Math.round(monthlyDiff * ratio);

          return {
            monthKey: m.monthKey,
            monthLabel: m.label,
            monthDays,
            paidDays,
            earnedSalary,
            monthlyDiff,
            monthArrear,
            hasPayrollRecord: Boolean(rec)
          };
        });

        const arrearAmount = monthlyBreakdown.reduce((sum, m) => sum + m.monthArrear, 0);
        const totalPaidDays = monthlyBreakdown.reduce((sum, m) => sum + m.paidDays, 0);
        const totalMonthDays = monthlyBreakdown.reduce((sum, m) => sum + m.monthDays, 0);

        return {
          sn: idx + 1,
          arrearId: `ARR-${formattedPeriod}-${eCode}`,
          employeeId: emp.employeeId || emp.id || eCode,
          eCode,
          employeeName: emp.name || emp.employeeName || 'Employee',
          designation: emp.designation || '',
          department: emp.department || '',
          fromMonth: formattedFromPeriod,
          toMonth: formattedToPeriod,
          monthsCount: monthsList.length,
          baseSalary,
          monthlyDiff,
          arrearAmount,
          status: 'Calculated',
          payoutMode,
          payoutDate: payoutMode === 'individual' ? payoutDate : '',
          disbursementMonth: targetDisp,
          componentBreakdown: activeComponentBreakdown,
          monthlyBreakdown,
          totalPaidDays,
          totalMonthDays
        };
      });

      setSummaryRows(rows);
      onNotify?.(
        `Arrears summary generated for ${rows.length} employee${rows.length === 1 ? '' : 's'} (${formattedFromPeriod} to ${formattedToPeriod}, attendance pro-rata applied).`,
        'success'
      );
    } finally {
      setIsGenerating(false);
    }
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

    if (!payoutMode) {
      onNotify?.('Please select a Payout Mode (Include in Payroll or Individual) before processing.', 'error');
      return;
    }

    setIsProcessing(true);
    try {
      const months = Math.max(1, Number(applicableMonths) || 1);
      const targetDisbursement =
        payoutMode === 'payroll' ? formattedTargetPayroll : payoutDate;
      const nextStatus =
        payoutMode === 'payroll' ? 'Included in Payroll' : 'Individual Payout';

      await Promise.all(
        summaryRows.map((row) =>
          payrollService.saveArrear(activeCompanyId, {
            arrearId: row.arrearId,
            employeeId: row.employeeId,
            employeeName: row.employeeName,
            designation: row.designation,
            department: row.department,
            fromMonth: row.fromMonth || formattedFromPeriod,
            toMonth: row.toMonth || formattedToPeriod,
            monthsCount: row.monthsCount || months,
            monthlyDifference: row.monthlyDiff,
            totalArrearAmount: row.arrearAmount,
            disbursementMonth: targetDisbursement,
            payoutMode,
            payoutDate: payoutMode === 'individual' ? payoutDate : '',
            componentBreakdown: row.componentBreakdown || {},
            monthlyBreakdown: row.monthlyBreakdown || [],
            reason: `Arrears (${row.fromMonth || formattedFromPeriod} to ${row.toMonth || formattedToPeriod}, ${row.monthsCount || months} ${(row.monthsCount || months) === 1 ? 'month' : 'months'}) — ${nextStatus} (${targetDisbursement})`,
            status: nextStatus
          })
        )
      );

      setSummaryRows((prev) =>
        prev.map((row) => ({
          ...row,
          status: nextStatus,
          payoutMode,
          payoutDate: payoutMode === 'individual' ? payoutDate : '',
          disbursementMonth: targetDisbursement
        }))
      );
      onNotify?.(
        payoutMode === 'payroll'
          ? `✓ Processed & included arrears for ${summaryRows.length} employees into ${formattedTargetPayroll} payroll.`
          : `✓ Processed individual arrear payout for ${summaryRows.length} employees (Payout Date: ${payoutDate}).`,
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

    const escapeCsv = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const formatCompSplit = (compMap) => {
      if (!compMap || typeof compMap !== 'object') return 'Approved Rate Revision';
      const parts = Object.entries(compMap)
        .filter(([, v]) => Number(v) > 0)
        .map(([k, v]) => `${COMPONENT_LABELS[k] || k}: +Rs.${Number(v).toLocaleString('en-IN')}`);
      return parts.length > 0 ? parts.join(' | ') : 'Approved Rate Revision';
    };

    const payoutLabel =
      payoutMode === 'payroll'
        ? `Include in Payroll (${formattedTargetPayroll})`
        : payoutMode === 'individual'
        ? `Individual Payout (${payoutDate})`
        : 'Not Selected';

    const lines = [];
    lines.push(['Detailed Arrears Calculation Report'].map(escapeCsv).join(','));
    lines.push(['Arrear Period', `${formattedFromPeriod} to ${formattedToPeriod} (${applicableMonths} ${applicableMonths === 1 ? 'Month' : 'Months'})`].map(escapeCsv).join(','));
    lines.push(['Payout Mode', payoutLabel].map(escapeCsv).join(','));
    lines.push(['Generated On', new Date().toLocaleDateString('en-IN')].map(escapeCsv).join(','));
    lines.push('');

    const headers = [
      'SN',
      'E-Code',
      'Employee Name',
      'Month',
      'Month Days',
      'Paid Days (Attendance)',
      'Base Salary (Monthly)',
      'Earned Salary (Attendance)',
      'Component Split',
      'Monthly Diff (+Rs)',
      'Pro-Rata Formula',
      'Month Arrear (Rs)',
      'Payout Mode',
      'Target Month / Date',
      'Status'
    ];
    lines.push(headers.map(escapeCsv).join(','));

    let grandTotalArrear = 0;

    summaryRows.forEach((r) => {
      const compText = formatCompSplit(r.componentBreakdown);
      const effectiveMode = r.payoutMode || payoutMode;
      const rowModeLabel =
        effectiveMode === 'payroll'
          ? 'Include in Payroll'
          : effectiveMode === 'individual'
          ? 'Individual Payout'
          : 'Not Selected';
      const rowTarget =
        r.disbursementMonth ||
        (effectiveMode === 'payroll'
          ? formattedTargetPayroll
          : effectiveMode === 'individual'
          ? payoutDate
          : '—');

      const breakdown =
        Array.isArray(r.monthlyBreakdown) && r.monthlyBreakdown.length > 0
          ? r.monthlyBreakdown
          : [
              {
                monthLabel: r.disbursementMonth || formattedPeriod,
                monthDays: 30,
                paidDays: 30,
                earnedSalary: r.baseSalary,
                monthlyDiff: r.monthlyDiff,
                monthArrear: r.arrearAmount
              }
            ];

      let empPaidSum = 0;
      let empDaysSum = 0;
      let empEarnedSum = 0;
      let empArrearSum = 0;

      breakdown.forEach((m) => {
        empPaidSum += Number(m.paidDays) || 0;
        empDaysSum += Number(m.monthDays) || 0;
        empEarnedSum += Number(m.earnedSalary) || 0;
        empArrearSum += Number(m.monthArrear) || 0;

        lines.push(
          [
            r.sn,
            r.eCode,
            r.employeeName,
            m.monthLabel,
            m.monthDays,
            m.paidDays,
            r.baseSalary,
            m.earnedSalary,
            compText,
            m.monthlyDiff,
            `${m.monthlyDiff} x ${m.paidDays} / ${m.monthDays}`,
            m.monthArrear,
            rowModeLabel,
            rowTarget,
            r.status
          ]
            .map(escapeCsv)
            .join(',')
        );
      });

      grandTotalArrear += Number(r.arrearAmount || empArrearSum) || 0;

      lines.push(
        [
          '',
          r.eCode,
          `${r.employeeName} — TOTAL (${breakdown.length}M)`,
          'SUBTOTAL',
          empDaysSum,
          empPaidSum,
          r.baseSalary,
          empEarnedSum,
          compText,
          r.monthlyDiff,
          'Sum of Monthly Pro-Rata',
          r.arrearAmount || empArrearSum,
          rowModeLabel,
          rowTarget,
          r.status
        ]
          .map(escapeCsv)
          .join(',')
      );
    });

    lines.push('');
    lines.push(
      ['', '', 'GRAND TOTAL PAYABLE ARREARS', '', '', '', '', '', '', '', '', grandTotalArrear, payoutLabel, '', '']
        .map(escapeCsv)
        .join(',')
    );

    const csv = 'data:text/csv;charset=utf-8,\uFEFF' + lines.join('\n');
    const link = document.createElement('a');
    link.setAttribute('href', encodeURI(csv));
    link.setAttribute('download', `Arrears_Detailed_Report_${formattedPeriod}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    onNotify?.(`Detailed arrears report downloaded (${formattedPeriod}).`, 'success');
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

        {/* ROW 2: Multi-Month Arrear Period (From -> To) + Payout Mode + Target Month / Date */}
        <div className={styles.gridRowPeriodMulti}>
          <div className={styles.fieldGroup}>
            <label className={styles.fieldLabel}>Arrear From</label>
            <div className={styles.periodStepper}>
              <button
                type="button"
                className={styles.stepperBtn}
                onClick={() => handleStepFrom(-1)}
                title="Previous From Month"
              >
                <ChevronLeft size={16} />
              </button>
              <div className={styles.periodDisplay}>{formattedFromPeriod}</div>
              <button
                type="button"
                className={styles.stepperBtn}
                onClick={() => handleStepFrom(1)}
                title="Next From Month"
              >
                <ChevronRight size={16} />
              </button>
            </div>
          </div>

          <div className={styles.fieldGroup}>
            <label className={styles.fieldLabel}>Arrear To</label>
            <div className={styles.periodStepper}>
              <button
                type="button"
                className={styles.stepperBtn}
                onClick={() => handleStepTo(-1)}
                title="Previous To Month"
              >
                <ChevronLeft size={16} />
              </button>
              <div className={styles.periodDisplay}>{formattedToPeriod}</div>
              <button
                type="button"
                className={styles.stepperBtn}
                onClick={() => handleStepTo(1)}
                title="Next To Month"
              >
                <ChevronRight size={16} />
              </button>
            </div>
          </div>

          <div className={styles.fieldGroup}>
            <label className={styles.fieldLabel}>Payout Mode</label>
            <select
              className={styles.selectInput}
              value={payoutMode}
              onChange={(e) => setPayoutMode(e.target.value)}
            >
              <option value="">Select Payout Mode</option>
              <option value="payroll">Include in Payroll</option>
              <option value="individual">Individual (Only Arrear)</option>
            </select>
          </div>

          {payoutMode === 'payroll' && (
            <div className={styles.fieldGroup}>
              <label className={styles.fieldLabel}>Payroll Month</label>
              <div className={styles.periodStepper}>
                <button
                  type="button"
                  className={styles.stepperBtn}
                  onClick={() => handleStepTargetPayroll(-1)}
                  title="Previous Payroll Month"
                >
                  <ChevronLeft size={16} />
                </button>
                <div className={styles.periodDisplay}>{formattedTargetPayroll}</div>
                <button
                  type="button"
                  className={styles.stepperBtn}
                  onClick={() => handleStepTargetPayroll(1)}
                  title="Next Payroll Month"
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>
          )}

          {payoutMode === 'individual' && (
            <div className={styles.fieldGroup}>
              <label className={styles.fieldLabel}>Payout Date</label>
              <input
                type="date"
                className={styles.textInput}
                value={payoutDate}
                onChange={(e) => setPayoutDate(e.target.value)}
              />
            </div>
          )}
        </div>

        {/* ROW 3: Select Components */}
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
            disabled={isGenerating}
          >
            <CheckCircle2 size={16} />
            <span>{isGenerating ? 'Calculating...' : 'Generate Summary'}</span>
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
                <th style={{ width: '110px' }}>E-CODE</th>
                <th>EMPLOYEE NAME</th>
                <th style={{ width: '190px' }}>PERIOD &amp; ATTENDANCE</th>
                <th style={{ width: '130px', textAlign: 'right' }}>BASE SALARY</th>
                <th style={{ width: '130px', textAlign: 'right' }}>MONTHLY DIFF</th>
                <th style={{ width: '140px', textAlign: 'right' }}>ARREAR AMOUNT</th>
                <th style={{ width: '210px', textAlign: 'center' }}>STATUS</th>
              </tr>
            </thead>
            <tbody>
              {summaryRows.length === 0 ? (
                <tr>
                  <td colSpan="8" className={styles.emptyRow}>
                    No arrears records generated. Select filters and click &ldquo;Generate Summary&rdquo;.
                  </td>
                </tr>
              ) : (
                summaryRows.map((row) => {
                  const statusClass =
                    row.status === 'Included in Payroll'
                      ? styles.statusPayroll
                      : row.status === 'Individual Payout'
                      ? styles.statusIndividual
                      : styles.statusCalculated;
                  const statusDisplay =
                    row.status === 'Included in Payroll' || row.status === 'Individual Payout'
                      ? `${row.status} (${row.disbursementMonth})`
                      : row.status;
                  const periodLabel =
                    row.fromMonth && row.toMonth
                      ? row.fromMonth === row.toMonth
                        ? `${row.fromMonth} (1M)`
                        : `${row.fromMonth} – ${row.toMonth} (${row.monthsCount || 1}M)`
                      : `${formattedFromPeriod} – ${formattedToPeriod} (${applicableMonths}M)`;

                  return (
                    <tr key={`${row.sn}-${row.eCode}`}>
                      <td>{row.sn}</td>
                      <td>{row.eCode}</td>
                      <td>{row.employeeName}</td>
                      <td>
                        <span>{periodLabel}</span>
                        {row.totalMonthDays > 0 && (
                          <span className={styles.subMetaText}>
                            Paid: {row.totalPaidDays} / {row.totalMonthDays} days
                          </span>
                        )}
                      </td>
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
                      <td style={{ textAlign: 'center' }} className={statusClass}>
                        {statusDisplay}
                      </td>
                    </tr>
                  );
                })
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

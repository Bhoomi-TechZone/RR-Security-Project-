import * as XLSX from 'xlsx';

/**
 * Utility to export report datasets to formatted Excel (.xlsx) / CSV spreadsheets
 */
export const generateReportExcel = ({
  reportType = 'payroll',
  title = 'Wage & Salary Register',
  period = {},
  companyInfo = {},
  records = [],
  totals = {},
  format = 'xlsx',
}) => {
  const companyName = companyInfo.name || 'RR Security & Facilities';
  const monthLabel = period.monthLabel || period.month || 'Current Month';

  let exportData = [];

  if (reportType === 'payroll') {
    exportData = records.map((r, idx) => ({
      'Sr No': r.srNo || idx + 1,
      'Employee Name': r.name,
      'Emp ID': r.employeeId,
      'Designation': r.designation,
      'Department': r.department,
      'UAN No': r.uan || '-',
      'PF No': r.pfNo || '-',
      'ESI No': r.esiNo || '-',
      'Working Days (WD)': r.attendance?.wd || 30,
      'Present Days (PD)': r.attendance?.pd || 30,
      'Paid Days (TOT)': r.attendance?.tot || 30,
      'Basic Wage Rate': r.rateOfWages?.basic || 0,
      'HRA Wage Rate': r.rateOfWages?.hra || 0,
      'Total Wage Rate': r.rateOfWages?.total || 0,
      'Earned Basic': r.earnings?.basic || 0,
      'Earned HRA': r.earnings?.hra || 0,
      'Earned Special / OT': (r.earnings?.spAll || 0) + (r.earnings?.otPib || 0),
      'Gross Salary': r.grossSalary || 0,
      'PF Deduction': r.deductions?.pf || 0,
      'ESI Deduction': r.deductions?.esi || 0,
      'PT Deduction': r.deductions?.pt || 0,
      'TDS / IT': r.deductions?.it || 0,
      'Loans': (r.deductions?.advance || 0) + (r.deductions?.loan || 0),
      'Total Deductions': r.grossDeduct || 0,
      'Net Payable': r.netPayable || r.netPayableNumber || 0,
      'Bank Name': r.bankName || '—',
      'Bank A/c No': r.bankAccountNo || '—',
      'IFSC Code': r.ifscCode || '—',
    }));
  } else if (reportType === 'attendance') {
    exportData = records.map((r, idx) => ({
      'Sr No': r.srNo || idx + 1,
      'Employee Name': r.employeeName,
      'Emp ID': r.employeeId,
      'Company / Site': r.clientName,
      'Department': r.department,
      'Designation': r.designation,
      'Working Days': r.workingDays,
      'Present Days': r.presentDays,
      'Absent Days': r.absentDays,
      'Leave Days': r.leaveDays,
      'Attendance %': `${r.attendancePercentage}%`,
      'Status': r.status,
    }));
  } else if (reportType === 'billing') {
    exportData = records.map((r) => ({
      'Client / Company': r.companyName,
      'Deployed Guards': r.totalEmployees,
      'Billing Period': r.billingPeriod,
      'Total Man-Days': r.totalAttendance,
      'Overtime Amount': r.overtimeAmount,
      'Gross Billing': r.grossBilling,
      'Deductions / Taxes': r.deductions,
      'Net Billing': r.netBilling,
      'Status': r.status,
    }));
  } else if (reportType === 'employee') {
    exportData = records.map((r) => ({
      'Employee Name': r.name,
      'Emp ID': r.employeeId,
      'Father / Husband': r.fatherHusbandName || '-',
      'Company': r.companyName,
      'Department': r.department,
      'Designation': r.designation,
      'Joining Date': r.joiningDate,
      'Contact': r.contact,
      'Bank Name': r.bankName || 'Bank',
      'Bank A/c': r.accountNumber || '-',
      'UAN': r.uan || '-',
      'PF No': r.pfNo || '-',
      'Status': r.status,
    }));
  } else if (reportType === 'overtime') {
    exportData = records.map((r, idx) => ({
      'Sr No': idx + 1,
      'Employee Name': r.employeeName,
      'Emp ID': r.employeeId,
      'Client / Company': r.clientName,
      'Site': r.site || 'Main Site',
      'Department': r.department,
      'Date': r.date,
      'Overtime Hours': Number(r.overtimeHours || 0),
      'OT Rate (₹/hr)': Number(r.overtimeRate || 0),
      'OT Amount (₹)': Number(r.overtimeAmount || 0),
      'Status': (r.status || 'pending').toUpperCase(),
      'Reason': r.reason || '',
      'Approved By': r.approvedBy || '-',
    }));
  } else if (reportType === 'employee-events' || reportType === 'employee-events-report') {
    exportData = records.map((r, idx) => ({
      'Sr No': r.srNo || idx + 1,
      'Employee Name': r.name,
      'Employee ID': r.employeeId,
      'Department': r.department || '—',
      'Designation': r.designation || '—',
      'Event Type': r.eventTypeLabel,
      'Date': r.eventDate,
      'Status': r.statusLabel,
    }));
  } else if (reportType === 'pf-statutory-return') {
    exportData = records.map((r, idx) => ({
      'Sr No': idx + 1,
      'Employee Name': r.employeeName || r.name || '—',
      'Employee ID': r.employeeId || '—',
      'Designation': r.designation || '—',
      'Department': r.department || '—',
      'Client': r.clientName || '—',
      'UAN': r.uan || '—',
      'PF Number': r.pfNumber || '—',
      'Eligible Salary (₹)': Number(r.eligibleSalary || 0),
      'Employee PF 12% (₹)': Number(r.employeePF || 0),
      'Employer PF 12% (₹)': Number(r.employerPF || 0),
      'Total PF 24% (₹)': Number(r.totalPF || 0),
      'Status': r.status || 'Compliant',
    }));
  } else if (reportType === 'esi-statutory-return') {
    exportData = records.map((r, idx) => ({
      'Sr No': idx + 1,
      'Employee Name': r.employeeName || r.name || '—',
      'Employee ID': r.employeeId || '—',
      'Designation': r.designation || '—',
      'Department': r.department || '—',
      'Client': r.clientName || '—',
      'ESI IP Number': r.esiNumber || '—',
      'Eligible Salary (₹)': Number(r.eligibleSalary || 0),
      'Employee ESI 0.75% (₹)': Number(r.employeeESI || 0),
      'Employer ESI 3.25% (₹)': Number(r.employerESI || 0),
      'Total ESI 4.0% (₹)': Number(r.totalESI || 0),
      'Status': r.status || 'Compliant',
    }));
  } else {
    exportData = records.map((r, idx) => ({
      'Sr No': r.srNo || idx + 1,
      'Item Name': r.item || r.itemName,
      'Brand': r.brand || '—',
      'Item Code': r.itemCode || r.itemId,
      'Item Type': r.itemType || 'ASSET',
      'Category': r.category,
      'Site / Location': r.client || r.location || 'Central Stock',
      'Unit Rate (₹)': r.unitRate || 0,
      'Total Stock': r.totalQuantity,
      'Available': r.available,
      'Issued': r.issued,
      'Damaged / Lost': r.damaged + (r.lost || 0),
      'Total Asset Valuation (₹)': r.totalValue || (r.totalQuantity * (r.unitRate || 0)),
      'Stock Status': r.status,
    }));
  }

  const ws = XLSX.utils.json_to_sheet(exportData);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, title.substring(0, 30));

  const fileName = `${companyName.replace(/[^a-zA-Z0-9]/g, '_')}_${title.replace(/[^a-zA-Z0-9]/g, '_')}_${monthLabel.replace(/[^a-zA-Z0-9]/g, '_')}.${format === 'csv' ? 'csv' : 'xlsx'}`;

  XLSX.writeFile(wb, fileName);
};

const LOG_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const formatLogTimestamp = (dateInput = new Date()) => {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return String(dateInput || '');
  const dd = String(d.getDate()).padStart(2, '0');
  const mmm = LOG_MONTHS[d.getMonth()];
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  const sec = String(d.getSeconds()).padStart(2, '0');
  return `${dd}-${mmm}-${yyyy} ${hh}:${min}:${sec}`;
};

/**
 * Export a payroll run execution log and employee breakdown to Excel (.xlsx)
 * Matches HRMS format: Sheet 1 = SN | Description | Time Stamp
 */
export const exportPayrollRunLogExcel = (runItem = {}) => {
  const wb = XLSX.utils.book_new();

  let traceRows = Array.isArray(runItem.traceLogs) && runItem.traceLogs.length > 0
    ? runItem.traceLogs
    : [];

  // Reconstruct step-by-step trace if run log was created prior to traceLogs persistence
  if (traceRows.length === 0) {
    const baseTs = formatLogTimestamp(runItem.timestamp || new Date());
    const emps = Array.isArray(runItem.employeesSummary) ? runItem.employeesSummary : [];
    const initiator = runItem.executedBy || 'Admin';
    let sn = 1;

    traceRows.push({
      sn: sn++,
      description: `Payroll run started for ${emps.length || Number(runItem.employeeCount || 0)} employee(s) by ${initiator}`,
      timestamp: baseTs,
    });

    emps.forEach((emp) => {
      const empId = emp.id || emp.employeeId || 'EMP';
      const steps = [
        `Preparing to run for Employee Id ${empId}`,
        'Preparation completed',
        'Processing time data...',
        'Time data processing completed',
        'Processing attendance...',
        'Attendance processing completed',
        'Processing leave policies...',
        'Leave policies processing completed',
        'Calculating attendance summary...',
        'Attendance summary calculation completed',
        'Calculating earnings...',
        'Earnings calculation completed',
        'Calculating deductions...',
        'Deductions calculation completed',
        'Starting ESI calculations...',
        `ESI calculation result: ${(emp.esiApplicable || Number(emp.esiEmployee || 0) > 0) ? 'Completed successfully' : 'ESI is not applicable for employee for this period.'}`,
        'Starting PF calculations...',
        `PF calculation result: ${(emp.pfApplicable || Number(emp.pfEmployee || 0) > 0) ? 'Completed successfully' : 'PF is not applicable for employee for this period.'}`,
        'Calculating Professional Tax deductions...',
        `Professional Tax calculation result: ${Number(emp.pt || 0) > 0 ? `Completed successfully (INR ${emp.pt})` : 'Professional tax is not applicable for employee for this period based on state rules.'}`,
        'Calculating Labour Welfare Fund deductions...',
        `Labour Welfare Fund calculation result: ${Number(emp.lwf || 0) > 0 ? `Completed successfully (INR ${emp.lwf})` : 'Labour Welfare Fund is not applicable for employee for this period based on state rules.'}`,
        'Calculating Income Tax deductions...',
        'Income Tax calculation completed',
        'Summarizing data for reporting...',
        'Data summarization completed',
        `Payroll run completed for Employee Id ${empId} in ${(Number(runItem.tookSecs || 1) / Math.max(1, emps.length)).toFixed(2)} seconds`,
      ];
      steps.forEach((description) => {
        traceRows.push({ sn: sn++, description, timestamp: baseTs });
      });
    });

    traceRows.push({
      sn: sn++,
      description: runItem.status === 'Failed'
        ? `Payroll processing failed: ${runItem.errorMessage || 'Error'}`
        : 'Payroll processing completed',
      timestamp: baseTs,
    });
  }

  // Sheet 1: Exact HRMS Audit Trace (SN | Description | Time Stamp)
  const logAoa = [
    ['SN', 'Description', 'Time Stamp'],
    ...traceRows.map((row, idx) => [
      row.sn ?? idx + 1,
      row.description || '',
      row.timestamp || '',
    ]),
  ];
  const traceSheet = XLSX.utils.aoa_to_sheet(logAoa);
  traceSheet['!cols'] = [{ wch: 8 }, { wch: 96 }, { wch: 24 }];
  XLSX.utils.book_append_sheet(wb, traceSheet, 'Payroll Logs');

  // Sheet 2: Employee Breakdown
  const empRows = (runItem.employeesSummary || []).map((emp, idx) => ({
    'Sr No': idx + 1,
    'Employee ID': emp.id || '—',
    'Employee Name': emp.name || 'Employee',
    'Gross Salary (INR)': Number(emp.gross || 0),
    'Total Deductions (INR)': Number(emp.deductions || 0),
    'Net Payable (INR)': Number(emp.net || 0),
  }));
  const empSheet = XLSX.utils.json_to_sheet(
    empRows.length > 0 ? empRows : [{ Message: 'No employee breakdown available' }]
  );
  empSheet['!cols'] = [{ wch: 8 }, { wch: 16 }, { wch: 26 }, { wch: 20 }, { wch: 22 }, { wch: 18 }];
  XLSX.utils.book_append_sheet(wb, empSheet, 'Employee Breakdown');

  // Sheet 3: Run Summary
  const summaryRows = [
    {
      Period: runItem.periodLabel || runItem.monthCode || '—',
      Status: runItem.status || '—',
      Scope: runItem.scope || 'All Employees',
      Employees: Number(runItem.employeeCount || 0),
      'Total Net (INR)': Number(runItem.netTotal || 0),
      'Duration (secs)': Number(runItem.tookSecs || 1),
      Description: runItem.description || '—',
      Timestamp: formatLogTimestamp(runItem.timestamp || new Date()),
      ...(runItem.errorMessage ? { Error: runItem.errorMessage } : {}),
    },
  ];
  const summarySheet = XLSX.utils.json_to_sheet(summaryRows);
  XLSX.utils.book_append_sheet(wb, summarySheet, 'Run Summary');

  const periodTag = String(runItem.periodLabel || 'Payroll').replace(/[^a-zA-Z0-9-_]/g, '_');
  const idTag = String(runItem.id || Date.now()).replace(/[^a-zA-Z0-9-_]/g, '_');
  XLSX.writeFile(wb, `Payroll_Run_Log_${periodTag}_${idTag}.xlsx`);
};

/**
 * Statutory ESIC Monthly Contribution Return (.xlsx) Export Utility
 * Standard ESIC portal return upload columns
 */
export const downloadEsiReturnExcel = (reportData = {}) => {
  const records = reportData.records || [];
  const monthLabel = reportData.period?.monthLabel || reportData.period?.month || reportData.monthLabel || 'Current_Month';

  const headers = [
    'IP Number (10 Digits)',
    'IP Name',
    'No of Days for which wages paid/payable during the month',
    'Total Monthly Wages',
    'Reason Code for Zero workings days(numeric only; provide 0 for all other reasons)',
    'Last Working Day',
  ];

  const aoa = [headers];

  records.forEach((row) => {
    const paidDays = Math.max(0, Math.round(Number(row.paidDays ?? row.daysPaid ?? row.presentDays ?? 0) || 0));
    const totalWages = Math.round(Number(row.eligibleSalary ?? row.grossWages ?? row.grossSalary ?? 0) || 0);
    const reasonCode = paidDays === 0 ? (row.zeroDaysReasonCode ?? 1) : 0;
    const lastWorkingDay = paidDays === 0 ? (row.lastWorkingDay || '') : '';

    aoa.push([
      String(row.esiNumber || row.esiNo || '').trim(),
      String(row.employeeName || row.name || '').trim(),
      paidDays,
      totalWages,
      reasonCode,
      lastWorkingDay,
    ]);
  });

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = [
    { wch: 20 },
    { wch: 26 },
    { wch: 28 },
    { wch: 20 },
    { wch: 32 },
    { wch: 18 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'ESI Return');

  const safeFilename = `ESI_Return_${String(monthLabel).replace(/[^a-zA-Z0-9]/g, '_')}.xlsx`;
  XLSX.writeFile(wb, safeFilename);
};

import * as XLSX from 'xlsx';

/**
 * Statutory EPFO PF ECR (Electronic Challan cum Return) Export Utility
 * Generates exact 11-column Excel (.xlsx) file matching EPFO portal specifications:
 * UAN | MEMBAR_NAME | GROSS_WAGES | EPF_WAGES | EPS_WAGES | EDLI_WAGES | EPF_CONTRI_REMITTED | EPS_CONTRI_REMITTED | EPF_EPS_DIFF_REMITTED | NCP_DAYS | REFUND_OF_ADVANCES
 *
 * NOTE: User explicit requirement: "it should be only in excel it should be like this"
 */
export function downloadPfEcrExcel(reportData = {}) {
  const records = reportData.records || [];
  const monthLabel = reportData.monthLabel || 'Current_Month';

  // 1. Exact 11-Column Header matching uploaded reference image
  const headers = [
    'UAN',
    'MEMBAR_NAME',
    'GROSS_WAGES',
    'EPF_WAGES',
    'EPS_WAGES',
    'EDLI_WAGES',
    'EPF_CONTRI_REMITTED',
    'EPS_CONTRI_REMITTED',
    'EPF_EPS_DIFF_REMITTED',
    'NCP_DAYS',
    'REFUND_OF_ADVANCES',
  ];

  const sheetData = [headers];

  records.forEach((row) => {
    sheetData.push([
      row.uan,
      row.memberName,
      Number(row.grossWages) || 0,
      Number(row.epfWages) || 0,
      Number(row.epsWages) || 0,
      Number(row.edliWages) || 0,
      Number(row.epfContriRemitted) || 0,
      Number(row.epsContriRemitted) || 0,
      Number(row.epfEpsDiffRemitted) || 0,
      Number(row.ncpDays) || 0,
      Number(row.refundOfAdvances) || 0,
    ]);
  });

  const worksheet = XLSX.utils.aoa_to_sheet(sheetData);

  // Set standard column widths so data is neatly aligned
  worksheet['!cols'] = [
    { wch: 15 }, // UAN
    { wch: 24 }, // MEMBAR_NAME
    { wch: 14 }, // GROSS_WAGES
    { wch: 13 }, // EPF_WAGES
    { wch: 13 }, // EPS_WAGES
    { wch: 13 }, // EDLI_WAGES
    { wch: 22 }, // EPF_CONTRI_REMITTED
    { wch: 22 }, // EPS_CONTRI_REMITTED
    { wch: 24 }, // EPF_EPS_DIFF_REMITTED
    { wch: 12 }, // NCP_DAYS
    { wch: 22 }, // REFUND_OF_ADVANCES
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'ECR');

  const safeFilename = `PF_ECR_${String(monthLabel).replace(/[^a-zA-Z0-9]/g, '_')}.xlsx`;
  XLSX.writeFile(workbook, safeFilename);
}

/**
 * Statutory EPFO PF Return (ECR) .txt Export Utility
 * Generates EPFO portal #~# delimited text file with 11 standard fields per member:
 * UAN#~#MEMBER_NAME#~#GROSS_WAGES#~#EPF_WAGES#~#EPS_WAGES#~#EDLI_WAGES#~#EPF_CONTRI_REMITTED#~#EPS_CONTRI_REMITTED#~#EPF_EPS_DIFF_REMITTED#~#NCP_DAYS#~#REFUND_OF_ADVANCES
 */
export function downloadPfEcrTxt(reportData = {}) {
  const records = reportData.records || [];
  const monthLabel = reportData.period?.monthLabel || reportData.period?.month || reportData.monthLabel || 'Current_Month';

  const lines = records.map((row) => {
    const uan = String(row.uan || '').trim();
    const memberName = String(row.memberName || row.employeeName || row.name || '').trim().toUpperCase();
    const grossWages = Math.round(Number(row.grossWages ?? row.grossSalary ?? row.eligibleSalary ?? 0) || 0);
    const epfWages = Math.round(Number(row.epfWages ?? row.eligibleSalary ?? 0) || 0);
    const epsWages = Math.round(Number(row.epsWages ?? Math.min(epfWages, 15000)) || 0);
    const edliWages = Math.round(Number(row.edliWages ?? Math.min(epfWages, 15000)) || 0);
    const epfContriRemitted = Math.round(Number(row.epfContriRemitted ?? row.employeePF ?? 0) || 0);
    const employerPf = Math.round(Number(row.employerPF ?? epfContriRemitted) || 0);
    const epsContriRemitted = Math.round(
      row.epsContriRemitted !== undefined
        ? Number(row.epsContriRemitted) || 0
        : (epsWages > 0 ? Math.min(employerPf, Math.round((epsWages * 8.33) / 100)) : 0)
    );
    const epfEpsDiffRemitted = Math.round(
      row.epfEpsDiffRemitted !== undefined
        ? Number(row.epfEpsDiffRemitted) || 0
        : Math.max(0, employerPf - epsContriRemitted)
    );
    const ncpDays = Math.max(0, Math.round(Number(row.ncpDays ?? 0) || 0));
    const refundOfAdvances = Math.max(0, Math.round(Number(row.refundOfAdvances ?? 0) || 0));

    return [
      uan,
      memberName,
      grossWages,
      epfWages,
      epsWages,
      edliWages,
      epfContriRemitted,
      epsContriRemitted,
      epfEpsDiffRemitted,
      ncpDays,
      refundOfAdvances,
    ].join('#~#');
  });

  const textContent = lines.join('\r\n');
  const blob = new Blob([textContent], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const safeFilename = `PF_Return_ECR_${String(monthLabel).replace(/[^a-zA-Z0-9]/g, '_')}.txt`;
  link.href = url;
  link.download = safeFilename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

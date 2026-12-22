import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { CalendarDays, FileSpreadsheet, FileText, RefreshCw } from 'lucide-react';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import reimbursementService from '../../services/reimbursementService';
import reportStyles from '../../pages/admin/Reports.module.css';

const MONTH_SHORT = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

const getCurrentMonthStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

const formatMonthPill = (val) => {
  const match = String(val || '').match(/^(\d{4})-(\d{2})$/);
  if (!match) return String(val || 'MONTH');
  const idx = Number(match[2]) - 1;
  return `${MONTH_SHORT[idx] || match[2]}-${match[1]}`;
};

const formatCurrency = (val) => `₹${Number(val || 0).toLocaleString('en-IN')}`;

export default function ReimbursementAnalyticsReportView({ companyId, activeCompany, filterOptions = {}, onToast }) {
  const compId = companyId || 'RRS8392014SEC';
  const [claims, setClaims] = useState([]);
  const [expenseTypes, setExpenseTypes] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isViewing, setIsViewing] = useState(false);

  // Separate Filters
  const [selectedCategory, setSelectedCategory] = useState('All Categories');
  const [selectedDepartment, setSelectedDepartment] = useState('All Departments');
  const [selectedSite, setSelectedSite] = useState('All Sites');
  const [selectedEmployee, setSelectedEmployee] = useState('All Employees');
  const [month, setMonth] = useState(getCurrentMonthStr);

  const fetchFilterOptionsData = useCallback(async () => {
    if (!compId) return;
    try {
      const [claimsData, typesData] = await Promise.all([
        reimbursementService.getClaims(compId),
        reimbursementService.getExpenseTypes(compId),
      ]);
      setClaims(Array.isArray(claimsData) ? claimsData : []);
      setExpenseTypes(Array.isArray(typesData) ? typesData : []);
    } catch (err) {
      if (onToast) {
        onToast(err.message || 'Failed to load reimbursement data.');
      }
    }
  }, [compId, onToast]);

  useEffect(() => {
    fetchFilterOptionsData();
  }, [fetchFilterOptionsData]);

  // Distinct dropdown options
  const categoryOptions = useMemo(() => {
    const set = new Set();
    (expenseTypes || []).forEach((t) => t.name && set.add(t.name));
    (claims || []).forEach((c) => c.expenseType && set.add(c.expenseType));
    return Array.from(set).sort();
  }, [expenseTypes, claims]);

  const departmentOptions = useMemo(() => {
    const set = new Set();
    (filterOptions.departments || []).forEach((d) => {
      const label = typeof d === 'string' ? d : (d?.name || d?.departmentName || d?.label || '');
      if (label) set.add(String(label).trim());
    });
    (claims || []).forEach((c) => c.department && set.add(String(c.department).trim()));
    return Array.from(set).filter(Boolean).sort();
  }, [filterOptions.departments, claims]);

  const siteOptions = useMemo(() => {
    const set = new Set();
    [...(filterOptions.sites || []), ...(filterOptions.clients || [])].forEach((item) => {
      const label = typeof item === 'string'
        ? item
        : (item?.siteName || item?.name || item?.clientName || item?.label || '');
      if (label) set.add(String(label).trim());
    });
    (claims || []).forEach((c) => {
      const s = c.site || c.clientName || c.client;
      if (s) set.add(String(s).trim());
    });
    return Array.from(set).filter(Boolean).sort();
  }, [filterOptions.sites, filterOptions.clients, claims]);

  const employeeOptions = useMemo(() => {
    const map = new Map();
    (filterOptions.employees || []).forEach((emp) => {
      const code = emp.employeeCode || emp.employeeId || emp.id;
      const name = emp.name || emp.label || code;
      if (code && !map.has(code)) {
        map.set(code, {
          code,
          name,
          label: emp.label || (name && name !== code ? `${name} (${code})` : code),
        });
      }
    });
    (claims || []).forEach((c) => {
      const code = c.employeeCode || c.employeeId;
      const name = c.employeeName || code;
      if (code && !map.has(code)) {
        map.set(code, { code, name, label: name ? `${name} (${code})` : code });
      }
    });
    return Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label));
  }, [filterOptions.employees, claims]);

  const updateFilter = (setter) => (value) => {
    setter(value);
    setIsViewing(false);
  };

  const shiftMonth = (delta) => {
    const match = String(month || '').match(/^(\d{4})-(\d{2})$/);
    const now = new Date();
    const y = match ? Number(match[1]) : now.getFullYear();
    const m = match ? Number(match[2]) - 1 : now.getMonth();
    const d = new Date(y, m + delta, 1);
    setMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
    setIsViewing(false);
  };

  // Filtered claims
  const filteredClaims = useMemo(() => {
    return (claims || []).filter((c) => {
      if (month) {
        const rawDate = String(c.expenseDate || c.createdAt || '');
        if (rawDate && !rawDate.startsWith(month)) return false;
      }
      if (selectedCategory !== 'All Categories' && String(c.expenseType || '').trim() !== selectedCategory) {
        return false;
      }
      if (selectedDepartment !== 'All Departments' && String(c.department || '').trim() !== selectedDepartment) {
        return false;
      }
      if (selectedSite !== 'All Sites') {
        const claimSite = String(c.site || c.clientName || c.client || '').trim();
        if (claimSite !== selectedSite) return false;
      }
      if (selectedEmployee !== 'All Employees') {
        const empCode = String(c.employeeCode || c.employeeId || '').trim();
        const empName = String(c.employeeName || '').trim();
        const selectedObj = employeeOptions.find((e) => e.code === selectedEmployee);
        const matchesCode = empCode === selectedEmployee;
        const matchesName = selectedObj?.name && empName && empName.toLowerCase() === selectedObj.name.toLowerCase();
        if (!matchesCode && !matchesName) return false;
      }
      return true;
    });
  }, [claims, month, selectedCategory, selectedDepartment, selectedSite, selectedEmployee, employeeOptions]);

  const totals = useMemo(() => {
    return filteredClaims.reduce(
      (acc, c) => {
        acc.claimed += Number(c.claimedAmount ?? c.amount ?? 0);
        acc.approved += Number(c.approvedAmount ?? 0);
        acc.paid += Number(c.paidAmount ?? 0);
        return acc;
      },
      { claimed: 0, approved: 0, paid: 0 }
    );
  }, [filteredClaims]);

  const handleViewReport = async () => {
    setIsLoading(true);
    try {
      await fetchFilterOptionsData();
      setIsViewing(true);
    } finally {
      setIsLoading(false);
    }
  };

  const buildExportRows = () =>
    filteredClaims.map((c, idx) => ({
      'Sr. No.': idx + 1,
      'Claim ID': c.claimId || '—',
      'Employee Code': c.employeeCode || c.employeeId || '—',
      'Employee Name': c.employeeName || '—',
      Department: c.department || '—',
      'Client / Site': c.site || c.clientName || c.client || '—',
      'Expense Category': c.expenseType || '—',
      'Expense Date': c.expenseDate ? String(c.expenseDate).slice(0, 10) : '—',
      'Claimed Amount': Number(c.claimedAmount ?? c.amount ?? 0),
      'Approved Amount': Number(c.approvedAmount ?? 0),
      'Settled Amount': Number(c.paidAmount ?? 0),
      Status: c.paymentStatus === 'Paid' ? 'Paid' : (c.approvalStatus || 'Pending'),
    }));

  const handleDownloadExcel = () => {
    const rows = buildExportRows();
    const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ Message: 'No expense records found' }]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Expense Report');
    XLSX.writeFile(wb, `Expense_Report_${compId}_${month}.xlsx`);
    if (onToast) onToast('Expense report exported to Excel.');
  };

  const handleDownloadCsv = () => {
    const rows = buildExportRows();
    const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ Message: 'No expense records found' }]);
    const csv = XLSX.utils.sheet_to_csv(ws);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Expense_Report_${compId}_${month}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    if (onToast) onToast('Expense report exported to CSV.');
  };

  const handleDownloadPdf = () => {
    const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
    const companyTitle = activeCompany?.name || activeCompany?.companyName || 'RR Security & Facilities';

    doc.setFontSize(14);
    doc.setFont('helvetica', 'bold');
    doc.text(companyTitle, 40, 36);

    doc.setFontSize(11);
    doc.setFont('helvetica', 'normal');
    doc.text(`Reimbursement & Expense Analytics — ${formatMonthPill(month)}`, 40, 54);

    const headers = [
      'Sr.',
      'Claim ID',
      'Employee',
      'Department',
      'Client / Site',
      'Expense Category',
      'Date',
      'Claimed',
      'Approved',
      'Settled',
      'Status',
    ];

    const body = filteredClaims.map((c, idx) => [
      idx + 1,
      c.claimId || '—',
      `${c.employeeName || '—'}${c.employeeCode || c.employeeId ? ` (${c.employeeCode || c.employeeId})` : ''}`,
      c.department || '—',
      c.site || c.clientName || c.client || '—',
      c.expenseType || '—',
      c.expenseDate ? String(c.expenseDate).slice(0, 10) : '—',
      `Rs. ${Number(c.claimedAmount ?? c.amount ?? 0).toLocaleString('en-IN')}`,
      `Rs. ${Number(c.approvedAmount ?? 0).toLocaleString('en-IN')}`,
      `Rs. ${Number(c.paidAmount ?? 0).toLocaleString('en-IN')}`,
      c.paymentStatus === 'Paid' ? 'Paid' : (c.approvalStatus || 'Pending'),
    ]);

    if (body.length === 0) {
      body.push(['—', 'No expense records found for the selected filters and month.', '', '', '', '', '', '', '', '', '']);
    } else {
      body.push([
        '',
        '',
        `TOTAL (${filteredClaims.length} ${filteredClaims.length === 1 ? 'CLAIM' : 'CLAIMS'})`,
        '',
        '',
        '',
        '',
        `Rs. ${totals.claimed.toLocaleString('en-IN')}`,
        `Rs. ${totals.approved.toLocaleString('en-IN')}`,
        `Rs. ${totals.paid.toLocaleString('en-IN')}`,
        '',
      ]);
    }

    autoTable(doc, {
      startY: 70,
      head: [headers],
      body,
      styles: { fontSize: 8, cellPadding: 4 },
      headStyles: { fillColor: [37, 99, 235], textColor: 255, fontStyle: 'bold' },
      margin: { left: 40, right: 40 },
    });

    doc.save(`Expense_Report_${compId}_${month}.pdf`);
    if (onToast) onToast('Expense report exported to PDF.');
  };

  const labelStyle = {
    fontSize: '12px',
    fontWeight: 500,
    color: '#64748b',
    marginBottom: '5px',
    display: 'block',
  };

  const selectStyle = {
    height: '38px',
    padding: '0 12px',
    borderRadius: '6px',
    border: '1px solid #cbd5e1',
    backgroundColor: '#ffffff',
    color: '#0f172a',
    fontSize: '13.5px',
    outline: 'none',
    width: '100%',
  };

  const actionBtnStyle = {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '6px',
    height: '33px',
    padding: '0 12px',
    borderRadius: '6px',
    border: 'none',
    backgroundColor: '#6b7280',
    color: '#ffffff',
    fontSize: '12.5px',
    fontWeight: 600,
    cursor: 'pointer',
    whiteSpace: 'nowrap',
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px', marginBottom: '18px' }}>
      {/* Clean Header (Matching Company-wise Billing Report) */}
      <div style={{ borderBottom: '1px solid #e2e8f0', paddingBottom: '14px' }}>
        <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 700, color: '#0f172a' }}>
          Reimbursement &amp; Expense Analytics
        </h2>
        <p style={{ margin: '4px 0 0', fontSize: '13px', color: '#64748b' }}>
          Analyze employee reimbursement claims by expense category, department, client site, and employee.
        </p>
      </div>

      {/* Separate Filters Grid (Matching other Reports) */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 215px))',
          gap: '12px',
          alignItems: 'end',
        }}
      >
        <div>
          <label style={labelStyle} htmlFor="exp-filter-category">Expense Category</label>
          <select
            id="exp-filter-category"
            style={selectStyle}
            value={selectedCategory}
            onChange={(e) => updateFilter(setSelectedCategory)(e.target.value)}
          >
            <option value="All Categories">All Categories</option>
            {categoryOptions.map((cat) => (
              <option key={cat} value={cat}>{cat}</option>
            ))}
          </select>
        </div>

        <div>
          <label style={labelStyle} htmlFor="exp-filter-department">Department</label>
          <select
            id="exp-filter-department"
            style={selectStyle}
            value={selectedDepartment}
            onChange={(e) => updateFilter(setSelectedDepartment)(e.target.value)}
          >
            <option value="All Departments">All Departments</option>
            {departmentOptions.map((dept) => (
              <option key={dept} value={dept}>{dept}</option>
            ))}
          </select>
        </div>

        <div>
          <label style={labelStyle} htmlFor="exp-filter-site">Client / Site</label>
          <select
            id="exp-filter-site"
            style={selectStyle}
            value={selectedSite}
            onChange={(e) => updateFilter(setSelectedSite)(e.target.value)}
          >
            <option value="All Sites">All Clients / Sites</option>
            {siteOptions.map((site) => (
              <option key={site} value={site}>{site}</option>
            ))}
          </select>
        </div>

        <div>
          <label style={labelStyle} htmlFor="exp-filter-employee">Employee</label>
          <select
            id="exp-filter-employee"
            style={selectStyle}
            value={selectedEmployee}
            onChange={(e) => updateFilter(setSelectedEmployee)(e.target.value)}
          >
            <option value="All Employees">All Employees</option>
            {employeeOptions.map((emp) => (
              <option key={emp.code} value={emp.code}>{emp.label}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Unified Month Stepper + 1-Click View (with loading state) + Inline Download Buttons Row */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            height: '33px',
            borderRadius: '6px',
            border: '1px solid #cbd5e1',
            overflow: 'hidden',
            backgroundColor: '#ffffff',
          }}
        >
          <button
            type="button"
            onClick={() => shiftMonth(-1)}
            title="Previous Month"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: '38px',
              height: '100%',
              border: 'none',
              backgroundColor: '#6b7280',
              color: '#ffffff',
              cursor: 'pointer',
            }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10" />
              <polyline points="12 8 8 12 12 16" />
              <line x1="16" y1="12" x2="8" y2="12" />
            </svg>
          </button>
          <span
            style={{
              padding: '0 16px',
              fontSize: '12.5px',
              fontWeight: 500,
              color: '#0f172a',
              letterSpacing: '0.3px',
              whiteSpace: 'nowrap',
              userSelect: 'none',
            }}
          >
            {formatMonthPill(month)}
          </span>
          <button
            type="button"
            onClick={() => shiftMonth(1)}
            title="Next Month"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: '38px',
              height: '100%',
              border: 'none',
              backgroundColor: '#6b7280',
              color: '#ffffff',
              cursor: 'pointer',
            }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10" />
              <polyline points="12 16 16 12 12 8" />
              <line x1="8" y1="12" x2="16" y2="12" />
            </svg>
          </button>
        </div>

        <button
          type="button"
          style={actionBtnStyle}
          onClick={handleViewReport}
          disabled={isLoading}
        >
          {isLoading ? (
            <RefreshCw size={14} className={reportStyles.spinIcon} />
          ) : (
            <CalendarDays size={14} />
          )}
          <span>{isLoading ? 'Loading...' : 'View'}</span>
        </button>

        <button type="button" style={actionBtnStyle} onClick={handleDownloadPdf}>
          <FileText size={14} />
          <span>Download (PDF)</span>
        </button>

        <button type="button" style={actionBtnStyle} onClick={handleDownloadExcel}>
          <FileSpreadsheet size={14} />
          <span>Download (EXCEL)</span>
        </button>

        <button type="button" style={actionBtnStyle} onClick={handleDownloadCsv}>
          <FileText size={14} />
          <span>Download (CSV)</span>
        </button>
      </div>

      {/* Report Table (shown on View click, matching other Reports) */}
      {isViewing && (
        <div className={reportStyles.tableWrap} style={{ overflowX: 'auto' }}>
          <table className={reportStyles.dataTable}>
            <thead>
              <tr>
                <th style={{ whiteSpace: 'nowrap' }}>Sr. No.</th>
                <th style={{ whiteSpace: 'nowrap' }}>Claim ID</th>
                <th style={{ whiteSpace: 'nowrap' }}>Employee</th>
                <th style={{ whiteSpace: 'nowrap' }}>Department</th>
                <th style={{ minWidth: '220px' }}>Client / Site</th>
                <th style={{ whiteSpace: 'nowrap' }}>Expense Category</th>
                <th style={{ whiteSpace: 'nowrap' }}>Expense Date</th>
                <th style={{ whiteSpace: 'nowrap', textAlign: 'right' }}>Claimed</th>
                <th style={{ whiteSpace: 'nowrap', textAlign: 'right' }}>Approved</th>
                <th style={{ whiteSpace: 'nowrap', textAlign: 'right' }}>Settled</th>
                <th style={{ whiteSpace: 'nowrap' }}>Status</th>
              </tr>
            </thead>
            <tbody>
              {filteredClaims.length === 0 ? (
                <tr>
                  <td colSpan={11} style={{ textAlign: 'center', padding: '28px', color: '#64748b' }}>
                    No expense records found for the selected filters and month.
                  </td>
                </tr>
              ) : (
                <>
                  {filteredClaims.map((c, idx) => (
                    <tr key={c._id || c.id || c.claimId || idx}>
                      <td style={{ whiteSpace: 'nowrap' }}>{idx + 1}</td>
                      <td style={{ whiteSpace: 'nowrap' }}><code>{c.claimId || '—'}</code></td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <strong>{c.employeeName || '—'}</strong>
                        <div style={{ fontSize: '11px', color: '#64748b' }}>
                          {c.employeeCode || c.employeeId || ''}
                        </div>
                      </td>
                      <td style={{ whiteSpace: 'nowrap' }}>{c.department || '—'}</td>
                      <td style={{ minWidth: '220px', maxWidth: '300px', whiteSpace: 'normal', wordBreak: 'break-word' }}>
                        {c.site || c.clientName || c.client || '—'}
                      </td>
                      <td style={{ whiteSpace: 'nowrap' }}>{c.expenseType || '—'}</td>
                      <td style={{ whiteSpace: 'nowrap' }}>{c.expenseDate ? String(c.expenseDate).slice(0, 10) : '—'}</td>
                      <td style={{ whiteSpace: 'nowrap', textAlign: 'right' }}>{formatCurrency(c.claimedAmount ?? c.amount)}</td>
                      <td style={{ whiteSpace: 'nowrap', textAlign: 'right', color: '#16a34a', fontWeight: 600 }}>{formatCurrency(c.approvedAmount)}</td>
                      <td style={{ whiteSpace: 'nowrap', textAlign: 'right', color: '#15803d', fontWeight: 700 }}>{formatCurrency(c.paidAmount)}</td>
                      <td style={{ whiteSpace: 'nowrap' }}>{c.paymentStatus === 'Paid' ? 'Paid' : (c.approvalStatus || 'Pending')}</td>
                    </tr>
                  ))}
                  <tr style={{ background: '#f8fafc', fontWeight: 700 }}>
                    <td colSpan={7} style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      TOTAL ({filteredClaims.length} {filteredClaims.length === 1 ? 'CLAIM' : 'CLAIMS'})
                    </td>
                    <td style={{ whiteSpace: 'nowrap', textAlign: 'right' }}>{formatCurrency(totals.claimed)}</td>
                    <td style={{ whiteSpace: 'nowrap', textAlign: 'right', color: '#16a34a' }}>{formatCurrency(totals.approved)}</td>
                    <td style={{ whiteSpace: 'nowrap', textAlign: 'right', color: '#15803d' }}>{formatCurrency(totals.paid)}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>—</td>
                  </tr>
                </>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

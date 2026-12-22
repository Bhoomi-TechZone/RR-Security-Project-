import React, { useState, useMemo } from 'react';
import styles from '../../pages/admin/Reimbursements.module.css';

export default function ReimbursementReports({ claims, expenseTypes, onExport, controlledView, hideToolbar = false }) {
  const [internalView, setInternalView] = useState('expense-type'); // 'expense-type', 'department', 'client-site', 'employee'
  const reportView = controlledView || internalView;
  const setReportView = setInternalView;

  // Aggregations
  const expenseTypeReport = useMemo(() => {
    const categoryMap = new Map();
    (expenseTypes || []).forEach((t) => {
      const key = String(t.name || '').trim().toLowerCase();
      if (key && !categoryMap.has(key)) {
        categoryMap.set(key, { name: t.name, code: t.code || 'GEN' });
      }
    });
    (claims || []).forEach((c) => {
      const key = String(c.expenseType || '').trim().toLowerCase();
      if (key && !categoryMap.has(key)) {
        categoryMap.set(key, { name: c.expenseType, code: 'GEN' });
      }
    });

    return Array.from(categoryMap.values()).map((t) => {
      const targetKey = String(t.name || '').trim().toLowerCase();
      const matched = (claims || []).filter(
        (c) => String(c.expenseType || '').trim().toLowerCase() === targetKey
      );
      const totalClaimed = matched.reduce((s, c) => s + (Number(c.claimedAmount ?? c.amount) || 0), 0);
      const totalApproved = matched.reduce((s, c) => s + (Number(c.approvedAmount) || 0), 0);
      const totalPaid = matched.reduce((s, c) => s + (Number(c.paidAmount) || 0), 0);
      return {
        name: t.name,
        code: t.code,
        count: matched.length,
        totalClaimed,
        totalApproved,
        totalPaid
      };
    });
  }, [claims, expenseTypes]);

  const departmentReport = useMemo(() => {
    const depts = Array.from(new Set((claims || []).map(c => c.department).filter(Boolean)));
    return depts.map(dept => {
      const matched = (claims || []).filter(c => c.department === dept);
      const totalClaimed = matched.reduce((s, c) => s + (Number(c.claimedAmount ?? c.amount) || 0), 0);
      const totalApproved = matched.reduce((s, c) => s + (Number(c.approvedAmount) || 0), 0);
      const totalPaid = matched.reduce((s, c) => s + (Number(c.paidAmount) || 0), 0);
      return {
        department: dept,
        count: matched.length,
        totalClaimed,
        totalApproved,
        totalPaid
      };
    });
  }, [claims]);

  const siteReport = useMemo(() => {
    const sites = Array.from(new Set((claims || []).map(c => c.site).filter(Boolean)));
    return sites.map(site => {
      const matched = (claims || []).filter(c => c.site === site);
      const client = matched[0]?.clientName || matched[0]?.client || '—';
      const totalClaimed = matched.reduce((s, c) => s + (Number(c.claimedAmount ?? c.amount) || 0), 0);
      const totalApproved = matched.reduce((s, c) => s + (Number(c.approvedAmount) || 0), 0);
      const totalPaid = matched.reduce((s, c) => s + (Number(c.paidAmount) || 0), 0);
      return {
        site,
        client,
        count: matched.length,
        totalClaimed,
        totalApproved,
        totalPaid
      };
    });
  }, [claims]);

  const employeeReport = useMemo(() => {
    const empIds = Array.from(new Set((claims || []).map(c => c.employeeCode || c.employeeId).filter(Boolean)));
    return empIds.map(code => {
      const matched = (claims || []).filter(c => (c.employeeCode || c.employeeId) === code);
      const name = matched[0]?.employeeName || code;
      const dept = matched[0]?.department || '';
      const totalClaimed = matched.reduce((s, c) => s + (Number(c.claimedAmount ?? c.amount) || 0), 0);
      const totalApproved = matched.reduce((s, c) => s + (Number(c.approvedAmount) || 0), 0);
      const totalPaid = matched.reduce((s, c) => s + (Number(c.paidAmount) || 0), 0);
      return {
        code,
        name,
        dept,
        count: matched.length,
        totalClaimed,
        totalApproved,
        totalPaid
      };
    });
  }, [claims]);

  return (
    <div className={styles.reportsContainer}>
      
      {/* Sub-nav view selector dropdown */}
      {!hideToolbar && (
        <div className={styles.toolbarCard}>
          <div className={styles.filtersGrid} style={{ paddingTop: 0, borderTop: 'none', maxWidth: '280px' }}>
            <div className={styles.filterGroup}>
              <label className={styles.filterLabel} htmlFor="reimbursement-report-view">Report View</label>
              <select
                id="reimbursement-report-view"
                className={styles.filterSelect}
                value={reportView}
                onChange={(e) => setReportView(e.target.value)}
              >
                <option value="expense-type">By Expense Category</option>
                <option value="department">By Department</option>
                <option value="client-site">By Client / Site</option>
                <option value="employee">By Employee</option>
              </select>
            </div>
          </div>
        </div>
      )}

      {/* Reports Table based on active subview */}
      <div className={styles.tableContainer}>
        {reportView === 'expense-type' && (
          <table className={styles.dataTable}>
            <thead>
              <tr>
                <th>Expense Category</th>
                <th>Code</th>
                <th>Total Claims Filed</th>
                <th>Total Claimed Amount</th>
                <th>Total Approved Amount</th>
                <th>Total Settled Amount</th>
              </tr>
            </thead>
            <tbody>
              {expenseTypeReport.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: '32px', color: '#64748b' }}>
                    No expense category data available for this company.
                  </td>
                </tr>
              ) : expenseTypeReport.map(r => (
                <tr key={`${r.code}-${r.name}`}>
                  <td><strong>{r.name}</strong></td>
                  <td><code>{r.code}</code></td>
                  <td>{r.count} claims</td>
                  <td>₹{r.totalClaimed.toLocaleString('en-IN')}</td>
                  <td style={{ color: '#16a34a', fontWeight: 600 }}>₹{r.totalApproved.toLocaleString('en-IN')}</td>
                  <td style={{ color: '#15803d', fontWeight: 700 }}>₹{r.totalPaid.toLocaleString('en-IN')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {reportView === 'department' && (
          <table className={styles.dataTable}>
            <thead>
              <tr>
                <th>Department</th>
                <th>Claims Submitted</th>
                <th>Total Claimed Amount</th>
                <th>Total Approved Amount</th>
                <th>Total Settled Amount</th>
              </tr>
            </thead>
            <tbody>
              {departmentReport.map(r => (
                <tr key={r.department}>
                  <td><strong>{r.department}</strong></td>
                  <td>{r.count} claims</td>
                  <td>₹{r.totalClaimed.toLocaleString()}</td>
                  <td style={{ color: '#16a34a', fontWeight: 600 }}>₹{r.totalApproved.toLocaleString()}</td>
                  <td style={{ color: '#15803d', fontWeight: 700 }}>₹{r.totalPaid.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {reportView === 'client-site' && (
          <table className={styles.dataTable}>
            <thead>
              <tr>
                <th>Site / Location</th>
                <th>Client Enterprise</th>
                <th>Claims Submitted</th>
                <th>Total Claimed</th>
                <th>Total Approved</th>
                <th>Total Paid</th>
              </tr>
            </thead>
            <tbody>
              {siteReport.map(r => (
                <tr key={r.site}>
                  <td><strong>{r.site}</strong></td>
                  <td>{r.client}</td>
                  <td>{r.count} claims</td>
                  <td>₹{r.totalClaimed.toLocaleString()}</td>
                  <td style={{ color: '#16a34a', fontWeight: 600 }}>₹{r.totalApproved.toLocaleString()}</td>
                  <td style={{ color: '#15803d', fontWeight: 700 }}>₹{r.totalPaid.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {reportView === 'employee' && (
          <table className={styles.dataTable}>
            <thead>
              <tr>
                <th>Employee Code</th>
                <th>Employee Name</th>
                <th>Department</th>
                <th>Claims Filed</th>
                <th>Total Claimed</th>
                <th>Total Approved</th>
                <th>Total Paid</th>
              </tr>
            </thead>
            <tbody>
              {employeeReport.map(r => (
                <tr key={r.code}>
                  <td><code>{r.code}</code></td>
                  <td><strong>{r.name}</strong></td>
                  <td>{r.dept}</td>
                  <td>{r.count} claims</td>
                  <td>₹{r.totalClaimed.toLocaleString()}</td>
                  <td style={{ color: '#16a34a', fontWeight: 600 }}>₹{r.totalApproved.toLocaleString()}</td>
                  <td style={{ color: '#15803d', fontWeight: 700 }}>₹{r.totalPaid.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

    </div>
  );
}

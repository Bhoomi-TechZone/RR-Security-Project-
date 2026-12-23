import React from 'react';
import { ChevronDown, CheckCircle2, XCircle, Clock, AlertCircle, CheckCheck, RefreshCw } from 'lucide-react';
import Dropdown from '../common/Dropdown';
import { usePermissions } from '../../context/PermissionContext';
import styles from '../../pages/admin/Reimbursements.module.css';

export default function ReimbursementTable({
  claims,
  onViewDetails,
  onApprove,
  onReject,
  onProcessPayment
}) {
  const { isAdmin, canApprove } = usePermissions();
  return (
    <div className={styles.tableContainer}>
      <table className={styles.dataTable}>
        <thead>
          <tr>
            <th>Claim ID</th>
            <th>Employee</th>
            <th>Department &amp; Site</th>
            <th>Expense Date</th>
            <th>Expense Type</th>
            <th>Claimed</th>
            <th>Approved</th>
            <th>Approval Status</th>
            <th>Payment</th>
            <th style={{ textAlign: 'right' }}>Actions</th>
          </tr>
        </thead>
        <tbody>
          {claims.length === 0 ? (
            <tr>
              <td colSpan={10} style={{ textAlign: 'center', padding: '40px', color: '#64748b' }}>
                No reimbursement claims found matching the filter criteria.
              </td>
            </tr>
          ) : (
            claims.map((claim) => (
              <tr key={claim._id || claim.id || claim.claimId}>
                <td style={{ whiteSpace: 'nowrap' }}>
                  <button
                    type="button"
                    className={styles.breadcrumbLink}
                    style={{ fontWeight: 700, color: '#4f46e5', fontFamily: 'Consolas, monospace' }}
                    onClick={() => onViewDetails(claim)}
                  >
                    {claim.claimId}
                  </button>
                  <div style={{ fontSize: '12px', fontWeight: 600, color: '#475569' }}>{claim.submittedDate || claim.expenseDate}</div>
                </td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  <div className={styles.empCell}>
                    <div className={styles.empAvatar}>
                      {(claim.employeeName || 'EM').split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase()}
                    </div>
                    <div className={styles.empInfo}>
                      <span className={styles.empName}>{claim.employeeName}</span>
                      <span className={styles.empCode}>{claim.employeeCode || claim.employeeId}</span>
                    </div>
                  </div>
                </td>
                <td>
                  <div style={{ fontWeight: 700, color: '#0f172a' }}>{claim.department || 'General'}</div>
                  <div style={{ fontSize: '12px', fontWeight: 500, color: '#334155' }}>{claim.site || 'Main Site'}</div>
                </td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  <span style={{ fontSize: '13px', fontWeight: 600, color: '#1e293b' }}>{claim.expenseDate}</span>
                </td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  <span style={{ fontSize: '12.5px', background: '#e2e8f0', color: '#1e293b', padding: '3px 9px', borderRadius: '4px', fontWeight: 600 }}>
                    {claim.expenseType}
                  </span>
                </td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  <span className={styles.amountVal}>₹{Number(claim.claimedAmount || claim.amount || 0).toLocaleString('en-IN')}</span>
                </td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  {Number(claim.approvedAmount || 0) > 0 ? (
                    <span className={styles.approvedAmountVal}>₹{Number(claim.approvedAmount).toLocaleString('en-IN')}</span>
                  ) : (
                    <span style={{ color: '#94a3b8', fontSize: '12.5px' }}>-</span>
                  )}
                </td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  <TableApprovalBadge status={claim.approvalStatus} pendingRole={claim.pendingApproverRole} />
                </td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  <TablePaymentBadge status={claim.paymentStatus} />
                </td>
                <td style={{ whiteSpace: 'nowrap', textAlign: 'right' }}>
                  <div className={styles.actionBtns}>
                    <Dropdown
                      align="right"
                      trigger={
                        <button
                          type="button"
                          className={styles.optionsActionBtn}
                          aria-label="Open claim actions"
                        >
                          <span>Options</span>
                          <ChevronDown size={13} />
                        </button>
                      }
                    >
                      <div className={styles.actionMenuList}>
                        <button
                          type="button"
                          className={styles.menuItemBtn}
                          onClick={() => onViewDetails(claim)}
                        >
                          View Details
                        </button>
                        {(claim.approvalStatus.includes('Pending') || claim.approvalStatus === 'Submitted') &&
                          canApprove('reimbursements') &&
                          (isAdmin || claim.canApproveCurrentLevel !== false) && (
                          <>
                            <button
                              type="button"
                              className={styles.menuItemBtn}
                              style={{ color: '#16a34a' }}
                              onClick={() => onApprove(claim)}
                            >
                              Approve Claim
                            </button>
                            <button
                              type="button"
                              className={styles.menuItemBtn}
                              style={{ color: '#dc2626' }}
                              onClick={() => onReject(claim)}
                            >
                              Reject Claim
                            </button>
                          </>
                        )}
                        {claim.approvalStatus === 'Approved' && claim.paymentStatus !== 'Paid' && (
                          <button
                            type="button"
                            className={styles.menuItemBtn}
                            style={{ color: '#2563eb' }}
                            onClick={() => onProcessPayment(claim)}
                          >
                            Process Payment
                          </button>
                        )}
                      </div>
                    </Dropdown>
                  </div>
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

function TableApprovalBadge({ status, pendingRole }) {
  if (status === 'Approved') {
    return <span className={`${styles.badge} ${styles.badgeApproved}`}><CheckCircle2 size={12} /> Approved</span>;
  }
  if (status.includes('Pending') || status === 'Submitted') {
    const label = pendingRole ? `Pending (${pendingRole})` : status;
    return <span className={`${styles.badge} ${styles.badgePending}`}><Clock size={12} /> {label}</span>;
  }
  if (status === 'Rejected') {
    return <span className={`${styles.badge} ${styles.badgeRejected}`}><XCircle size={12} /> Rejected</span>;
  }
  if (status === 'Sent Back') {
    return <span className={`${styles.badge} ${styles.badgeSentBack}`}><AlertCircle size={12} /> Sent Back</span>;
  }
  return <span className={styles.badge}>{status}</span>;
}

function TablePaymentBadge({ status }) {
  if (status === 'Paid') {
    return <span className={`${styles.badge} ${styles.badgePaid}`}><CheckCheck size={12} /> Paid</span>;
  }
  if (status === 'Processing') {
    return <span className={`${styles.badge} ${styles.badgeProcessing}`}><RefreshCw size={12} /> Processing</span>;
  }
  return <span className={`${styles.badge} ${styles.badgeUnpaid}`}><Clock size={12} /> Unpaid</span>;
}

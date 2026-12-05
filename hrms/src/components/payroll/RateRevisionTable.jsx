import React from 'react';
import { Eye, Edit2, Check, X } from 'lucide-react';
import Avatar from '../common/Avatar';
import StatusBadge from '../common/StatusBadge';
import styles from './RateRevisionTable.module.css';

function formatShortDate(val) {
  if (!val) return '—';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).replace(/\s+/g, '-');
}

export default function RateRevisionTable({
  revisions,
  records,
  onView,
  onEdit,
  onApprove,
  onReject
}) {
  const data = records || revisions || [];

  return (
    <div className={styles.tableCard}>
      <div className={styles.tableWrapper}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Revision ID</th>
              <th>Employee</th>
              <th>Old Rate</th>
              <th>New Rate</th>
              <th>Effective From</th>
              <th>Status</th>
              <th style={{ textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {data.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', padding: '40px', color: '#64748b' }}>
                  No rate revision records found.
                </td>
              </tr>
            ) : (
              data.map((rev) => {
                const revId = rev.revisionId || rev.id;
                const empCode =
                  rev.employeeCode ||
                  (rev.employeeId && !/^[a-f0-9]{24}$/i.test(String(rev.employeeId))
                    ? rev.employeeId
                    : null);
                const status = rev.status || rev.revisionStatus || 'Pending Approval';
                const rateDiff = rev.rateDifference ?? ((rev.newRate || 0) - (rev.oldRate || 0));

                return (
                  <tr key={rev.id || rev.revisionId}>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <button
                        type="button"
                        className={styles.empId}
                        onClick={() => onView && onView(rev)}
                      >
                        {revId}
                      </button>
                      <div className={styles.subText}>{formatShortDate(rev.createdAt)}</div>
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <div className={styles.employeeCell}>
                        <Avatar name={rev.employeeName} size="sm" status={null} />
                        <div className={styles.empInfo}>
                          <span className={styles.empName}>{rev.employeeName}</span>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            {empCode && (
                              <span className={styles.empCodeBadge}>{empCode}</span>
                            )}
                            {rev.designation && (
                              <span className={styles.subText}>{rev.designation}</span>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <span className={styles.monoMuted}>
                        ₹{Number(rev.oldRate || 0).toLocaleString()}
                      </span>
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <strong className={styles.monoStrong}>
                        ₹{Number(rev.newRate || 0).toLocaleString()}
                      </strong>
                      <div className={rateDiff >= 0 ? styles.diffPositive : styles.diffNegative} style={{ fontSize: '11.5px', marginTop: '2px' }}>
                        {rateDiff >= 0 ? '+' : ''}₹{Number(rateDiff).toLocaleString()}
                      </div>
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <span className={styles.dateText}>{formatShortDate(rev.effectiveFrom)}</span>
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <StatusBadge status={status} />
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '5px', justifyContent: 'flex-end' }}>
                        {/* View Button */}
                        <button
                          type="button"
                          className={styles.actionBtn}
                          title="View Revision Details"
                          onClick={() => onView && onView(rev)}
                        >
                          <Eye size={13} />
                        </button>

                        {/* Edit Button (Draft / Pending) */}
                        {(status === 'Draft' || status === 'Pending' || status === 'Pending Approval') && onEdit && (
                          <button
                            type="button"
                            className={styles.actionBtn}
                            title="Edit Revision"
                            onClick={() => onEdit(rev)}
                          >
                            <Edit2 size={13} />
                          </button>
                        )}

                        {/* Approve Button */}
                        {(status === 'Pending' || status === 'Pending Approval') && onApprove && (
                          <button
                            type="button"
                            className={styles.actionBtn}
                            style={{ color: '#16a34a' }}
                            title="Approve Rate Revision"
                            onClick={() => onApprove(rev)}
                          >
                            <Check size={13} />
                          </button>
                        )}

                        {/* Reject Button */}
                        {(status === 'Pending' || status === 'Pending Approval') && onReject && (
                          <button
                            type="button"
                            className={styles.actionBtn}
                            style={{ color: '#dc2626' }}
                            title="Reject Rate Revision"
                            onClick={() => onReject(rev)}
                          >
                            <X size={13} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

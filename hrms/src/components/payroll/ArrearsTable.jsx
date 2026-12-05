import React from 'react';
import { Eye, Plus, CheckCheck, RefreshCw } from 'lucide-react';
import Avatar from '../common/Avatar';
import styles from './ArrearsTable.module.css';

export default function ArrearsTable({
  arrears,
  records,
  onView,
  onRecalculate,
  onIncludeInPayroll
}) {
  const data = records || arrears || [];

  return (
    <div className={styles.tableCard}>
      <div className={styles.tableWrapper}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Arrear ID</th>
              <th>Employee</th>
              <th>Arrear Month</th>
              <th>Rate Change</th>
              <th>Arrear Amount</th>
              <th>Status</th>
              <th style={{ textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {data.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', padding: '40px', color: '#64748b' }}>
                  No arrears records generated.
                </td>
              </tr>
            ) : (
              data.map((arr) => {
                const arrId = arr.arrearId || arr.id;
                const empCode =
                  arr.employeeCode ||
                  (arr.employeeId && !/^[a-f0-9]{24}$/i.test(String(arr.employeeId))
                    ? arr.employeeId
                    : null);
                const revRate = arr.revisedRate ?? arr.newRate ?? ((arr.oldRate || 0) + (arr.difference || arr.rateDifference || 0));
                const diff = arr.difference ?? arr.rateDifference ?? (revRate - (arr.oldRate || 0));
                const days = arr.applicableDays || 30;
                const amount = arr.arrearAmount ?? Math.round((diff / 30) * days);
                const pStatus = arr.payrollStatus || 'Pending Calculation';

                return (
                  <tr key={arr.id || arr.arrearId}>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <button
                        type="button"
                        className={styles.empId}
                        onClick={() => onView && onView(arr)}
                      >
                        {arrId}
                      </button>
                      {arr.revisionId && (
                        <div className={styles.subText}>From {arr.revisionId}</div>
                      )}
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <div className={styles.employeeCell}>
                        <Avatar name={arr.employeeName} size="sm" status={null} />
                        <div className={styles.empInfo}>
                          <span className={styles.empName}>{arr.employeeName}</span>
                          <div className={styles.empSubRow}>
                            {empCode && (
                              <span className={styles.empCodeBadge}>{empCode}</span>
                            )}
                            {arr.designation && (
                              <span className={styles.subText}>{arr.designation}</span>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <span className={styles.monthText}>{arr.arrearMonth || 'August 2026'}</span>
                      <div className={styles.subText}>{days} Days</div>
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span className={styles.monoMuted}>₹{Number(arr.oldRate || 0).toLocaleString()}</span>
                        <span className={styles.subText}>→</span>
                        <strong className={styles.monoStrong}>₹{Number(revRate || 0).toLocaleString()}</strong>
                      </div>
                      <div className={styles.diffPositive} style={{ fontSize: '11.5px', marginTop: '2px' }}>
                        +₹{Number(diff || 0).toLocaleString()} diff
                      </div>
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <strong className={styles.arrearAmountText}>
                        ₹{Number(amount || 0).toLocaleString()}
                      </strong>
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <span
                        className={`${styles.statusPill} ${
                          pStatus === 'Included in Payroll'
                            ? styles.statusSynced
                            : pStatus === 'Calculated'
                            ? styles.statusCalc
                            : styles.statusPending
                        }`}
                      >
                        {pStatus}
                      </span>
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '5px', justifyContent: 'flex-end' }}>
                        {/* View Button */}
                        <button
                          type="button"
                          className={styles.actionBtn}
                          title="View Arrear Breakdown"
                          onClick={() => onView && onView(arr)}
                        >
                          <Eye size={13} />
                        </button>

                        {/* Recalculate */}
                        {pStatus !== 'Included in Payroll' && onRecalculate && (
                          <button
                            type="button"
                            className={styles.actionBtn}
                            title="Recalculate Days & Arrear"
                            onClick={() => onRecalculate(arr)}
                          >
                            <RefreshCw size={13} />
                          </button>
                        )}

                        {/* Include in Payroll */}
                        {pStatus === 'Calculated' && onIncludeInPayroll && (
                          <button
                            type="button"
                            className={styles.actionBtn}
                            style={{ color: '#16a34a', background: '#f0fdf4', borderColor: '#bbf7d0' }}
                            title="Include in Payroll Batch"
                            onClick={() => onIncludeInPayroll(arr)}
                          >
                            <Plus size={13} />
                          </button>
                        )}

                        {pStatus === 'Included in Payroll' && (
                          <span style={{ fontSize: '11px', color: '#15803d', display: 'flex', alignItems: 'center', gap: '2px', fontWeight: 600 }}>
                            <CheckCheck size={13} /> Synced
                          </span>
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

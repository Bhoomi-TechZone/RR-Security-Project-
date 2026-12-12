import React from 'react';
import { Eye, Download, Printer, PlusCircle } from 'lucide-react';
import Avatar from '../common/Avatar';
import { formatRupee } from '../../utils/payrollUtils';
import styles from './SalarySlipsTable.module.css';

export default function SalarySlipsTable({
  slips = [],
  onViewSlip,
  onDownloadSlip,
  onPrintSlip,
  onGenerateSingleSlip
}) {
  return (
    <div className={styles.tableCard}>
      <div className={styles.tableResponsive}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Employee</th>
              <th>Employee ID</th>
              <th>Client</th>
              <th>Salary Month</th>
              <th>Gross Salary</th>
              <th>Deductions</th>
              <th>Net Salary</th>
              <th>Slip Status</th>
              <th>Generated Date</th>
              <th className={styles.thActions}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {slips.map((slip) => {
              const isGenerated = ['generated', 'published', 'emailed'].includes(slip.status?.toLowerCase());
              const isProvisional = slip.isProvisional !== undefined ? Boolean(slip.isProvisional) : (slip.periodStatus !== 'Closed');

              return (
                <tr key={slip.id} className={styles.row}>
                  <td>
                    <div
                      className={styles.employeeCell}
                      onClick={() => isGenerated && onViewSlip(slip)}
                      role="button"
                      tabIndex={0}
                    >
                      <Avatar initials={slip.initials || slip.employeeName?.slice(0, 2)?.toUpperCase()} name={slip.employeeName} size="sm" />
                      <div className={styles.empInfo}>
                        <span className={styles.empName}>{slip.employeeName}</span>
                        <span className={styles.empSub}>{slip.designation}</span>
                      </div>
                    </div>
                  </td>
                  <td>
                    <span className={styles.idCode}>{slip.employeeId}</span>
                  </td>
                  <td>
                    <span className={styles.clientText} title={slip.clientName || 'General'}>
                      {slip.clientName || 'General'}
                    </span>
                  </td>
                  <td>{slip.monthLabel || slip.salaryMonth || slip.month}</td>
                  <td>{formatRupee(slip.grossSalary ?? slip.earnings?.grossSalary ?? slip.earnings?.totalGross ?? 0)}</td>
                  <td className={styles.deductText}>-{formatRupee(slip.totalDeductions ?? slip.deductions?.totalDeductions ?? 0)}</td>
                  <td>
                    <strong className={styles.netText}>{formatRupee(slip.netSalary ?? 0)}</strong>
                  </td>
                  <td>
                    {isGenerated ? (
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                        <span className={styles.badgeGenerated}>{slip.status === 'Published' ? 'Published' : 'Generated'}</span>
                        {isProvisional && (
                          <span
                            style={{
                              fontSize: '10px',
                              fontWeight: 700,
                              padding: '2px 6px',
                              borderRadius: '4px',
                              background: '#fef3c7',
                              color: '#b45309',
                              border: '1px solid #fcd34d',
                            }}
                            title="Period is currently Open. Close the period under Payroll > Periods to finalize."
                          >
                            Provisional
                          </span>
                        )}
                      </div>
                    ) : (
                      <span className={styles.badgePending}>Pending</span>
                    )}
                  </td>
                  <td>
                    <span className={styles.dateText}>{slip.generatedDate || '—'}</span>
                  </td>
                  <td className={styles.tdActions}>
                    <div className={styles.actionBtns}>
                      {isGenerated ? (
                        <>
                          <button
                            type="button"
                            className={styles.viewBtn}
                            onClick={() => onViewSlip(slip)}
                            title="View Salary Slip"
                          >
                            <Eye size={15} />
                            <span>View</span>
                          </button>
                          <button
                            type="button"
                            className={styles.iconBtn}
                            onClick={() => onDownloadSlip(slip)}
                            title="Download PDF"
                          >
                            <Download size={14} />
                          </button>
                          <button
                            type="button"
                            className={styles.iconBtn}
                            onClick={() => onPrintSlip(slip)}
                            title="Print Slip"
                          >
                            <Printer size={14} />
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          className={styles.generateBtn}
                          onClick={() => onGenerateSingleSlip(slip)}
                          title="Generate Salary Slip"
                        >
                          <PlusCircle size={14} />
                          <span>Generate</span>
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile list */}
      <div className={styles.mobileList}>
        {slips.map((slip) => {
          const isGenerated = ['generated', 'published', 'emailed'].includes(slip.status?.toLowerCase());

          return (
            <div key={slip.id} className={styles.mobileCard}>
              <div className={styles.mobileCardHeader}>
                <div className={styles.employeeCell}>
                  <Avatar initials={slip.initials} name={slip.employeeName} size="sm" />
                  <div>
                    <span className={styles.empName}>{slip.employeeName}</span>
                    <span className={styles.idCode}>{slip.employeeId}</span>
                  </div>
                </div>
                {isGenerated ? (
                  <span className={styles.badgeGenerated}>Generated</span>
                ) : (
                  <span className={styles.badgePending}>Pending</span>
                )}
              </div>

              <div className={styles.mobileGrid}>
                <div className={styles.mobileRow}>
                  <span>Client</span>
                  <span>{slip.clientName}</span>
                </div>
                <div className={styles.mobileRow}>
                  <span>Month</span>
                  <span>{slip.salaryMonth}</span>
                </div>
                <div className={styles.mobileRow}>
                  <span>Gross Salary</span>
                  <span>{formatRupee(slip.earnings?.grossSalary)}</span>
                </div>
                <div className={styles.mobileRow}>
                  <span>Deductions</span>
                  <span className={styles.deductText}>-{formatRupee(slip.deductions?.totalDeductions)}</span>
                </div>
                <div className={`${styles.mobileRow} ${styles.mobileNetRow}`}>
                  <span>Net Salary</span>
                  <strong className={styles.netText}>{formatRupee(slip.netSalary)}</strong>
                </div>
              </div>

              <div className={styles.mobileActions}>
                {isGenerated ? (
                  <>
                    <button
                      type="button"
                      className={styles.mobilePrimaryBtn}
                      onClick={() => onViewSlip(slip)}
                    >
                      <Eye size={14} />
                      <span>View Slip</span>
                    </button>
                    <button
                      type="button"
                      className={styles.mobileOutlineBtn}
                      onClick={() => onDownloadSlip(slip)}
                    >
                      <Download size={14} />
                    </button>
                    <button
                      type="button"
                      className={styles.mobileOutlineBtn}
                      onClick={() => onPrintSlip(slip)}
                    >
                      <Printer size={14} />
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className={styles.mobilePrimaryBtn}
                    onClick={() => onGenerateSingleSlip(slip)}
                  >
                    <PlusCircle size={14} />
                    <span>Generate Slip</span>
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

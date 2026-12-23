import React from 'react';
import { Check } from 'lucide-react';
import styles from '../../pages/admin/Reimbursements.module.css';

export default function ReimbursementApprovalStepper({ claim }) {
  const configuredLevels = Array.isArray(claim?.approvalLevels) && claim.approvalLevels.length > 0
    ? claim.approvalLevels
    : [
        { level: 1, role: 'Reporting Manager', status: 'Pending' },
        { level: 2, role: 'HR', status: 'Pending' },
        { level: 3, role: 'Accounts', status: 'Pending' },
      ];

  const steps = [
    { title: 'Submitted', key: 'Submitted', status: 'completed' },
    ...configuredLevels.map((lvl) => {
      let stepStatus = 'inactive';
      if (claim?.paymentStatus === 'Paid' || claim?.approvalStatus === 'Approved') {
        stepStatus = lvl.status === 'Rejected' ? 'rejected' : 'completed';
      } else if (lvl.status === 'Approved') {
        stepStatus = 'completed';
      } else if (lvl.status === 'Rejected') {
        stepStatus = 'rejected';
      } else if (
        Number(claim?.currentApprovalLevel) === Number(lvl.level) &&
        claim?.approvalStatus !== 'Withdrawn'
      ) {
        stepStatus = 'active';
      }
      return {
        title: `L${lvl.level}: ${lvl.role}`,
        key: `level-${lvl.level}`,
        status: stepStatus,
      };
    }),
    {
      title: 'Settled / Paid',
      key: 'Paid',
      status:
        claim?.paymentStatus === 'Paid'
          ? 'completed'
          : claim?.approvalStatus === 'Approved'
            ? 'active'
            : 'inactive',
    },
  ];

  return (
    <div className={styles.stepperContainer}>
      {steps.map((step, idx) => {
        const status = step.status;
        return (
          <React.Fragment key={step.key}>
            <div className={styles.stepItem}>
              <div 
                className={`
                  ${styles.stepCircle}
                  ${status === 'completed' ? styles.stepCircleCompleted : ''}
                  ${status === 'active' ? styles.stepCircleActive : ''}
                `}
                style={status === 'rejected' ? { background: '#dc2626', color: 'white' } : {}}
              >
                {status === 'completed' ? <Check size={14} /> : (idx + 1)}
              </div>
              <span className={styles.stepTitle}>{step.title}</span>
            </div>
            {idx < steps.length - 1 && (
              <div className={`${styles.stepLine} ${status === 'completed' ? styles.stepLineCompleted : ''}`} />
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
}

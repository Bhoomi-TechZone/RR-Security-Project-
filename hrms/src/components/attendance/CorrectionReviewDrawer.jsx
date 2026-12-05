import React, { useState } from 'react';
import { X, CheckCircle, XCircle, Clock, ArrowRight } from 'lucide-react';
import { formatTime } from '../../data/attendanceData';
import { formatCorrectionDateTime } from '../../data/attendanceCorrectionData';
import styles from './CorrectionReviewDrawer.module.css';

function CorrectionReviewDrawer({ request, onClose, onApprove, onReject }) {
  const [rejectReason, setRejectReason] = useState('');
  const [showRejectInput, setShowRejectInput] = useState(false);
  const [rejectError, setRejectError] = useState('');

  if (!request) return null;

  const targetId = request._id || request.id || request.correctionId;

  const handleReject = () => {
    if (!rejectReason.trim()) {
      setRejectError('Please provide a rejection reason.');
      return;
    }
    onReject(targetId, rejectReason);
  };

  return (
    <>
      <div className={styles.backdrop} onClick={onClose} />
      <div className={styles.drawer}>
        <div className={styles.header}>
          <div>
            <h3 className={styles.title}>Review Correction</h3>
            <p className={styles.subtitle}>ID: {targetId || '—'}</p>
          </div>
          <button type="button" className={styles.closeBtn} onClick={onClose} aria-label="Close">
            <X size={15} />
          </button>
        </div>

        {/* Employee */}
        <div className={styles.empSection}>
          <div className={styles.avatar}>{request.initials || 'EM'}</div>
          <div>
            <div className={styles.empNameRow}>
              <span className={styles.empName}>{request.employeeName}</span>
              {(request.employeeId || request.employeeCode) && (
                <span className={styles.empCodeBadge}>
                  {request.employeeId || request.employeeCode}
                </span>
              )}
            </div>
            <div className={styles.empMeta}>
              {[request.companyName || request.clientName, request.site || 'Main Site']
                .filter(Boolean)
                .join(' · ')}
            </div>
            <div className={styles.empMeta}>Date: {request.date || '—'}</div>
          </div>
        </div>

        {/* Comparison */}
        <div className={styles.section}>
          <div className={styles.sectionTitle}>Attendance Comparison</div>
          <div className={styles.compareGrid}>
            <div className={styles.compareCol}>
              <div className={styles.compareHeader}>Original</div>
              <div className={styles.compareRow}>
                <Clock size={13} />
                In: <strong>{formatTime(request.originalCheckIn)}</strong>
              </div>
              <div className={styles.compareRow}>
                <Clock size={13} />
                Out: <strong>{formatTime(request.originalCheckOut)}</strong>
              </div>
              <div className={styles.compareRow}>
                Status: <strong>{request.originalStatus || 'Pending'}</strong>
              </div>
            </div>
            <div className={styles.arrowCol}>
              <ArrowRight size={20} className={styles.arrow} />
            </div>
            <div className={`${styles.compareCol} ${styles.requestedCol}`}>
              <div className={styles.compareHeader}>Requested</div>
              <div className={styles.compareRow}>
                <Clock size={13} />
                In: <strong>{formatTime(request.requestedCheckIn)}</strong>
              </div>
              <div className={styles.compareRow}>
                <Clock size={13} />
                Out: <strong>{formatTime(request.requestedCheckOut)}</strong>
              </div>
            </div>
          </div>
        </div>

        {/* Reason */}
        <div className={styles.section}>
          <div className={styles.sectionTitle}>Employee's Reason</div>
          <div className={styles.reasonBox}>{request.reason || 'No reason provided.'}</div>
        </div>

        {/* Submitted info */}
        <div className={styles.section}>
          <div className={styles.metaRow}>
            <span>Submitted by</span>
            <span>{request.submittedBy || request.employeeName || 'Employee'}</span>
          </div>
          <div className={styles.metaRow}>
            <span>Submitted at</span>
            <span>{formatCorrectionDateTime(request.submittedAt || request.createdAt)}</span>
          </div>
        </div>

        {/* Reject input */}
        {showRejectInput && (
          <div className={styles.section}>
            <div className={styles.sectionTitle}>Rejection Reason</div>
            <textarea
              className={styles.rejectInput}
              placeholder="Provide a reason for rejection…"
              rows={3}
              value={rejectReason}
              onChange={(e) => { setRejectReason(e.target.value); setRejectError(''); }}
            />
            {rejectError && <p className={styles.errorText}>{rejectError}</p>}
          </div>
        )}

        {/* Actions */}
        <div className={styles.actions}>
          {!showRejectInput ? (
            <>
              <button className={styles.rejectBtn} onClick={() => setShowRejectInput(true)}>
                <XCircle size={13} /> Reject
              </button>
              <button className={styles.approveBtn} onClick={() => onApprove(targetId)}>
                <CheckCircle size={13} /> Approve
              </button>
            </>
          ) : (
            <>
              <button className={styles.cancelRejectBtn} onClick={() => { setShowRejectInput(false); setRejectReason(''); }}>
                Cancel
              </button>
              <button className={styles.confirmRejectBtn} onClick={handleReject}>
                Confirm Rejection
              </button>
            </>
          )}
        </div>
      </div>
    </>
  );
}

export default CorrectionReviewDrawer;

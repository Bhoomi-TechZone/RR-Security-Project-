import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useLocation, Link } from 'react-router-dom';
import { AlertCircle, Download, Loader2, RefreshCw } from 'lucide-react';
import * as XLSX from 'xlsx';
import AdminLayout from '../../components/layout/AdminLayout';
import Toast from '../../components/common/Toast';
import CorrectionRequests from '../../components/attendance/CorrectionRequests';
import CorrectionReviewDrawer from '../../components/attendance/CorrectionReviewDrawer';
import { useCompany } from '../../context/CompanyContext';
import attendanceService from '../../services/attendanceService';
import styles from './CorrectionRequestsPage.module.css';

const getRequestSource = (req) => {
  const raw = String(req?.source || req?.attendanceType || req?.mode || '').toLowerCase();
  if (raw.includes('biometric') || req?.deviceName || req?.terminalId || req?.terminal) {
    return 'biometric';
  }
  return 'manual';
};

function CorrectionRequestsPage() {
  const location = useLocation();
  const isUserView = location.pathname.startsWith('/user/');
  const { activeCompany } = useCompany();
  const compId = activeCompany?.companyId || activeCompany?.id || activeCompany?._id || '';

  const [corrections, setCorrections] = useState([]);
  const [sourceFilter, setSourceFilter] = useState('all');
  const [reviewRequest, setReviewRequest] = useState(null);
  const [toast, setToast] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const fetchCorrections = useCallback(async (manual = false) => {
    if (!compId) {
      setCorrections([]);
      setLoading(false);
      return;
    }
    if (manual) {
      setIsRefreshing(true);
    } else {
      setLoading(true);
    }

    try {
      const corrs = await attendanceService.getCorrectionRequests(compId);
      setCorrections(Array.isArray(corrs) ? corrs : []);
      if (manual) {
        setToast({ message: 'Correction requests refreshed from database.', type: 'info' });
      }
    } catch (err) {
      console.error('Could not fetch correction requests:', err);
      setCorrections([]);
      setToast({
        message: err?.message || 'Failed to load attendance correction requests.',
        type: 'error'
      });
    } finally {
      setLoading(false);
      if (manual) {
        setIsRefreshing(false);
      }
    }
  }, [compId]);

  useEffect(() => {
    setCorrections([]);
    setReviewRequest(null);
    fetchCorrections(false);
  }, [compId, fetchCorrections]);

  const filteredRequests = useMemo(() => {
    if (sourceFilter === 'all') return corrections;
    return (corrections || []).filter((req) => getRequestSource(req) === sourceFilter);
  }, [corrections, sourceFilter]);

  const showToast = (message, type = 'success') => {
    setToast({ message, type });
  };

  const handleApproveCorrection = async (corrId) => {
    try {
      await attendanceService.reviewCorrectionRequest(compId, corrId, 'approve');
      setCorrections((prev) =>
        prev.map((c) => {
          const id = c._id || c.id || c.correctionId;
          return id === corrId ? { ...c, status: 'approved' } : c;
        })
      );
      setReviewRequest(null);
      showToast('Attendance correction approved and updated in database.');
    } catch (err) {
      showToast(err?.message || 'Failed to approve correction request.', 'error');
    }
  };

  const handleRejectCorrection = async (corrId, reason) => {
    try {
      await attendanceService.reviewCorrectionRequest(compId, corrId, 'reject', reason);
      setCorrections((prev) =>
        prev.map((c) => {
          const id = c._id || c.id || c.correctionId;
          return id === corrId ? { ...c, status: 'rejected', rejectReason: reason } : c;
        })
      );
      setReviewRequest(null);
      showToast('Correction request rejected in database.', 'info');
    } catch (err) {
      showToast(err?.message || 'Failed to reject correction request.', 'error');
    }
  };

  const handleExport = () => {
    try {
      const exportData = (filteredRequests || []).map((c) => ({
        'Employee ID': c.employeeCode || c.employeeId || '—',
        'Employee Name': c.employeeName || '—',
        Source: getRequestSource(c) === 'biometric' ? 'Biometric' : 'Manual',
        Date: c.date || c.attendanceDate || '—',
        'Requested Check-In': c.requestedCheckIn || c.checkIn || '—',
        'Requested Check-Out': c.requestedCheckOut || c.checkOut || '—',
        Reason: c.reason || '—',
        Status: c.status || 'pending'
      }));

      const ws = XLSX.utils.json_to_sheet(exportData);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Correction Requests');
      XLSX.writeFile(wb, `Attendance_Correction_Requests_${new Date().toISOString().slice(0, 10)}.xlsx`);
      showToast(`Exported ${exportData.length} records successfully!`, 'success');
    } catch (err) {
      showToast('Export failed: ' + err.message, 'error');
    }
  };

  const content = (
    <div className={styles.container}>
      {toast && (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast(null)}
        />
      )}

      <div className={styles.pageHeader}>
        <div>
          <nav className={styles.breadcrumb} aria-label="Breadcrumb">
            <Link to={isUserView ? '/user/dashboard' : '/admin/dashboard'}>Home</Link>
            <span>/</span>
            <span>Workforce</span>
            <span>/</span>
            <span className={styles.activeBreadcrumb}>Correction Requests</span>
          </nav>
          <h1 className={styles.pageTitle}>
            <AlertCircle size={18} />
            <span>Correction Requests</span>
          </h1>
          <p className={styles.pageSubtitle}>
            Review and approve or reject manual and biometric attendance correction requests in one place.
          </p>
        </div>

        <div className={styles.headerActions}>
          <button
            type="button"
            className={styles.refreshIconBtn}
            onClick={() => fetchCorrections(true)}
            disabled={isRefreshing}
            title="Refresh"
            aria-label="Refresh"
          >
            <RefreshCw size={13} className={isRefreshing ? styles.spinIcon : ''} />
          </button>

          <button
            type="button"
            className={styles.optionsBtn}
            onClick={handleExport}
          >
            <Download size={13} />
            <span>Export Report</span>
          </button>
        </div>
      </div>

      {loading ? (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, padding: 48, background: '#fff', borderRadius: 10, border: '1px solid #e2e8f0', color: '#475569' }}>
          <Loader2 size={20} className={styles.spinIcon} />
          <span>Loading correction requests...</span>
        </div>
      ) : (
        <CorrectionRequests
          requests={filteredRequests}
          onReview={(req) => setReviewRequest(req)}
          sourceFilter={sourceFilter}
          onSourceChange={setSourceFilter}
        />
      )}

      <CorrectionReviewDrawer
        request={reviewRequest}
        onClose={() => setReviewRequest(null)}
        onApprove={handleApproveCorrection}
        onReject={handleRejectCorrection}
      />
    </div>
  );

  if (isUserView) {
    return content;
  }

  return <AdminLayout>{content}</AdminLayout>;
}

export default CorrectionRequestsPage;

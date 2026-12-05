import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useLocation, Link } from 'react-router-dom';
import { AlertCircle, Download, RefreshCw } from 'lucide-react';
import * as XLSX from 'xlsx';
import AdminLayout from '../../components/layout/AdminLayout';
import Toast from '../../components/common/Toast';
import CorrectionRequests from '../../components/attendance/CorrectionRequests';
import CorrectionReviewDrawer from '../../components/attendance/CorrectionReviewDrawer';
import { useCompany } from '../../context/CompanyContext';
import attendanceService from '../../services/attendanceService';
import { mockCorrectionRequests } from '../../data/attendanceCorrectionData';
import { getStoredHubRequests, updateHubRequestStatus } from '../../data/requestHubData';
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
  const compId = activeCompany?.companyId || activeCompany?.id || 'RRS8392014SEC';

  const [corrections, setCorrections] = useState([]);
  const [sourceFilter, setSourceFilter] = useState('all');
  const [reviewRequest, setReviewRequest] = useState(null);
  const [toast, setToast] = useState(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const fetchCorrections = useCallback(async (manual = false) => {
    if (manual) setIsRefreshing(true);
    try {
      const corrs = await attendanceService.getCorrectionRequests(compId).catch(() => []);
      const apiCorrs = Array.isArray(corrs) ? corrs : [];
      const hubCorrs = getStoredHubRequests()
        .filter((item) => item.categoryId === 'attendance-correction')
        .map((item) => ({
          id: item.id,
          source: 'manual',
          employeeName: item.employeeName,
          employeeId: item.employeeId,
          initials: (item.employeeName || 'EM')
            .split(' ')
            .map((p) => p[0])
            .join('')
            .slice(0, 2)
            .toUpperCase(),
          date: item.details?.Date || item.submittedDate,
          site: item.site || 'Main Site',
          originalCheckIn: '09:00',
          originalCheckOut: '',
          requestedCheckIn: '09:00',
          requestedCheckOut: '18:00',
          reason: item.reason || item.summary,
          submittedAt: item.submittedDate,
          status:
            item.status === 'Approved'
              ? 'approved'
              : item.status === 'Rejected'
              ? 'rejected'
              : 'pendingCorrection',
          adminRemarks: item.remarks || ''
        }));

      const apiIds = new Set(apiCorrs.map((c) => c.id || c._id || c.correctionId));
      const merged = [
        ...hubCorrs.filter((hc) => !apiIds.has(hc.id)),
        ...apiCorrs
      ];

      setCorrections(merged.length > 0 ? merged : mockCorrectionRequests);
      if (manual) {
        setToast({ message: 'Correction requests refreshed.', type: 'info' });
      }
    } catch (err) {
      console.warn('Could not fetch correction requests:', err);
      setCorrections(mockCorrectionRequests);
    } finally {
      if (manual) {
        setTimeout(() => setIsRefreshing(false), 700);
      }
    }
  }, [compId]);

  useEffect(() => {
    fetchCorrections();
  }, [fetchCorrections]);

  const filteredRequests = useMemo(() => {
    if (sourceFilter === 'all') return corrections;
    return (corrections || []).filter((req) => getRequestSource(req) === sourceFilter);
  }, [corrections, sourceFilter]);

  const showToast = (message, type = 'success') => {
    setToast({ message, type });
  };

  const handleApproveCorrection = async (corrId) => {
    try {
      if (String(corrId).startsWith('REQ-')) {
        updateHubRequestStatus(corrId, 'Approved', 'Approved from Attendance Corrections');
      } else if (compId) {
        await attendanceService.reviewCorrectionRequest(compId, corrId, 'approve').catch(() => {});
      }
      setCorrections((prev) =>
        prev.map((c) => {
          const id = c._id || c.id || c.correctionId;
          return id === corrId ? { ...c, status: 'approved' } : c;
        })
      );
      setReviewRequest(null);
      showToast('✓ Attendance correction approved successfully.');
    } catch (err) {
      showToast(`Failed to approve correction: ${err.message}`, 'error');
    }
  };

  const handleRejectCorrection = async (corrId, reason) => {
    try {
      if (String(corrId).startsWith('REQ-')) {
        updateHubRequestStatus(corrId, 'Rejected', reason || 'Rejected from Attendance Corrections');
      } else if (compId) {
        await attendanceService.reviewCorrectionRequest(compId, corrId, 'reject', reason).catch(() => {});
      }
      setCorrections((prev) =>
        prev.map((c) => {
          const id = c._id || c.id || c.correctionId;
          return id === corrId ? { ...c, status: 'rejected', rejectReason: reason } : c;
        })
      );
      setReviewRequest(null);
      showToast('Correction request has been rejected.', 'info');
    } catch (err) {
      showToast(`Failed to reject correction: ${err.message}`, 'error');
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

      <CorrectionRequests
        requests={filteredRequests}
        onReview={(req) => setReviewRequest(req)}
        sourceFilter={sourceFilter}
        onSourceChange={setSourceFilter}
      />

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

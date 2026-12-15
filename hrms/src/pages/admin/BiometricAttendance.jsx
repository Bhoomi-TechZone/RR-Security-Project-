import React, { useState, useEffect, useCallback } from 'react';
import { useLocation, useSearchParams, Link } from 'react-router-dom';
import {
  RefreshCw,
  Download,
  Plus,
  Fingerprint,
  Server,
  Loader2
} from 'lucide-react';
import * as XLSX from 'xlsx';
import AdminLayout from '../../components/layout/AdminLayout';
import Toast from '../../components/common/Toast';
import CorrectionRequests from '../../components/attendance/CorrectionRequests';
import CorrectionReviewDrawer from '../../components/attendance/CorrectionReviewDrawer';
import DailyAttendanceView from '../../components/attendance/DailyAttendanceView';
import WeeklyAttendanceView from '../../components/attendance/WeeklyAttendanceView';
import MonthlyAttendanceView from '../../components/attendance/MonthlyAttendanceView';
import { useCompany } from '../../context/CompanyContext';
import attendanceService from '../../services/attendanceService';
import styles from './BiometricAttendance.module.css';

function BiometricAttendance() {
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const isUserView = location.pathname.startsWith('/user/');

  // Active company isolation
  const { activeCompany } = useCompany();
  const compId = activeCompany?.companyId || activeCompany?.id || activeCompany?._id || '';

  // Active Tab: daily | weekly | monthly | corrections
  const [activeTab, setActiveTab] = useState(() => {
    const t = searchParams.get('tab');
    if (t === 'weekly' || t === 'monthly' || t === 'corrections') return t;
    return 'daily';
  });

  useEffect(() => {
    const tabParam = searchParams.get('tab');
    if (tabParam === 'weekly' || tabParam === 'monthly' || tabParam === 'corrections') {
      setActiveTab(tabParam);
    } else if ((!tabParam || tabParam === 'daily') && activeTab !== 'daily') {
      setActiveTab('daily');
    }
  }, [searchParams, activeTab]);

  // Dynamic MongoDB State for Corrections tab
  const [corrections, setCorrections] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [terminals, setTerminals] = useState([]);
  const [punchMethods, setPunchMethods] = useState(['Biometric', 'QR', 'Remote', 'Face', 'Manual']);
  const [loadingCorrections, setLoadingCorrections] = useState(false);
  const [reviewRequest, setReviewRequest] = useState(null);

  const [isSyncing, setIsSyncing] = useState(false);
  const [isSavingPunch, setIsSavingPunch] = useState(false);
  const [toast, setToast] = useState(null);
  const [isTerminalsDrawerOpen, setIsTerminalsDrawerOpen] = useState(false);
  const [isManualModalOpen, setIsManualModalOpen] = useState(false);

  const [manualForm, setManualForm] = useState({
    employeeId: '',
    date: new Date().toISOString().slice(0, 10),
    direction: 'Check-In',
    method: 'Biometric',
    terminal: 'Attendance Terminal',
    time: '09:00'
  });

  const showToast = (message, type = 'success') => {
    setToast({ message, type });
  };

  const fetchCorrectionsContext = useCallback(async () => {
    if (!compId || activeTab !== 'corrections') return;
    setLoadingCorrections(true);
    try {
      const today = new Date().toISOString().slice(0, 10);
      const [corrs, dailyCtx] = await Promise.all([
        attendanceService.getCorrectionRequests(compId).catch(() => []),
        attendanceService.getDailyAttendanceContext(compId, today).catch(() => null)
      ]);
      setCorrections(Array.isArray(corrs) ? corrs : []);
      const empList = Array.isArray(dailyCtx?.employees) ? dailyCtx.employees : [];
      setEmployees(empList);
      setTerminals(Array.isArray(dailyCtx?.terminals) ? dailyCtx.terminals : []);
      if (Array.isArray(dailyCtx?.punchMethods) && dailyCtx.punchMethods.length > 0) {
        setPunchMethods(dailyCtx.punchMethods);
      }
      setManualForm((prev) => ({
        ...prev,
        employeeId: prev.employeeId || empList[0]?.employeeId || empList[0]?.code || ''
      }));
    } catch (err) {
      console.warn('Could not fetch biometric correction requests:', err);
      setCorrections([]);
    } finally {
      setLoadingCorrections(false);
    }
  }, [compId, activeTab]);

  useEffect(() => {
    setCorrections([]);
    setEmployees([]);
    setTerminals([]);
    setReviewRequest(null);
    setManualForm({
      employeeId: '',
      date: new Date().toISOString().slice(0, 10),
      direction: 'Check-In',
      method: 'Biometric',
      terminal: 'Attendance Terminal',
      time: '09:00'
    });
    fetchCorrectionsContext();
  }, [compId, fetchCorrectionsContext]);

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
      showToast('Attendance correction approved and synced to MongoDB.');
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

  const handleSyncDevices = async () => {
    setIsSyncing(true);
    try {
      await fetchCorrectionsContext();
      showToast('Synced attendance records and terminals from database.', 'success');
    } finally {
      setIsSyncing(false);
    }
  };

  const handleCreateManualPunch = async (e) => {
    e.preventDefault();
    if (!manualForm.employeeId || !manualForm.time || isSavingPunch) return;
    setIsSavingPunch(true);
    try {
      const res = await attendanceService.insertDailyPunch(compId, {
        employeeId: manualForm.employeeId,
        date: manualForm.date,
        time: manualForm.time,
        method: manualForm.method || 'Biometric',
        direction: manualForm.direction || '',
        terminal: manualForm.terminal || 'Manual Entry'
      });
      setIsManualModalOpen(false);
      showToast(res?.message || 'Punch saved to database.', 'success');
      await fetchCorrectionsContext();
    } catch (err) {
      showToast(err?.message || 'Failed to save punch.', 'error');
    } finally {
      setIsSavingPunch(false);
    }
  };

  const handleExport = () => {
    try {
      const exportData = (corrections || []).map((c) => ({
        'Employee ID': c.employeeCode || c.employeeId || '—',
        'Employee Name': c.employeeName || '—',
        Date: c.date || c.attendanceDate || '—',
        'Requested Check-In': c.requestedCheckIn || c.checkIn || '—',
        'Requested Check-Out': c.requestedCheckOut || c.checkOut || '—',
        Reason: c.reason || '—',
        Status: c.status || 'pending'
      }));

      const ws = XLSX.utils.json_to_sheet(exportData);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Correction Requests');
      XLSX.writeFile(wb, `Biometric_Correction_Requests_${new Date().toISOString().slice(0, 10)}.xlsx`);
      showToast(`Exported ${exportData.length} records successfully!`, 'success');
    } catch (err) {
      showToast('Export failed: ' + err.message, 'error');
    }
  };

  const content =
    activeTab === 'daily' ? (
      <DailyAttendanceView />
    ) : activeTab === 'weekly' ? (
      <WeeklyAttendanceView />
    ) : activeTab === 'monthly' ? (
      <MonthlyAttendanceView />
    ) : (
      <div className={styles.container}>
        {toast && (
          <Toast
            message={toast.message}
            type={toast.type}
            onClose={() => setToast(null)}
          />
        )}

        {/* Page Header */}
        <div className={styles.pageHeader}>
          <div>
            <nav className={styles.breadcrumb} aria-label="Breadcrumb">
              <Link to={isUserView ? '/user/dashboard' : '/admin/dashboard'}>Home</Link>
              <span>/</span>
              <span>Workforce</span>
              <span>/</span>
              <span className={styles.activeBreadcrumb}>Biometric Attendance</span>
            </nav>
            <div className={styles.titleRow}>
              <h1 className={styles.pageTitle}>
                <Fingerprint size={18} />
                <span>Correction Requests</span>
              </h1>
              <span className={styles.liveBadge}>
                <span className={styles.pulseDot} />
                {terminals.length} Active Terminal{terminals.length === 1 ? '' : 's'}
              </span>
            </div>
          </div>

          <div className={styles.headerActions}>
            <button
              type="button"
              className={styles.actionBtn}
              onClick={() => setIsTerminalsDrawerOpen(true)}
              title="Inspect active terminals for this company"
            >
              <Server size={15} color="#2563eb" />
              <span>Terminals ({terminals.length})</span>
            </button>

            <button
              type="button"
              className={`${styles.actionBtn} ${isSyncing ? styles.syncBtnRotating : ''}`}
              onClick={handleSyncDevices}
              disabled={isSyncing}
              title="Refresh from database"
            >
              <RefreshCw size={15} />
              <span>{isSyncing ? 'Refreshing...' : 'Refresh'}</span>
            </button>

            <button
              type="button"
              className={styles.actionBtn}
              onClick={handleExport}
              title="Export correction requests to Excel"
            >
              <Download size={15} />
              <span>Export Report</span>
            </button>

            <button
              type="button"
              className={styles.primaryBtn}
              onClick={() => setIsManualModalOpen(true)}
              title="Insert an attendance punch in database"
            >
              <Plus size={15} />
              <span>Manual Punch</span>
            </button>
          </div>
        </div>

        {/* CORRECTION REQUESTS */}
        <div className={styles.correctionsSection}>
          <div className={styles.correctionsHeader}>
            <div>
              <h2 className={styles.sectionHeading}>Attendance Correction Requests</h2>
              <p className={styles.sectionSub}>
                Review and approve or reject employee check-in / check-out correction requests and biometric mismatch appeals.
              </p>
            </div>
          </div>

          {loadingCorrections ? (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, padding: 48, background: '#fff', borderRadius: 10, border: '1px solid #e2e8f0', color: '#475569' }}>
              <Loader2 size={18} style={{ animation: 'spin 1s linear infinite' }} />
              <span>Loading correction requests...</span>
            </div>
          ) : (
            <CorrectionRequests
              requests={corrections}
              onReview={(req) => setReviewRequest(req)}
            />
          )}
        </div>

        {/* Drawer: Correction Review */}
        <CorrectionReviewDrawer
          request={reviewRequest}
          onClose={() => setReviewRequest(null)}
          onApprove={handleApproveCorrection}
          onReject={handleRejectCorrection}
        />

        {/* DRAWER: Active Company Terminals */}
        {isTerminalsDrawerOpen && (
          <div className={styles.drawerOverlay} onClick={() => setIsTerminalsDrawerOpen(false)}>
            <div className={styles.drawerContent} onClick={(e) => e.stopPropagation()}>
              <div className={styles.drawerHeader}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Server size={18} color="#2563eb" />
                  <h3 className={styles.drawerTitle}>Company Biometric Terminals</h3>
                </div>
                <button
                  type="button"
                  className={styles.drawerCloseBtn}
                  onClick={() => setIsTerminalsDrawerOpen(false)}
                >
                  ✕
                </button>
              </div>

              <div className={styles.drawerBody}>
                {terminals.length === 0 ? (
                  <p style={{ margin: 0, fontSize: 13, color: '#64748b' }}>
                    No biometric terminals recorded in attendance logs for this company today.
                  </p>
                ) : (
                  terminals.map((termName) => (
                    <div key={termName} className={styles.deviceCard}>
                      <div className={styles.deviceTopRow}>
                        <strong style={{ fontSize: 14, color: '#0f172a' }}>{termName}</strong>
                        <span className={styles.deviceStatusOnline}>● ACTIVE</span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* MODAL: Manual Punch Entry (DB-backed) */}
        {isManualModalOpen && (
          <div className={styles.modalOverlay} onClick={() => setIsManualModalOpen(false)}>
            <div className={styles.modalContent} onClick={(e) => e.stopPropagation()}>
              <div className={styles.modalHeader}>
                <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: '#0f172a' }}>
                  Add Attendance Punch
                </h3>
                <button
                  type="button"
                  className={styles.drawerCloseBtn}
                  onClick={() => setIsManualModalOpen(false)}
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleCreateManualPunch}>
                <div className={styles.modalBody}>
                  <div className={styles.formGroup}>
                    <label className={styles.formLabel}>Employee</label>
                    <select
                      className={styles.formInput}
                      required
                      value={manualForm.employeeId}
                      onChange={(e) => setManualForm({ ...manualForm, employeeId: e.target.value })}
                    >
                      <option value="">Select Employee</option>
                      {employees.map((emp) => (
                        <option key={emp.id || emp.code} value={emp.employeeId || emp.code}>
                          {emp.name} ({emp.code})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className={styles.formGroup}>
                    <label className={styles.formLabel}>Date</label>
                    <input
                      type="date"
                      required
                      className={styles.formInput}
                      value={manualForm.date}
                      onChange={(e) => setManualForm({ ...manualForm, date: e.target.value })}
                    />
                  </div>

                  <div className={styles.formGroup}>
                    <label className={styles.formLabel}>Punch Direction</label>
                    <select
                      className={styles.formInput}
                      value={manualForm.direction}
                      onChange={(e) => setManualForm({ ...manualForm, direction: e.target.value })}
                    >
                      <option value="">Auto</option>
                      <option value="Check-In">Check-In</option>
                      <option value="Check-Out">Check-Out</option>
                    </select>
                  </div>

                  <div className={styles.formGroup}>
                    <label className={styles.formLabel}>Punch Method</label>
                    <select
                      className={styles.formInput}
                      value={manualForm.method}
                      onChange={(e) => setManualForm({ ...manualForm, method: e.target.value })}
                    >
                      {punchMethods.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className={styles.formGroup}>
                    <label className={styles.formLabel}>Punch Time (HH:MM)</label>
                    <input
                      type="time"
                      required
                      className={styles.formInput}
                      value={manualForm.time}
                      onChange={(e) => setManualForm({ ...manualForm, time: e.target.value })}
                    />
                  </div>
                </div>

                <div className={styles.modalFooter}>
                  <button
                    type="button"
                    className={styles.actionBtn}
                    onClick={() => setIsManualModalOpen(false)}
                  >
                    Cancel
                  </button>
                  <button type="submit" className={styles.primaryBtn} disabled={isSavingPunch}>
                    {isSavingPunch ? 'Saving...' : 'Save Punch Log'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    );

  if (isUserView) {
    return content;
  }

  return <AdminLayout>{content}</AdminLayout>;
}

export default BiometricAttendance;

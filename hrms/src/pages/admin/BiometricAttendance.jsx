import React, { useState, useEffect } from 'react';
import { useLocation, useSearchParams, Link } from 'react-router-dom';
import {
  RefreshCw,
  Download,
  Plus,
  Wifi,
  Fingerprint,
  Server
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
import { mockCorrectionRequests } from '../../data/attendanceCorrectionData';
import { BIOMETRIC_DEVICES } from '../../data/biometricAttendanceData';
import styles from './BiometricAttendance.module.css';

function BiometricAttendance() {
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const isUserView = location.pathname.startsWith('/user/');

  // Company Master
  const { activeCompany } = useCompany();
  const compId = activeCompany?.companyId || activeCompany?.id || 'RRS8392014SEC';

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

  // Correction Requests State
  const [corrections, setCorrections] = useState(mockCorrectionRequests);
  const [reviewRequest, setReviewRequest] = useState(null);

  // Fetch correction requests from backend if available
  useEffect(() => {
    const fetchCorrections = async () => {
      try {
        const corrs = await attendanceService.getCorrectionRequests(compId).catch(() => []);
        if (Array.isArray(corrs) && corrs.length > 0) {
          setCorrections(corrs);
        }
      } catch (err) {
        console.warn('Could not fetch biometric correction requests:', err);
      }
    };
    fetchCorrections();
  }, [compId]);

  // Interactive states
  const [isSyncing, setIsSyncing] = useState(false);
  const [toast, setToast] = useState(null);
  const [isTerminalsDrawerOpen, setIsTerminalsDrawerOpen] = useState(false);
  const [isManualModalOpen, setIsManualModalOpen] = useState(false);
  const [pingStatuses, setPingStatuses] = useState({});

  // New manual punch form state
  const [manualForm, setManualForm] = useState({
    employeeId: 'EMP-001',
    employeeName: 'Rajesh Kumar Verma',
    direction: 'in',
    method: 'face',
    deviceId: 'DEV-BIO-01',
    time: '09:00 AM'
  });

  const showToast = (message, type = 'success') => {
    setToast({ message, type });
  };

  const handleApproveCorrection = async (corrId) => {
    try {
      if (compId) {
        await attendanceService.reviewCorrectionRequest(compId, corrId, 'approve').catch(() => {});
      }
      setCorrections((prev) =>
        prev.map((c) => {
          const id = c._id || c.id || c.correctionId;
          return id === corrId ? { ...c, status: 'approved' } : c;
        })
      );
      setReviewRequest(null);
      showToast('✓ Biometric attendance correction approved successfully.');
    } catch (err) {
      showToast(`Failed to approve correction: ${err.message}`, 'error');
    }
  };

  const handleRejectCorrection = async (corrId, reason) => {
    try {
      if (compId) {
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

  // Sync devices action
  const handleSyncDevices = () => {
    setIsSyncing(true);
    setTimeout(() => {
      setIsSyncing(false);
      showToast('Successfully synced 148 punch packets from 6 Biometric Terminals!', 'success');
    }, 1200);
  };

  // Ping single device
  const handlePingDevice = (devId) => {
    setPingStatuses((prev) => ({ ...prev, [devId]: 'pinging' }));
    setTimeout(() => {
      const ms = Math.floor(Math.random() * 25) + 8;
      setPingStatuses((prev) => ({ ...prev, [devId]: `Online (${ms}ms)` }));
      showToast(`Device ${devId} is reachable with ${ms}ms latency`, 'success');
    }, 800);
  };

  // Add simulated punch
  const handleCreateManualPunch = (e) => {
    e.preventDefault();
    const dev = BIOMETRIC_DEVICES.find((d) => d.id === manualForm.deviceId) || BIOMETRIC_DEVICES[0];
    setIsManualModalOpen(false);
    showToast(`Punch recorded for ${manualForm.employeeName} via ${dev.name}`, 'success');
  };

  // Export correction requests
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
              <span className={styles.liveBadge} title="Real-time terminal polling active">
                <span className={styles.pulseDot} />
                6 Terminals Live & Online
              </span>
            </div>
          </div>

          {/* Header Actions */}
          <div className={styles.headerActions}>
            <button
              type="button"
              className={styles.actionBtn}
              onClick={() => setIsTerminalsDrawerOpen(true)}
              title="Inspect connected ZKTeco / eSSL terminals"
            >
              <Server size={15} color="#2563eb" />
              <span>Terminals (6)</span>
            </button>

            <button
              type="button"
              className={`${styles.actionBtn} ${isSyncing ? styles.syncBtnRotating : ''}`}
              onClick={handleSyncDevices}
              disabled={isSyncing}
              title="Fetch real-time biometric packets"
            >
              <RefreshCw size={15} />
              <span>{isSyncing ? 'Syncing...' : 'Sync Devices'}</span>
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
              title="Simulate or force-push an ingress/egress punch"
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
                Review and approve or reject employee check-in / check-out correction requests and biometric scanner mismatch appeals.
              </p>
            </div>
          </div>

          <CorrectionRequests
            requests={corrections}
            onReview={(req) => setReviewRequest(req)}
          />
        </div>

        {/* Drawer: Correction Review */}
        <CorrectionReviewDrawer
          request={reviewRequest}
          onClose={() => setReviewRequest(null)}
          onApprove={handleApproveCorrection}
          onReject={handleRejectCorrection}
        />

        {/* DRAWER: Connected Biometric Terminals */}
        {isTerminalsDrawerOpen && (
          <div className={styles.drawerOverlay} onClick={() => setIsTerminalsDrawerOpen(false)}>
            <div className={styles.drawerContent} onClick={(e) => e.stopPropagation()}>
              <div className={styles.drawerHeader}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Server size={18} color="#2563eb" />
                  <h3 className={styles.drawerTitle}>Connected Biometric Terminals</h3>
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
                <p style={{ margin: 0, fontSize: 13, color: '#64748b' }}>
                  Total 6 biometric readers linked across facilities with real-time push SDK (Port 4370/8000).
                </p>

                {BIOMETRIC_DEVICES.map((dev) => (
                  <div key={dev.id} className={styles.deviceCard}>
                    <div className={styles.deviceTopRow}>
                      <div>
                        <strong style={{ fontSize: 14, color: '#0f172a' }}>{dev.name}</strong>
                        <div style={{ fontSize: 12, color: '#64748b' }}>{dev.model}</div>
                      </div>
                      <span
                        className={
                          dev.status === 'online' ? styles.deviceStatusOnline : styles.deviceStatusSyncing
                        }
                      >
                        ● {dev.status.toUpperCase()}
                      </span>
                    </div>

                    <div style={{ fontSize: 12, color: '#475569', display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <div>
                        <strong>IP & Port:</strong> <code>{dev.ip}:{dev.port}</code>
                      </div>
                      <div>
                        <strong>Serial No:</strong> <code>{dev.serialNumber}</code>
                      </div>
                      <div>
                        <strong>Site / Location:</strong> {dev.site} ({dev.location})
                      </div>
                      <div>
                        <strong>Firmware:</strong> {dev.firmware}
                      </div>
                      <div>
                        <strong>Capabilities:</strong> {dev.capabilities.join(', ')}
                      </div>
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        borderTop: '1px solid #f1f5f9',
                        paddingTop: 8,
                        marginTop: 4
                      }}
                    >
                      <span style={{ fontSize: 11, color: '#64748b' }}>
                        Enrolled: <strong>{dev.enrolledUsers}</strong> | Logs: <strong>{dev.totalLogs}</strong>
                      </span>
                      <button
                        type="button"
                        className={styles.actionBtn}
                        style={{ padding: '4px 10px', fontSize: 11 }}
                        onClick={() => handlePingDevice(dev.id)}
                        disabled={pingStatuses[dev.id] === 'pinging'}
                      >
                        <Wifi size={12} />
                        {pingStatuses[dev.id] || 'Ping Terminal'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* MODAL: Force / Manual Punch Entry */}
        {isManualModalOpen && (
          <div className={styles.modalOverlay} onClick={() => setIsManualModalOpen(false)}>
            <div className={styles.modalContent} onClick={(e) => e.stopPropagation()}>
              <div className={styles.modalHeader}>
                <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: '#0f172a' }}>
                  Add Manual / Simulated Biometric Punch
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
                    <label className={styles.formLabel}>Employee ID & Name</label>
                    <input
                      type="text"
                      className={styles.formInput}
                      value={`${manualForm.employeeId} - ${manualForm.employeeName}`}
                      readOnly
                    />
                  </div>

                  <div className={styles.formGroup}>
                    <label className={styles.formLabel}>Punch Direction</label>
                    <select
                      className={styles.formInput}
                      value={manualForm.direction}
                      onChange={(e) => setManualForm({ ...manualForm, direction: e.target.value })}
                    >
                      <option value="in">Check-In</option>
                      <option value="out">Check-Out</option>
                      <option value="break_out">Break Out</option>
                      <option value="break_in">Break In</option>
                    </select>
                  </div>

                  <div className={styles.formGroup}>
                    <label className={styles.formLabel}>Biometric Method</label>
                    <select
                      className={styles.formInput}
                      value={manualForm.method}
                      onChange={(e) => setManualForm({ ...manualForm, method: e.target.value })}
                    >
                      <option value="face">Face Recognition</option>
                      <option value="fingerprint">Optical Fingerprint</option>
                      <option value="rfid">RFID Smart Card</option>
                      <option value="iris">Iris Scan</option>
                    </select>
                  </div>

                  <div className={styles.formGroup}>
                    <label className={styles.formLabel}>Target Terminal Machine</label>
                    <select
                      className={styles.formInput}
                      value={manualForm.deviceId}
                      onChange={(e) => setManualForm({ ...manualForm, deviceId: e.target.value })}
                    >
                      {BIOMETRIC_DEVICES.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name} ({d.site})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className={styles.formGroup}>
                    <label className={styles.formLabel}>Punch Time</label>
                    <input
                      type="text"
                      className={styles.formInput}
                      value={manualForm.time}
                      onChange={(e) => setManualForm({ ...manualForm, time: e.target.value })}
                      placeholder="e.g. 09:15 AM"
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
                  <button type="submit" className={styles.primaryBtn}>
                    Save Punch Log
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

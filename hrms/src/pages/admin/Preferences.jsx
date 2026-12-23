import React, { useState, useEffect } from 'react';
import { useNavigate, useSearchParams, useLocation } from 'react-router-dom';
import { 
  SlidersHorizontal, UserCheck, ShieldCheck, Mail, Bell, 
  GitMerge, CheckCircle2, AlertCircle, Save, RotateCcw, 
  Send, Eye, EyeOff, Plus, Trash2, ArrowUp, ArrowDown, 
  ArrowLeft, ArrowRight, Info, ShieldAlert, Sparkles, X, Check, Loader2, ClipboardCheck
} from 'lucide-react';
import styles from './Preferences.module.css';

import AdminLayout from '../../components/layout/AdminLayout';
import StatusBadge from '../../components/common/StatusBadge';
import Toast from '../../components/common/Toast';
import ConfirmModal from '../../components/common/ConfirmModal';
import { useCompany } from '../../context/CompanyContext';
import { usePermissions } from '../../context/PermissionContext';
import preferenceService from '../../services/preferenceService';
import roleService from '../../services/roleService';

// Initial Mock data
import { 
  mockEmployeePortalConfig, 
  mockEmailConfig, 
  mockNotificationConfig, 
  mockApprovalConfig, 
  APPROVER_ROLES 
} from '../../data/preferencesData';

const TABS = [
  {
    id: 'employee-portal',
    label: 'Employee Portal',
    title: 'Preferences',
    subtitle: 'Control self-service portal modules, visibility, and employee access permissions.',
    icon: UserCheck,
    colorClass: 'tabRed'
  },
  {
    id: 'email',
    label: 'Email Settings',
    title: 'Email Settings',
    subtitle: 'Configure SMTP server, sender identity, and automated email delivery preferences.',
    icon: Mail,
    colorClass: 'tabSlate'
  },
  {
    id: 'notifications',
    label: 'Notification Settings',
    title: 'Notification Settings',
    subtitle: 'Manage system alerts, in-app notifications, and event triggers across modules.',
    icon: Bell,
    colorClass: 'tabPeach'
  },
  {
    id: 'approvals',
    label: 'Approval Settings',
    title: 'Approval Settings',
    subtitle: 'Define multi-level approval workflows and escalation rules for employee requests.',
    icon: GitMerge,
    colorClass: 'tabRose'
  },
  {
    id: 'attendance-settings',
    label: 'Attendance Settings',
    title: 'Attendance & Leaves — Attendance Settings',
    subtitle: 'Enable monthly summary Manual Attendance capture and configure punch handling per company.',
    icon: ClipboardCheck,
    colorClass: 'tabSlate'
  }
];

function Preferences() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const { activeCompany } = useCompany();
  const { canEdit } = usePermissions();
  const companyId = activeCompany?.companyId || activeCompany?.id || 'RRS8392014SEC';
  const isFromOrgSettings = location.state?.fromOrganisationSettings === true;
  const isUserPanel = location.pathname.startsWith('/user');

  // Active Tab from query param or default 'employee-portal'
  const initialTab = searchParams.get('tab') || 'employee-portal';
  const [activeTab, setActiveTab] = useState(
    TABS.some((t) => t.id === initialTab) ? initialTab : 'employee-portal'
  );
  const [isLoadingPrefs, setIsLoadingPrefs] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Sync tab with URL
  useEffect(() => {
    const tabParam = searchParams.get('tab');
    if (tabParam === 'overview') {
      handleTabChange('employee-portal');
    } else if (tabParam && TABS.some(t => t.id === tabParam)) {
      setActiveTab(tabParam);
    } else if (!tabParam) {
      setActiveTab('employee-portal');
    }
  }, [searchParams]);

  const handleTabChange = (newTab) => {
    setActiveTab(newTab);
    setSearchParams(newTab === 'employee-portal' ? {} : { tab: newTab }, { state: location.state });
  };

  // 1. Employee Portal State
  const [employeePortal, setEmployeePortal] = useState(mockEmployeePortalConfig);

  // 2. Email Settings State
  const [emailConfig, setEmailConfig] = useState(mockEmailConfig);
  const [showPassword, setShowPassword] = useState(false);
  const [isTestEmailOpen, setIsTestEmailOpen] = useState(false);
  const [testEmailRecipient, setTestEmailRecipient] = useState('');
  const [isSendingTest, setIsSendingTest] = useState(false);

  // 4. Notification Settings State
  const [notificationConfig, setNotificationConfig] = useState(mockNotificationConfig);

  // 5. Approval Settings State
  const [approvalConfig, setApprovalConfig] = useState(mockApprovalConfig);
  const [companyRoles, setCompanyRoles] = useState([]);

  const approverRoleOptions = React.useMemo(() => {
    const merged = [];
    const seen = new Set();
    const addRole = (name) => {
      const clean = String(name || '').trim();
      if (!clean) return;
      const key = clean.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        merged.push(clean);
      }
    };
    companyRoles
      .filter((r) => String(r.status || 'Active').toLowerCase() !== 'inactive')
      .forEach((r) => addRole(r.name));
    APPROVER_ROLES.forEach(addRole);
    return merged;
  }, [companyRoles]);

  useEffect(() => {
    if (!companyId) return;
    roleService
      .getRoles(companyId)
      .then((list) => {
        if (Array.isArray(list)) setCompanyRoles(list);
      })
      .catch(() => {});
  }, [companyId]);

  // 6. Attendance Settings State (persisted in MongoDB per companyId)
  const [attendanceSettings, setAttendanceSettings] = useState({
    enableManualAttendance: false,
    blockAutoPunchesWhenManual: true,
    lastUpdated: ''
  });

  // Load Preferences dynamically from MongoDB for the active company
  useEffect(() => {
    async function loadCompanyPreferences() {
      if (!companyId) return;
      try {
        setIsLoadingPrefs(true);
        const prefs = await preferenceService.getPreferences(companyId);
        if (prefs) {
          if (prefs.employeePortal && typeof prefs.employeePortal === 'object') {
            setEmployeePortal(prev => ({ ...prev, ...prefs.employeePortal }));
          }
          if (prefs.emailConfig && typeof prefs.emailConfig === 'object') {
            setEmailConfig(prev => ({ ...prev, ...prefs.emailConfig }));
          }
          if (prefs.notificationConfig && typeof prefs.notificationConfig === 'object') {
            setNotificationConfig(prev => ({
              ...prev,
              ...prefs.notificationConfig,
              channels: {
                ...prev.channels,
                ...(prefs.notificationConfig.channels || {})
              },
              events: {
                ...prev.events,
                ...(prefs.notificationConfig.events || {})
              }
            }));
          }
          if (prefs.approvalConfig && typeof prefs.approvalConfig === 'object') {
            setApprovalConfig(prev => ({
              ...prev,
              ...prefs.approvalConfig,
              leave: { ...prev.leave, ...(prefs.approvalConfig.leave || {}) },
              overtime: { ...prev.overtime, ...(prefs.approvalConfig.overtime || {}) },
              reimbursement: { ...prev.reimbursement, ...(prefs.approvalConfig.reimbursement || {}) },
              employeeRequests: { ...prev.employeeRequests, ...(prefs.approvalConfig.employeeRequests || {}) }
            }));
          }
          if (prefs.attendanceSettings && typeof prefs.attendanceSettings === 'object') {
            setAttendanceSettings(prev => ({
              ...prev,
              ...prefs.attendanceSettings
            }));
          }
        }
      } catch (err) {
        console.warn('Could not load preferences from backend, using defaults:', err);
      } finally {
        setIsLoadingPrefs(false);
      }
    }
    loadCompanyPreferences();
  }, [companyId]);

  // Toast State
  const [toast, setToast] = useState({ show: false, message: '', type: 'success' });
  const showToast = (message, type = 'success') => {
    setToast({ show: true, message, type });
  };

  // Reset Confirmation Modal State
  const [confirmModal, setConfirmModal] = useState({
    isOpen: false,
    title: '',
    message: '',
    onConfirm: () => {}
  });

  // --- SAVE HANDLERS ---
  const saveEmployeePortal = async () => {
    try {
      setIsSaving(true);
      const updated = { ...employeePortal, lastUpdated: new Date().toLocaleString() };
      const savedPortal = await preferenceService.updateEmployeePortalPreferences(companyId, updated);
      setEmployeePortal(savedPortal || updated);
      showToast('Employee Portal preferences saved successfully!');
    } catch (err) {
      console.error(err);
      showToast(err.message || 'Failed to save employee portal preferences.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const resetEmployeePortal = () => {
    setConfirmModal({
      isOpen: true,
      title: 'Reset Employee Portal Settings?',
      message: 'This will revert Employee Portal preferences to system defaults.',
      onConfirm: async () => {
        try {
          setIsSaving(true);
          const saved = await preferenceService.updateEmployeePortalPreferences(companyId, mockEmployeePortalConfig);
          setEmployeePortal(saved || mockEmployeePortalConfig);
          showToast('Employee Portal preferences reset to default.', 'info');
        } catch (err) {
          showToast(err.message || 'Failed to reset employee portal preferences.', 'error');
        } finally {
          setIsSaving(false);
        }
      }
    });
  };

  const saveEmailConfig = async (e) => {
    if (e) e.preventDefault();
    if (!emailConfig.smtpHost || !emailConfig.smtpPort || !emailConfig.fromEmail) {
      showToast('Please fill all required SMTP fields.', 'error');
      return;
    }
    try {
      setIsSaving(true);
      const updated = { ...emailConfig, lastUpdated: new Date().toLocaleString() };
      await preferenceService.updatePreferences(companyId, { emailConfig: updated });
      setEmailConfig(updated);
      showToast('Email & SMTP settings saved successfully!');
    } catch (err) {
      showToast(err.message || 'Failed to save email settings.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const resetEmailConfig = () => {
    setConfirmModal({
      isOpen: true,
      title: 'Reset Email Configuration?',
      message: 'This will reset SMTP server and sender settings to defaults.',
      onConfirm: async () => {
        try {
          setIsSaving(true);
          await preferenceService.updatePreferences(companyId, { emailConfig: mockEmailConfig });
          setEmailConfig(mockEmailConfig);
          showToast('Email settings reset to default.', 'info');
        } catch (err) {
          showToast(err.message || 'Failed to reset email settings.', 'error');
        } finally {
          setIsSaving(false);
        }
      }
    });
  };

  const handleSendTestEmail = async (e) => {
    e.preventDefault();
    if (!testEmailRecipient || !testEmailRecipient.includes('@')) {
      showToast('Please enter a valid email address.', 'error');
      return;
    }
    try {
      setIsSendingTest(true);
      const res = await preferenceService.sendTestEmail(companyId, testEmailRecipient);
      setIsTestEmailOpen(false);
      showToast(res.message || `Test email successfully sent to ${testEmailRecipient}!`);
      setTestEmailRecipient('');
    } catch (err) {
      showToast(err.message || 'Failed to send test email.', 'error');
    } finally {
      setIsSendingTest(false);
    }
  };

  const saveNotificationConfig = async () => {
    try {
      setIsSaving(true);
      const updated = { ...notificationConfig, lastUpdated: new Date().toLocaleString() };
      await preferenceService.updatePreferences(companyId, { notificationConfig: updated });
      setNotificationConfig(updated);
      showToast('Notification settings saved successfully!');
    } catch (err) {
      showToast(err.message || 'Failed to save notification settings.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const resetNotificationConfig = () => {
    setConfirmModal({
      isOpen: true,
      title: 'Reset Notification Settings?',
      message: 'This will reset notification events and channels to system defaults.',
      onConfirm: async () => {
        try {
          setIsSaving(true);
          await preferenceService.updatePreferences(companyId, { notificationConfig: mockNotificationConfig });
          setNotificationConfig(mockNotificationConfig);
          showToast('Notification settings reset to default.', 'info');
        } catch (err) {
          showToast(err.message || 'Failed to reset notification settings.', 'error');
        } finally {
          setIsSaving(false);
        }
      }
    });
  };

  const saveApprovalConfig = async () => {
    try {
      setIsSaving(true);
      const updated = { ...approvalConfig, lastUpdated: new Date().toLocaleString() };
      await preferenceService.updatePreferences(companyId, { approvalConfig: updated });
      setApprovalConfig(updated);
      showToast('Approval workflow chains saved successfully!');
    } catch (err) {
      showToast(err.message || 'Failed to save approval workflows.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const saveAttendanceSettings = async () => {
    try {
      setIsSaving(true);
      const updated = { ...attendanceSettings, lastUpdated: new Date().toLocaleString() };
      await preferenceService.updatePreferences(companyId, { attendanceSettings: updated });
      setAttendanceSettings(updated);
      showToast(
        updated.enableManualAttendance
          ? 'Manual Attendance enabled! Monthly summary capture is now active for this company.'
          : 'Attendance settings saved (daily attendance tracking active).'
      );
    } catch (err) {
      showToast(err.message || 'Failed to save attendance settings.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const resetApprovalConfig = () => {
    setConfirmModal({
      isOpen: true,
      title: 'Reset Approval Workflows?',
      message: 'This will reset all module approval hierarchies to system defaults.',
      onConfirm: async () => {
        try {
          setIsSaving(true);
          await preferenceService.updatePreferences(companyId, { approvalConfig: mockApprovalConfig });
          setApprovalConfig(mockApprovalConfig);
          showToast('Approval workflows reset to default.', 'info');
        } catch (err) {
          showToast(err.message || 'Failed to reset approval workflows.', 'error');
        } finally {
          setIsSaving(false);
        }
      }
    });
  };

  // --- APPROVAL LEVEL MUTATION HELPERS ---
  const handleAddApprovalLevel = (moduleKey) => {
    const current = approvalConfig[moduleKey];
    const newLvlNum = current.levels.length + 1;
    const newLevel = {
      id: `lvl-${Date.now()}`,
      level: newLvlNum,
      role: APPROVER_ROLES[0],
      isMandatory: true
    };
    setApprovalConfig({
      ...approvalConfig,
      [moduleKey]: {
        ...current,
        levels: [...current.levels, newLevel]
      }
    });
  };

  const handleRemoveApprovalLevel = (moduleKey, index) => {
    const current = approvalConfig[moduleKey];
    if (current.levels.length <= 1) {
      showToast('At least one approval level is required.', 'error');
      return;
    }
    const updatedLevels = current.levels.filter((_, idx) => idx !== index).map((lvl, idx) => ({
      ...lvl,
      level: idx + 1
    }));
    setApprovalConfig({
      ...approvalConfig,
      [moduleKey]: {
        ...current,
        levels: updatedLevels
      }
    });
  };

  const handleMoveApprovalLevel = (moduleKey, index, direction) => {
    const current = approvalConfig[moduleKey];
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= current.levels.length) return;

    const newLevels = [...current.levels];
    const [movedItem] = newLevels.splice(index, 1);
    newLevels.splice(targetIndex, 0, movedItem);

    const reindexed = newLevels.map((lvl, idx) => ({
      ...lvl,
      level: idx + 1
    }));

    setApprovalConfig({
      ...approvalConfig,
      [moduleKey]: {
        ...current,
        levels: reindexed
      }
    });
  };

  const handleLevelRoleChange = (moduleKey, index, newRole) => {
    const current = approvalConfig[moduleKey];
    const updatedLevels = [...current.levels];
    updatedLevels[index] = { ...updatedLevels[index], role: newRole };
    setApprovalConfig({
      ...approvalConfig,
      [moduleKey]: {
        ...current,
        levels: updatedLevels
      }
    });
  };

  return (
    <AdminLayout>
      <div className={styles.pageContainer}>
        {/* Toast Notification */}
        {toast.show && (
          <Toast 
            message={toast.message} 
            type={toast.type} 
            onClose={() => setToast({ ...toast, show: false })} 
          />
        )}

        {/* Confirmation Modal */}
        <ConfirmModal
          isOpen={confirmModal.isOpen}
          title={confirmModal.title}
          message={confirmModal.message}
          onConfirm={() => {
            confirmModal.onConfirm();
            setConfirmModal({ ...confirmModal, isOpen: false });
          }}
          onCancel={() => setConfirmModal({ ...confirmModal, isOpen: false })}
          confirmText="Confirm Reset"
          confirmType="danger"
        />

        {/* Page Header */}
        <header className={styles.pageHeader}>
          <div className={styles.headerLeft}>
            <nav className={styles.breadcrumb} aria-label="Breadcrumb">
              <span 
                className={styles.breadcrumbLink}
                onClick={() => navigate(location.pathname.startsWith('/user') ? '/user/dashboard' : '/admin/dashboard')}
                style={{ cursor: 'pointer' }}
              >
                Dashboard
              </span>
              <span>/</span>
              <span 
                className={styles.breadcrumbLink}
                onClick={() => handleTabChange('employee-portal')}
                style={{ cursor: activeTab !== 'employee-portal' ? 'pointer' : 'default', color: activeTab !== 'employee-portal' ? 'var(--primary-color, #2563eb)' : 'inherit', fontWeight: activeTab !== 'employee-portal' ? 500 : 600 }}
              >
                Preferences
              </span>
              {activeTab !== 'employee-portal' && (
                <>
                  <span>/</span>
                  <span style={{ color: 'var(--text-primary, #0f172a)', fontWeight: 600 }}>
                    {TABS.find(t => t.id === activeTab)?.label || activeTab}
                  </span>
                </>
              )}
            </nav>
            {(() => {
              const currentTab = TABS.find((t) => t.id === activeTab) || TABS[0];
              const HeadingIcon = currentTab.icon;
              return (
                <>
                  <h1 className={styles.pageTitle}>
                    <HeadingIcon size={18} />
                    <span>{currentTab.title}</span>
                  </h1>
                  <p className={styles.pageSubtitle}>{currentTab.subtitle}</p>
                </>
              );
            })()}
          </div>
          {activeTab === 'attendance-settings' && location.state?.fromMastersSetup && (
            <div className={styles.headerActions}>
              <button
                type="button"
                className={styles.backMastersBtn}
                onClick={() => navigate(isUserPanel ? '/user/company-setup?category=all-masters-setup' : '/admin/company-setup?category=all-masters-setup')}
              >
                <ArrowLeft size={13} />
                <span>{isUserPanel ? 'Back to Masters' : 'Back to All Masters Setup'}</span>
              </button>
            </div>
          )}
        </header>

        {/* Section Tabs inside Preferences (hidden when opened directly on Attendance Settings from Masters Setup) */}
        {!(activeTab === 'attendance-settings' && location.state?.fromMastersSetup) && (
          <div className={styles.subTabs}>
            {TABS.map((t) => {
              const TabIcon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  className={`${activeTab === t.id ? styles.subTabActive : styles.subTab} ${styles[t.colorClass]}`}
                  onClick={() => handleTabChange(t.id)}
                >
                  <TabIcon size={16} />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* TAB CONTENTS */}
        <div className={styles.tabContent}>
          {/* 1. EMPLOYEE PORTAL CONFIGURATION TAB */}
          {activeTab === 'employee-portal' && (
            <div className={styles.configCard}>
              <div className={styles.cardBody}>
                {/* Master Portal Switch */}
                <div className={styles.toggleRow}>
                  <div className={styles.toggleInfo}>
                    <span className={styles.toggleTitle}>Enable Employee Portal Access</span>
                    <span className={styles.toggleDesc}>
                      Master toggle to permit staff logins into self-service dashboards and mobile panel.
                    </span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <StatusBadge status={employeePortal.enabled ? 'Active' : 'Inactive'} />
                    <label className={styles.switch}>
                      <input 
                        type="checkbox" 
                        checked={employeePortal.enabled} 
                        onChange={(e) => setEmployeePortal({ ...employeePortal, enabled: e.target.checked })} 
                      />
                      <span className={styles.slider}></span>
                    </label>
                  </div>
                </div>

                <h3 style={{ fontSize: '14px', fontWeight: 700, margin: '20px 0 12px', color: '#0f172a' }}>
                  Allow Employees To Access:
                </h3>

                {/* 6 Feature Checkboxes matching Employee Panel Tabs */}
                <div className={styles.checklistGrid}>
                  
                  {/* 1. Dashboard */}
                  <label className={`${styles.checklistItem} ${employeePortal.allowDashboard ? styles.checklistItemActive : ''}`}>
                    <input 
                      type="checkbox" 
                      className={styles.checkboxInput}
                      checked={Boolean(employeePortal.allowDashboard)}
                      disabled={!employeePortal.enabled}
                      onChange={(e) => setEmployeePortal({ ...employeePortal, allowDashboard: e.target.checked })}
                    />
                    <div className={styles.checklistText}>
                      <span className={styles.checklistLabel}>Dashboard</span>
                      <span className={styles.checklistDesc}>Access self-service summary metrics, quick attendance & shift status.</span>
                    </div>
                  </label>

                  {/* 2. Attendance */}
                  <label className={`${styles.checklistItem} ${employeePortal.allowAttendance ? styles.checklistItemActive : ''}`}>
                    <input 
                      type="checkbox" 
                      className={styles.checkboxInput}
                      checked={Boolean(employeePortal.allowAttendance)}
                      disabled={!employeePortal.enabled}
                      onChange={(e) => setEmployeePortal({ ...employeePortal, allowAttendance: e.target.checked })}
                    />
                    <div className={styles.checklistText}>
                      <span className={styles.checklistLabel}>Attendance</span>
                      <span className={styles.checklistDesc}>View monthly punch logs, daily work hours and check-in timeline.</span>
                    </div>
                  </label>

                  {/* 3. Leaves */}
                  <label className={`${styles.checklistItem} ${(employeePortal.allowLeaves !== undefined ? employeePortal.allowLeaves : (employeePortal.allowApplyLeave || employeePortal.allowLeaveBalance)) ? styles.checklistItemActive : ''}`}>
                    <input 
                      type="checkbox" 
                      className={styles.checkboxInput}
                      checked={Boolean(employeePortal.allowLeaves !== undefined ? employeePortal.allowLeaves : (employeePortal.allowApplyLeave || employeePortal.allowLeaveBalance))}
                      disabled={!employeePortal.enabled}
                      onChange={(e) => setEmployeePortal({ 
                        ...employeePortal, 
                        allowLeaves: e.target.checked,
                        allowApplyLeave: e.target.checked,
                        allowLeaveBalance: e.target.checked 
                      })}
                    />
                    <div className={styles.checklistText}>
                      <span className={styles.checklistLabel}>Leaves</span>
                      <span className={styles.checklistDesc}>Apply for leave requests, track approvals and view leave balance quotas.</span>
                    </div>
                  </label>

                  {/* 4. Salary Slip */}
                  <label className={`${styles.checklistItem} ${employeePortal.allowSalarySlips ? styles.checklistItemActive : ''}`}>
                    <input 
                      type="checkbox" 
                      className={styles.checkboxInput}
                      checked={Boolean(employeePortal.allowSalarySlips)}
                      disabled={!employeePortal.enabled}
                      onChange={(e) => setEmployeePortal({ ...employeePortal, allowSalarySlips: e.target.checked })}
                    />
                    <div className={styles.checklistText}>
                      <span className={styles.checklistLabel}>Salary Slip</span>
                      <span className={styles.checklistDesc}>View and download monthly generated payslips in secure PDF format.</span>
                    </div>
                  </label>

                  {/* Loans */}
                  <label className={`${styles.checklistItem} ${employeePortal.allowAdvancesLoans ? styles.checklistItemActive : ''}`}>
                    <input 
                      type="checkbox" 
                      className={styles.checkboxInput}
                      checked={Boolean(employeePortal.allowAdvancesLoans)}
                      disabled={!employeePortal.enabled}
                      onChange={(e) => setEmployeePortal({ ...employeePortal, allowAdvancesLoans: e.target.checked })}
                    />
                    <div className={styles.checklistText}>
                      <span className={styles.checklistLabel}>Loans</span>
                      <span className={styles.checklistDesc}>Apply for loans, track approval progress and deduction schedules.</span>
                    </div>
                  </label>

                  {/* 5. Assets / Uniform */}
                  <label className={`${styles.checklistItem} ${employeePortal.allowAssetsUniform ? styles.checklistItemActive : ''}`}>
                    <input 
                      type="checkbox" 
                      className={styles.checkboxInput}
                      checked={Boolean(employeePortal.allowAssetsUniform)}
                      disabled={!employeePortal.enabled}
                      onChange={(e) => setEmployeePortal({ ...employeePortal, allowAssetsUniform: e.target.checked })}
                    />
                    <div className={styles.checklistText}>
                      <span className={styles.checklistLabel}>Assets / Uniform</span>
                      <span className={styles.checklistDesc}>View assigned uniforms, security kits, safety assets and acknowledgment status.</span>
                    </div>
                  </label>

                  {/* 6. Profile */}
                  <label className={`${styles.checklistItem} ${employeePortal.allowProfile ? styles.checklistItemActive : ''}`}>
                    <input 
                      type="checkbox" 
                      className={styles.checkboxInput}
                      checked={Boolean(employeePortal.allowProfile)}
                      disabled={!employeePortal.enabled}
                      onChange={(e) => setEmployeePortal({ ...employeePortal, allowProfile: e.target.checked })}
                    />
                    <div className={styles.checklistText}>
                      <span className={styles.checklistLabel}>Profile</span>
                      <span className={styles.checklistDesc}>View personal details, bank data, statutory numbers and assigned post.</span>
                    </div>
                  </label>

                  {/* 7. Notification */}
                  <label className={`${styles.checklistItem} ${employeePortal.allowNotifications ? styles.checklistItemActive : ''}`}>
                    <input 
                      type="checkbox" 
                      className={styles.checkboxInput}
                      checked={Boolean(employeePortal.allowNotifications)}
                      disabled={!employeePortal.enabled}
                      onChange={(e) => setEmployeePortal({ ...employeePortal, allowNotifications: e.target.checked })}
                    />
                    <div className={styles.checklistText}>
                      <span className={styles.checklistLabel}>Notification</span>
                      <span className={styles.checklistDesc}>Receive organization bulletins, leave updates and system broadcasts.</span>
                    </div>
                  </label>

                </div>

                {/* Information Callout */}
                <div className={styles.calloutBox}>
                  <Info size={18} style={{ flexShrink: 0, marginTop: 1 }} />
                  <div>
                    <strong>Organisation Scope Note:</strong> These preferences govern organization-wide feature availability.
                    Specific role and module permissions continue to be strictly enforced via <em>Role & Permission Management</em>.
                  </div>
                </div>
              </div>

              {canEdit('preferences') && (
                <div className={styles.cardFooter}>
                  <div className={styles.footerLeft}>
                    Last updated: <strong>{employeePortal.lastUpdated || 'Not configured'}</strong>
                  </div>
                  <div className={styles.footerActions}>
                    <button type="button" className={styles.btnSecondary} onClick={resetEmployeePortal}>
                      <RotateCcw size={14} />
                      <span>Reset</span>
                    </button>
                    <button type="button" className={styles.btnPrimary} onClick={saveEmployeePortal}>
                      <Save size={14} />
                      <span>Save Changes</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 3. EMAIL SETTINGS TAB */}
          {activeTab === 'email' && (
            <div className={styles.configCard}>
              <form onSubmit={saveEmailConfig}>
                <div className={styles.cardBody}>
                  {/* Master Email Switch */}
                  <div className={styles.toggleRow}>
                    <div className={styles.toggleInfo}>
                      <span className={styles.toggleTitle}>Enable Email Notifications</span>
                      <span className={styles.toggleDesc}>
                        Global switch to enable outgoing emails for payslips, leaves, approvals and alerts.
                      </span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                      <StatusBadge status={emailConfig.enabled ? 'Active' : 'Inactive'} />
                      <label className={styles.switch}>
                        <input 
                          type="checkbox" 
                          checked={emailConfig.enabled} 
                          onChange={(e) => setEmailConfig({ ...emailConfig, enabled: e.target.checked })} 
                        />
                        <span className={styles.slider}></span>
                      </label>
                    </div>
                  </div>

                  <div className={styles.formGrid}>
                    <div className={styles.formGroup}>
                      <label className={styles.label}>
                        SMTP Host <span className={styles.requiredStar}>*</span>
                      </label>
                      <input 
                        type="text" 
                        className={styles.input}
                        placeholder="e.g. smtp.gmail.com or mail.domain.com"
                        value={emailConfig.smtpHost}
                        onChange={(e) => setEmailConfig({ ...emailConfig, smtpHost: e.target.value })}
                        required
                      />
                      <span className={styles.helperText}>Outgoing mail server hostname or IP</span>
                    </div>

                    <div className={styles.formGroup}>
                      <label className={styles.label}>
                        SMTP Port <span className={styles.requiredStar}>*</span>
                      </label>
                      <input 
                        type="text" 
                        className={styles.input}
                        placeholder="e.g. 587 or 465"
                        value={emailConfig.smtpPort}
                        onChange={(e) => setEmailConfig({ ...emailConfig, smtpPort: e.target.value })}
                        required
                      />
                      <span className={styles.helperText}>Typical ports: 587 (TLS), 465 (SSL), 25 (None)</span>
                    </div>

                    <div className={styles.formGroup}>
                      <label className={styles.label}>
                        Encryption Protocol <span className={styles.requiredStar}>*</span>
                      </label>
                      <select 
                        className={styles.select}
                        value={emailConfig.encryption}
                        onChange={(e) => setEmailConfig({ ...emailConfig, encryption: e.target.value })}
                      >
                        <option value="TLS">TLS (Recommended)</option>
                        <option value="SSL">SSL</option>
                        <option value="None">None (Insecure)</option>
                      </select>
                      <span className={styles.helperText}>Transport layer security for outbound socket</span>
                    </div>

                    <div className={styles.formGroup}>
                      <label className={styles.label}>
                        SMTP Username
                      </label>
                      <input 
                        type="text" 
                        className={styles.input}
                        placeholder="e.g. notifications@domain.com"
                        value={emailConfig.smtpUsername}
                        onChange={(e) => setEmailConfig({ ...emailConfig, smtpUsername: e.target.value })}
                      />
                      <span className={styles.helperText}>Authentication account identifier</span>
                    </div>

                    <div className={styles.formGroup}>
                      <label className={styles.label}>
                        SMTP Password <span className={styles.requiredStar}>*</span>
                      </label>
                      <div className={styles.passwordInputWrapper}>
                        <input 
                          type={showPassword ? 'text' : 'password'} 
                          className={styles.input}
                          placeholder="••••••••••••••••"
                          value={emailConfig.smtpPassword}
                          onChange={(e) => setEmailConfig({ ...emailConfig, smtpPassword: e.target.value })}
                          required
                        />
                        <button 
                          type="button" 
                          className={styles.passwordToggleBtn}
                          onClick={() => setShowPassword(!showPassword)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                        >
                          {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                        </button>
                      </div>
                      <span className={styles.helperText}>Encrypted and securely stored in environment</span>
                    </div>

                    <div className={styles.formGroup}>
                      <label className={styles.label}>
                        From Email Address <span className={styles.requiredStar}>*</span>
                      </label>
                      <input 
                        type="email" 
                        className={styles.input}
                        placeholder="e.g. noreply@novasparkhrms.com"
                        value={emailConfig.fromEmail}
                        onChange={(e) => setEmailConfig({ ...emailConfig, fromEmail: e.target.value })}
                        required
                      />
                      <span className={styles.helperText}>Public sender email displayed to recipients</span>
                    </div>

                    <div className={styles.formGroup}>
                      <label className={styles.label}>
                        From Name <span className={styles.requiredStar}>*</span>
                      </label>
                      <input 
                        type="text" 
                        className={styles.input}
                        placeholder="e.g. NovaSpark HRMS"
                        value={emailConfig.fromName}
                        onChange={(e) => setEmailConfig({ ...emailConfig, fromName: e.target.value })}
                        required
                      />
                      <span className={styles.helperText}>Friendly sender name header</span>
                    </div>
                  </div>
                </div>

                {canEdit('preferences') && (
                  <div className={styles.cardFooter}>
                    <div className={styles.footerLeft}>
                      Last updated: <strong>{emailConfig.lastUpdated || 'Not configured'}</strong>
                    </div>
                    <div className={styles.footerActions}>
                      <button 
                        type="button" 
                        className={styles.btnSecondary} 
                        onClick={() => setIsTestEmailOpen(true)}
                      >
                        <Send size={14} />
                        <span>Test Email</span>
                      </button>
                      <button type="button" className={styles.btnSecondary} onClick={resetEmailConfig}>
                        <RotateCcw size={14} />
                        <span>Reset</span>
                      </button>
                      <button type="submit" className={styles.btnPrimary}>
                        <Save size={14} />
                        <span>Save Settings</span>
                      </button>
                    </div>
                  </div>
                )}
              </form>

              {/* Test Email Modal */}
              {isTestEmailOpen && (
                <div className={styles.modalOverlay} onClick={() => setIsTestEmailOpen(false)}>
                  <div className={styles.modalCard} onClick={(e) => e.stopPropagation()}>
                    <div className={styles.modalHeader}>
                      <h3 className={styles.modalTitle}>Send Test Email</h3>
                      <button 
                        type="button" 
                        className={styles.iconBtn} 
                        onClick={() => setIsTestEmailOpen(false)}
                        aria-label="Close"
                      >
                        <X size={16} />
                      </button>
                    </div>
                    <form onSubmit={handleSendTestEmail}>
                      <div className={styles.modalBody}>
                        <p style={{ fontSize: '13px', color: '#64748b', margin: 0 }}>
                          Send a diagnostic verification email via configured SMTP server (<code>{emailConfig.smtpHost}:{emailConfig.smtpPort}</code>) to confirm connection handshake.
                        </p>
                        <div className={styles.formGroup}>
                          <label className={styles.label}>
                            Recipient Email Address <span className={styles.requiredStar}>*</span>
                          </label>
                          <input 
                            type="email" 
                            className={styles.input}
                            placeholder="e.g. admin@company.com"
                            value={testEmailRecipient}
                            onChange={(e) => setTestEmailRecipient(e.target.value)}
                            required
                            autoFocus
                          />
                        </div>
                      </div>
                      <div className={styles.modalFooter}>
                        <button 
                          type="button" 
                          className={styles.btnSecondary} 
                          onClick={() => setIsTestEmailOpen(false)}
                        >
                          Cancel
                        </button>
                        <button 
                          type="submit" 
                          className={styles.btnPrimary} 
                          disabled={isSendingTest}
                        >
                          {isSendingTest ? 'Sending Verification...' : 'Send Test Mail'}
                        </button>
                      </div>
                    </form>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 5. NOTIFICATION SETTINGS TAB */}
          {activeTab === 'notifications' && (
            <div className={styles.configCard}>
              <div className={styles.cardBody}>
                {/* Global Channel Switches */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '14px', marginBottom: '24px' }}>
                  <div className={styles.toggleRow} style={{ margin: 0, opacity: 0.65, cursor: 'not-allowed' }}>
                    <div className={styles.toggleInfo}>
                      <span className={styles.toggleTitle}>In-App Notifications</span>
                      <span className={styles.toggleDesc}>Show alerts in top header bell and notifications drawer (Currently disabled).</span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                      <StatusBadge status="Inactive" />
                      <label className={styles.switch} style={{ cursor: 'not-allowed' }}>
                        <input 
                          type="checkbox" 
                          checked={false} 
                          disabled={true}
                          style={{ cursor: 'not-allowed' }}
                        />
                        <span className={styles.slider} style={{ cursor: 'not-allowed' }}></span>
                      </label>
                    </div>
                  </div>

                  <div className={styles.toggleRow} style={{ margin: 0 }}>
                    <div className={styles.toggleInfo}>
                      <span className={styles.toggleTitle}>Email Notifications</span>
                      <span className={styles.toggleDesc}>Dispatch transactional event emails to recipients.</span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                      <StatusBadge status={notificationConfig?.channels?.email ? 'Active' : 'Inactive'} />
                      <label className={styles.switch}>
                        <input 
                          type="checkbox" 
                          checked={Boolean(notificationConfig?.channels?.email)} 
                          onChange={(e) => setNotificationConfig({
                            ...notificationConfig,
                            channels: { ...(notificationConfig?.channels || {}), email: e.target.checked }
                          })} 
                        />
                        <span className={styles.slider}></span>
                      </label>
                    </div>
                  </div>
                </div>

                <h3 style={{ fontSize: '14px', fontWeight: 700, margin: '0 0 14px', color: '#0f172a' }}>
                  Event Notification Matrix:
                </h3>

                {/* Matrix Table */}
                <div style={{ overflowX: 'auto', border: '1px solid #e2e8f0', borderRadius: '10px' }}>
                  <table className={styles.matrixTable}>
                    <thead>
                      <tr>
                        <th style={{ minWidth: '220px' }}>Event Category</th>
                        <th>Trigger Description</th>
                        <th style={{ width: '120px', textAlign: 'center' }}>In-App</th>
                        <th style={{ width: '120px', textAlign: 'center' }}>Email</th>
                      </tr>
                    </thead>
                    <tbody>
                      {Object.entries(notificationConfig?.events || {}).map(([key, event]) => (
                        <tr key={key}>
                          <td>
                            <strong style={{ color: '#0f172a' }}>{event.name}</strong>
                          </td>
                          <td style={{ color: '#64748b', fontSize: '12.5px' }}>
                            {event.description}
                          </td>
                          <td style={{ textAlign: 'center' }}>
                            <input 
                              type="checkbox" 
                              className={styles.checkboxInput}
                              checked={false}
                              disabled={true}
                              title="In-App notifications are currently disabled"
                              style={{ cursor: 'not-allowed', opacity: 0.5 }}
                            />
                          </td>
                          <td style={{ textAlign: 'center' }}>
                            <input 
                              type="checkbox" 
                              className={styles.checkboxInput}
                              checked={Boolean(event.email)}
                              disabled={!notificationConfig?.channels?.email}
                              onChange={(e) => {
                                setNotificationConfig({
                                  ...notificationConfig,
                                  events: {
                                    ...(notificationConfig?.events || {}),
                                    [key]: { ...event, email: e.target.checked }
                                  }
                                });
                              }}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {canEdit('preferences') && (
                <div className={styles.cardFooter}>
                  <div className={styles.footerLeft}>
                    Last updated: <strong>{notificationConfig.lastUpdated || 'Not configured'}</strong>
                  </div>
                  <div className={styles.footerActions}>
                    <button type="button" className={styles.btnSecondary} onClick={resetNotificationConfig}>
                      <RotateCcw size={14} />
                      <span>Reset</span>
                    </button>
                    <button type="button" className={styles.btnPrimary} onClick={saveNotificationConfig}>
                      <Save size={14} />
                      <span>Save Settings</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 6. APPROVAL SETTINGS TAB */}
          {activeTab === 'approvals' && (
            <div className={styles.configCard}>
              <div className={styles.cardBody}>
                <div className={styles.workflowContainer}>

                  {/* 1. REIMBURSEMENT WORKFLOW (CLIENT HIGHLIGHTED) */}
                  <div className={styles.moduleWorkflowCard}>
                    <div className={styles.workflowHeader}>
                      <div className={styles.workflowTitleWrap}>
                        <span className={styles.moduleBadge} style={{ background: '#e0e7ff', color: '#4338ca' }}>
                          Client Workflow
                        </span>
                        <h4 style={{ margin: 0, fontSize: '15px', fontWeight: 700, color: '#0f172a' }}>
                          Reimbursement Workflow
                        </h4>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <select 
                          className={styles.workflowTypeSelect}
                          value={approvalConfig.reimbursement.type}
                          onChange={(e) => setApprovalConfig({
                            ...approvalConfig,
                            reimbursement: { ...approvalConfig.reimbursement, type: e.target.value }
                          })}
                        >
                          <option value="single">Single Level</option>
                          <option value="multi">Multi Level Approval</option>
                        </select>
                        <button 
                          type="button" 
                          className={styles.addLevelBtn}
                          disabled={!canEdit('preferences')}
                          onClick={() => handleAddApprovalLevel('reimbursement')}
                        >
                          <Plus size={14} />
                          <span>Add Level</span>
                        </button>
                      </div>
                    </div>

                    <div style={{ fontSize: '12px', color: '#64748b' }}>
                      Configured Workflow Chain: <code>
                        Employee → {(approvalConfig.reimbursement.type === 'single'
                          ? approvalConfig.reimbursement.levels.slice(0, 1)
                          : approvalConfig.reimbursement.levels
                        ).map(l => l.role).join(' → ')}
                      </code>
                    </div>

                    {/* Levels List */}
                    <div className={styles.levelsChain}>
                      {(approvalConfig.reimbursement.type === 'single'
                        ? approvalConfig.reimbursement.levels.slice(0, 1)
                        : approvalConfig.reimbursement.levels
                      ).map((lvl, index) => (
                        <div key={lvl.id || index} className={styles.levelRow}>
                          <span className={styles.levelBadge}>{lvl.level}</span>
                          <span style={{ fontSize: '13px', fontWeight: 600, color: '#334155', minWidth: '60px' }}>
                            Level {lvl.level}:
                          </span>
                          <select 
                            className={`${styles.select} ${styles.levelSelect}`}
                            value={lvl.role}
                            onChange={(e) => handleLevelRoleChange('reimbursement', index, e.target.value)}
                          >
                            {approverRoleOptions.map(role => (
                              <option key={role} value={role}>{role}</option>
                            ))}
                          </select>
                          <div className={styles.levelActions}>
                            <button 
                              type="button" 
                              className={styles.iconBtn} 
                              disabled={index === 0}
                              onClick={() => handleMoveApprovalLevel('reimbursement', index, -1)}
                              title="Move Up"
                            >
                              <ArrowUp size={14} />
                            </button>
                            <button 
                              type="button" 
                              className={styles.iconBtn} 
                              disabled={index === approvalConfig.reimbursement.levels.length - 1}
                              onClick={() => handleMoveApprovalLevel('reimbursement', index, 1)}
                              title="Move Down"
                            >
                              <ArrowDown size={14} />
                            </button>
                            <button 
                              type="button" 
                              className={`${styles.iconBtn} ${styles.iconBtnDanger}`}
                              disabled={approvalConfig.reimbursement.levels.length <= 1}
                              onClick={() => handleRemoveApprovalLevel('reimbursement', index)}
                              title="Remove Level"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* 2. LEAVE WORKFLOW */}
                  <div className={styles.moduleWorkflowCard}>
                    <div className={styles.workflowHeader}>
                      <div className={styles.workflowTitleWrap}>
                        <span className={styles.moduleBadge} style={{ background: '#ecfdf5', color: '#047857' }}>
                          HR Module
                        </span>
                        <h4 style={{ margin: 0, fontSize: '15px', fontWeight: 700, color: '#0f172a' }}>
                          Leave Approval Workflow
                        </h4>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <select 
                          className={styles.workflowTypeSelect}
                          value={approvalConfig.leave.type}
                          onChange={(e) => setApprovalConfig({
                            ...approvalConfig,
                            leave: { ...approvalConfig.leave, type: e.target.value }
                          })}
                        >
                          <option value="single">Single Level</option>
                          <option value="multi">Multi Level Approval</option>
                        </select>
                        <button 
                          type="button" 
                          className={styles.addLevelBtn}
                          onClick={() => handleAddApprovalLevel('leave')}
                        >
                          <Plus size={14} />
                          <span>Add Level</span>
                        </button>
                      </div>
                    </div>

                    <div className={styles.levelsChain}>
                      {(approvalConfig.leave.type === 'single'
                        ? approvalConfig.leave.levels.slice(0, 1)
                        : approvalConfig.leave.levels
                      ).map((lvl, index) => (
                        <div key={lvl.id || index} className={styles.levelRow}>
                          <span className={styles.levelBadge}>{lvl.level}</span>
                          <span style={{ fontSize: '13px', fontWeight: 600, color: '#334155', minWidth: '60px' }}>
                            Level {lvl.level}:
                          </span>
                          <select 
                            className={`${styles.select} ${styles.levelSelect}`}
                            value={lvl.role}
                            onChange={(e) => handleLevelRoleChange('leave', index, e.target.value)}
                          >
                            {approverRoleOptions.map(role => (
                              <option key={role} value={role}>{role}</option>
                            ))}
                          </select>
                          <div className={styles.levelActions}>
                            <button 
                              type="button" 
                              className={styles.iconBtn} 
                              disabled={index === 0}
                              onClick={() => handleMoveApprovalLevel('leave', index, -1)}
                              title="Move Up"
                            >
                              <ArrowUp size={14} />
                            </button>
                            <button 
                              type="button" 
                              className={styles.iconBtn} 
                              disabled={index === approvalConfig.leave.levels.length - 1}
                              onClick={() => handleMoveApprovalLevel('leave', index, 1)}
                              title="Move Down"
                            >
                              <ArrowDown size={14} />
                            </button>
                            <button 
                              type="button" 
                              className={`${styles.iconBtn} ${styles.iconBtnDanger}`}
                              disabled={approvalConfig.leave.levels.length <= 1}
                              onClick={() => handleRemoveApprovalLevel('leave', index)}
                              title="Remove Level"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* 3. OVERTIME WORKFLOW */}
                  <div className={styles.moduleWorkflowCard}>
                    <div className={styles.workflowHeader}>
                      <div className={styles.workflowTitleWrap}>
                        <span className={styles.moduleBadge} style={{ background: '#fef3c7', color: '#b45309' }}>
                          Operations
                        </span>
                        <h4 style={{ margin: 0, fontSize: '15px', fontWeight: 700, color: '#0f172a' }}>
                          Overtime Approval Workflow
                        </h4>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <select 
                          className={styles.workflowTypeSelect}
                          value={approvalConfig.overtime.type}
                          onChange={(e) => setApprovalConfig({
                            ...approvalConfig,
                            overtime: { ...approvalConfig.overtime, type: e.target.value }
                          })}
                        >
                          <option value="single">Single Level</option>
                          <option value="multi">Multi Level Approval</option>
                        </select>
                        <button 
                          type="button" 
                          className={styles.addLevelBtn}
                          disabled={!canEdit('preferences')}
                          onClick={() => handleAddApprovalLevel('overtime')}
                        >
                          <Plus size={14} />
                          <span>Add Level</span>
                        </button>
                      </div>
                    </div>

                    <div className={styles.levelsChain}>
                      {(approvalConfig.overtime.type === 'single'
                        ? approvalConfig.overtime.levels.slice(0, 1)
                        : approvalConfig.overtime.levels
                      ).map((lvl, index) => (
                        <div key={lvl.id || index} className={styles.levelRow}>
                          <span className={styles.levelBadge}>{lvl.level}</span>
                          <span style={{ fontSize: '13px', fontWeight: 600, color: '#334155', minWidth: '60px' }}>
                            Level {lvl.level}:
                          </span>
                          <select 
                            className={`${styles.select} ${styles.levelSelect}`}
                            value={lvl.role}
                            onChange={(e) => handleLevelRoleChange('overtime', index, e.target.value)}
                          >
                            {approverRoleOptions.map(role => (
                              <option key={role} value={role}>{role}</option>
                            ))}
                          </select>
                          <div className={styles.levelActions}>
                            <button 
                              type="button" 
                              className={styles.iconBtn} 
                              disabled={index === 0}
                              onClick={() => handleMoveApprovalLevel('overtime', index, -1)}
                              title="Move Up"
                            >
                              <ArrowUp size={14} />
                            </button>
                            <button 
                              type="button" 
                              className={styles.iconBtn} 
                              disabled={index === approvalConfig.overtime.levels.length - 1}
                              onClick={() => handleMoveApprovalLevel('overtime', index, 1)}
                              title="Move Down"
                            >
                              <ArrowDown size={14} />
                            </button>
                            <button 
                              type="button" 
                              className={`${styles.iconBtn} ${styles.iconBtnDanger}`}
                              disabled={approvalConfig.overtime.levels.length <= 1}
                              onClick={() => handleRemoveApprovalLevel('overtime', index)}
                              title="Remove Level"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* 4. EMPLOYEE REQUESTS WORKFLOW */}
                  <div className={styles.moduleWorkflowCard}>
                    <div className={styles.workflowHeader}>
                      <div className={styles.workflowTitleWrap}>
                        <span className={styles.moduleBadge} style={{ background: '#fce7f3', color: '#be185d' }}>
                          General
                        </span>
                        <h4 style={{ margin: 0, fontSize: '15px', fontWeight: 700, color: '#0f172a' }}>
                          Employee-Related Requests (Profile & Docs)
                        </h4>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <select 
                          className={styles.workflowTypeSelect}
                          value={approvalConfig.employeeRequests.type}
                          onChange={(e) => setApprovalConfig({
                            ...approvalConfig,
                            employeeRequests: { ...approvalConfig.employeeRequests, type: e.target.value }
                          })}
                        >
                          <option value="single">Single Level</option>
                          <option value="multi">Multi Level Approval</option>
                        </select>
                        <button 
                          type="button" 
                          className={styles.addLevelBtn}
                          disabled={!canEdit('preferences')}
                          onClick={() => handleAddApprovalLevel('employeeRequests')}
                        >
                          <Plus size={14} />
                          <span>Add Level</span>
                        </button>
                      </div>
                    </div>

                    <div className={styles.levelsChain}>
                      {(approvalConfig.employeeRequests.type === 'single'
                        ? approvalConfig.employeeRequests.levels.slice(0, 1)
                        : approvalConfig.employeeRequests.levels
                      ).map((lvl, index) => (
                        <div key={lvl.id || index} className={styles.levelRow}>
                          <span className={styles.levelBadge}>{lvl.level}</span>
                          <span style={{ fontSize: '13px', fontWeight: 600, color: '#334155', minWidth: '60px' }}>
                            Level {lvl.level}:
                          </span>
                          <select 
                            className={`${styles.select} ${styles.levelSelect}`}
                            value={lvl.role}
                            onChange={(e) => handleLevelRoleChange('employeeRequests', index, e.target.value)}
                          >
                            {approverRoleOptions.map(role => (
                              <option key={role} value={role}>{role}</option>
                            ))}
                          </select>
                          <div className={styles.levelActions}>
                            <button 
                              type="button" 
                              className={styles.iconBtn} 
                              disabled={index === 0}
                              onClick={() => handleMoveApprovalLevel('employeeRequests', index, -1)}
                              title="Move Up"
                            >
                              <ArrowUp size={14} />
                            </button>
                            <button 
                              type="button" 
                              className={styles.iconBtn} 
                              disabled={index === approvalConfig.employeeRequests.levels.length - 1}
                              onClick={() => handleMoveApprovalLevel('employeeRequests', index, 1)}
                              title="Move Down"
                            >
                              <ArrowDown size={14} />
                            </button>
                            <button 
                              type="button" 
                              className={`${styles.iconBtn} ${styles.iconBtnDanger}`}
                              disabled={approvalConfig.employeeRequests.levels.length <= 1}
                              onClick={() => handleRemoveApprovalLevel('employeeRequests', index)}
                              title="Remove Level"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                </div>
              </div>

              <div className={styles.cardFooter}>
                <div className={styles.footerLeft}>
                  Last updated: <strong>{approvalConfig.lastUpdated || 'Not configured'}</strong>
                </div>
                <div className={styles.footerActions}>
                  <button type="button" className={styles.btnSecondary} onClick={resetApprovalConfig}>
                    <RotateCcw size={14} />
                    <span>Reset</span>
                  </button>
                  <button type="button" className={styles.btnPrimary} onClick={saveApprovalConfig}>
                    <Save size={14} />
                    <span>Save Changes</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* 5. ATTENDANCE SETTINGS TAB */}
          {activeTab === 'attendance-settings' && (
            <div className={styles.configCard}>
              <div className={styles.cardBody}>
                <div className={styles.toggleRow}>
                  <div className={styles.toggleInfo}>
                    <span className={styles.toggleTitle}>Enable Manual Attendance (Monthly Summary Mode)</span>
                    <span className={styles.toggleDesc}>
                      Allow attendance to be maintained manually as monthly totals (Presents, Absents, Leaves, Week Offs, Holidays, OT) under Attendance &gt; Manual Attendance instead of daily punch tracking. Payroll will calculate from these saved monthly totals.
                    </span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <StatusBadge status={attendanceSettings.enableManualAttendance ? 'Enabled' : 'Disabled'} />
                    <label className={styles.switch}>
                      <input
                        type="checkbox"
                        checked={Boolean(attendanceSettings.enableManualAttendance)}
                        onChange={(e) =>
                          setAttendanceSettings((prev) => ({
                            ...prev,
                            enableManualAttendance: e.target.checked
                          }))
                        }
                      />
                      <span className={styles.slider}></span>
                    </label>
                  </div>
                </div>

                <div className={styles.infoNote} style={{ marginTop: '18px', padding: '12px 14px', borderRadius: '8px', background: '#eff6ff', border: '1px solid #bfdbfe', color: '#1e3a8a', fontSize: '13px', lineHeight: 1.5 }}>
                  <strong>Note:</strong> When Manual Attendance is enabled, attendance is maintained manually instead of being automatically captured through employee punches. If an employee marks a punch, update the monthly attendance manually from{' '}
                  <button
                    type="button"
                    onClick={() => navigate(`${location.pathname.startsWith('/user') ? '/user' : '/admin'}/attendance`)}
                    style={{ background: 'none', border: 'none', color: '#1d4ed8', fontWeight: 700, textDecoration: 'underline', cursor: 'pointer', padding: 0 }}
                  >
                    Attendance &gt; Manual Attendance
                  </button>.
                </div>
              </div>

              {canEdit('preferences') && (
                <div className={styles.cardFooter}>
                  <div className={styles.footerLeft}>
                    Last updated: <strong>{attendanceSettings.lastUpdated || 'Not configured'}</strong>
                  </div>
                  <div className={styles.footerActions}>
                    <button
                      type="button"
                      className={styles.btnPrimary}
                      onClick={saveAttendanceSettings}
                      disabled={isSaving}
                    >
                      {isSaving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                      <span>{isSaving ? 'Saving...' : 'Save Changes'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

        </div>
      </div>
    </AdminLayout>
  );
}

export default Preferences;

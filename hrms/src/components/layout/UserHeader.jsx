import React, { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Menu,
  Bell,
  ChevronDown,
  User,
  Settings,
  LogOut,
  Shield
} from 'lucide-react';
import styles from './UserHeader.module.css';
import Avatar from '../common/Avatar';
import Dropdown from '../common/Dropdown';
import { usePermissions } from '../../context/PermissionContext';
import notificationService from '../../services/notificationService';
import ExternalLinksDrawer from './ExternalLinksDrawer';

function UserHeader({ onToggleSidebar, onLogout }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { currentUser, userRole } = usePermissions();
  const [isLinksDrawerOpen, setIsLinksDrawerOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  const companyId = currentUser?.companyId || 'RRS8392014SEC';

  React.useEffect(() => {
    let isMounted = true;
    const fetchUnread = async () => {
      try {
        const count = await notificationService.getUnreadCount(companyId);
        if (isMounted) setUnreadCount(count);
      } catch {}
    };

    fetchUnread();
    const interval = setInterval(fetchUnread, 15000);

    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, [companyId]);

  const getBreadcrumb = () => {
    const path = location.pathname;
    if (path.startsWith('/user/dashboard')) return 'Dashboard';
    if (path.startsWith('/user/clients')) return 'Workforce / Clients';
    if (path.startsWith('/user/companies')) return 'Workforce / Clients';
    if (path.startsWith('/user/employees/transfer')) return 'Workforce / HR Management / Employee Transfer';
    if (path.startsWith('/user/employees')) return 'Workforce / Employees';
    if (path.startsWith('/user/hr-management')) return 'Workforce / HR Management';
    if (path.startsWith('/user/letter-management') || path.startsWith('/user/letters')) return 'Workforce / HR Management / Letter Management';
    if (path.startsWith('/user/greetings')) return 'Workforce / HR Management / Greetings';
    if (path.startsWith('/user/upcoming-events')) return 'Dashboard / Events';
    if (path.startsWith('/user/notifications')) {
      return location.search.includes('tab=announcements') ? 'Workforce / HR Management / Announcements' : 'Settings / Notifications';
    }
    if (path.startsWith('/user/daily-punches')) return 'Workforce / Daily Punches';
    if (path.startsWith('/user/correction-requests')) return 'Workforce / Correction Requests';
    if (path.startsWith('/user/biometric-attendance')) return 'Workforce / Biometric Attendance';
    if (path.startsWith('/user/attendance')) return 'Workforce / Attendance';
    if (path.startsWith('/user/shifts')) return 'Workforce / Shift Management';
    if (path.startsWith('/user/payroll-setup')) return 'Payroll Management / Payroll Setup';
    if (path.startsWith('/user/statutory-setup')) return 'Payroll Management / Statutory Setup';
    if (path.startsWith('/user/loans')) return 'Payroll Management / Loans';
    if (path.startsWith('/user/reimbursements')) return 'Payroll Management / Reimbursements';
    if (path.startsWith('/user/overtime')) return 'Payroll Management / Overtime';
    if (path.startsWith('/user/payroll')) {
      if (path.includes('/pending-exits')) return 'Payroll Management / Separation / Pending Exits';
      if (path.includes('/finalized-exits')) return 'Payroll Management / Separation / Finalized Exits';
      if (path.includes('/fnf-initiate') || path.includes('/separation-initiate') || path.includes('/fnf/initiate')) {
        return 'Payroll Management / Separation / Initiate Separation';
      }
      if (location.search.includes('tab=run-payroll')) return 'Payroll Management / Run Payroll';
      if (location.search.includes('tab=recalculation')) return 'Payroll Management / Recalculation';
      if (location.search.includes('tab=hold-salary')) return 'Payroll Management / Hold Salary';
      if (location.search.includes('tab=structure')) return 'System / Organization Setup / Salary Structure';
      if (location.search.includes('tab=rate-revision')) return 'Payroll Management / Rate Revision';
      if (location.search.includes('tab=arrears')) return 'Payroll Management / Arrears';
      if (location.search.includes('tab=slips')) return 'Workforce / Employees / Salary Slips';
      if (location.search.includes('tab=statutory') && location.search.includes('statutoryTab=pf')) return 'Management / Reports / PF Statutory Return';
      if (location.search.includes('tab=statutory') && location.search.includes('statutoryTab=esi')) return 'Management / Reports / ESI Statutory Return';
      if (location.search.includes('tab=statutory')) return 'Management / Reports / Statutory Reports';
      if (location.search.includes('tab=fnf')) return 'Payroll Management / Separation';
      if (location.search.includes('tab=gratuity')) return 'Payroll Management / Gratuity Management';
      if (location.search.includes('tab=bonus')) return 'Payroll Management / Bonus Management';
      return 'Payroll Management / New Month Create';
    }
    if (path.startsWith('/user/leave')) return 'Management / Leave';
    if (path.startsWith('/user/inventory')) {
      const base = location.search.includes('type=asset')
        ? 'Management / Asset Management'
        : 'Management / Uniform Management';
      if (location.search.includes('tab=movement')) return `${base} / Stock Movements`;
      if (location.search.includes('tab=clearance')) {
        return `${base} / ${location.search.includes('type=asset') ? 'Asset Clearance' : 'Uniform Clearance'}`;
      }
      if (location.search.includes('tab=issued')) {
        return `${base} / ${location.search.includes('type=asset') ? 'Issued Assets' : 'Issued Uniforms'}`;
      }
      if (location.search.includes('tab=returns')) return `${base} / Return History`;
      return base;
    }
    if (path.startsWith('/user/reports')) return 'Management / Reports';
    if (path.startsWith('/user/company-setup')) return 'System / Organization Setup';
    if (path.startsWith('/user/work-locations')) return 'System / Work Locations';
    if (path.startsWith('/user/masters')) return 'System / Masters';
    if (path.startsWith('/user/roles-permissions')) {
      if (location.search.includes('tab=users')) return 'System / Role & Permissions / Assigned Users';
      if (location.search.includes('tab=permissions') || location.search.includes('tab=matrix')) return 'System / Role & Permissions / Permission Matrix';
      return 'System / Role & Permissions / Role & Access';
    }
    if (path.startsWith('/user/users')) return 'System / User Management';
    if (path.startsWith('/user/preferences')) {
      if (location.search.includes('tab=email')) return 'System / Preferences / Email Settings';
      if (location.search.includes('tab=notifications')) return 'System / Preferences / Notification Settings';
      if (location.search.includes('tab=approvals')) return 'System / Preferences / Approval Settings';
      return 'System / Preferences / Employee Portal';
    }
    if (path.startsWith('/user/templates')) return 'System / Templates';
    if (path.startsWith('/user/document-compliance')) {
      if (location.search.includes('tab=verification-rules')) return 'System / Policies / Verification Rules';
      if (location.search.includes('tab=expiry-alert')) return 'System / Policies / Expiry Alert';
      if (location.search.includes('tab=police-verification')) return 'System / Policies / Police Verification';
      return 'System / Policies';
    }
    return 'User Portal';
  };

  return (
    <header className={styles.header} aria-label="User portal header">
      {/* Left side: Toggle button and section label */}
      <div className={styles.left}>
        <button
          onClick={onToggleSidebar}
          className={styles.toggleBtn}
          aria-label="Toggle sidebar panel"
        >
          <Menu size={20} strokeWidth={2.2} />
        </button>
        <span className={styles.breadcrumb}>{getBreadcrumb()}</span>
      </div>

      {/* Right side: Notifications, Profile dropdown */}
      <div className={styles.right}>
        {/* Notifications */}
        <div className={styles.notificationWrapper}>
          <button
            className={styles.actionBtn}
            onClick={() => navigate('/user/notifications')}
            aria-label="View recent alerts"
            title="Notifications"
          >
            <Bell size={19} strokeWidth={2} />
            {unreadCount > 0 && (
              <span className={styles.badge} aria-label={`${unreadCount} unread notifications`}>
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </button>
        </div>

        {/* Vertical divider */}
        <span className={styles.divider} />

        {/* User profile dropdown */}
        <Dropdown
          align="right"
          trigger={
            <button className={styles.profileTrigger} aria-label="Profile options menu">
              <Avatar
                initials={currentUser?.initials || (currentUser?.name ? currentUser.name.split(' ').map(n=>n[0]).join('').toUpperCase().slice(0,2) : 'US')}
                size="sm"
                name={currentUser?.name || 'User'}
              />
              <div className={styles.profileMeta}>
                <span className={styles.profileName}>{currentUser?.name || 'User'}</span>
                <span className={styles.profileRole}>{userRole || currentUser?.roleName || currentUser?.role || 'Custom Role'}</span>
              </div>
              <ChevronDown size={14} className={styles.chevron} />
            </button>
          }
        >
          <ul className={styles.dropdownMenu}>
            <li className={styles.dropdownItem}>
              <a href="#" onClick={(e) => e.preventDefault()} className={styles.dropdownLink}>
                <User size={14} />
                <span>My Profile</span>
              </a>
            </li>
            <li className={styles.dropdownItemDivider} />
            <li className={styles.dropdownItem}>
              <button onClick={onLogout} className={`${styles.dropdownLink} ${styles.logoutOption}`}>
                <LogOut size={14} />
                <span>Logout</span>
              </button>
            </li>
          </ul>
        </Dropdown>

        {/* External Portals / Apps Trigger (9-dots icon) */}
        <button
          type="button"
          className={styles.appsGridBtn}
          onClick={() => setIsLinksDrawerOpen(true)}
          title="Government & Statutory Portals"
          aria-label="Open Government & Statutory Portals"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
            <circle cx="4" cy="4" r="2.5" />
            <circle cx="12" cy="4" r="2.5" />
            <circle cx="20" cy="4" r="2.5" />
            <circle cx="4" cy="12" r="2.5" />
            <circle cx="12" cy="12" r="2.5" />
            <circle cx="20" cy="12" r="2.5" />
            <circle cx="4" cy="20" r="2.5" />
            <circle cx="12" cy="20" r="2.5" />
            <circle cx="20" cy="20" r="2.5" />
          </svg>
        </button>
      </div>

      {/* External Statutory Links Drawer */}
      <ExternalLinksDrawer
        isOpen={isLinksDrawerOpen}
        onClose={() => setIsLinksDrawerOpen(false)}
      />
    </header>
  );
}

export default UserHeader;

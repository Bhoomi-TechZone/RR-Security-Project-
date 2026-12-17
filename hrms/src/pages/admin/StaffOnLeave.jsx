import React, { useEffect, useMemo, useState, useCallback } from 'react';
import { useLocation, useNavigate, useSearchParams, Link } from 'react-router-dom';
import {
  CalendarDays,
  ChevronLeft,
  Search,
  RotateCcw
} from 'lucide-react';
import AdminLayout from '../../components/layout/AdminLayout';
import StatusBadge from '../../components/common/StatusBadge';
import EmptyState from '../../components/common/EmptyState';
import { useCompany } from '../../context/CompanyContext';
import leaveService from '../../services/leaveService';
import styles from './Leave.module.css';
import companyStyles from '../../components/companies/CompanyForm.module.css';

const formatDate = (dateString) => {
  if (!dateString) return '—';
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return dateString;
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  }).format(date);
};

const getDateRange = (fromDate, toDate) => {
  if (!fromDate || !toDate) return [];
  const dates = [];
  const start = new Date(`${String(fromDate).slice(0, 10)}T00:00:00`);
  const end = new Date(`${String(toDate).slice(0, 10)}T00:00:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return [];
  const diff = Math.round((end - start) / 86400000);
  if (diff < 0 || diff > 365) return [];

  for (let i = 0; i <= diff; i += 1) {
    const next = new Date(start);
    next.setDate(start.getDate() + i);
    const y = next.getFullYear();
    const m = String(next.getMonth() + 1).padStart(2, '0');
    const d = String(next.getDate()).padStart(2, '0');
    dates.push(`${y}-${m}-${d}`);
  }
  return dates;
};

export default function StaffOnLeave() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const { activeCompany } = useCompany();
  const compId = activeCompany?.companyId || activeCompany?.id;

  const isUserPanel = location.pathname.startsWith('/user');
  const dashboardPath = isUserPanel ? '/user/dashboard' : '/admin/dashboard';
  const calendarPath = isUserPanel ? '/user/leave?tab=calendar' : '/admin/leave?tab=calendar';

  const [selectedDate, setSelectedDate] = useState(() => searchParams.get('date') || '');
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [leaveRequests, setLeaveRequests] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setSelectedDate(searchParams.get('date') || '');
  }, [searchParams]);

  const fetchLeaves = useCallback(async () => {
    if (!compId) return;
    setLoading(true);
    try {
      const data = await leaveService.getLeaveRequests(compId);
      setLeaveRequests(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Failed to load staff on leave:', err);
      setLeaveRequests([]);
    } finally {
      setLoading(false);
    }
  }, [compId]);

  useEffect(() => {
    fetchLeaves();
  }, [fetchLeaves]);

  const activeLeaves = useMemo(() => {
    return leaveRequests.filter((item) => {
      if (item.status === 'Cancelled' || item.status === 'Rejected') return false;
      if (selectedDate) {
        const range = getDateRange(item.fromDate || item.from, item.toDate || item.to);
        if (!range.includes(selectedDate)) return false;
      }
      if (statusFilter && item.status !== statusFilter) return false;
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const name = (item.employeeName || '').toLowerCase();
        const code = (item.employeeId || item.employeeCode || '').toLowerCase();
        const client = (item.clientName || '').toLowerCase();
        const type = (item.leaveType || item.leaveTypeName || '').toLowerCase();
        if (!name.includes(q) && !code.includes(q) && !client.includes(q) && !type.includes(q)) {
          return false;
        }
      }
      return true;
    });
  }, [leaveRequests, selectedDate, statusFilter, searchTerm]);

  const handleDateChange = (val) => {
    setSelectedDate(val);
    if (val) {
      setSearchParams({ date: val });
    } else {
      setSearchParams({});
    }
  };

  return (
    <AdminLayout>
      <div className={styles.container}>
        {/* Breadcrumb */}
        <div className={styles.breadcrumb}>
          <Link to={dashboardPath} className={styles.crumbLink}>Dashboard</Link>
          <span className={styles.separator}>/</span>
          <Link to={calendarPath} className={styles.crumbLink}>Roster &amp; Calendar</Link>
          <span className={styles.separator}>/</span>
          <span className={styles.crumbActive}>Staff on Leave</span>
        </div>

        {/* Header */}
        <header className={styles.header}>
          <div className={styles.titleBlock}>
            <h1 className={styles.title}>
              <CalendarDays size={18} />
              <span>
                Staff on Leave {selectedDate ? `(${formatDate(selectedDate)})` : '(All Active Leaves)'}
              </span>
            </h1>
            <p className={styles.subtitle}>
              Detailed list of employees on leave{selectedDate ? ` on ${formatDate(selectedDate)}` : ''} for{' '}
              {activeCompany?.name || 'Active Company'}.
            </p>
          </div>

          <div className={styles.topActions}>
            <button
              type="button"
              className={companyStyles.colorfulBackBtn}
              onClick={() => navigate(calendarPath)}
            >
              <ChevronLeft size={14} />
              <span>Back to Calendar</span>
            </button>
          </div>
        </header>

        {/* Unified Filter & Table Card (Matching Clients & Employees) */}
        <div
          style={{
            background: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: '10px',
            overflow: 'hidden',
            boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)'
          }}
        >
          {/* Filters */}
          <div
            style={{
              padding: '16px 20px',
              borderBottom: '1px solid #e2e8f0',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'flex-end',
              gap: '14px'
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', minWidth: '185px' }}>
              <label className={styles.fieldLabel} style={{ fontSize: '13px', fontWeight: 600, color: '#334155' }}>
                Status
              </label>
              <select
                className={styles.select}
                style={{ height: '38px', borderRadius: '6px', fontSize: '13.5px' }}
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="">All Active Statuses</option>
                <option value="Approved">Approved</option>
                <option value="Pending Supervisor Approval">Pending Supervisor Approval</option>
                <option value="Pending HR Approval">Pending HR Approval</option>
              </select>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', minWidth: '170px' }}>
              <label className={styles.fieldLabel} style={{ fontSize: '13px', fontWeight: 600, color: '#334155' }}>
                Filter by Date
              </label>
              <input
                className={styles.input}
                style={{ height: '38px', borderRadius: '6px', fontSize: '13.5px' }}
                type="date"
                value={selectedDate}
                onChange={(e) => handleDateChange(e.target.value)}
              />
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', flex: '1 1 260px', maxWidth: '340px' }}>
              <label className={styles.fieldLabel} style={{ fontSize: '13px', fontWeight: 600, color: '#334155' }}>
                Search Employee / Leave
              </label>
              <div style={{ display: 'flex', alignItems: 'center' }}>
                <input
                  className={styles.input}
                  type="text"
                  placeholder="Search name, code, client, or leave..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  style={{
                    height: '38px',
                    fontSize: '13.5px',
                    borderTopRightRadius: 0,
                    borderBottomRightRadius: 0,
                    borderRight: 'none'
                  }}
                />
                <span
                  style={{
                    height: '38px',
                    width: '38px',
                    backgroundColor: '#2563eb',
                    color: '#ffffff',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderTopRightRadius: '6px',
                    borderBottomRightRadius: '6px',
                    flexShrink: 0
                  }}
                >
                  <Search size={15} />
                </span>
              </div>
            </div>

            {(selectedDate || searchTerm || statusFilter) && (
              <button
                type="button"
                className={styles.resetBtn}
                onClick={() => {
                  setSearchTerm('');
                  setStatusFilter('');
                  handleDateChange('');
                }}
                style={{ height: '38px', fontSize: '13.5px', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
              >
                <RotateCcw size={13} />
                <span>Show All</span>
              </button>
            )}
          </div>

          {/* Detailed Table */}
          {loading ? (
            <div style={{ padding: '40px', textAlign: 'center', color: '#64748b' }}>
              Loading staff on leave...
            </div>
          ) : activeLeaves.length === 0 ? (
            <div className={styles.emptyWrap}>
              <EmptyState
                title="No employees on leave"
                description={
                  selectedDate
                    ? `No active or pending leave records found for ${formatDate(selectedDate)}.`
                    : 'No active or pending leave records found.'
                }
                actionLabel={selectedDate ? 'Show All Active Leaves' : 'Back to Calendar'}
                onAction={() => (selectedDate ? handleDateChange('') : navigate(calendarPath))}
              />
            </div>
          ) : (
            <div className={styles.tableWrapper}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Employee</th>
                    <th>Client &amp; Site</th>
                    <th>Department</th>
                    <th>Leave Type</th>
                    <th>Duration</th>
                    <th>Days</th>
                    <th>Status</th>
                    <th>Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {activeLeaves.map((item, idx) => {
                    const fromStr = item.fromDate || item.from;
                    const toStr = item.toDate || item.to;
                    return (
                      <tr key={item.id || item.leaveId || item._id || idx}>
                        <td style={{ fontWeight: 600, color: '#64748b' }}>{idx + 1}</td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                            <span
                              style={{
                                width: '34px',
                                height: '34px',
                                borderRadius: '50%',
                                backgroundColor: '#e0e7ff',
                                color: '#2563eb',
                                fontSize: '12px',
                                fontWeight: 700,
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                flexShrink: 0
                              }}
                            >
                              {(item.employeeName || 'EM').trim().slice(0, 2).toUpperCase()}
                            </span>
                            <div>
                              <div style={{ fontWeight: 600, color: '#0f172a', lineHeight: 1.3 }}>
                                {item.employeeName || '—'}
                              </div>
                              <div style={{ marginTop: '3px' }}>
                                <span
                                  style={{
                                    display: 'inline-block',
                                    fontSize: '12.5px',
                                    fontWeight: 700,
                                    color: '#1d4ed8',
                                    backgroundColor: '#eff6ff',
                                    border: '1px solid #bfdbfe',
                                    padding: '1px 7px',
                                    borderRadius: '4px',
                                    fontFamily: 'monospace'
                                  }}
                                >
                                  {item.employeeId || item.employeeCode || '—'}
                                </span>
                              </div>
                            </div>
                          </div>
                        </td>
                        <td>
                          <div style={{ color: '#0f172a', fontWeight: 500 }}>{item.clientName || '—'}</div>
                          {item.siteName && (
                            <div style={{ fontSize: '11.5px', color: '#64748b' }}>{item.siteName}</div>
                          )}
                        </td>
                        <td>{item.department || '—'}</td>
                        <td>
                          <span style={{ fontWeight: 600, color: '#2563eb' }}>
                            {item.leaveType || item.leaveTypeName || '—'}
                          </span>
                        </td>
                        <td>
                          {formatDate(fromStr)}
                          {toStr && toStr !== fromStr ? ` → ${formatDate(toStr)}` : ''}
                        </td>
                        <td style={{ fontWeight: 600 }}>{item.days || item.totalDays || 1}</td>
                        <td>
                          <StatusBadge status={item.status || 'Pending'} />
                        </td>
                        <td style={{ maxWidth: '220px', color: '#475569', fontSize: '12.5px' }}>
                          {item.reason || '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </AdminLayout>
  );
}

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useLocation, useSearchParams, Link } from 'react-router-dom';
import { Download, CheckCircle, Clock, AlertCircle, FileSpreadsheet, UploadCloud, Trash2, Loader2, AlertTriangle, RefreshCw, CalendarDays, CalendarRange, LayoutDashboard, ClipboardCheck, ChevronDown } from 'lucide-react';
import * as XLSX from 'xlsx';
import AdminLayout from '../../components/layout/AdminLayout';
import AttendanceFilters from '../../components/attendance/AttendanceFilters';
import AttendanceTable from '../../components/attendance/AttendanceTable';
import AttendanceDetailsDrawer from '../../components/attendance/AttendanceDetailsDrawer';
import AttendanceCorrectionModal from '../../components/attendance/AttendanceCorrectionModal';
import CorrectionReviewDrawer from '../../components/attendance/CorrectionReviewDrawer';
import AttendanceExportModal from '../../components/attendance/AttendanceExportModal';
import AttendanceImportModal from '../../components/attendance/AttendanceImportModal';
import Pagination from '../../components/common/Pagination';
import Toast from '../../components/common/Toast';
import RequestBackButton from '../../components/common/RequestBackButton';

import { useCompany } from '../../context/CompanyContext';
import { usePermissions } from '../../context/PermissionContext';
import attendanceService from '../../services/attendanceService';
import { clientService } from '../../services/clientService';
import employeeService from '../../services/employeeService';
import { getStoredHubRequests, updateHubRequestStatus } from '../../data/requestHubData';
import styles from './Attendance.module.css';

const getLocalDateStr = () => {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

function formatPeriodBadge(monthVal, fallbackDate) {
  const raw = monthVal || (fallbackDate ? fallbackDate.slice(0, 7) : '');
  if (/^\d{4}-\d{2}$/.test(raw)) {
    const [y, m] = raw.split('-').map(Number);
    const d = new Date(y, (m || 1) - 1, 1);
    if (!isNaN(d.getTime())) {
      return `${d.toLocaleDateString('en-US', { month: 'short' }).toUpperCase()}-${y}`;
    }
  }
  return raw || fallbackDate || 'this month';
}

function DeleteAttendanceConfirmModal({ isOpen, record, isDeleting, onClose, onConfirm, activeTab, selectedMonth }) {
  if (!isOpen || !record) return null;

  const periodDisplay = formatPeriodBadge(record.month || selectedMonth, record.date);

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(15, 23, 42, 0.45)',
        backdropFilter: 'blur(3px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1060,
        padding: 16,
      }}
      role="dialog"
      aria-modal="true"
      onClick={() => !isDeleting && onClose()}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: 10,
          boxShadow: '0 20px 25px -5px rgba(15, 23, 42, 0.16)',
          width: '100%',
          maxWidth: 440,
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            padding: '22px 24px 18px',
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
            fontSize: 14,
            color: '#1e293b',
            lineHeight: 1.5,
          }}
        >
          <p style={{ margin: 0 }}>
            You are about to delete attendance of this employee:
          </p>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
            <div>
              Employee Name: <strong style={{ color: '#0f172a' }}>{record.employeeName || record.employeeId}</strong>
            </div>
            <div>
              Period: <strong style={{ color: '#0f172a' }}>{periodDisplay}</strong>
            </div>
          </div>

          <p style={{ margin: 0 }}>
            Are you sure you want to delete?
          </p>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-end',
            gap: 14,
            padding: '14px 24px 18px',
            borderTop: '1px solid #e2e8f0',
          }}
        >
          <button
            type="button"
            onClick={onClose}
            disabled={isDeleting}
            style={{
              padding: '8px 12px',
              border: 'none',
              background: 'transparent',
              borderRadius: 6,
              fontSize: 13.5,
              fontWeight: 600,
              cursor: isDeleting ? 'not-allowed' : 'pointer',
              color: '#64748b',
            }}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isDeleting}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '9px 18px',
              border: 'none',
              background: '#f3c68f',
              color: '#0f172a',
              borderRadius: 6,
              fontSize: 13.5,
              fontWeight: 600,
              cursor: isDeleting ? 'not-allowed' : 'pointer',
              opacity: isDeleting ? 0.7 : 1,
            }}
          >
            {isDeleting && <Loader2 size={14} className="animate-spin" />}
            <span>{isDeleting ? 'Deleting...' : 'Yes, Delete'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

const INITIAL_FILTERS = {
  search: '',
  companyId: '',
  site: '',
  department: '',
  status: '',
  employeeId: ''
};

const sanitizeRecords = (list) => {
  if (!Array.isArray(list)) return [];
  return list.map((r) => {
    let checkIn = r.checkIn;
    let checkOut = r.checkOut;
    if (typeof checkIn === 'string' && checkIn.includes('NaN')) {
      checkIn = checkIn.replace(/:NaN/g, ':00');
    }
    if (typeof checkOut === 'string' && checkOut.includes('NaN')) {
      checkOut = checkOut.replace(/:NaN/g, ':00');
    }
    return {
      ...r,
      id: r.id || r._id || `att_${Math.random()}`,
      checkIn,
      checkOut
    };
  });
};

const addDays = (dateStr, n) => {
  const base = dateStr || getLocalDateStr();
  const [y, m, day] = base.split('-').map(Number);
  const d = new Date(y, (m || 1) - 1, (day || 1) + n);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
};

const addMonths = (monthStr, n) => {
  const [y, m] = (monthStr || new Date().toISOString().slice(0, 7)).split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  const nextY = d.getFullYear();
  const nextM = String(d.getMonth() + 1).padStart(2, '0');
  return `${nextY}-${nextM}`;
};

const getWeekRange = (dateStr) => {
  const d = dateStr ? new Date(dateStr + 'T00:00:00') : new Date();
  const day = d.getDay();
  const diffToMonday = d.getDate() - day + (day === 0 ? -6 : 1);
  const monday = new Date(d);
  monday.setDate(diffToMonday);
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);

  const toYMD = (dt) => {
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const dayNum = String(dt.getDate()).padStart(2, '0');
    return `${y}-${m}-${dayNum}`;
  };

  return {
    start: toYMD(monday),
    end: toYMD(sunday)
  };
};

function Attendance() {
  const { activeCompany } = useCompany();
  const { canAdd, canExport, canApprove } = usePermissions();
  const compId = activeCompany?.companyId || activeCompany?.id || 'RRS8392014SEC';

  // --- Dynamic State Loaded directly from MongoDB Atlas ---
  const [records, setRecords] = useState([]);
  const [corrections, setCorrections] = useState([]);
  const [clientsList, setClientsList] = useState([]);
  const [employeesList, setEmployeesList] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

  // --- Granular Filter View Mode & Date States ---
  const location = useLocation();
  const isUserView = location.pathname.startsWith('/user/');
  const isFromRequestsHub = Boolean(location.state?.fromRequestsHub);
  const [searchParams, setSearchParams] = useSearchParams();
  const todayStr = getLocalDateStr();
  const currentMonthStr = todayStr.slice(0, 7);
  const currentYearStr = String(new Date().getFullYear());

  const urlDate = searchParams.get('date');
  const urlMode = searchParams.get('mode') || 'month';

  const [viewMode, setViewMode] = useState(urlMode);
  const [selectedDate, setSelectedDate] = useState(() => urlDate || todayStr);
  const [selectedMonth, setSelectedMonth] = useState(currentMonthStr);
  const [selectedYear, setSelectedYear] = useState(currentYearStr);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const [activeTab, setActiveTab] = useState(() => {
    const t = searchParams.get('tab');
    if (t === 'daily') return 'daily';
    if (t === 'weekly') return 'weekly';
    if (t === 'monthly') return 'monthly';
    return 'overview';
  });

  const [selectedWeekDate, setSelectedWeekDate] = useState(todayStr);
  const weekRange = useMemo(() => getWeekRange(selectedWeekDate), [selectedWeekDate]);

  // --- Filters & Pagination ---
  const [filters, setFilters] = useState(() => ({
    ...INITIAL_FILTERS,
    status: searchParams.get('status') || '',
  }));
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 10;

  // --- Modals & Drawers ---
  const [viewDrawerRecord, setViewDrawerRecord] = useState(null);
  const [editModalRecord, setEditModalRecord] = useState(null);
  const [deleteModalRecord, setDeleteModalRecord] = useState(null);
  const [isDeletingRecord, setIsDeletingRecord] = useState(false);
  const [reviewRequest, setReviewRequest] = useState(null);
  const [showExportModal, setShowExportModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [toast, setToast] = useState(null);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const optionsRef = useRef(null);

  useEffect(() => {
    const handleOutside = (e) => {
      if (optionsRef.current && !optionsRef.current.contains(e.target)) {
        setOptionsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const showToast = (message, type = 'success') => {
    setToast({ message, type });
  };

  const handleManualRefresh = async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    const minSpin = new Promise((resolve) => setTimeout(resolve, 700));
    try {
      await Promise.all([fetchRecords(), minSpin]);
      showToast('Attendance records refreshed.', 'info');
    } finally {
      setIsRefreshing(false);
    }
  };

  // Fetch Master Clients & Employees
  useEffect(() => {
    const fetchMasters = async () => {
      try {
        const [cls, emps] = await Promise.all([
          clientService.getClients(compId).catch(() => []),
          employeeService.getEmployees(compId).catch(() => [])
        ]);
        setClientsList(cls || []);
        setEmployeesList(Array.isArray(emps) ? emps : (emps?.employees || []));
      } catch (err) {
        console.warn('Error fetching master records:', err);
      }
    };
    fetchMasters();
  }, [compId]);

  // Fetch Records from Database
  const fetchRecords = useCallback(async () => {
    try {
      setIsLoading(true);
      const params = {};

      if (activeTab === 'daily') {
        if (selectedDate) {
          params.date = selectedDate;
        }
      } else if (activeTab === 'monthly' || activeTab === 'overview') {
        if (selectedMonth) {
          params.month = selectedMonth;
        }
      } else if (activeTab === 'weekly') {
        if (weekRange.start && weekRange.end) {
          params.fromDate = weekRange.start;
          params.toDate = weekRange.end;
        }
      } else if (viewMode === 'year' && selectedYear) {
        params.year = selectedYear;
      } else if (viewMode === 'range' && fromDate && toDate) {
        params.fromDate = fromDate;
        params.toDate = toDate;
      }

      if (filters.search) params.search = filters.search;
      if (filters.employeeId) params.employeeId = filters.employeeId;
      if (filters.companyId) params.clientName = filters.companyId;
      if (filters.site) params.site = filters.site;
      if (filters.department) params.department = filters.department;
      if (filters.status) params.status = filters.status;

      const data = await attendanceService.getAttendanceRecords(compId, params);
      const list = Array.isArray(data) ? data : (data.records || []);
      setRecords(sanitizeRecords(list));

      const corrs = await attendanceService.getCorrectionRequests(compId).catch(() => []);
      const apiCorrs = Array.isArray(corrs) ? corrs : [];
      const hubCorrs = getStoredHubRequests()
        .filter((item) => item.categoryId === 'attendance-correction')
        .map((item) => ({
          id: item.id,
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
      const mergedCorrs = [
        ...hubCorrs.filter((hc) => !apiIds.has(hc.id)),
        ...apiCorrs
      ];
      setCorrections(mergedCorrs);
    } catch (err) {
      console.warn('MongoDB attendance load error:', err.message);
    } finally {
      setIsLoading(false);
    }
  }, [compId, activeTab, viewMode, selectedDate, selectedMonth, selectedYear, weekRange.start, weekRange.end, fromDate, toDate, filters]);

  useEffect(() => {
    fetchRecords();
  }, [fetchRecords]);

  // Tab & Timeframe Navigation Handlers
  const handleTabChange = (tabKey) => {
    setActiveTab(tabKey);
    setCurrentPage(1);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (tabKey === 'overview') {
        next.delete('tab');
        next.delete('date');
      } else {
        next.set('tab', tabKey);
        if (tabKey !== 'daily') next.delete('date');
      }
      return next;
    }, { state: location.state });
  };

  const handlePrevWeek = () => {
    setSelectedWeekDate((prev) => addDays(prev, -7));
    setCurrentPage(1);
  };

  const handleNextWeek = () => {
    setSelectedWeekDate((prev) => addDays(prev, 7));
    setCurrentPage(1);
  };

  const handleWeekDateChange = (newDate) => {
    if (!newDate) return;
    setSelectedWeekDate(newDate);
    setCurrentPage(1);
  };

  // Date / Mode Change Handlers
  const handleViewModeChange = (mode) => {
    setViewMode(mode);
    setCurrentPage(1);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('mode', mode);
      return next;
    });
  };

  const handleDateChange = (newDate) => {
    setSelectedDate(newDate);
    setCurrentPage(1);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (newDate) next.set('date', newDate);
      else next.delete('date');
      return next;
    });
  };

  const handleMonthChange = (newMonth) => {
    setSelectedMonth(newMonth);
    setCurrentPage(1);
  };

  const handleYearChange = (newYear) => {
    setSelectedYear(newYear);
    setCurrentPage(1);
  };

  const handleRangeChange = ({ fromDate: fDate, toDate: tDate }) => {
    setFromDate(fDate);
    setToDate(tDate);
    setCurrentPage(1);
  };

  const handleFilterChange = (newFilters) => {
    setFilters(newFilters);
    setCurrentPage(1);
  };

  const handleResetFilters = () => {
    const today = getLocalDateStr();
    setFilters(INITIAL_FILTERS);
    setSelectedDate(today);
    setSelectedWeekDate(today);
    setSelectedMonth(today.slice(0, 7));
    setSelectedYear(String(new Date().getFullYear()));
    setFromDate('');
    setToDate('');
    setCurrentPage(1);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete('search');
      next.delete('status');
      next.delete('date');
      return next;
    });
  };

  // Sync URL search params for tabs and dates
  useEffect(() => {
    const tab = searchParams.get('tab');
    if (tab === 'daily') {
      setActiveTab('daily');
    } else if (tab === 'weekly') {
      setActiveTab('weekly');
    } else if (tab === 'monthly') {
      setActiveTab('monthly');
    } else {
      setActiveTab('overview');
    }

    const dateParam = searchParams.get('date');
    if (dateParam && dateParam !== selectedDate) {
      setSelectedDate(dateParam);
    }

    const modeParam = searchParams.get('mode');
    if (modeParam && modeParam !== viewMode) {
      setViewMode(modeParam);
    }
  }, [searchParams]);

  // Filtered records for active view mode and search/dropdown filters
  const filteredRecords = useMemo(() => {
    const list = records.filter((r) => {
      if (activeTab === 'daily') {
        if (selectedDate && r.date && r.date !== selectedDate) return false;
      } else if (activeTab === 'monthly') {
        if (selectedMonth && r.date && !r.date.startsWith(selectedMonth)) return false;
      } else if (activeTab === 'weekly') {
        if (weekRange.start && weekRange.end && r.date) {
          if (r.date < weekRange.start || r.date > weekRange.end) return false;
        }
      } else if (activeTab === 'overview') {
        if (selectedMonth) {
          const [selY, selM] = selectedMonth.split('-');
          const monthNames = [
            'january', 'february', 'march', 'april', 'may', 'june',
            'july', 'august', 'september', 'october', 'november', 'december'
          ];
          const selMonthName = selM ? monthNames[parseInt(selM, 10) - 1] : '';
          const matchDate = r.date && (r.date.startsWith(selectedMonth) || (selMonthName && String(r.date).toLowerCase().includes(selMonthName)));
          const rMonthLower = String(r.month || '').toLowerCase();
          const matchMonth = r.month && (
            r.month === selectedMonth ||
            rMonthLower.includes(selectedMonth.toLowerCase()) ||
            (selMonthName && rMonthLower.includes(selMonthName))
          );
          const rYearMatch = !selY || !r.year || String(r.year) === String(selY) || (r.date && r.date.startsWith(selY));
          if (!matchDate && !(matchMonth && rYearMatch)) return false;
        }
      } else if (viewMode === 'year' && selectedYear) {
        const matchDate = r.date && r.date.startsWith(selectedYear);
        const matchYear = r.year && String(r.year) === String(selectedYear);
        if (!matchDate && !matchYear) return false;
      } else if (viewMode === 'range') {
        if (fromDate && r.date && r.date < fromDate) return false;
        if (toDate && r.date && r.date > toDate) return false;
      }

      // Search matches name, ID, client
      if (filters.search) {
        const query = filters.search.toLowerCase();
        const matchesName = (r.employeeName || '').toLowerCase().includes(query);
        const matchesId = (r.employeeId || '').toLowerCase().includes(query);
        const matchesClient = (r.clientName || r.companyName || '').toLowerCase().includes(query);
        if (!matchesName && !matchesId && !matchesClient) return false;
      }

      // Employee ID filter
      if (filters.employeeId) {
        const empIdFilter = String(filters.employeeId).toLowerCase();
        const empId = String(r.employeeId || '').toLowerCase();
        const empCode = String(r.employeeCode || '').toLowerCase();
        const empName = String(r.employeeName || '').toLowerCase();
        if (empId !== empIdFilter && empCode !== empIdFilter && empName !== empIdFilter) return false;
      }

      // Client / Company
      if (filters.companyId && r.companyName !== filters.companyId && r.clientName !== filters.companyId) return false;
      // Site
      if (filters.site && r.site !== filters.site) return false;
      // Department
      if (filters.department && r.department !== filters.department) return false;
      // Status
      if (filters.status) {
        const normStatus = String(r.status || '').toLowerCase().replace(/[-_ ]/g, '');
        const targetStatus = String(filters.status || '').toLowerCase().replace(/[-_ ]/g, '');
        if (normStatus !== targetStatus) return false;
      }

      return true;
    });

    // When viewing Overview attendance tab, consolidate by employeeId so each employee has ONLY ONE record
    if (activeTab === 'overview') {
      const empMap = new Map();
      list.forEach((r) => {
        const key = String(r.employeeId || r.employeeCode || r.employeeName || '').replace(/[-_ ]/g, '').toLowerCase();
        if (!key) return;

        const isPres = r.status === 'present' || (r.present && Number(r.present) > 0);
        const presCount = (r.present !== undefined && Number(r.present) > 1)
          ? Number(r.present)
          : (isPres ? 1 : 0);
        const woCount = Number(r.weekOff) || (r.status === 'weekOff' ? 1 : 0);
        const holCount = Number(r.holidays) || (r.status === 'holiday' ? 1 : 0);
        const clCount = Number(r.cl) || 0;
        const slCount = Number(r.sl) || 0;
        const elCount = Number(r.el) || 0;
        const absentCount = r.absent !== undefined ? Number(r.absent) || 0 : (r.status === 'absent' ? 1 : 0);
        const lwpCount = Number(r.lwp) || 0;

        if (!empMap.has(key)) {
          empMap.set(key, {
            ...r,
            present: presCount,
            weekOff: woCount,
            holidays: holCount,
            cl: clCount,
            sl: slCount,
            el: elCount,
            absent: absentCount,
            lwp: lwpCount,
            _totalDaysCount: 1,
            _hasSummary: (r.present && Number(r.present) > 1) || (r.workingDays && Number(r.workingDays) > 1),
          });
        } else {
          const acc = empMap.get(key);
          if ((r.present && Number(r.present) > 1) || (r.workingDays && Number(r.workingDays) > 1)) {
            empMap.set(key, {
              ...r,
              present: Number(r.present) || 0,
              weekOff: Number(r.weekOff) || 0,
              holidays: Number(r.holidays) || 0,
              cl: Number(r.cl) || 0,
              sl: Number(r.sl) || 0,
              el: Number(r.el) || 0,
              absent: Number(r.absent) || 0,
              lwp: Number(r.lwp) || 0,
              workingDays: Number(r.workingDays) || 30,
              _hasSummary: true,
            });
          } else if (!acc._hasSummary) {
            acc.present += presCount;
            acc.weekOff += woCount;
            acc.holidays += holCount;
            acc.cl += clCount;
            acc.sl += slCount;
            acc.el += elCount;
            acc.absent += absentCount;
            acc.lwp += lwpCount;
            acc._totalDaysCount += 1;
            acc.workingDays = acc._totalDaysCount;
          }
        }
      });

      return Array.from(empMap.values()).map((row) => {
        const [y, m] = (selectedMonth || row.date || '').split('-');
        const daysInMonth = (y && m) ? new Date(Number(y), Number(m), 0).getDate() : 30;
        return {
          ...row,
          workingDays: (row.workingDays && row.workingDays > 1) ? row.workingDays : daysInMonth,
        };
      });
    }

    return list;
  }, [records, filters, viewMode, selectedDate, selectedMonth, selectedYear, fromDate, toDate, activeTab]);

  // Paginated records
  const totalPages = Math.ceil(filteredRecords.length / pageSize) || 1;
  const paginatedRecords = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredRecords.slice(start, start + pageSize);
  }, [filteredRecords, currentPage, pageSize]);

  // Count pending corrections
  const pendingCorrectionsCount = useMemo(() => {
    return (corrections || []).filter(
      (c) => !c.status || c.status === 'pendingCorrection' || c.status.toLowerCase().includes('pending')
    ).length;
  }, [corrections]);

  // Handle Delete Record
  const handleDeleteRecord = (record) => {
    setDeleteModalRecord(record);
  };

  const handleConfirmDeleteRecord = async () => {
    if (!deleteModalRecord) return;
    try {
      setIsDeletingRecord(true);
      const isOverview = activeTab === 'overview' || Boolean(deleteModalRecord.workingDays && deleteModalRecord.workingDays > 1);
      const recordId = deleteModalRecord._id || deleteModalRecord.id || deleteModalRecord.employeeId;
      
      const targetMonth = deleteModalRecord.month || selectedMonth || (deleteModalRecord.date ? deleteModalRecord.date.slice(0, 7) : '');
      const empId = deleteModalRecord.employeeId;

      const deleteOptions = {
        month: targetMonth,
        employeeId: empId,
        deleteAllMonth: isOverview,
      };

      const res = await attendanceService.deleteAttendanceRecord(compId, recordId, deleteOptions);
      setDeleteModalRecord(null);
      showToast(res.message || `✓ Attendance records for ${deleteModalRecord.employeeName || deleteModalRecord.employeeId} deleted successfully.`);
      await fetchRecords();
    } catch (err) {
      showToast(`Failed to delete attendance: ${err.message}`, 'danger');
    } finally {
      setIsDeletingRecord(false);
    }
  };

  // Instant Edit Handler
  const handleEditRecordSubmit = async (formData) => {
    try {
      const status = formData.status || 'present';
      const isPres = status === 'present' || status === 'late';
      const isWO = status === 'weekOff';
      const isHol = status === 'holiday';
      const isHalf = status === 'halfDay';
      const isLeave = status === 'onLeave';
      const isAbs = status === 'absent';

      const isSingleDay = !formData.workingDays || Number(formData.workingDays) <= 1;

      const present = isSingleDay
        ? (isPres ? 1 : (isHalf ? 0.5 : 0))
        : (formData.present !== undefined ? Number(formData.present) : (isPres ? 1 : 0));
      const weekOff = isSingleDay
        ? (isWO ? 1 : 0)
        : (formData.weekOff !== undefined ? Number(formData.weekOff) : 0);
      const holidays = isSingleDay
        ? (isHol ? 1 : 0)
        : (formData.holidays !== undefined ? Number(formData.holidays) : 0);
      const cl = isSingleDay
        ? (isLeave ? 1 : 0)
        : (formData.cl !== undefined ? Number(formData.cl) : 0);
      const sl = isSingleDay ? 0 : (formData.sl !== undefined ? Number(formData.sl) : 0);
      const el = isSingleDay ? 0 : (formData.el !== undefined ? Number(formData.el) : 0);
      const lwp = isSingleDay
        ? (isAbs ? 1 : 0)
        : (formData.lwp !== undefined ? Number(formData.lwp) : 0);

      const totalPaidDays = isSingleDay
        ? ((isPres || isWO || isHol || isLeave) ? 1 : (isHalf ? 0.5 : 0))
        : (formData.totalPaidDays !== undefined ? Number(formData.totalPaidDays) : (present + weekOff + holidays + cl + sl + el));
      const workingDays = isSingleDay
        ? 1
        : (formData.workingDays !== undefined ? Number(formData.workingDays) : totalPaidDays);

      const defaultHours = isPres ? '8h 00m' : (isHalf ? '4h 00m' : '—');
      const workingHours = formData.workingHours && !formData.workingHours.includes('day')
        ? formData.workingHours
        : defaultHours;

      const payload = {
        companyId: compId,
        employeeId: formData.employeeId,
        employeeName: formData.employeeName,
        fatherName: formData.fatherName || '',
        month: formData.month || (formData.date ? formData.date.slice(0, 7) : ''),
        year: Number(formData.year) || (formData.date ? Number(formData.date.slice(0, 4)) : new Date().getFullYear()),
        present,
        weekOff,
        holidays,
        cl,
        sl,
        el,
        absent: Number(formData.absent) || 0,
        lwp,
        overtimeHours: Number(formData.overtimeHours ?? formData.otHours ?? 0) || 0,
        totalPaidDays,
        workingDays,
        clientName: formData.clientName || formData.companyName || 'RR Security',
        companyName: formData.companyName || formData.clientName || 'RR Security',
        site: formData.site || 'Main Site',
        department: formData.department || 'Security',
        date: formData.date || selectedDate,
        checkIn: isPres ? (formData.checkIn || '09:00 AM') : (isHalf ? '09:00 AM' : null),
        checkOut: isPres ? (formData.checkOut || '05:00 PM') : (isHalf ? '01:00 PM' : null),
        workingHours,
        status,
        lateMinutes: status === 'late' ? 15 : 0,
        remarks: formData.remarks || '',
      };

      await attendanceService.saveAttendanceRecord(compId, payload);
      await fetchRecords();
      setEditModalRecord(null);
      showToast(`✓ Attendance status updated to "${status}" for ${formData.employeeName || 'employee'}.`);
    } catch (err) {
      showToast(`Failed to update attendance: ${err.message}`, 'danger');
    }
  };

  // Corrections Handler
  const handleApproveCorrection = async (corrId) => {
    try {
      if (String(corrId).startsWith('REQ-')) {
        updateHubRequestStatus(corrId, 'Approved', 'Approved from Attendance Corrections');
        window.dispatchEvent(new Event('novaspark:hub-requests-updated'));
      } else {
        await attendanceService.reviewCorrectionRequest(compId, corrId, 'approve');
      }
      await fetchRecords();
      setReviewRequest(null);
      showToast('✓ Correction approved and attendance record updated successfully.');
    } catch (err) {
      showToast(`Failed to approve correction: ${err.message}`, 'danger');
    }
  };

  const handleRejectCorrection = async (corrId, reason) => {
    try {
      if (String(corrId).startsWith('REQ-')) {
        updateHubRequestStatus(corrId, 'Rejected', reason || 'Rejected from Attendance Corrections');
        window.dispatchEvent(new Event('novaspark:hub-requests-updated'));
      } else {
        await attendanceService.reviewCorrectionRequest(compId, corrId, 'reject', reason);
      }
      await fetchRecords();
      setReviewRequest(null);
      showToast('Correction request has been rejected.');
    } catch (err) {
      showToast(`Failed to reject correction: ${err.message}`, 'danger');
    }
  };

  // Export Report Handler
  const handleExport = (exportConfig) => {
    const { fromDate: fDate, toDate: tDate, clientName, status, format } = exportConfig;

    const dataToExport = records.filter((r) => {
      if (fDate && r.date && r.date < fDate) return false;
      if (tDate && r.date && r.date > tDate) return false;
      if (clientName && r.companyName !== clientName && r.clientName !== clientName) return false;
      if (status && r.status !== status) return false;
      return true;
    }).map((r) => ({
      'Employee ID': r.employeeId,
      'Employee Name': r.employeeName,
      'Father Name': r.fatherName || '—',
      'Month': r.month || '—',
      'Year': r.year || '—',
      'Present Days': r.present !== undefined ? r.present : (r.status === 'present' ? 1 : 0),
      'Week Off (WO)': r.weekOff !== undefined ? r.weekOff : 0,
      'Holidays (HL)': r.holidays !== undefined ? r.holidays : 0,
      'CL (Casual Leave)': r.cl !== undefined ? r.cl : 0,
      'SL (Sick Leave)': r.sl !== undefined ? r.sl : 0,
      'EL (Earn Leave)': r.el !== undefined ? r.el : 0,
      'LWP (Leave Without Pay)': r.lwp !== undefined ? r.lwp : 0,
      'Working Days': r.workingDays !== undefined ? r.workingDays : (r.totalPaidDays !== undefined ? r.totalPaidDays : '—'),
      'Client Name': r.companyName || r.clientName || 'General',
      'Site': r.site || 'Main Site',
      'Department': r.department || 'Security',
      'Date': r.date,
      'Check In': r.checkIn || '—',
      'Check Out': r.checkOut || '—',
      'Working Hours': r.workingHours || '—',
      'Status': r.status || 'present'
    }));

    if (dataToExport.length === 0) {
      showToast('No records match the selected export filters.', 'danger');
      return;
    }

    if (format === 'pdf') {
      const printWindow = window.open('', '_blank', 'width=1000,height=900');
      if (printWindow) {
        const companyName = activeCompany?.name || 'RR Security & Facilities';
        const html = `
<!DOCTYPE html>
<html>
<head>
  <title>Attendance Report - ${companyName}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; padding: 24px; color: #0f172a; }
    .header { border-bottom: 2px solid #2563eb; padding-bottom: 12px; margin-bottom: 20px; display: flex; justify-content: space-between; align-items: flex-end; }
    .title { font-size: 20px; font-weight: 800; color: #1e3a8a; text-transform: uppercase; }
    .meta { font-size: 12px; color: #64748b; margin-top: 4px; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th { background: #f1f5f9; padding: 8px 10px; text-align: left; border: 1px solid #cbd5e1; font-weight: 700; color: #334155; }
    td { padding: 8px 10px; border: 1px solid #cbd5e1; }
    .tag { display: inline-block; padding: 2px 8px; border-radius: 9999px; font-weight: 600; font-size: 11px; text-transform: uppercase; }
    .tag-present { background: #dcfce7; color: #15803d; }
    .tag-absent { background: #fee2e2; color: #b91c1c; }
    .tag-late { background: #fef3c7; color: #b45309; }
    .tag-half_day { background: #e0f2fe; color: #0369a1; }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div class="title">${companyName}</div>
      <div class="meta">Attendance Register | Date Range: ${fDate || 'All'} to ${tDate || 'All'} | Total Records: ${dataToExport.length}</div>
    </div>
  </div>
  <table>
    <thead>
      <tr>
        <th>#</th>
        <th>Emp ID</th>
        <th>Name</th>
        <th>Client</th>
        <th>Site</th>
        <th>Dept</th>
        <th>Date</th>
        <th>Check In</th>
        <th>Check Out</th>
        <th>Hours</th>
        <th>Status</th>
      </tr>
    </thead>
    <tbody>
      ${dataToExport.map((row, idx) => `
        <tr>
          <td>${idx + 1}</td>
          <td><strong>${row['Employee ID']}</strong></td>
          <td>${row['Employee Name']}</td>
          <td>${row['Client Name']}</td>
          <td>${row['Site']}</td>
          <td>${row['Department']}</td>
          <td>${row['Date']}</td>
          <td>${row['Check In']}</td>
          <td>${row['Check Out']}</td>
          <td>${row['Working Hours']}</td>
          <td><span class="tag tag-${row['Status']}">${row['Status']}</span></td>
        </tr>
      `).join('')}
    </tbody>
  </table>
  <script>
    window.onload = function() { window.print(); };
  </script>
</body>
</html>
        `;
        printWindow.document.open();
        printWindow.document.write(html);
        printWindow.document.close();
        showToast(`✓ Generated printable PDF report for ${dataToExport.length} records.`);
      }
      return;
    }

    const worksheet = XLSX.utils.json_to_sheet(dataToExport);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Attendance');

    const fileName = `Attendance_Report_${fDate || 'start'}_to_${tDate || 'end'}.${format === 'csv' ? 'csv' : 'xlsx'}`;
    XLSX.writeFile(workbook, fileName);

    showToast(`✓ Exported ${dataToExport.length} records to ${fileName}`);
  };

  // Import Handler
  const handleImportRecords = async (importPayload) => {
    const { month, date, records: newRecords, isMonthly } = importPayload;
    if (!newRecords || newRecords.length === 0) return;

    try {
      setIsLoading(true);
      const isMonthlyImport = activeTab === 'monthly' || activeTab === 'overview' || Boolean(isMonthly);
      const res = await attendanceService.bulkImportAttendance(compId, {
        ...importPayload,
        isMonthly: isMonthlyImport,
        month: month || selectedMonth,
      });

      setShowImportModal(false);
      showToast(`✓ Successfully imported & consolidated ${res.count || newRecords.length} attendance records.`);

      if (isMonthlyImport && month) {
        setSelectedMonth(month);
      }

      await fetchRecords();
    } catch (err) {
      console.error('Import to database failed:', err);
      showToast(`Failed to import to database: ${err.message}`, 'danger');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AdminLayout>
      <div className={styles.container}>
        {/* Toast Notification */}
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
              <span className={styles.activeBreadcrumb}>
                {activeTab === 'corrections' ? 'Correction Requests' : 'Manual Attendance'}
              </span>
            </nav>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <RequestBackButton />
              <h1 className={styles.pageTitle}>
                <ClipboardCheck size={18} />
                <span>{activeTab === 'corrections' ? 'Correction Requests' : 'Manual Attendance'}</span>
              </h1>
            </div>
            <p className={styles.pageSubtitle}>
              Capture total days present, absent, leaves, week offs, and holidays directly for the month without tracking time punches.
            </p>
          </div>

          <div className={styles.headerActions}>
            <button
              type="button"
              className={styles.refreshIconBtn}
              onClick={handleManualRefresh}
              disabled={isRefreshing}
              title="Refresh"
              aria-label="Refresh"
            >
              <RefreshCw size={16} className={isRefreshing ? styles.spinIcon : ''} />
            </button>

            <div className={styles.optionsWrap} ref={optionsRef}>
              <button
                type="button"
                className={styles.optionsBtn}
                onClick={() => setOptionsOpen((prev) => !prev)}
              >
                <span>Options</span>
                <ChevronDown size={15} />
              </button>

              {optionsOpen && (
                <div className={styles.optionsMenu}>
                  {!isFromRequestsHub && canAdd('attendance') && (
                    <button
                      type="button"
                      className={styles.optionsMenuItem}
                      onClick={() => {
                        setOptionsOpen(false);
                        setShowImportModal(true);
                      }}
                    >
                      <UploadCloud size={15} />
                      <span>Upload</span>
                    </button>
                  )}
                  {canExport('attendance') && (
                    <button
                      type="button"
                      className={styles.optionsMenuItem}
                      onClick={() => {
                        setOptionsOpen(false);
                        setShowExportModal(true);
                      }}
                    >
                      <Download size={15} />
                      <span>Download</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* MONTHLY MANUAL ATTENDANCE CONTENT */}
        <div className={styles.tabContent}>
            {/* Unified Filter Bar with Integrated Timeframe Selector */}
            <AttendanceFilters
              filters={filters}
              onChange={handleFilterChange}
              onReset={handleResetFilters}
              activeTab={activeTab}
              selectedDate={selectedDate}
              onDateChange={handleDateChange}
              selectedWeekDate={selectedWeekDate}
              onWeekDateChange={handleWeekDateChange}
              weekRange={weekRange}
              onPrevWeek={handlePrevWeek}
              onNextWeek={handleNextWeek}
              selectedMonth={selectedMonth}
              onMonthChange={handleMonthChange}
              selectedYear={selectedYear}
              onYearChange={handleYearChange}
              fromDate={fromDate}
              toDate={toDate}
              onRangeChange={handleRangeChange}
              records={records}
              clients={clientsList}
              employees={employeesList}
            />

            {/* Attendance Table */}
            <AttendanceTable
              records={paginatedRecords}
              activeTab={activeTab}
              isLoading={isLoading}
              startIndex={(currentPage - 1) * pageSize}
              onView={(rec) => setViewDrawerRecord(rec)}
              onEdit={(rec) => setEditModalRecord(rec)}
              onInlineSave={handleEditRecordSubmit}
              onDelete={(rec) => handleDeleteRecord(rec)}
              onReview={(rec) => {
                const matchedReq = corrections.find((c) => c.attendanceId === rec.id || c.employeeId === rec.employeeId);
                if (matchedReq) {
                  setReviewRequest(matchedReq);
                } else {
                  setEditModalRecord(rec);
                }
              }}
            />

            {/* Pagination */}
            {!isLoading && filteredRecords.length > 0 && (
              <Pagination
                currentPage={currentPage}
                totalItems={filteredRecords.length}
                itemsPerPage={pageSize}
                onPageChange={setCurrentPage}
                label="attendance records"
              />
            )}
          </div>

        {/* Drawers & Modals */}
        <AttendanceDetailsDrawer
          record={viewDrawerRecord}
          onClose={() => setViewDrawerRecord(null)}
          onEdit={(rec) => {
            setViewDrawerRecord(null);
            setEditModalRecord(rec);
          }}
          onDelete={(rec) => {
            setViewDrawerRecord(null);
            handleDeleteRecord(rec);
          }}
        />

        <AttendanceCorrectionModal
          record={editModalRecord}
          isOpen={!!editModalRecord}
          onClose={() => setEditModalRecord(null)}
          onSubmit={handleEditRecordSubmit}
          activeTab={activeTab}
        />

        <CorrectionReviewDrawer
          request={reviewRequest}
          onClose={() => setReviewRequest(null)}
          onApprove={handleApproveCorrection}
          onReject={handleRejectCorrection}
        />

        <AttendanceExportModal
          isOpen={showExportModal}
          onClose={() => setShowExportModal(false)}
          onExport={handleExport}
          currentDate={selectedDate}
          currentMonth={selectedMonth}
          records={records}
          clients={clientsList}
          activeCompanyName={activeCompany?.companyName || activeCompany?.name || 'RR Security'}
        />

        <AttendanceImportModal
          isOpen={showImportModal}
          onClose={() => setShowImportModal(false)}
          onImport={handleImportRecords}
          currentDate={selectedDate}
          currentMonth={selectedMonth}
          activeTab={activeTab}
          employees={employeesList}
          activeCompanyName={activeCompany?.companyName || activeCompany?.name || 'RSAG Sealing Solutions Pvt Ltd'}
          activeCompanyId={compId}
        />

        <DeleteAttendanceConfirmModal
          isOpen={!!deleteModalRecord}
          record={deleteModalRecord}
          isDeleting={isDeletingRecord}
          onClose={() => setDeleteModalRecord(null)}
          onConfirm={handleConfirmDeleteRecord}
          activeTab={activeTab}
          selectedMonth={selectedMonth}
        />
      </div>
    </AdminLayout>
  );
}

export default Attendance;

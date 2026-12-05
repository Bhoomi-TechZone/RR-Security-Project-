import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useLocation, useSearchParams, Link } from 'react-router-dom';
import { Download, UploadCloud, Loader2, RefreshCw, ClipboardCheck, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import * as XLSX from 'xlsx';
import AdminLayout from '../../components/layout/AdminLayout';
import AttendanceFilters from '../../components/attendance/AttendanceFilters';
import AttendanceTable from '../../components/attendance/AttendanceTable';
import AttendanceExportModal from '../../components/attendance/AttendanceExportModal';
import AttendanceImportModal from '../../components/attendance/AttendanceImportModal';
import Toast from '../../components/common/Toast';
import RequestBackButton from '../../components/common/RequestBackButton';

import { useCompany } from '../../context/CompanyContext';
import { usePermissions } from '../../context/PermissionContext';
import attendanceService from '../../services/attendanceService';
import { clientService } from '../../services/clientService';
import employeeService from '../../services/employeeService';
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

function DeleteAttendanceConfirmModal({ isOpen, record, isDeleting, onClose, onConfirm, selectedMonth }) {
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

function Attendance() {
  const { activeCompany } = useCompany();
  const { canAdd, canExport } = usePermissions();
  const compId = activeCompany?.companyId || activeCompany?.id || 'RRS8392014SEC';

  // --- Dynamic State Loaded directly from MongoDB Atlas ---
  const [records, setRecords] = useState([]);
  const [clientsList, setClientsList] = useState([]);
  const [employeesList, setEmployeesList] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

  // --- Month & Route States ---
  const location = useLocation();
  const isUserView = location.pathname.startsWith('/user/');
  const isFromRequestsHub = Boolean(location.state?.fromRequestsHub);
  const [searchParams] = useSearchParams();
  const currentMonthStr = getLocalDateStr().slice(0, 7);

  const [selectedMonth, setSelectedMonth] = useState(currentMonthStr);

  // --- Filters & Pagination ---
  const [filters, setFilters] = useState(() => ({
    ...INITIAL_FILTERS,
    status: searchParams.get('status') || '',
  }));
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 10;

  // --- Modals ---
  const [deleteModalRecord, setDeleteModalRecord] = useState(null);
  const [isDeletingRecord, setIsDeletingRecord] = useState(false);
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

      if (selectedMonth) {
        params.month = selectedMonth;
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
    } catch (err) {
      console.warn('MongoDB attendance load error:', err.message);
    } finally {
      setIsLoading(false);
    }
  }, [compId, selectedMonth, filters]);

  useEffect(() => {
    fetchRecords();
  }, [fetchRecords]);

  const handleMonthChange = (newMonth) => {
    setSelectedMonth(newMonth);
    setCurrentPage(1);
  };

  const handleFilterChange = (newFilters) => {
    setFilters(newFilters);
    setCurrentPage(1);
  };

  // Filtered records for selected month and dropdown filters
  const filteredRecords = useMemo(() => {
    const list = records.filter((r) => {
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

    // Consolidate by employeeId so each employee has ONLY ONE monthly record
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
  }, [records, filters, selectedMonth]);

  // Paginated records
  const totalPages = Math.ceil(filteredRecords.length / pageSize) || 1;
  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const paginatedRecords = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredRecords.slice(start, start + pageSize);
  }, [filteredRecords, currentPage, pageSize]);

  // Handle Delete Record
  const handleDeleteRecord = (record) => {
    setDeleteModalRecord(record);
  };

  const handleConfirmDeleteRecord = async () => {
    if (!deleteModalRecord) return;
    try {
      setIsDeletingRecord(true);
      const recordId = deleteModalRecord._id || deleteModalRecord.id || deleteModalRecord.employeeId;
      
      const targetMonth = deleteModalRecord.month || selectedMonth || (deleteModalRecord.date ? deleteModalRecord.date.slice(0, 7) : '');
      const empId = deleteModalRecord.employeeId;

      const deleteOptions = {
        month: targetMonth,
        employeeId: empId,
        deleteAllMonth: true,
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
        date: formData.date || getLocalDateStr(),
        checkIn: isPres ? (formData.checkIn || '09:00 AM') : (isHalf ? '09:00 AM' : null),
        checkOut: isPres ? (formData.checkOut || '05:00 PM') : (isHalf ? '01:00 PM' : null),
        workingHours,
        status,
        lateMinutes: status === 'late' ? 15 : 0,
        remarks: formData.remarks || '',
      };

      await attendanceService.saveAttendanceRecord(compId, payload);
      await fetchRecords();
      showToast(`✓ Attendance status updated to "${status}" for ${formData.employeeName || 'employee'}.`);
    } catch (err) {
      showToast(`Failed to update attendance: ${err.message}`, 'danger');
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
      const res = await attendanceService.bulkImportAttendance(compId, {
        ...importPayload,
        isMonthly: true,
        month: month || selectedMonth,
      });

      setShowImportModal(false);
      showToast(`✓ Successfully imported & consolidated ${res.count || newRecords.length} attendance records.`);

      if (month) {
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
              <span className={styles.activeBreadcrumb}>Manual Attendance</span>
            </nav>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <RequestBackButton />
              <h1 className={styles.pageTitle}>
                <ClipboardCheck size={18} />
                <span>Manual Attendance</span>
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
              <RefreshCw size={13} className={isRefreshing ? styles.spinIcon : ''} />
            </button>

            <div className={styles.optionsWrap} ref={optionsRef}>
              <button
                type="button"
                className={styles.optionsBtn}
                onClick={() => setOptionsOpen((prev) => !prev)}
              >
                <span>Options</span>
                <ChevronDown size={13} />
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
            {/* Unified Filter Bar */}
            <AttendanceFilters
              filters={filters}
              onChange={handleFilterChange}
              selectedMonth={selectedMonth}
              onMonthChange={handleMonthChange}
              records={records}
              clients={clientsList}
              employees={employeesList}
            />

            {/* Attendance Table */}
            <AttendanceTable
              records={paginatedRecords}
              isLoading={isLoading}
              startIndex={(currentPage - 1) * pageSize}
              onInlineSave={handleEditRecordSubmit}
              onDelete={(rec) => handleDeleteRecord(rec)}
            />

            {/* Pagination */}
            {!isLoading && filteredRecords.length > 0 && (() => {
              const startIdx = (currentPage - 1) * pageSize + 1;
              const endIdx = Math.min(currentPage * pageSize, filteredRecords.length);
              return (
                <div className={styles.paginationBar}>
                  <div className={styles.paginationInfo}>
                    Showing <span className={styles.paginationHighlight}>{startIdx}</span>–
                    <span className={styles.paginationHighlight}>{endIdx}</span> of{' '}
                    <span className={styles.paginationHighlight}>{filteredRecords.length}</span> attendance records
                  </div>
                  <div className={styles.paginationRow}>
                    <button
                      type="button"
                      className={styles.pageCircleBtn}
                      disabled={currentPage <= 1}
                      onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                      aria-label="Previous page"
                    >
                      <ChevronLeft size={14} />
                    </button>
                    {Array.from({ length: totalPages }, (_, i) => i + 1).map((num) => (
                      <button
                        key={num}
                        type="button"
                        className={`${styles.pageNumBtn} ${currentPage === num ? styles.pageNumActive : ''}`}
                        onClick={() => setCurrentPage(num)}
                      >
                        {num}
                      </button>
                    ))}
                    <button
                      type="button"
                      className={styles.pageCircleBtn}
                      disabled={currentPage >= totalPages}
                      onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                      aria-label="Next page"
                    >
                      <ChevronRight size={14} />
                    </button>
                  </div>
                  <div className={styles.paginationSpacer} aria-hidden="true" />
                </div>
              );
            })()}
          </div>

        {/* Modals */}
        <AttendanceExportModal
          isOpen={showExportModal}
          onClose={() => setShowExportModal(false)}
          onExport={handleExport}
          currentDate={getLocalDateStr()}
          currentMonth={selectedMonth}
          records={records}
          clients={clientsList}
          activeCompanyName={activeCompany?.companyName || activeCompany?.name || 'RR Security'}
        />

        <AttendanceImportModal
          isOpen={showImportModal}
          onClose={() => setShowImportModal(false)}
          onImport={handleImportRecords}
          currentDate={getLocalDateStr()}
          currentMonth={selectedMonth}
          activeTab="overview"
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
          selectedMonth={selectedMonth}
        />
      </div>
    </AdminLayout>
  );
}

export default Attendance;

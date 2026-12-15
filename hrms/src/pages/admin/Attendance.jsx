import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useLocation, useSearchParams, Link } from 'react-router-dom';
import { AlertTriangle, Download, UploadCloud, Loader2, RefreshCw, ClipboardCheck, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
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
  costCenter: '',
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
  const compId = activeCompany?.companyId || activeCompany?.id || activeCompany?._id || '';

  // --- Dynamic State Loaded directly from MongoDB Atlas ---
  const [records, setRecords] = useState([]);
  const [clientsList, setClientsList] = useState([]);
  const [locationsList, setLocationsList] = useState([]);
  const [costCentersList, setCostCentersList] = useState([]);
  const [departmentsList, setDepartmentsList] = useState([]);
  const [employeesList, setEmployeesList] = useState([]);
  const [manualAttendanceEnabled, setManualAttendanceEnabled] = useState(true);
  const [isPeriodClosed, setIsPeriodClosed] = useState(false);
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

  // Reset state cleanly on active company switch
  useEffect(() => {
    setRecords([]);
    setClientsList([]);
    setLocationsList([]);
    setCostCentersList([]);
    setDepartmentsList([]);
    setEmployeesList([]);
    setDeleteModalRecord(null);
    setFilters({ ...INITIAL_FILTERS, status: searchParams.get('status') || '' });
    setCurrentPage(1);
  }, [compId, searchParams]);

  // Fetch complete Manual Attendance context strictly from MongoDB per companyId
  const fetchRecords = useCallback(async () => {
    if (!compId) {
      setIsLoading(false);
      return;
    }
    try {
      setIsLoading(true);
      const data = await attendanceService.getManualAttendanceContext(compId, selectedMonth);
      setManualAttendanceEnabled(Boolean(data?.enableManualAttendance));
      setIsPeriodClosed(Boolean(data?.period?.isClosed || data?.period?.status === 'Closed'));
      setClientsList(Array.isArray(data?.clients) ? data.clients : []);
      setLocationsList(Array.isArray(data?.locations) ? data.locations : []);
      setCostCentersList(Array.isArray(data?.costCenters) ? data.costCenters : []);
      setDepartmentsList(Array.isArray(data?.departments) ? data.departments : []);
      setEmployeesList(Array.isArray(data?.employees) ? data.employees : []);
      setRecords(sanitizeRecords(Array.isArray(data?.records) ? data.records : []));
    } catch (err) {
      showToast(err?.message || 'Failed to load manual attendance data.', 'danger');
    } finally {
      setIsLoading(false);
    }
  }, [compId, selectedMonth]);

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

  // Merge active company employees with saved monthly records so every matching employee appears cleanly in the Manual Attendance table
  const filteredRecords = useMemo(() => {
    const savedByNormKey = new Map();
    records.forEach((r) => {
      const k = String(r.employeeId || '').replace(/[-_ ]/g, '').toLowerCase();
      if (k) savedByNormKey.set(k, r);
    });

    const daysInMonth = (() => {
      if (!selectedMonth || !selectedMonth.includes('-')) return 30;
      const [y, m] = selectedMonth.split('-').map(Number);
      return new Date(y, m, 0).getDate();
    })();

    const mergedRows = [];
    const seen = new Set();

    (employeesList || []).forEach((emp) => {
      const empId = emp.employeeId || emp.employeeCode || '';
      const normKey = String(empId).replace(/[-_ ]/g, '').toLowerCase();
      if (!normKey || seen.has(normKey)) return;
      seen.add(normKey);

      const saved = savedByNormKey.get(normKey);
      if (saved) {
        mergedRows.push({
          ...saved,
          clientName: saved.clientName || emp.clientName || '',
          companyName: saved.companyName || emp.clientName || '',
          site: saved.site || emp.location || emp.site || '',
          costCenter: emp.costCenter || emp.site || '',
          department: saved.department || emp.department || '',
          isSaved: true,
        });
      } else {
        mergedRows.push({
          id: `draft-${empId}-${selectedMonth}`,
          employeeId: empId,
          employeeName: emp.employeeName || empId,
          fatherName: emp.fatherName || '',
          initials: emp.initials || 'EM',
          clientName: emp.clientName || '',
          companyName: emp.clientName || '',
          site: emp.location || emp.site || '',
          costCenter: emp.costCenter || emp.site || '',
          department: emp.department || '',
          month: selectedMonth,
          year: Number(selectedMonth.slice(0, 4)),
          date: `${selectedMonth}-01`,
          present: 0,
          absent: 0,
          holidays: 0,
          weekOff: 0,
          cl: 0,
          el: 0,
          sl: 0,
          lwp: 0,
          overtimeHours: 0,
          totalPaidDays: 0,
          workingDays: daysInMonth,
          isSaved: false,
        });
      }
    });

    records.forEach((r) => {
      const normKey = String(r.employeeId || '').replace(/[-_ ]/g, '').toLowerCase();
      if (normKey && !seen.has(normKey)) {
        seen.add(normKey);
        mergedRows.push({ ...r, isSaved: true });
      }
    });

    return mergedRows.filter((r) => {
      if (filters.search) {
        const query = filters.search.toLowerCase();
        const matchesName = (r.employeeName || '').toLowerCase().includes(query);
        const matchesId = (r.employeeId || '').toLowerCase().includes(query);
        if (!matchesName && !matchesId) return false;
      }

      if (filters.employeeId) {
        const empIdFilter = String(filters.employeeId).toLowerCase();
        const empId = String(r.employeeId || '').toLowerCase();
        const empName = String(r.employeeName || '').toLowerCase();
        if (empId !== empIdFilter && empName !== empIdFilter) return false;
      }

      if (filters.companyId && r.companyName !== filters.companyId && r.clientName !== filters.companyId) return false;
      if (filters.site && r.site !== filters.site) return false;
      if (filters.costCenter && r.costCenter !== filters.costCenter && r.site !== filters.costCenter) return false;
      if (filters.department && r.department !== filters.department) return false;

      return true;
    });
  }, [employeesList, records, filters, selectedMonth]);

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
      const targetMonth = selectedMonth || deleteModalRecord.month || (deleteModalRecord.date ? deleteModalRecord.date.slice(0, 7) : '');
      const empId = deleteModalRecord.employeeId;

      const res = await attendanceService.deleteManualAttendanceSummary(compId, empId, targetMonth);
      setDeleteModalRecord(null);
      showToast(res.message || `✓ Attendance summary for ${deleteModalRecord.employeeName || empId} deleted successfully.`);
      await fetchRecords();
    } catch (err) {
      showToast(`Failed to delete attendance: ${err.message}`, 'danger');
    } finally {
      setIsDeletingRecord(false);
    }
  };

  // Save inline monthly totals directly to MongoDB (isMonthlyManual: true)
  const handleEditRecordSubmit = async (formData) => {
    try {
      const payload = {
        companyId: compId,
        employeeId: formData.employeeId,
        month: selectedMonth,
        present: Number(formData.present) || 0,
        absent: Number(formData.absent) || 0,
        holidays: Number(formData.holidays) || 0,
        weekOff: Number(formData.weekOff) || 0,
        cl: Number(formData.cl) || 0,
        el: Number(formData.el) || 0,
        sl: Number(formData.sl) || 0,
        lwp: Number(formData.lwp) || 0,
        overtimeHours: Number(formData.overtimeHours ?? formData.otHours ?? 0) || 0,
        remarks: formData.remarks || 'Manual monthly attendance entry',
      };

      const res = await attendanceService.saveManualAttendanceSummary(compId, payload);
      await fetchRecords();
      showToast(res?.message || `✓ Manual attendance saved for ${formData.employeeName || formData.employeeId}.`);
    } catch (err) {
      showToast(err?.message || 'Failed to save manual attendance.', 'danger');
    }
  };

  // Export Report Handler
  const handleExport = (exportConfig) => {
    const { clientName, site, department, format } = exportConfig;

    const dataToExport = filteredRecords.filter((r) => {
      if (clientName && r.companyName !== clientName && r.clientName !== clientName) return false;
      if (site && r.site !== site) return false;
      if (department && r.department !== department) return false;
      return true;
    }).map((r) => ({
      'Employee ID': r.employeeId,
      'Employee Name': r.employeeName,
      'Father Name': r.fatherName || '—',
      'Month': selectedMonth,
      'Present (P)': r.present || 0,
      'Absent (A)': r.absent || 0,
      'Holidays (H)': r.holidays || 0,
      'Week Off (W)': r.weekOff || 0,
      'Casual Leave (CL)': r.cl || 0,
      'Earned Leave (EL)': r.el || 0,
      'Sick Leave (SL)': r.sl || 0,
      'LWP': r.lwp || 0,
      'Total Paid Days': r.totalPaidDays || ((Number(r.present) || 0) + (Number(r.holidays) || 0) + (Number(r.weekOff) || 0) + (Number(r.cl) || 0) + (Number(r.el) || 0) + (Number(r.sl) || 0)),
      'OT (Hrs)': r.overtimeHours || 0,
      'Client': r.companyName || r.clientName || '—',
      'Location': r.site || '—',
      'Department': r.department || '—',
    }));

    if (dataToExport.length === 0) {
      showToast('No records match the selected export filters.', 'danger');
      return;
    }

    if (format === 'pdf') {
      const printWindow = window.open('', '_blank', 'width=1000,height=900');
      if (printWindow) {
        const companyName = activeCompany?.companyName || activeCompany?.name || 'Company';
        const html = `
<!DOCTYPE html>
<html>
<head>
  <title>Manual Attendance - ${companyName}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; padding: 24px; color: #0f172a; }
    .header { border-bottom: 2px solid #2563eb; padding-bottom: 12px; margin-bottom: 20px; }
    .title { font-size: 20px; font-weight: 800; color: #1e3a8a; text-transform: uppercase; }
    .meta { font-size: 12px; color: #64748b; margin-top: 4px; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th { background: #f1f5f9; padding: 8px 10px; text-align: left; border: 1px solid #cbd5e1; font-weight: 700; color: #334155; }
    td { padding: 8px 10px; border: 1px solid #cbd5e1; }
  </style>
</head>
<body>
  <div class="header">
    <div class="title">${companyName}</div>
    <div class="meta">Manual Attendance Summary | Period: ${formatPeriodBadge(selectedMonth)} | Employees: ${dataToExport.length}</div>
  </div>
  <table>
    <thead>
      <tr>
        <th>#</th><th>Emp ID</th><th>Name</th><th>P</th><th>A</th><th>H</th><th>W</th><th>CL</th><th>EL</th><th>SL</th><th>LWP</th><th>Paid Days</th><th>OT Hrs</th>
      </tr>
    </thead>
    <tbody>
      ${dataToExport.map((row, idx) => `
        <tr>
          <td>${idx + 1}</td>
          <td><strong>${row['Employee ID']}</strong></td>
          <td>${row['Employee Name']}</td>
          <td>${row['Present (P)']}</td>
          <td>${row['Absent (A)']}</td>
          <td>${row['Holidays (H)']}</td>
          <td>${row['Week Off (W)']}</td>
          <td>${row['Casual Leave (CL)']}</td>
          <td>${row['Earned Leave (EL)']}</td>
          <td>${row['Sick Leave (SL)']}</td>
          <td>${row['LWP']}</td>
          <td><strong>${row['Total Paid Days']}</strong></td>
          <td>${row['OT (Hrs)']}</td>
        </tr>
      `).join('')}
    </tbody>
  </table>
  <script>window.onload = function() { window.print(); };</script>
</body>
</html>`;
        printWindow.document.open();
        printWindow.document.write(html);
        printWindow.document.close();
        showToast(`✓ Generated printable PDF report for ${dataToExport.length} employees.`);
      }
      return;
    }

    const worksheet = XLSX.utils.json_to_sheet(dataToExport);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Manual Attendance');

    const fileName = `Manual_Attendance_${selectedMonth}.${format === 'csv' ? 'csv' : 'xlsx'}`;
    XLSX.writeFile(workbook, fileName);
    setShowExportModal(false);
    showToast(`✓ Exported ${dataToExport.length} records to ${fileName}`);
  };

  // Import Handler -> saves directly to MongoDB as monthly manual attendance
  const handleImportRecords = async (importPayload) => {
    const { month, records: newRecords } = importPayload;
    if (!newRecords || newRecords.length === 0) return;

    try {
      setIsLoading(true);
      const targetMonth = month || selectedMonth;
      const mappedRows = newRecords.map((r) => ({
        employeeId: r.employeeId || r.empId || '',
        employeeName: r.employeeName || '',
        present: r.present ?? 0,
        absent: r.absent ?? 0,
        holidays: r.holidays ?? 0,
        weekOff: r.weekOff ?? 0,
        cl: r.cl ?? 0,
        el: r.el ?? 0,
        sl: r.sl ?? 0,
        co: r.co ?? 0,
        lwp: r.lwp ?? 0,
        overtimeHours: r.overtimeHours ?? r.otHours ?? 0,
      }));

      const res = await attendanceService.bulkUploadManualAttendance(compId, {
        month: targetMonth,
        rows: mappedRows,
      });

      setShowImportModal(false);
      showToast(res?.message || `✓ Successfully imported ${res?.importedCount || mappedRows.length} manual attendance records.`);

      if (month && month !== selectedMonth) {
        setSelectedMonth(month);
      } else {
        await fetchRecords();
      }
    } catch (err) {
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
            {!isLoading && !manualAttendanceEnabled && (
              <div
                style={{
                  background: '#fffbeb',
                  border: '1px solid #fde68a',
                  borderRadius: '8px',
                  padding: '12px 16px',
                  marginBottom: '12px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '10px',
                  color: '#92400e',
                  fontSize: '13px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <AlertTriangle size={16} />
                  <span>
                    <strong>Manual Attendance is Disabled:</strong> Go to <strong>Setup &gt; Attendance &amp; Leaves &gt; Attendance Settings</strong> to enable Manual Attendance before saving monthly summary entries.
                  </span>
                </div>
                <Link
                  to="/admin/preferences?tab=attendance-settings"
                  style={{
                    background: '#d97706',
                    color: '#fff',
                    padding: '6px 12px',
                    borderRadius: '6px',
                    fontWeight: 600,
                    fontSize: '12.5px',
                    textDecoration: 'none',
                  }}
                >
                  Open Attendance Settings
                </Link>
              </div>
            )}

            {!isLoading && isPeriodClosed && (
              <div
                style={{
                  background: '#fef2f2',
                  border: '1px solid #fecaca',
                  borderRadius: '8px',
                  padding: '10px 16px',
                  marginBottom: '12px',
                  color: '#991b1b',
                  fontSize: '13px',
                  fontWeight: 600,
                }}
              >
                Period {formatPeriodBadge(selectedMonth)} is Closed. Attendance entries are locked; reopen the period in Payroll &gt; Periods before making changes.
              </div>
            )}

            {/* Unified Filter Bar */}
            <AttendanceFilters
              filters={filters}
              onChange={handleFilterChange}
              selectedMonth={selectedMonth}
              onMonthChange={handleMonthChange}
              records={records}
              clients={clientsList}
              sites={locationsList}
              costCenters={costCentersList}
              departments={departmentsList}
              employees={employeesList}
              onViewSubmit={() => setCurrentPage(1)}
            />

            {/* Attendance Table */}
            <AttendanceTable
              records={paginatedRecords}
              isLoading={isLoading}
              disabled={!manualAttendanceEnabled || isPeriodClosed}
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
          records={filteredRecords}
          clients={clientsList}
          activeCompanyName={activeCompany?.companyName || activeCompany?.name || ''}
        />

        <AttendanceImportModal
          isOpen={showImportModal}
          onClose={() => setShowImportModal(false)}
          onImport={handleImportRecords}
          currentDate={getLocalDateStr()}
          currentMonth={selectedMonth}
          activeTab="overview"
          employees={employeesList}
          activeCompanyName={activeCompany?.companyName || activeCompany?.name || ''}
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

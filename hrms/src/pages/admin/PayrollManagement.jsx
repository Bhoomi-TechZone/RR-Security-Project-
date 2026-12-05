import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { useSearchParams, useNavigate, useLocation } from 'react-router-dom';
import {
  WalletCards, Download, Plus, PlusCircle,
  ChevronRight, RefreshCw, Printer, AlertCircle, Loader2, ArrowLeft
} from 'lucide-react';
import AdminLayout from '../../components/layout/AdminLayout';
import Toast from '../../components/common/Toast';
import EmptyState from '../../components/common/EmptyState';
import Pagination from '../../components/common/Pagination';
import { usePermissions } from '../../context/PermissionContext';
import { useCompany } from '../../context/CompanyContext';

// Services
import payrollService from '../../services/payrollService';
import employeeService from '../../services/employeeService';
import clientService from '../../services/clientService';

// Payroll sub-components
import PayrollFilters from '../../components/payroll/PayrollFilters';
import SalaryStructureTable from '../../components/payroll/SalaryStructureTable';
import SalaryStructureDrawer from '../../components/payroll/SalaryStructureDrawer';
import SalaryStructureModal from '../../components/payroll/SalaryStructureModal';
import SalarySlipsTable from '../../components/payroll/SalarySlipsTable';
import GenerateSlipsModal from '../../components/payroll/GenerateSlipsModal';
import SalarySlipPreview from '../../components/payroll/SalarySlipPreview';
import { generateSalarySlipPdf } from '../../utils/salarySlipPdfUtil';
import StatutoryReports from '../../components/payroll/StatutoryReports';
import StatutoryDownloadModal from '../../components/payroll/StatutoryDownloadModal';
import PayrollExportModal from '../../components/payroll/PayrollExportModal';

// Rate Revision & Arrears Components
import RateRevisionFilters from '../../components/payroll/RateRevisionFilters';
import RateRevisionTable from '../../components/payroll/RateRevisionTable';
import RateRevisionForm from '../../components/payroll/RateRevisionForm';
import RateRevisionDetailsDrawer from '../../components/payroll/RateRevisionDetailsDrawer';
import ArrearsFilters from '../../components/payroll/ArrearsFilters';
import ArrearsTable from '../../components/payroll/ArrearsTable';
import ArrearsDetailsDrawer from '../../components/payroll/ArrearsDetailsDrawer';

// Full & Final / Separation Components & Data
import SeparationDashboard from '../../components/payroll/SeparationDashboard';
import separationService from '../../services/separationService';
import { getStoredFnF } from '../../data/fnfData';

import GratuityManagementTab from '../../components/payroll/GratuityManagementTab';
import BonusManagementTab from '../../components/payroll/BonusManagementTab';
import PayrollPeriodsTab from '../../components/payroll/PayrollPeriodsTab';
import RunPayrollTab from '../../components/payroll/RunPayrollTab';
import RecalculationTab from '../../components/payroll/RecalculationTab';
import HoldSalaryTab from '../../components/payroll/HoldSalaryTab';
import styles from './PayrollManagement.module.css';

const PAGE_SIZE = 8;

export default function PayrollManagement() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const isUserPanel = location.pathname.startsWith('/user');
  const basePath = isUserPanel ? '/user/payroll' : '/admin/payroll';
  const reportsBasePath = isUserPanel ? '/user/reports' : '/admin/reports';
  const employeesBasePath = isUserPanel ? '/user/employees' : '/admin/employees';
  const statutoryTabParam = searchParams.get('statutoryTab');
  const statutoryScope = statutoryTabParam === 'pf' || statutoryTabParam === 'esi' ? statutoryTabParam : 'all';
  const { canAdd, canEdit, canDelete, canApprove, canExport } = usePermissions();
  const { activeCompanyId, companies } = useCompany();

  // Current Month State default to current YYYY-MM
  const [selectedMonth, setSelectedMonth] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  });

  // Active Tab
  const [activeTab, setActiveTab] = useState(() => searchParams.get('tab') || 'processing');
  const [addPeriodTrigger, setAddPeriodTrigger] = useState(0);
  const [holdSalaryTrigger, setHoldSalaryTrigger] = useState(0);

  useEffect(() => {
    const tabParam = searchParams.get('tab');
    if (tabParam) {
      setActiveTab(tabParam);
    } else {
      setActiveTab('processing');
    }
  }, [searchParams]);

  // Dynamic MongoDB State
  const [records, setRecords] = useState([]);
  const [slips, setSlips] = useState([]);
  const [revisions, setRevisions] = useState([]);
  const [arrears, setArrears] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [clientsList, setClientsList] = useState([]);
  const [deptList, setDeptList] = useState([]);
  const [desigList, setDesigList] = useState([]);
  const [payrollHistory, setPayrollHistory] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

  // Filters State (Salary Structure)
  const [search, setSearch] = useState('');
  const [clientFilter, setClientFilter] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [desigFilter, setDesigFilter] = useState('');

  // Rate Revision Filters State
  const [revSearch, setRevSearch] = useState('');
  const [revClientFilter, setRevClientFilter] = useState('');
  const [revStatusFilter, setRevStatusFilter] = useState('');

  // Arrears Filters State
  const [arrSearch, setArrSearch] = useState('');
  const [arrClientFilter, setArrClientFilter] = useState('');
  const [arrStatusFilter, setArrStatusFilter] = useState('');

  // Slips Filters State
  const [slipSearch, setSlipSearch] = useState('');
  const [slipClientFilter, setSlipClientFilter] = useState('');
  const [slipDeptFilter, setSlipDeptFilter] = useState('');
  const [slipStatusFilter, setSlipStatusFilter] = useState('');

  // Modals & Drawers State
  const [selectedRevision, setSelectedRevision] = useState(null);
  const [isRevisionDrawerOpen, setIsRevisionDrawerOpen] = useState(false);
  const [isRevisionFormOpen, setIsRevisionFormOpen] = useState(false);
  const [editingRevision, setEditingRevision] = useState(null);

  const [selectedArrear, setSelectedArrear] = useState(null);
  const [isArrearDrawerOpen, setIsArrearDrawerOpen] = useState(false);

  const [rejectRevisionRecord, setRejectRevisionRecord] = useState(null);
  const [rejectReason, setRejectReason] = useState('');

  const [page, setPage] = useState(1);

  const [selectedStructure, setSelectedStructure] = useState(null);
  const [isStructureDrawerOpen, setIsStructureDrawerOpen] = useState(false);
  const [editStructureRecord, setEditStructureRecord] = useState(null);

  const [selectedSlip, setSelectedSlip] = useState(null);
  const [isGenerateSlipsOpen, setIsGenerateSlipsOpen] = useState(false);

  const [statutoryDownloadType, setStatutoryDownloadType] = useState('combined');
  const [isStatutoryDownloadOpen, setIsStatutoryDownloadOpen] = useState(false);

  const [isExportOpen, setIsExportOpen] = useState(false);

  // Separation Records State (passed to SeparationDashboard)
  const [fnfRecords, setFnfRecords] = useState(() => getStoredFnF());

  // Toast State
  const [toast, setToast] = useState(null);

  const notify = (message, type = 'success') => {
    setToast({ message, type });
  };

  // Month Display label
  const monthLabel = useMemo(() => {
    if (!selectedMonth) return '';
    const [y, m] = selectedMonth.split('-');
    const date = new Date(parseInt(y, 10), parseInt(m, 10) - 1, 1);
    return date.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  }, [selectedMonth]);

  // Load live data from MongoDB
  const fetchAllPayrollData = useCallback(async () => {
    if (!activeCompanyId) return;
    setIsLoading(true);
    try {
      // 1. Fetch primary payroll records, employees, and clients concurrently first for instant rendering
      const [payrollResResult, employeesResult, clientsResult] = await Promise.allSettled([
        payrollService.getPayrollRecords(activeCompanyId, selectedMonth),
        employeeService.getEmployees(activeCompanyId),
        clientService.getClients(activeCompanyId)
      ]);

      const payrollRes = payrollResResult.status === 'fulfilled' && payrollResResult.value ? payrollResResult.value : {};
      const liveRecords = payrollRes.records || [];
      setRecords(liveRecords);

      const liveEmployees = employeesResult.status === 'fulfilled' && employeesResult.value ? employeesResult.value : [];
      setEmployees(liveEmployees || []);

      const liveClients = clientsResult.status === 'fulfilled' && clientsResult.value ? clientsResult.value : [];
      setClientsList(liveClients || []);

      // Derive unique departments & designations from live employees
      const depts = [...new Set(liveEmployees.map(e => e.department).filter(Boolean))];
      const desigs = [...new Set(liveEmployees.map(e => e.designation).filter(Boolean))];
      setDeptList(depts);
      setDesigList(desigs);

      // Build payroll history list
      if (payrollRes.history && Array.isArray(payrollRes.history)) {
        setPayrollHistory(payrollRes.history);
      } else {
        const monthsList = [selectedMonth];
        setPayrollHistory(monthsList.map(m => {
          const [yr, mo] = m.split('-');
          const d = new Date(parseInt(yr, 10), parseInt(mo, 10) - 1, 1);
          const mName = d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
          const gross = liveRecords.reduce((acc, r) => acc + (r.grossSalary || 0), 0);
          const deduct = liveRecords.reduce((acc, r) => acc + (r.totalDeductions || 0), 0);
          const net = liveRecords.reduce((acc, r) => acc + (r.netSalary || 0), 0);
          return {
            id: `hist-${m}`,
            month: mName,
            monthCode: m,
            employees: liveRecords.length,
            grossPayroll: gross,
            deductions: deduct,
            netPayroll: net,
            status: liveRecords.some(r => r.status === 'processed') ? 'Processed' : 'Processing',
            processedDate: liveRecords.find(r => r.generatedDate)?.generatedDate || 'Pending'
          };
        }));
      }

      // Primary table data is ready: release main loading lock immediately!
      setIsLoading(false);

      // 2. Concurrently fetch secondary tabs (slips, rate revisions, arrears, separations) in background without blocking UI
      Promise.allSettled([
        payrollService.getSalarySlips(activeCompanyId, { month: selectedMonth }),
        payrollService.getRateRevisions(activeCompanyId),
        payrollService.getArrears(activeCompanyId),
        separationService.getSeparations({}, activeCompanyId)
      ]).then(([slipsResult, revisionsResult, arrearsResult, sepResult]) => {
        if (slipsResult.status === 'fulfilled' && slipsResult.value) {
          setSlips(slipsResult.value || []);
        }
        if (revisionsResult.status === 'fulfilled' && revisionsResult.value) {
          setRevisions(revisionsResult.value || []);
        }
        if (arrearsResult.status === 'fulfilled' && arrearsResult.value) {
          setArrears(arrearsResult.value || []);
        }
        if (sepResult.status === 'fulfilled' && sepResult.value?.data && sepResult.value.data.length > 0) {
          setFnfRecords(sepResult.value.data);
        }
      }).catch((err) => {
        console.warn('Background secondary payroll tabs fetch error:', err);
      });

    } catch (err) {
      console.error('Failed to load payroll data:', err);
      notify(err.message || 'Error loading live payroll records', 'error');
      setIsLoading(false);
    }
  }, [activeCompanyId, selectedMonth]);

  useEffect(() => {
    fetchAllPayrollData();
  }, [fetchAllPayrollData]);

  // Dynamic Statutory PF Records from live employee calculations
  const dynamicPFRecords = useMemo(() => {
    return records
      .filter(r => (r.pf > 0 || r.pfApplicable))
      .map(r => {
        const empPF = r.deductions?.pfEmployee !== undefined ? r.deductions.pfEmployee : (r.pf || 0);
        const empyrPF = r.deductions?.pfEmployer !== undefined ? r.deductions.pfEmployer : empPF;
        const basicWages = (r.earnings?.basic || 0) + (r.earnings?.vda || 0);
        return {
          id: `pf-${r.id || r.employeeId}`,
          employeeId: r.employeeId,
          employeeName: r.employeeName,
          designation: r.designation || 'Staff',
          department: r.department || 'General',
          clientName: r.clientName || 'Main Client',
          initials: r.initials || r.employeeName?.slice(0, 2)?.toUpperCase() || 'EM',
          uan: r.uan || `101${(r.employeeId || '1').replace(/\D/g, '').padStart(9, '0')}`,
          pfNumber: r.pfNumber || r.pfNo || (companies[0]?.employerPfCode ? `${companies[0].employerPfCode}/001` : 'PF/001'),
          eligibleSalary: basicWages > 0 ? basicWages : Math.min(r.basicSalary || r.basic || 15000, 15000),
          employeePF: empPF,
          employerPF: empyrPF,
          totalPF: empPF + empyrPF,
          status: 'Compliant'
        };
      });
  }, [records, companies]);

  // Dynamic Statutory ESI Records from live employee calculations
  const dynamicESIRecords = useMemo(() => {
    return records
      .filter(r => (r.esi > 0 || r.esiApplicable))
      .map(r => {
        const empESI = r.deductions?.esiEmployee !== undefined ? r.deductions.esiEmployee : (r.esi || 0);
        const empyrESI = r.deductions?.esiEmployer !== undefined ? r.deductions.esiEmployer : Math.round((r.grossSalary || 0) * 0.0325);
        return {
          id: `esi-${r.id || r.employeeId}`,
          employeeId: r.employeeId,
          employeeName: r.employeeName,
          designation: r.designation || 'Staff',
          department: r.department || 'General',
          clientName: r.clientName || 'Main Client',
          initials: r.initials || r.employeeName?.slice(0, 2)?.toUpperCase() || 'EM',
          esiNumber: r.esiNumber || r.esicNo || (companies[0]?.employerEsiCode ? `${companies[0].employerEsiCode}/001` : 'ESI/001'),
          eligibleSalary: r.earnings?.totalGross || r.grossSalary || 0,
          employeeESI: empESI,
          employerESI: empyrESI,
          totalESI: empESI + empyrESI,
          status: 'Compliant'
        };
      });
  }, [records, companies]);

  // Statutory Summary
  const statutorySummary = useMemo(() => {
    const totalPF = dynamicPFRecords.reduce((sum, r) => sum + (r.totalPF || 0), 0);
    const totalESI = dynamicESIRecords.reduce((sum, r) => sum + (r.totalESI || 0), 0);
    const coveredCount = new Set([
      ...dynamicPFRecords.map(r => r.employeeId),
      ...dynamicESIRecords.map(r => r.employeeId)
    ]).size;

    return {
      pfContribution: totalPF,
      esiContribution: totalESI,
      employeesCovered: coveredCount,
      reportsGenerated: (dynamicPFRecords.length > 0 || dynamicESIRecords.length > 0) ? 6 : 0
    };
  }, [dynamicPFRecords, dynamicESIRecords]);

  // Filtered Salary Structure Records for Tab 2
  const filteredStructure = useMemo(() => {
    return records.filter((item) => {
      const q = search.toLowerCase().trim();
      if (q && !`${item.employeeName} ${item.employeeId} ${item.clientName} ${item.department}`.toLowerCase().includes(q)) {
        return false;
      }
      if (clientFilter && item.clientName !== clientFilter) return false;
      if (deptFilter && item.department !== deptFilter) return false;
      if (desigFilter && item.designation !== desigFilter) return false;
      return true;
    });
  }, [records, search, clientFilter, deptFilter, desigFilter]);

  // Filtered Rate Revisions for Tab 3
  const filteredRevisions = useMemo(() => {
    return revisions.filter((item) => {
      const q = revSearch.toLowerCase().trim();
      const clientName = item.client || item.clientName || '';
      const status = item.status || item.revisionStatus || '';
      const revId = item.revisionId || item.id || '';

      if (q && !`${item.employeeName} ${item.employeeCode} ${clientName} ${item.designation} ${revId}`.toLowerCase().includes(q)) {
        return false;
      }
      if (revClientFilter && clientName !== revClientFilter) return false;
      if (revStatusFilter && status !== revStatusFilter) return false;
      return true;
    });
  }, [revisions, revSearch, revClientFilter, revStatusFilter]);

  // Filtered Arrears for Tab 4
  const filteredArrears = useMemo(() => {
    return arrears.filter((item) => {
      const q = arrSearch.toLowerCase().trim();
      const clientName = item.client || item.clientName || '';
      const pStatus = item.payrollStatus || '';
      const arrId = item.arrearId || item.id || '';
      const revId = item.revisionId || '';

      if (q && !`${item.employeeName} ${item.employeeCode} ${clientName} ${item.designation} ${arrId} ${revId}`.toLowerCase().includes(q)) {
        return false;
      }
      if (arrClientFilter && clientName !== arrClientFilter) return false;
      if (arrStatusFilter && pStatus !== arrStatusFilter) return false;
      return true;
    });
  }, [arrears, arrSearch, arrClientFilter, arrStatusFilter]);

  // Filtered Salary Slips for Tab 5
  const filteredSlips = useMemo(() => {
    return slips.filter((slip) => {
      const q = slipSearch.toLowerCase().trim();
      if (q && !`${slip.employeeName} ${slip.employeeId} ${slip.clientName} ${slip.slipNumber}`.toLowerCase().includes(q)) {
        return false;
      }
      if (slipClientFilter && slip.clientName !== slipClientFilter) return false;
      if (slipDeptFilter && slip.department !== slipDeptFilter) return false;
      if (slipStatusFilter && slip.status?.toLowerCase() !== slipStatusFilter.toLowerCase()) return false;
      return true;
    });
  }, [slips, slipSearch, slipClientFilter, slipDeptFilter, slipStatusFilter]);

  // Active paginated rows
  const activeRows = activeTab === 'structure'
    ? filteredStructure
    : activeTab === 'rate-revision'
      ? filteredRevisions
      : activeTab === 'arrears'
        ? filteredArrears
        : activeTab === 'slips'
          ? filteredSlips
          : [];

  const paginatedRows = activeRows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  // Reset Filters
  const handleResetFilters = () => {
    setSearch('');
    setClientFilter('');
    setDeptFilter('');
    setDesigFilter('');
    setRevSearch('');
    setRevClientFilter('');
    setRevStatusFilter('');
    setArrSearch('');
    setArrClientFilter('');
    setArrStatusFilter('');
    setSlipSearch('');
    setSlipClientFilter('');
    setSlipDeptFilter('');
    setSlipStatusFilter('');
    setPage(1);
    notify('Filters reset.', 'info');
  };

  // Actions: Rate Revision Handlers
  const handleSaveRevision = async (revData) => {
    try {
      await payrollService.saveRateRevision(activeCompanyId, revData);
      notify(`✓ Rate revision saved for ${revData.employeeName}.`, 'success');
      setIsRevisionFormOpen(false);
      setEditingRevision(null);
      fetchAllPayrollData();
    } catch (err) {
      notify(err.message || 'Failed to save rate revision', 'error');
    }
  };

  const handleApproveRevision = async (rev) => {
    try {
      const revKey = rev.revisionId || rev.id;
      await payrollService.saveRateRevision(activeCompanyId, {
        ...rev,
        status: 'Approved',
        revisionStatus: 'Approved',
        approvedBy: 'Admin User',
        approvalDate: new Date().toISOString().slice(0, 10),
        rejectionReason: null
      });

      notify(`✓ Revision ${revKey} approved for ${rev.employeeName}. Linked arrears ready for payroll.`, 'success');
      setIsRevisionDrawerOpen(false);
      setSelectedRevision(null);
      fetchAllPayrollData();
    } catch (err) {
      notify(err.message || 'Failed to approve revision', 'error');
    }
  };

  const handleInitiateRejectRevision = (rev) => {
    setRejectRevisionRecord(rev);
    setRejectReason('');
  };

  const handleConfirmRejectRevision = async () => {
    if (!rejectReason.trim()) {
      notify('Please provide a mandatory reason for rejection.', 'error');
      return;
    }
    const rev = rejectRevisionRecord;
    try {
      await payrollService.saveRateRevision(activeCompanyId, {
        ...rev,
        status: 'Rejected',
        revisionStatus: 'Rejected',
        approvedBy: 'Admin User',
        approvalDate: new Date().toISOString().slice(0, 10),
        rejectionReason: rejectReason.trim()
      });

      setRejectRevisionRecord(null);
      setRejectReason('');
      setIsRevisionDrawerOpen(false);
      setSelectedRevision(null);
      notify(`Revision rejected for ${rev.employeeName}.`, 'info');
      fetchAllPayrollData();
    } catch (err) {
      notify(err.message || 'Failed to reject revision', 'error');
    }
  };

  // Actions: Arrears Handlers
  const handleIncludeInPayroll = async (arrear) => {
    try {
      await payrollService.saveArrear(activeCompanyId, {
        ...arrear,
        payrollStatus: 'Included in Payroll'
      });
      notify(`✓ Arrear ₹${Number(arrear.arrearAmount).toLocaleString('en-IN')} included in upcoming payroll cycle for ${arrear.employeeName}.`, 'success');
      if (selectedArrear && selectedArrear.id === arrear.id) {
        setSelectedArrear({ ...selectedArrear, payrollStatus: 'Included in Payroll' });
      }
      fetchAllPayrollData();
    } catch (err) {
      notify(err.message || 'Failed to include arrear in payroll', 'error');
    }
  };

  const handleRecalculateArrear = async (arrear) => {
    try {
      await payrollService.saveArrear(activeCompanyId, {
        ...arrear,
        payrollStatus: 'Calculated'
      });
      notify(`✓ Arrear recalculated for ${arrear.employeeName}.`, 'success');
      fetchAllPayrollData();
    } catch (err) {
      notify(err.message || 'Failed to recalculate arrear', 'error');
    }
  };

  // Actions: Save Edited Salary Structure
  const handleSaveSalaryStructure = async (updatedRecord) => {
    try {
      notify('Saving salary structure to database...', 'info');
      await payrollService.saveSalaryStructure(activeCompanyId, {
        ...updatedRecord,
        month: selectedMonth,
      });
      setEditStructureRecord(null);
      notify('✓ Salary structure updated successfully in database.', 'success');
      await fetchAllPayrollData();
    } catch (err) {
      console.error('Error updating salary structure:', err);
      notify(err.message || 'Failed to save salary structure to database.', 'error');
    }
  };

  // Actions: Batch Generate Slips
  const handleBatchGenerateSlips = async (options = {}) => {
    try {
      const res = await payrollService.generateSalarySlips(activeCompanyId, selectedMonth, options);
      setIsGenerateSlipsOpen(false);
      notify(res?.message || '✓ Salary slips generated successfully.', 'success');
      await fetchAllPayrollData();
    } catch (err) {
      notify(err.message || 'Failed to generate salary slips', 'error');
    }
  };

  // Actions: Generate Single Slip
  const handleGenerateSingleSlip = async (slip) => {
    try {
      const res = await payrollService.generateSalarySlips(activeCompanyId, selectedMonth, {
        generationType: 'selective',
        employeeIds: [slip.employeeId],
      });
      notify(res?.message || `✓ Salary slip generated for ${slip.employeeName}.`, 'success');
      await fetchAllPayrollData();
    } catch (err) {
      notify(err.message || 'Failed to generate salary slip', 'error');
    }
  };

  // Actions: Download Slip PDF
  const handleDownloadSlip = (slip) => {
    try {
      if (slip.pdfUrl) {
        window.open(slip.pdfUrl, '_blank');
        notify(`✓ Opening salary slip from Cloudflare R2...`, 'success');
        return;
      }
      notify(`Preparing salary slip for ${slip.employeeName}...`, 'info');
      const companyObj =
        companies.find(
          (c) =>
            c.companyId === slip.companyId ||
            c.name?.toLowerCase() === slip.companyName?.toLowerCase()
        ) ||
        companies.find((c) => c.companyId === activeCompanyId) ||
        companies[0] ||
        {};

      generateSalarySlipPdf({
        slip,
        company: companyObj,
        mode: 'download',
      });
      notify(`✓ Salary slip downloaded (${slip.employeeId || slip.slipNumber}).`, 'success');
    } catch (err) {
      console.error(err);
      notify('Failed to generate salary slip PDF', 'error');
    }
  };

  // Actions: Export Report
  const handleExportReport = ({ format, reportType }) => {
    setIsExportOpen(false);
    notify(`✓ ${reportType} report exported successfully (${format.toUpperCase()}).`, 'success');
  };

  // Actions: Download Statutory Return
  const handleDownloadStatutory = ({ reportType }) => {
    setIsStatutoryDownloadOpen(false);
    notify(`✓ Statutory return (${reportType.toUpperCase()}) downloaded successfully.`, 'success');
  };

  return (
    <AdminLayout>
      <div className={styles.container}>
        {/* Toast Alert */}
        {toast && (
          <Toast
            message={toast.message}
            type={toast.type}
            onClose={() => setToast(null)}
          />
        )}

        {/* Dynamic Breadcrumbs */}
        <div className={styles.breadcrumbRow}>
          <div className={styles.breadcrumb}>
            <span style={{ cursor: 'pointer' }} onClick={() => navigate(isUserPanel ? '/user/dashboard' : '/admin/dashboard')}>Dashboard</span>
            <ChevronRight size={14} />
            {activeTab === 'structure' ? (
              <>
                <span
                  style={{ cursor: 'pointer', color: 'var(--primary, #2563eb)' }}
                  onClick={() => navigate(isUserPanel ? '/user/company-setup' : '/admin/company-setup')}
                >
                  Organization Setup
                </span>
                <ChevronRight size={14} />
                <span
                  style={{ cursor: 'pointer', color: 'var(--primary, #2563eb)' }}
                  onClick={() => navigate(isUserPanel ? '/user/company-setup?category=all-masters-setup' : '/admin/company-setup?category=all-masters-setup')}
                >
                  Masters Setup
                </span>
                <ChevronRight size={14} />
                <strong>Salary Structure</strong>
              </>
            ) : activeTab === 'statutory' ? (
              <>
                <span
                  style={{ cursor: 'pointer', color: 'var(--primary, #2563eb)' }}
                  onClick={() => navigate(reportsBasePath)}
                >
                  Reports
                </span>
                <ChevronRight size={14} />
                {statutoryScope !== 'all' ? (
                  <>
                    <span
                      style={{ cursor: 'pointer', color: 'var(--primary, #2563eb)' }}
                      onClick={() => navigate(`${reportsBasePath}?category=${statutoryScope}`)}
                    >
                      {statutoryScope === 'pf' ? 'PF Reports' : 'ESI Reports'}
                    </span>
                    <ChevronRight size={14} />
                    <strong>{statutoryScope === 'pf' ? 'PF Statutory Return' : 'ESI Statutory Return'}</strong>
                  </>
                ) : (
                  <strong>Statutory Reports</strong>
                )}
              </>
            ) : activeTab === 'slips' ? (
              <>
                <span
                  style={{ cursor: 'pointer', color: 'var(--primary, #2563eb)' }}
                  onClick={() => navigate(employeesBasePath)}
                >
                  Employees
                </span>
                <ChevronRight size={14} />
                <strong>Salary Slips</strong>
              </>
            ) : (
              <>
                <span
                  style={{ cursor: activeTab !== 'processing' ? 'pointer' : 'default', color: activeTab !== 'processing' ? 'var(--primary, #2563eb)' : 'inherit' }}
                  onClick={() => activeTab !== 'processing' && navigate(basePath)}
                >
                  Payroll
                </span>
                {activeTab !== 'processing' && (
                  <>
                    <ChevronRight size={14} />
                    <strong>
                      {activeTab === 'run-payroll' && 'Run Payroll'}
                      {activeTab === 'recalculation' && 'Recalculation'}
                      {activeTab === 'hold-salary' && 'Hold Salary'}
                      {activeTab === 'rate-revision' && 'Rate Revision'}
                      {activeTab === 'arrears' && 'Arrears'}
                      {activeTab === 'slips' && 'Salary Slips'}
                      {activeTab === 'statutory' && 'Statutory Reports'}
                      {activeTab === 'fnf' && 'Separation'}
                      {activeTab === 'gratuity' && 'Gratuity Management'}
                      {activeTab === 'bonus' && 'Bonus Management'}
                    </strong>
                  </>
                )}
                {activeTab === 'processing' && (
                  <>
                    <ChevronRight size={14} />
                    <strong>New Month Create</strong>
                  </>
                )}
              </>
            )}
          </div>

          {activeTab === 'statutory' && (
            <button
              type="button"
              className={styles.backToReportsBtn}
              onClick={() => navigate(
                statutoryScope !== 'all'
                  ? `${reportsBasePath}?category=${statutoryScope}`
                  : reportsBasePath
              )}
            >
              <ArrowLeft size={15} color="#fff" />
              <span>Back to Reports</span>
            </button>
          )}
        </div>

        {/* Dynamic Tab-Specific Page Header */}
        {activeTab !== 'fnf' && (
        <header className={styles.pageHeader}>
          <div className={styles.headerTitles}>
            <h1 className={styles.title}>
              <WalletCards size={18} />
              <span>
                {activeTab === 'processing' && 'New Month Create'}
                {activeTab === 'run-payroll' && 'Run Payroll'}
                {activeTab === 'recalculation' && 'Recalculation'}
                {activeTab === 'hold-salary' && 'Hold Salary'}
                {activeTab === 'structure' && 'Salary Structure'}
                {activeTab === 'rate-revision' && 'Rate Revision Management'}
                {activeTab === 'arrears' && 'Arrears Calculation & Processing'}
                {activeTab === 'slips' && 'Salary Slips'}
                {activeTab === 'statutory' && (
                  statutoryScope === 'pf'
                    ? 'PF Statutory Return'
                    : statutoryScope === 'esi'
                    ? 'ESI Statutory Return'
                    : 'Statutory Reports'
                )}
                {activeTab === 'gratuity' && 'Gratuity Management'}
                {activeTab === 'bonus' && 'Bonus Management'}
              </span>
            </h1>
            <p className={styles.subtitle}>
              {activeTab === 'processing' && 'Create monthly payroll cycles, lock finalized months, and control salary slip visibility.'}
              {activeTab === 'run-payroll' && 'Process payroll to calculate salaries, deductions, and net pay for the selected period.'}
              {activeTab === 'recalculation' && 'Re-sync employee attendance, overtime, and payroll summaries across a chosen date range.'}
              {activeTab === 'hold-salary' && 'Pause salary disbursement for selected employees with effective dates and reasons.'}
              {activeTab === 'structure' && 'View and manage employee salary components, allowances, and structures used for payroll calculation.'}
              {activeTab === 'rate-revision' && 'Track employee salary and wage revisions, component breakdowns, and multi-level approvals.'}
              {activeTab === 'arrears' && 'Review retroactive salary adjustments calculated from approved rate revisions and include them in payroll.'}
              {activeTab === 'slips' && 'Generate, preview and download monthly salary slips for workforce employees.'}
              {activeTab === 'statutory' && (
                statutoryScope === 'pf'
                  ? 'Generate EPFO statutory return reports, contribution summaries, and employee-wise PF breakdown.'
                  : statutoryScope === 'esi'
                  ? 'Generate ESIC statutory return reports, contribution summaries, and employee-wise ESI breakdown.'
                  : 'Generate payroll compliance reports and monthly contribution returns for PF and ESI.'
              )}
              {activeTab === 'gratuity' && 'Calculate and process employee gratuity settlements, service years rounding, and statutory payouts.'}
              {activeTab === 'bonus' && 'Calculate and process employee bonus summaries, manage statutory parameters, and download reports.'}
            </p>
          </div>

          <div className={styles.headerActions}>
            {activeTab === 'processing' && (
              <button
                type="button"
                className={styles.addPeriodBtn}
                onClick={() => setAddPeriodTrigger((c) => c + 1)}
              >
                <PlusCircle size={13} />
                <span>Add Period</span>
              </button>
            )}

            {activeTab === 'hold-salary' && (
              <button
                type="button"
                className={styles.addPeriodBtn}
                onClick={() => setHoldSalaryTrigger((c) => c + 1)}
              >
                <PlusCircle size={13} />
                <span>Add New</span>
              </button>
            )}

            {activeTab === 'run-payroll' && (
              <button
                type="button"
                className={styles.refreshBtn}
                onClick={fetchAllPayrollData}
                disabled={isLoading}
                title="Refresh Data"
                aria-label="Refresh Data"
              >
                <RefreshCw size={13} className={isLoading ? styles.spinning : ''} />
              </button>
            )}

            {activeTab === 'structure' && (
              <>
                <button
                  type="button"
                  className={styles.backMastersBtn}
                  onClick={() => navigate(isUserPanel ? '/user/company-setup?category=all-masters-setup' : '/admin/company-setup?category=all-masters-setup')}
                >
                  <ArrowLeft size={13} color="#fff" />
                  <span>{isUserPanel ? 'Back to Masters' : 'Back to All Masters Setup'}</span>
                </button>
                <button
                  type="button"
                  className={styles.refreshBtn}
                  onClick={fetchAllPayrollData}
                  disabled={isLoading}
                  title="Refresh Salary Structures"
                  aria-label="Refresh Salary Structures"
                >
                  <RefreshCw size={13} className={isLoading ? styles.spinning : ''} />
                </button>
              </>
            )}

            {activeTab === 'rate-revision' && (
              <>
                <button
                  type="button"
                  className={styles.refreshBtn}
                  onClick={fetchAllPayrollData}
                  disabled={isLoading}
                  title="Refresh Rate Revisions"
                  aria-label="Refresh Rate Revisions"
                >
                  <RefreshCw size={13} className={isLoading ? styles.spinning : ''} />
                </button>
                {canAdd('payroll') && (
                  <button
                    type="button"
                    className={styles.primaryBtn}
                    onClick={() => {
                      setEditingRevision(null);
                      setIsRevisionFormOpen(true);
                    }}
                  >
                    <Plus size={13} />
                    <span>New Rate Revision</span>
                  </button>
                )}
              </>
            )}

            {activeTab === 'arrears' && (
              <button
                type="button"
                className={styles.refreshBtn}
                onClick={fetchAllPayrollData}
                disabled={isLoading}
                title="Refresh Arrears"
                aria-label="Refresh Arrears"
              >
                <RefreshCw size={13} className={isLoading ? styles.spinning : ''} />
              </button>
            )}

            {activeTab === 'slips' && (
              <>
                <button
                  type="button"
                  className={styles.secondaryBtn}
                  onClick={() => navigate(employeesBasePath)}
                >
                  <ArrowLeft size={16} />
                  <span>Back to Employees</span>
                </button>
                <button
                  type="button"
                  className={styles.secondaryBtn}
                  onClick={fetchAllPayrollData}
                  disabled={isLoading}
                  title="Refresh Slips"
                >
                  <RefreshCw size={16} className={isLoading ? styles.spinning : ''} />
                  <span>Refresh</span>
                </button>
                {canExport('payroll') && (
                  <button
                    type="button"
                    className={styles.secondaryBtn}
                    onClick={() => setIsExportOpen(true)}
                  >
                    <Download size={16} />
                    <span>Export</span>
                  </button>
                )}
                {canAdd('payroll') && (
                  <button
                    type="button"
                    className={styles.primaryBtn}
                    onClick={() => setIsGenerateSlipsOpen(true)}
                  >
                    <Printer size={16} />
                    <span>Generate Slips</span>
                  </button>
                )}
              </>
            )}

            {activeTab === 'statutory' && (
              <button
                type="button"
                className={styles.secondaryBtn}
                onClick={fetchAllPayrollData}
                disabled={isLoading}
                title="Refresh Reports"
              >
                <RefreshCw size={13} className={isLoading ? styles.spinning : ''} />
                <span>Refresh</span>
              </button>
            )}
          </div>
        </header>
        )}

        {/* TAB 1: NEW MONTH CREATE (PERIODS MANAGEMENT UI) */}
        {activeTab === 'processing' && (
          <section className={styles.tabSection}>
            <PayrollPeriodsTab
              companyId={activeCompanyId}
              selectedMonth={selectedMonth}
              addPeriodTrigger={addPeriodTrigger}
              onResetMonthPayroll={async (monthCode) => {
                if (monthCode === selectedMonth) {
                  await fetchAllPayrollData();
                }
              }}
              onNotify={notify}
            />
          </section>
        )}

        {/* TAB 1C: RUN PAYROLL WORKSPACE */}
        {activeTab === 'run-payroll' && (
          <section className={styles.tabSection}>
            <RunPayrollTab
              companyId={activeCompanyId}
              selectedMonth={selectedMonth}
              onMonthChange={(newMonth) => {
                setSelectedMonth(newMonth);
                setPage(1);
              }}
              records={records}
              employees={employees}
              clientsList={clientsList}
              departments={deptList}
              designations={desigList}
              payrollHistory={payrollHistory}
              onRefreshData={fetchAllPayrollData}
              onNotify={notify}
            />
          </section>
        )}

        {/* TAB 1D: RECALCULATION WORKSPACE */}
        {activeTab === 'recalculation' && (
          <section className={styles.tabSection}>
            <RecalculationTab
              companyId={activeCompanyId}
              employees={employees}
              records={records}
              onRefreshData={fetchAllPayrollData}
              onNotify={notify}
            />
          </section>
        )}

        {/* TAB 1E: HOLD SALARY */}
        {activeTab === 'hold-salary' && (
          <section className={styles.tabSection}>
            <HoldSalaryTab
              companyId={activeCompanyId}
              employees={employees}
              records={records}
              addTrigger={holdSalaryTrigger}
              onNotify={notify}
            />
          </section>
        )}

        {/* Loading Indicator */}
        {activeTab !== 'run-payroll' && activeTab !== 'recalculation' && activeTab !== 'hold-salary' && activeTab !== 'processing' && isLoading && records.length === 0 && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', padding: '2rem', color: '#64748b' }}>
            <Loader2 size={24} className={styles.spinning} />
            <span>Loading live payroll data...</span>
          </div>
        )}

        {/* Background syncing status */}
        {activeTab !== 'run-payroll' && activeTab !== 'recalculation' && activeTab !== 'hold-salary' && activeTab !== 'processing' && isLoading && records.length > 0 && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '6px', padding: '0.25rem 0.5rem 0.75rem', color: '#0284c7', fontSize: '0.85rem', fontWeight: 500 }}>
            <Loader2 size={15} className={styles.spinning} />
            <span>Syncing live payroll records...</span>
          </div>
        )}

        {/* TAB 2: SALARY STRUCTURE */}
        {(records.length > 0 || !isLoading) && activeTab === 'structure' && (
          <section className={styles.tabSection}>

            {/* Filters */}
            <PayrollFilters
              search={search}
              onSearchChange={(v) => { setSearch(v); setPage(1); }}
              client={clientFilter}
              onClientChange={(v) => { setClientFilter(v); setPage(1); }}
              department={deptFilter}
              onDepartmentChange={(v) => { setDeptFilter(v); setPage(1); }}
              designation={desigFilter}
              onDesignationChange={(v) => { setDesigFilter(v); setPage(1); }}
              status=""
              onStatusChange={() => {}}
              onReset={handleResetFilters}
              companies={clientsList.length > 0 ? clientsList : companies}
              departments={deptList}
              designations={desigList}
              showStatusFilter={false}
            />

            {/* Table */}
            {paginatedRows.length > 0 ? (
              <SalaryStructureTable
                records={paginatedRows}
                onViewStructure={(rec) => {
                  setSelectedStructure(rec);
                  setIsStructureDrawerOpen(true);
                }}
                onEditStructure={(rec) => setEditStructureRecord(rec)}
              />
            ) : (
              <EmptyState
                title="No salary structures found"
                description="Try modifying search or department filters."
                actionLabel="Reset Filters"
                onAction={handleResetFilters}
              />
            )}

            {filteredStructure.length > 0 && (
              <Pagination
                currentPage={page}
                totalItems={filteredStructure.length}
                itemsPerPage={PAGE_SIZE}
                onPageChange={setPage}
                label="salary structures"
              />
            )}
          </section>
        )}

        {/* TAB 3: RATE REVISION */}
        {!isLoading && activeTab === 'rate-revision' && (
          <section className={styles.tabSection}>

            {/* Filters */}
            <RateRevisionFilters
              search={revSearch}
              onSearchChange={(v) => { setRevSearch(v); setPage(1); }}
              client={revClientFilter}
              onClientChange={(v) => { setRevClientFilter(v); setPage(1); }}
              status={revStatusFilter}
              onStatusChange={(v) => { setRevStatusFilter(v); setPage(1); }}
              onReset={handleResetFilters}
              companies={clientsList.length > 0 ? clientsList : companies}
            />

            {/* Rate Revision Table */}
            {paginatedRows.length > 0 ? (
              <RateRevisionTable
                records={paginatedRows}
                onView={(rec) => {
                  setSelectedRevision(rec);
                  setIsRevisionDrawerOpen(true);
                }}
                onApprove={handleApproveRevision}
                onReject={handleInitiateRejectRevision}
              />
            ) : (
              <EmptyState
                title="No rate revisions found"
                description="No rate revision records match your active search or filters."
                actionLabel="New Rate Revision"
                onAction={() => {
                  setEditingRevision(null);
                  setIsRevisionFormOpen(true);
                }}
              />
            )}

            {filteredRevisions.length > 0 && (
              <Pagination
                currentPage={page}
                totalItems={filteredRevisions.length}
                itemsPerPage={PAGE_SIZE}
                onPageChange={setPage}
                label="rate revisions"
              />
            )}
          </section>
        )}

        {/* TAB 4: ARREARS CALCULATION */}
        {!isLoading && activeTab === 'arrears' && (
          <section className={styles.tabSection}>

            {/* Filters */}
            <ArrearsFilters
              search={arrSearch}
              onSearchChange={(v) => { setArrSearch(v); setPage(1); }}
              client={arrClientFilter}
              onClientChange={(v) => { setArrClientFilter(v); setPage(1); }}
              status={arrStatusFilter}
              onStatusChange={(v) => { setArrStatusFilter(v); setPage(1); }}
              onReset={handleResetFilters}
              companies={clientsList.length > 0 ? clientsList : companies}
            />

            {/* Arrears Table */}
            {paginatedRows.length > 0 ? (
              <ArrearsTable
                records={paginatedRows}
                onView={(rec) => {
                  setSelectedArrear(rec);
                  setIsArrearDrawerOpen(true);
                }}
                onIncludeInPayroll={handleIncludeInPayroll}
                onRecalculate={handleRecalculateArrear}
              />
            ) : (
              <EmptyState
                title="No arrears records found"
                description="No arrears records match your active search or filters."
                actionLabel="Reset Filters"
                onAction={handleResetFilters}
              />
            )}

            {filteredArrears.length > 0 && (
              <Pagination
                currentPage={page}
                totalItems={filteredArrears.length}
                itemsPerPage={PAGE_SIZE}
                onPageChange={setPage}
                label="arrear records"
              />
            )}
          </section>
        )}

        {/* TAB 5: SALARY SLIPS */}
        {!isLoading && activeTab === 'slips' && (
          <section className={styles.tabSection}>

            {/* Slips Filters */}
            <PayrollFilters
              search={slipSearch}
              onSearchChange={(v) => { setSlipSearch(v); setPage(1); }}
              client={slipClientFilter}
              onClientChange={(v) => { setSlipClientFilter(v); setPage(1); }}
              department={slipDeptFilter}
              onDepartmentChange={(v) => { setSlipDeptFilter(v); setPage(1); }}
              designation=""
              onDesignationChange={() => {}}
              status={slipStatusFilter}
              onStatusChange={(v) => { setSlipStatusFilter(v); setPage(1); }}
              onReset={handleResetFilters}
              companies={clientsList.length > 0 ? clientsList : companies}
              departments={deptList}
              designations={desigList}
              showStatusFilter={true}
            />

            {/* Slips Table */}
            {paginatedRows.length > 0 ? (
              <SalarySlipsTable
                slips={paginatedRows}
                onViewSlip={(slip) => setSelectedSlip(slip)}
                onDownloadSlip={handleDownloadSlip}
                onPrintSlip={(slip) => setSelectedSlip(slip)}
                onGenerateSingleSlip={handleGenerateSingleSlip}
              />
            ) : (
              <EmptyState
                title="No salary slips found"
                description="Generate salary slips for the current month or adjust your search filter."
                actionLabel="Generate Slips"
                onAction={() => setIsGenerateSlipsOpen(true)}
              />
            )}

            {filteredSlips.length > 0 && (
              <Pagination
                currentPage={page}
                totalItems={filteredSlips.length}
                itemsPerPage={PAGE_SIZE}
                onPageChange={setPage}
                label="salary slips"
              />
            )}
          </section>
        )}

        {/* TAB 6: STATUTORY REPORTS */}
        {!isLoading && activeTab === 'statutory' && (
          <section className={styles.tabSection}>

            <StatutoryReports
              pfRecords={dynamicPFRecords}
              esiRecords={dynamicESIRecords}
              summary={statutorySummary}
              selectedMonth={selectedMonth}
              monthLabel={monthLabel}
              companies={clientsList.length > 0 ? clientsList : companies}
              departments={deptList}
              statutoryScope={statutoryScope}
              onOpenDownloadModal={(type) => {
                setStatutoryDownloadType(type);
                setIsStatutoryDownloadOpen(true);
              }}
            />
          </section>
        )}

        {/* TAB 7: SEPARATION DASHBOARD */}
        {activeTab === 'fnf' && (
          <section className={styles.tabSection}>
            <SeparationDashboard
              records={fnfRecords}
              basePath={basePath}
              onAddNewExit={() => navigate(`${basePath}/fnf-initiate`)}
              onFilterPending={() => navigate(`${basePath}/pending-exits`)}
              onFilterFinalized={() => navigate(`${basePath}/finalized-exits`)}
            />
          </section>
        )}

        {/* TAB 8: GRATUITY MANAGEMENT */}
        {activeTab === 'gratuity' && (
          <section className={styles.tabSection}>
            <GratuityManagementTab
              employees={employees}
              clients={clientsList}
              departments={deptList}
              designations={desigList}
              selectedMonth={selectedMonth}
              onNotify={(msg, type) => notify(msg, type || 'success')}
            />
          </section>
        )}

        {/* TAB 9: BONUS MANAGEMENT */}
        {activeTab === 'bonus' && (
          <section className={styles.tabSection}>
            <BonusManagementTab
              employees={employees}
              clients={clientsList}
              departments={deptList}
              designations={desigList}
              selectedMonth={selectedMonth}
              onNotify={(msg, type) => notify(msg, type || 'success')}
            />
          </section>
        )}

        {/* MODALS & DRAWERS */}
        {/* 1. Salary Structure Details Drawer */}
        {isStructureDrawerOpen && selectedStructure && (
          <SalaryStructureDrawer
            record={selectedStructure}
            onClose={() => setIsStructureDrawerOpen(false)}
            onEdit={(rec) => setEditStructureRecord(rec)}
          />
        )}

        {/* 5. Edit Salary Structure Modal */}
        {editStructureRecord && (
          <SalaryStructureModal
            isOpen={Boolean(editStructureRecord)}
            record={editStructureRecord}
            onClose={() => setEditStructureRecord(null)}
            onSave={handleSaveSalaryStructure}
          />
        )}

        {/* 6. Generate Slips Batch Modal */}
        {isGenerateSlipsOpen && (
          <GenerateSlipsModal
            isOpen={isGenerateSlipsOpen}
            onClose={() => setIsGenerateSlipsOpen(false)}
            selectedMonth={selectedMonth}
            monthLabel={monthLabel}
            companies={clientsList.length > 0 ? clientsList : companies}
            clientsList={clientsList}
            departments={deptList}
            employees={employees}
            records={records}
            onConfirm={handleBatchGenerateSlips}
          />
        )}

        {/* 7. Salary Slip Preview Modal */}
        {selectedSlip && (
          <SalarySlipPreview
            isOpen={Boolean(selectedSlip)}
            slip={selectedSlip}
            company={
              companies.find(
                (c) =>
                  c.companyId === selectedSlip.companyId ||
                  c.name?.toLowerCase() === selectedSlip.companyName?.toLowerCase()
              ) ||
              companies.find((c) => c.companyId === activeCompanyId) ||
              companies[0] ||
              {}
            }
            onClose={() => setSelectedSlip(null)}
            onDownload={handleDownloadSlip}
          />
        )}

        {/* 6. Statutory Download Modal */}
        {isStatutoryDownloadOpen && (
          <StatutoryDownloadModal
            isOpen={isStatutoryDownloadOpen}
            initialType={statutoryDownloadType}
            monthLabel={monthLabel}
            onClose={() => setIsStatutoryDownloadOpen(false)}
            onDownload={handleDownloadStatutory}
          />
        )}

        {/* 7. Payroll Export Modal */}
        {isExportOpen && (
          <PayrollExportModal
            isOpen={isExportOpen}
            selectedMonth={selectedMonth}
            monthLabel={monthLabel}
            companies={clientsList.length > 0 ? clientsList : companies}
            departments={deptList}
            onClose={() => setIsExportOpen(false)}
            onExport={handleExportReport}
          />
        )}

        {/* 8. Rate Revision Form Modal */}
        {isRevisionFormOpen && (
          <RateRevisionForm
            isOpen={isRevisionFormOpen}
            onClose={() => {
              setIsRevisionFormOpen(false);
              setEditingRevision(null);
            }}
            onSave={handleSaveRevision}
            editingRevision={editingRevision}
            employees={employees}
          />
        )}

        {/* 13. Rate Revision Details Drawer */}
        {isRevisionDrawerOpen && selectedRevision && (
          <RateRevisionDetailsDrawer
            isOpen={isRevisionDrawerOpen}
            onClose={() => {
              setIsRevisionDrawerOpen(false);
              setSelectedRevision(null);
            }}
            record={selectedRevision}
            onApprove={handleApproveRevision}
            onReject={handleInitiateRejectRevision}
          />
        )}

        {/* 14. Arrears Details Drawer */}
        {isArrearDrawerOpen && selectedArrear && (
          <ArrearsDetailsDrawer
            isOpen={isArrearDrawerOpen}
            onClose={() => {
              setIsArrearDrawerOpen(false);
              setSelectedArrear(null);
            }}
            record={selectedArrear}
            onIncludeInPayroll={handleIncludeInPayroll}
            onRecalculate={handleRecalculateArrear}
          />
        )}

        {/* 15. Reject Revision Confirmation Modal */}
        {rejectRevisionRecord && (
          <div
            style={{
              position: 'fixed',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              backgroundColor: 'rgba(15, 23, 42, 0.65)',
              backdropFilter: 'blur(4px)',
              zIndex: 1000,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '1rem'
            }}
            onClick={() => setRejectRevisionRecord(null)}
          >
            <div
              style={{
                backgroundColor: 'var(--surface, #ffffff)',
                borderRadius: '16px',
                width: '100%',
                maxWidth: '480px',
                padding: '1.5rem',
                boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1)',
                border: '1px solid var(--border, #e2e8f0)'
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1rem' }}>
                <div
                  style={{
                    width: '40px',
                    height: '40px',
                    borderRadius: '10px',
                    backgroundColor: 'rgba(239, 68, 68, 0.1)',
                    color: '#ef4444',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}
                >
                  <AlertCircle size={22} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.125rem', fontWeight: 600, color: 'var(--text-main, #0f172a)' }}>
                    Reject Rate Revision
                  </h3>
                  <p style={{ margin: 0, fontSize: '0.8125rem', color: 'var(--text-muted, #64748b)' }}>
                    {rejectRevisionRecord.employeeName} ({rejectRevisionRecord.employeeCode || rejectRevisionRecord.employeeId})
                  </p>
                </div>
              </div>

              <p style={{ fontSize: '0.875rem', color: 'var(--text-main, #334155)', marginBottom: '1rem', lineHeight: 1.5 }}>
                Please provide the mandatory rejection reason. This reason will be logged on the revision audit trail and shared with payroll administrators.
              </p>

              <div style={{ marginBottom: '1.25rem' }}>
                <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 500, color: 'var(--text-main, #1e293b)', marginBottom: '0.375rem' }}>
                  Rejection Reason <span style={{ color: '#ef4444' }}>*</span>
                </label>
                <textarea
                  rows={3}
                  placeholder="E.g., Rate revision exceeds client contract limit. Resubmit with approved Annexure A."
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '0.625rem 0.75rem',
                    borderRadius: '8px',
                    border: '1px solid var(--border, #cbd5e1)',
                    fontSize: '0.875rem',
                    color: 'var(--text-main, #0f172a)',
                    backgroundColor: 'var(--surface, #ffffff)',
                    resize: 'vertical',
                    boxSizing: 'border-box'
                  }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
                <button
                  type="button"
                  onClick={() => setRejectRevisionRecord(null)}
                  style={{
                    padding: '0.5rem 1rem',
                    borderRadius: '8px',
                    border: '1px solid var(--border, #cbd5e1)',
                    backgroundColor: 'transparent',
                    color: 'var(--text-main, #334155)',
                    fontWeight: 500,
                    cursor: 'pointer',
                    fontSize: '0.875rem'
                  }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmRejectRevision}
                  disabled={!rejectReason.trim()}
                  style={{
                    padding: '0.5rem 1.25rem',
                    borderRadius: '8px',
                    border: 'none',
                    backgroundColor: rejectReason.trim() ? '#ef4444' : '#cbd5e1',
                    color: '#ffffff',
                    fontWeight: 600,
                    cursor: rejectReason.trim() ? 'pointer' : 'not-allowed',
                    fontSize: '0.875rem'
                  }}
                >
                  Confirm Rejection
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </AdminLayout>
  );
}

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

// Full & Final / Separation Components & Data
import SeparationDashboard from '../../components/payroll/SeparationDashboard';
import separationService from '../../services/separationService';

import GratuityManagementTab from '../../components/payroll/GratuityManagementTab';
import BonusManagementTab from '../../components/payroll/BonusManagementTab';
import ArrearsManagementTab from '../../components/payroll/ArrearsManagementTab';
import RateRevisionManagementTab from '../../components/payroll/RateRevisionManagementTab';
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
  const [periods, setPeriods] = useState([]);
  const [isPeriodsLoading, setIsPeriodsLoading] = useState(true);
  const [isLoading, setIsLoading] = useState(true);

  // Filters State (Salary Structure)
  const [search, setSearch] = useState('');
  const [clientFilter, setClientFilter] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [desigFilter, setDesigFilter] = useState('');

  // Slips Filters State
  const [slipSearch, setSlipSearch] = useState('');
  const [slipClientFilter, setSlipClientFilter] = useState('');
  const [slipDeptFilter, setSlipDeptFilter] = useState('');
  const [slipStatusFilter, setSlipStatusFilter] = useState('');

  const [page, setPage] = useState(1);

  const [selectedStructure, setSelectedStructure] = useState(null);
  const [isStructureDrawerOpen, setIsStructureDrawerOpen] = useState(false);
  const [editStructureRecord, setEditStructureRecord] = useState(null);

  const [selectedSlip, setSelectedSlip] = useState(null);
  const [isGenerateSlipsOpen, setIsGenerateSlipsOpen] = useState(false);

  const [statutoryDownloadType, setStatutoryDownloadType] = useState('combined');
  const [isStatutoryDownloadOpen, setIsStatutoryDownloadOpen] = useState(false);

  const [isExportOpen, setIsExportOpen] = useState(false);

  // Separation Records State (company-isolated from MongoDB, zero static data)
  const [fnfRecords, setFnfRecords] = useState([]);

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

  // Clear stale company state immediately on company switch
  useEffect(() => {
    setRecords([]);
    setSlips([]);
    setRevisions([]);
    setArrears([]);
    setEmployees([]);
    setClientsList([]);
    setPayrollHistory([]);
    setFnfRecords([]);
    setPeriods([]);
    setPage(1);
  }, [activeCompanyId]);

  // Load live data from MongoDB
  const fetchAllPayrollData = useCallback(async () => {
    if (!activeCompanyId) return;
    setIsLoading(true);
    setIsPeriodsLoading(true);
    try {
      // 1. Fetch primary payroll records, periods, employees, and clients concurrently first for instant rendering
      const [payrollResResult, periodsResult, employeesResult, clientsResult] = await Promise.allSettled([
        payrollService.getPayrollRecords(activeCompanyId, selectedMonth),
        payrollService.getPayrollPeriods(activeCompanyId),
        employeeService.getEmployees(activeCompanyId),
        clientService.getClients(activeCompanyId)
      ]);

      const payrollRes = payrollResResult.status === 'fulfilled' && payrollResResult.value ? payrollResResult.value : {};
      const liveRecords = payrollRes.records || [];
      setRecords(liveRecords);

      if (periodsResult.status === 'fulfilled' && Array.isArray(periodsResult.value)) {
        setPeriods(periodsResult.value);
      } else {
        setPeriods([]);
      }
      setIsPeriodsLoading(false);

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
        if (sepResult.status === 'fulfilled' && Array.isArray(sepResult.value?.data)) {
          setFnfRecords(sepResult.value.data);
        } else {
          setFnfRecords([]);
        }
      }).catch((err) => {
        console.warn('Background secondary payroll tabs fetch error:', err);
      });

    } catch (err) {
      console.error('Failed to load payroll data:', err);
      notify(err.message || 'Error loading live payroll records', 'error');
      setIsLoading(false);
      setIsPeriodsLoading(false);
    }
  }, [activeCompanyId, selectedMonth]);

  useEffect(() => {
    fetchAllPayrollData();
  }, [fetchAllPayrollData]);

  const activeCompanyObj = useMemo(() => {
    return companies.find((c) => c.companyId === activeCompanyId || c.id === activeCompanyId) || {};
  }, [companies, activeCompanyId]);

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
          pfNumber: r.pfNumber || r.pfNo || (activeCompanyObj?.employerPfCode ? `${activeCompanyObj.employerPfCode}/001` : 'PF/001'),
          eligibleSalary: basicWages > 0 ? basicWages : Math.min(r.basicSalary || r.basic || 15000, 15000),
          employeePF: empPF,
          employerPF: empyrPF,
          totalPF: empPF + empyrPF,
          status: 'Compliant'
        };
      });
  }, [records, activeCompanyObj]);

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
          esiNumber: r.esiNumber || r.esicNo || (activeCompanyObj?.employerEsiCode ? `${activeCompanyObj.employerEsiCode}/001` : 'ESI/001'),
          eligibleSalary: r.earnings?.totalGross || r.grossSalary || 0,
          employeeESI: empESI,
          employerESI: empyrESI,
          totalESI: empESI + empyrESI,
          status: 'Compliant'
        };
      });
  }, [records, activeCompanyObj]);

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
    setSlipSearch('');
    setSlipClientFilter('');
    setSlipDeptFilter('');
    setSlipStatusFilter('');
    setPage(1);
    notify('Filters reset.', 'info');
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
              periods={periods}
              isPeriodsLoading={isPeriodsLoading}
              onPeriodsChange={setPeriods}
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
                setRecords([]);
                setSelectedMonth(newMonth);
                setPage(1);
              }}
              records={records}
              employees={employees}
              clientsList={clientsList}
              departments={deptList}
              designations={desigList}
              payrollHistory={payrollHistory}
              periods={periods}
              isDataLoading={isLoading}
              onPeriodsChange={setPeriods}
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
              periods={periods}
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
              onRefreshData={fetchAllPayrollData}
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
              onStatusChange={() => { }}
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

        {/* TAB 3: RATE REVISION MANAGEMENT (Bonus & Arrears Style) */}
        {!isLoading && activeTab === 'rate-revision' && (
          <section className={styles.tabSection}>
            <RateRevisionManagementTab
              activeCompanyId={activeCompanyId}
              employees={employees}
              clients={clientsList}
              departments={deptList}
              designations={desigList}
              savedRevisions={revisions}
              selectedMonth={selectedMonth}
              onRefresh={fetchAllPayrollData}
              onNotify={(msg, type) => notify(msg, type || 'success')}
            />
          </section>
        )}

        {/* TAB 4: ARREARS CALCULATION (Bonus Management Style) */}
        {!isLoading && activeTab === 'arrears' && (
          <section className={styles.tabSection}>
            <ArrearsManagementTab
              activeCompanyId={activeCompanyId}
              employees={employees}
              clients={clientsList}
              departments={deptList}
              designations={desigList}
              rateRevisions={revisions}
              savedArrears={arrears}
              selectedMonth={selectedMonth}
              onRefresh={fetchAllPayrollData}
              onNotify={(msg, type) => notify(msg, type || 'success')}
            />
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
              onDesignationChange={() => { }}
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
              activeCompanyId={activeCompanyId}
              employees={employees}
              clients={clientsList}
              departments={deptList}
              designations={desigList}
              periods={periods}
              selectedMonth={selectedMonth}
              onRefreshData={fetchAllPayrollData}
              onNotify={(msg, type) => notify(msg, type || 'success')}
            />
          </section>
        )}

        {/* TAB 9: BONUS MANAGEMENT */}
        {activeTab === 'bonus' && (
          <section className={styles.tabSection}>
            <BonusManagementTab
              activeCompanyId={activeCompanyId}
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

      </div>
    </AdminLayout>
  );
}

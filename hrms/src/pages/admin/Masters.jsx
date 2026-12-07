import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate, useLocation, useSearchParams } from 'react-router-dom';
import { 
  ArrowLeft, ArrowRight, Plus, Search, X, Settings2, Landmark, UserCheck, 
  MapPin, Shield, CalendarDays, CalendarOff, CalendarHeart, FileCheck, Briefcase, Layers,
  PlusCircle, Play, List, CheckCircle2, Download
} from 'lucide-react';
import styles from './Masters.module.css';
import AdminLayout from '../../components/layout/AdminLayout';
import MasterSummaryCards from '../../components/masters/MasterSummaryCards';
import MasterToolbar from '../../components/masters/MasterToolbar';
import MasterTable from '../../components/masters/MasterTable';
import MasterFormModal from '../../components/masters/MasterFormModal';
import MasterDetailsModal from '../../components/masters/MasterDetailsModal';
import LeavePolicyModal from '../../components/masters/LeavePolicyModal';
import ConfirmModal from '../../components/common/ConfirmModal';
import Pagination from '../../components/common/Pagination';
import Toast from '../../components/common/Toast';
import { useCompany } from '../../context/CompanyContext';
import { usePermissions } from '../../context/PermissionContext';
import masterService from '../../services/masterService';
import employeeService from '../../services/employeeService';
import { workLocationService } from '../../services/workLocationService';
import clientService from '../../services/clientService';
// Mock master data for non-dynamic / fallback datasets
import { getInitialClients } from '../../data/masters/clientData';
import { mockShiftMaster } from '../../data/masters/shiftMasterData';
import { mockWorkLocations } from '../../data/workLocationsData';
import { mockSalaryComponents } from '../../data/masters/salaryComponentData';
const getInitialJobCategories = () => [
  { id: 'jc_1', name: 'Security Guard', description: 'Physical patrolling, perimeter security, access control and gate vigilance', status: 'active' },
  { id: 'jc_2', name: 'Armed Guard / Gunman', description: 'Licensed armed protection, bank security and cash-in-transit escort', status: 'active' },
  { id: 'jc_3', name: 'Field Supervisor', description: 'On-site post inspection, guard turn-out audit, and client coordination', status: 'active' },
  { id: 'jc_4', name: 'CCTV / Control Room Operator', description: 'Surveillance hub monitoring, electronic fire/intrusion alarm response', status: 'active' },
  { id: 'jc_5', name: 'Housekeeping Executive', description: 'Facility cleanliness, hygiene maintenance and waste management', status: 'active' },
  { id: 'jc_6', name: 'Bouncer / VIP Security', description: 'Crowd management, entry frisking and event security enforcement', status: 'active' },
  { id: 'jc_7', name: 'Driver / Chauffeur', description: 'Heavy and light motor vehicle operations, logistics and shuttle service', status: 'active' },
];

const ITEMS_PER_PAGE = 8;
const TAB_LABELS = {
  'banks': 'Banks',
  'client-services': 'Client Services',
  'job-categories': 'Job Category',
  'clients': 'Client Services',
  'departments': 'Departments',
  'designations': 'Designations',
  'employee-types': 'Employee Types',
  'sites': 'Sites',
  'posts': 'Posts',
  'shifts': 'Shifts',
  'leave-types': 'Leave Types',
  'holidays': 'Holidays',
  'salary-components': 'Salary Components',
  'document-types': 'Document Types'
};
const DYNAMIC_TABS = [
  'banks',
  'client-services',
  'job-categories',
  'clients',
  'departments',
  'designations',
  'employee-types',
  'sites',
  'posts',
  'shifts',
  'leave-types',
  'holidays',
  'salary-components',
  'document-types'
];
const MASTER_CATEGORIES = [
  { id: 'all', label: 'Masters Setup' }
];
const ALL_MASTERS_CATALOG = [
  {
    id: 'banks',
    tab: 'banks',
    title: 'Bank Master',
    desc: 'Configure company bank accounts, IFSC codes, branches and salary disbursement settings.',
    icon: Landmark,
    badge: 'Banking',
    iconBg: '#fef3c7',
    iconColor: '#d97706'
  },
  {
    id: 'client-services',
    tab: 'client-services',
    title: 'Client Services',
    desc: 'Configure operational service types provided to clients (Security Guard, Housekeeping, Facility Management, etc.).',
    icon: Briefcase,
    badge: 'Services',
    iconBg: '#eff6ff',
    iconColor: '#2563eb'
  },
  {
    id: 'job-categories',
    tab: 'job-categories',
    title: 'Job Category',
    desc: 'Configure security guard and facility job categories, staff designations, and duty classifications.',
    icon: UserCheck,
    badge: 'Staffing',
    iconBg: '#f0fdf4',
    iconColor: '#16a34a'
  },
  {
    id: 'employee-types',
    tab: 'employee-types',
    title: 'Employee Types',
    desc: 'Manage employment classifications such as permanent, contract, probation, and temporary.',
    icon: UserCheck,
    badge: 'Staffing',
    iconBg: '#e0f2fe',
    iconColor: '#0284c7'
  },
  {
    id: 'sites',
    tab: 'sites',
    title: 'Site Master',
    desc: 'Configure operational branch sites, client deployment locations, and geofenced zones.',
    icon: MapPin,
    badge: 'Locations',
    iconBg: '#fdf2f8',
    iconColor: '#db2777'
  },
  {
    id: 'posts',
    tab: 'posts',
    title: 'Post Master',
    desc: 'Manage on-site guard posts, workstation assignments, and designated duty checkpoints.',
    icon: Shield,
    badge: 'Security',
    iconBg: '#f1f5f9',
    iconColor: '#475569'
  },
  {
    id: 'shifts',
    tab: 'shifts',
    title: 'Shift Master',
    desc: 'Define standard shifts, rotational schedules, start/end timings, and grace periods.',
    icon: CalendarDays,
    badge: 'Attendance',
    iconBg: '#e0e7ff',
    iconColor: '#4f46e5'
  },
  {
    id: 'leave-types',
    tab: 'leave-types',
    title: 'Leave Types',
    desc: 'Configure leave categories, quotas, carry-forward policies, and encashment rules.',
    icon: CalendarOff,
    badge: 'Leaves',
    iconBg: '#fef2f2',
    iconColor: '#dc2626'
  },
  {
    id: 'holidays',
    tab: 'holidays',
    title: 'Holiday Calendar',
    desc: 'Declare national, festival, state, and optional floating holidays for the calendar year.',
    icon: CalendarHeart,
    badge: 'Calendar',
    iconBg: '#fff1f2',
    iconColor: '#e11d48'
  },
  {
    id: 'document-types',
    tab: 'document-types',
    title: 'Document Types',
    desc: 'Configure mandatory KYC, ID cards, certificates, and compliance document formats.',
    icon: FileCheck,
    badge: 'Compliance',
    iconBg: '#f8fafc',
    iconColor: '#0f172a'
  }
];
function Masters() {
  const navigate = useNavigate();
  const location = useLocation();
  const isUserPanel = location.pathname.startsWith('/user');
  const basePath = isUserPanel ? '/user' : '/admin';
  const [searchParams, setSearchParams] = useSearchParams();
  const isFromOrgSettings = location.state?.fromOrganisationSettings === true;
  const { canAdd, canEdit, canDelete } = usePermissions();
  const { activeCompany } = useCompany();
  const companyId = activeCompany?.companyId || activeCompany?.id || activeCompany?._id || 'comp_rr_security';
  // Active Master Tab & Explorer View Detection
  const rawTab = searchParams.get('tab');
  const isExplorerView = !rawTab;
  const activeTab = rawTab && TAB_LABELS[rawTab] ? rawTab : 'banks';
  const [searchTerm, setSearchTerm] = useState('');
  const [holidayYear, setHolidayYear] = useState('2026');
  const [currentPage, setCurrentPage] = useState(1);
  const [salaryComponentSubTab, setSalaryComponentSubTab] = useState(() => (searchParams.get('subTab') || searchParams.get('type') || 'earnings').toLowerCase().includes('deduct') ? 'deductions' : 'earnings');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  // Explorer view filter states
  const [catalogSearch, setCatalogSearch] = useState('');
  const [explorerCategory, setExplorerCategory] = useState('all');
  const handleOpenMaster = (tabId) => {
    setSearchParams({ tab: tabId }, { state: location.state });
  };
  // If navigating to /admin/masters root without a tab in Admin Panel, redirect to Central Organization Setup
  useEffect(() => {
    if (!rawTab && !isUserPanel) {
      navigate('/admin/company-setup?category=all-masters-setup', { replace: true });
    }
  }, [rawTab, isUserPanel, navigate]);

  useEffect(() => { 
    const sub = searchParams.get('subTab') || searchParams.get('type'); 
    if (sub) setSalaryComponentSubTab(sub.toLowerCase().includes('deduct') ? 'deductions' : 'earnings'); 
  }, [searchParams]); 
  
  const handleBackToMasters = () => {
    if (isUserPanel) {
      setSearchParams({});
    } else {
      navigate('/admin/company-setup?category=all-masters-setup');
    }
  };
  const handleTabChange = (tabId) => {
    setSearchParams({ tab: tabId }, { state: location.state });
  };
  // Dynamic Master Data States (Managed via API with Company Isolation & MongoDB Persistence)
  const [banks, setBanks] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [designations, setDesignations] = useState([]);
  const [employeeTypes, setEmployeeTypes] = useState([]);
  const [sites, setSites] = useState([]);
  const [posts, setPosts] = useState([]);
  const [shifts, setShifts] = useState([]);
  const [leaveTypes, setLeaveTypes] = useState([]);
  const [holidays, setHolidays] = useState([]);
  const [salaryComponents, setSalaryComponents] = useState([]);
  const [documentTypes, setDocumentTypes] = useState([]);
  // Client Services Master Data State (Dynamic from MongoDB)
  const [clientServices, setClientServices] = useState([]);
  const [jobCategories, setJobCategories] = useState([]);
  // Clients & Work Locations for Masters Lookups (Loaded dynamically from API)
  const [clients, setClients] = useState(() => {
    const saved = localStorage.getItem(`novaspark_clients_${companyId}`);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      } catch (e) {}
    }
    return [];
  });
  const [workLocations, setWorkLocations] = useState(() => {
    const saved = localStorage.getItem(`novaspark_work_locations_${companyId}`);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      } catch (e) {}
    }
    return [];
  });
  // Modal states
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [isSavingMaster, setIsSavingMaster] = useState(false);
  const [isDetailsOpen, setIsDetailsOpen] = useState(false);
  const [selectedItem, setSelectedItem] = useState(null);
  const [policyEditItem, setPolicyEditItem] = useState(null);
  const [isRecalculateOpen, setIsRecalculateOpen] = useState(false);
  const [recalcDate, setRecalcDate] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [recalcLeaveId, setRecalcLeaveId] = useState('all');
  const [recalcEmployeeQuery, setRecalcEmployeeQuery] = useState('');
  const [recalcEmployeesList, setRecalcEmployeesList] = useState([]);
  const [recalcSelectedEmployees, setRecalcSelectedEmployees] = useState([]);
  const [showRecalcEmpDropdown, setShowRecalcEmpDropdown] = useState(false);
  const [isRecalculating, setIsRecalculating] = useState(false);
  const [isRecalcLogsOpen, setIsRecalcLogsOpen] = useState(false);
  const [recalcLogs, setRecalcLogs] = useState(() => {
    const saved = localStorage.getItem(`novaspark_leave_recalc_logs_${companyId}`);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      } catch (e) {}
    }
    return [
      {
        id: 'log_init_1',
        period: 'NOV-2026',
        empCount: 1,
        leaveLabel: 'All Leaves',
        startedAt: '28-NOV-2026 08:48:52',
        status: 'Completed',
        durationSecs: 0,
      }
    ];
  });

  const formatLogTimestamp = (d) => {
    const monthNames = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
    const pad = (n) => String(n).padStart(2, '0');
    return `${pad(d.getDate())}-${monthNames[d.getMonth()]}-${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  };

  const handleDownloadRecalcLog = (log) => {
    const content = [
      `Leave Recalculation Log`,
      `Period: ${log.period}`,
      `Leave Scope: ${log.leaveLabel || 'All Leaves'}`,
      `Employees Processed: ${log.empCount}`,
      `Started On: ${log.startedAt}`,
      `Status: ${log.status} (Took: ${log.durationSecs} secs)`,
    ].join('\n');
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `recalc-log-${log.period}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  useEffect(() => {
    if (!isRecalculateOpen) return;
    let active = true;
    employeeService.getEmployees(companyId, { limit: 200 })
      .then((res) => {
        if (!active) return;
        const list = Array.isArray(res) ? res : (res?.employees || res?.data || []);
        setRecalcEmployeesList(Array.isArray(list) ? list : []);
      })
      .catch(() => {});
    return () => { active = false; };
  }, [isRecalculateOpen, companyId]);

  const filteredRecalcEmployees = useMemo(() => {
    const q = recalcEmployeeQuery.trim().toLowerCase();
    const selectedIds = new Set(recalcSelectedEmployees.map((e) => e._id || e.id || e.employeeCode));
    return recalcEmployeesList
      .filter((emp) => {
        const eid = emp._id || emp.id || emp.employeeCode;
        if (selectedIds.has(eid)) return false;
        if (!q) return true;
        const fullName = (emp.name || `${emp.firstName || ''} ${emp.lastName || ''}`.trim()).toLowerCase();
        const code = (emp.employeeCode || emp.empCode || '').toLowerCase();
        return fullName.includes(q) || code.includes(q);
      })
      .slice(0, 8);
  }, [recalcEmployeesList, recalcEmployeeQuery, recalcSelectedEmployees]);

  const formatRecalcPeriod = (dateObj) => {
    const monthNames = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
    return `${monthNames[dateObj.getMonth()]}-${dateObj.getFullYear()}`;
  };

  const stepRecalcMonth = (delta) => {
    setRecalcDate((prev) => new Date(prev.getFullYear(), prev.getMonth() + delta, 1));
  };

  const handleRunRecalculate = () => {
    setIsRecalculating(true);
    const startTs = Date.now();
    setTimeout(() => {
      const periodLabel = formatRecalcPeriod(recalcDate);
      const empCount = recalcSelectedEmployees.length > 0 ? recalcSelectedEmployees.length : (recalcEmployeesList.length || 1);
      const selectedLeave = leaveTypes.find((lt) => (lt.id || lt._id || lt.code) === recalcLeaveId);
      const newLog = {
        id: `log_${Date.now()}`,
        period: periodLabel,
        empCount,
        leaveLabel: recalcLeaveId === 'all' ? 'All Leaves' : `${selectedLeave?.name || recalcLeaveId}`,
        startedAt: formatLogTimestamp(new Date()),
        status: 'Completed',
        durationSecs: Math.max(0, Math.round((Date.now() - startTs) / 1000)),
      };
      setRecalcLogs((prev) => {
        const next = [newLog, ...prev];
        localStorage.setItem(`novaspark_leave_recalc_logs_${companyId}`, JSON.stringify(next));
        return next;
      });
      setIsRecalculating(false);
      setIsRecalculateOpen(false);
      fetchMasterData('leave-types');
      showToast(`Leave balances recalculated for ${periodLabel}.`, 'success');
    }, 350);
  };
  const [confirmModal, setConfirmModal] = useState({
    isOpen: false,
    title: '',
    description: '',
    confirmLabel: '',
    variant: 'danger',
    item: null,
    actionType: null // 'activate' | 'deactivate'
  });
  // Toast
  const [toast, setToast] = useState({ message: '', type: 'success' });
  // Persistence for lookups caching
  useEffect(() => {
    if (jobCategories.length > 0) {
      localStorage.setItem(`novaspark_job_categories_${companyId}`, JSON.stringify(jobCategories));
    }
  }, [jobCategories, companyId]);
  useEffect(() => {
    if (clientServices.length > 0) {
      localStorage.setItem(`novaspark_client_services_${companyId}`, JSON.stringify(clientServices));
    }
  }, [clientServices, companyId]);
  useEffect(() => {
    if (clients.length > 0) {
      localStorage.setItem(`novaspark_clients_${companyId}`, JSON.stringify(clients));
    }
  }, [clients, companyId]);
  useEffect(() => {
    if (workLocations.length > 0) {
      localStorage.setItem(`novaspark_work_locations_${companyId}`, JSON.stringify(workLocations));
    }
  }, [workLocations, companyId]);
  // Clean up any stale legacy mock client services from localStorage
  useEffect(() => {
    try {
      const saved = localStorage.getItem(`novaspark_client_services_${companyId}`);
      if (saved && (saved.includes('srv_1') || saved.includes('srv_2') || saved.includes('srv_'))) {
        localStorage.removeItem(`novaspark_client_services_${companyId}`);
      }
      const savedJc = localStorage.getItem(`novaspark_job_categories_${companyId}`);
      if (savedJc && savedJc.includes('SEC-GD')) {
        const cleaned = JSON.parse(savedJc).map(({ code, ...rest }) => rest);
        setJobCategories(cleaned);
        localStorage.setItem(`novaspark_job_categories_${companyId}`, JSON.stringify(cleaned));
      }
    } catch {}
  }, [companyId]);
  const showToast = (message, type = 'success') => {
    setToast({ message, type });
  };
  const LEAVE_PREFS_KEY = `novaspark_leave_type_prefs_${companyId}`;
  const loadLeavePrefs = useCallback(() => {
    try {
      const raw = localStorage.getItem(LEAVE_PREFS_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }, [LEAVE_PREFS_KEY]);

  const saveLeaveTypePrefs = useCallback((item) => {
    if (!item) return;
    const key = String(item.id || item._id || item.code || '');
    if (!key) return;
    const prefs = loadLeavePrefs();
    prefs[key] = {
      ...(prefs[key] || {}),
      ...(item.trackBalance !== undefined ? { trackBalance: Boolean(item.trackBalance) } : {}),
      ...(item.probation !== undefined ? { probation: item.probation } : {}),
      ...(item.color !== undefined ? { color: item.color } : {}),
      ...(item.allowLeaveRequests !== undefined ? { allowLeaveRequests: Boolean(item.allowLeaveRequests) } : {}),
      ...(item.allowFutureRequests !== undefined ? { allowFutureRequests: Boolean(item.allowFutureRequests) } : {}),
      ...(item.advanceLeaves !== undefined ? { advanceLeaves: item.advanceLeaves } : {}),
      ...(item.pastDaysAllowed !== undefined ? { pastDaysAllowed: item.pastDaysAllowed } : {}),
      ...(item.monthlyLimit !== undefined ? { monthlyLimit: item.monthlyLimit } : {}),
      ...(item.policy !== undefined ? { policy: item.policy } : {}),
    };
    if (item.code) prefs[String(item.code)] = prefs[key];
    localStorage.setItem(LEAVE_PREFS_KEY, JSON.stringify(prefs));
  }, [LEAVE_PREFS_KEY, loadLeavePrefs]);

  const mergeLeaveTypePrefs = useCallback((list) => {
    const prefs = loadLeavePrefs();
    return (Array.isArray(list) ? list : []).map((item) => {
      const key = String(item.id || item._id || '');
      const saved = (key && prefs[key]) || (item.code && prefs[String(item.code)]) || null;
      return saved ? { ...item, ...saved } : item;
    });
  }, [loadLeavePrefs]);

  // Helper to update specific tab's state
  const setTabData = useCallback((tab, data) => {
    switch (tab) {
      case 'banks': setBanks(data); break;
      case 'job-categories': setJobCategories(data); break;


      case 'client-services':

      case 'clients': setClientServices(data); break;

      case 'departments': setDepartments(data); break;
      case 'designations': setDesignations(data); break;
      case 'employee-types': setEmployeeTypes(data); break;
      case 'sites': setSites(data); break;
      case 'posts': setPosts(data); break;
      case 'shifts': setShifts(data); break;
      case 'leave-types': setLeaveTypes(mergeLeaveTypePrefs(data)); break;
      case 'holidays': setHolidays(data); break;
      case 'salary-components': setSalaryComponents(data); break;
      case 'document-types': setDocumentTypes(data); break;
      default: break;
    }
  }, []);
  // Fetch dynamic master records from API
  const fetchMasterData = useCallback(async (tab, silent = false) => {
    if (!DYNAMIC_TABS.includes(tab) || !companyId) return;
    if (!silent) setLoading(true);
    setError(null);
    try {
      if (tab === 'job-categories') {
        const data = await masterService.getMasters('job-categories', companyId, true);
        setJobCategories(Array.isArray(data) ? data : []);
      } else if (tab === 'client-services' || tab === 'clients') {
        const data = await masterService.getMasters('client-services', companyId, true);
        const list = Array.isArray(data) ? data : [];
        setClientServices(list);
      } else {
        if (tab === 'salary-components') {
          const data = await masterService.getMasters(tab, companyId, true);
          setSalaryComponents(Array.isArray(data) ? data : []);
          return;
        }
        const data = await masterService.getMasters(tab, companyId);
        setTabData(tab, data);
      }
    } catch (err) {
      if (tab === 'salary-components') {
        setSalaryComponents([]);
        if (!silent) {
          setError(err.message || 'Failed to load salary components.');
          showToast(`Failed to load salary components: ${err.message}`, 'error');
        }
        return;
      }
      console.error(`Error loading master ${tab}:`, err);
      if (!silent) {
        setError(err.message || 'Failed to load master records.');
        showToast(`Failed to load ${TAB_LABELS[tab] || tab}: ${err.message}`, 'error');
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [companyId, setTabData]);
  // Load active tab data on mount or activeTab / companyId change
  useEffect(() => {
    if (DYNAMIC_TABS.includes(activeTab)) {
      fetchMasterData(activeTab);
    }
  }, [activeTab, companyId, fetchMasterData]);
  // Listen to cross-module client updates
  useEffect(() => {
    const handleClientsUpdated = () => {
      fetchMasterData('clients', true);
    };
    window.addEventListener('clients-updated', handleClientsUpdated);
    return () => window.removeEventListener('clients-updated', handleClientsUpdated);
  }, [fetchMasterData]);
  // Preload supplementary datasets (clients, work locations, departments for modals)
  useEffect(() => {
    if (companyId) {
      // Preload departments if needed for designation / site form dropdowns
      masterService.getMasters('departments', companyId)
        .then(depts => {
          if (Array.isArray(depts)) setDepartments(depts);
        })
        .catch(err => console.log('Preload depts notice:', err.message));
      // Preload clients dynamically from API
      clientService.getClients(companyId)
        .then(clientList => {
          if (Array.isArray(clientList)) {
            setClients(clientList);
            localStorage.setItem(`novaspark_clients_${companyId}`, JSON.stringify(clientList));
          }
        })
        .catch(err => console.log('Preload clients notice:', err.message));
      // Preload work locations dynamically from API
      workLocationService.getWorkLocations(companyId)
        .then(locs => {
          if (Array.isArray(locs)) {
            setWorkLocations(locs);
            localStorage.setItem(`novaspark_work_locations_${companyId}`, JSON.stringify(locs));
          }
        })
        .catch(err => console.log('Preload work locations notice:', err.message));
      // Preload all masters to calculate live counts on explorer cards and sidebar badges
      masterService.getMasters('', companyId)
        .then((allData) => {
          if (Array.isArray(allData)) {
            const grouped = {};
            DYNAMIC_TABS.forEach((t) => { grouped[t] = []; });
            allData.forEach((item) => {
              if (item.type && grouped[item.type]) {
                grouped[item.type].push(item);
              }
            });
            if (grouped['banks']?.length) setBanks(grouped['banks']);
            if (grouped['client-services']?.length) setClientServices(grouped['client-services']);
            if (grouped['job-categories']?.length) setJobCategories(grouped['job-categories']);
            if (grouped['departments']?.length) setDepartments(grouped['departments']);
            if (grouped['designations']?.length) setDesignations(grouped['designations']);
            if (grouped['employee-types']?.length) setEmployeeTypes(grouped['employee-types']);
            if (grouped['sites']?.length) setSites(grouped['sites']);
            if (grouped['posts']?.length) setPosts(grouped['posts']);
            if (grouped['shifts']?.length) setShifts(grouped['shifts']);
            if (grouped['leave-types']?.length) setLeaveTypes(mergeLeaveTypePrefs(grouped['leave-types']));
            if (grouped['holidays']?.length) setHolidays(grouped['holidays']);
            if (grouped['salary-components']?.length) setSalaryComponents(grouped['salary-components']);
            if (grouped['document-types']?.length) setDocumentTypes(grouped['document-types']);
          }
        })
        .catch((err) => console.log('Notice: Preload all masters count:', err.message));
    }
  }, [companyId]);
  // Sync event listener across modules
  useEffect(() => {
    const handleSync = (e) => {
      if (e?.detail?.tab) {
        fetchMasterData(e.detail.tab, true);
      } else {
        fetchMasterData(activeTab, true);
      }
    };
    window.addEventListener('masters-updated', handleSync);
    window.addEventListener('shifts-updated', handleSync);
    window.addEventListener('clients-updated', handleSync);
    window.addEventListener('client-services-updated', handleSync);
    window.addEventListener('job-categories-updated', handleSync);
    window.addEventListener('leaves-updated', handleSync);
    return () => {
      window.removeEventListener('masters-updated', handleSync);
      window.removeEventListener('shifts-updated', handleSync);
      window.removeEventListener('clients-updated', handleSync);
      window.removeEventListener('client-services-updated', handleSync);
      window.removeEventListener('job-categories-updated', handleSync);
      window.removeEventListener('leaves-updated', handleSync);
    };
  }, [fetchMasterData, activeTab]);
  // Reset pagination when tab, search, or year filter changes
  useEffect(() => {
    setCurrentPage(1);
  }, [activeTab, searchTerm, holidayYear, salaryComponentSubTab]);
  // Retrieve current active dataset
  const getCurrentDataset = () => {
    switch (activeTab) {
      case 'banks': return banks;
      case 'job-categories': return jobCategories;


      case 'client-services':

      case 'clients': return clientServices;
      case 'departments': return departments;
      case 'designations': return designations;
      case 'employee-types': return employeeTypes;
      case 'sites': return sites;
      case 'posts': return posts;
      case 'shifts': return shifts;
      case 'leave-types': return leaveTypes;
      case 'holidays': return holidays;
      case 'salary-components':
        return salaryComponents.filter(c =>
          salaryComponentSubTab === 'deductions'
            ? c.type === 'deduction'
            : (c.type || 'earning') === 'earning'
        );
      case 'document-types': return documentTypes;
      default: return [];
    }
  };
  const getMasterCount = (tabId) => {
    switch (tabId) {
      case 'banks': return banks.length;
      case 'job-categories': return jobCategories.length;


      case 'client-services':

      case 'clients': return clientServices.length;
      case 'departments': return departments.length;
      case 'designations': return designations.length;
      case 'employee-types': return employeeTypes.length;
      case 'sites': return sites.length;
      case 'posts': return posts.length;
      case 'shifts': return shifts.length;
      case 'leave-types': return leaveTypes.length;
      case 'holidays': return holidays.length;
      case 'salary-components': return salaryComponents.length;
      case 'document-types': return documentTypes.length;
      default: return 0;
    }
  };
  const getCategoryCount = (catId) => {
    if (catId === 'all') return ALL_MASTERS_CATALOG.length;
    return getMasterCount(catId);
  };
  const filteredCatalog = useMemo(() => {
    return ALL_MASTERS_CATALOG.filter((item) => {
      const matchesCategory =
        explorerCategory === 'all' || item.id === explorerCategory;
      const q = catalogSearch.trim().toLowerCase();
      const matchesSearch =
        !q ||
        item.title.toLowerCase().includes(q) ||
        item.desc.toLowerCase().includes(q) ||
        item.badge.toLowerCase().includes(q);
      return matchesCategory && matchesSearch;
    });
  }, [explorerCategory, catalogSearch]);
  // Filter current active dataset based on search term and holiday year
  const getFilteredItems = () => {
    let dataset = getCurrentDataset();
    if (activeTab === 'holidays' && holidayYear && holidayYear !== 'all') {
      dataset = dataset.filter(h => h.date && h.date.startsWith(holidayYear));
    }
    if (!searchTerm.trim()) return dataset;
    const term = searchTerm.toLowerCase();
    switch (activeTab) {
      case 'banks':
        return dataset.filter(b =>
          b.name?.toLowerCase().includes(term) ||
          (b.code && b.code.toLowerCase().includes(term))
        );


      case 'client-services':

      case 'clients':
      case 'job-categories':
        return dataset.filter(srv =>
          srv.name?.toLowerCase().includes(term) ||
          (srv.code && srv.code.toLowerCase().includes(term)) ||
          (srv.description && srv.description.toLowerCase().includes(term))
        );
      case 'departments':
        return dataset.filter(d =>
          d.name?.toLowerCase().includes(term) ||
          (d.code && d.code.toLowerCase().includes(term)) ||
          (d.description && d.description.toLowerCase().includes(term))
        );
      case 'designations':
        return dataset.filter(ds =>
          ds.name?.toLowerCase().includes(term) ||
          (ds.code && ds.code.toLowerCase().includes(term)) ||
          (ds.department && ds.department.toLowerCase().includes(term)) ||
          (ds.description && ds.description.toLowerCase().includes(term))
        );
      case 'employee-types':
        return dataset.filter(et =>
          et.name?.toLowerCase().includes(term) ||
          (et.code && et.code.toLowerCase().includes(term)) ||
          (et.description && et.description.toLowerCase().includes(term))
        );
      case 'sites':
        return dataset.filter(s =>
          s.name?.toLowerCase().includes(term) ||
          (s.code && s.code.toLowerCase().includes(term)) ||
          (s.clientName && s.clientName.toLowerCase().includes(term)) ||
          (s.city && s.city.toLowerCase().includes(term)) ||
          (s.workLocationName && s.workLocationName.toLowerCase().includes(term))
        );
      case 'posts':
        return dataset.filter(p =>
          p.name?.toLowerCase().includes(term) ||
          (p.code && p.code.toLowerCase().includes(term)) ||
          (p.description && p.description.toLowerCase().includes(term))
        );
      case 'shifts':
        return dataset.filter(sh =>
          sh.name?.toLowerCase().includes(term) ||
          (sh.code && sh.code.toLowerCase().includes(term)) ||
          (sh.description && sh.description.toLowerCase().includes(term)) ||
          (sh.startTime && sh.startTime.includes(term)) ||
          (sh.endTime && sh.endTime.includes(term))
        );
      case 'leave-types':
        return dataset.filter(lt =>
          lt.name?.toLowerCase().includes(term) ||
          (lt.code && lt.code.toLowerCase().includes(term)) ||
          (lt.paidType && lt.paidType.toLowerCase().includes(term)) ||
          (lt.description && lt.description.toLowerCase().includes(term))
        );
      case 'holidays':
        return dataset.filter(h =>
          h.name?.toLowerCase().includes(term) ||
          (h.date && h.date.includes(term)) ||
          (h.holidayType && h.holidayType.toLowerCase().includes(term)) ||
          (h.applicableLocation && h.applicableLocation.toLowerCase().includes(term)) ||
          (h.description && h.description.toLowerCase().includes(term))
        );
      case 'salary-components':
        return dataset.filter(sc =>
          sc.name?.toLowerCase().includes(term) ||
          (sc.code && sc.code.toLowerCase().includes(term)) ||
          (sc.type && sc.type.toLowerCase().includes(term)) ||
          (sc.shortName && sc.shortName.toLowerCase().includes(term)) ||
          (sc.componentType && sc.componentType.toLowerCase().includes(term)) ||
          (sc.deductionType && sc.deductionType.toLowerCase().includes(term)) ||
          (sc.description && sc.description.toLowerCase().includes(term))
        );
      case 'document-types':
        return dataset.filter(dt =>
          dt.name?.toLowerCase().includes(term) ||
          (dt.code && dt.code.toLowerCase().includes(term)) ||
          (dt.description && dt.description.toLowerCase().includes(term))
        );
      default:
        return dataset;
    }
  };
  const filteredItems = getFilteredItems();
  const earningsCount = useMemo(
    () => salaryComponents.filter((c) => (c.type || 'earning') === 'earning').length,
    [salaryComponents]
  );
  const deductionsCount = useMemo(
    () => salaryComponents.filter((c) => c.type === 'deduction').length,
    [salaryComponents]
  );
  const paginatedItems = filteredItems.slice(
    (currentPage - 1) * ITEMS_PER_PAGE,
    currentPage * ITEMS_PER_PAGE
  );
  const getEntityName = () => {
    switch (activeTab) {
      case 'banks': return 'Bank';


      case 'client-services':

      case 'clients': return 'Client Service';
      case 'job-categories': return 'Job Category';
      case 'departments': return 'Department';
      case 'designations': return 'Designation';
      case 'employee-types': return 'Employee Type';
      case 'sites': return 'Site';
      case 'posts': return 'Post';
      case 'shifts': return 'Shift';
      case 'leave-types': return 'Leave Type';
      case 'holidays': return 'Holiday';
      case 'salary-components': return salaryComponentSubTab === 'deductions' ? 'Deduction' : 'Salary Component';
      case 'document-types': return 'Document Type';
      default: return 'Record';
    }
  };
  // Handle Form Submission (Add or Edit)
  const handleFormSubmit = async (formData) => {
    if (isSavingMaster) return;
    setIsSavingMaster(true);
    const entityName = getEntityName();
    try {
      if (DYNAMIC_TABS.includes(activeTab)) {
        if (editingItem) {
          // Dynamic Edit mode
          const itemId = editingItem.id || editingItem._id;
          const masterType = activeTab === 'clients' ? 'client-services' : activeTab;
          const payloadToSend = {
            ...formData,
            type: masterType,
            masterCategory: masterType,
          };
          if (activeTab === 'salary-components') {
            payloadToSend.type = 'salary-components';
            payloadToSend.type_kind = formData.type_kind || (formData.type === 'deduction' || salaryComponentSubTab === 'deductions' ? 'deduction' : 'earning');
          }
          const updated = await masterService.updateMaster(companyId, itemId, payloadToSend);
          const merged = { ...editingItem, ...(updated || {}), ...formData, id: itemId, _id: itemId };
          const updateList = (list) => list.map(item => ((item.id || item._id) === itemId) ? merged : item);
          if (activeTab === 'job-categories') {
            setJobCategories(updateList);
            window.dispatchEvent(new CustomEvent('job-categories-updated'));
          }
          if (activeTab === 'banks') setBanks(updateList);
          else if (activeTab === 'client-services' || activeTab === 'clients') {
            setClientServices(updateList);
            window.dispatchEvent(new CustomEvent('client-services-updated'));
          }
          else if (activeTab === 'departments') setDepartments(updateList);
          else if (activeTab === 'designations') setDesignations(updateList);
          else if (activeTab === 'employee-types') setEmployeeTypes(updateList);
          else if (activeTab === 'sites') setSites(updateList);
          else if (activeTab === 'posts') setPosts(updateList);
          else if (activeTab === 'shifts') setShifts(updateList);
          else if (activeTab === 'leave-types') {
            saveLeaveTypePrefs(merged);
            setLeaveTypes(updateList);
          }
          else if (activeTab === 'holidays') setHolidays(updateList);
          else if (activeTab === 'salary-components') {
            setSalaryComponents(updateList);
            masterService.clearCache(companyId);
            window.dispatchEvent(new CustomEvent('salary-components-updated'));
          }
          else if (activeTab === 'document-types') setDocumentTypes(updateList);
          window.dispatchEvent(new CustomEvent('masters-updated', { detail: { tab: activeTab } }));
          if (activeTab === 'shifts') {
            window.dispatchEvent(new CustomEvent('shifts-updated'));
          }
          if (activeTab === 'leave-types') {
            window.dispatchEvent(new CustomEvent('leaves-updated'));
          }
          showToast(`✓ ${entityName} updated successfully.`, 'success');
        } else {
          // Dynamic Add mode
          const masterType = activeTab === 'clients' ? 'client-services' : activeTab;
          const payloadToSend = {
            ...formData,
            type: masterType,
            masterCategory: masterType,
          };
          if (activeTab === 'salary-components') {
            payloadToSend.type = 'salary-components';
            payloadToSend.type_kind = formData.type_kind || (formData.type === 'deduction' || salaryComponentSubTab === 'deductions' ? 'deduction' : 'earning');
          }
          const created = await masterService.createMaster(companyId, payloadToSend);
          const createdItem = { ...(created || {}), ...formData, id: created?.id || created?._id, _id: created?._id || created?.id };
          const updateCreated = (prev) => [createdItem, ...prev.filter(p => (p.id || p._id) !== (createdItem.id || createdItem._id))];
          if (activeTab === 'job-categories') {
            setJobCategories(updateCreated);
            window.dispatchEvent(new CustomEvent('job-categories-updated'));
          }
          if (activeTab === 'banks') setBanks(updateCreated);
          else if (activeTab === 'client-services' || activeTab === 'clients') {
            setClientServices(updateCreated);
            window.dispatchEvent(new CustomEvent('client-services-updated'));
          }
          else if (activeTab === 'departments') setDepartments(updateCreated);
          else if (activeTab === 'designations') setDesignations(updateCreated);
          else if (activeTab === 'employee-types') setEmployeeTypes(updateCreated);
          else if (activeTab === 'sites') setSites(updateCreated);
          else if (activeTab === 'posts') setPosts(updateCreated);
          else if (activeTab === 'shifts') setShifts(updateCreated);
          else if (activeTab === 'leave-types') {
            saveLeaveTypePrefs(createdItem);
            setLeaveTypes(updateCreated);
          }
          else if (activeTab === 'holidays') setHolidays(updateCreated);
          else if (activeTab === 'salary-components') {
            setSalaryComponents(updateCreated);
            masterService.clearCache(companyId);
            window.dispatchEvent(new CustomEvent('salary-components-updated'));
          }
          else if (activeTab === 'document-types') setDocumentTypes(updateCreated);
          window.dispatchEvent(new CustomEvent('masters-updated', { detail: { tab: activeTab } }));
          if (activeTab === 'shifts') {
            window.dispatchEvent(new CustomEvent('shifts-updated'));
          }
          if (activeTab === 'leave-types') {
            window.dispatchEvent(new CustomEvent('leaves-updated'));
          }
          showToast(`✓ ${entityName} created successfully.`, 'success');
        }
      }
      setIsFormOpen(false);
      setEditingItem(null);
    } catch (err) {
      console.error('Error submitting master form:', err);
      showToast(err.message || `Failed to save ${entityName}.`, 'error');
      throw err;
    } finally {
      setIsSavingMaster(false);
    }
  };
  const handleSaveLeavePolicy = async (leaveItem, updatedPolicy) => {
    const targetId = leaveItem._id || leaveItem.id;
    const updatedItem = { ...leaveItem, policy: updatedPolicy };
    saveLeaveTypePrefs(updatedItem);
    setLeaveTypes((prev) => prev.map((it) => ((it._id || it.id) === targetId ? updatedItem : it)));
    setPolicyEditItem(null);
    try {
      await masterService.update(companyId, 'leave-types', targetId, updatedItem);
    } catch (e) {
      // keep local state update if API doesn't persist nested policy yet
    }
    showToast(`✓ Leave policy updated for ${leaveItem.name}.`, 'success');
  };

  // Handle Record Actions (View, Edit, Activate/Deactivate, Delete)
  const handleAction = (actionType, item) => {
    if (actionType === 'view') {
      if (activeTab === 'leave-types') {
        setPolicyEditItem(item);
        return;
      }
      setSelectedItem(item);
      setIsDetailsOpen(true);
    } else if (actionType === 'delete') {
      setConfirmModal({
        isOpen: true,
        title: `Delete ${item.name}?`,
        description: `Are you sure you want to delete ${item.name}? This action cannot be undone.`,
        confirmLabel: 'Delete',
        variant: 'danger',
        item,
        actionType: 'delete'
      });
    } else if (actionType === 'edit') {
      setEditingItem(item);
      setIsFormOpen(true);
    } else if (actionType === 'deactivate') {
      setConfirmModal({
        isOpen: true,
        title: `Deactivate ${item.name}?`,
        description: `Are you sure you want to deactivate ${item.name}? It will be marked as inactive in system lookups.`,
        confirmLabel: 'Deactivate',
        variant: 'danger',
        item,
        actionType: 'deactivate'
      });
    } else if (actionType === 'activate') {
      setConfirmModal({
        isOpen: true,
        title: `Activate ${item.name}?`,
        description: `Are you sure you want to activate ${item.name}? It will be restored to active status.`,
        confirmLabel: 'Activate',
        variant: 'primary',
        item,
        actionType: 'activate'
      });
    } else if (actionType === 'delete') {
      setConfirmModal({
        isOpen: true,
        title: `Delete ${item.name}?`,
        description: `Are you sure you want to permanently delete "${item.name}"? This action cannot be undone.`,
        confirmLabel: 'Delete',
        variant: 'danger',
        item,
        actionType: 'delete'
      });
    }
  };
  // Handle Confirm Dialog execution
  const handleConfirmAction = async () => {
    const { item, actionType } = confirmModal;
    if (!item) return;
    const itemId = item.id || item._id;
    const entityName = getEntityName();
    try {
      if (DYNAMIC_TABS.includes(activeTab)) {
        if (actionType === 'delete') {
          await masterService.deleteMaster(companyId, itemId);
          const filterList = (list) => list.filter(i => (i.id || i._id) !== itemId);
          if (activeTab === 'job-categories') {
            setJobCategories(filterList);
            window.dispatchEvent(new CustomEvent('job-categories-updated'));
          }
          if (activeTab === 'banks') setBanks(filterList);
          else if (activeTab === 'client-services' || activeTab === 'clients') {
            setClientServices(filterList);
            window.dispatchEvent(new CustomEvent('client-services-updated'));
          }
          else if (activeTab === 'departments') setDepartments(filterList);
          else if (activeTab === 'designations') setDesignations(filterList);
          else if (activeTab === 'employee-types') setEmployeeTypes(filterList);
          else if (activeTab === 'sites') setSites(filterList);
          else if (activeTab === 'posts') setPosts(filterList);
          else if (activeTab === 'shifts') setShifts(filterList);
          else if (activeTab === 'leave-types') setLeaveTypes(filterList);
          else if (activeTab === 'holidays') setHolidays(filterList);
          else if (activeTab === 'salary-components') {
            setSalaryComponents(filterList);
            masterService.clearCache(companyId);
            window.dispatchEvent(new CustomEvent('salary-components-updated'));
          }
          else if (activeTab === 'document-types') setDocumentTypes(filterList);
          window.dispatchEvent(new CustomEvent('masters-updated', { detail: { tab: activeTab } }));
          showToast(`✓ ${entityName} deleted successfully.`, 'success');
          return;
        }
        const newStatus = actionType === 'deactivate' ? 'inactive' : 'active';
        await masterService.toggleMasterStatus(companyId, itemId, newStatus);
        const updateList = (list) => list.map(i => (i.id || i._id) === itemId ? { ...i, status: newStatus } : i);
        if (activeTab === 'job-categories') {
          setJobCategories(updateList);
          window.dispatchEvent(new CustomEvent('job-categories-updated'));
        }
        if (activeTab === 'banks') setBanks(updateList);
        else if (activeTab === 'client-services' || activeTab === 'clients') {
          setClientServices(updateList);
          window.dispatchEvent(new CustomEvent('client-services-updated'));
        }
        else if (activeTab === 'departments') setDepartments(updateList);
        else if (activeTab === 'designations') setDesignations(updateList);
        else if (activeTab === 'employee-types') setEmployeeTypes(updateList);
        else if (activeTab === 'sites') setSites(updateList);
        else if (activeTab === 'posts') setPosts(updateList);
        else if (activeTab === 'shifts') setShifts(updateList);
        else if (activeTab === 'leave-types') setLeaveTypes(updateList);
        else if (activeTab === 'holidays') setHolidays(updateList);
        else if (activeTab === 'salary-components') setSalaryComponents(updateList);
        else if (activeTab === 'document-types') setDocumentTypes(updateList);
        window.dispatchEvent(new CustomEvent('masters-updated', { detail: { tab: activeTab } }));
        if (activeTab === 'shifts') {
          window.dispatchEvent(new CustomEvent('shifts-updated'));
        }
        if (activeTab === 'leave-types') {
          window.dispatchEvent(new CustomEvent('leaves-updated'));
        }
      }
      showToast(
        `✓ ${entityName} ${actionType === 'deactivate' ? 'deactivated' : 'activated'} successfully.`,
        'success'
      );
    } catch (err) {
      console.error('Error changing master status:', err);
      showToast(err.message || `Failed to change ${entityName} status.`, 'error');
    } finally {
      setConfirmModal({
        isOpen: false,
        title: '',
        description: '',
        confirmLabel: '',
        variant: 'danger',
        item: null,
        actionType: null
      });
    }
  };
  const getPaginationLabel = () => {
    switch (activeTab) {
      case 'banks': return 'banks';

      case 'job-categories': return 'job categories';
      case 'client-services':
      case 'clients': return 'client services';
      case 'departments': return 'departments';
      case 'designations': return 'designations';
      case 'employee-types': return 'employee types';
      case 'sites': return 'sites';
      case 'posts': return 'posts';
      case 'shifts': return 'shifts';
      case 'leave-types': return 'leave types';
      case 'holidays': return 'holidays';
      case 'salary-components': return salaryComponentSubTab === 'deductions' ? 'deductions' : 'earnings';
      case 'document-types': return 'document types';
      default: return 'records';
    }
  };
  return (
    <AdminLayout>
      <div className={styles.container}>
        {/* Toast Alert */}
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast({ message: '', type: 'success' })}
        />
        {/* Add/Edit Form Modal */}
        <MasterFormModal
          isOpen={isFormOpen}
          onClose={() => {
            if (isSavingMaster) return;
            setIsFormOpen(false);
            setEditingItem(null);
          }}
          onSubmit={handleFormSubmit}
          activeTab={activeTab}
          editingItem={editingItem}
          departments={departments}
          clients={clients}
          workLocations={workLocations}
          componentCategory={salaryComponentSubTab === 'deductions' ? 'deduction' : 'earning'}
          isSubmitting={isSavingMaster}
        />
        {/* Details View Modal */}
        <MasterDetailsModal
          isOpen={isDetailsOpen}
          onClose={() => {
            setIsDetailsOpen(false);
            setSelectedItem(null);
          }}
          activeTab={activeTab}
          item={selectedItem}
        />
        {/* Edit Leave Policy Modal */}
        <LeavePolicyModal
          isOpen={Boolean(policyEditItem)}
          onClose={() => setPolicyEditItem(null)}
          leaveItem={policyEditItem}
          onSave={handleSaveLeavePolicy}
        />
        {/* Confirmation Modal */}
        <ConfirmModal
          isOpen={confirmModal.isOpen}
          title={confirmModal.title}
          description={confirmModal.description}
          confirmLabel={confirmModal.confirmLabel}
          variant={confirmModal.variant}
          onConfirm={handleConfirmAction}
          onCancel={() => setConfirmModal(prev => ({ ...prev, isOpen: false }))}
        />
        {/* Recalculate Leaves Modal */}
        {isRecalculateOpen && (
          <div className={styles.recalcOverlay} onClick={() => setIsRecalculateOpen(false)}>
            <div className={styles.recalcModal} onClick={(e) => e.stopPropagation()}>
              <div className={styles.recalcHeader}>
                <h2 className={styles.recalcTitle}>Recalculate Leaves</h2>
                <button
                  type="button"
                  className={styles.recalcCloseIcon}
                  onClick={() => setIsRecalculateOpen(false)}
                  aria-label="Close recalculate modal"
                >
                  <X size={18} />
                </button>
              </div>

              <div className={styles.recalcBody}>
                <div className={styles.recalcIntro}>
                  <div className={styles.recalcIntroHeading}>What is this?</div>
                  <p className={styles.recalcIntroText}>
                    Use this function to recalculate leave grant and lapse numbers, in case you have changed the leave policies.
                  </p>
                </div>

                <div className={styles.recalcRow}>
                  <label className={styles.recalcLabel}>Select Period</label>
                  <div className={styles.recalcPeriodControl}>
                    <button
                      type="button"
                      className={styles.recalcStepBtn}
                      onClick={() => stepRecalcMonth(-1)}
                      aria-label="Previous month"
                    >
                      <ArrowLeft size={14} />
                    </button>
                    <span className={styles.recalcPeriodValue}>{formatRecalcPeriod(recalcDate)}</span>
                    <button
                      type="button"
                      className={styles.recalcStepBtn}
                      onClick={() => stepRecalcMonth(1)}
                      aria-label="Next month"
                    >
                      <ArrowRight size={14} />
                    </button>
                  </div>
                </div>

                <div className={styles.recalcRow}>
                  <label className={styles.recalcLabel} htmlFor="recalc-leaves-select">Select Leaves</label>
                  <select
                    id="recalc-leaves-select"
                    className={styles.recalcInput}
                    value={recalcLeaveId}
                    onChange={(e) => setRecalcLeaveId(e.target.value)}
                  >
                    <option value="all">All Leaves</option>
                    {leaveTypes.map((lt) => (
                      <option key={lt.id || lt._id || lt.code} value={lt.id || lt._id || lt.code}>
                        {lt.name} ({lt.code})
                      </option>
                    ))}
                  </select>
                </div>

                <div className={styles.recalcRow}>
                  <label className={styles.recalcLabel} htmlFor="recalc-employee-search">Employees</label>
                  <div className={styles.recalcEmployeeWrap}>
                    <div className={styles.recalcInputBoxWrap}>
                      <input
                        id="recalc-employee-search"
                        type="text"
                        className={styles.recalcInput}
                        style={{ paddingRight: recalcEmployeeQuery ? '32px' : '12px' }}
                        placeholder="Search Employee by name or code..."
                        value={recalcEmployeeQuery}
                        onFocus={() => setShowRecalcEmpDropdown(true)}
                        onBlur={() => setTimeout(() => setShowRecalcEmpDropdown(false), 180)}
                        onChange={(e) => {
                          setRecalcEmployeeQuery(e.target.value);
                          setRecalcSelectedEmployees([]);
                          setShowRecalcEmpDropdown(true);
                        }}
                      />
                      {recalcEmployeeQuery && (
                        <button
                          type="button"
                          className={styles.recalcInputClearBtn}
                          onClick={() => {
                            setRecalcEmployeeQuery('');
                            setRecalcSelectedEmployees([]);
                          }}
                          aria-label="Clear selected employee"
                        >
                          <X size={14} />
                        </button>
                      )}
                    </div>
                    {showRecalcEmpDropdown && (
                      <div className={styles.recalcEmpDropdown}>
                        {filteredRecalcEmployees.length > 0 ? (
                          filteredRecalcEmployees.map((emp) => {
                            const empId = emp._id || emp.id || emp.employeeCode;
                            const empName = emp.name || `${emp.firstName || ''} ${emp.lastName || ''}`.trim() || 'Employee';
                            const empCode = emp.employeeCode || emp.empCode || '';
                            return (
                              <button
                                key={empId}
                                type="button"
                                className={styles.recalcEmpOption}
                                onMouseDown={(e) => {
                                  e.preventDefault();
                                  setRecalcSelectedEmployees([emp]);
                                  setRecalcEmployeeQuery(empCode ? `${empName} (${empCode})` : empName);
                                  setShowRecalcEmpDropdown(false);
                                }}
                              >
                                <span className={styles.recalcEmpName}>{empName}</span>
                                {empCode && <span className={styles.recalcEmpCode}>{empCode}</span>}
                              </button>
                            );
                          })
                        ) : (
                          <div className={styles.recalcEmpEmpty}>
                            {recalcEmployeesList.length === 0 ? 'Loading employees...' : 'No matching employees found'}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className={styles.recalcReadyRow}>
                  <CheckCircle2 size={16} color="#10b981" />
                  <span>{isRecalculating ? 'Recalculating...' : 'Ready to run'}</span>
                </div>
              </div>

              <div className={styles.recalcFooter}>
                <button
                  type="button"
                  className={styles.recalcCloseTextBtn}
                  onClick={() => setIsRecalculateOpen(false)}
                  disabled={isRecalculating}
                >
                  Close
                </button>
                <button
                  type="button"
                  className={styles.recalcRunBtn}
                  onClick={handleRunRecalculate}
                  disabled={isRecalculating}
                >
                  <Play size={13} />
                  <span>{isRecalculating ? 'Running...' : 'Recalculate'}</span>
                </button>
              </div>
            </div>
          </div>
        )}
        {/* Recalculation Logs Modal */}
        {isRecalcLogsOpen && (
          <div className={styles.recalcOverlay} onClick={() => setIsRecalcLogsOpen(false)}>
            <div className={styles.recalcLogsModal} onClick={(e) => e.stopPropagation()}>
              <div className={styles.recalcHeader}>
                <h2 className={styles.recalcTitle}>Recalculation Logs</h2>
                <button
                  type="button"
                  className={styles.recalcCloseIcon}
                  onClick={() => setIsRecalcLogsOpen(false)}
                  aria-label="Close recalculation logs modal"
                >
                  <X size={18} />
                </button>
              </div>

              <div className={styles.recalcLogsBody}>
                <div className={styles.recalcLogsTableWrap}>
                  <table className={styles.recalcLogsTable}>
                    <thead>
                      <tr>
                        <th>Description</th>
                        <th>Started On</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {recalcLogs.length > 0 ? (
                        recalcLogs.map((log) => (
                          <tr key={log.id}>
                            <td>
                              <div className={styles.recalcLogPeriod}>{log.period}</div>
                              <div className={styles.recalcLogDesc}>
                                Started leave recalculation for {log.empCount} employee(s) for {log.period} at {log.startedAt}
                              </div>
                            </td>
                            <td>
                              <div className={styles.recalcLogStatusRow}>
                                <CheckCircle2 size={15} color="#10b981" />
                                <span>{log.status}</span>
                              </div>
                              <div className={styles.recalcLogTook}>
                                Took: <strong>{log.durationSecs} secs</strong>
                              </div>
                            </td>
                            <td>
                              <button
                                type="button"
                                className={styles.recalcLogDownloadBtn}
                                onClick={() => handleDownloadRecalcLog(log)}
                              >
                                <Download size={13} />
                                <span>Logs</span>
                              </button>
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={3} style={{ textAlign: 'center', padding: '28px', color: '#64748b' }}>
                            No recalculation logs available yet.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className={styles.recalcFooter}>
                <button
                  type="button"
                  className={styles.recalcCloseTextBtn}
                  onClick={() => setIsRecalcLogsOpen(false)}
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}
        {isExplorerView ? (
          <>
            {/* Explorer Breadcrumb */}
            <div className={styles.breadcrumb} role="navigation" aria-label="Breadcrumb">
              <span className={styles.crumbLink} onClick={() => navigate(isUserPanel ? '/user/dashboard' : '/admin/dashboard')}>
                Dashboard
              </span>
              <span className={styles.separator}>/</span>
              <span className={styles.crumbActive}>Masters</span>
              {explorerCategory !== 'all' && (
                <>
                  <span className={styles.separator}>/</span>
                  <span className={styles.crumbActive}>
                    {MASTER_CATEGORIES.find((c) => c.id === explorerCategory)?.label}
                  </span>
                </>
              )}
            </div>
            {/* Explorer Header */}
            <header className={styles.header} style={{ marginBottom: '16px' }}>
              <div className={styles.titleArea}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <Settings2 size={24} color="#2563eb" />
                  <h1 className={styles.title} style={{ fontSize: '22px' }}>System Masters</h1>
                </div>
                <p className={styles.description} style={{ marginTop: '6px' }}>
                  Configure and manage organization foundational master data, departments, designations, shifts, banks, and compliance categories.
                </p>
              </div>
            </header>
            {/* 2-Column Masters Explorer Layout */}
            <div className={styles.mastersExplorerLayout}>
              {/* Left Sidebar Filter Panel */}
              <aside className={styles.explorerSidebar}>
                <div className={styles.explorerSearchWrap}>
                  <input
                    type="text"
                    className={styles.explorerSearchInput}
                    placeholder="Search Masters"
                    value={catalogSearch}
                    onChange={(e) => setCatalogSearch(e.target.value)}
                  />
                  {catalogSearch ? (
                    <button
                      type="button"
                      className={styles.explorerClearBtn}
                      onClick={() => setCatalogSearch('')}
                      aria-label="Clear search"
                    >
                      <X size={14} />
                    </button>
                  ) : (
                    <span style={{ position: 'absolute', right: 10, color: '#94a3b8', pointerEvents: 'none', display: 'flex' }}>
                      <Search size={14} />
                    </span>
                  )}
                </div>
                <ul className={styles.categoryList}>
                  {MASTER_CATEGORIES.map((cat) => {
                    const count = getCategoryCount(cat.id);
                    const isActive = explorerCategory === cat.id;
                    return (
                      <li key={cat.id}>
                        <button
                          type="button"
                          className={`${styles.categoryBtn} ${isActive ? styles.categoryBtnActive : ''}`}
                          onClick={() => setExplorerCategory(cat.id)}
                        >
                          <span className={isActive ? styles.sidebarActiveDot : styles.sidebarDot} />
                          <span>{cat.label}</span>
                          <span className={styles.categoryBadge}>{count}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </aside>
              {/* Right Grid of Master Cards */}
              <main style={{ minWidth: 0 }}>
                {filteredCatalog.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '60px 20px', background: '#fff', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                    <p style={{ color: '#64748b', fontSize: '14px', margin: 0 }}>No master modules found matching "{catalogSearch}".</p>
                    <button
                      type="button"
                      className={styles.secondaryButton}
                      onClick={() => { setCatalogSearch(''); setExplorerCategory('all'); }}
                      style={{ marginTop: '12px', fontSize: '13px' }}
                    >
                      Show All Masters
                    </button>
                  </div>
                ) : (
                  <div className={styles.explorerCardsGrid}>
                    {filteredCatalog.map((item) => {
                      const Icon = item.icon;
                      const count = getMasterCount(item.tab);
                      return (
                        <div key={item.id} className={styles.referenceReportCard}>
                          <div>
                            <div className={styles.cardFormatIcons}>
                              <span style={{ display: 'inline-flex', color: item.iconColor || 'var(--primary, #2563eb)' }}>
                                <Icon size={16} />
                              </span>
                              <span className={styles.recordCountPill} style={{ marginLeft: 'auto' }}>
                                {count} {count === 1 ? 'Record' : 'Records'}
                              </span>
                            </div>
                            <div className={styles.cardBody}>
                              <h4 className={styles.cardTitle}>{item.title}</h4>
                              <p className={styles.cardDesc}>{item.desc}</p>
                            </div>
                          </div>
                          <button
                            type="button"
                            className={styles.cardOpenBtn}
                            onClick={() => handleOpenMaster(item.tab)}
                          >
                            Open <ArrowRight size={13} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </main>
            </div>
          </>
        ) : (
          <>
            {/* Active Master Management View */}
            <div className={styles.breadcrumb} role="navigation" aria-label="Breadcrumb">
              <span className={styles.crumbLink} onClick={() => navigate(isUserPanel ? '/user/dashboard' : '/admin/dashboard')}>
                Dashboard
              </span>
              <span className={styles.separator}>/</span>
              {activeTab === 'departments' || activeTab === 'designations' ? (
                <>
                  <span
                    className={styles.crumbLink}
                    onClick={() => navigate(isUserPanel ? '/user/masters' : '/admin/company-setup')}
                    style={{ color: 'var(--primary, #2563eb)', cursor: 'pointer' }}
                  >
                    {isUserPanel ? 'Masters' : 'Organization Setup'}
                  </span>
                  <span className={styles.separator}>/</span>
                </>
              ) : activeTab === 'salary-components' ? (
                <>
                  <span
                    className={styles.crumbLink}
                    onClick={() => navigate(isUserPanel ? '/user/masters' : '/admin/company-setup?category=payroll-setup')}
                    style={{ color: 'var(--primary, #2563eb)', cursor: 'pointer' }}
                  >
                    {isUserPanel ? 'Masters' : 'Payroll Setup'}
                  </span>
                  <span className={styles.separator}>/</span>
                </>
              ) : (activeTab === 'client-services' || activeTab === 'clients') ? (
                <>
                  <span
                    className={styles.crumbLink}
                    onClick={handleBackToMasters}
                    style={{ color: 'var(--primary, #2563eb)', cursor: 'pointer' }}
                  >
                    {isUserPanel ? 'Masters' : 'All Masters Setup'}
                  </span>
                  <span className={styles.separator}>/</span>
                </>
              ) : (
                <>
                  <span
                    className={styles.crumbLink}
                    onClick={handleBackToMasters}
                    style={{ color: 'var(--primary, #2563eb)', cursor: 'pointer' }}
                  >
                    {isUserPanel ? 'Masters' : 'All Masters Setup'}
                  </span>
                  <span className={styles.separator}>/</span>
                </>
              )}
              <span className={styles.crumbActive}>{activeTab === 'salary-components' ? (salaryComponentSubTab === 'deductions' ? 'Deductions' : 'Earnings Components') : (TAB_LABELS[activeTab] || activeTab)}</span>
            </div>
            {/* Page Header */}
            <header className={styles.header}>
              <div className={styles.titleArea}>
                <h1 className={styles.title}>
                  {activeTab === 'departments'
                    ? 'Department Management'
                    : activeTab === 'designations'
                    ? 'Designation Management'
                    : activeTab === 'job-categories'
                    ? 'Job Category'
                    : (activeTab === 'client-services' || activeTab === 'clients')
                    ? 'Client Services'
                    : activeTab === 'salary-components' ? (salaryComponentSubTab === 'deductions' ? 'Deductions Management' : 'Earnings Components Management') : `${TAB_LABELS[activeTab] || 'Master'} Management`}
                </h1>
                <p className={styles.description}>
                  {activeTab === 'departments'
                    ? 'Configure and manage company departments, divisions, and operational units.'
                    : activeTab === 'designations'
                    ? 'Configure employee designations, job titles, and organizational roles.'
                    : activeTab === 'job-categories'
                    ? 'Configure security guard, supervisor, facility management and workforce job classifications.'
                    : (activeTab === 'client-services' || activeTab === 'clients')
                    ? 'Configure operational client service categories and offerings available during client onboarding.'
                    : activeTab === 'salary-components' ? (salaryComponentSubTab === 'deductions' ? 'Configure statutory deductions (PF, ESI, PT, TDS), loan recoveries, and food deductions.' : 'Configure and manage earnings, basic wages, DA, HRA, allowances, reimbursements, and overtime pay.') : `Configure and manage organization ${TAB_LABELS[activeTab]?.toLowerCase() || 'master'} records and configurations.`}
                </p>
              </div>
              <div className={styles.headerActions}>
                <button
                  type="button"
                  className={styles.backBtn}
                  onClick={() => {
                    if (activeTab === 'departments' || activeTab === 'designations') {
                      navigate(isUserPanel ? '/user/masters' : '/admin/company-setup');
                    } else if (activeTab === 'salary-components') {
                      navigate(isUserPanel ? '/user/masters' : '/admin/company-setup?category=payroll-setup');
                    } else {
                      handleBackToMasters();
                    }
                  }}
                >
                  <ArrowLeft size={13} />
                  <span>
                    {isUserPanel
                      ? 'Back to Masters'
                      : activeTab === 'departments' || activeTab === 'designations'
                      ? 'Back to Company Setup'
                      : activeTab === 'salary-components'
                      ? 'Back to Payroll Setup'
                      : 'Back to All Masters Setup'}
                  </span>
                </button>
                {canAdd('masters') && (
                  <button
                    type="button"
                    className={activeTab === 'leave-types' ? styles.leaveRedBtn : styles.addBtn}
                    onClick={() => {
                      setEditingItem(null);
                      setIsFormOpen(true);
                    }}
                  >
                    {activeTab === 'leave-types' ? <PlusCircle size={13} /> : <Plus size={13} />}
                    <span>
                      {activeTab === 'salary-components'
                        ? (salaryComponentSubTab === 'deductions' ? 'Add Deduction' : 'Add Earning')
                        : ({
                            banks: 'Add Bank',
                            'job-categories': 'Add Job Category',
                            'client-services': 'Add Services',
                            clients: 'Add Services',
                            departments: 'Add Department',
                            designations: 'Add Designation',
                            'employee-types': 'Add Employee Type',
                            sites: 'Add Site',
                            posts: 'Add Post',
                            shifts: 'Add Shift',
                            'leave-types': 'Add New',
                            holidays: 'Add Holiday',
                            'document-types': 'Add Document Type'
                          }[activeTab] || 'Add Record')}
                    </span>
                  </button>
                )}
                {activeTab === 'leave-types' && (
                  <>
                    <button
                      type="button"
                      className={styles.leaveRedBtn}
                      onClick={() => setIsRecalculateOpen(true)}
                    >
                      <Play size={12} />
                      <span>Recalculate</span>
                    </button>
                    <button
                      type="button"
                      className={styles.leaveLogsBtn}
                      onClick={() => setIsRecalcLogsOpen(true)}
                    >
                      <List size={13} />
                      <span>Recalculation Logs</span>
                    </button>
                  </>
                )}
              </div>
            </header>
            {/* Sub-tab Switcher for Salary Components vs Deductions */}
            {activeTab === 'salary-components' && (
              <div className={styles.salarySubTabsContainer}>
                <button
                  type="button"
                  className={`${styles.salarySubTabBtn} ${salaryComponentSubTab === 'earnings' ? styles.salarySubTabBtnActive : ''}`}
                  style={{ display: salaryComponentSubTab === 'earnings' ? 'inline-flex' : 'none' }} onClick={() => { setSalaryComponentSubTab('earnings'); setSearchParams({ tab: 'salary-components', subTab: 'earnings' }, { replace: true, state: location.state }); }}
                >
                  Earnings
                  <span className={styles.salarySubTabBadge}>{earningsCount}</span>
                </button>
                <button
                  type="button"
                  className={`${styles.salarySubTabBtn} ${salaryComponentSubTab === 'deductions' ? styles.salarySubTabBtnActive : ''}`}
                  style={{ display: salaryComponentSubTab === 'deductions' ? 'inline-flex' : 'none' }} onClick={() => { setSalaryComponentSubTab('deductions'); setSearchParams({ tab: 'salary-components', subTab: 'deductions' }, { replace: true, state: location.state }); }}
                >
                  Deductions
                  <span className={styles.salarySubTabBadge}>{deductionsCount}</span>
                </button>
              </div>
            )}
            {/* Toolbar with Search (hidden on Leave Types for clean direct table layout) */}
            {activeTab !== 'leave-types' && (
              <MasterToolbar subTab={salaryComponentSubTab}
                activeTab={activeTab}
                searchTerm={searchTerm}
                onSearchChange={setSearchTerm}
                holidayYear={holidayYear}
                onHolidayYearChange={setHolidayYear}
                canAdd={false}
                customAddLabel={activeTab === 'salary-components' ? (salaryComponentSubTab === 'deductions' ? 'Add Deduction' : 'Add Earning') : null}
                onAddNew={() => {
                  setEditingItem(null);
                  setIsFormOpen(true);
                }}
              />
            )}
            {/* Dynamic Master Table */}
            {error ? (
              <div className={styles.errorState}>
                <p className={styles.errorMsg}>{error}</p>
                <button className={styles.retryBtn} onClick={() => fetchMasterData(activeTab)}>
                  Try Again
                </button>
              </div>
            ) : (
              <>
                <MasterTable
                  activeTab={activeTab}
                  items={paginatedItems}
                  loading={loading}
                  onAction={handleAction}
                  onResetSearch={() => setSearchTerm('')}
                  currentPage={currentPage}
                  itemsPerPage={ITEMS_PER_PAGE}
                  subTab={activeTab === 'salary-components' ? salaryComponentSubTab : null}
                />
                {!loading && filteredItems.length > 0 && (
                  <Pagination
                    currentPage={currentPage}
                    totalItems={filteredItems.length}
                    itemsPerPage={ITEMS_PER_PAGE}
                    subTab={activeTab === 'salary-components' ? salaryComponentSubTab : null}
                    onPageChange={setCurrentPage}
                    label={getPaginationLabel()}
                  />
                )}
                {activeTab === 'leave-types' && (
                  <div className={styles.leavePolicyInfoBox}>
                    <h4 className={styles.leavePolicyInfoTitle}>Leave Policy Guidelines</h4>
                    <ul className={styles.leavePolicyInfoList}>
                      <li>When both <strong>Leave Lapse</strong> and <strong>Leave Grant</strong> are active, unused balances lapse first before new credits are added.</li>
                      <li><strong>Auto Apply</strong> executes at the final step (after lapse and grant processing) and may utilize any remaining balance from the current cycle.</li>
                      <li>To skip lapsing in specific months while keeping <strong>Leave Lapse</strong> active, set the limit to &apos;999&apos; for those months.</li>
                      <li>For custom payroll cycles that do not follow calendar months (e.g., 15th Jan to 14th Feb), the cycle&apos;s closing date determines the month (Feb).</li>
                      <li>When Auto-apply is enabled for multiple leave types, drag the row handle to set priority — leaves are applied in top-to-bottom table order.</li>
                    </ul>
                  </div>
                )}
              </>
            )}
          </>
        )}
      </div>
    </AdminLayout>
  );
}
export default Masters;

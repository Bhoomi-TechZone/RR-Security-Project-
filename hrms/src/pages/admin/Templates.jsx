import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate, useSearchParams, useLocation } from 'react-router-dom';
import { 
  FileText, DollarSign, Award, HeartHandshake, FileCheck, 
  Mail, Save, RotateCcw, Eye, Plus, Search, Edit2, Copy, 
  Trash2, ArrowRight, ArrowLeft, Check, X, Shield, Sparkles, SlidersHorizontal,
  Printer, Download, Building2, UserCheck, Layers, Info, User, UserPlus, ChevronDown
} from 'lucide-react';
import styles from './Templates.module.css';

import AdminLayout from '../../components/layout/AdminLayout';
import StatusBadge from '../../components/common/StatusBadge';
import Dropdown from '../../components/common/Dropdown';
import Toast from '../../components/common/Toast';
import ConfirmModal from '../../components/common/ConfirmModal';
import { useCompany } from '../../context/CompanyContext';
import { usePermissions } from '../../context/PermissionContext';
import letterService from '../../services/letterService';

// Reusing existing SalarySlipPreview component
import SalarySlipPreview from '../../components/payroll/SalarySlipPreview';
import { generateSalarySlipPdf } from '../../utils/salarySlipPdfUtil';
import { generateLetterPdf } from '../../utils/letterPdfUtil';

// Centralized Placeholders & Initial Mock Data
import { 
  TEMPLATE_PLACEHOLDERS, 
  mockSalarySlipConfig, 
  mockAppointmentLetterConfig, 
  mockJoiningLetterConfig, 
  mockExperienceLetterConfig, 
  mockFullFinalLetterConfig, 
  mockEmailTemplates, 
  EMAIL_CATEGORIES 
} from '../../data/templatesData';

const TABS = [
  { id: 'overview', label: 'Overview', icon: SlidersHorizontal },
  { id: 'salary-slip', label: 'Salary Slip', icon: DollarSign },
  { id: 'appointment-letter', label: 'Appointment Letter', icon: FileCheck },
  { id: 'joining-letter', label: 'Joining Letter', icon: UserCheck },
  { id: 'experience-letter', label: 'Experience Letter', icon: Award },
  { id: 'full-final-letter', label: 'Full & Final Letter', icon: HeartHandshake },
  { id: 'email', label: 'Email Templates', icon: Mail }
];

const TEMPLATE_CATEGORIES = [
  { id: 'all', label: 'Template Setup' }
];

const TAB_TITLES = {
  'salary-slip': 'Salary Slip Template',
  'appointment-letter': 'Appointment Letter',
  'joining-letter': 'Joining Letter',
  'experience-letter': 'Experience Letter',
  'full-final-letter': 'Full & Final Letter',
  'email': 'Email Templates'
};

// Smart address formatting to avoid duplicating city, state, or pinCode if address already contains them
function formatCompanyAddress(company, defaultAddress = 'Plot 45, Sector 18, Gurugram, Haryana - 122008') {
  const rawAddr = (company?.address || '').trim();
  const city = (company?.city || '').trim();
  const state = (company?.state || '').trim();
  const pinCode = (company?.pinCode || '').trim();

  let formatted = rawAddr;
  if (!formatted) {
    formatted = [city, state, pinCode].filter(Boolean).join(', ');
  } else {
    const lower = rawAddr.toLowerCase();
    if (city && !lower.includes(city.toLowerCase())) {
      formatted += `, ${city}`;
    }
    if (state && !lower.includes(state.toLowerCase())) {
      formatted += `, ${state}`;
    }
    if (pinCode && !formatted.includes(pinCode)) {
      formatted += ` - ${pinCode}`;
    }
  }
  return formatted || defaultAddress;
}

// Helper to replace template placeholders dynamically as per active company & dynamic template variables
function renderPlaceholders(content, activeCompany = null, variables = {}) {
  if (!content) return '';
  let rendered = content;

  const compName = activeCompany?.name || 'RR Security & Facilities';
  const compAddress = formatCompanyAddress(activeCompany);
  const compEmail = activeCompany?.email || 'admin@rrsecurity.com';
  const compPhone = activeCompany?.phone || '+91 9876543210';
  const compGstin = activeCompany?.gstin || '';
  const compPan = activeCompany?.pan || '';
  const currentDate = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });

  // Baseline standard values map
  const dynamicValues = {
    '{{companyName}}': compName,
    '{{companyAddress}}': compAddress,
    '{{companyEmail}}': compEmail,
    '{{companyPhone}}': compPhone,
    '{{companyGstin}}': compGstin,
    '{{companyPan}}': compPan,
    '{{currentDate}}': currentDate,
    '{{employeeName}}': 'Rahul Kumar',
    '{{employeeCode}}': 'RR-1042',
    '{{designation}}': 'Security Officer',
    '{{department}}': 'Security Operations',
    '{{location}}': 'DLF Cyber City, Tower B, Gurugram',
    '{{reportingManager}}': 'Vikram Singh (Head of Operations)',
    '{{joiningDate}}': '15 Jan 2024',
    '{{lastWorkingDate}}': '31 Aug 2026',
    '{{salary}}': '₹28,500',
    '{{ctc}}': '₹3,42,000',
    '{{probationPeriod}}': '6 Months',
    '{{noticePeriod}}': '30 Days',
    '{{workingHours}}': '9:00 AM - 6:00 PM (Rotational Shift)',
    '{{signatoryName}}': activeCompany?.signatoryName || 'Amitabh Sharma',
    '{{signatoryDesignation}}': activeCompany?.signatoryDesignation || 'Director - Human Resources',
    '{{amount}}': '₹4,250',
    '{{settlementAmount}}': '₹34,800',
    '{{leaveType}}': 'Earned Leave (EL)',
    '{{leaveFrom}}': '10 Sep 2026',
    '{{leaveTo}}': '12 Sep 2026'
  };

  // If variables object provided, overlay every key-value into dynamicValues
  if (variables && typeof variables === 'object') {
    Object.entries(variables).forEach(([k, v]) => {
      if (v !== undefined && v !== null && String(v).trim() !== '') {
        const token = k.startsWith('{{') && k.endsWith('}}') ? k : `{{${k}}}`;
        dynamicValues[token] = String(v);
      }
    });
  }

  // Pre-seed from TEMPLATE_PLACEHOLDERS samples if anything undefined
  TEMPLATE_PLACEHOLDERS.forEach(item => {
    if (dynamicValues[item.key] === undefined) {
      dynamicValues[item.key] = item.sample;
    }
  });

  // Replace all occurrences in content
  Object.entries(dynamicValues).forEach(([token, val]) => {
    if (token) {
      rendered = rendered.replaceAll(token, val);
    }
  });

  return rendered;
}

// Sample slip data for Salary Slip Preview
const SAMPLE_PREVIEW_SLIP = {
  slipNumber: 'SLIP-AUG-2026-001',
  salaryMonth: 'August 2026',
  employeeName: 'Rahul Kumar',
  employeeId: 'EMP001',
  designation: 'Security Officer',
  department: 'Security Operations',
  clientName: 'DLF Cyber City, Tower B',
  bankDetails: {
    bank: 'State Bank of India',
    accountNumber: 'XXXX XXXX 4521'
  },
  uan: '100904582194',
  workingDays: 31,
  presentDays: 26,
  leaveDays: 3,
  absentDays: 2,
  paidDays: 29,
  earnings: {
    basicSalary: 20000,
    hra: 8000,
    transportAllowance: 2000,
    otherAllowance: 2000,
    overtime: 4500,
    grossSalary: 36500
  },
  deductions: {
    pf: 2400,
    esi: 550,
    advanceAdjustment: 1000,
    otherDeduction: 250,
    totalDeductions: 4200
  },
  netSalary: 32300
};

function Templates() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const isFromOrgSettings = location.state?.fromOrganisationSettings === true;

  const { companies, activeCompany, switchCompany, updateCompanyProfile } = useCompany();
  const { canAdd, canEdit, canDelete } = usePermissions();
  const allowAddTpl = canAdd('templates');
  const allowEditTpl = canEdit('templates');
  const allowDeleteTpl = canDelete('templates');
  const activeCompId = activeCompany?.companyId || activeCompany?.id || 'RRS8392014SEC';
  const activeCompName = activeCompany?.name || 'RR Security & Facilities';
  const activeCompAddress = formatCompanyAddress(activeCompany);
  const activeCompEmail = activeCompany?.email || 'admin@rrsecurity.com';
  const activeCompPhone = activeCompany?.phone || '+91 9876543210';
  const activeCompGstin = activeCompany?.gstin || '';
  const activeCompPan = activeCompany?.pan || '';
  const activeCompLogo =
    activeCompany?.logo ||
    (typeof window !== 'undefined'
      ? (activeCompany?.companyId ? localStorage.getItem(`novaspark_company_logo_${activeCompany.companyId}`) : null) ||
        (activeCompany?.id ? localStorage.getItem(`novaspark_company_logo_${activeCompany.id}`) : null) ||
        localStorage.getItem(`novaspark_company_logo_${activeCompId}`) ||
        (activeCompany?.isDefault ? localStorage.getItem('novaspark_company_logo_preview') : null)
      : null) ||
    null;
  const activeCompInitials = (activeCompName.split(' ').map(w => w[0]).join('').substring(0, 3) || 'RRS').toUpperCase();

  // Default Initial Template Variables
  const defaultInitialVariables = useMemo(() => {
    const vars = {};
    TEMPLATE_PLACEHOLDERS.forEach(p => {
      vars[p.key] = p.sample;
    });
    if (activeCompName) vars['{{companyName}}'] = activeCompName;
    if (activeCompAddress) vars['{{companyAddress}}'] = activeCompAddress;
    if (activeCompEmail) vars['{{companyEmail}}'] = activeCompEmail;
    if (activeCompPhone) vars['{{companyPhone}}'] = activeCompPhone;
    if (activeCompGstin) vars['{{companyGstin}}'] = activeCompGstin;
    if (activeCompPan) vars['{{companyPan}}'] = activeCompPan;
    vars['{{currentDate}}'] = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    return vars;
  }, [activeCompName, activeCompAddress, activeCompEmail, activeCompPhone, activeCompGstin, activeCompPan]);

  // Dynamic Template Variables State
  const [templateVariables, setTemplateVariables] = useState(() => {
    const saved = localStorage.getItem('novaspark_template_variables');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) {
        console.warn('Error parsing template variables:', e);
      }
    }
    const initial = {};
    TEMPLATE_PLACEHOLDERS.forEach(p => {
      initial[p.key] = p.sample;
    });
    initial['{{currentDate}}'] = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    return initial;
  });

  // Backward compatible candidateData object
  const candidateData = useMemo(() => ({
    employeeName: templateVariables['{{employeeName}}'] || 'Rahul Kumar',
    employeeCode: templateVariables['{{employeeCode}}'] || 'RR-1042',
    designation: templateVariables['{{designation}}'] || 'Security Officer',
    department: templateVariables['{{department}}'] || 'Security Operations',
    location: templateVariables['{{location}}'] || 'DLF Cyber City, Tower B, Gurugram',
    reportingManager: templateVariables['{{reportingManager}}'] || 'Vikram Singh (Head of Operations)',
    joiningDate: templateVariables['{{joiningDate}}'] || '15 Jan 2024',
    lastWorkingDate: templateVariables['{{lastWorkingDate}}'] || '31 Aug 2026',
    salary: templateVariables['{{salary}}'] || '₹28,500',
    ctc: templateVariables['{{ctc}}'] || '₹3,42,000',
    probationPeriod: templateVariables['{{probationPeriod}}'] || '6 Months',
    noticePeriod: templateVariables['{{noticePeriod}}'] || '30 Days',
    workingHours: templateVariables['{{workingHours}}'] || '9:00 AM - 6:00 PM (Rotational Shift)',
    signatoryName: templateVariables['{{signatoryName}}'] || 'Amitabh Sharma',
    signatoryDesignation: templateVariables['{{signatoryDesignation}}'] || 'Director - Human Resources'
  }), [templateVariables]);

  // Update variable value and persist
  const updateVariable = (key, val) => {
    setTemplateVariables(prev => {
      const next = { ...prev, [key]: val };
      localStorage.setItem('novaspark_template_variables', JSON.stringify(next));
      return next;
    });
  };

  // Reset variables to defaults
  const resetVariablesToDefault = () => {
    setTemplateVariables(defaultInitialVariables);
    localStorage.setItem('novaspark_template_variables', JSON.stringify(defaultInitialVariables));
    showToast('All template variables reset to default values.', 'info');
  };

  // Custom User-Defined Variables Management
  const [customVariables, setCustomVariables] = useState(() => {
    const saved = localStorage.getItem('novaspark_custom_placeholders');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) {}
    }
    return [];
  });

  const [newVarName, setNewVarName] = useState('');
  const [newVarValue, setNewVarValue] = useState('');

  const handleAddCustomVariable = (e) => {
    e.preventDefault();
    if (!newVarName.trim()) {
      showToast('Please enter a variable placeholder name.', 'error');
      return;
    }

    let cleanKey = newVarName.trim();
    if (!cleanKey.startsWith('{{')) cleanKey = `{{${cleanKey}`;
    if (!cleanKey.endsWith('}}')) cleanKey = `${cleanKey}}}`;

    const rawName = cleanKey.slice(2, -2);
    const label = rawName.replace(/([A-Z])/g, ' $1').replace(/^./, str => str.toUpperCase()).trim();

    const newPlaceholder = {
      key: cleanKey,
      label,
      sample: newVarValue.trim() || 'Custom Value',
      category: 'Custom',
      isCustom: true
    };

    const nextCustom = [...customVariables.filter(v => v.key !== cleanKey), newPlaceholder];
    setCustomVariables(nextCustom);
    localStorage.setItem('novaspark_custom_placeholders', JSON.stringify(nextCustom));

    updateVariable(cleanKey, newVarValue.trim() || 'Custom Value');
    setNewVarName('');
    setNewVarValue('');
    showToast(`Added custom variable ${cleanKey}!`);
  };

  const handleDeleteCustomVariable = (keyToDelete) => {
    const nextCustom = customVariables.filter(v => v.key !== keyToDelete);
    setCustomVariables(nextCustom);
    localStorage.setItem('novaspark_custom_placeholders', JSON.stringify(nextCustom));

    setTemplateVariables(prev => {
      const next = { ...prev };
      delete next[keyToDelete];
      localStorage.setItem('novaspark_template_variables', JSON.stringify(next));
      return next;
    });
    showToast(`Removed variable ${keyToDelete}`, 'info');
  };

  // Combined placeholders: standard + custom
  const allPlaceholders = useMemo(() => {
    return [...TEMPLATE_PLACEHOLDERS, ...customVariables];
  }, [customVariables]);

  // Variables Filter & Search State
  const [selectedVarCategory, setSelectedVarCategory] = useState('All');
  const [varSearchQuery, setVarSearchQuery] = useState('');
  const [showVariablesPanel, setShowVariablesPanel] = useState(false);

  // Backward compatibility alias for showCandidateCustomizer
  const showCandidateCustomizer = showVariablesPanel;
  const setShowCandidateCustomizer = setShowVariablesPanel;

  const filteredVariables = useMemo(() => {
    return allPlaceholders.filter(p => {
      const matchesCat = selectedVarCategory === 'All' || p.category === selectedVarCategory;
      const query = varSearchQuery.toLowerCase().trim();
      const currentVal = (templateVariables[p.key] !== undefined ? templateVariables[p.key] : p.sample) || '';
      const matchesSearch = !query ||
        p.label.toLowerCase().includes(query) ||
        p.key.toLowerCase().includes(query) ||
        currentVal.toLowerCase().includes(query);
      return matchesCat && matchesSearch;
    });
  }, [allPlaceholders, selectedVarCategory, varSearchQuery, templateVariables]);

  const varCategories = useMemo(() => {
    const cats = ['All', 'Employee', 'Job', 'Dates', 'Compensation', 'Terms', 'Company', 'Signatory', 'Leave'];
    if (customVariables.length > 0) cats.push('Custom');
    return cats;
  }, [customVariables]);

  // Dynamic Template Variables Customizer Panel
  const renderVariablesCustomizer = () => {
    if (!showVariablesPanel) return null;
    return (
      <div className={styles.variablesCustomizerPanel}>
        {/* Header */}
        <div className={styles.variablesHeader}>
          <div className={styles.variablesTitleWrap}>
            <div className={styles.variablesTitle}>
              <SlidersHorizontal size={15} color="#4f46e5" />
              <span>Dynamic Template Variables</span>
              <span style={{ fontSize: '11px', color: '#4f46e5', background: '#eef2ff', padding: '1px 8px', borderRadius: '12px', fontWeight: 700 }}>
                {allPlaceholders.length} Variables
              </span>
            </div>
            <div className={styles.variablesSubtitle}>
              Set dynamic variable values below. Any variable used in the letter will render with these values in real-time.
            </div>
          </div>
          <div className={styles.variablesHeaderActions}>
            <button
              type="button"
              className={styles.btnSecondary}
              style={{ padding: '4px 10px', fontSize: '11.5px', display: 'flex', alignItems: 'center', gap: '5px' }}
              onClick={resetVariablesToDefault}
              title="Reset all variable values to defaults"
            >
              <RotateCcw size={12} />
              <span>Reset Values</span>
            </button>
            <button
              type="button"
              className={styles.btnSecondary}
              style={{ padding: '4px 10px', fontSize: '11.5px' }}
              onClick={() => setShowVariablesPanel(false)}
            >
              Hide
            </button>
          </div>
        </div>

        {/* Filter and Search Bar */}
        <div className={styles.variablesFilterBar}>
          <div className={styles.categoryPills}>
            {varCategories.map(cat => (
              <button
                key={cat}
                type="button"
                className={`${styles.categoryPill} ${selectedVarCategory === cat ? styles.categoryPillActive : ''}`}
                onClick={() => setSelectedVarCategory(cat)}
              >
                {cat}
              </button>
            ))}
          </div>
          <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
            <Search size={12} color="#94a3b8" style={{ position: 'absolute', left: '8px' }} />
            <input
              type="text"
              className={styles.varSearchInput}
              style={{ paddingLeft: '26px' }}
              placeholder="Search variable or value..."
              value={varSearchQuery}
              onChange={(e) => setVarSearchQuery(e.target.value)}
            />
          </div>
        </div>

        {/* Dynamic Variables Grid */}
        <div className={styles.variablesGrid}>
          {filteredVariables.map((item) => {
            const currentVal = templateVariables[item.key] !== undefined ? templateVariables[item.key] : item.sample;
            return (
              <div key={item.key} className={styles.variableCard}>
                <div className={styles.variableLabelRow}>
                  <label className={styles.variableLabel} title={item.label}>
                    {item.label}
                  </label>
                  <span
                    className={styles.variableTokenBadge}
                    title="Click to copy placeholder token"
                    onClick={() => {
                      navigator.clipboard?.writeText(item.key);
                      showToast(`Copied ${item.key} to clipboard!`);
                    }}
                    style={{ cursor: 'pointer' }}
                  >
                    {item.key}
                  </span>
                </div>
                <div className={styles.variableInputWrap}>
                  <input
                    type="text"
                    className={styles.variableInput}
                    value={currentVal}
                    placeholder={`Enter ${item.label.toLowerCase()}...`}
                    onChange={(e) => updateVariable(item.key, e.target.value)}
                  />
                  {item.isCustom && (
                    <button
                      type="button"
                      className={styles.varDeleteBtn}
                      title="Delete custom variable"
                      onClick={() => handleDeleteCustomVariable(item.key)}
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Add Custom Variable Form */}
        <form onSubmit={handleAddCustomVariable} className={styles.addVariableRow}>
          <span style={{ fontSize: '11.5px', fontWeight: 600, color: '#334155', display: 'flex', alignItems: 'center', gap: '5px' }}>
            <Plus size={13} color="#4f46e5" /> Add Custom Variable:
          </span>
          <input
            type="text"
            className={styles.addVarInput}
            placeholder="Placeholder e.g. {{siteIncharge}}"
            value={newVarName}
            onChange={(e) => setNewVarName(e.target.value)}
          />
          <input
            type="text"
            className={styles.addVarInput}
            placeholder="Value e.g. Inspector Rajesh Verma"
            value={newVarValue}
            onChange={(e) => setNewVarValue(e.target.value)}
          />
          <button
            type="submit"
            className={styles.btnPrimary}
            style={{ padding: '5px 12px', fontSize: '11.5px' }}
          >
            Add Variable
          </button>
        </form>
      </div>
    );
  };

  // Backward compatible alias
  const renderCandidateCustomizer = renderVariablesCustomizer;

  // Active Tab from query param or default 'overview'
  const initialTab = searchParams.get('tab') || 'overview';
  const [activeTab, setActiveTab] = useState(initialTab);

  // Sync tab with URL
  useEffect(() => {
    const tabParam = searchParams.get('tab');
    if (tabParam && TABS.some(t => t.id === tabParam)) {
      setActiveTab(tabParam);
    } else if (!tabParam) {
      setActiveTab('overview');
    }
  }, [searchParams]);

  const handleTabChange = (newTab) => {
    setActiveTab(newTab);
    setSearchParams(newTab === 'overview' ? {} : { tab: newTab }, { state: location.state });
  };

  // --- STATE FOR TEMPLATES ---
  // 1. Salary Slip
  const [salarySlipConfig, setSalarySlipConfig] = useState(() => {
    const saved = localStorage.getItem('novaspark_template_salary_slip');
    return saved ? JSON.parse(saved) : mockSalarySlipConfig;
  });
  const [isSalarySlipModalOpen, setIsSalarySlipModalOpen] = useState(false);

  // 2. Appointment Letter
  const [appointmentConfig, setAppointmentConfig] = useState(() => {
    const saved = localStorage.getItem('novaspark_template_appointment');
    return saved ? JSON.parse(saved) : mockAppointmentLetterConfig;
  });

  // 3. Joining Letter
  const [joiningConfig, setJoiningConfig] = useState(() => {
    const saved = localStorage.getItem('novaspark_template_joining');
    return saved ? JSON.parse(saved) : mockJoiningLetterConfig;
  });

  // 4. Experience Letter
  const [experienceConfig, setExperienceConfig] = useState(() => {
    const saved = localStorage.getItem('novaspark_template_experience');
    return saved ? JSON.parse(saved) : mockExperienceLetterConfig;
  });

  // 5. Full & Final Letter
  const [fullFinalConfig, setFullFinalConfig] = useState(() => {
    const saved = localStorage.getItem('novaspark_template_full_final');
    return saved ? JSON.parse(saved) : mockFullFinalLetterConfig;
  });

  // 6. Email Templates
  const [emailTemplates, setEmailTemplates] = useState(() => {
    const saved = localStorage.getItem('novaspark_email_templates');
    return saved ? JSON.parse(saved) : mockEmailTemplates;
  });

  // 7. Custom Letter Templates (shared with LetterManagement)
  const customTemplatesKey = `novaspark_custom_letter_templates_${activeCompId}`;
  const [customTemplates, setCustomTemplates] = useState(() => {
    try {
      const saved = localStorage.getItem(`novaspark_custom_letter_templates_${activeCompId}`);
      if (saved) {
        const parsed = JSON.parse(saved);
        return Array.isArray(parsed) ? parsed : [];
      }
    } catch {}
    return [];
  });

  useEffect(() => {
    try {
      const saved = localStorage.getItem(customTemplatesKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        setCustomTemplates(Array.isArray(parsed) ? parsed : []);
      } else {
        setCustomTemplates([]);
      }
    } catch {
      setCustomTemplates([]);
    }
  }, [customTemplatesKey]);

  const activeCustomTemplate = useMemo(
    () => customTemplates.find((t) => t.id === activeTab) || null,
    [customTemplates, activeTab]
  );

  const [customEditorConfig, setCustomEditorConfig] = useState(null);
  useEffect(() => {
    if (activeCustomTemplate) {
      setCustomEditorConfig({ ...activeCustomTemplate });
    } else {
      setCustomEditorConfig(null);
    }
  }, [activeCustomTemplate]);

  const [isAddCustomModalOpen, setIsAddCustomModalOpen] = useState(false);
  const [newCustomForm, setNewCustomForm] = useState({
    templateName: '',
    headerTitle: '',
    code: '',
    subject: 'Official Letter - {{employeeName}}',
    content: `Date: {{currentDate}}\n\nTo,\n{{employeeName}} ({{employeeCode}})\n{{designation}}, {{department}}\n{{location}}\n\nSubject: Official Communication\n\nDear {{employeeName}},\n\nThis is to formally inform you regarding...\n\nSincerely,\n{{signatoryName}}\n{{signatoryDesignation}}`,
    status: 'Active'
  });

  // 2-Column Explorer Catalog for Template Setup
  const isExplorerView = !searchParams.get('tab') || searchParams.get('tab') === 'overview';
  const [catalogSearch, setCatalogSearch] = useState('');
  const [explorerCategory, setExplorerCategory] = useState('all');

  const allTemplatesCatalog = useMemo(() => [
    {
      id: 'salary-slip',
      tab: 'salary-slip',
      title: 'Salary Slip Template',
      desc: 'Configure visible ledger sections, company header branding, attendance matrix and signatory notes on employee payslips.',
      icon: DollarSign,
      iconColor: '#2563eb',
      badge: 'Payslip',
      statusColor: '#059669',
      statusBg: '#ecfdf5',
      statusBorder: '#a7f3d0',
      pillText: salarySlipConfig.isDefault ? 'Default Template' : (salarySlipConfig.status || 'Active')
    },
    {
      id: 'appointment-letter',
      tab: 'appointment-letter',
      title: 'Appointment Letter',
      desc: 'Standardized formal offer and appointment terms with dynamic salary breakdown, CTC placeholders & probation clauses.',
      icon: FileCheck,
      iconColor: '#059669',
      badge: 'Appointment',
      statusColor: '#059669',
      statusBg: '#ecfdf5',
      statusBorder: '#a7f3d0',
      pillText: appointmentConfig.status || 'Active'
    },
    {
      id: 'joining-letter',
      tab: 'joining-letter',
      title: 'Joining Letter',
      desc: 'Official joining confirmation, branch/site deployment instructions and reporting officer assignment.',
      icon: UserCheck,
      iconColor: '#0284c7',
      badge: 'Onboarding',
      statusColor: '#059669',
      statusBg: '#ecfdf5',
      statusBorder: '#a7f3d0',
      pillText: joiningConfig.status || 'Active'
    },
    {
      id: 'experience-letter',
      tab: 'experience-letter',
      title: 'Experience Letter',
      desc: 'Service tenure certificate, conduct statement and relieving acknowledgment issued upon exit.',
      icon: Award,
      iconColor: '#d97706',
      badge: 'Experience',
      statusColor: '#059669',
      statusBg: '#ecfdf5',
      statusBorder: '#a7f3d0',
      pillText: experienceConfig.status || 'Active'
    },
    {
      id: 'full-final-letter',
      tab: 'full-final-letter',
      title: 'Full & Final Letter',
      desc: 'F&F settlement voucher statement, leave encashment, asset clearance declaration and final payout breakdown.',
      icon: HeartHandshake,
      iconColor: '#7c3aed',
      badge: 'Exit Settlement',
      statusColor: '#059669',
      statusBg: '#ecfdf5',
      statusBorder: '#a7f3d0',
      pillText: fullFinalConfig.status || 'Active'
    },
    ...customTemplates.map((tpl) => ({
      id: tpl.id,
      tab: tpl.id,
      title: tpl.templateName,
      desc: `New letter template (${tpl.headerTitle || tpl.templateName}) with dynamic employee placeholders.`,
      icon: FileText,
      iconColor: '#4f46e5',
      badge: 'New Template',
      statusColor: tpl.status === 'Inactive' ? '#64748b' : '#059669',
      statusBg: tpl.status === 'Inactive' ? '#f1f5f9' : '#ecfdf5',
      statusBorder: tpl.status === 'Inactive' ? '#cbd5e1' : '#a7f3d0',
      pillText: tpl.status || 'Active'
    })),
    {
      id: 'email',
      tab: 'email',
      title: 'Email Templates',
      desc: 'Automated transactional emails for onboarding, leave approvals, salary slips, overtime and password resets.',
      icon: Mail,
      iconColor: '#e11d48',
      badge: 'Communications',
      statusColor: '#0284c7',
      statusBg: '#f0f9ff',
      statusBorder: '#bae6fd',
      pillText: `${emailTemplates.length} Templates`
    }
  ], [salarySlipConfig, appointmentConfig, joiningConfig, experienceConfig, fullFinalConfig, emailTemplates, customTemplates]);

  const getCategoryCount = (catId) => {
    if (catId === 'all') return 6 + customTemplates.length;
    if (catId === 'email') return emailTemplates.length || 1;
    return 1;
  };

  const filteredCatalog = useMemo(() => {
    return allTemplatesCatalog.filter((item) => {
      const matchesCategory =
        explorerCategory === 'all' || item.id === explorerCategory;
      const q = catalogSearch.trim().toLowerCase();
      const matchesSearch =
        !q ||
        item.title.toLowerCase().includes(q) ||
        item.desc.toLowerCase().includes(q) ||
        item.badge?.toLowerCase().includes(q);
      return matchesCategory && matchesSearch;
    });
  }, [allTemplatesCatalog, explorerCategory, catalogSearch]);

  const handleOpenTemplate = (tabKey) => {
    handleTabChange(tabKey);
  };

  const handleBackToTemplates = () => {
    navigate('/admin/company-setup?category=template-setup');
  };

  // Email Templates Search & Filters
  const [emailSearch, setEmailSearch] = useState('');
  const [emailCategory, setEmailCategory] = useState('All Categories');
  const [emailStatusFilter, setEmailStatusFilter] = useState('All');

  // Email Template Edit Modal / Drawer
  const [editingEmailTemplate, setEditingEmailTemplate] = useState(null); // null when closed
  const [previewingEmailTemplate, setPreviewingEmailTemplate] = useState(null); // null when closed

  // Active Textarea Reference for placeholder insertions
  const letterTextareaRef = useRef(null);
  const emailBodyRef = useRef(null);

  // Toast State
  const [toast, setToast] = useState({ show: false, message: '', type: 'success' });
  const showToast = (message, type = 'success') => {
    setToast({ show: true, message, type });
  };

  // Reset / Action Confirmation Modal State
  const [confirmModal, setConfirmModal] = useState({
    isOpen: false,
    title: '',
    message: '',
    onConfirm: () => {}
  });

  // Hydrate saved templates from database
  useEffect(() => {
    let isMounted = true;
    const fetchSavedTemplates = async () => {
      try {
        const tpls = await letterService.getLetterTemplates(activeCompId);
        if (!isMounted || !tpls) return;

        if (tpls['appointment-letter']) {
          const appt = tpls['appointment-letter'];
          setAppointmentConfig(prev => {
            const next = {
              ...prev,
              templateName: appt.templateName || prev.templateName,
              headerTitle: appt.headerTitle || prev.headerTitle,
              subject: appt.subject || prev.subject,
              content: appt.content || prev.content,
              status: appt.status || prev.status
            };
            localStorage.setItem('novaspark_template_appointment', JSON.stringify(next));
            return next;
          });
        }
        if (tpls['joining-letter']) {
          const join = tpls['joining-letter'];
          setJoiningConfig(prev => {
            const next = {
              ...prev,
              templateName: join.templateName || prev.templateName,
              headerTitle: join.headerTitle || prev.headerTitle,
              subject: join.subject || prev.subject,
              content: join.content || prev.content,
              status: join.status || prev.status
            };
            localStorage.setItem('novaspark_template_joining', JSON.stringify(next));
            return next;
          });
        }
        if (tpls['experience-letter']) {
          const exp = tpls['experience-letter'];
          setExperienceConfig(prev => {
            const next = {
              ...prev,
              templateName: exp.templateName || prev.templateName,
              headerTitle: exp.headerTitle || prev.headerTitle,
              subject: exp.subject || prev.subject,
              content: exp.content || prev.content,
              status: exp.status || prev.status
            };
            localStorage.setItem('novaspark_template_experience', JSON.stringify(next));
            return next;
          });
        }
        if (tpls['full-final-letter']) {
          const fnf = tpls['full-final-letter'];
          setFullFinalConfig(prev => {
            const next = {
              ...prev,
              templateName: fnf.templateName || prev.templateName,
              headerTitle: fnf.headerTitle || prev.headerTitle,
              subject: fnf.subject || prev.subject,
              content: fnf.content || prev.content,
              status: fnf.status || prev.status
            };
            localStorage.setItem('novaspark_template_full_final', JSON.stringify(next));
            return next;
          });
        }

        const builtInKeys = new Set(['appointment-letter', 'joining-letter', 'experience-letter', 'full-final-letter']);
        const dbCustom = Object.entries(tpls)
          .filter(([key, val]) => !builtInKeys.has(key) && val && typeof val === 'object')
          .map(([key, val]) => ({
            id: val.id || key,
            letterType: val.letterType || key,
            typeName: val.typeName || val.templateName || key,
            code: val.code || 'CUST',
            templateName: val.templateName || key,
            headerTitle: val.headerTitle || (val.templateName || key).toUpperCase(),
            subject: val.subject || 'Official Letter - {{employeeName}}',
            content: val.content || '',
            status: val.status || 'Active',
            isCustom: true
          }));
        if (dbCustom.length > 0) {
          setCustomTemplates(prev => {
            const map = new Map();
            [...dbCustom, ...prev].forEach(item => {
              if (item && item.id) map.set(item.id, item);
            });
            const merged = Array.from(map.values());
            localStorage.setItem(customTemplatesKey, JSON.stringify(merged));
            return merged;
          });
        }
      } catch (err) {
        console.warn('Could not load saved letter templates from MongoDB:', err);
      }
    };
    fetchSavedTemplates();
    return () => {
      isMounted = false;
    };
  }, [activeCompId]);

  // --- SAVE / RESET HANDLERS ---
  const saveSalarySlip = () => {
    const updated = { ...salarySlipConfig, lastUpdated: new Date().toLocaleString() };
    setSalarySlipConfig(updated);
    localStorage.setItem('novaspark_template_salary_slip', JSON.stringify(updated));
    showToast('Salary Slip template preferences saved successfully!');
  };

  const resetSalarySlip = () => {
    setConfirmModal({
      isOpen: true,
      title: 'Reset Salary Slip Template?',
      message: 'This will revert all salary slip visible sections and options to default configuration.',
      onConfirm: () => {
        setSalarySlipConfig(mockSalarySlipConfig);
        localStorage.setItem('novaspark_template_salary_slip', JSON.stringify(mockSalarySlipConfig));
        showToast('Salary Slip template reset to default.', 'info');
      }
    });
  };

  const saveAppointment = async () => {
    const updated = { ...appointmentConfig, lastUpdated: new Date().toLocaleString() };
    setAppointmentConfig(updated);
    localStorage.setItem('novaspark_template_appointment', JSON.stringify(updated));
    try {
      await letterService.saveLetterTemplate(activeCompId, {
        letterType: 'appointment-letter',
        templateName: updated.templateName,
        headerTitle: updated.headerTitle,
        subject: updated.subject || 'Offer of Appointment for the position of {{designation}}',
        content: updated.content,
        status: updated.status
      });
      showToast('Appointment Letter template saved successfully to database!');
    } catch (e) {
      console.warn('Failed to save appointment template to DB:', e);
      showToast('Appointment Letter template saved locally!');
    }
  };

  const resetAppointment = () => {
    setConfirmModal({
      isOpen: true,
      title: 'Reset Appointment Letter Template?',
      message: 'This will revert the Appointment Letter content and terms to standard draft.',
      onConfirm: () => {
        setAppointmentConfig(mockAppointmentLetterConfig);
        localStorage.setItem('novaspark_template_appointment', JSON.stringify(mockAppointmentLetterConfig));
        showToast('Appointment Letter reset to default.', 'info');
      }
    });
  };

  const saveJoining = async () => {
    const updated = { ...joiningConfig, lastUpdated: new Date().toLocaleString() };
    setJoiningConfig(updated);
    localStorage.setItem('novaspark_template_joining', JSON.stringify(updated));
    try {
      await letterService.saveLetterTemplate(activeCompId, {
        letterType: 'joining-letter',
        templateName: updated.templateName,
        headerTitle: updated.headerTitle,
        subject: updated.subject || 'Joining Confirmation - Employee ID: {{employeeCode}}',
        content: updated.content,
        status: updated.status
      });
      showToast('Joining Letter template saved successfully to database!');
    } catch (e) {
      console.warn('Failed to save joining template to DB:', e);
      showToast('Joining Letter template saved locally!');
    }
  };

  const resetJoining = () => {
    setConfirmModal({
      isOpen: true,
      title: 'Reset Joining Letter Template?',
      message: 'This will revert Joining Letter terms and onboarding content to standard draft.',
      onConfirm: () => {
        setJoiningConfig(mockJoiningLetterConfig);
        localStorage.setItem('novaspark_template_joining', JSON.stringify(mockJoiningLetterConfig));
        showToast('Joining Letter reset to default.', 'info');
      }
    });
  };

  const saveExperience = async () => {
    const updated = { ...experienceConfig, lastUpdated: new Date().toLocaleString() };
    setExperienceConfig(updated);
    localStorage.setItem('novaspark_template_experience', JSON.stringify(updated));
    try {
      await letterService.saveLetterTemplate(activeCompId, {
        letterType: 'experience-letter',
        templateName: updated.templateName,
        headerTitle: updated.headerTitle,
        subject: updated.subject || 'Service & Experience Certificate - {{employeeName}}',
        content: updated.content,
        status: updated.status
      });
      showToast('Experience Letter template saved successfully to database!');
    } catch (e) {
      console.warn('Failed to save experience template to DB:', e);
      showToast('Experience Letter template saved locally!');
    }
  };

  const resetExperience = () => {
    setConfirmModal({
      isOpen: true,
      title: 'Reset Experience Certificate Template?',
      message: 'This will revert Experience & Service certificate content to default text.',
      onConfirm: () => {
        setExperienceConfig(mockExperienceLetterConfig);
        localStorage.setItem('novaspark_template_experience', JSON.stringify(mockExperienceLetterConfig));
        showToast('Experience Letter reset to default.', 'info');
      }
    });
  };

  const saveFullFinal = async () => {
    const updated = { ...fullFinalConfig, lastUpdated: new Date().toLocaleString() };
    setFullFinalConfig(updated);
    localStorage.setItem('novaspark_template_full_final', JSON.stringify(updated));
    try {
      await letterService.saveLetterTemplate(activeCompId, {
        letterType: 'full-final-letter',
        templateName: updated.templateName,
        headerTitle: updated.headerTitle,
        subject: updated.subject || 'Final Settlement Voucher - {{employeeName}} ({{employeeCode}})',
        content: updated.content,
        status: updated.status
      });
      showToast('Full & Final statement template saved successfully to database!');
    } catch (e) {
      console.warn('Failed to save full & final template to DB:', e);
      showToast('Full & Final statement template saved locally!');
    }
  };

  const handleCreateCustomTemplate = async (e) => {
    e.preventDefault();
    const trimmedName = newCustomForm.templateName.trim();
    const trimmedHeader = (newCustomForm.headerTitle || trimmedName).trim().toUpperCase();
    const trimmedContent = newCustomForm.content.trim();
    if (!trimmedName || !trimmedContent) {
      showToast('Please enter Template Name and Letter Body Content.', 'error');
      return;
    }

    const slugBase = trimmedName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'template';
    const customId = `custom-${slugBase}-${Date.now().toString(36)}`;
    const refCode = (newCustomForm.code || trimmedName.replace(/[^a-zA-Z]/g, '').slice(0, 4) || 'CUST').toUpperCase();

    const created = {
      id: customId,
      letterType: customId,
      typeName: trimmedName,
      code: refCode,
      templateName: trimmedName,
      headerTitle: trimmedHeader,
      subject: newCustomForm.subject.trim() || `${trimmedName} - {{employeeName}}`,
      content: trimmedContent,
      status: newCustomForm.status || 'Active',
      lastUpdated: new Date().toLocaleString(),
      isCustom: true
    };

    const nextList = [...customTemplates, created];
    setCustomTemplates(nextList);
    localStorage.setItem(customTemplatesKey, JSON.stringify(nextList));
    try {
      await letterService.saveLetterTemplate(activeCompId, created);
    } catch {}

    setIsAddCustomModalOpen(false);
    setNewCustomForm({
      templateName: '',
      headerTitle: '',
      code: '',
      subject: 'Official Letter - {{employeeName}}',
      content: `Date: {{currentDate}}\n\nTo,\n{{employeeName}} ({{employeeCode}})\n{{designation}}, {{department}}\n{{location}}\n\nSubject: Official Communication\n\nDear {{employeeName}},\n\nThis is to formally inform you regarding...\n\nSincerely,\n{{signatoryName}}\n{{signatoryDesignation}}`,
      status: 'Active'
    });
    showToast(`New template "${trimmedName}" created!`);
    handleTabChange(created.id);
  };

  const saveCustomTemplate = async () => {
    if (!customEditorConfig) return;
    const updated = {
      ...customEditorConfig,
      typeName: customEditorConfig.templateName,
      lastUpdated: new Date().toLocaleString()
    };
    const nextList = customTemplates.map(t => (t.id === updated.id ? updated : t));
    setCustomTemplates(nextList);
    setCustomEditorConfig(updated);
    localStorage.setItem(customTemplatesKey, JSON.stringify(nextList));
    try {
      await letterService.saveLetterTemplate(activeCompId, updated);
      showToast(`New template "${updated.templateName}" saved!`);
    } catch {
      showToast(`New template "${updated.templateName}" saved locally!`);
    }
  };

  const deleteCustomTemplate = (tpl) => {
    setConfirmModal({
      isOpen: true,
      title: `Delete "${tpl.templateName}"?`,
      message: 'This letter template will be removed from Template Setup and Letter Management.',
      onConfirm: async () => {
        const nextList = customTemplates.filter(t => t.id !== tpl.id);
        setCustomTemplates(nextList);
        localStorage.setItem(customTemplatesKey, JSON.stringify(nextList));
        try {
          await letterService.deleteLetterTemplate(activeCompId, tpl.id);
        } catch {}
        showToast(`Deleted template "${tpl.templateName}".`, 'info');
        handleTabChange('overview');
      }
    });
  };

  const resetFullFinal = () => {
    setConfirmModal({
      isOpen: true,
      title: 'Reset Full & Final Letter Template?',
      message: 'This will revert the F&F settlement statement formatting to default layout.',
      onConfirm: () => {
        setFullFinalConfig(mockFullFinalLetterConfig);
        localStorage.setItem('novaspark_template_full_final', JSON.stringify(mockFullFinalLetterConfig));
        showToast('Full & Final Letter reset to default.', 'info');
      }
    });
  };

  // --- EMAIL TEMPLATES CRUD ---
  const filteredEmailTemplates = useMemo(() => {
    return emailTemplates.filter(item => {
      const matchesSearch = item.name.toLowerCase().includes(emailSearch.toLowerCase()) || 
                            item.subject.toLowerCase().includes(emailSearch.toLowerCase());
      const matchesCategory = emailCategory === 'All Categories' || item.category === emailCategory;
      const matchesStatus = emailStatusFilter === 'All' || item.status === emailStatusFilter;
      return matchesSearch && matchesCategory && matchesStatus;
    });
  }, [emailTemplates, emailSearch, emailCategory, emailStatusFilter]);

  const handleOpenAddEmailTemplate = () => {
    setEditingEmailTemplate({
      id: `em-${Date.now()}`,
      name: '',
      category: 'Onboarding',
      subject: '',
      body: '',
      status: 'Active',
      isDefault: false
    });
  };

  const handleSaveEmailTemplateModal = (e) => {
    e.preventDefault();
    if (!editingEmailTemplate.name.trim() || !editingEmailTemplate.subject.trim()) {
      showToast('Please provide both Template Name and Subject.', 'error');
      return;
    }

    let updatedList;
    const exists = emailTemplates.some(t => t.id === editingEmailTemplate.id);
    const stamped = { ...editingEmailTemplate, lastUpdated: new Date().toLocaleString() };

    if (exists) {
      updatedList = emailTemplates.map(t => t.id === stamped.id ? stamped : t);
    } else {
      updatedList = [stamped, ...emailTemplates];
    }

    // If marked as default, unset previous default for same category
    if (stamped.isDefault) {
      updatedList = updatedList.map(t => {
        if (t.id !== stamped.id && t.category === stamped.category) {
          return { ...t, isDefault: false };
        }
        return t;
      });
    }

    setEmailTemplates(updatedList);
    localStorage.setItem('novaspark_email_templates', JSON.stringify(updatedList));
    setEditingEmailTemplate(null);
    showToast(`Email template "${stamped.name}" saved successfully!`);
  };

  const handleDuplicateEmailTemplate = (template) => {
    const duplicated = {
      ...template,
      id: `em-${Date.now()}`,
      name: `${template.name} (Copy)`,
      isDefault: false,
      lastUpdated: new Date().toLocaleString()
    };
    const updated = [duplicated, ...emailTemplates];
    setEmailTemplates(updated);
    localStorage.setItem('novaspark_email_templates', JSON.stringify(updated));
    showToast(`Duplicated "${template.name}" successfully!`);
  };

  const handleToggleEmailStatus = (template) => {
    const nextStatus = template.status === 'Active' ? 'Inactive' : 'Active';
    const updated = emailTemplates.map(t => t.id === template.id ? { ...t, status: nextStatus } : t);
    setEmailTemplates(updated);
    localStorage.setItem('novaspark_email_templates', JSON.stringify(updated));
    showToast(`Template "${template.name}" marked as ${nextStatus}.`);
  };

  const handleDeleteEmailTemplate = (template) => {
    setConfirmModal({
      isOpen: true,
      title: `Delete Email Template?`,
      message: `Are you sure you want to remove "${template.name}"? This action cannot be undone.`,
      onConfirm: () => {
        const updated = emailTemplates.filter(t => t.id !== template.id);
        setEmailTemplates(updated);
        localStorage.setItem('novaspark_email_templates', JSON.stringify(updated));
        showToast(`Email template deleted.`, 'info');
      }
    });
  };

  // Insert placeholder pill into active letter textarea
  const insertPlaceholderIntoLetter = (placeholderKey, targetConfigStateSetter, currentConfigState) => {
    const textarea = letterTextareaRef.current;
    if (!textarea) {
      targetConfigStateSetter({
        ...currentConfigState,
        content: currentConfigState.content + ` ${placeholderKey}`
      });
      return;
    }
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const text = currentConfigState.content;
    const before = text.substring(0, start);
    const after = text.substring(end, text.length);
    const newContent = before + placeholderKey + after;
    targetConfigStateSetter({
      ...currentConfigState,
      content: newContent
    });
    setTimeout(() => {
      textarea.focus();
      textarea.setSelectionRange(start + placeholderKey.length, start + placeholderKey.length);
    }, 0);
  };

  // Insert placeholder into email modal body
  const insertPlaceholderIntoEmail = (placeholderKey) => {
    const textarea = emailBodyRef.current;
    if (!textarea || !editingEmailTemplate) return;
    const start = textarea.selectionStart || 0;
    const end = textarea.selectionEnd || 0;
    const text = editingEmailTemplate.body || '';
    const before = text.substring(0, start);
    const after = text.substring(end, text.length);
    const newBody = before + placeholderKey + after;
    setEditingEmailTemplate({
      ...editingEmailTemplate,
      body: newBody
    });
    setTimeout(() => {
      textarea.focus();
      textarea.setSelectionRange(start + placeholderKey.length, start + placeholderKey.length);
    }, 0);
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
          confirmText="Confirm"
          confirmType="danger"
        />

        {/* Reused SalarySlipPreview Modal */}
        <SalarySlipPreview 
          isOpen={isSalarySlipModalOpen}
          slip={{
            ...SAMPLE_PREVIEW_SLIP,
            companyName: activeCompName,
            companyAddress: activeCompAddress,
            companyEmail: activeCompEmail,
            companyPhone: activeCompPhone,
            companyGstin: activeCompGstin,
            companyPan: activeCompPan,
            companyLogo: activeCompLogo,
          }}
          company={activeCompany}
          config={salarySlipConfig}
          onClose={() => setIsSalarySlipModalOpen(false)}
          onDownload={(slip) => generateSalarySlipPdf({
            slip: slip || {
              ...SAMPLE_PREVIEW_SLIP,
              companyName: activeCompName,
              companyAddress: activeCompAddress,
              companyEmail: activeCompEmail,
              companyPhone: activeCompPhone,
              companyGstin: activeCompGstin,
              companyPan: activeCompPan,
              companyLogo: activeCompLogo,
            },
            company: activeCompany,
            config: salarySlipConfig,
            mode: 'download'
          })}
        />

        {isExplorerView ? (
          <>
            {/* Explorer Breadcrumbs */}
            <div className={styles.breadcrumb} role="navigation" aria-label="Breadcrumb">
              <span className={styles.crumbLink} onClick={() => navigate('/admin/dashboard')}>
                Dashboard
              </span>
              <span className={styles.separator}>/</span>
              <span className={styles.crumbActive}>Template Setup</span>
              {explorerCategory !== 'all' && (
                <>
                  <span className={styles.separator}>/</span>
                  <span className={styles.crumbActive}>
                    {TEMPLATE_CATEGORIES.find((c) => c.id === explorerCategory)?.label}
                  </span>
                </>
              )}
            </div>

            {/* Explorer Page Header */}
            <header className={styles.header} style={{ marginBottom: '16px' }}>
              <div className={styles.titleArea}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <FileText size={24} color="#2563eb" />
                  <h1 className={styles.title}>Template Setup</h1>
                </div>
                <p className={styles.description} style={{ marginTop: '6px' }}>
                  Manage salary slips, employee letters, exit settlements, and transactional email communication templates.
                </p>
              </div>
              {allowAddTpl && (
                <div className={styles.headerActions}>
                  <button
                    type="button"
                    className={styles.addBtn}
                    onClick={() => setIsAddCustomModalOpen(true)}
                  >
                    <Plus size={13} />
                    <span>Add New Template</span>
                  </button>
                </div>
              )}
            </header>

            {/* 2-Column Template Explorer Layout */}
            <div className={styles.templateExplorerLayout}>
              {/* Left Sidebar Filter Panel */}
              <aside className={styles.explorerSidebar}>
                <div className={styles.explorerSearchWrap}>
                  <input
                    type="text"
                    className={styles.explorerSearchInput}
                    placeholder="Search Templates"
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
                  {TEMPLATE_CATEGORIES.map((cat) => {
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

              {/* Right Grid of Template Cards */}
              <main style={{ minWidth: 0 }}>
                {filteredCatalog.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '60px 20px', background: '#fff', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                    <p style={{ color: '#64748b', fontSize: '14px', margin: 0 }}>No templates found matching "{catalogSearch}".</p>
                    <button
                      type="button"
                      className={styles.secondaryButton}
                      onClick={() => { setCatalogSearch(''); setExplorerCategory('all'); }}
                      style={{ marginTop: '12px', fontSize: '13px' }}
                    >
                      Show All Templates
                    </button>
                  </div>
                ) : (
                  <div className={styles.explorerCardsGrid}>
                    {filteredCatalog.map((item) => {
                      const Icon = item.icon;
                      return (
                        <div key={item.id} className={styles.referenceReportCard}>
                          <div>
                            <div className={styles.cardFormatIcons}>
                              <span style={{ display: 'inline-flex', color: item.iconColor || 'var(--primary, #2563eb)' }}>
                                <Icon size={16} />
                              </span>
                              <span
                                className={styles.recordCountPill}
                                style={{
                                  marginLeft: 'auto',
                                  color: item.statusColor || '#059669',
                                  background: item.statusBg || '#ecfdf5',
                                  borderColor: item.statusBorder || '#a7f3d0'
                                }}
                              >
                                {item.pillText || 'Active'}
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
                            onClick={() => handleOpenTemplate(item.tab)}
                          >
                            <span>Configure</span>
                            <ArrowRight size={13} />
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
            {/* Active Module Breadcrumbs */}
            <div className={styles.breadcrumb} role="navigation" aria-label="Breadcrumb">
              <span className={styles.crumbLink} onClick={() => navigate('/admin/dashboard')}>
                Dashboard
              </span>
              <span className={styles.separator}>/</span>
              <span
                className={styles.crumbLink}
                onClick={handleBackToTemplates}
                style={{ color: 'var(--primary, #2563eb)', cursor: 'pointer' }}
              >
                Template Setup
              </span>
              <span className={styles.separator}>/</span>
              <span className={styles.crumbActive}>{TAB_TITLES[activeTab] || activeCustomTemplate?.templateName || activeTab}</span>
            </div>

            {/* Active Module Header */}
            <header className={styles.header}>
              <div className={styles.titleArea}>
                <div className={styles.titleWithBadge}>
                  <h1 className={styles.title}>{TAB_TITLES[activeTab] || activeCustomTemplate?.templateName || 'Template Setup'}</h1>
                  <span className={styles.complianceBadge}>Template Editor</span>
                </div>
                <p className={styles.description}>
                  Customize layout, sections, dynamic placeholders, and live document preview.
                </p>
              </div>

              <div className={styles.headerActions}>
                <button
                  type="button"
                  className={styles.backBtn}
                  onClick={handleBackToTemplates}
                >
                  <ArrowLeft size={13} />
                  <span>Back to Template Setup</span>
                </button>
              </div>
            </header>

            {/* TAB CONTENTS */}
            <div className={styles.tabContent}>

          {/* 2. SALARY SLIP CONFIGURATION TAB */}
          {activeTab === 'salary-slip' && (
            <div className={styles.editorLayout}>
              {/* Left Column: Form & Visible Section Toggles */}
              <div className={styles.configCard}>
                <div className={styles.cardHeader}>
                  <div className={styles.cardTitleWrap}>
                    <h2 className={styles.cardTitle}>Salary Slip Layout &amp; Section Visibility</h2>
                    <p className={styles.cardSubtitle}>
                      Configure which information blocks and statutory details appear on employee downloadable payslips.
                    </p>
                  </div>
                  <StatusBadge status={salarySlipConfig.status} />
                </div>

                <div className={styles.cardBody}>
                  {/* Template Meta */}
                  <div className={styles.formGrid}>
                    <div className={styles.formGroup}>
                      <label className={styles.label}>Template Name</label>
                      <input 
                        type="text" 
                        className={styles.input}
                        value={salarySlipConfig.templateName}
                        onChange={(e) => setSalarySlipConfig({ ...salarySlipConfig, templateName: e.target.value })}
                      />
                    </div>
                    <div className={styles.formGroup}>
                      <label className={styles.label}>Template Status</label>
                      <select 
                        className={styles.select}
                        value={salarySlipConfig.status}
                        onChange={(e) => setSalarySlipConfig({ ...salarySlipConfig, status: e.target.value })}
                      >
                        <option value="Active">Active</option>
                        <option value="Inactive">Inactive</option>
                        <option value="Draft">Draft</option>
                      </select>
                    </div>
                  </div>

                  {/* 1. Company Information */}
                  <div className={styles.sectionGroup}>
                    <span className={styles.sectionGroupTitle}>
                      <Building2 size={16} color="#4f46e5" />
                      <span>Company Information</span>
                    </span>
                    <div className={styles.checkboxGrid}>
                      <label className={styles.checkboxLabel}>
                        <input 
                          type="checkbox" 
                          className={styles.checkboxInput}
                          checked={salarySlipConfig.companyInfo.showLogo}
                          onChange={(e) => setSalarySlipConfig({
                            ...salarySlipConfig,
                            companyInfo: { ...salarySlipConfig.companyInfo, showLogo: e.target.checked }
                          })}
                        />
                        <span>Company Logo</span>
                      </label>
                      <label className={styles.checkboxLabel}>
                        <input 
                          type="checkbox" 
                          className={styles.checkboxInput}
                          checked={salarySlipConfig.companyInfo.showCompanyName}
                          onChange={(e) => setSalarySlipConfig({
                            ...salarySlipConfig,
                            companyInfo: { ...salarySlipConfig.companyInfo, showCompanyName: e.target.checked }
                          })}
                        />
                        <span>Company Name</span>
                      </label>
                      <label className={styles.checkboxLabel}>
                        <input 
                          type="checkbox" 
                          className={styles.checkboxInput}
                          checked={salarySlipConfig.companyInfo.showAddress}
                          onChange={(e) => setSalarySlipConfig({
                            ...salarySlipConfig,
                            companyInfo: { ...salarySlipConfig.companyInfo, showAddress: e.target.checked }
                          })}
                        />
                        <span>Registered Address</span>
                      </label>
                      <label className={styles.checkboxLabel}>
                        <input 
                          type="checkbox" 
                          className={styles.checkboxInput}
                          checked={salarySlipConfig.companyInfo.showContact}
                          onChange={(e) => setSalarySlipConfig({
                            ...salarySlipConfig,
                            companyInfo: { ...salarySlipConfig.companyInfo, showContact: e.target.checked }
                          })}
                        />
                        <span>Contact &amp; Email</span>
                      </label>
                      <label className={styles.checkboxLabel}>
                        <input 
                          type="checkbox" 
                          className={styles.checkboxInput}
                          checked={salarySlipConfig.companyInfo.showGstPan}
                          onChange={(e) => setSalarySlipConfig({
                            ...salarySlipConfig,
                            companyInfo: { ...salarySlipConfig.companyInfo, showGstPan: e.target.checked }
                          })}
                        />
                        <span>PAN / GST Details</span>
                      </label>
                    </div>
                  </div>

                  {/* 2. Employee Information */}
                  <div className={styles.sectionGroup}>
                    <span className={styles.sectionGroupTitle}>
                      <UserCheck size={16} color="#047857" />
                      <span>Employee Information</span>
                    </span>
                    <div className={styles.checkboxGrid}>
                      <label className={styles.checkboxLabel}>
                        <input 
                          type="checkbox" 
                          className={styles.checkboxInput}
                          checked={salarySlipConfig.employeeInfo.showName}
                          onChange={(e) => setSalarySlipConfig({
                            ...salarySlipConfig,
                            employeeInfo: { ...salarySlipConfig.employeeInfo, showName: e.target.checked }
                          })}
                        />
                        <span>Employee Name</span>
                      </label>
                      <label className={styles.checkboxLabel}>
                        <input 
                          type="checkbox" 
                          className={styles.checkboxInput}
                          checked={salarySlipConfig.employeeInfo.showEmpCode}
                          onChange={(e) => setSalarySlipConfig({
                            ...salarySlipConfig,
                            employeeInfo: { ...salarySlipConfig.employeeInfo, showEmpCode: e.target.checked }
                          })}
                        />
                        <span>Employee Code / ID</span>
                      </label>
                      <label className={styles.checkboxLabel}>
                        <input 
                          type="checkbox" 
                          className={styles.checkboxInput}
                          checked={salarySlipConfig.employeeInfo.showDepartment}
                          onChange={(e) => setSalarySlipConfig({
                            ...salarySlipConfig,
                            employeeInfo: { ...salarySlipConfig.employeeInfo, showDepartment: e.target.checked }
                          })}
                        />
                        <span>Department</span>
                      </label>
                      <label className={styles.checkboxLabel}>
                        <input 
                          type="checkbox" 
                          className={styles.checkboxInput}
                          checked={salarySlipConfig.employeeInfo.showDesignation}
                          onChange={(e) => setSalarySlipConfig({
                            ...salarySlipConfig,
                            employeeInfo: { ...salarySlipConfig.employeeInfo, showDesignation: e.target.checked }
                          })}
                        />
                        <span>Designation</span>
                      </label>
                      <label className={styles.checkboxLabel}>
                        <input 
                          type="checkbox" 
                          className={styles.checkboxInput}
                          checked={salarySlipConfig.employeeInfo.showLocation}
                          onChange={(e) => setSalarySlipConfig({
                            ...salarySlipConfig,
                            employeeInfo: { ...salarySlipConfig.employeeInfo, showLocation: e.target.checked }
                          })}
                        />
                        <span>Location / Site</span>
                      </label>
                      <label className={styles.checkboxLabel}>
                        <input 
                          type="checkbox" 
                          className={styles.checkboxInput}
                          checked={salarySlipConfig.employeeInfo.showBankDetails}
                          onChange={(e) => setSalarySlipConfig({
                            ...salarySlipConfig,
                            employeeInfo: { ...salarySlipConfig.employeeInfo, showBankDetails: e.target.checked }
                          })}
                        />
                        <span>Bank &amp; Account No</span>
                      </label>
                      <label className={styles.checkboxLabel}>
                        <input 
                          type="checkbox" 
                          className={styles.checkboxInput}
                          checked={salarySlipConfig.employeeInfo.showUanPf}
                          onChange={(e) => setSalarySlipConfig({
                            ...salarySlipConfig,
                            employeeInfo: { ...salarySlipConfig.employeeInfo, showUanPf: e.target.checked }
                          })}
                        />
                        <span>UAN / PF Number</span>
                      </label>
                      <label className={styles.checkboxLabel}>
                        <input 
                          type="checkbox" 
                          className={styles.checkboxInput}
                          checked={salarySlipConfig.employeeInfo.showEsiNo}
                          onChange={(e) => setSalarySlipConfig({
                            ...salarySlipConfig,
                            employeeInfo: { ...salarySlipConfig.employeeInfo, showEsiNo: e.target.checked }
                          })}
                        />
                        <span>ESI Number</span>
                      </label>
                    </div>
                  </div>

                  {/* 3. Salary & Ledger Details */}
                  <div className={styles.sectionGroup}>
                    <span className={styles.sectionGroupTitle}>
                      <DollarSign size={16} color="#d97706" />
                      <span>Salary &amp; Ledger Details</span>
                    </span>
                    <div className={styles.checkboxGrid}>
                      <label className={styles.checkboxLabel}>
                        <input 
                          type="checkbox" 
                          className={styles.checkboxInput}
                          checked={salarySlipConfig.salaryInfo.showEarnings}
                          onChange={(e) => setSalarySlipConfig({
                            ...salarySlipConfig,
                            salaryInfo: { ...salarySlipConfig.salaryInfo, showEarnings: e.target.checked }
                          })}
                        />
                        <span>Earnings Breakdown</span>
                      </label>
                      <label className={styles.checkboxLabel}>
                        <input 
                          type="checkbox" 
                          className={styles.checkboxInput}
                          checked={salarySlipConfig.salaryInfo.showDeductions}
                          onChange={(e) => setSalarySlipConfig({
                            ...salarySlipConfig,
                            salaryInfo: { ...salarySlipConfig.salaryInfo, showDeductions: e.target.checked }
                          })}
                        />
                        <span>Deductions Breakdown</span>
                      </label>
                      <label className={styles.checkboxLabel}>
                        <input 
                          type="checkbox" 
                          className={styles.checkboxInput}
                          checked={salarySlipConfig.salaryInfo.showGrossSalary}
                          onChange={(e) => setSalarySlipConfig({
                            ...salarySlipConfig,
                            salaryInfo: { ...salarySlipConfig.salaryInfo, showGrossSalary: e.target.checked }
                          })}
                        />
                        <span>Gross Salary Total</span>
                      </label>
                      <label className={styles.checkboxLabel}>
                        <input 
                          type="checkbox" 
                          className={styles.checkboxInput}
                          checked={salarySlipConfig.salaryInfo.showNetSalary}
                          onChange={(e) => setSalarySlipConfig({
                            ...salarySlipConfig,
                            salaryInfo: { ...salarySlipConfig.salaryInfo, showNetSalary: e.target.checked }
                          })}
                        />
                        <span>Net Payable Amount</span>
                      </label>
                      <label className={styles.checkboxLabel}>
                        <input 
                          type="checkbox" 
                          className={styles.checkboxInput}
                          checked={salarySlipConfig.salaryInfo.showEmployerContribution}
                          onChange={(e) => setSalarySlipConfig({
                            ...salarySlipConfig,
                            salaryInfo: { ...salarySlipConfig.salaryInfo, showEmployerContribution: e.target.checked }
                          })}
                        />
                        <span>Employer Contribution (PF/ESI)</span>
                      </label>
                    </div>
                  </div>

                  {/* 4. Attendance Summary */}
                  <div className={styles.sectionGroup}>
                    <span className={styles.sectionGroupTitle}>
                      <Layers size={16} color="#7c3aed" />
                      <span>Attendance Summary</span>
                    </span>
                    <div className={styles.checkboxGrid}>
                      <label className={styles.checkboxLabel}>
                        <input 
                          type="checkbox" 
                          className={styles.checkboxInput}
                          checked={salarySlipConfig.attendanceInfo.showWorkingDays}
                          onChange={(e) => setSalarySlipConfig({
                            ...salarySlipConfig,
                            attendanceInfo: { ...salarySlipConfig.attendanceInfo, showWorkingDays: e.target.checked }
                          })}
                        />
                        <span>Working Days</span>
                      </label>
                      <label className={styles.checkboxLabel}>
                        <input 
                          type="checkbox" 
                          className={styles.checkboxInput}
                          checked={salarySlipConfig.attendanceInfo.showPresentDays}
                          onChange={(e) => setSalarySlipConfig({
                            ...salarySlipConfig,
                            attendanceInfo: { ...salarySlipConfig.attendanceInfo, showPresentDays: e.target.checked }
                          })}
                        />
                        <span>Present Days</span>
                      </label>
                      <label className={styles.checkboxLabel}>
                        <input 
                          type="checkbox" 
                          className={styles.checkboxInput}
                          checked={salarySlipConfig.attendanceInfo.showPaidLeave}
                          onChange={(e) => setSalarySlipConfig({
                            ...salarySlipConfig,
                            attendanceInfo: { ...salarySlipConfig.attendanceInfo, showPaidLeave: e.target.checked }
                          })}
                        />
                        <span>Paid Leave</span>
                      </label>
                      <label className={styles.checkboxLabel}>
                        <input 
                          type="checkbox" 
                          className={styles.checkboxInput}
                          checked={salarySlipConfig.attendanceInfo.showLwp}
                          onChange={(e) => setSalarySlipConfig({
                            ...salarySlipConfig,
                            attendanceInfo: { ...salarySlipConfig.attendanceInfo, showLwp: e.target.checked }
                          })}
                        />
                        <span>Loss of Pay (LWP)</span>
                      </label>
                      <label className={styles.checkboxLabel}>
                        <input 
                          type="checkbox" 
                          className={styles.checkboxInput}
                          checked={salarySlipConfig.attendanceInfo.showOvertimeHours}
                          onChange={(e) => setSalarySlipConfig({
                            ...salarySlipConfig,
                            attendanceInfo: { ...salarySlipConfig.attendanceInfo, showOvertimeHours: e.target.checked }
                          })}
                        />
                        <span>Overtime Hours</span>
                      </label>
                    </div>
                  </div>

                  {/* 5. Footer & Notes */}
                  <div className={styles.formGroup}>
                    <label className={styles.label}>Custom Payslip Footer Notes</label>
                    <input 
                      type="text" 
                      className={styles.input}
                      value={salarySlipConfig.footerInfo.customNotes}
                      onChange={(e) => setSalarySlipConfig({
                        ...salarySlipConfig,
                        footerInfo: { ...salarySlipConfig.footerInfo, customNotes: e.target.value }
                      })}
                    />
                  </div>

                </div>

                <div className={styles.cardFooter}>
                  <div className={styles.footerLeft}>
                    Last updated: <strong>{salarySlipConfig.lastUpdated || 'Not configured'}</strong>
                  </div>
                  <div className={styles.footerActions}>
                    <button 
                      type="button" 
                      className={styles.btnSecondary}
                      onClick={() => setIsSalarySlipModalOpen(true)}
                    >
                      <Eye size={14} />
                      <span>Full Screen Preview</span>
                    </button>
                    {allowEditTpl && (
                      <>
                        <button type="button" className={styles.btnSecondary} onClick={resetSalarySlip}>
                          <RotateCcw size={14} />
                          <span>Reset</span>
                        </button>
                        <button type="button" className={styles.btnPrimary} onClick={saveSalarySlip}>
                          <Save size={14} />
                          <span>Save Template</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* Right Column: Live Responsive Salary Slip Preview */}
              <div className={styles.configCard}>
                <div className={styles.cardHeader}>
                  <div className={styles.cardTitleWrap}>
                    <h3 className={styles.cardTitle}>Real-time Payslip Preview</h3>
                    <p className={styles.cardSubtitle}>Shows dynamic layout reflecting visible section toggles</p>
                  </div>
                  <button 
                    type="button" 
                    className={styles.btnOutlinePrimary}
                    onClick={() => setIsSalarySlipModalOpen(true)}
                  >
                    <Printer size={13} />
                    <span>Print Mock</span>
                  </button>
                </div>

                <div className={styles.cardBody} style={{ background: '#f8fafc' }}>
                  <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '18px', boxShadow: '0 2px 8px rgba(0,0,0,0.04)' }}>
                    
                    {/* Dynamic Company Header */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '2px solid #0f172a', paddingBottom: '12px', marginBottom: '14px', gap: '14px' }}>
                      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
                        {salarySlipConfig.companyInfo.showLogo && (
                          activeCompLogo ? (
                            <img 
                              src={activeCompLogo} 
                              alt={activeCompName} 
                              style={{ width: '36px', height: '36px', objectFit: 'contain', borderRadius: '6px', border: '1px solid #e2e8f0' }} 
                            />
                          ) : (
                            <div style={{ width: '36px', height: '36px', borderRadius: '6px', background: 'linear-gradient(135deg, #1e293b, #0f172a)', color: '#38bdf8', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: '11px', flexShrink: 0 }}>
                              {activeCompInitials}
                            </div>
                          )
                        )}
                        <div>
                          {salarySlipConfig.companyInfo.showCompanyName && (
                            <h4 style={{ margin: '0 0 2px', fontSize: '14px', fontWeight: 800, color: '#0f172a' }}>
                              {activeCompName}
                            </h4>
                          )}
                          {salarySlipConfig.companyInfo.showAddress && (
                            <p style={{ margin: 0, fontSize: '10.5px', color: '#64748b', lineHeight: 1.3, maxWidth: '280px' }}>
                              {activeCompAddress}
                            </p>
                          )}
                          {salarySlipConfig.companyInfo.showContact && (activeCompEmail || activeCompPhone) && (
                            <p style={{ margin: '2px 0 0', fontSize: '10px', color: '#64748b' }}>
                              {[activeCompEmail, activeCompPhone].filter(Boolean).join(' • ')}
                            </p>
                          )}
                          {salarySlipConfig.companyInfo.showGstPan && (activeCompGstin || activeCompPan) && (
                            <p style={{ margin: '2px 0 0', fontSize: '10px', color: '#475569' }}>
                              {[activeCompGstin ? `GST: ${activeCompGstin}` : null, activeCompPan ? `PAN: ${activeCompPan}` : null].filter(Boolean).join(' | ')}
                            </p>
                          )}
                        </div>
                      </div>
                      <div style={{ textAlign: 'right', flexShrink: 0 }}>
                        <span style={{ fontSize: '11px', fontWeight: 800, background: '#0f172a', color: 'white', padding: '3px 8px', borderRadius: '4px', letterSpacing: '0.05em' }}>
                          PAYSLIP
                        </span>
                        <div style={{ fontSize: '11px', fontWeight: 600, color: '#0f172a', marginTop: '3px' }}>August 2026</div>
                        <div style={{ fontSize: '9.5px', color: '#94a3b8', fontFamily: 'monospace' }}>SLIP-AUG2026-001</div>
                      </div>
                    </div>

                    {/* Employee Info Grid */}
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', fontSize: '11px', background: '#f8fafc', padding: '10px', borderRadius: '6px', marginBottom: '14px' }}>
                      {salarySlipConfig.employeeInfo.showName && <div><strong>Name:</strong> Rahul Kumar</div>}
                      {salarySlipConfig.employeeInfo.showEmpCode && <div><strong>ID:</strong> EMP001</div>}
                      {salarySlipConfig.employeeInfo.showDepartment && <div><strong>Dept:</strong> Security Operations</div>}
                      {salarySlipConfig.employeeInfo.showDesignation && <div><strong>Role:</strong> Security Officer</div>}
                      {salarySlipConfig.employeeInfo.showLocation && <div><strong>Site:</strong> DLF Cyber City</div>}
                      {salarySlipConfig.employeeInfo.showJoiningDate && <div><strong>Joined:</strong> 15 Jan 2024</div>}
                      {salarySlipConfig.employeeInfo.showBankDetails && <div><strong>Bank:</strong> SBI (****4521)</div>}
                      {salarySlipConfig.employeeInfo.showUanPf && <div><strong>UAN:</strong> 100904582194</div>}
                      {salarySlipConfig.employeeInfo.showEsiNo && <div><strong>ESIC:</strong> 1122334455001</div>}
                    </div>

                    {/* Attendance summary strip */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', background: '#eef2ff', padding: '6px 10px', borderRadius: '6px', fontSize: '11px', fontWeight: 600, color: '#3730a3', marginBottom: '14px' }}>
                      {salarySlipConfig.attendanceInfo.showWorkingDays && <span>Work: 31d</span>}
                      {salarySlipConfig.attendanceInfo.showPresentDays && <span>Pres: 26d</span>}
                      {salarySlipConfig.attendanceInfo.showPaidLeave && <span>Leave: 3d</span>}
                      {salarySlipConfig.attendanceInfo.showAbsentDays && <span>Absent: 2d</span>}
                      {salarySlipConfig.attendanceInfo.showOvertimeHours && <span>OT: 18 hrs</span>}
                      <span>Paid: 29d</span>
                    </div>

                    {/* Ledger */}
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', fontSize: '11px', marginBottom: '14px' }}>
                      <div style={{ border: '1px solid #e2e8f0', borderRadius: '6px', padding: '8px' }}>
                        <div style={{ fontWeight: 700, borderBottom: '1px solid #e2e8f0', paddingBottom: '4px', marginBottom: '6px', color: '#047857' }}>
                          Earnings
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', margin: '3px 0' }}><span>Basic</span><span>₹20,000</span></div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', margin: '3px 0' }}><span>HRA</span><span>₹8,000</span></div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', margin: '3px 0' }}><span>OT</span><span>₹4,500</span></div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, borderTop: '1px dashed #cbd5e1', paddingTop: '4px', marginTop: '6px' }}>
                          <span>Gross</span><span>₹36,500</span>
                        </div>
                      </div>

                      <div style={{ border: '1px solid #e2e8f0', borderRadius: '6px', padding: '8px' }}>
                        <div style={{ fontWeight: 700, borderBottom: '1px solid #e2e8f0', paddingBottom: '4px', marginBottom: '6px', color: '#b91c1c' }}>
                          Deductions
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', margin: '3px 0' }}><span>PF</span><span>₹2,400</span></div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', margin: '3px 0' }}><span>ESI</span><span>₹550</span></div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', margin: '3px 0' }}><span>Loan EMI</span><span>₹1,000</span></div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, borderTop: '1px dashed #cbd5e1', paddingTop: '4px', marginTop: '6px' }}>
                          <span>Total</span><span>-₹4,200</span>
                        </div>
                      </div>
                    </div>

                    {/* Net Pay Banner */}
                    <div style={{ background: '#0f172a', color: 'white', padding: '10px 14px', borderRadius: '6px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div>
                        <span style={{ fontSize: '10px', fontWeight: 700, letterSpacing: '0.05em', color: '#94a3b8', display: 'block' }}>NET SALARY PAYABLE</span>
                        <span style={{ fontSize: '10px', color: '#cbd5e1' }}>Rupees Thirty Two Thousand Three Hundred Only</span>
                      </div>
                      <span style={{ fontSize: '16px', fontWeight: 800, color: '#38bdf8' }}>₹32,300</span>
                    </div>

                    {/* Footer note */}
                    {salarySlipConfig.footerInfo.showNotes && (
                      <p style={{ margin: '12px 0 0', fontSize: '9.5px', color: '#94a3b8', textAlign: 'center', lineHeight: 1.4 }}>
                        {salarySlipConfig.footerInfo.customNotes || `This is a computer-generated salary slip issued by ${activeCompName}.`}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 3. APPOINTMENT LETTER TAB */}
          {activeTab === 'appointment-letter' && (
            <div className={styles.editorLayout}>
                {/* Left: Template Content Editor */}
                <div className={styles.configCard}>
                  <div className={styles.cardHeader}>
                    <div className={styles.cardTitleWrap}>
                      <h2 className={styles.cardTitle}>Appointment Letter Template</h2>
                      <p className={styles.cardSubtitle}>Configure joining offer terms, probation period, and CTC breakdown structure.</p>
                    </div>
                    <StatusBadge status={appointmentConfig.status} />
                  </div>

                  <div className={styles.cardBody}>
                    <div className={styles.formGrid}>
                      <div className={styles.formGroup}>
                        <label className={styles.label}>Template Title</label>
                        <input 
                          type="text" 
                          className={styles.input}
                          value={appointmentConfig.templateName}
                          onChange={(e) => setAppointmentConfig({ ...appointmentConfig, templateName: e.target.value })}
                        />
                      </div>
                      <div className={styles.formGroup}>
                        <label className={styles.label}>Template Status</label>
                        <select 
                          className={styles.select}
                          value={appointmentConfig.status}
                          onChange={(e) => setAppointmentConfig({ ...appointmentConfig, status: e.target.value })}
                        >
                          <option value="Active">Active</option>
                          <option value="Inactive">Inactive</option>
                          <option value="Draft">Draft</option>
                        </select>
                      </div>
                    </div>

                    <div className={styles.formGroup}>
                      <label className={styles.label}>Document Heading</label>
                      <input 
                        type="text" 
                        className={styles.input}
                        value={appointmentConfig.headerTitle}
                        onChange={(e) => setAppointmentConfig({ ...appointmentConfig, headerTitle: e.target.value })}
                      />
                    </div>

                    {/* Placeholders Helper Panel */}
                    <div className={styles.placeholdersPanel}>
                      <div className={styles.placeholdersHeader}>
                        <span>Insert Dynamic Placeholders (Click to insert at cursor)</span>
                        <Sparkles size={14} color="#6366f1" />
                      </div>
                      <div className={styles.placeholdersPills}>
                        {allPlaceholders.map((p) => (
                          <button
                            key={p.key}
                            type="button"
                            className={styles.placeholderPill}
                            onClick={() => insertPlaceholderIntoLetter(p.key, setAppointmentConfig, appointmentConfig)}
                            title={`Insert ${p.label} (Sample: ${p.sample})`}
                          >
                            <span>{p.key}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className={styles.formGroup}>
                      <label className={styles.label}>Letter Body Content &amp; Clauses</label>
                      <textarea 
                        ref={letterTextareaRef}
                        className={styles.textarea}
                        rows={14}
                        value={appointmentConfig.content}
                        onChange={(e) => setAppointmentConfig({ ...appointmentConfig, content: e.target.value })}
                      />
                    </div>
                  </div>

                  <div className={styles.cardFooter}>
                    <div className={styles.footerLeft}>
                      Last updated: <strong>{appointmentConfig.lastUpdated || 'Not configured'}</strong>
                    </div>
                    {allowEditTpl && (
                      <div className={styles.footerActions}>
                        <button type="button" className={styles.btnSecondary} onClick={resetAppointment}>
                          <RotateCcw size={14} />
                          <span>Reset</span>
                        </button>
                        <button type="button" className={styles.btnPrimary} onClick={saveAppointment}>
                          <Save size={14} />
                          <span>Save Template</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Right: Real-time Printable Letter Preview */}
                <div className={styles.configCard}>
                  <div className={styles.cardHeader}>
                    <div className={styles.cardTitleWrap}>
                      <h3 className={styles.cardTitle}>Document Preview</h3>
                      <p className={styles.cardSubtitle}>Live resolution with dynamic variables &amp; {templateVariables['{{companyName}}'] || activeCompName} branding</p>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <button 
                        type="button" 
                        className={styles.btnSecondary}
                        onClick={() => setShowVariablesPanel(!showVariablesPanel)}
                        title="Set dynamic variable values in real-time"
                        style={{ fontSize: '12px' }}
                      >
                        <SlidersHorizontal size={13} />
                        <span>{showVariablesPanel ? 'Close Variables' : 'Set Variable Values'}</span>
                      </button>
                      <button 
                        type="button" 
                        className={styles.btnOutlinePrimary}
                        onClick={() => generateLetterPdf({
                          title: appointmentConfig.headerTitle || 'APPOINTMENT LETTER',
                          company: {
                            ...activeCompany,
                            name: templateVariables['{{companyName}}'] || activeCompName,
                            address: templateVariables['{{companyAddress}}'] || activeCompAddress,
                            email: templateVariables['{{companyEmail}}'] || activeCompEmail,
                            phone: templateVariables['{{companyPhone}}'] || activeCompPhone,
                            gstin: templateVariables['{{companyGstin}}'] || activeCompGstin,
                            pan: templateVariables['{{companyPan}}'] || activeCompPan,
                            signatoryName: templateVariables['{{signatoryName}}'] || activeCompany?.signatoryName || 'Amitabh Sharma',
                            signatoryDesignation: templateVariables['{{signatoryDesignation}}'] || activeCompany?.signatoryDesignation || 'Director - Human Resources',
                            logo: activeCompLogo || activeCompany?.logo
                          },
                          content: renderPlaceholders(appointmentConfig.content, activeCompany, templateVariables),
                          employeeName: templateVariables['{{employeeName}}'] || 'Rahul Kumar',
                          employeeCode: templateVariables['{{employeeCode}}'] || 'EMP-042',
                          letterType: 'appointment-letter',
                          issueDate: templateVariables['{{currentDate}}'] || new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
                          referenceNo: `REF: APPT/${activeCompany?.code || activeCompInitials}/${new Date().getFullYear()}/042`,
                          mode: 'print'
                        })}
                        title="Print Official Letter"
                      >
                        <Printer size={13} />
                        <span>Print Letter</span>
                      </button>
                      <button 
                        type="button" 
                        className={styles.btnPrimary}
                        onClick={() => generateLetterPdf({
                          title: appointmentConfig.headerTitle || 'APPOINTMENT LETTER',
                          company: {
                            ...activeCompany,
                            name: templateVariables['{{companyName}}'] || activeCompName,
                            address: templateVariables['{{companyAddress}}'] || activeCompAddress,
                            email: templateVariables['{{companyEmail}}'] || activeCompEmail,
                            phone: templateVariables['{{companyPhone}}'] || activeCompPhone,
                            gstin: templateVariables['{{companyGstin}}'] || activeCompGstin,
                            pan: templateVariables['{{companyPan}}'] || activeCompPan,
                            signatoryName: templateVariables['{{signatoryName}}'] || activeCompany?.signatoryName || 'Amitabh Sharma',
                            signatoryDesignation: templateVariables['{{signatoryDesignation}}'] || activeCompany?.signatoryDesignation || 'Director - Human Resources',
                            logo: activeCompLogo || activeCompany?.logo
                          },
                          content: renderPlaceholders(appointmentConfig.content, activeCompany, templateVariables),
                          employeeName: templateVariables['{{employeeName}}'] || 'Rahul Kumar',
                          employeeCode: templateVariables['{{employeeCode}}'] || 'EMP-042',
                          letterType: 'appointment-letter',
                          issueDate: templateVariables['{{currentDate}}'] || new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
                          referenceNo: `REF: APPT/${activeCompany?.code || activeCompInitials}/${new Date().getFullYear()}/042`,
                          mode: 'download'
                        })}
                        title="Download Official PDF"
                      >
                        <Download size={13} />
                        <span>Download PDF</span>
                      </button>
                    </div>
                  </div>

                  <div className={styles.cardBody} style={{ background: '#f8fafc' }}>
                    {/* Dynamic Template Variables Customizer */}
                    {renderVariablesCustomizer()}

                    <div className={styles.previewPaper}>
                      <div className={styles.previewWatermark}>{appointmentConfig.headerTitle || 'APPOINTMENT'}</div>
                      <div>
                        {/* Dynamic Corporate Letterhead Header */}
                        <div className={styles.previewPaperHeader}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                            {activeCompLogo ? (
                              <img
                                src={activeCompLogo}
                                alt={templateVariables['{{companyName}}'] || activeCompName}
                                style={{
                                  maxHeight: '52px',
                                  maxWidth: '160px',
                                  width: 'auto',
                                  height: 'auto',
                                  objectFit: 'contain',
                                  flexShrink: 0
                                }}
                              />
                            ) : (
                              <div
                                style={{
                                  width: '46px',
                                  height: '46px',
                                  borderRadius: '8px',
                                  background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)',
                                  color: '#38bdf8',
                                  fontWeight: 800,
                                  fontSize: '15px',
                                  letterSpacing: '0.05em',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  flexShrink: 0,
                                  boxShadow: '0 2px 6px rgba(0,0,0,0.1)'
                                }}
                              >
                                <span>{activeCompInitials}</span>
                              </div>
                            )}

                            <div>
                              <h3 style={{ margin: '0 0 3px', fontSize: '16px', fontWeight: 800, color: '#0f172a', letterSpacing: '-0.01em', textTransform: 'uppercase' }}>
                                {templateVariables['{{companyName}}'] || activeCompName}
                              </h3>
                              <p style={{ margin: 0, fontSize: '11px', color: '#64748b', lineHeight: 1.35, maxWidth: '340px' }}>
                                {templateVariables['{{companyAddress}}'] || activeCompAddress}
                              </p>
                              {((templateVariables['{{companyEmail}}'] || activeCompEmail) || (templateVariables['{{companyPhone}}'] || activeCompPhone)) && (
                                <p style={{ margin: '3px 0 0', fontSize: '10px', color: '#94a3b8' }}>
                                  {[templateVariables['{{companyEmail}}'] || activeCompEmail, templateVariables['{{companyPhone}}'] || activeCompPhone].filter(Boolean).join(' • ')}
                                </p>
                              )}
                              {((templateVariables['{{companyGstin}}'] || activeCompGstin) || (templateVariables['{{companyPan}}'] || activeCompPan)) && (
                                <p style={{ margin: '2px 0 0', fontSize: '9.5px', color: '#94a3b8' }}>
                                  {[
                                    (templateVariables['{{companyGstin}}'] || activeCompGstin) ? `GSTIN: ${templateVariables['{{companyGstin}}'] || activeCompGstin}` : '',
                                    (templateVariables['{{companyPan}}'] || activeCompPan) ? `PAN: ${templateVariables['{{companyPan}}'] || activeCompPan}` : ''
                                  ].filter(Boolean).join(' | ')}
                                </p>
                              )}
                            </div>
                          </div>

                          <div style={{ textAlign: 'right', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '3px', flexShrink: 0 }}>
                            <div className={styles.previewDocTitle}>{appointmentConfig.headerTitle || 'APPOINTMENT LETTER'}</div>
                            <span style={{ fontSize: '10.5px', color: '#64748b', fontWeight: 500 }}>
                              Date: {templateVariables['{{currentDate}}'] || new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}
                            </span>
                            <span style={{ fontSize: '9px', fontFamily: 'monospace', color: '#94a3b8', background: '#f1f5f9', padding: '2px 6px', borderRadius: '4px' }}>
                              REF: APPT/{activeCompany?.code || activeCompInitials}/${new Date().getFullYear()}/042
                            </span>
                          </div>
                        </div>

                        {/* Dynamic Letter Body with all fields & variables resolved */}
                        <div className={styles.previewDocBody}>
                          {renderPlaceholders(appointmentConfig.content, activeCompany, templateVariables)}
                        </div>

                        {/* Candidate Acceptance & Signatory Box */}
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: '36px', paddingTop: '16px', borderTop: '1px dashed #cbd5e1' }}>
                          <div>
                            <div style={{ width: '130px', borderTop: '1px solid #475569', marginBottom: '6px' }} />
                            <div style={{ fontSize: '11px', fontWeight: 700, color: '#0f172a' }}>{templateVariables['{{signatoryName}}'] || 'Authorized Signatory'}</div>
                            <div style={{ fontSize: '10px', color: '#64748b' }}>{templateVariables['{{signatoryDesignation}}'] || 'Director - Human Resources'} - For {templateVariables['{{companyName}}'] || activeCompName}</div>
                          </div>
                          <div style={{ textAlign: 'right' }}>
                            <div style={{ width: '130px', borderTop: '1px solid #475569', marginBottom: '6px', marginLeft: 'auto' }} />
                            <div style={{ fontSize: '11px', fontWeight: 700, color: '#0f172a' }}>Candidate Acceptance Signature</div>
                            <div style={{ fontSize: '10px', color: '#64748b' }}>{templateVariables['{{employeeName}}'] || 'Rahul Kumar'} ({templateVariables['{{employeeCode}}'] || 'RR-1042'})</div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
          )}

          {/* 4. JOINING LETTER TAB */}
          {activeTab === 'joining-letter' && (
            <div className={styles.editorLayout}>
                {/* Left: Template Content Editor */}
                <div className={styles.configCard}>
                  <div className={styles.cardHeader}>
                    <div className={styles.cardTitleWrap}>
                      <h2 className={styles.cardTitle}>Joining Letter Template</h2>
                      <p className={styles.cardSubtitle}>Configure onboarding confirmation, station/site instructions and supervisor assignment.</p>
                    </div>
                    <StatusBadge status={joiningConfig.status} />
                  </div>

                  <div className={styles.cardBody}>
                    <div className={styles.formGrid}>
                      <div className={styles.formGroup}>
                        <label className={styles.label}>Template Title</label>
                        <input 
                          type="text" 
                          className={styles.input}
                          value={joiningConfig.templateName}
                          onChange={(e) => setJoiningConfig({ ...joiningConfig, templateName: e.target.value })}
                        />
                      </div>
                      <div className={styles.formGroup}>
                        <label className={styles.label}>Template Status</label>
                        <select 
                          className={styles.select}
                          value={joiningConfig.status}
                          onChange={(e) => setJoiningConfig({ ...joiningConfig, status: e.target.value })}
                        >
                          <option value="Active">Active</option>
                          <option value="Inactive">Inactive</option>
                          <option value="Draft">Draft</option>
                        </select>
                      </div>
                    </div>

                    <div className={styles.formGroup}>
                      <label className={styles.label}>Document Heading</label>
                      <input 
                        type="text" 
                        className={styles.input}
                        value={joiningConfig.headerTitle}
                        onChange={(e) => setJoiningConfig({ ...joiningConfig, headerTitle: e.target.value })}
                      />
                    </div>

                    {/* Placeholders Helper Panel */}
                    <div className={styles.placeholdersPanel}>
                      <div className={styles.placeholdersHeader}>
                        <span>Insert Dynamic Placeholders (Click to insert at cursor)</span>
                        <Sparkles size={14} color="#6366f1" />
                      </div>
                      <div className={styles.placeholdersPills}>
                        {allPlaceholders.map((p) => (
                          <button
                            key={p.key}
                            type="button"
                            className={styles.placeholderPill}
                            onClick={() => insertPlaceholderIntoLetter(p.key, setJoiningConfig, joiningConfig)}
                          >
                            <span>{p.key}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className={styles.formGroup}>
                      <label className={styles.label}>Letter Body Content</label>
                      <textarea 
                        ref={letterTextareaRef}
                        className={styles.textarea}
                        rows={14}
                        value={joiningConfig.content}
                        onChange={(e) => setJoiningConfig({ ...joiningConfig, content: e.target.value })}
                      />
                    </div>
                  </div>

                  <div className={styles.cardFooter}>
                    <div className={styles.footerLeft}>
                      Last updated: <strong>{joiningConfig.lastUpdated || 'Not configured'}</strong>
                    </div>
                    {allowEditTpl && (
                      <div className={styles.footerActions}>
                        <button type="button" className={styles.btnSecondary} onClick={resetJoining}>
                          <RotateCcw size={14} />
                          <span>Reset</span>
                        </button>
                        <button type="button" className={styles.btnPrimary} onClick={saveJoining}>
                          <Save size={14} />
                          <span>Save Template</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Right: Real-time Printable Letter Preview */}
                <div className={styles.configCard}>
                  <div className={styles.cardHeader}>
                    <div className={styles.cardTitleWrap}>
                      <h3 className={styles.cardTitle}>Document Preview</h3>
                      <p className={styles.cardSubtitle}>Live resolution with dynamic variables &amp; {templateVariables['{{companyName}}'] || activeCompName} branding</p>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <button 
                        type="button" 
                        className={styles.btnSecondary}
                        onClick={() => setShowVariablesPanel(!showVariablesPanel)}
                        title="Set dynamic variable values in real-time"
                        style={{ fontSize: '12px' }}
                      >
                        <SlidersHorizontal size={13} />
                        <span>{showVariablesPanel ? 'Close Variables' : 'Set Variable Values'}</span>
                      </button>
                      <button 
                        type="button" 
                        className={styles.btnOutlinePrimary}
                        onClick={() => generateLetterPdf({
                          title: joiningConfig.headerTitle || 'JOINING CONFIRMATION',
                          company: {
                            ...activeCompany,
                            name: templateVariables['{{companyName}}'] || activeCompName,
                            address: templateVariables['{{companyAddress}}'] || activeCompAddress,
                            email: templateVariables['{{companyEmail}}'] || activeCompEmail,
                            phone: templateVariables['{{companyPhone}}'] || activeCompPhone,
                            gstin: templateVariables['{{companyGstin}}'] || activeCompGstin,
                            pan: templateVariables['{{companyPan}}'] || activeCompPan,
                            signatoryName: templateVariables['{{signatoryName}}'] || activeCompany?.signatoryName || 'Amitabh Sharma',
                            signatoryDesignation: templateVariables['{{signatoryDesignation}}'] || activeCompany?.signatoryDesignation || 'Director - Human Resources',
                            logo: activeCompLogo || activeCompany?.logo
                          },
                          content: renderPlaceholders(joiningConfig.content, activeCompany, templateVariables),
                          employeeName: templateVariables['{{employeeName}}'] || 'Rahul Kumar',
                          employeeCode: templateVariables['{{employeeCode}}'] || 'EMP-018',
                          letterType: 'joining-letter',
                          issueDate: templateVariables['{{currentDate}}'] || new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
                          referenceNo: `REF: JOIN/${activeCompany?.code || activeCompInitials}/${new Date().getFullYear()}/018`,
                          mode: 'print'
                        })}
                        title="Print Official Letter"
                      >
                        <Printer size={13} />
                        <span>Print Letter</span>
                      </button>
                      <button 
                        type="button" 
                        className={styles.btnPrimary}
                        onClick={() => generateLetterPdf({
                          title: joiningConfig.headerTitle || 'JOINING CONFIRMATION',
                          company: {
                            ...activeCompany,
                            name: templateVariables['{{companyName}}'] || activeCompName,
                            address: templateVariables['{{companyAddress}}'] || activeCompAddress,
                            email: templateVariables['{{companyEmail}}'] || activeCompEmail,
                            phone: templateVariables['{{companyPhone}}'] || activeCompPhone,
                            gstin: templateVariables['{{companyGstin}}'] || activeCompGstin,
                            pan: templateVariables['{{companyPan}}'] || activeCompPan,
                            signatoryName: templateVariables['{{signatoryName}}'] || activeCompany?.signatoryName || 'Amitabh Sharma',
                            signatoryDesignation: templateVariables['{{signatoryDesignation}}'] || activeCompany?.signatoryDesignation || 'Director - Human Resources',
                            logo: activeCompLogo || activeCompany?.logo
                          },
                          content: renderPlaceholders(joiningConfig.content, activeCompany, templateVariables),
                          employeeName: templateVariables['{{employeeName}}'] || 'Rahul Kumar',
                          employeeCode: templateVariables['{{employeeCode}}'] || 'EMP-018',
                          letterType: 'joining-letter',
                          issueDate: templateVariables['{{currentDate}}'] || new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
                          referenceNo: `REF: JOIN/${activeCompany?.code || activeCompInitials}/${new Date().getFullYear()}/018`,
                          mode: 'download'
                        })}
                        title="Download Official PDF"
                      >
                        <Download size={13} />
                        <span>Download PDF</span>
                      </button>
                    </div>
                  </div>

                  <div className={styles.cardBody} style={{ background: '#f8fafc' }}>
                    {/* Dynamic Template Variables Customizer */}
                    {renderVariablesCustomizer()}

                    <div className={styles.previewPaper}>
                      <div className={styles.previewWatermark}>{joiningConfig.headerTitle || 'JOINING'}</div>
                      <div>
                        {/* Dynamic Corporate Letterhead Header */}
                        <div className={styles.previewPaperHeader}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                            {activeCompLogo ? (
                              <img
                                src={activeCompLogo}
                                alt={templateVariables['{{companyName}}'] || activeCompName}
                                style={{
                                  maxHeight: '52px',
                                  maxWidth: '160px',
                                  width: 'auto',
                                  height: 'auto',
                                  objectFit: 'contain',
                                  flexShrink: 0
                                }}
                              />
                            ) : (
                              <div
                                style={{
                                  width: '46px',
                                  height: '46px',
                                  borderRadius: '8px',
                                  background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)',
                                  color: '#38bdf8',
                                  fontWeight: 800,
                                  fontSize: '15px',
                                  letterSpacing: '0.05em',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  flexShrink: 0,
                                  boxShadow: '0 2px 6px rgba(0,0,0,0.1)'
                                }}
                              >
                                <span>{activeCompInitials}</span>
                              </div>
                            )}

                            <div>
                              <h3 style={{ margin: '0 0 3px', fontSize: '16px', fontWeight: 800, color: '#0f172a', letterSpacing: '-0.01em', textTransform: 'uppercase' }}>
                                {templateVariables['{{companyName}}'] || activeCompName}
                              </h3>
                              <p style={{ margin: 0, fontSize: '11px', color: '#64748b', lineHeight: 1.35, maxWidth: '340px' }}>
                                {templateVariables['{{companyAddress}}'] || activeCompAddress}
                              </p>
                              {((templateVariables['{{companyEmail}}'] || activeCompEmail) || (templateVariables['{{companyPhone}}'] || activeCompPhone)) && (
                                <p style={{ margin: '3px 0 0', fontSize: '10px', color: '#94a3b8' }}>
                                  {[templateVariables['{{companyEmail}}'] || activeCompEmail, templateVariables['{{companyPhone}}'] || activeCompPhone].filter(Boolean).join(' • ')}
                                </p>
                              )}
                              {((templateVariables['{{companyGstin}}'] || activeCompGstin) || (templateVariables['{{companyPan}}'] || activeCompPan)) && (
                                <p style={{ margin: '2px 0 0', fontSize: '9.5px', color: '#94a3b8' }}>
                                  {[
                                    (templateVariables['{{companyGstin}}'] || activeCompGstin) ? `GSTIN: ${templateVariables['{{companyGstin}}'] || activeCompGstin}` : '',
                                    (templateVariables['{{companyPan}}'] || activeCompPan) ? `PAN: ${templateVariables['{{companyPan}}'] || activeCompPan}` : ''
                                  ].filter(Boolean).join(' | ')}
                                </p>
                              )}
                            </div>
                          </div>

                          <div style={{ textAlign: 'right', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '3px', flexShrink: 0 }}>
                            <div className={styles.previewDocTitle}>{joiningConfig.headerTitle || 'JOINING LETTER'}</div>
                            <span style={{ fontSize: '10.5px', color: '#64748b', fontWeight: 500 }}>
                              Date: {templateVariables['{{currentDate}}'] || new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}
                            </span>
                            <span style={{ fontSize: '9px', fontFamily: 'monospace', color: '#94a3b8', background: '#f1f5f9', padding: '2px 6px', borderRadius: '4px' }}>
                              REF: JOIN/{activeCompany?.code || activeCompInitials}/${new Date().getFullYear()}/018
                            </span>
                          </div>
                        </div>

                        {/* Dynamic Letter Body */}
                        <div className={styles.previewDocBody}>
                          {renderPlaceholders(joiningConfig.content, activeCompany, templateVariables)}
                        </div>

                        {/* Authorized Signatory Box */}
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: '36px', paddingTop: '16px', borderTop: '1px dashed #cbd5e1' }}>
                          <div>
                            <div style={{ width: '130px', borderTop: '1px solid #475569', marginBottom: '6px' }} />
                            <div style={{ fontSize: '11px', fontWeight: 700, color: '#0f172a' }}>{templateVariables['{{signatoryName}}'] || 'Authorized Signatory'}</div>
                            <div style={{ fontSize: '10px', color: '#64748b' }}>{templateVariables['{{signatoryDesignation}}'] || 'Director - Human Resources'} - For {templateVariables['{{companyName}}'] || activeCompName}</div>
                          </div>
                          <div style={{ textAlign: 'right' }}>
                            <div style={{ width: '130px', borderTop: '1px solid #475569', marginBottom: '6px', marginLeft: 'auto' }} />
                            <div style={{ fontSize: '11px', fontWeight: 700, color: '#0f172a' }}>Employee Acknowledgement</div>
                            <div style={{ fontSize: '10px', color: '#64748b' }}>Signature &amp; Date ({templateVariables['{{employeeName}}'] || 'Rahul Kumar'})</div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
          )}

          {/* 5. EXPERIENCE LETTER TAB */}
          {activeTab === 'experience-letter' && (
            <div className={styles.editorLayout}>
                {/* Left: Template Content Editor */}
                <div className={styles.configCard}>
                  <div className={styles.cardHeader}>
                    <div className={styles.cardTitleWrap}>
                      <h2 className={styles.cardTitle}>Experience Certificate Template</h2>
                      <p className={styles.cardSubtitle}>Configure employment duration certification, conduct statements, and relieving sign-offs.</p>
                    </div>
                    <StatusBadge status={experienceConfig.status} />
                  </div>

                  <div className={styles.cardBody}>
                    <div className={styles.formGrid}>
                      <div className={styles.formGroup}>
                        <label className={styles.label}>Template Title</label>
                        <input 
                          type="text" 
                          className={styles.input}
                          value={experienceConfig.templateName}
                          onChange={(e) => setExperienceConfig({ ...experienceConfig, templateName: e.target.value })}
                        />
                      </div>
                      <div className={styles.formGroup}>
                        <label className={styles.label}>Template Status</label>
                        <select 
                          className={styles.select}
                          value={experienceConfig.status}
                          onChange={(e) => setExperienceConfig({ ...experienceConfig, status: e.target.value })}
                        >
                          <option value="Active">Active</option>
                          <option value="Inactive">Inactive</option>
                          <option value="Draft">Draft</option>
                        </select>
                      </div>
                    </div>

                    <div className={styles.formGroup}>
                      <label className={styles.label}>Document Heading</label>
                      <input 
                        type="text" 
                        className={styles.input}
                        value={experienceConfig.headerTitle}
                        onChange={(e) => setExperienceConfig({ ...experienceConfig, headerTitle: e.target.value })}
                      />
                    </div>

                    {/* Placeholders Helper Panel */}
                    <div className={styles.placeholdersPanel}>
                      <div className={styles.placeholdersHeader}>
                        <span>Insert Dynamic Placeholders (Click to insert at cursor)</span>
                        <Sparkles size={14} color="#6366f1" />
                      </div>
                      <div className={styles.placeholdersPills}>
                        {allPlaceholders.map((p) => (
                          <button
                            key={p.key}
                            type="button"
                            className={styles.placeholderPill}
                            onClick={() => insertPlaceholderIntoLetter(p.key, setExperienceConfig, experienceConfig)}
                          >
                            <span>{p.key}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className={styles.formGroup}>
                      <label className={styles.label}>Certificate Body Content</label>
                      <textarea 
                        ref={letterTextareaRef}
                        className={styles.textarea}
                        rows={14}
                        value={experienceConfig.content}
                        onChange={(e) => setExperienceConfig({ ...experienceConfig, content: e.target.value })}
                      />
                    </div>
                  </div>

                  <div className={styles.cardFooter}>
                    <div className={styles.footerLeft}>
                      Last updated: <strong>{experienceConfig.lastUpdated || 'Not configured'}</strong>
                    </div>
                    {allowEditTpl && (
                      <div className={styles.footerActions}>
                        <button type="button" className={styles.btnSecondary} onClick={resetExperience}>
                          <RotateCcw size={14} />
                          <span>Reset</span>
                        </button>
                        <button type="button" className={styles.btnPrimary} onClick={saveExperience}>
                          <Save size={14} />
                          <span>Save Template</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Right: Real-time Printable Letter Preview */}
                <div className={styles.configCard}>
                  <div className={styles.cardHeader}>
                    <div className={styles.cardTitleWrap}>
                      <h3 className={styles.cardTitle}>Document Preview</h3>
                      <p className={styles.cardSubtitle}>Official Service Certificate format with {templateVariables['{{companyName}}'] || activeCompName} branding</p>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <button 
                        type="button" 
                        className={styles.btnSecondary}
                        onClick={() => setShowVariablesPanel(!showVariablesPanel)}
                        title="Set dynamic variable values in real-time"
                        style={{ fontSize: '12px' }}
                      >
                        <SlidersHorizontal size={13} />
                        <span>{showVariablesPanel ? 'Close Variables' : 'Set Variable Values'}</span>
                      </button>
                      <button 
                        type="button" 
                        className={styles.btnOutlinePrimary}
                        onClick={() => generateLetterPdf({
                          title: experienceConfig.headerTitle || 'EXPERIENCE CERTIFICATE',
                          company: {
                            ...activeCompany,
                            name: templateVariables['{{companyName}}'] || activeCompName,
                            address: templateVariables['{{companyAddress}}'] || activeCompAddress,
                            email: templateVariables['{{companyEmail}}'] || activeCompEmail,
                            phone: templateVariables['{{companyPhone}}'] || activeCompPhone,
                            gstin: templateVariables['{{companyGstin}}'] || activeCompGstin,
                            pan: templateVariables['{{companyPan}}'] || activeCompPan,
                            signatoryName: templateVariables['{{signatoryName}}'] || activeCompany?.signatoryName || 'Amitabh Sharma',
                            signatoryDesignation: templateVariables['{{signatoryDesignation}}'] || activeCompany?.signatoryDesignation || 'Director - Human Resources',
                            logo: activeCompLogo || activeCompany?.logo
                          },
                          content: renderPlaceholders(experienceConfig.content, activeCompany, templateVariables),
                          employeeName: templateVariables['{{employeeName}}'] || 'Rahul Kumar',
                          employeeCode: templateVariables['{{employeeCode}}'] || 'RR-1042',
                          letterType: 'experience-letter',
                          issueDate: templateVariables['{{currentDate}}'] || new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
                          referenceNo: `REF: EXP/${activeCompany?.code || activeCompInitials}/${new Date().getFullYear()}/056`,
                          mode: 'print'
                        })}
                        title="Print Official Certificate"
                      >
                        <Printer size={13} />
                        <span>Print Certificate</span>
                      </button>
                      <button 
                        type="button" 
                        className={styles.btnPrimary}
                        onClick={() => generateLetterPdf({
                          title: experienceConfig.headerTitle || 'EXPERIENCE CERTIFICATE',
                          company: {
                            ...activeCompany,
                            name: templateVariables['{{companyName}}'] || activeCompName,
                            address: templateVariables['{{companyAddress}}'] || activeCompAddress,
                            email: templateVariables['{{companyEmail}}'] || activeCompEmail,
                            phone: templateVariables['{{companyPhone}}'] || activeCompPhone,
                            gstin: templateVariables['{{companyGstin}}'] || activeCompGstin,
                            pan: templateVariables['{{companyPan}}'] || activeCompPan,
                            signatoryName: templateVariables['{{signatoryName}}'] || activeCompany?.signatoryName || 'Amitabh Sharma',
                            signatoryDesignation: templateVariables['{{signatoryDesignation}}'] || activeCompany?.signatoryDesignation || 'Director - Human Resources',
                            logo: activeCompLogo || activeCompany?.logo
                          },
                          content: renderPlaceholders(experienceConfig.content, activeCompany, templateVariables),
                          employeeName: templateVariables['{{employeeName}}'] || 'Rahul Kumar',
                          employeeCode: templateVariables['{{employeeCode}}'] || 'RR-1042',
                          letterType: 'experience-letter',
                          issueDate: templateVariables['{{currentDate}}'] || new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
                          referenceNo: `REF: EXP/${activeCompany?.code || activeCompInitials}/${new Date().getFullYear()}/056`,
                          mode: 'download'
                        })}
                        title="Download Official PDF"
                      >
                        <Download size={13} />
                        <span>Download PDF</span>
                      </button>
                    </div>
                  </div>

                  <div className={styles.cardBody} style={{ background: '#f8fafc' }}>
                    {/* Dynamic Template Variables Customizer */}
                    {renderVariablesCustomizer()}

                    <div className={styles.previewPaper}>
                      <div className={styles.previewWatermark}>EXPERIENCE</div>
                      <div>
                        <div className={styles.previewPaperHeader}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                            {activeCompLogo ? (
                              <img
                                src={activeCompLogo}
                                alt={templateVariables['{{companyName}}'] || activeCompName}
                                style={{
                                  maxHeight: '52px',
                                  maxWidth: '160px',
                                  width: 'auto',
                                  height: 'auto',
                                  objectFit: 'contain',
                                  flexShrink: 0
                                }}
                              />
                            ) : (
                              <div
                                style={{
                                  width: '46px',
                                  height: '46px',
                                  borderRadius: '8px',
                                  background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)',
                                  color: '#38bdf8',
                                  fontWeight: 800,
                                  fontSize: '15px',
                                  letterSpacing: '0.05em',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  flexShrink: 0,
                                  boxShadow: '0 2px 6px rgba(0,0,0,0.1)'
                                }}
                              >
                                <span>{activeCompInitials}</span>
                              </div>
                            )}
                            <div>
                              <h3 style={{ margin: '0 0 3px', fontSize: '16px', fontWeight: 800, color: '#0f172a', textTransform: 'uppercase' }}>
                                {templateVariables['{{companyName}}'] || activeCompName}
                              </h3>
                              <p style={{ margin: 0, fontSize: '11px', color: '#64748b' }}>
                                {templateVariables['{{companyAddress}}'] || activeCompAddress}
                              </p>
                              {((templateVariables['{{companyEmail}}'] || activeCompEmail) || (templateVariables['{{companyPhone}}'] || activeCompPhone)) && (
                                <p style={{ margin: '3px 0 0', fontSize: '10px', color: '#94a3b8' }}>
                                  {[templateVariables['{{companyEmail}}'] || activeCompEmail, templateVariables['{{companyPhone}}'] || activeCompPhone].filter(Boolean).join(' • ')}
                                </p>
                              )}
                              {((templateVariables['{{companyGstin}}'] || activeCompGstin) || (templateVariables['{{companyPan}}'] || activeCompPan)) && (
                                <p style={{ margin: '2px 0 0', fontSize: '9.5px', color: '#94a3b8' }}>
                                  {[
                                    (templateVariables['{{companyGstin}}'] || activeCompGstin) ? `GSTIN: ${templateVariables['{{companyGstin}}'] || activeCompGstin}` : '',
                                    (templateVariables['{{companyPan}}'] || activeCompPan) ? `PAN: ${templateVariables['{{companyPan}}'] || activeCompPan}` : ''
                                  ].filter(Boolean).join(' | ')}
                                </p>
                              )}
                            </div>
                          </div>
                          <div style={{ textAlign: 'right' }}>
                            <div className={styles.previewDocTitle}>{experienceConfig.headerTitle}</div>
                            <span style={{ fontSize: '10.5px', color: '#64748b' }}>
                              Date: {templateVariables['{{currentDate}}'] || new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}
                            </span>
                            <div style={{ fontSize: '9px', fontFamily: 'monospace', color: '#94a3b8', background: '#f1f5f9', padding: '2px 6px', borderRadius: '4px', marginTop: '3px' }}>
                              REF: EXP/{activeCompany?.code || activeCompInitials}/${new Date().getFullYear()}/056
                            </div>
                          </div>
                        </div>

                        <div className={styles.previewDocBody}>
                          {renderPlaceholders(experienceConfig.content, activeCompany, templateVariables)}
                        </div>

                        {/* Signatory Box */}
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: '36px', paddingTop: '16px', borderTop: '1px dashed #cbd5e1' }}>
                          <div>
                            <div style={{ width: '130px', borderTop: '1px solid #475569', marginBottom: '6px' }} />
                            <div style={{ fontSize: '11px', fontWeight: 700, color: '#0f172a' }}>{templateVariables['{{signatoryName}}'] || 'Authorized Signatory'}</div>
                            <div style={{ fontSize: '10px', color: '#64748b' }}>{templateVariables['{{signatoryDesignation}}'] || 'Director - Human Resources'} - For {templateVariables['{{companyName}}'] || activeCompName}</div>
                          </div>
                          <div style={{ textAlign: 'right' }}>
                            <div style={{ fontSize: '11px', fontWeight: 600, color: '#64748b' }}>Employee Name: {templateVariables['{{employeeName}}'] || 'Rahul Kumar'}</div>
                            <div style={{ fontSize: '10px', color: '#94a3b8' }}>ID: {templateVariables['{{employeeCode}}'] || 'RR-1042'}</div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
          )}

          {/* 6. FULL & FINAL LETTER TAB */}
          {activeTab === 'full-final-letter' && (
            <div className={styles.editorLayout}>
                {/* Left: Template Content Editor */}
                <div className={styles.configCard}>
                  <div className={styles.cardHeader}>
                    <div className={styles.cardTitleWrap}>
                      <h2 className={styles.cardTitle}>Full &amp; Final Statement Template</h2>
                      <p className={styles.cardSubtitle}>Configure exit settlement statement layout, dues clearance acknowledgment and signatory block.</p>
                    </div>
                    <StatusBadge status={fullFinalConfig.status} />
                  </div>

                  <div className={styles.cardBody}>
                    <div className={styles.formGrid}>
                      <div className={styles.formGroup}>
                        <label className={styles.label}>Template Title</label>
                        <input 
                          type="text" 
                          className={styles.input}
                          value={fullFinalConfig.templateName}
                          onChange={(e) => setFullFinalConfig({ ...fullFinalConfig, templateName: e.target.value })}
                        />
                      </div>
                      <div className={styles.formGroup}>
                        <label className={styles.label}>Template Status</label>
                        <select 
                          className={styles.select}
                          value={fullFinalConfig.status}
                          onChange={(e) => setFullFinalConfig({ ...fullFinalConfig, status: e.target.value })}
                        >
                          <option value="Active">Active</option>
                          <option value="Inactive">Inactive</option>
                          <option value="Draft">Draft</option>
                        </select>
                      </div>
                    </div>

                    <div className={styles.formGroup}>
                      <label className={styles.label}>Document Heading</label>
                      <input 
                        type="text" 
                        className={styles.input}
                        value={fullFinalConfig.headerTitle}
                        onChange={(e) => setFullFinalConfig({ ...fullFinalConfig, headerTitle: e.target.value })}
                      />
                    </div>

                    {/* Placeholders Helper Panel */}
                    <div className={styles.placeholdersPanel}>
                      <div className={styles.placeholdersHeader}>
                        <span>Insert Dynamic Placeholders (Click to insert at cursor)</span>
                        <Sparkles size={14} color="#6366f1" />
                      </div>
                      <div className={styles.placeholdersPills}>
                        {allPlaceholders.map((p) => (
                          <button
                            key={p.key}
                            type="button"
                            className={styles.placeholderPill}
                            onClick={() => insertPlaceholderIntoLetter(p.key, setFullFinalConfig, fullFinalConfig)}
                          >
                            <span>{p.key}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className={styles.formGroup}>
                      <label className={styles.label}>Settlement Statement Body</label>
                      <textarea 
                        ref={letterTextareaRef}
                        className={styles.textarea}
                        rows={14}
                        value={fullFinalConfig.content}
                        onChange={(e) => setFullFinalConfig({ ...fullFinalConfig, content: e.target.value })}
                      />
                    </div>
                  </div>

                  <div className={styles.cardFooter}>
                    <div className={styles.footerLeft}>
                      Last updated: <strong>{fullFinalConfig.lastUpdated || 'Not configured'}</strong>
                    </div>
                    {allowEditTpl && (
                      <div className={styles.footerActions}>
                        <button type="button" className={styles.btnSecondary} onClick={resetFullFinal}>
                          <RotateCcw size={14} />
                          <span>Reset</span>
                        </button>
                        <button type="button" className={styles.btnPrimary} onClick={saveFullFinal}>
                          <Save size={14} />
                          <span>Save Template</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Right: Real-time Printable Letter Preview */}
                <div className={styles.configCard}>
                  <div className={styles.cardHeader}>
                    <div className={styles.cardTitleWrap}>
                      <h3 className={styles.cardTitle}>Document Preview</h3>
                      <p className={styles.cardSubtitle}>Full &amp; Final Settlement Clearance Slip with {templateVariables['{{companyName}}'] || activeCompName} branding</p>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <button 
                        type="button" 
                        className={styles.btnSecondary}
                        onClick={() => setShowVariablesPanel(!showVariablesPanel)}
                        title="Set dynamic variable values in real-time"
                        style={{ fontSize: '12px' }}
                      >
                        <SlidersHorizontal size={13} />
                        <span>{showVariablesPanel ? 'Close Variables' : 'Set Variable Values'}</span>
                      </button>
                      <button 
                        type="button" 
                        className={styles.btnOutlinePrimary}
                        onClick={() => generateLetterPdf({
                          title: fullFinalConfig.headerTitle || 'FULL & FINAL SETTLEMENT',
                          company: {
                            ...activeCompany,
                            name: templateVariables['{{companyName}}'] || activeCompName,
                            address: templateVariables['{{companyAddress}}'] || activeCompAddress,
                            email: templateVariables['{{companyEmail}}'] || activeCompEmail,
                            phone: templateVariables['{{companyPhone}}'] || activeCompPhone,
                            gstin: templateVariables['{{companyGstin}}'] || activeCompGstin,
                            pan: templateVariables['{{companyPan}}'] || activeCompPan,
                            signatoryName: templateVariables['{{signatoryName}}'] || activeCompany?.signatoryName || 'Amitabh Sharma',
                            signatoryDesignation: templateVariables['{{signatoryDesignation}}'] || activeCompany?.signatoryDesignation || 'Director - Human Resources',
                            logo: activeCompLogo || activeCompany?.logo
                          },
                          content: renderPlaceholders(fullFinalConfig.content, activeCompany, templateVariables),
                          employeeName: templateVariables['{{employeeName}}'] || 'Rahul Kumar',
                          employeeCode: templateVariables['{{employeeCode}}'] || 'EMP-009',
                          letterType: 'full-final-letter',
                          issueDate: templateVariables['{{currentDate}}'] || new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
                          referenceNo: `REF: FNF/${activeCompany?.code || activeCompInitials}/${new Date().getFullYear()}/009`,
                          mode: 'print'
                        })}
                        title="Print Official Statement"
                      >
                        <Printer size={13} />
                        <span>Print Statement</span>
                      </button>
                      <button 
                        type="button" 
                        className={styles.btnPrimary}
                        onClick={() => generateLetterPdf({
                          title: fullFinalConfig.headerTitle || 'FULL & FINAL SETTLEMENT',
                          company: {
                            ...activeCompany,
                            name: templateVariables['{{companyName}}'] || activeCompName,
                            address: templateVariables['{{companyAddress}}'] || activeCompAddress,
                            email: templateVariables['{{companyEmail}}'] || activeCompEmail,
                            phone: templateVariables['{{companyPhone}}'] || activeCompPhone,
                            gstin: templateVariables['{{companyGstin}}'] || activeCompGstin,
                            pan: templateVariables['{{companyPan}}'] || activeCompPan,
                            signatoryName: templateVariables['{{signatoryName}}'] || activeCompany?.signatoryName || 'Amitabh Sharma',
                            signatoryDesignation: templateVariables['{{signatoryDesignation}}'] || activeCompany?.signatoryDesignation || 'Director - Human Resources',
                            logo: activeCompLogo || activeCompany?.logo
                          },
                          content: renderPlaceholders(fullFinalConfig.content, activeCompany, templateVariables),
                          employeeName: templateVariables['{{employeeName}}'] || 'Rahul Kumar',
                          employeeCode: templateVariables['{{employeeCode}}'] || 'EMP-009',
                          letterType: 'full-final-letter',
                          issueDate: templateVariables['{{currentDate}}'] || new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
                          referenceNo: `REF: FNF/${activeCompany?.code || activeCompInitials}/${new Date().getFullYear()}/009`,
                          mode: 'download'
                        })}
                        title="Download Official PDF"
                      >
                        <Download size={13} />
                        <span>Download PDF</span>
                      </button>
                    </div>
                  </div>

                  <div className={styles.cardBody} style={{ background: '#f8fafc' }}>
                    {/* Dynamic Template Variables Customizer */}
                    {renderVariablesCustomizer()}

                    <div className={styles.previewPaper}>
                      <div className={styles.previewWatermark}>F&amp;F CLEARANCE</div>
                      <div>
                        <div className={styles.previewPaperHeader}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                            {activeCompLogo ? (
                              <img
                                src={activeCompLogo}
                                alt={templateVariables['{{companyName}}'] || activeCompName}
                                style={{
                                  maxHeight: '52px',
                                  maxWidth: '160px',
                                  width: 'auto',
                                  height: 'auto',
                                  objectFit: 'contain',
                                  flexShrink: 0
                                }}
                              />
                            ) : (
                              <div
                                style={{
                                  width: '46px',
                                  height: '46px',
                                  borderRadius: '8px',
                                  background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)',
                                  color: '#38bdf8',
                                  fontWeight: 800,
                                  fontSize: '15px',
                                  letterSpacing: '0.05em',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  flexShrink: 0,
                                  boxShadow: '0 2px 6px rgba(0,0,0,0.1)'
                                }}
                              >
                                <span>{activeCompInitials}</span>
                              </div>
                            )}
                            <div>
                              <h3 style={{ margin: '0 0 3px', fontSize: '16px', fontWeight: 800, color: '#0f172a', textTransform: 'uppercase' }}>
                                {templateVariables['{{companyName}}'] || activeCompName}
                              </h3>
                              <p style={{ margin: 0, fontSize: '11px', color: '#64748b' }}>
                                {templateVariables['{{companyAddress}}'] || activeCompAddress}
                              </p>
                              {((templateVariables['{{companyEmail}}'] || activeCompEmail) || (templateVariables['{{companyPhone}}'] || activeCompPhone)) && (
                                <p style={{ margin: '3px 0 0', fontSize: '10px', color: '#94a3b8' }}>
                                  {[templateVariables['{{companyEmail}}'] || activeCompEmail, templateVariables['{{companyPhone}}'] || activeCompPhone].filter(Boolean).join(' • ')}
                                </p>
                              )}
                              {((templateVariables['{{companyGstin}}'] || activeCompGstin) || (templateVariables['{{companyPan}}'] || activeCompPan)) && (
                                <p style={{ margin: '2px 0 0', fontSize: '9.5px', color: '#94a3b8' }}>
                                  {[
                                    (templateVariables['{{companyGstin}}'] || activeCompGstin) ? `GSTIN: ${templateVariables['{{companyGstin}}'] || activeCompGstin}` : '',
                                    (templateVariables['{{companyPan}}'] || activeCompPan) ? `PAN: ${templateVariables['{{companyPan}}'] || activeCompPan}` : ''
                                  ].filter(Boolean).join(' | ')}
                                </p>
                              )}
                            </div>
                          </div>
                          <div style={{ textAlign: 'right' }}>
                            <div className={styles.previewDocTitle}>{fullFinalConfig.headerTitle}</div>
                            <span style={{ fontSize: '10.5px', color: '#64748b' }}>
                              Date: {templateVariables['{{currentDate}}'] || new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}
                            </span>
                            <div style={{ fontSize: '9px', fontFamily: 'monospace', color: '#94a3b8', background: '#f1f5f9', padding: '2px 6px', borderRadius: '4px', marginTop: '3px' }}>
                              REF: FNF/{activeCompany?.code || activeCompInitials}/${new Date().getFullYear()}/009
                            </div>
                          </div>
                        </div>

                        <div className={styles.previewDocBody}>
                          {renderPlaceholders(fullFinalConfig.content, activeCompany, templateVariables)}
                        </div>

                        {/* Signatory Box */}
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: '36px', paddingTop: '16px', borderTop: '1px dashed #cbd5e1' }}>
                          <div>
                            <div style={{ width: '130px', borderTop: '1px solid #475569', marginBottom: '6px' }} />
                            <div style={{ fontSize: '11px', fontWeight: 700, color: '#0f172a' }}>{templateVariables['{{signatoryName}}'] || 'Authorized Signatory'}</div>
                            <div style={{ fontSize: '10px', color: '#64748b' }}>{templateVariables['{{signatoryDesignation}}'] || 'Authorized Officer'} - For {templateVariables['{{companyName}}'] || activeCompName}</div>
                          </div>
                          <div style={{ textAlign: 'right' }}>
                            <div style={{ width: '130px', borderTop: '1px solid #475569', marginBottom: '6px', marginLeft: 'auto' }} />
                            <div style={{ fontSize: '11px', fontWeight: 700, color: '#0f172a' }}>Employee Dues Cleared</div>
                            <div style={{ fontSize: '10px', color: '#64748b' }}>{templateVariables['{{employeeName}}'] || 'Rahul Kumar'} ({templateVariables['{{employeeCode}}'] || 'RR-1042'})</div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
          )}

          {/* CUSTOM LETTER TEMPLATE EDITOR TAB */}
          {activeCustomTemplate && customEditorConfig && (
            <div className={styles.editorLayout}>
              {/* Left: Custom Letter Editor */}
              <div className={styles.configCard}>
                <div className={styles.cardHeader}>
                  <div className={styles.cardTitleWrap}>
                    <h2 className={styles.cardTitle}>{customEditorConfig.templateName} Configuration</h2>
                    <p className={styles.cardSubtitle}>Edit letter heading, reference code, status, and body clauses with dynamic placeholders</p>
                  </div>
                  <StatusBadge status={customEditorConfig.status || 'Active'} />
                </div>

                <div className={styles.cardBody}>
                  <div className={styles.formGrid}>
                    <div className={styles.formGroup}>
                      <label className={styles.label}>Template Name</label>
                      <input
                        type="text"
                        className={styles.input}
                        value={customEditorConfig.templateName}
                        onChange={(e) => setCustomEditorConfig({ ...customEditorConfig, templateName: e.target.value })}
                      />
                    </div>
                    <div className={styles.formGroup}>
                      <label className={styles.label}>Status</label>
                      <select
                        className={styles.select}
                        value={customEditorConfig.status || 'Active'}
                        onChange={(e) => setCustomEditorConfig({ ...customEditorConfig, status: e.target.value })}
                      >
                        <option value="Active">Active</option>
                        <option value="Inactive">Inactive</option>
                        <option value="Draft">Draft</option>
                      </select>
                    </div>
                  </div>

                  <div className={styles.formGrid}>
                    <div className={styles.formGroup}>
                      <label className={styles.label}>Document Heading</label>
                      <input
                        type="text"
                        className={styles.input}
                        value={customEditorConfig.headerTitle || ''}
                        onChange={(e) => setCustomEditorConfig({ ...customEditorConfig, headerTitle: e.target.value.toUpperCase() })}
                      />
                    </div>
                    <div className={styles.formGroup}>
                      <label className={styles.label}>Reference Code</label>
                      <input
                        type="text"
                        className={styles.input}
                        maxLength={8}
                        value={customEditorConfig.code || ''}
                        onChange={(e) => setCustomEditorConfig({ ...customEditorConfig, code: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') })}
                      />
                    </div>
                  </div>

                  <div className={styles.formGroup}>
                    <label className={styles.label}>Document Subject</label>
                    <input
                      type="text"
                      className={styles.input}
                      value={customEditorConfig.subject || ''}
                      onChange={(e) => setCustomEditorConfig({ ...customEditorConfig, subject: e.target.value })}
                    />
                  </div>

                  {/* Placeholders Helper Panel */}
                  <div className={styles.placeholdersPanel}>
                    <div className={styles.placeholdersHeader}>
                      <span>Insert Dynamic Placeholders (Click to insert at cursor)</span>
                      <Sparkles size={14} color="#6366f1" />
                    </div>
                    <div className={styles.placeholdersPills}>
                      {allPlaceholders.map((p) => (
                        <button
                          key={p.key}
                          type="button"
                          className={styles.placeholderPill}
                          onClick={() => insertPlaceholderIntoLetter(p.key, setCustomEditorConfig, customEditorConfig)}
                          title={`Insert ${p.label} (Sample: ${p.sample})`}
                        >
                          <span>{p.key}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className={styles.formGroup}>
                    <label className={styles.label}>Letter Body Content &amp; Clauses</label>
                    <textarea
                      ref={letterTextareaRef}
                      className={styles.textarea}
                      rows={14}
                      value={customEditorConfig.content || ''}
                      onChange={(e) => setCustomEditorConfig({ ...customEditorConfig, content: e.target.value })}
                    />
                  </div>
                </div>

                <div className={styles.cardFooter}>
                  <div className={styles.footerLeft}>
                    Last updated: <strong>{customEditorConfig.lastUpdated || 'New Template'}</strong>
                  </div>
                  <div className={styles.footerActions}>
                    {allowDeleteTpl && (
                      <button
                        type="button"
                        className={styles.btnSecondary}
                        style={{ color: '#dc2626', borderColor: '#fecaca' }}
                        onClick={() => deleteCustomTemplate(customEditorConfig)}
                      >
                        <Trash2 size={14} />
                        <span>Delete</span>
                      </button>
                    )}
                    {allowEditTpl && (
                      <button type="button" className={styles.btnPrimary} onClick={saveCustomTemplate}>
                        <Save size={14} />
                        <span>Save Template</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Right: Real-time Printable Letter Preview */}
              <div className={styles.configCard}>
                <div className={styles.cardHeader}>
                  <div className={styles.cardTitleWrap}>
                    <h3 className={styles.cardTitle}>Document Preview</h3>
                    <p className={styles.cardSubtitle}>Live resolution with dynamic variables &amp; {templateVariables['{{companyName}}'] || activeCompName} branding</p>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <button
                      type="button"
                      className={styles.btnSecondary}
                      onClick={() => setShowVariablesPanel(!showVariablesPanel)}
                      style={{ fontSize: '12px' }}
                    >
                      <SlidersHorizontal size={13} />
                      <span>{showVariablesPanel ? 'Close Variables' : 'Set Variable Values'}</span>
                    </button>
                    <button
                      type="button"
                      className={styles.btnOutlinePrimary}
                      onClick={() => generateLetterPdf({
                        title: customEditorConfig.headerTitle || customEditorConfig.templateName?.toUpperCase() || 'OFFICIAL LETTER',
                        company: {
                          ...activeCompany,
                          name: templateVariables['{{companyName}}'] || activeCompName,
                          address: templateVariables['{{companyAddress}}'] || activeCompAddress,
                          email: templateVariables['{{companyEmail}}'] || activeCompEmail,
                          phone: templateVariables['{{companyPhone}}'] || activeCompPhone,
                          gstin: templateVariables['{{companyGstin}}'] || activeCompGstin,
                          pan: templateVariables['{{companyPan}}'] || activeCompPan,
                          signatoryName: templateVariables['{{signatoryName}}'] || activeCompany?.signatoryName || 'Amitabh Sharma',
                          signatoryDesignation: templateVariables['{{signatoryDesignation}}'] || activeCompany?.signatoryDesignation || 'Director - Human Resources',
                          logo: activeCompLogo || activeCompany?.logo
                        },
                        content: renderPlaceholders(customEditorConfig.content, activeCompany, templateVariables),
                        employeeName: templateVariables['{{employeeName}}'] || 'Rahul Kumar',
                        employeeCode: templateVariables['{{employeeCode}}'] || 'EMP-042',
                        letterType: customEditorConfig.letterType || customEditorConfig.id,
                        issueDate: templateVariables['{{currentDate}}'] || new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
                        referenceNo: `REF: ${customEditorConfig.code || 'CUST'}/${activeCompany?.code || activeCompInitials}/${new Date().getFullYear()}/042`,
                        mode: 'print'
                      })}
                    >
                      <Printer size={13} />
                      <span>Print Letter</span>
                    </button>
                    <button
                      type="button"
                      className={styles.btnPrimary}
                      onClick={() => generateLetterPdf({
                        title: customEditorConfig.headerTitle || customEditorConfig.templateName?.toUpperCase() || 'OFFICIAL LETTER',
                        company: {
                          ...activeCompany,
                          name: templateVariables['{{companyName}}'] || activeCompName,
                          address: templateVariables['{{companyAddress}}'] || activeCompAddress,
                          email: templateVariables['{{companyEmail}}'] || activeCompEmail,
                          phone: templateVariables['{{companyPhone}}'] || activeCompPhone,
                          gstin: templateVariables['{{companyGstin}}'] || activeCompGstin,
                          pan: templateVariables['{{companyPan}}'] || activeCompPan,
                          signatoryName: templateVariables['{{signatoryName}}'] || activeCompany?.signatoryName || 'Amitabh Sharma',
                          signatoryDesignation: templateVariables['{{signatoryDesignation}}'] || activeCompany?.signatoryDesignation || 'Director - Human Resources',
                          logo: activeCompLogo || activeCompany?.logo
                        },
                        content: renderPlaceholders(customEditorConfig.content, activeCompany, templateVariables),
                        employeeName: templateVariables['{{employeeName}}'] || 'Rahul Kumar',
                        employeeCode: templateVariables['{{employeeCode}}'] || 'EMP-042',
                        letterType: customEditorConfig.letterType || customEditorConfig.id,
                        issueDate: templateVariables['{{currentDate}}'] || new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
                        referenceNo: `REF: ${customEditorConfig.code || 'CUST'}/${activeCompany?.code || activeCompInitials}/${new Date().getFullYear()}/042`,
                        mode: 'download'
                      })}
                    >
                      <Download size={13} />
                      <span>Download PDF</span>
                    </button>
                  </div>
                </div>

                <div className={styles.cardBody} style={{ background: '#f8fafc' }}>
                  {renderVariablesCustomizer()}

                  <div className={styles.previewPaper}>
                    <div className={styles.previewWatermark}>{customEditorConfig.headerTitle || customEditorConfig.templateName || 'OFFICIAL'}</div>
                    <div>
                      <div className={styles.previewPaperHeader}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                          {activeCompLogo ? (
                            <img
                              src={activeCompLogo}
                              alt={templateVariables['{{companyName}}'] || activeCompName}
                              style={{ maxHeight: '52px', maxWidth: '160px', width: 'auto', height: 'auto', objectFit: 'contain', flexShrink: 0 }}
                            />
                          ) : (
                            <div style={{ width: '46px', height: '46px', borderRadius: '8px', background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)', color: '#38bdf8', fontWeight: 800, fontSize: '15px', letterSpacing: '0.05em', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                              <span>{activeCompInitials}</span>
                            </div>
                          )}
                          <div>
                            <h3 style={{ margin: '0 0 3px', fontSize: '16px', fontWeight: 800, color: '#0f172a', textTransform: 'uppercase' }}>
                              {templateVariables['{{companyName}}'] || activeCompName}
                            </h3>
                            <p style={{ margin: 0, fontSize: '11px', color: '#64748b' }}>
                              {templateVariables['{{companyAddress}}'] || activeCompAddress}
                            </p>
                          </div>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                          <div className={styles.previewDocTitle}>{customEditorConfig.headerTitle || customEditorConfig.templateName}</div>
                          <span style={{ fontSize: '10.5px', color: '#64748b' }}>
                            Date: {templateVariables['{{currentDate}}'] || new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}
                          </span>
                          <div style={{ fontSize: '9px', fontFamily: 'monospace', color: '#94a3b8', background: '#f1f5f9', padding: '2px 6px', borderRadius: '4px', marginTop: '3px' }}>
                            REF: {customEditorConfig.code || 'CUST'}/{activeCompany?.code || activeCompInitials}/{new Date().getFullYear()}/042
                          </div>
                        </div>
                      </div>

                      <div className={styles.previewDocBody}>
                        {renderPlaceholders(customEditorConfig.content, activeCompany, templateVariables)}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 7. EMAIL TEMPLATES TAB */}
          {activeTab === 'email' && (
            <div className={styles.singleColumnLayout}>
              
              {/* Toolbar */}
              <div className={styles.tableToolbar}>
                <div className={styles.searchBox}>
                  <Search size={15} color="#94a3b8" />
                  <input 
                    type="text" 
                    placeholder="Search template name or subject..." 
                    value={emailSearch}
                    onChange={(e) => setEmailSearch(e.target.value)}
                  />
                </div>

                <div className={styles.filtersRow}>
                  <select 
                    className={styles.select}
                    style={{ width: 'auto' }}
                    value={emailCategory}
                    onChange={(e) => setEmailCategory(e.target.value)}
                  >
                    {EMAIL_CATEGORIES.map(cat => (
                      <option key={cat} value={cat}>{cat}</option>
                    ))}
                  </select>

                  <select 
                    className={styles.select}
                    style={{ width: 'auto' }}
                    value={emailStatusFilter}
                    onChange={(e) => setEmailStatusFilter(e.target.value)}
                  >
                    <option value="All">All Statuses</option>
                    <option value="Active">Active</option>
                    <option value="Inactive">Inactive</option>
                  </select>

                  {allowAddTpl && (
                    <button 
                      type="button" 
                      className={styles.btnPrimary}
                      onClick={handleOpenAddEmailTemplate}
                    >
                      <Plus size={14} />
                      <span>Add Email Template</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Email Templates Data Table */}
              <div className={styles.tableContainer}>
                <table className={styles.dataTable}>
                  <thead>
                    <tr>
                      <th>Template Name</th>
                      <th>Category</th>
                      <th>Subject Line</th>
                      <th>Status</th>
                      <th>Default</th>
                      <th>Last Updated</th>
                      <th style={{ textAlign: 'center' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredEmailTemplates.length > 0 ? (
                      filteredEmailTemplates.map((template) => (
                        <tr key={template.id}>
                          <td>
                            <strong style={{ color: '#0f172a', fontSize: '13px' }}>{template.name}</strong>
                          </td>
                          <td>
                            <span style={{ fontSize: '12px', background: '#f1f5f9', color: '#1e293b', padding: '3px 8px', borderRadius: '4px', fontWeight: 600 }}>
                              {template.category}
                            </span>
                          </td>
                          <td style={{ color: '#334155', fontWeight: 500, maxWidth: '280px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {template.subject}
                          </td>
                          <td>
                            <StatusBadge status={template.status} />
                          </td>
                          <td>
                            {template.isDefault ? (
                              <span style={{ fontSize: '11.5px', background: '#e0e7ff', color: '#4338ca', padding: '2px 8px', borderRadius: '4px', fontWeight: 700 }}>
                                Default
                              </span>
                            ) : (
                              <span style={{ fontSize: '12px', color: '#64748b', fontWeight: 600 }}>-</span>
                            )}
                          </td>
                          <td style={{ fontSize: '12.5px', fontWeight: 600, color: '#334155', whiteSpace: 'nowrap' }}>
                            {template.lastUpdated}
                          </td>
                          <td style={{ textAlign: 'center' }}>
                            <Dropdown
                              align="right"
                              trigger={
                                <button
                                  type="button"
                                  className={styles.optionsBtn}
                                  aria-label="Email template options"
                                >
                                  <span>Options</span>
                                  <ChevronDown size={13} />
                                </button>
                              }
                            >
                              <ul className={styles.actionMenu}>
                                <li>
                                  <button
                                    type="button"
                                    className={styles.actionLink}
                                    onClick={() => setPreviewingEmailTemplate(template)}
                                  >
                                    <Eye size={14} />
                                    <span>Live Preview</span>
                                  </button>
                                </li>
                                {allowEditTpl && (
                                  <li>
                                    <button
                                      type="button"
                                      className={styles.actionLink}
                                      onClick={() => setEditingEmailTemplate(template)}
                                    >
                                      <Edit2 size={14} />
                                      <span>Edit Template</span>
                                    </button>
                                  </li>
                                )}
                                {allowAddTpl && (
                                  <li>
                                    <button
                                      type="button"
                                      className={styles.actionLink}
                                      onClick={() => handleDuplicateEmailTemplate(template)}
                                    >
                                      <Copy size={14} />
                                      <span>Duplicate</span>
                                    </button>
                                  </li>
                                )}
                                {allowDeleteTpl && (
                                  <li>
                                    <button
                                      type="button"
                                      className={`${styles.actionLink} ${styles.dangerAction}`}
                                      onClick={() => handleDeleteEmailTemplate(template)}
                                    >
                                      <Trash2 size={14} />
                                      <span>Delete</span>
                                    </button>
                                  </li>
                                )}
                              </ul>
                            </Dropdown>
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={7} style={{ textAlign: 'center', padding: '40px 20px', color: '#64748b' }}>
                          <p style={{ margin: 0, fontWeight: 600 }}>No email templates found</p>
                          <p style={{ margin: '4px 0 0', fontSize: '12px' }}>Try adjusting your search query or filters.</p>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {/* Email Template Edit Modal / Drawer */}
              {editingEmailTemplate && (
                <div className={styles.modalOverlay} onClick={() => setEditingEmailTemplate(null)}>
                  <div className={styles.modalCard} onClick={(e) => e.stopPropagation()}>
                    <div className={styles.modalHeader}>
                      <h3 className={styles.modalTitle}>
                        {emailTemplates.some(t => t.id === editingEmailTemplate.id) ? 'Edit Email Template' : 'Add New Email Template'}
                      </h3>
                      <button 
                        type="button" 
                        className={styles.iconBtn} 
                        onClick={() => setEditingEmailTemplate(null)}
                        aria-label="Close"
                      >
                        <X size={16} />
                      </button>
                    </div>

                    <form onSubmit={handleSaveEmailTemplateModal}>
                      <div className={styles.modalBody}>
                        <div className={styles.formGrid}>
                          <div className={styles.formGroup}>
                            <label className={styles.label}>
                              Template Name <span className={styles.requiredStar}>*</span>
                            </label>
                            <input 
                              type="text" 
                              className={styles.input}
                              placeholder="e.g. Leave Approval Notice"
                              value={editingEmailTemplate.name}
                              onChange={(e) => setEditingEmailTemplate({ ...editingEmailTemplate, name: e.target.value })}
                              required
                            />
                          </div>

                          <div className={styles.formGroup}>
                            <label className={styles.label}>Category</label>
                            <select 
                              className={styles.select}
                              value={editingEmailTemplate.category}
                              onChange={(e) => setEditingEmailTemplate({ ...editingEmailTemplate, category: e.target.value })}
                            >
                              {EMAIL_CATEGORIES.filter(c => c !== 'All Categories').map(cat => (
                                <option key={cat} value={cat}>{cat}</option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <div className={styles.formGroup}>
                          <label className={styles.label}>
                            Subject Line <span className={styles.requiredStar}>*</span>
                          </label>
                          <input 
                            type="text" 
                            className={styles.input}
                            placeholder="e.g. Leave Approved: {{leaveType}} - {{companyName}}"
                            value={editingEmailTemplate.subject}
                            onChange={(e) => setEditingEmailTemplate({ ...editingEmailTemplate, subject: e.target.value })}
                            required
                          />
                        </div>

                        {/* Placeholders Helper Panel */}
                        <div className={styles.placeholdersPanel}>
                          <div className={styles.placeholdersHeader}>
                            <span>Click to insert variable into body:</span>
                            <Sparkles size={14} color="#6366f1" />
                          </div>
                          <div className={styles.placeholdersPills}>
                            {allPlaceholders.map((p) => (
                              <button
                                key={p.key}
                                type="button"
                                className={styles.placeholderPill}
                                onClick={() => insertPlaceholderIntoEmail(p.key)}
                              >
                                <span>{p.key}</span>
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className={styles.formGroup}>
                          <label className={styles.label}>Email Body (Text / HTML)</label>
                          <textarea 
                            ref={emailBodyRef}
                            className={styles.textarea}
                            rows={8}
                            placeholder="Type email body template here..."
                            value={editingEmailTemplate.body}
                            onChange={(e) => setEditingEmailTemplate({ ...editingEmailTemplate, body: e.target.value })}
                            required
                          />
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '6px' }}>
                          <label className={styles.checkboxLabel}>
                            <input 
                              type="checkbox" 
                              className={styles.checkboxInput}
                              checked={editingEmailTemplate.isDefault}
                              onChange={(e) => setEditingEmailTemplate({ ...editingEmailTemplate, isDefault: e.target.checked })}
                            />
                            <span>Set as Default template for this category</span>
                          </label>

                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <span style={{ fontSize: '12.5px', color: '#475569', fontWeight: 600 }}>Status:</span>
                            <select 
                              className={styles.select}
                              style={{ width: 'auto', padding: '4px 8px', fontSize: '12px' }}
                              value={editingEmailTemplate.status}
                              onChange={(e) => setEditingEmailTemplate({ ...editingEmailTemplate, status: e.target.value })}
                            >
                              <option value="Active">Active</option>
                              <option value="Inactive">Inactive</option>
                              <option value="Draft">Draft</option>
                            </select>
                          </div>
                        </div>
                      </div>

                      <div className={styles.modalFooter}>
                        <button 
                          type="button" 
                          className={styles.btnSecondary} 
                          onClick={() => setEditingEmailTemplate(null)}
                        >
                          Cancel
                        </button>
                        <button type="submit" className={styles.btnPrimary}>
                          <Save size={14} />
                          <span>Save Template</span>
                        </button>
                      </div>
                    </form>
                  </div>
                </div>
              )}

              {/* Email Template Live Preview Modal */}
              {previewingEmailTemplate && (
                <div className={styles.modalOverlay} onClick={() => setPreviewingEmailTemplate(null)}>
                  <div className={styles.modalCard} onClick={(e) => e.stopPropagation()}>
                    <div className={styles.modalHeader}>
                      <h3 className={styles.modalTitle}>
                        Email Preview: {previewingEmailTemplate.name}
                      </h3>
                      <button 
                        type="button" 
                        className={styles.iconBtn} 
                        onClick={() => setPreviewingEmailTemplate(null)}
                        aria-label="Close"
                      >
                        <X size={16} />
                      </button>
                    </div>

                    <div className={styles.modalBody}>
                      {/* Email Client Header Preview */}
                      <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '14px', fontSize: '12.5px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        <div>
                          <strong style={{ color: '#64748b' }}>From:</strong> <span>NovaSpark HRMS &lt;notifications@novasparkhrms.com&gt;</span>
                        </div>
                        <div>
                          <strong style={{ color: '#64748b' }}>To:</strong> <span>Rahul Kumar &lt;rahul.kumar@employee.com&gt;</span>
                        </div>
                        <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: '8px' }}>
                          <strong style={{ color: '#0f172a' }}>Subject: </strong> 
                          <span style={{ fontWeight: 600, color: '#1e293b' }}>
                            {renderPlaceholders(previewingEmailTemplate.subject)}
                          </span>
                        </div>
                      </div>

                      {/* Rendered Email Body */}
                      <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '20px', fontSize: '13px', lineHeight: 1.6, color: '#334155', whiteSpace: 'pre-wrap', minHeight: '180px' }}>
                        {renderPlaceholders(previewingEmailTemplate.body)}
                      </div>
                    </div>

                    <div className={styles.modalFooter}>
                      <button 
                        type="button" 
                        className={styles.btnPrimary} 
                        onClick={() => setPreviewingEmailTemplate(null)}
                      >
                        Close Preview
                      </button>
                    </div>
                  </div>
                </div>
              )}

            </div>
          )}

            </div>
          </>
        )}

        {/* Add Custom Letter Template Modal */}
        {isAddCustomModalOpen && (
          <div className={styles.modalOverlay} onClick={() => setIsAddCustomModalOpen(false)}>
            <div className={styles.modalCard} style={{ maxWidth: '680px' }} onClick={(e) => e.stopPropagation()}>
              <div className={styles.modalHeader}>
                <h3 className={styles.modalTitle}>Add New Letter Template</h3>
                <button
                  type="button"
                  className={styles.iconBtn}
                  onClick={() => setIsAddCustomModalOpen(false)}
                  aria-label="Close"
                >
                  <X size={16} />
                </button>
              </div>
              <form onSubmit={handleCreateCustomTemplate}>
                <div className={styles.modalBody}>
                  <div className={styles.formGrid}>
                    <div className={styles.formGroup}>
                      <label className={styles.label}>Template Name *</label>
                      <input
                        type="text"
                        className={styles.input}
                        value={newCustomForm.templateName}
                        onChange={(e) => {
                          const val = e.target.value;
                          setNewCustomForm(prev => ({
                            ...prev,
                            templateName: val,
                            headerTitle:
                              !prev.headerTitle || prev.headerTitle === prev.templateName.toUpperCase()
                                ? val.toUpperCase()
                                : prev.headerTitle
                          }));
                        }}
                        placeholder="e.g. Promotion Letter, Warning Letter"
                        required
                      />
                    </div>
                    <div className={styles.formGroup}>
                      <label className={styles.label}>Letterhead Heading *</label>
                      <input
                        type="text"
                        className={styles.input}
                        value={newCustomForm.headerTitle}
                        onChange={(e) => setNewCustomForm(prev => ({ ...prev, headerTitle: e.target.value.toUpperCase() }))}
                        placeholder="e.g. PROMOTION LETTER"
                        required
                      />
                    </div>
                    <div className={styles.formGroup}>
                      <label className={styles.label}>Reference Code</label>
                      <input
                        type="text"
                        className={styles.input}
                        maxLength={8}
                        value={newCustomForm.code}
                        onChange={(e) => setNewCustomForm(prev => ({ ...prev, code: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') }))}
                        placeholder="e.g. PROM"
                      />
                    </div>
                    <div className={styles.formGroup}>
                      <label className={styles.label}>Status</label>
                      <select
                        className={styles.select}
                        value={newCustomForm.status}
                        onChange={(e) => setNewCustomForm(prev => ({ ...prev, status: e.target.value }))}
                      >
                        <option value="Active">Active</option>
                        <option value="Inactive">Inactive</option>
                        <option value="Draft">Draft</option>
                      </select>
                    </div>
                  </div>
                  <div className={styles.formGroup}>
                    <label className={styles.label}>Document Subject</label>
                    <input
                      type="text"
                      className={styles.input}
                      value={newCustomForm.subject}
                      onChange={(e) => setNewCustomForm(prev => ({ ...prev, subject: e.target.value }))}
                      placeholder="e.g. Promotion Letter - {{employeeName}}"
                    />
                  </div>
                  <div className={styles.formGroup}>
                    <label className={styles.label}>Letter Body Content &amp; Clauses *</label>
                    <textarea
                      className={styles.textarea}
                      rows={10}
                      value={newCustomForm.content}
                      onChange={(e) => setNewCustomForm(prev => ({ ...prev, content: e.target.value }))}
                      required
                    />
                  </div>
                </div>
                <div className={styles.modalFooter}>
                  <button
                    type="button"
                    className={styles.btnSecondary}
                    onClick={() => setIsAddCustomModalOpen(false)}
                  >
                    Cancel
                  </button>
                  <button type="submit" className={styles.btnPrimary}>
                    <Plus size={14} />
                    <span>Create Template</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </AdminLayout>
  );
}

export default Templates;

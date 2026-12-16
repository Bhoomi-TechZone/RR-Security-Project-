import React, { useState, useMemo, useEffect, useRef } from 'react';
import { Link, useNavigate, useLocation, useParams } from 'react-router-dom';
import {
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Search,
  Check,
  X,
  Save,
  Loader2
} from 'lucide-react';
import AdminLayout from '../../components/layout/AdminLayout';
import Toast from '../../components/common/Toast';
import NewOnboardingForm from '../../components/onboarding/NewOnboardingForm';
import { useCompany } from '../../context/CompanyContext';
import masterService from '../../services/masterService';
import {
  getStoredCandidates,
  fetchCompanyCandidates,
  updateCandidateStatus
} from '../../data/recruitmentData';
import {
  generateNextOnboardingId,
  addOnboardingCandidate,
  getStoredOnboarding,
  updateOnboardingCandidate,
  ONBOARDING_STAGES
} from '../../data/onboardingData';
import onboardingService from '../../services/onboardingService';
import styles from './AddOnboarding.module.css';
import companyStyles from '../../components/companies/CompanyForm.module.css';

const parseListField = (val) => {
  if (!val) return [];
  if (Array.isArray(val)) return val;
  if (typeof val === 'string') {
    return val.split(',').map((s) => s.trim()).filter(Boolean);
  }
  return [];
};

export default function AddOnboarding() {
  const { id } = useParams();
  const isEditMode = Boolean(id);
  const navigate = useNavigate();
  const location = useLocation();
  const isUserPanel = location.pathname.startsWith('/user');
  const onboardingBasePath = isUserPanel ? '/user/onboarding' : '/admin/onboarding';
  const dashboardPath = isUserPanel ? '/user/dashboard' : '/admin/dashboard';

  const { activeCompany } = useCompany();
  const currentCompanyId = activeCompany?.companyId || activeCompany?.id || 'RRS8392014SEC';
  const autoOnboardingId = useMemo(() => generateNextOnboardingId(currentCompanyId), [currentCompanyId]);

  const [isDetailedMode, setIsDetailedMode] = useState(Boolean(id));
  const [loadingRecord, setLoadingRecord] = useState(Boolean(id));
  const [activeSection, setActiveSection] = useState('section-candidate');
  const [candidates, setCandidates] = useState([]);
  const [selectedCandidateId, setSelectedCandidateId] = useState('');
  const [availableDepartments, setAvailableDepartments] = useState([]);
  const [availableDesignations, setAvailableDesignations] = useState([]);
  const [toast, setToast] = useState({ message: '', type: 'success' });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errors, setErrors] = useState({});
  const [onboardingList, setOnboardingList] = useState([]);
  const [activeNavBtn, setActiveNavBtn] = useState(null);

  useEffect(() => {
    if (!isEditMode || !currentCompanyId) return;
    let isMounted = true;
    const sortList = (list) =>
      [...list].sort((a, b) => {
        const codeA = String(a?.id || a?._id || '').trim();
        const codeB = String(b?.id || b?._id || '').trim();
        return codeA.localeCompare(codeB, undefined, { numeric: true, sensitivity: 'base' });
      });

    const cached = getStoredOnboarding(currentCompanyId);
    if (Array.isArray(cached) && cached.length > 0 && isMounted) {
      setOnboardingList(sortList(cached));
    }

    onboardingService.getOnboardingList(currentCompanyId)
      .then((res) => {
        const list = Array.isArray(res) ? res : (Array.isArray(res?.candidates) ? res.candidates : (Array.isArray(res?.data) ? res.data : []));
        if (isMounted && list.length > 0) {
          setOnboardingList(sortList(list));
        }
      })
      .catch(() => {});

    return () => { isMounted = false; };
  }, [isEditMode, currentCompanyId]);

  const currentOnbIdx = onboardingList.findIndex(
    (item) => String(item._id) === String(id) || String(item.id) === String(id)
  );
  const hasPrevOnboarding = currentOnbIdx > 0;
  const hasNextOnboarding = currentOnbIdx >= 0 && currentOnbIdx < onboardingList.length - 1;

  const handlePrevOnboarding = () => {
    if (!hasPrevOnboarding) return;
    const prev = onboardingList[currentOnbIdx - 1];
    const targetId = prev._id || prev.id;
    if (targetId) navigate(`${onboardingBasePath}/${targetId}/edit`);
  };

  const handleNextOnboarding = () => {
    if (!hasNextOnboarding) return;
    const next = onboardingList[currentOnbIdx + 1];
    const targetId = next._id || next.id;
    if (targetId) navigate(`${onboardingBasePath}/${targetId}/edit`);
  };

  const deptDropdownRef = useRef(null);
  const [isDeptDropdownOpen, setIsDeptDropdownOpen] = useState(false);
  const [deptSearchTerm, setDeptSearchTerm] = useState('');

  const desigDropdownRef = useRef(null);
  const [isDesigDropdownOpen, setIsDesigDropdownOpen] = useState(false);
  const [desigSearchTerm, setDesigSearchTerm] = useState('');

  const showToast = (message, type = 'success') => setToast({ message, type });

  // Load candidates eligible for onboarding (selected or applied)
  useEffect(() => {
    if (isEditMode) return;
    let isMounted = true;
    const list = getStoredCandidates(currentCompanyId);
    const eligible = list.filter((c) => c.status === 'selected' || c.status === 'applied');
    setCandidates(eligible);

    fetchCompanyCandidates(currentCompanyId).then((live) => {
      if (isMounted && Array.isArray(live)) {
        setCandidates(live.filter((c) => c.status === 'selected' || c.status === 'applied'));
      }
    }).catch(() => { });

    return () => { isMounted = false; };
  }, [currentCompanyId, isEditMode]);

  // Load Departments & Designations from Company Setup (Masters)
  useEffect(() => {
    let isMounted = true;
    const loadMasters = async () => {
      if (!currentCompanyId) return;
      try {
        const [deptsRes, desigRes] = await Promise.all([
          masterService.getMasters('departments', currentCompanyId, true).catch(() => []),
          masterService.getMasters('designations', currentCompanyId, true).catch(() => [])
        ]);
        if (!isMounted) return;
        setAvailableDepartments(
          (Array.isArray(deptsRes) ? deptsRes : [])
            .filter((d) => !d.status || d.status.toLowerCase() === 'active')
            .map((d) => d.name || d.departmentName || d)
            .filter(Boolean)
        );
        setAvailableDesignations(
          (Array.isArray(desigRes) ? desigRes : [])
            .filter((ds) => !ds.status || ds.status.toLowerCase() === 'active')
            .map((ds) => ds.name || ds.designationName || ds)
            .filter(Boolean)
        );
      } catch (e) {}
    };
    loadMasters();
    window.addEventListener('masters-updated', loadMasters);
    return () => {
      isMounted = false;
      window.removeEventListener('masters-updated', loadMasters);
    };
  }, [currentCompanyId]);

  useEffect(() => {
    if (!isDeptDropdownOpen && !isDesigDropdownOpen) return;
    const handleClickOutside = (e) => {
      if (deptDropdownRef.current && !deptDropdownRef.current.contains(e.target)) {
        setIsDeptDropdownOpen(false);
      }
      if (desigDropdownRef.current && !desigDropdownRef.current.contains(e.target)) {
        setIsDesigDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isDeptDropdownOpen, isDesigDropdownOpen]);

  const [formData, setFormData] = useState({
    id: autoOnboardingId,
    candidateId: 'DIRECT-WALKIN',
    candidateName: '',
    mobile: '',
    email: '',
    departments: [],
    jobCategory: '',
    appliedFor: [],
    offeredSalary: '19000',
    proposedJoiningDate: new Date().toISOString().split('T')[0],
    assignedClient: '',
    assignedSite: '',
    assignedShift: '',
    shirtSize: 'M (40)',
    trouserSize: '32',
    bootSize: '8',
    capIssued: true,
    badgeIssued: true,
    whistleIssued: true,
    torchIssued: false,
    aadhaarNumber: '',
    panNumber: '',
    bankName: '',
    bankAccount: '',
    bankIfsc: '',
    policeVerificationStatus: 'Slip Submitted',
    stage: 'offer_accepted',
    notes: ''
  });

  // Load existing onboarding record when editing
  useEffect(() => {
    if (!isEditMode) return;
    let isMounted = true;
    setLoadingRecord(true);
    setIsDetailedMode(true);

    const populate = (found) => {
      if (!isMounted || !found) return;
      const deptList = parseListField(found.departments?.length ? found.departments : found.jobCategory);
      setFormData({
        id: found.id || id,
        candidateId: found.candidateId || '',
        candidateName: found.candidateName || found.name || '',
        mobile: found.mobile || '',
        email: found.email || '',
        departments: deptList,
        jobCategory: deptList.join(', '),
        appliedFor: parseListField(found.appliedFor || found.offeredDesignation),
        offeredSalary: String(found.offeredSalary !== undefined ? found.offeredSalary : 19000),
        proposedJoiningDate: found.proposedJoiningDate || '',
        assignedClient: found.assignedClient || '',
        assignedSite: found.assignedSite || '',
        assignedShift: found.assignedShift || '',
        shirtSize: found.uniformKit?.shirtSize || 'M (40)',
        trouserSize: found.uniformKit?.trouserSize || '32',
        bootSize: found.uniformKit?.bootSize || '8',
        capIssued: found.uniformKit?.capIssued !== undefined ? Boolean(found.uniformKit.capIssued) : true,
        badgeIssued: found.uniformKit?.badgeIssued !== undefined ? Boolean(found.uniformKit.badgeIssued) : true,
        whistleIssued: found.uniformKit?.whistleIssued !== undefined ? Boolean(found.uniformKit.whistleIssued) : true,
        torchIssued: Boolean(found.uniformKit?.torchIssued),
        aadhaarNumber: found.aadhaarNumber || '',
        panNumber: found.panNumber || '',
        bankName: found.bankName || '',
        bankAccount: found.bankAccount || '',
        bankIfsc: found.bankIfsc || '',
        policeVerificationStatus: found.policeVerificationStatus || 'Slip Submitted',
        stage: found.stage || 'offer_accepted',
        notes: found.notes || ''
      });
      setLoadingRecord(false);
    };

    const list = getStoredOnboarding(currentCompanyId);
    const cached = list.find((item) => String(item._id) === String(id) || String(item.id) === String(id));
    if (cached) populate(cached);

    onboardingService.getOnboardingById(id, currentCompanyId)
      .then((live) => {
        if (live) populate(live);
        else if (!cached && isMounted) setLoadingRecord(false);
      })
      .catch(() => {
        if (!cached && isMounted) setLoadingRecord(false);
      });

    return () => { isMounted = false; };
  }, [id, isEditMode, currentCompanyId]);

  // When user selects a candidate from Recruitment
  const handleCandidateSelect = (candId) => {
    setSelectedCandidateId(candId);
    if (!candId) {
      setFormData((prev) => ({
        ...prev,
        candidateId: 'DIRECT-WALKIN',
        candidateName: '',
        mobile: '',
        email: '',
        departments: [],
        jobCategory: '',
        appliedFor: []
      }));
      return;
    }

    const cand = candidates.find((c) => c.id === candId);
    if (cand) {
      const deptList = parseListField(cand.departments || cand.department || cand.jobCategory);
      setFormData((prev) => ({
        ...prev,
        candidateId: cand.id,
        candidateName: cand.name || '',
        mobile: cand.mobile || '',
        email: cand.email || '',
        departments: deptList,
        jobCategory: deptList.join(', '),
        appliedFor: parseListField(cand.appliedFor),
        offeredSalary: String(cand.expectedSalary || cand.lastSalary || 19000),
        notes: `Imported from recruitment: ${cand.id}. ${cand.remarks || ''}`
      }));
      showToast(`Selected "${cand.name}" details loaded!`, 'info');
    }
  };

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value
    }));
    if (errors[name]) {
      setErrors((prev) => ({ ...prev, [name]: '' }));
    }
  };

  const validate = () => {
    const newErrors = {};
    if (!formData.candidateName.trim()) newErrors.candidateName = 'Candidate name is required.';
    if (!formData.mobile.trim()) newErrors.mobile = 'Mobile number is required.';
    if (!formData.offeredSalary) newErrors.offeredSalary = 'Offered salary is required.';
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) {
      showToast('Please fix highlighted errors before submitting.', 'error');
      return;
    }

    setIsSubmitting(true);
    try {
      const deptArr = parseListField(formData.departments ?? formData.jobCategory);
      const desigStr = parseListField(formData.appliedFor).join(', ');
      const payload = {
        ...formData,
        departments: deptArr,
        jobCategory: deptArr.join(', '),
        appliedFor: desigStr,
        offeredDesignation: desigStr,
        offeredSalary: Number(formData.offeredSalary || 0),
        companyId: currentCompanyId
      };

      if (isEditMode) {
        const updatedFields = {
          ...payload,
          uniformKit: {
            shirtSize: formData.shirtSize,
            trouserSize: formData.trouserSize,
            bootSize: formData.bootSize,
            capIssued: formData.capIssued,
            badgeIssued: formData.badgeIssued,
            whistleIssued: formData.whistleIssued,
            torchIssued: formData.torchIssued
          }
        };
        await updateOnboardingCandidate(id, updatedFields, currentCompanyId);
        showToast(`Onboarding record for "${formData.candidateName}" updated successfully!`, 'success');
      } else {
        const created = await addOnboardingCandidate(payload, currentCompanyId);

        // If imported from recruitment, update status in recruitment
        if (selectedCandidateId) {
          await updateCandidateStatus(selectedCandidateId, 'moved_to_onboarding', currentCompanyId);
        }

        showToast(`Candidate "${created.candidateName}" added to Onboarding!`, 'success');
      }

      setTimeout(() => {
        navigate(onboardingBasePath);
      }, 700);
    } catch (err) {
      console.error('Error saving onboarding:', err);
      showToast('Failed to save onboarding record.', 'error');
      setIsSubmitting(false);
    }
  };

  const selectedDepartments = parseListField(formData.departments ?? formData.jobCategory);
  const deptOptions = Array.from(new Set([...availableDepartments, ...selectedDepartments]));
  const filteredDepartments = deptOptions.filter((d) =>
    (d || '').toLowerCase().includes(deptSearchTerm.trim().toLowerCase())
  );

  const selectedDesignations = parseListField(formData.appliedFor);
  const desigOptions = Array.from(new Set([...availableDesignations, ...selectedDesignations]));
  const filteredDesignations = desigOptions.filter((d) =>
    (d || '').toLowerCase().includes(desigSearchTerm.trim().toLowerCase())
  );

  const handleDeptToggle = (dept) => {
    const next = selectedDepartments.includes(dept)
      ? selectedDepartments.filter((d) => d !== dept)
      : [...selectedDepartments, dept];
    setFormData((prev) => ({
      ...prev,
      departments: next,
      jobCategory: next.join(', ')
    }));
  };

  const handleDesigToggle = (des) => {
    const next = selectedDesignations.includes(des)
      ? selectedDesignations.filter((d) => d !== des)
      : [...selectedDesignations, des];
    setFormData((prev) => ({ ...prev, appliedFor: next }));
  };

  const ONBOARDING_NAV_SECTIONS = [
    { id: 'section-candidate', number: '01', label: 'Candidate Info' },
    { id: 'section-joining', number: '02', label: 'Joining & Banking' },
    { id: 'section-notes', number: '03', label: 'Notes & Remarks' }
  ];

  if (loadingRecord) {
    return (
      <AdminLayout>
        <div className={styles.container} style={{ textAlign: 'center', padding: '60px 20px' }}>
          <Loader2 size={32} className={companyStyles.spinner} style={{ color: '#2563eb' }} />
          <p style={{ marginTop: '12px', color: '#64748b' }}>Loading onboarding details...</p>
        </div>
      </AdminLayout>
    );
  }

  return (
    <AdminLayout>
      <div className={styles.container}>
        {toast.message && (
          <Toast
            message={toast.message}
            type={toast.type}
            onClose={() => setToast({ message: '', type: 'success' })}
          />
        )}

        {/* Breadcrumb Navigation */}
        <nav className={styles.breadcrumb} aria-label="Breadcrumb">
          <Link to={dashboardPath} className={styles.crumbLink}>Dashboard</Link>
          <span className={styles.separator}>/</span>
          <Link to={onboardingBasePath} className={styles.crumbLink}>Onboarding</Link>
          <span className={styles.separator}>/</span>
          <span className={styles.crumbActive}>{isEditMode ? 'Edit Onboarding' : 'New Onboard'}</span>
        </nav>

        {!isDetailedMode ? (
          <NewOnboardingForm
            formData={formData}
            setFormData={setFormData}
            errors={errors}
            candidates={candidates}
            selectedCandidateId={selectedCandidateId}
            onCandidateSelect={handleCandidateSelect}
            availableDepartments={availableDepartments}
            availableDesignations={availableDesignations}
            onChange={handleChange}
            onSubmit={handleSubmit}
            onCancel={() => navigate(onboardingBasePath)}
            onSwitchToDetailed={() => setIsDetailedMode(true)}
            isSubmitting={isSubmitting}
          />
        ) : (
          <div className={companyStyles.stackedPageWrap}>
            {/* Top Action Buttons (Matching Clients & Recruitment) */}
            <div className={companyStyles.stackedTopActionBar} style={{ gap: '10px' }}>
              <button
                type="button"
                onClick={() => setIsDetailedMode(false)}
                disabled={isSubmitting}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '5px',
                  height: '28px',
                  padding: '0 11px',
                  background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '5px',
                  fontSize: '12px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  boxShadow: '0 2px 6px rgba(16, 185, 129, 0.28)',
                  whiteSpace: 'nowrap'
                }}
              >
                <ChevronLeft size={14} />
                <span>Onboarding Form</span>
              </button>

              <button
                type="button"
                className={companyStyles.colorfulBackBtn}
                onClick={() => navigate(onboardingBasePath)}
                disabled={isSubmitting}
              >
                <ChevronLeft size={14} />
                <span>Back to Onboarding</span>
              </button>
            </div>

            <form onSubmit={handleSubmit} className={companyStyles.stackedLayout}>
              {/* Left Quick Navigation */}
              <aside className={companyStyles.quickNavWrapper} aria-label="Quick Navigation">
                {isEditMode ? (
                  <div className={companyStyles.sidebarRecordHeader}>
                    <div className={companyStyles.navRoundButtonsRow}>
                      <button
                        type="button"
                        className={`${companyStyles.roundNavBtn} ${activeNavBtn === 'prev' ? companyStyles.roundNavBtnActive : ''}`}
                        onClick={() => {
                          setActiveNavBtn('prev');
                          handlePrevOnboarding();
                          setTimeout(() => setActiveNavBtn(null), 350);
                        }}
                        disabled={!hasPrevOnboarding}
                        title={hasPrevOnboarding ? 'Previous Candidate' : 'No previous candidate'}
                        aria-label="Previous Candidate"
                      >
                        <ChevronLeft size={15} strokeWidth={2.5} />
                      </button>
                      <button
                        type="button"
                        className={`${companyStyles.roundNavBtn} ${activeNavBtn === 'next' ? companyStyles.roundNavBtnActive : ''}`}
                        onClick={() => {
                          setActiveNavBtn('next');
                          handleNextOnboarding();
                          setTimeout(() => setActiveNavBtn(null), 350);
                        }}
                        disabled={!hasNextOnboarding}
                        title={hasNextOnboarding ? 'Next Candidate' : 'No next candidate'}
                        aria-label="Next Candidate"
                      >
                        <ChevronRight size={15} strokeWidth={2.5} />
                      </button>
                    </div>

                    <div className={companyStyles.sidebarDivider} />

                    <div className={companyStyles.sidebarRecordInfo}>
                      <h3 className={companyStyles.sidebarRecordName}>
                        {formData.candidateName || 'Onboarding Details'}
                      </h3>
                      <div className={companyStyles.sidebarRecordCode}>
                        {formData.id || id || '—'}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className={companyStyles.quickNavHeader}>
                    <div className={companyStyles.quickNavTitle}>Quick Navigation</div>
                  </div>
                )}
                <div className={companyStyles.quickNavList}>
                  {ONBOARDING_NAV_SECTIONS.map((sec) => {
                    const isActive = activeSection === sec.id;
                    return (
                      <button
                        key={sec.id}
                        type="button"
                        className={`${companyStyles.quickNavItem} ${isActive ? companyStyles.quickNavItemActive : ''}`}
                        onClick={() => setActiveSection(sec.id)}
                      >
                        <span
                          className={`${companyStyles.quickNavNumber} ${isActive ? companyStyles.quickNavNumberActive : ''}`}
                        >
                          {sec.number}
                        </span>
                        <span className={companyStyles.quickNavLabel}>{sec.label}</span>
                      </button>
                    );
                  })}
                </div>
              </aside>

              {/* Right Sectioned Cards */}
              <div className={companyStyles.allSectionsWrapper}>
                {/* 01. Candidate Info */}
                <section
                  id="section-candidate"
                  className={companyStyles.empSectionCard}
                  style={{ display: activeSection === 'section-candidate' ? 'block' : 'none' }}
                >
                  <div className={companyStyles.empSectionHeader}>
                    <div className={companyStyles.empSectionHeaderLeft}>
                      <div>
                        <h2 className={companyStyles.empSectionTitle}>Candidate Info</h2>
                        <p className={companyStyles.empSectionSubtitle}>
                          Candidate identification, contact, department, designation, and offered salary.
                        </p>
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
                    <div className={companyStyles.empTwoColRow}>
                      <div className={companyStyles.formGroup}>
                        <label className={companyStyles.label}>Onboarding ID</label>
                        <input
                          type="text"
                          className={companyStyles.input}
                          style={{ backgroundColor: '#f1f5f9', fontWeight: 600, fontFamily: 'monospace' }}
                          value={formData.id}
                          readOnly
                        />
                      </div>

                      {isEditMode ? (
                        <div className={companyStyles.formGroup}>
                          <label className={companyStyles.label}>Recruitment Reference</label>
                          <input
                            type="text"
                            className={companyStyles.input}
                            style={{ backgroundColor: '#f1f5f9', fontWeight: 600, fontFamily: 'monospace' }}
                            value={formData.candidateId || 'DIRECT-WALKIN'}
                            readOnly
                          />
                        </div>
                      ) : (
                        <div className={companyStyles.formGroup}>
                          <label className={companyStyles.label}>Select Candidate from Recruitment (Optional)</label>
                          <div className={companyStyles.selectWrapper}>
                            <select
                              className={companyStyles.select}
                              value={selectedCandidateId}
                              onChange={(e) => handleCandidateSelect(e.target.value)}
                            >
                              <option value="">— Direct Entry / Walk-in (Fill manually) —</option>
                              {candidates.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.name} ({c.id}) • {c.appliedFor} • Status: {c.status}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                      )}
                    </div>

                    <div className={companyStyles.empTwoColRow}>
                      <div className={companyStyles.formGroup}>
                        <label className={companyStyles.label}>
                          Candidate Full Name <span className={companyStyles.required}>*</span>
                        </label>
                        <input
                          type="text"
                          name="candidateName"
                          className={`${companyStyles.input} ${errors.candidateName ? companyStyles.inputError : ''}`}
                          placeholder="e.g. Ramesh Kumar Sharma"
                          value={formData.candidateName}
                          onChange={handleChange}
                          required
                        />
                        {errors.candidateName && <span className={companyStyles.errorText}>{errors.candidateName}</span>}
                      </div>

                      <div className={companyStyles.formGroup}>
                        <label className={companyStyles.label}>
                          Primary Mobile Number <span className={companyStyles.required}>*</span>
                        </label>
                        <input
                          type="tel"
                          name="mobile"
                          maxLength={10}
                          className={`${companyStyles.input} ${errors.mobile ? companyStyles.inputError : ''}`}
                          placeholder="10-digit primary mobile"
                          value={formData.mobile}
                          onChange={handleChange}
                          required
                        />
                        {errors.mobile && <span className={companyStyles.errorText}>{errors.mobile}</span>}
                      </div>
                    </div>

                    <div className={companyStyles.empTwoColRow}>
                      <div className={companyStyles.formGroup}>
                        <label className={companyStyles.label}>Email ID</label>
                        <input
                          type="email"
                          name="email"
                          className={companyStyles.input}
                          placeholder="name@example.com"
                          value={formData.email}
                          onChange={handleChange}
                        />
                      </div>

                      <div className={companyStyles.formGroup}>
                        <label className={companyStyles.label}>
                          Offered Gross Salary (₹) <span className={companyStyles.required}>*</span>
                        </label>
                        <input
                          type="number"
                          name="offeredSalary"
                          min="0"
                          className={`${companyStyles.input} ${errors.offeredSalary ? companyStyles.inputError : ''}`}
                          placeholder="e.g. 19000"
                          value={formData.offeredSalary}
                          onChange={handleChange}
                          required
                        />
                        {errors.offeredSalary && <span className={companyStyles.errorText}>{errors.offeredSalary}</span>}
                      </div>
                    </div>

                    <div className={companyStyles.empTwoColRow}>
                      <div className={companyStyles.formGroup} ref={deptDropdownRef}>
                        <label className={companyStyles.label}>
                          Departments
                          {selectedDepartments.length > 0 && (
                            <span style={{ fontSize: '11px', color: '#2563eb', marginLeft: '6px', fontWeight: 600 }}>
                              ({selectedDepartments.length} selected)
                            </span>
                          )}
                        </label>
                        <div className={companyStyles.multiSelectContainer}>
                          <div
                            tabIndex={0}
                            role="combobox"
                            aria-expanded={isDeptDropdownOpen}
                            className={`${companyStyles.multiSelectTrigger} ${isDeptDropdownOpen ? companyStyles.multiSelectTriggerOpen : ''}`}
                            onClick={() => setIsDeptDropdownOpen((prev) => !prev)}
                          >
                            <div className={companyStyles.multiSelectValuesWrap}>
                              {selectedDepartments.length === 0 ? (
                                <span className={companyStyles.multiSelectPlaceholder}>Select departments...</span>
                              ) : (
                                <>
                                  {selectedDepartments.slice(0, 1).map((dept) => (
                                    <span key={dept} className={companyStyles.multiSelectTag} title={dept}>
                                      <span>{dept}</span>
                                      <button
                                        type="button"
                                        className={companyStyles.multiSelectTagRemove}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleDeptToggle(dept);
                                        }}
                                      >
                                        <X size={10} />
                                      </button>
                                    </span>
                                  ))}
                                  {selectedDepartments.length > 1 && (
                                    <span className={companyStyles.multiSelectMoreBadge}>
                                      +{selectedDepartments.length - 1} more
                                    </span>
                                  )}
                                </>
                              )}
                            </div>
                            <div className={companyStyles.multiSelectActionsRight}>
                              {selectedDepartments.length > 0 && (
                                <button
                                  type="button"
                                  className={companyStyles.multiSelectClearBtn}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setFormData((prev) => ({ ...prev, departments: [], jobCategory: '' }));
                                  }}
                                >
                                  <X size={13} />
                                </button>
                              )}
                              <ChevronDown size={16} />
                            </div>
                          </div>

                          {isDeptDropdownOpen && (
                            <div className={companyStyles.multiSelectDropdownMenu}>
                              <div className={companyStyles.dropdownSearchWrap}>
                                <Search size={14} color="#94a3b8" />
                                <input
                                  type="text"
                                  className={companyStyles.dropdownSearchInput}
                                  placeholder="Filter departments..."
                                  value={deptSearchTerm}
                                  onChange={(e) => setDeptSearchTerm(e.target.value)}
                                  onClick={(e) => e.stopPropagation()}
                                />
                              </div>
                              <div className={companyStyles.dropdownControlBar}>
                                <span className={companyStyles.dropdownSelectedCount}>
                                  {selectedDepartments.length} of {deptOptions.length} selected
                                </span>
                                <div className={companyStyles.dropdownControlActions}>
                                  <button
                                    type="button"
                                    className={companyStyles.dropdownQuickBtn}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setFormData((prev) => ({
                                        ...prev,
                                        departments: [...deptOptions],
                                        jobCategory: deptOptions.join(', ')
                                      }));
                                    }}
                                  >
                                    Select All
                                  </button>
                                  <span style={{ color: '#cbd5e1' }}>•</span>
                                  <button
                                    type="button"
                                    className={companyStyles.dropdownQuickBtn}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setFormData((prev) => ({ ...prev, departments: [], jobCategory: '' }));
                                    }}
                                  >
                                    Clear All
                                  </button>
                                </div>
                              </div>
                              <div className={companyStyles.dropdownList}>
                                {filteredDepartments.length === 0 ? (
                                  <div className={companyStyles.noServicesFound}>No departments found</div>
                                ) : (
                                  filteredDepartments.map((dept) => {
                                    const checked = selectedDepartments.includes(dept);
                                    return (
                                      <div
                                        key={dept}
                                        className={`${companyStyles.dropdownOption} ${checked ? companyStyles.dropdownOptionSelected : ''}`}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleDeptToggle(dept);
                                        }}
                                      >
                                        <input type="checkbox" className={companyStyles.dropdownCheckbox} checked={checked} readOnly />
                                        <span className={companyStyles.dropdownOptionText}>{dept}</span>
                                        {checked && <Check size={14} color="#2563eb" style={{ marginLeft: 'auto' }} />}
                                      </div>
                                    );
                                  })
                                )}
                              </div>
                              <div className={companyStyles.dropdownFooter}>
                                <button
                                  type="button"
                                  className={companyStyles.dropdownDoneBtn}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setIsDeptDropdownOpen(false);
                                  }}
                                >
                                  Done
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className={companyStyles.formGroup} ref={desigDropdownRef}>
                        <label className={companyStyles.label}>
                          Designation / Role
                          {selectedDesignations.length > 0 && (
                            <span style={{ fontSize: '11px', color: '#2563eb', marginLeft: '6px', fontWeight: 600 }}>
                              ({selectedDesignations.length} selected)
                            </span>
                          )}
                        </label>
                        <div className={companyStyles.multiSelectContainer}>
                          <div
                            tabIndex={0}
                            role="combobox"
                            aria-expanded={isDesigDropdownOpen}
                            className={`${companyStyles.multiSelectTrigger} ${isDesigDropdownOpen ? companyStyles.multiSelectTriggerOpen : ''}`}
                            onClick={() => setIsDesigDropdownOpen((prev) => !prev)}
                          >
                            <div className={companyStyles.multiSelectValuesWrap}>
                              {selectedDesignations.length === 0 ? (
                                <span className={companyStyles.multiSelectPlaceholder}>Select designations...</span>
                              ) : (
                                <>
                                  {selectedDesignations.slice(0, 1).map((des) => (
                                    <span key={des} className={companyStyles.multiSelectTag} title={des}>
                                      <span>{des}</span>
                                      <button
                                        type="button"
                                        className={companyStyles.multiSelectTagRemove}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleDesigToggle(des);
                                        }}
                                      >
                                        <X size={10} />
                                      </button>
                                    </span>
                                  ))}
                                  {selectedDesignations.length > 1 && (
                                    <span className={companyStyles.multiSelectMoreBadge}>
                                      +{selectedDesignations.length - 1} more
                                    </span>
                                  )}
                                </>
                              )}
                            </div>
                            <div className={companyStyles.multiSelectActionsRight}>
                              {selectedDesignations.length > 0 && (
                                <button
                                  type="button"
                                  className={companyStyles.multiSelectClearBtn}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setFormData((prev) => ({ ...prev, appliedFor: [] }));
                                  }}
                                >
                                  <X size={13} />
                                </button>
                              )}
                              <ChevronDown size={16} />
                            </div>
                          </div>

                          {isDesigDropdownOpen && (
                            <div className={companyStyles.multiSelectDropdownMenu}>
                              <div className={companyStyles.dropdownSearchWrap}>
                                <Search size={14} color="#94a3b8" />
                                <input
                                  type="text"
                                  className={companyStyles.dropdownSearchInput}
                                  placeholder="Filter designations..."
                                  value={desigSearchTerm}
                                  onChange={(e) => setDesigSearchTerm(e.target.value)}
                                  onClick={(e) => e.stopPropagation()}
                                />
                              </div>
                              <div className={companyStyles.dropdownControlBar}>
                                <span className={companyStyles.dropdownSelectedCount}>
                                  {selectedDesignations.length} of {desigOptions.length} selected
                                </span>
                                <div className={companyStyles.dropdownControlActions}>
                                  <button
                                    type="button"
                                    className={companyStyles.dropdownQuickBtn}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setFormData((prev) => ({ ...prev, appliedFor: [...desigOptions] }));
                                    }}
                                  >
                                    Select All
                                  </button>
                                  <span style={{ color: '#cbd5e1' }}>•</span>
                                  <button
                                    type="button"
                                    className={companyStyles.dropdownQuickBtn}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setFormData((prev) => ({ ...prev, appliedFor: [] }));
                                    }}
                                  >
                                    Clear All
                                  </button>
                                </div>
                              </div>
                              <div className={companyStyles.dropdownList}>
                                {filteredDesignations.length === 0 ? (
                                  <div className={companyStyles.noServicesFound}>No designations found</div>
                                ) : (
                                  filteredDesignations.map((des) => {
                                    const checked = selectedDesignations.includes(des);
                                    return (
                                      <div
                                        key={des}
                                        className={`${companyStyles.dropdownOption} ${checked ? companyStyles.dropdownOptionSelected : ''}`}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleDesigToggle(des);
                                        }}
                                      >
                                        <input type="checkbox" className={companyStyles.dropdownCheckbox} checked={checked} readOnly />
                                        <span className={companyStyles.dropdownOptionText}>{des}</span>
                                        {checked && <Check size={14} color="#2563eb" style={{ marginLeft: 'auto' }} />}
                                      </div>
                                    );
                                  })
                                )}
                              </div>
                              <div className={companyStyles.dropdownFooter}>
                                <button
                                  type="button"
                                  className={companyStyles.dropdownDoneBtn}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setIsDesigDropdownOpen(false);
                                  }}
                                >
                                  Done
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </section>

                {/* 02. Joining & Banking */}
                <section
                  id="section-joining"
                  className={companyStyles.empSectionCard}
                  style={{ display: activeSection === 'section-joining' ? 'block' : 'none' }}
                >
                  <div className={companyStyles.empSectionHeader}>
                    <div className={companyStyles.empSectionHeaderLeft}>
                      <div>
                        <h2 className={companyStyles.empSectionTitle}>Joining &amp; Banking</h2>
                        <p className={companyStyles.empSectionSubtitle}>
                          Proposed joining date, police verification, and bank account details.
                        </p>
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
                    <div className={isEditMode ? companyStyles.empThreeColRow : companyStyles.empTwoColRow}>
                      <div className={companyStyles.formGroup}>
                        <label className={companyStyles.label}>Proposed Joining Date</label>
                        <input
                          type="date"
                          name="proposedJoiningDate"
                          className={companyStyles.input}
                          value={formData.proposedJoiningDate}
                          onChange={handleChange}
                        />
                      </div>

                      <div className={companyStyles.formGroup}>
                        <label className={companyStyles.label}>Police Verification Status</label>
                        <div className={companyStyles.selectWrapper}>
                          <select
                            name="policeVerificationStatus"
                            className={companyStyles.select}
                            value={formData.policeVerificationStatus}
                            onChange={handleChange}
                          >
                            <option value="Slip Submitted">Receipt / Slip Submitted</option>
                            <option value="Verified">✓ Cleared &amp; Verified</option>
                            <option value="Pending">Pending Application</option>
                          </select>
                        </div>
                      </div>

                      {isEditMode && (
                        <div className={companyStyles.formGroup}>
                          <label className={companyStyles.label}>Current Stage</label>
                          <div className={companyStyles.selectWrapper}>
                            <select
                              name="stage"
                              className={companyStyles.select}
                              value={formData.stage}
                              onChange={handleChange}
                            >
                              {ONBOARDING_STAGES.filter((s) => s.id !== 'all').map((st) => (
                                <option key={st.id} value={st.id}>{st.label}</option>
                              ))}
                            </select>
                          </div>
                        </div>
                      )}
                    </div>

                    <div className={companyStyles.empThreeColRow}>
                      <div className={companyStyles.formGroup}>
                        <label className={companyStyles.label}>Bank Name</label>
                        <input
                          type="text"
                          name="bankName"
                          className={companyStyles.input}
                          placeholder="e.g. HDFC Bank / SBI"
                          value={formData.bankName}
                          onChange={handleChange}
                        />
                      </div>

                      <div className={companyStyles.formGroup}>
                        <label className={companyStyles.label}>Bank Account Number</label>
                        <input
                          type="text"
                          name="bankAccount"
                          className={companyStyles.input}
                          placeholder="e.g. 501002918271"
                          value={formData.bankAccount}
                          onChange={handleChange}
                        />
                      </div>

                      <div className={companyStyles.formGroup}>
                        <label className={companyStyles.label}>Bank IFSC Code</label>
                        <input
                          type="text"
                          name="bankIfsc"
                          className={companyStyles.input}
                          placeholder="e.g. HDFC0001824"
                          value={formData.bankIfsc}
                          onChange={handleChange}
                        />
                      </div>
                    </div>
                  </div>
                </section>

                {/* 03. Notes & Remarks */}
                <section
                  id="section-notes"
                  className={companyStyles.empSectionCard}
                  style={{ display: activeSection === 'section-notes' ? 'block' : 'none' }}
                >
                  <div className={companyStyles.empSectionHeader}>
                    <div className={companyStyles.empSectionHeaderLeft}>
                      <div>
                        <h2 className={companyStyles.empSectionTitle}>Notes &amp; Remarks</h2>
                        <p className={companyStyles.empSectionSubtitle}>
                          Add onboarding remarks, site instructions, or document verification notes.
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className={companyStyles.formGroup}>
                    <label className={companyStyles.label}>Joining Notes / Remarks</label>
                    <textarea
                      name="notes"
                      rows="4"
                      className={companyStyles.textarea}
                      placeholder="Enter onboarding remarks, site instructions, or document verification notes..."
                      value={formData.notes}
                      onChange={handleChange}
                    />
                  </div>
                </section>

                {/* Bottom Save / Cancel Bar */}
                <div className={companyStyles.pageBottomBar}>
                  <button
                    type="submit"
                    className={companyStyles.empSaveBtn}
                    disabled={isSubmitting}
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 size={16} className={companyStyles.spinner} />
                        <span>Saving...</span>
                      </>
                    ) : (
                      <>
                        <Save size={16} />
                        <span>{isEditMode ? 'Save Changes' : 'Save & Onboard Candidate'}</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    className={companyStyles.cancelBtn}
                    onClick={() => navigate(onboardingBasePath)}
                    disabled={isSubmitting}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </form>
          </div>
        )}
      </div>
    </AdminLayout>
  );
}


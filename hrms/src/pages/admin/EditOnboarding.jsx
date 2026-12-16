import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate, useLocation, Link } from 'react-router-dom';
import {
  ChevronLeft,
  ChevronDown,
  Search,
  Check,
  X,
  Save,
  Loader2
} from 'lucide-react';
import AdminLayout from '../../components/layout/AdminLayout';
import Toast from '../../components/common/Toast';
import { useCompany } from '../../context/CompanyContext';
import {
  getStoredOnboarding,
  updateOnboardingCandidate,
  ONBOARDING_STAGES
} from '../../data/onboardingData';
import onboardingService from '../../services/onboardingService';
import masterService from '../../services/masterService';
import styles from './AddOnboarding.module.css';
import companyStyles from '../../components/companies/CompanyForm.module.css';

const parseListField = (val) => {
  if (Array.isArray(val)) return val.map((v) => String(v).trim()).filter(Boolean);
  if (typeof val === 'string') return val.split(',').map((v) => v.trim()).filter(Boolean);
  return [];
};

const QUICK_NAV_SECTIONS = [
  { id: 'section-candidate', number: '01', label: 'Candidate Info' },
  { id: 'section-joining', number: '02', label: 'Joining & Salary' },
  { id: 'section-notes', number: '03', label: 'Notes & Remarks' },
];

export default function EditOnboarding() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const isUserRoute = location.pathname.startsWith('/user');
  const onboardingBasePath = isUserRoute ? '/user/onboarding' : '/admin/onboarding';
  const dashboardPath = isUserRoute ? '/user/dashboard' : '/admin/dashboard';

  const { activeCompany } = useCompany();
  const currentCompanyId = activeCompany?.companyId || activeCompany?.id || 'RRS8392014SEC';

  const [candidate, setCandidate] = useState(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState({ message: '', type: 'success' });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errors, setErrors] = useState({});
  const [activeSection, setActiveSection] = useState('section-candidate');

  const [availableDepartments, setAvailableDepartments] = useState([]);
  const [availableDesignations, setAvailableDesignations] = useState([]);
  const [deptDropdownOpen, setDeptDropdownOpen] = useState(false);
  const [deptSearch, setDeptSearch] = useState('');
  const [desigDropdownOpen, setDesigDropdownOpen] = useState(false);
  const [desigSearch, setDesigSearch] = useState('');

  const deptDropdownRef = useRef(null);
  const desigDropdownRef = useRef(null);

  const showToast = (message, type = 'success') => setToast({ message, type });

  const [formData, setFormData] = useState({
    id: '',
    candidateId: '',
    candidateName: '',
    mobile: '',
    email: '',
    departments: [],
    appliedFor: [],
    offeredSalary: '19000',
    proposedJoiningDate: '',
    assignedClient: '',
    assignedSite: '',
    assignedShift: 'Day Shift (08:00 AM - 08:00 PM)',
    shirtSize: 'M (40)',
    trouserSize: '32',
    bootSize: '8',
    capIssued: false,
    badgeIssued: false,
    whistleIssued: false,
    torchIssued: false,
    stage: 'offer_accepted',
    notes: ''
  });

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
    const handleClickOutside = (event) => {
      if (deptDropdownRef.current && !deptDropdownRef.current.contains(event.target)) {
        setDeptDropdownOpen(false);
      }
      if (desigDropdownRef.current && !desigDropdownRef.current.contains(event.target)) {
        setDesigDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    let isMounted = true;
    const populate = (found) => {
      if (!isMounted || !found) return;
      setCandidate(found);
      const deptVal = found.departments?.length ? found.departments : found.jobCategory;
      const desigVal = found.appliedFor || found.offeredDesignation || '';
      setFormData({
        id: found.id || id,
        candidateId: found.candidateId || '',
        candidateName: found.candidateName || found.name || '',
        mobile: found.mobile || '',
        email: found.email || '',
        departments: parseListField(deptVal),
        appliedFor: parseListField(desigVal),
        offeredSalary: String(found.offeredSalary !== undefined ? found.offeredSalary : 19000),
        proposedJoiningDate: found.proposedJoiningDate || '',
        assignedClient: found.assignedClient || '',
        assignedSite: found.assignedSite || '',
        assignedShift: found.assignedShift || 'Day Shift (08:00 AM - 08:00 PM)',
        shirtSize: found.uniformKit?.shirtSize || 'M (40)',
        trouserSize: found.uniformKit?.trouserSize || '32',
        bootSize: found.uniformKit?.bootSize || '8',
        capIssued: Boolean(found.uniformKit?.capIssued),
        badgeIssued: Boolean(found.uniformKit?.badgeIssued),
        whistleIssued: Boolean(found.uniformKit?.whistleIssued),
        torchIssued: Boolean(found.uniformKit?.torchIssued),
        stage: found.stage || 'offer_accepted',
        notes: found.notes || ''
      });
      setLoading(false);
    };

    const list = getStoredOnboarding(currentCompanyId);
    const cached = list.find((item) => item.id === id);
    if (cached) populate(cached);

    onboardingService.getOnboardingById(id, currentCompanyId)
      .then((live) => {
        if (live) populate(live);
      })
      .catch(() => {
        if (!cached && isMounted) setLoading(false);
      });

    return () => { isMounted = false; };
  }, [id, currentCompanyId]);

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

  const toggleDepartment = (dept) => {
    setFormData((prev) => {
      const current = parseListField(prev.departments);
      const exists = current.includes(dept);
      return {
        ...prev,
        departments: exists ? current.filter((d) => d !== dept) : [...current, dept],
      };
    });
  };

  const toggleDesignation = (desig) => {
    setFormData((prev) => {
      const current = parseListField(prev.appliedFor);
      const exists = current.includes(desig);
      return {
        ...prev,
        appliedFor: exists ? current.filter((d) => d !== desig) : [...current, desig],
      };
    });
    if (errors.appliedFor) setErrors((prev) => ({ ...prev, appliedFor: '' }));
  };

  const validate = () => {
    const newErrors = {};
    if (!formData.candidateName.trim()) newErrors.candidateName = 'Candidate name is required.';
    if (!formData.mobile.trim()) newErrors.mobile = 'Mobile number is required.';
    if (parseListField(formData.appliedFor).length === 0) newErrors.appliedFor = 'Designation/Role is required.';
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
      const deptArr = parseListField(formData.departments);
      const desigStr = parseListField(formData.appliedFor).join(', ');

      const updatedFields = {
        candidateName: formData.candidateName.trim(),
        mobile: formData.mobile.trim(),
        email: formData.email.trim(),
        departments: deptArr,
        jobCategory: deptArr.join(', '),
        appliedFor: desigStr,
        offeredDesignation: desigStr,
        offeredSalary: Number(formData.offeredSalary || 0),
        proposedJoiningDate: formData.proposedJoiningDate,
        assignedClient: formData.assignedClient.trim(),
        assignedSite: formData.assignedSite.trim(),
        assignedShift: formData.assignedShift.trim(),
        stage: formData.stage,
        notes: formData.notes.trim(),
        uniformKit: {
          ...(candidate?.uniformKit || {}),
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
      setTimeout(() => {
        navigate(onboardingBasePath);
      }, 700);
    } catch (err) {
      console.error('Error updating onboarding:', err);
      showToast('Failed to update onboarding record.', 'error');
      setIsSubmitting(false);
    }
  };

  const selectSection = (sectionId) => {
    setActiveSection(sectionId);
  };

  if (loading) {
    return (
      <AdminLayout>
        <div className={styles.container} style={{ textAlign: 'center', padding: '60px 20px' }}>
          <Loader2 size={32} className={styles.spinner} style={{ color: 'var(--primary, #2563eb)' }} />
          <p style={{ marginTop: '12px', color: '#64748b' }}>Loading onboarding details...</p>
        </div>
      </AdminLayout>
    );
  }

  if (!candidate) {
    return (
      <AdminLayout>
        <div className={styles.container}>
          <div style={{ padding: '60px 20px', textAlign: 'center' }}>
            <h2>Onboarding Record Not Found</h2>
            <p style={{ color: 'var(--text-secondary, #64748b)' }}>
              No onboarding record found for reference ID "{id}".
            </p>
            <Link
              to={onboardingBasePath}
              className={companyStyles.colorfulBackBtn}
              style={{ display: 'inline-flex', marginTop: '16px', textDecoration: 'none' }}
            >
              <ChevronLeft size={14} />
              <span>Back to Onboarding</span>
            </Link>
          </div>
        </div>
      </AdminLayout>
    );
  }

  const selectedDepts = parseListField(formData.departments);
  const filteredDepts = availableDepartments.filter((d) =>
    d.toLowerCase().includes(deptSearch.toLowerCase())
  );
  const selectedDesigs = parseListField(formData.appliedFor);
  const filteredDesigs = availableDesignations.filter((d) =>
    d.toLowerCase().includes(desigSearch.toLowerCase())
  );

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
          <span className={styles.crumbActive}>Edit Onboarding</span>
        </nav>

        <div className={companyStyles.stackedPageWrap}>
          {/* Top Action Bar */}
          <div
            className={companyStyles.stackedTopActionBar}
            style={{ justifyContent: 'space-between', alignItems: 'center' }}
          >
            <div>
              <h1 style={{ margin: 0, fontSize: '16px', fontWeight: 600, color: '#0f172a' }}>
                Edit Onboarding Details
              </h1>
              <p style={{ margin: '2px 0 0', fontSize: '12px', color: '#64748b' }}>
                {formData.candidateName} • Ref ID: <strong style={{ color: '#0f172a' }}>{formData.id}</strong>
                {formData.candidateId ? ` • Recruitment Ref: ${formData.candidateId}` : ''}
              </p>
            </div>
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
            {/* Left Quick Navigation Sidebar */}
            <aside className={companyStyles.quickNavWrapper} aria-label="Quick Navigation">
              <div className={companyStyles.quickNavHeader}>
                <div className={companyStyles.quickNavTitle}>Quick Navigation</div>
              </div>
              <div className={companyStyles.quickNavList}>
                {QUICK_NAV_SECTIONS.map((sec) => {
                  const isActive = activeSection === sec.id;
                  return (
                    <button
                      key={sec.id}
                      type="button"
                      className={`${companyStyles.quickNavItem} ${isActive ? companyStyles.quickNavItemActive : ''}`}
                      onClick={() => selectSection(sec.id)}
                    >
                      <span className={`${companyStyles.quickNavNumber} ${isActive ? companyStyles.quickNavNumberActive : ''}`}>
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
              {/* Section 1: Candidate Info */}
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
                        Identity, contact, department, and designation details.
                      </p>
                    </div>
                  </div>
                </div>

                <div className={companyStyles.empThreeColRow}>
                  <div className={companyStyles.formGroup}>
                    <label className={companyStyles.label}>Onboarding Ref ID</label>
                    <input
                      type="text"
                      className={companyStyles.input}
                      value={formData.id}
                      readOnly
                      style={{ backgroundColor: '#f8fafc', fontWeight: 700, fontFamily: 'monospace' }}
                    />
                  </div>

                  <div className={companyStyles.formGroup}>
                    <label htmlFor="candidateName" className={companyStyles.label}>
                      Candidate Name <span className={companyStyles.required}>*</span>
                    </label>
                    <input
                      id="candidateName"
                      name="candidateName"
                      type="text"
                      className={`${companyStyles.input} ${errors.candidateName ? companyStyles.inputError : ''}`}
                      value={formData.candidateName}
                      onChange={handleChange}
                      required
                    />
                    {errors.candidateName && <span className={companyStyles.errorText}>{errors.candidateName}</span>}
                  </div>

                  <div className={companyStyles.formGroup}>
                    <label htmlFor="mobile" className={companyStyles.label}>
                      Contact Mobile <span className={companyStyles.required}>*</span>
                    </label>
                    <input
                      id="mobile"
                      name="mobile"
                      type="tel"
                      maxLength={10}
                      className={`${companyStyles.input} ${errors.mobile ? companyStyles.inputError : ''}`}
                      value={formData.mobile}
                      onChange={handleChange}
                      required
                    />
                    {errors.mobile && <span className={companyStyles.errorText}>{errors.mobile}</span>}
                  </div>
                </div>

                <div className={companyStyles.empThreeColRow} style={{ marginTop: '14px' }}>
                  <div className={companyStyles.formGroup}>
                    <label htmlFor="email" className={companyStyles.label}>Email ID</label>
                    <input
                      id="email"
                      name="email"
                      type="email"
                      className={companyStyles.input}
                      value={formData.email}
                      onChange={handleChange}
                    />
                  </div>

                  {/* Departments Multi-Select */}
                  <div className={companyStyles.formGroup}>
                    <label className={companyStyles.label}>Departments</label>
                    <div className={companyStyles.multiSelectContainer} ref={deptDropdownRef}>
                      <div
                        role="button"
                        tabIndex={0}
                        className={`${companyStyles.multiSelectTrigger} ${deptDropdownOpen ? companyStyles.multiSelectTriggerOpen : ''}`}
                        onClick={() => {
                          setDeptDropdownOpen((prev) => !prev);
                          setDesigDropdownOpen(false);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setDeptDropdownOpen((prev) => !prev);
                          }
                        }}
                      >
                        <div className={companyStyles.multiSelectValuesWrap}>
                          {selectedDepts.length === 0 ? (
                            <span className={companyStyles.multiSelectPlaceholder}>Select departments...</span>
                          ) : (
                            <>
                              {selectedDepts.slice(0, 2).map((dept) => (
                                <span key={dept} className={companyStyles.multiSelectTag}>
                                  {dept}
                                  <button
                                    type="button"
                                    className={companyStyles.multiSelectTagRemove}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      toggleDepartment(dept);
                                    }}
                                    aria-label={`Remove ${dept}`}
                                  >
                                    <X size={11} />
                                  </button>
                                </span>
                              ))}
                              {selectedDepts.length > 2 && (
                                <span className={companyStyles.multiSelectMoreBadge}>
                                  +{selectedDepts.length - 2} more
                                </span>
                              )}
                            </>
                          )}
                        </div>
                        <div className={companyStyles.multiSelectActionsRight}>
                          {selectedDepts.length > 0 && (
                            <button
                              type="button"
                              className={companyStyles.multiSelectClearBtn}
                              onClick={(e) => {
                                e.stopPropagation();
                                setFormData((prev) => ({ ...prev, departments: [] }));
                              }}
                              title="Clear all"
                            >
                              <X size={13} />
                            </button>
                          )}
                          <ChevronDown size={15} style={{ color: '#64748b' }} />
                        </div>
                      </div>

                      {deptDropdownOpen && (
                        <div className={companyStyles.multiSelectDropdownMenu}>
                          <div className={companyStyles.dropdownSearchWrap}>
                            <Search size={14} style={{ color: '#94a3b8' }} />
                            <input
                              type="text"
                              className={companyStyles.dropdownSearchInput}
                              placeholder="Filter departments..."
                              value={deptSearch}
                              onChange={(e) => setDeptSearch(e.target.value)}
                              onClick={(e) => e.stopPropagation()}
                            />
                          </div>
                          <div className={companyStyles.dropdownControlBar}>
                            <span className={companyStyles.dropdownSelectedCount}>
                              {selectedDepts.length} of {availableDepartments.length} selected
                            </span>
                            <div className={companyStyles.dropdownControlActions}>
                              <button
                                type="button"
                                className={companyStyles.dropdownQuickBtn}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setFormData((prev) => ({ ...prev, departments: [...availableDepartments] }));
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
                                  setFormData((prev) => ({ ...prev, departments: [] }));
                                }}
                              >
                                Clear All
                              </button>
                            </div>
                          </div>
                          <div className={companyStyles.dropdownList}>
                            {filteredDepts.length === 0 ? (
                              <div className={companyStyles.noServicesFound}>
                                No departments found in Company Setup
                              </div>
                            ) : (
                              filteredDepts.map((dept) => {
                                const isSelected = selectedDepts.includes(dept);
                                return (
                                  <div
                                    key={dept}
                                    className={`${companyStyles.dropdownOption} ${isSelected ? companyStyles.dropdownOptionSelected : ''}`}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      toggleDepartment(dept);
                                    }}
                                  >
                                    <span className={companyStyles.dropdownCheckbox}>
                                      {isSelected && <Check size={12} strokeWidth={3} />}
                                    </span>
                                    <span className={companyStyles.dropdownOptionText}>{dept}</span>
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
                                setDeptDropdownOpen(false);
                              }}
                            >
                              Done
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Designation / Role Multi-Select */}
                  <div className={companyStyles.formGroup}>
                    <label className={companyStyles.label}>
                      Designation / Role <span className={companyStyles.required}>*</span>
                    </label>
                    <div className={companyStyles.multiSelectContainer} ref={desigDropdownRef}>
                      <div
                        role="button"
                        tabIndex={0}
                        className={`${companyStyles.multiSelectTrigger} ${desigDropdownOpen ? companyStyles.multiSelectTriggerOpen : ''} ${errors.appliedFor ? companyStyles.inputError : ''}`}
                        onClick={() => {
                          setDesigDropdownOpen((prev) => !prev);
                          setDeptDropdownOpen(false);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setDesigDropdownOpen((prev) => !prev);
                          }
                        }}
                      >
                        <div className={companyStyles.multiSelectValuesWrap}>
                          {selectedDesigs.length === 0 ? (
                            <span className={companyStyles.multiSelectPlaceholder}>Select designations...</span>
                          ) : (
                            <>
                              {selectedDesigs.slice(0, 2).map((desig) => (
                                <span key={desig} className={companyStyles.multiSelectTag}>
                                  {desig}
                                  <button
                                    type="button"
                                    className={companyStyles.multiSelectTagRemove}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      toggleDesignation(desig);
                                    }}
                                    aria-label={`Remove ${desig}`}
                                  >
                                    <X size={11} />
                                  </button>
                                </span>
                              ))}
                              {selectedDesigs.length > 2 && (
                                <span className={companyStyles.multiSelectMoreBadge}>
                                  +{selectedDesigs.length - 2} more
                                </span>
                              )}
                            </>
                          )}
                        </div>
                        <div className={companyStyles.multiSelectActionsRight}>
                          {selectedDesigs.length > 0 && (
                            <button
                              type="button"
                              className={companyStyles.multiSelectClearBtn}
                              onClick={(e) => {
                                e.stopPropagation();
                                setFormData((prev) => ({ ...prev, appliedFor: [] }));
                              }}
                              title="Clear all"
                            >
                              <X size={13} />
                            </button>
                          )}
                          <ChevronDown size={15} style={{ color: '#64748b' }} />
                        </div>
                      </div>

                      {desigDropdownOpen && (
                        <div className={companyStyles.multiSelectDropdownMenu}>
                          <div className={companyStyles.dropdownSearchWrap}>
                            <Search size={14} style={{ color: '#94a3b8' }} />
                            <input
                              type="text"
                              className={companyStyles.dropdownSearchInput}
                              placeholder="Filter designations..."
                              value={desigSearch}
                              onChange={(e) => setDesigSearch(e.target.value)}
                              onClick={(e) => e.stopPropagation()}
                            />
                          </div>
                          <div className={companyStyles.dropdownControlBar}>
                            <span className={companyStyles.dropdownSelectedCount}>
                              {selectedDesigs.length} of {availableDesignations.length} selected
                            </span>
                            <div className={companyStyles.dropdownControlActions}>
                              <button
                                type="button"
                                className={companyStyles.dropdownQuickBtn}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setFormData((prev) => ({ ...prev, appliedFor: [...availableDesignations] }));
                                  if (errors.appliedFor) setErrors((prev) => ({ ...prev, appliedFor: '' }));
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
                            {filteredDesigs.length === 0 ? (
                              <div className={companyStyles.noServicesFound}>
                                No designations found in Company Setup
                              </div>
                            ) : (
                              filteredDesigs.map((desig) => {
                                const isSelected = selectedDesigs.includes(desig);
                                return (
                                  <div
                                    key={desig}
                                    className={`${companyStyles.dropdownOption} ${isSelected ? companyStyles.dropdownOptionSelected : ''}`}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      toggleDesignation(desig);
                                    }}
                                  >
                                    <span className={companyStyles.dropdownCheckbox}>
                                      {isSelected && <Check size={12} strokeWidth={3} />}
                                    </span>
                                    <span className={companyStyles.dropdownOptionText}>{desig}</span>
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
                                setDesigDropdownOpen(false);
                              }}
                            >
                              Done
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                    {errors.appliedFor && <span className={companyStyles.errorText}>{errors.appliedFor}</span>}
                  </div>
                </div>
              </section>

              {/* Section 2: Joining & Salary */}
              <section
                id="section-joining"
                className={companyStyles.empSectionCard}
                style={{ display: activeSection === 'section-joining' ? 'block' : 'none' }}
              >
                <div className={companyStyles.empSectionHeader}>
                  <div className={companyStyles.empSectionHeaderLeft}>
                    <div>
                      <h2 className={companyStyles.empSectionTitle}>Joining & Salary</h2>
                      <p className={companyStyles.empSectionSubtitle}>
                        Proposed joining date, offered salary, and onboarding stage.
                      </p>
                    </div>
                  </div>
                </div>

                <div className={companyStyles.empThreeColRow}>
                  <div className={companyStyles.formGroup}>
                    <label htmlFor="proposedJoiningDate" className={companyStyles.label}>
                      Proposed Joining Date
                    </label>
                    <input
                      id="proposedJoiningDate"
                      name="proposedJoiningDate"
                      type="date"
                      className={companyStyles.input}
                      value={formData.proposedJoiningDate}
                      onChange={handleChange}
                    />
                  </div>

                  <div className={companyStyles.formGroup}>
                    <label htmlFor="offeredSalary" className={companyStyles.label}>
                      Offered Salary (₹ / Month) <span className={companyStyles.required}>*</span>
                    </label>
                    <input
                      id="offeredSalary"
                      name="offeredSalary"
                      type="number"
                      min="0"
                      className={`${companyStyles.input} ${errors.offeredSalary ? companyStyles.inputError : ''}`}
                      value={formData.offeredSalary}
                      onChange={handleChange}
                      required
                    />
                    {errors.offeredSalary && <span className={companyStyles.errorText}>{errors.offeredSalary}</span>}
                  </div>

                  <div className={companyStyles.formGroup}>
                    <label htmlFor="stage" className={companyStyles.label}>Current Stage</label>
                    <div className={companyStyles.selectWrapper}>
                      <select
                        id="stage"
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
                </div>
              </section>

              {/* Section 3: Notes & Remarks */}
              <section
                id="section-notes"
                className={companyStyles.empSectionCard}
                style={{ display: activeSection === 'section-notes' ? 'block' : 'none' }}
              >
                <div className={companyStyles.empSectionHeader}>
                  <div className={companyStyles.empSectionHeaderLeft}>
                    <div>
                      <h2 className={companyStyles.empSectionTitle}>Notes & Remarks</h2>
                      <p className={companyStyles.empSectionSubtitle}>
                        Internal HR notes regarding deployment, verification, or uniforms.
                      </p>
                    </div>
                  </div>
                </div>

                <div className={companyStyles.formGroup}>
                  <label htmlFor="notes" className={companyStyles.label}>HR Remarks & Notes</label>
                  <textarea
                    id="notes"
                    name="notes"
                    rows={3}
                    className={companyStyles.textarea}
                    placeholder="Enter internal HR notes regarding deployment, document verification, or uniforms..."
                    value={formData.notes}
                    onChange={handleChange}
                  />
                </div>
              </section>

              {/* Bottom Action Bar */}
              <div className={companyStyles.pageBottomBar}>
                <button
                  type="submit"
                  className={companyStyles.empSaveBtn}
                  disabled={isSubmitting}
                >
                  {isSubmitting ? (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                      <Loader2 size={15} className={companyStyles.spinner} />
                      <span>Saving...</span>
                    </span>
                  ) : (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                      <Save size={15} />
                      <span>Save Changes</span>
                    </span>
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
      </div>
    </AdminLayout>
  );
}


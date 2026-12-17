import React, { useState, useMemo, useEffect, useRef } from 'react';
import { Link, useNavigate, useParams, useLocation } from 'react-router-dom';
import {
  ChevronLeft,
  ChevronRight,
  Check,
  Loader2,
  FileText,
  ChevronDown,
  Search,
  X,
  Image,
  Save
} from 'lucide-react';
import AdminLayout from '../../components/layout/AdminLayout';
import Toast from '../../components/common/Toast';
import NewCandidateForm from '../../components/recruitment/NewCandidateForm';
import { useCompany } from '../../context/CompanyContext';
import masterService from '../../services/masterService';
import candidateService from '../../services/candidateService';
import storageService from '../../services/storageService';
import {
  generateNextCandidateId,
  addCandidate,
  updateCandidate,
  getStoredCandidates,
  fetchCompanyCandidates
} from '../../data/recruitmentData';
import styles from './AddCandidate.module.css';
import companyStyles from '../../components/companies/CompanyForm.module.css';

const parseListField = (val) => {
  if (!val) return [];
  if (Array.isArray(val)) return val;
  if (typeof val === 'string') {
    return val.split(',').map((s) => s.trim()).filter(Boolean);
  }
  return [];
};

// Exact Sources from user's table
const RECRUITMENT_SOURCES = [
  'Walk-in',
  'WhatsApp',
  'Email',
  'Website',
  'Reference',
  'Job Portal',
  'Other'
];

// Common Skill Options
const COMMON_SKILLS = [
  'Security Operations',
  'CCTV Monitoring',
  'Access Control & Frisking',
  'Fire Safety & Drill',
  'First Aid',
  'Crowd Management',
  'Visitor Register Maintenance',
  'Housekeeping & Cleaning',
  'Floor Machine Handling',
  'Basic Computer & Excel',
  'English Communication',
  'Driving License'
];

const INDIAN_STATES = [
  'Uttar Pradesh', 'Delhi NCR', 'Haryana', 'Rajasthan', 'Madhya Pradesh',
  'Bihar', 'Punjab', 'Maharashtra', 'Gujarat', 'Uttarakhand', 'West Bengal',
  'Karnataka', 'Tamil Nadu', 'Telangana', 'Andhra Pradesh', 'Other'
];

const parseJobCategories = (val) => {
  if (!val) return [];
  if (Array.isArray(val)) return val;
  if (typeof val === 'string') {
    return val.split(',').map((s) => s.trim()).filter(Boolean);
  }
  return [];
};

export default function AddCandidate() {
  const navigate = useNavigate();
  const location = useLocation();
  const { id } = useParams();
  const isEdit = Boolean(id);
  const isUserPanel = location.pathname.startsWith('/user');
  const recruitmentBasePath = isUserPanel ? '/user/recruitment' : '/admin/recruitment';
  const dashboardPath = isUserPanel ? '/user/dashboard' : '/admin/dashboard';

  const { activeCompany } = useCompany();
  const currentCompanyId = activeCompany?.companyId || activeCompany?.id || 'RRS8392014SEC';
  const autoCandidateId = useMemo(() => generateNextCandidateId(currentCompanyId), [currentCompanyId]);

  const [isDetailedMode, setIsDetailedMode] = useState(isEdit);
  const [activeSection, setActiveSection] = useState('section-basic');
  const [availableDepartments, setAvailableDepartments] = useState([]);
  const [availableDesignations, setAvailableDesignations] = useState([]);

  // Multi-select dropdown state for Departments & searchable dropdown for Designation
  const deptDropdownRef = useRef(null);
  const [isDeptDropdownOpen, setIsDeptDropdownOpen] = useState(false);
  const [deptSearchTerm, setDeptSearchTerm] = useState('');

  const desigDropdownRef = useRef(null);
  const [isDesigDropdownOpen, setIsDesigDropdownOpen] = useState(false);
  const [desigSearchTerm, setDesigSearchTerm] = useState('');

  const [toast, setToast] = useState({ message: '', type: 'success' });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errors, setErrors] = useState({});
  const [candidateList, setCandidateList] = useState([]);
  const [activeNavBtn, setActiveNavBtn] = useState(null);

  useEffect(() => {
    if (!isEdit || !currentCompanyId) return;
    let isMounted = true;
    const sortList = (list) =>
      [...list].sort((a, b) => {
        const codeA = String(a?.id || a?._id || '').trim();
        const codeB = String(b?.id || b?._id || '').trim();
        return codeA.localeCompare(codeB, undefined, { numeric: true, sensitivity: 'base' });
      });

    const cached = getStoredCandidates(currentCompanyId);
    if (Array.isArray(cached) && cached.length > 0 && isMounted) {
      setCandidateList(sortList(cached));
    }

    fetchCompanyCandidates(currentCompanyId)
      .then((live) => {
        if (isMounted && Array.isArray(live) && live.length > 0) {
          setCandidateList(sortList(live));
        }
      })
      .catch(() => {});

    return () => { isMounted = false; };
  }, [isEdit, currentCompanyId]);

  const currentCandIdx = candidateList.findIndex(
    (c) => String(c._id) === String(id) || String(c.id) === String(id)
  );
  const hasPrevCandidate = currentCandIdx > 0;
  const hasNextCandidate = currentCandIdx >= 0 && currentCandIdx < candidateList.length - 1;

  const handlePrevCandidate = () => {
    if (!hasPrevCandidate) return;
    const prev = candidateList[currentCandIdx - 1];
    const targetId = prev._id || prev.id;
    if (targetId) navigate(`${recruitmentBasePath}/${targetId}/edit`);
  };

  const handleNextCandidate = () => {
    if (!hasNextCandidate) return;
    const next = candidateList[currentCandIdx + 1];
    const targetId = next._id || next.id;
    if (targetId) navigate(`${recruitmentBasePath}/${targetId}/edit`);
  };

  const showToast = (message, type = 'success') => setToast({ message, type });

  // Form state strictly holding user's specified fields
  const [formData, setFormData] = useState({
    // 1. Candidate ID (Auto Generated)
    id: autoCandidateId,

    // 2. Candidate Name (First, Middle, Last + Full Name)
    name: '',
    firstName: '',
    middleName: '',
    lastName: '',

    // 3. Mobile Number (Primary & Alternate)
    mobile: '',
    altMobile: '',

    // 4. WhatsApp Number (Contact)
    whatsapp: '',

    // 5. Email ID (Email)
    email: '',

    // 6. Present Address (City / State / Full Address)
    address: '',
    city: 'Noida',
    state: 'Uttar Pradesh',

    // 7. Departments (Mapped from Company Setup -> Departments)
    departments: [],

    // 8. Applied For (Job Designation mapped from Company Setup -> Designations - multi-select)
    appliedFor: [],

    // 9. Experience (Fresher / Experienced)
    experience: 'Experienced',

    // 10. Total Experience (Years)
    totalExperienceYears: 2,

    // 11. Last Company (Previous Employer)
    lastCompany: '',

    // 12. Last Salary (Previous Salary)
    lastSalary: '',

    // 13. Expected Salary
    expectedSalary: '',

    // 14. Minimum Expected Salary
    minExpectedSalary: '',

    // 15. Maximum Expected Salary
    maxExpectedSalary: '',

    // 16. Preferred Location (Job Location)
    preferredLocation: '',

    // 17. Photo (Candidate Photo - Upload JPG / PNG)
    photo: '',
    photoName: '',

    // 18. Resume Upload (Upload PDF / DOC)
    resumeUrl: '',
    resumeName: '',
    resumeSize: '',

    // 19. Skills (Multiple Skills)
    skills: ['Security Operations'],
    customSkill: '',

    // 20. Source (Walk-in / WhatsApp / Email / Website / Reference)
    source: 'Walk-in',

    // 21. Registration Date (Auto Date)
    registrationDate: new Date().toISOString().split('T')[0],

    // Candidate Status
    status: 'applied',

    // 22. Remarks (HR Notes)
    remarks: ''
  });

  // Dynamically load Departments & Designations from Company Setup (Masters)
  useEffect(() => {
    let isMounted = true;
    const loadCompanySetupMasters = async () => {
      if (!currentCompanyId) return;
      try {
        const [deptsRes, desigRes] = await Promise.all([
          masterService.getMasters('departments', currentCompanyId, true).catch(() => []),
          masterService.getMasters('designations', currentCompanyId, true).catch(() => [])
        ]);

        if (!isMounted) return;

        const deptNames = (Array.isArray(deptsRes) ? deptsRes : [])
          .filter((d) => !d.status || d.status.toLowerCase() === 'active')
          .map((d) => d.name || d.departmentName || d)
          .filter(Boolean);
        setAvailableDepartments(deptNames);

        const desigNames = (Array.isArray(desigRes) ? desigRes : [])
          .filter((ds) => !ds.status || ds.status.toLowerCase() === 'active')
          .map((ds) => ds.name || ds.designationName || ds)
          .filter(Boolean);
        setAvailableDesignations(desigNames);
      } catch (e) {
        console.error('Failed to load departments/designations from Company Setup:', e);
      }
    };

    loadCompanySetupMasters();

    const handleUpdate = () => loadCompanySetupMasters();
    window.addEventListener('masters-updated', handleUpdate);
    return () => {
      isMounted = false;
      window.removeEventListener('masters-updated', handleUpdate);
    };
  }, [currentCompanyId]);

  // Click outside to close departments / designation dropdowns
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

  useEffect(() => {
    let isMounted = true;
    if (!isEdit) {
      if (autoCandidateId) {
        setFormData((prev) => ({ ...prev, id: autoCandidateId }));
      }
      candidateService.getNextCandidateId(currentCompanyId)
        .then((dbNextId) => {
          if (isMounted && dbNextId) {
            setFormData((prev) => ({ ...prev, id: dbNextId }));
          }
        })
        .catch(() => {});
    }
    return () => { isMounted = false; };
  }, [autoCandidateId, isEdit, currentCompanyId]);

  useEffect(() => {
    let isMounted = true;
    if (isEdit) {
      const candidates = getStoredCandidates(currentCompanyId);
      const existing = candidates.find((c) => c.id === id);
      const populate = (data) => {
        if (!isMounted || !data) return;
        const nameParts = (data.name || '').trim().split(/\s+/).filter(Boolean);
        const fName = data.firstName ?? (nameParts[0] || '');
        const mName = data.middleName ?? (nameParts.length > 2 ? nameParts.slice(1, -1).join(' ') : '');
        const lName = data.lastName ?? (nameParts.length > 1 ? nameParts[nameParts.length - 1] : '');
        setFormData({
          id: data.id || id,
          name: data.name || '',
          firstName: fName,
          middleName: mName,
          lastName: lName,
          mobile: data.mobile || '',
          altMobile: data.altMobile || '',
          whatsapp: data.whatsapp || '',
          email: data.email || '',
          address: data.address || '',
          city: data.city || 'Noida',
          state: data.state || 'Uttar Pradesh',
          departments: parseListField(data.departments || data.department || data.jobCategory || data.jobCategories),
          appliedFor: parseListField(data.appliedFor),
          experience: data.experience || 'Experienced',
          totalExperienceYears: data.totalExperienceYears !== undefined ? data.totalExperienceYears : 2,
          lastCompany: data.lastCompany || '',
          lastSalary: data.lastSalary !== undefined ? data.lastSalary : '',
          expectedSalary: data.expectedSalary !== undefined ? data.expectedSalary : '',
          minExpectedSalary: data.minExpectedSalary !== undefined ? data.minExpectedSalary : '',
          maxExpectedSalary: data.maxExpectedSalary !== undefined ? data.maxExpectedSalary : '',
          preferredLocation: data.preferredLocation || '',
          photo: data.photo || '',
          photoName: data.photoName || '',
          resumeUrl: data.resumeUrl || '',
          resumeName: data.resumeName || data.resumeUrl || '',
          resumeSize: data.resumeSize || '',
          skills: Array.isArray(data.skills) ? data.skills : [],
          customSkill: '',
          source: data.source || 'Walk-in',
          registrationDate: data.registrationDate || new Date().toISOString().split('T')[0],
          status: data.status || 'applied',
          remarks: data.remarks || ''
        });
      };

      if (existing) {
        populate(existing);
      }

      candidateService.getCandidateById(id, currentCompanyId)
        .then((live) => {
          if (live) populate(live);
        })
        .catch(() => {
          if (!existing) {
            showToast(`Candidate "${id}" not found`, 'error');
            setTimeout(() => navigate('/admin/recruitment'), 1500);
          }
        });
    }
    return () => { isMounted = false; };
  }, [id, isEdit, currentCompanyId, navigate]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (errors[name]) {
      setErrors((prev) => ({ ...prev, [name]: '' }));
    }
  };

  const handleCopyMobileToWhatsApp = () => {
    if (formData.mobile) {
      setFormData((prev) => ({ ...prev, whatsapp: prev.mobile }));
      showToast('Copied Mobile Number to WhatsApp', 'info');
    }
  };

  const handleDepartmentToggle = (deptName) => {
    setFormData((prev) => {
      const current = Array.isArray(prev.departments)
        ? prev.departments
        : (prev.departments ? [prev.departments] : []);
      const exists = current.includes(deptName);
      const next = exists
        ? current.filter((d) => d !== deptName)
        : [...current, deptName];
      return { ...prev, departments: next };
    });
    if (errors.departments) {
      setErrors((prev) => ({ ...prev, departments: '' }));
    }
  };

  const handleSelectAllDepartments = () => {
    setFormData((prev) => ({ ...prev, departments: [...availableDepartments] }));
  };

  const handleClearAllDepartments = () => {
    setFormData((prev) => ({ ...prev, departments: [] }));
  };

  const handleRemoveSingleDepartment = (e, deptName) => {
    e.stopPropagation();
    handleDepartmentToggle(deptName);
  };

  const handleDeptTriggerClear = (e) => {
    e.stopPropagation();
    handleClearAllDepartments();
  };

  const handleDesignationToggle = (desName) => {
    setFormData((prev) => {
      const current = parseListField(prev.appliedFor);
      const exists = current.includes(desName);
      const next = exists
        ? current.filter((d) => d !== desName)
        : [...current, desName];
      return { ...prev, appliedFor: next };
    });
    if (errors.appliedFor) {
      setErrors((prev) => ({ ...prev, appliedFor: '' }));
    }
  };

  const handleToggleSkill = (skill) => {
    setFormData((prev) => {
      const exists = prev.skills.includes(skill);
      return {
        ...prev,
        skills: exists ? prev.skills.filter((s) => s !== skill) : [...prev.skills, skill]
      };
    });
  };

  const handleAddCustomSkill = (e) => {
    if (e.key && e.key !== 'Enter') return;
    if (e.preventDefault) e.preventDefault();
    const val = formData.customSkill.trim();
    if (!val) return;
    if (formData.skills.includes(val)) {
      showToast('Skill already added', 'warning');
      return;
    }
    setFormData((prev) => ({
      ...prev,
      skills: [...prev.skills, val],
      customSkill: ''
    }));
  };

  const handlePhotoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showToast('Please upload a valid JPG or PNG image.', 'error');
      return;
    }
    const compId = currentCompanyId || 'RRS8392014SEC';
    try {
      const uploaded = await storageService.uploadFile(file, 'images', compId);
      setFormData((prev) => ({
        ...prev,
        photo: uploaded.url,
        photoName: file.name
      }));
      showToast('✓ Candidate photo uploaded to Cloudflare R2!', 'success');
    } catch (err) {
      console.warn('R2 photo upload failed, fallback:', err);
      const reader = new FileReader();
      reader.onload = (event) => {
        setFormData((prev) => ({
          ...prev,
          photo: event.target.result,
          photoName: file.name
        }));
        showToast('Candidate photo attached locally!', 'info');
      };
      reader.readAsDataURL(file);
    }
  };

  const handleResumeUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const sizeKb = (file.size / 1024).toFixed(0);
    const sizeStr = Number(sizeKb) > 1024 ? `${(Number(sizeKb) / 1024).toFixed(1)} MB` : `${sizeKb} KB`;
    const compId = currentCompanyId || 'RRS8392014SEC';

    try {
      const uploaded = await storageService.uploadFile(file, 'documents', compId);
      setFormData((prev) => ({
        ...prev,
        resumeUrl: uploaded.url,
        resumeName: file.name,
        resumeSize: sizeStr
      }));
      showToast(`✓ Resume uploaded to Cloudflare R2: ${file.name}`, 'success');
    } catch (err) {
      console.warn('R2 resume upload failed, fallback:', err);
      setFormData((prev) => ({
        ...prev,
        resumeUrl: file.name,
        resumeName: file.name,
        resumeSize: sizeStr
      }));
      showToast(`Resume attached: ${file.name}`, 'success');
    }
  };

  const validate = () => {
    const newErrors = {};
    if (!formData.name.trim()) {
      newErrors.name = 'Candidate Name is required';
    }
    if (!formData.mobile.trim()) {
      newErrors.mobile = 'Primary Mobile is required';
    }
    const appliedForArr = parseListField(formData.appliedFor);
    if (appliedForArr.length === 0) {
      newErrors.appliedFor = 'Applied Designation is required';
    }
    if (!formData.expectedSalary) {
      newErrors.expectedSalary = 'Expected Salary is required';
    }
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) {
      showToast('Please fill out all mandatory fields.', 'error');
      return;
    }

    setIsSubmitting(true);

    const deptArray = Array.isArray(formData.departments)
      ? formData.departments
      : (formData.departments ? [formData.departments] : []);
    const deptStr = deptArray.join(', ');

    const payload = {
      id: formData.id,
      candidateId: formData.id,
      companyId: currentCompanyId,
      companyName: activeCompany?.name || activeCompany?.companyName || '',
      name: formData.name.trim(),
      mobile: formData.mobile.trim(),
      altMobile: formData.altMobile.trim(),
      whatsapp: formData.whatsapp.trim() || formData.mobile.trim(),
      email: formData.email.trim(),
      address: formData.address.trim(),
      city: formData.city.trim(),
      state: formData.state,

      departments: deptArray,
      department: deptStr || (deptArray[0] || ''),
      jobCategory: deptStr || (deptArray[0] || ''),
      jobCategories: deptArray,
      appliedFor: parseListField(formData.appliedFor).join(', '),
      preferredLocation: formData.preferredLocation.trim(),

      experience: formData.experience,
      totalExperienceYears: formData.experience === 'Fresher' ? 0 : Number(formData.totalExperienceYears || 0),
      lastCompany: formData.experience === 'Fresher' ? '' : formData.lastCompany.trim(),
      lastSalary: formData.experience === 'Fresher' ? 0 : Number(formData.lastSalary || 0),

      expectedSalary: Number(formData.expectedSalary || 0),
      minExpectedSalary: Number(formData.minExpectedSalary || formData.expectedSalary || 0),
      maxExpectedSalary: Number(formData.maxExpectedSalary || formData.expectedSalary || 0),

      skills: formData.skills,
      photo: formData.photo,
      photoName: formData.photoName || '',
      resumeUrl: formData.resumeName || formData.resumeUrl || '',
      resumeName: formData.resumeName || '',
      resumeSize: formData.resumeSize || '',
      source: formData.source,
      registrationDate: formData.registrationDate,
      remarks: formData.remarks.trim(),

      status: formData.status || 'applied',
      interviews: []
    };

    try {
      if (isEdit) {
        const updated = await updateCandidate(id, payload, currentCompanyId);
        showToast(`Candidate "${updated?.name || payload.name}" updated successfully!`, 'success');
        setTimeout(() => {
          navigate('/admin/recruitment');
        }, 700);
        return;
      }
      const created = await addCandidate(payload, currentCompanyId);
      showToast(`Candidate "${created.name}" (${created.id}) added successfully!`, 'success');
      setTimeout(() => {
        navigate(`/admin/recruitment/${created.id}`);
      }, 700);
    } catch (err) {
      showToast('Error adding candidate. Please try again.', 'error');
      setIsSubmitting(false);
    }
  };

  const selectedDepartments = Array.isArray(formData.departments)
    ? formData.departments
    : (formData.departments ? [formData.departments] : []);

  const filteredDepartments = availableDepartments.filter((dept) =>
    (dept || '').toLowerCase().includes((deptSearchTerm || '').toLowerCase().trim())
  );

  const selectedDesignations = parseListField(formData.appliedFor);
  const designationOptions = Array.from(new Set([...availableDesignations, ...selectedDesignations]));

  const filteredDesignations = designationOptions.filter((des) =>
    (des || '').toLowerCase().includes((desigSearchTerm || '').toLowerCase().trim())
  );

  const CANDIDATE_NAV_SECTIONS = [
    { id: 'section-basic', number: '01', label: 'Basic Info' },
    { id: 'section-experience', number: '02', label: 'Experience & Salary' },
    { id: 'section-skills', number: '03', label: 'Skills & Remarks' }
  ];

  return (
    <AdminLayout>
      <div className={styles.container}>
        {/* Toast Notification */}
        {toast.message && (
          <Toast
            message={toast.message}
            type={toast.type}
            onClose={() => setToast({ message: '', type: 'success' })}
          />
        )}

        {/* Breadcrumb Navigation */}
        <nav className={styles.breadcrumb} aria-label="Breadcrumb">
          <Link to={dashboardPath} className={styles.crumbLink}>
            Dashboard
          </Link>
          <span className={styles.separator}>/</span>
          <span className={styles.crumbLink}>Talent &amp; Recruitment</span>
          <span className={styles.separator}>/</span>
          <Link to={recruitmentBasePath} className={styles.crumbLink}>
            Recruitment
          </Link>
          <span className={styles.separator}>/</span>
          <span className={styles.crumbActive}>{isEdit ? 'Edit Candidate' : 'Add Candidate'}</span>
        </nav>

        {!isDetailedMode ? (
          <NewCandidateForm
            formData={formData}
            setFormData={setFormData}
            errors={errors}
            availableDepartments={availableDepartments}
            availableDesignations={availableDesignations}
            recruitmentSources={RECRUITMENT_SOURCES}
            indianStates={INDIAN_STATES}
            onChange={handleChange}
            onCopyMobileToWhatsApp={handleCopyMobileToWhatsApp}
            onDepartmentToggle={handleDepartmentToggle}
            onPhotoUpload={handlePhotoUpload}
            onResumeUpload={handleResumeUpload}
            onSubmit={handleSubmit}
            onCancel={() => navigate(recruitmentBasePath)}
            onSwitchToDetailed={() => setIsDetailedMode(true)}
            isSubmitting={isSubmitting}
            isEdit={isEdit}
          />
        ) : (
          <div className={companyStyles.stackedPageWrap}>
            {/* Top Action Buttons (Matching Clients) */}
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
                <span>Candidate Form</span>
              </button>

              <button
                type="button"
                className={companyStyles.colorfulBackBtn}
                onClick={() => navigate(recruitmentBasePath)}
                disabled={isSubmitting}
              >
                <ChevronLeft size={14} />
                <span>Back to Recruitment</span>
              </button>
            </div>

            <form onSubmit={handleSubmit} className={companyStyles.stackedLayout}>
              {/* Left Quick Navigation Sidebar */}
              <aside className={companyStyles.quickNavWrapper} aria-label="Quick Navigation">
                {isEdit ? (
                  <div className={companyStyles.sidebarRecordHeader}>
                    <div className={companyStyles.navRoundButtonsRow}>
                      <button
                        type="button"
                        className={`${companyStyles.roundNavBtn} ${activeNavBtn === 'prev' ? companyStyles.roundNavBtnActive : ''}`}
                        onClick={() => {
                          setActiveNavBtn('prev');
                          handlePrevCandidate();
                          setTimeout(() => setActiveNavBtn(null), 350);
                        }}
                        disabled={!hasPrevCandidate}
                        title={hasPrevCandidate ? 'Previous Candidate' : 'No previous candidate'}
                        aria-label="Previous Candidate"
                      >
                        <ChevronLeft size={15} strokeWidth={2.5} />
                      </button>
                      <button
                        type="button"
                        className={`${companyStyles.roundNavBtn} ${activeNavBtn === 'next' ? companyStyles.roundNavBtnActive : ''}`}
                        onClick={() => {
                          setActiveNavBtn('next');
                          handleNextCandidate();
                          setTimeout(() => setActiveNavBtn(null), 350);
                        }}
                        disabled={!hasNextCandidate}
                        title={hasNextCandidate ? 'Next Candidate' : 'No next candidate'}
                        aria-label="Next Candidate"
                      >
                        <ChevronRight size={15} strokeWidth={2.5} />
                      </button>
                    </div>

                    <div className={companyStyles.sidebarDivider} />

                    <div className={companyStyles.sidebarRecordInfo}>
                      <h3 className={companyStyles.sidebarRecordName}>
                        {formData.name || 'Candidate Details'}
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
                  {CANDIDATE_NAV_SECTIONS.map((sec) => {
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
                {/* 01. Basic Info */}
                <section
                  id="section-basic"
                  className={companyStyles.empSectionCard}
                  style={{ display: activeSection === 'section-basic' ? 'block' : 'none' }}
                >
                  <div className={companyStyles.empSectionHeader}>
                    <div className={companyStyles.empSectionHeaderLeft}>
                      <div>
                        <h2 className={companyStyles.empSectionTitle}>
                          {isEdit ? 'Edit Candidate — Basic Info' : 'Basic Info'}
                        </h2>
                        <p className={companyStyles.empSectionSubtitle}>
                          Candidate identity, contact details, job category, location, and uploads.
                        </p>
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 160px', gap: '24px', alignItems: 'start' }}>
                    {/* Left Side: 2-Column Fields */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px', minWidth: 0 }}>
                      {/* Row 1: Candidate ID, First Name */}
                      <div className={companyStyles.empTwoColRow}>
                        <div className={companyStyles.formGroup}>
                          <label htmlFor="id" className={companyStyles.label}>Candidate ID</label>
                          <input
                            id="id"
                            name="id"
                            type="text"
                            className={companyStyles.input}
                            style={{ backgroundColor: '#f1f5f9', fontWeight: 600, fontFamily: 'monospace' }}
                            value={formData.id}
                            readOnly
                          />
                        </div>

                        <div className={companyStyles.formGroup}>
                          <label htmlFor="firstName" className={companyStyles.label}>
                            First Name <span className={companyStyles.required}>*</span>
                          </label>
                          <input
                            id="firstName"
                            name="firstName"
                            type="text"
                            className={`${companyStyles.input} ${errors.name ? companyStyles.inputError : ''}`}
                            placeholder="First Name"
                            value={formData.firstName || ''}
                            onChange={(e) => {
                              const first = e.target.value;
                              setFormData((prev) => ({
                                ...prev,
                                firstName: first,
                                name: [first.trim(), (prev.middleName || '').trim(), (prev.lastName || '').trim()]
                                  .filter(Boolean)
                                  .join(' ')
                              }));
                              if (errors.name) setErrors((prev) => ({ ...prev, name: '' }));
                            }}
                            required
                          />
                          {errors.name && <span className={companyStyles.errorText}>{errors.name}</span>}
                        </div>
                      </div>

                      {/* Row 1B: Middle Name, Last Name */}
                      <div className={companyStyles.empTwoColRow}>
                        <div className={companyStyles.formGroup}>
                          <label htmlFor="middleName" className={companyStyles.label}>
                            Middle Name
                          </label>
                          <input
                            id="middleName"
                            name="middleName"
                            type="text"
                            className={companyStyles.input}
                            placeholder="Middle Name"
                            value={formData.middleName || ''}
                            onChange={(e) => {
                              const middle = e.target.value;
                              setFormData((prev) => ({
                                ...prev,
                                middleName: middle,
                                name: [(prev.firstName || '').trim(), middle.trim(), (prev.lastName || '').trim()]
                                  .filter(Boolean)
                                  .join(' ')
                              }));
                            }}
                          />
                        </div>

                        <div className={companyStyles.formGroup}>
                          <label htmlFor="lastName" className={companyStyles.label}>
                            Last Name
                          </label>
                          <input
                            id="lastName"
                            name="lastName"
                            type="text"
                            className={companyStyles.input}
                            placeholder="Last Name"
                            value={formData.lastName || ''}
                            onChange={(e) => {
                              const last = e.target.value;
                              setFormData((prev) => ({
                                ...prev,
                                lastName: last,
                                name: [(prev.firstName || '').trim(), (prev.middleName || '').trim(), last.trim()]
                                  .filter(Boolean)
                                  .join(' ')
                              }));
                            }}
                          />
                        </div>
                      </div>

                      {/* Row 2: Mobile Number, WhatsApp Number */}
                      <div className={companyStyles.empTwoColRow}>
                        <div className={companyStyles.formGroup}>
                          <label htmlFor="mobile" className={companyStyles.label}>
                            Mobile Number (Primary) <span className={companyStyles.required}>*</span>
                          </label>
                          <input
                            id="mobile"
                            name="mobile"
                            type="tel"
                            maxLength={10}
                            className={`${companyStyles.input} ${errors.mobile ? companyStyles.inputError : ''}`}
                            placeholder="10-digit primary mobile"
                            value={formData.mobile}
                            onChange={handleChange}
                            required
                          />
                          {errors.mobile && <span className={companyStyles.errorText}>{errors.mobile}</span>}
                        </div>

                        <div className={companyStyles.formGroup}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <label htmlFor="whatsapp" className={companyStyles.label}>WhatsApp Number</label>
                            <button
                              type="button"
                              onClick={handleCopyMobileToWhatsApp}
                              style={{
                                background: 'none',
                                border: 'none',
                                padding: 0,
                                color: '#2563eb',
                                fontSize: '11px',
                                cursor: 'pointer',
                                fontWeight: 600
                              }}
                            >
                              Same as Mobile
                            </button>
                          </div>
                          <input
                            id="whatsapp"
                            name="whatsapp"
                            type="tel"
                            maxLength={10}
                            className={companyStyles.input}
                            placeholder="WhatsApp contact"
                            value={formData.whatsapp}
                            onChange={handleChange}
                          />
                        </div>
                      </div>

                      {/* Row 3: Alternate Mobile, Email ID */}
                      <div className={companyStyles.empTwoColRow}>
                        <div className={companyStyles.formGroup}>
                          <label htmlFor="altMobile" className={companyStyles.label}>Alternate Mobile Number</label>
                          <input
                            id="altMobile"
                            name="altMobile"
                            type="tel"
                            maxLength={10}
                            className={companyStyles.input}
                            placeholder="Optional alternate mobile"
                            value={formData.altMobile}
                            onChange={handleChange}
                          />
                        </div>

                        <div className={companyStyles.formGroup}>
                          <label htmlFor="email" className={companyStyles.label}>Email ID</label>
                          <input
                            id="email"
                            name="email"
                            type="email"
                            className={companyStyles.input}
                            placeholder="name@example.com"
                            value={formData.email}
                            onChange={handleChange}
                          />
                        </div>
                      </div>

                      {/* Row 4: Departments, Applied For (Job Designation) */}
                      <div className={companyStyles.empTwoColRow}>
                        <div className={companyStyles.formGroup} ref={deptDropdownRef}>
                          <label htmlFor="departmentsTrigger" className={companyStyles.label}>
                            Departments
                            {selectedDepartments.length > 0 && (
                              <span style={{ fontSize: '11px', color: '#2563eb', marginLeft: '6px', fontWeight: 600 }}>
                                ({selectedDepartments.length} selected)
                              </span>
                            )}
                          </label>

                          <div className={companyStyles.multiSelectContainer}>
                            <div
                              id="departmentsTrigger"
                              tabIndex={0}
                              role="combobox"
                              aria-expanded={isDeptDropdownOpen}
                              aria-haspopup="listbox"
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
                                          onClick={(e) => handleRemoveSingleDepartment(e, dept)}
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
                                    onClick={handleDeptTriggerClear}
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
                                    {selectedDepartments.length} of {availableDepartments.length} selected
                                  </span>
                                  <div className={companyStyles.dropdownControlActions}>
                                    <button
                                      type="button"
                                      className={companyStyles.dropdownQuickBtn}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleSelectAllDepartments();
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
                                        handleClearAllDepartments();
                                      }}
                                    >
                                      Clear All
                                    </button>
                                  </div>
                                </div>
                                <div className={companyStyles.dropdownList}>
                                  {filteredDepartments.length === 0 ? (
                                    <div className={companyStyles.noServicesFound}>
                                      No departments found
                                    </div>
                                  ) : (
                                    filteredDepartments.map((dept) => {
                                      const isChecked = selectedDepartments.includes(dept);
                                      return (
                                        <div
                                          key={dept}
                                          className={`${companyStyles.dropdownOption} ${isChecked ? companyStyles.dropdownOptionSelected : ''}`}
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            handleDepartmentToggle(dept);
                                          }}
                                        >
                                          <input
                                            type="checkbox"
                                            className={companyStyles.dropdownCheckbox}
                                            checked={isChecked}
                                            readOnly
                                          />
                                          <span className={companyStyles.dropdownOptionText}>{dept}</span>
                                          {isChecked && <Check size={14} color="#2563eb" style={{ marginLeft: 'auto' }} />}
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
                          <label htmlFor="appliedForTrigger" className={companyStyles.label}>
                            Applied For (Job Designation) <span className={companyStyles.required}>*</span>
                            {selectedDesignations.length > 0 && (
                              <span style={{ fontSize: '11px', color: '#2563eb', marginLeft: '6px', fontWeight: 600 }}>
                                ({selectedDesignations.length} selected)
                              </span>
                            )}
                          </label>
                          <div className={companyStyles.multiSelectContainer}>
                            <div
                              id="appliedForTrigger"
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
                                            handleDesignationToggle(des);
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
                                    {selectedDesignations.length} of {designationOptions.length} selected
                                  </span>
                                  <div className={companyStyles.dropdownControlActions}>
                                    <button
                                      type="button"
                                      className={companyStyles.dropdownQuickBtn}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setFormData((prev) => ({ ...prev, appliedFor: [...designationOptions] }));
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
                                    <div className={companyStyles.noServicesFound}>
                                      No designations found
                                    </div>
                                  ) : (
                                    filteredDesignations.map((des) => {
                                      const isSelected = selectedDesignations.includes(des);
                                      return (
                                        <div
                                          key={des}
                                          className={`${companyStyles.dropdownOption} ${isSelected ? companyStyles.dropdownOptionSelected : ''}`}
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            handleDesignationToggle(des);
                                          }}
                                        >
                                          <input
                                            type="checkbox"
                                            className={companyStyles.dropdownCheckbox}
                                            checked={isSelected}
                                            readOnly
                                          />
                                          <span className={companyStyles.dropdownOptionText}>{des}</span>
                                          {isSelected && <Check size={14} color="#2563eb" style={{ marginLeft: 'auto' }} />}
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
                          {errors.appliedFor && (
                            <span className={companyStyles.errorText}>{errors.appliedFor}</span>
                          )}
                        </div>
                      </div>

                      {/* Row 5: Source, Candidate Status */}
                      <div className={companyStyles.empTwoColRow}>
                        <div className={companyStyles.formGroup}>
                          <label htmlFor="source" className={companyStyles.label}>Source</label>
                          <div className={companyStyles.selectWrapper}>
                            <select
                              id="source"
                              name="source"
                              className={companyStyles.select}
                              value={formData.source}
                              onChange={handleChange}
                            >
                              {RECRUITMENT_SOURCES.map((src) => (
                                <option key={src} value={src}>{src}</option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <div className={companyStyles.formGroup}>
                          <label htmlFor="status" className={companyStyles.label}>Candidate Status</label>
                          <div className={companyStyles.selectWrapper}>
                            <select
                              id="status"
                              name="status"
                              className={companyStyles.select}
                              value={formData.status}
                              onChange={handleChange}
                            >
                              <option value="applied">Applied</option>
                              <option value="selected">Selected</option>
                              <option value="on_hold">On Hold</option>
                              <option value="rejected">Rejected</option>
                            </select>
                          </div>
                        </div>
                      </div>

                      {/* Row 6: Registration Date, Preferred Location */}
                      <div className={companyStyles.empTwoColRow}>
                        <div className={companyStyles.formGroup}>
                          <label htmlFor="registrationDate" className={companyStyles.label}>Registration Date</label>
                          <input
                            id="registrationDate"
                            name="registrationDate"
                            type="text"
                            className={companyStyles.input}
                            style={{ backgroundColor: '#f1f5f9', color: '#64748b' }}
                            value={formData.registrationDate}
                            readOnly
                          />
                        </div>

                        <div className={companyStyles.formGroup}>
                          <label htmlFor="preferredLocation" className={companyStyles.label}>Preferred Location</label>
                          <input
                            id="preferredLocation"
                            name="preferredLocation"
                            type="text"
                            className={companyStyles.input}
                            placeholder="e.g. Noida Sector 62"
                            value={formData.preferredLocation}
                            onChange={handleChange}
                          />
                        </div>
                      </div>

                      {/* Row 7: Present Address, City, State */}
                      <div className={companyStyles.empTwoColRow}>
                        <div className={companyStyles.formGroup}>
                          <label htmlFor="address" className={companyStyles.label}>Present Address (Street / Area)</label>
                          <input
                            id="address"
                            name="address"
                            type="text"
                            className={companyStyles.input}
                            placeholder="Enter house/street/area details"
                            value={formData.address}
                            onChange={handleChange}
                          />
                        </div>

                        <div className={companyStyles.empTwoColRow}>
                          <div className={companyStyles.formGroup}>
                            <label htmlFor="city" className={companyStyles.label}>City</label>
                            <input
                              id="city"
                              name="city"
                              type="text"
                              className={companyStyles.input}
                              placeholder="City"
                              value={formData.city}
                              onChange={handleChange}
                            />
                          </div>

                          <div className={companyStyles.formGroup}>
                            <label htmlFor="state" className={companyStyles.label}>State</label>
                            <div className={companyStyles.selectWrapper}>
                              <select
                                id="state"
                                name="state"
                                className={companyStyles.select}
                                value={formData.state}
                                onChange={handleChange}
                              >
                                {INDIAN_STATES.map((st) => (
                                  <option key={st} value={st}>{st}</option>
                                ))}
                              </select>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Right Side: Candidate Photo & Upload Resume (Passport Size Boxes) */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px', alignItems: 'center' }}>
                      <div className={companyStyles.formGroup} style={{ alignItems: 'center' }}>
                        <label className={companyStyles.label} style={{ textAlign: 'center', width: '100%' }}>
                          Candidate Photo
                        </label>
                        {formData.photo ? (
                          <div className={companyStyles.passportLogoPreview}>
                            <img
                              src={formData.photo}
                              alt="Candidate"
                              className={companyStyles.logoPreviewImage}
                            />
                            <button
                              type="button"
                              className={companyStyles.logoRemoveBtn}
                              onClick={() => setFormData((p) => ({ ...p, photo: '', photoName: '' }))}
                              title="Remove Photo"
                            >
                              <X size={12} />
                            </button>
                          </div>
                        ) : (
                          <label className={companyStyles.passportLogoPlaceholder}>
                            <input
                              type="file"
                              accept="image/png, image/jpeg, image/jpg"
                              className={companyStyles.hiddenFileInput}
                              onChange={handlePhotoUpload}
                            />
                            <Image size={24} color="#2563eb" />
                            <span>Choose Photo</span>
                          </label>
                        )}
                        <span className={companyStyles.fileHint} style={{ textAlign: 'center' }}>
                          PNG, JPG
                        </span>
                      </div>

                      <div className={companyStyles.formGroup} style={{ alignItems: 'center' }}>
                        <label className={companyStyles.label} style={{ textAlign: 'center', width: '100%' }}>
                          Upload Resume
                        </label>
                        {formData.resumeName ? (
                          <div
                            className={companyStyles.passportLogoPreview}
                            style={{ flexDirection: 'column', gap: '6px', padding: '10px', textAlign: 'center' }}
                          >
                            <FileText size={22} color="#2563eb" />
                            <span
                              style={{
                                fontSize: '11px',
                                color: '#1e293b',
                                fontWeight: 600,
                                wordBreak: 'break-word',
                                maxHeight: '54px',
                                overflow: 'hidden'
                              }}
                              title={formData.resumeName}
                            >
                              {formData.resumeName}
                            </span>
                            <button
                              type="button"
                              className={companyStyles.logoRemoveBtn}
                              onClick={() =>
                                setFormData((p) => ({ ...p, resumeUrl: '', resumeName: '', resumeSize: '' }))
                              }
                              title="Remove Resume"
                            >
                              <X size={12} />
                            </button>
                          </div>
                        ) : (
                          <label className={companyStyles.passportLogoPlaceholder}>
                            <input
                              type="file"
                              accept=".pdf, .doc, .docx"
                              className={companyStyles.hiddenFileInput}
                              onChange={handleResumeUpload}
                            />
                            <FileText size={22} color="#2563eb" />
                            <span>Choose File</span>
                          </label>
                        )}
                        <span className={companyStyles.fileHint} style={{ textAlign: 'center' }}>
                          PDF, DOC, DOCX
                        </span>
                      </div>
                    </div>
                  </div>
                </section>

                {/* 02. Experience & Salary */}
                <section
                  id="section-experience"
                  className={companyStyles.empSectionCard}
                  style={{ display: activeSection === 'section-experience' ? 'block' : 'none' }}
                >
                  <div className={companyStyles.empSectionHeader}>
                    <div className={companyStyles.empSectionHeaderLeft}>
                      <div>
                        <h2 className={companyStyles.empSectionTitle}>Experience &amp; Salary</h2>
                        <p className={companyStyles.empSectionSubtitle}>
                          Previous work history and salary expectations.
                        </p>
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
                    <div className={companyStyles.empTwoColRow}>
                      <div className={companyStyles.formGroup}>
                        <label htmlFor="experience" className={companyStyles.label}>Experience Level</label>
                        <div className={companyStyles.selectWrapper}>
                          <select
                            id="experience"
                            name="experience"
                            className={companyStyles.select}
                            value={formData.experience}
                            onChange={(e) => {
                              const val = e.target.value;
                              if (val === 'Fresher') {
                                setFormData((p) => ({
                                  ...p,
                                  experience: 'Fresher',
                                  totalExperienceYears: 0,
                                  lastCompany: '',
                                  lastSalary: ''
                                }));
                              } else {
                                setFormData((p) => ({ ...p, experience: 'Experienced' }));
                              }
                            }}
                          >
                            <option value="Experienced">Experienced</option>
                            <option value="Fresher">Fresher</option>
                          </select>
                        </div>
                      </div>

                      <div className={companyStyles.formGroup}>
                        <label htmlFor="expectedSalary" className={companyStyles.label}>
                          Expected Salary (₹ / Month) <span className={companyStyles.required}>*</span>
                        </label>
                        <input
                          id="expectedSalary"
                          name="expectedSalary"
                          type="number"
                          min="0"
                          className={`${companyStyles.input} ${errors.expectedSalary ? companyStyles.inputError : ''}`}
                          placeholder="e.g. 19000"
                          value={formData.expectedSalary}
                          onChange={handleChange}
                          required
                        />
                        {errors.expectedSalary && (
                          <span className={companyStyles.errorText}>{errors.expectedSalary}</span>
                        )}
                      </div>
                    </div>

                    {formData.experience === 'Experienced' && (
                      <div className={companyStyles.empThreeColRow}>
                        <div className={companyStyles.formGroup}>
                          <label htmlFor="totalExperienceYears" className={companyStyles.label}>Total Experience (Years)</label>
                          <input
                            id="totalExperienceYears"
                            name="totalExperienceYears"
                            type="number"
                            min="0"
                            max="40"
                            className={companyStyles.input}
                            value={formData.totalExperienceYears}
                            onChange={handleChange}
                          />
                        </div>

                        <div className={companyStyles.formGroup}>
                          <label htmlFor="lastCompany" className={companyStyles.label}>Last Company</label>
                          <input
                            id="lastCompany"
                            name="lastCompany"
                            type="text"
                            className={companyStyles.input}
                            placeholder="e.g. G4S / SIS / Peregrine"
                            value={formData.lastCompany}
                            onChange={handleChange}
                          />
                        </div>

                        <div className={companyStyles.formGroup}>
                          <label htmlFor="lastSalary" className={companyStyles.label}>Last Salary (₹ / Month)</label>
                          <input
                            id="lastSalary"
                            name="lastSalary"
                            type="number"
                            min="0"
                            className={companyStyles.input}
                            placeholder="e.g. 16500"
                            value={formData.lastSalary}
                            onChange={handleChange}
                          />
                        </div>
                      </div>
                    )}

                    <div className={companyStyles.empTwoColRow}>
                      <div className={companyStyles.formGroup}>
                        <label htmlFor="minExpectedSalary" className={companyStyles.label}>Minimum Expected Salary (₹)</label>
                        <input
                          id="minExpectedSalary"
                          name="minExpectedSalary"
                          type="number"
                          min="0"
                          className={companyStyles.input}
                          placeholder="e.g. 17500"
                          value={formData.minExpectedSalary}
                          onChange={handleChange}
                        />
                      </div>

                      <div className={companyStyles.formGroup}>
                        <label htmlFor="maxExpectedSalary" className={companyStyles.label}>Maximum Expected Salary (₹)</label>
                        <input
                          id="maxExpectedSalary"
                          name="maxExpectedSalary"
                          type="number"
                          min="0"
                          className={companyStyles.input}
                          placeholder="e.g. 21000"
                          value={formData.maxExpectedSalary}
                          onChange={handleChange}
                        />
                      </div>
                    </div>
                  </div>
                </section>

                {/* 03. Skills & Remarks */}
                <section
                  id="section-skills"
                  className={companyStyles.empSectionCard}
                  style={{ display: activeSection === 'section-skills' ? 'block' : 'none' }}
                >
                  <div className={companyStyles.empSectionHeader}>
                    <div className={companyStyles.empSectionHeaderLeft}>
                      <div>
                        <h2 className={companyStyles.empSectionTitle}>Skills &amp; Remarks</h2>
                        <p className={companyStyles.empSectionSubtitle}>
                          Select candidate skills and add HR remarks.
                        </p>
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
                    <div className={companyStyles.formGroup}>
                      <label className={companyStyles.label}>Skills (Multiple Skills)</label>
                      <div className={styles.skillsContainer}>
                        <div className={styles.skillsPillsWrap}>
                          {COMMON_SKILLS.map((skill) => {
                            const isSelected = formData.skills.includes(skill);
                            return (
                              <button
                                key={skill}
                                type="button"
                                className={`${styles.skillPill} ${isSelected ? styles.skillPillSelected : ''}`}
                                onClick={() => handleToggleSkill(skill)}
                              >
                                {isSelected && <Check size={13} />}
                                <span>{skill}</span>
                              </button>
                            );
                          })}
                        </div>

                        <div className={styles.addCustomSkillRow}>
                          <input
                            type="text"
                            className={companyStyles.input}
                            placeholder="Add other skill..."
                            name="customSkill"
                            value={formData.customSkill}
                            onChange={handleChange}
                            onKeyDown={handleAddCustomSkill}
                          />
                          <button
                            type="button"
                            className={styles.addSkillBtn}
                            onClick={handleAddCustomSkill}
                          >
                            Add Skill
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className={companyStyles.formGroup}>
                      <label htmlFor="remarks" className={companyStyles.label}>Remarks (HR Notes)</label>
                      <textarea
                        id="remarks"
                        name="remarks"
                        rows="3"
                        className={companyStyles.textarea}
                        placeholder="Enter remarks / HR notes regarding the candidate..."
                        value={formData.remarks}
                        onChange={handleChange}
                      />
                    </div>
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
                        <span>{isEdit ? 'Save Changes' : 'Save Candidate'}</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    className={companyStyles.cancelBtn}
                    onClick={() => navigate(recruitmentBasePath)}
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

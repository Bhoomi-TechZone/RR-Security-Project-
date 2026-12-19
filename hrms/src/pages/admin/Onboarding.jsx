import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  UserCheck,
  UserPlus,
  Users,
  FileCheck2,
  Shirt,
  Calendar,
  CheckCircle2,
  Clock,
  Search,
  Eye,
  Sparkles,
  ShieldCheck,
  Phone,
  MessageCircle,
  Mail,
  Edit2,
  Trash2,
  ChevronDown,
  RotateCcw
} from 'lucide-react';
import AdminLayout from '../../components/layout/AdminLayout';
import Toast from '../../components/common/Toast';
import ConfirmModal from '../../components/common/ConfirmModal';
import Dropdown from '../../components/common/Dropdown';
import { useCompany } from '../../context/CompanyContext';
import { usePermissions } from '../../context/PermissionContext';
import masterService from '../../services/masterService';
import onboardingService from '../../services/onboardingService';
import {
  getStoredOnboarding,
  fetchCompanyOnboarding,
  convertToEmployee,
  deleteOnboardingCandidate,
  ONBOARDING_STAGES
} from '../../data/onboardingData';
import styles from './Onboarding.module.css';

const formatINR = (val) => {
  if (!val && val !== 0) return '—';
  return `₹${Number(val).toLocaleString('en-IN')}`;
};

export default function Onboarding() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const basePrefix = location.pathname.startsWith('/user') ? '/user' : '/admin';

  const { canAdd, canEdit, canDelete, canApprove } = usePermissions();
  const allowAdd = canAdd('onboarding');
  const allowAddEmployee = canAdd('employees');
  const allowEdit = canEdit('onboarding');
  const allowDelete = canDelete('onboarding');
  const allowApprove = canApprove('onboarding');

  const { activeCompany } = useCompany();
  const currentCompanyId = activeCompany?.companyId || activeCompany?.id || 'RRS8392014SEC';

  const [onboardingList, setOnboardingList] = useState([]);
  const [categoriesList, setCategoriesList] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [selectedStage, setSelectedStage] = useState(() => searchParams.get('stage') || 'all');
  const [toast, setToast] = useState({ message: '', type: 'success' });

  // Delete modal state
  const [deleteModal, setDeleteModal] = useState({ isOpen: false, candidate: null });

  const [isLoading, setIsLoading] = useState(false);
  const isFetchingRef = useRef(false);
  const showToast = (message, type = 'success') => setToast({ message, type });

  const loadData = useCallback(async () => {
    if (!currentCompanyId || isFetchingRef.current) return;
    isFetchingRef.current = true;
    const cached = getStoredOnboarding(currentCompanyId);
    setOnboardingList(cached);
    setIsLoading(true);
    try {
      const live = await fetchCompanyOnboarding(currentCompanyId);
      if (Array.isArray(live)) {
        setOnboardingList(live);
      }
    } catch (err) {
      console.warn('Error loading live onboarding candidates:', err);
    } finally {
      setIsLoading(false);
      isFetchingRef.current = false;
    }
  }, [currentCompanyId]);

  useEffect(() => {
    loadData();

    const handleUpdate = (e) => {
      if (!e.detail?.companyId || e.detail.companyId === currentCompanyId) {
        loadData();
      }
    };
    window.addEventListener('onboarding-data-updated', handleUpdate);
    return () => window.removeEventListener('onboarding-data-updated', handleUpdate);
  }, [loadData, currentCompanyId]);

  // Dynamically load company departments from Company Setup (Masters)
  useEffect(() => {
    let isMounted = true;
    const loadDepts = () => {
      masterService.getMasters('departments', currentCompanyId, true)
        .then((masters) => {
          if (isMounted && Array.isArray(masters)) {
            const names = masters
              .filter((m) => !m.status || m.status.toLowerCase() === 'active')
              .map((m) => m.name || m.departmentName || m)
              .filter(Boolean);
            setCategoriesList(names);
          }
        })
        .catch(() => {});
    };

    loadDepts();
    window.addEventListener('masters-updated', loadDepts);
    return () => {
      isMounted = false;
      window.removeEventListener('masters-updated', loadDepts);
    };
  }, [currentCompanyId]);

  // Sync tab with URL
  useEffect(() => {
    const stage = searchParams.get('stage');
    if (stage) {
      setSelectedStage(stage);
    }
  }, [searchParams]);

  const handleStageChange = (stageId) => {
    setSelectedStage(stageId);
    if (stageId === 'all') {
      searchParams.delete('stage');
      setSearchParams(searchParams);
    } else {
      setSearchParams({ stage: stageId });
    }
  };

  const handleDirectConvert = async (item) => {
    try {
      const res = await convertToEmployee(item.id, null, currentCompanyId);
      const code = res?.employee?.employeeId || res?.employeeCode || 'RR-XXX';
      showToast(
        `Congratulations! ${item.candidateName} is now officially converted to Employee (${code})!`,
        'success'
      );
      await loadData();
    } catch (err) {
      showToast(err.message || 'Failed to convert to employee', 'error');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteModal.candidate) return;
    try {
      await deleteOnboardingCandidate(deleteModal.candidate.id, currentCompanyId);
      showToast(`Candidate ${deleteModal.candidate.candidateName} removed from onboarding pipeline.`, 'success');
      setDeleteModal({ isOpen: false, candidate: null });
      await loadData();
    } catch (err) {
      showToast(err.message || 'Failed to remove candidate', 'error');
    }
  };

  const [sendingEmailId, setSendingEmailId] = useState(null);
  const handleSendEmailInvite = async (item) => {
    if (!item.email) {
      showToast('Candidate does not have an email address specified.', 'error');
      return;
    }
    setSendingEmailId(item.id);
    try {
      await onboardingService.sendOnboardingInvite(item.id, item.email, currentCompanyId);
      showToast(`✓ Onboarding invitation email sent to ${item.email}!`, 'success');
    } catch (err) {
      showToast(err.message || 'Failed to send invitation email', 'error');
    } finally {
      setSendingEmailId(null);
    }
  };

  // KPI Metrics Calculation
  const metrics = useMemo(() => {
    const inPipeline = onboardingList.filter((item) => item.stage !== 'completed').length;
    const docVerification = onboardingList.filter((item) => item.stage === 'document_verification').length;
    const readyToDeploy = onboardingList.filter((item) => item.stage === 'ready_to_deploy').length;
    const completed = onboardingList.filter((item) => item.stage === 'completed').length;
    return { inPipeline, docVerification, readyToDeploy, completed };
  }, [onboardingList]);

  // Filtered Candidates
  const filteredList = useMemo(() => {
    return onboardingList.filter((item) => {
      // Stage filter
      if (selectedStage !== 'all' && item.stage !== selectedStage) {
        return false;
      }
      // Department filter (supports both departments array and legacy jobCategory)
      if (selectedCategory !== 'all') {
        const deptValues = [
          ...(Array.isArray(item.departments) ? item.departments : (item.departments ? String(item.departments).split(',') : [])),
          ...(Array.isArray(item.jobCategory) ? item.jobCategory : (item.jobCategory ? String(item.jobCategory).split(',') : []))
        ].map((x) => x.trim().toLowerCase()).filter(Boolean);
        if (!deptValues.includes(selectedCategory.toLowerCase())) {
          return false;
        }
      }
      // Search Term
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const matchName = (item.candidateName || '').toLowerCase().includes(q);
        const matchId = (item.id || '').toLowerCase().includes(q);
        const matchCandidateId = (item.candidateId || '').toLowerCase().includes(q);
        const matchMobile = (item.mobile || '').includes(q);
        const matchRole = (item.appliedFor || '').toLowerCase().includes(q);
        const matchClient = (item.assignedClient || '').toLowerCase().includes(q);
        const matchSite = (item.assignedSite || '').toLowerCase().includes(q);
        const matchEmpCode = (item.createdEmployeeCode || '').toLowerCase().includes(q);
        if (
          !matchName &&
          !matchId &&
          !matchCandidateId &&
          !matchMobile &&
          !matchRole &&
          !matchClient &&
          !matchSite &&
          !matchEmpCode
        ) {
          return false;
        }
      }
      return true;
    });
  }, [onboardingList, selectedStage, selectedCategory, searchTerm]);

  const getStageBadge = (stage) => {
    switch (stage) {
      case 'offer_accepted':
        return (
          <span className={styles.stageBadge} style={{ background: '#eff6ff', color: '#1d4ed8' }}>
            <Clock size={12} /> Offer Accepted
          </span>
        );
      case 'document_verification':
        return (
          <span className={styles.stageBadge} style={{ background: '#f5f3ff', color: '#6d28d9' }}>
            <FileCheck2 size={12} /> Doc Verification
          </span>
        );
      case 'uniform_allocation':
        return (
          <span className={styles.stageBadge} style={{ background: '#fffbeb', color: '#b45309' }}>
            <Shirt size={12} /> Uniform Allocation
          </span>
        );
      case 'ready_to_deploy':
        return (
          <span className={styles.stageBadge} style={{ background: '#ecfdf5', color: '#047857' }}>
            <ShieldCheck size={12} /> Ready for Deploy
          </span>
        );
      case 'completed':
        return (
          <span className={styles.stageBadge} style={{ background: '#ecfeff', color: '#0e7490' }}>
            <CheckCircle2 size={12} /> Converted to Staff
          </span>
        );
      default:
        return (
          <span className={styles.stageBadge} style={{ background: '#f1f5f9', color: '#475569' }}>
            {stage}
          </span>
        );
    }
  };

  return (
    <AdminLayout>
      <div className={styles.container}>
        {/* Breadcrumb Navigation */}
        <nav className={styles.breadcrumb} aria-label="Breadcrumb">
          <Link to={`${basePrefix}/dashboard`} className={styles.crumbLink}>
            Home
          </Link>
          <span className={styles.separator}>/</span>
          <span className={styles.crumbLink}>Talent Acquisition</span>
          <span className={styles.separator}>/</span>
          <span className={styles.crumbActive}>Onboarding</span>
        </nav>

        {/* Header */}
        <header className={styles.header}>
          <div className={styles.titleArea}>
            <h1 className={styles.title}>
              <UserCheck className={styles.titleIcon} size={18} />
              Workforce Onboarding Pipeline
            </h1>
            <p className={styles.description}>
              Document verification, uniform kit allocation, and site deployment pipeline.
            </p>
          </div>

          <div className={styles.headerActions}>
            {allowAddEmployee && (
              <Link to={`${basePrefix}/employees/add`} className={styles.secondaryBtn}>
                <Sparkles size={13} />
                <span>Direct Add Employee</span>
              </Link>
            )}
            {allowAdd && (
              <Link to={`${basePrefix}/onboarding/add`} className={styles.primaryBtn}>
                <UserPlus size={13} />
                <span>New Onboard</span>
              </Link>
            )}
          </div>
        </header>

        {/* Unified Filter + Table Container (Matching All Employees & Recruitment) */}
        <div className={styles.filtersContainer}>
          <div className={styles.controlsRow}>
            <div className={styles.dropdownsGrid}>
              <div className={styles.fieldGroup}>
                <label className={styles.fieldLabel} htmlFor="onb-cat-filter">Department</label>
                <select
                  id="onb-cat-filter"
                  className={styles.select}
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value)}
                >
                  <option value="all">All Departments</option>
                  {categoriesList.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div className={styles.fieldGroup}>
                <label className={styles.fieldLabel} htmlFor="onb-stage-filter">Stage</label>
                <select
                  id="onb-stage-filter"
                  className={styles.select}
                  value={selectedStage}
                  onChange={(e) => handleStageChange(e.target.value)}
                >
                  <option value="all">All Stages ({onboardingList.length})</option>
                  {ONBOARDING_STAGES.filter((s) => s.id !== 'all').map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className={styles.searchFieldGroup}>
              <label className={styles.fieldLabel} htmlFor="onb-search-input">Search Candidate</label>
              <div className={styles.searchBoxGroup}>
                <input
                  id="onb-search-input"
                  type="text"
                  placeholder="Search candidate name, ID, or role..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className={styles.searchInput}
                />
                <span className={styles.searchIconBtn} aria-hidden="true">
                  <Search size={15} />
                </span>
              </div>
            </div>

            {(searchTerm || selectedCategory !== 'all' || selectedStage !== 'all') && (
              <button
                type="button"
                className={styles.resetBtn}
                onClick={() => {
                  setSearchTerm('');
                  setSelectedCategory('all');
                  setSelectedStage('all');
                  navigate(`${basePrefix}/onboarding`);
                }}
              >
                <RotateCcw size={13} />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>

        {/* Table View (6-column compact pattern matching All Employees & Recruitment) */}
        <div className={styles.tableCard}>
          <div className={styles.tableWrap}>
            <table className={styles.onboardingTable}>
              <thead>
                <tr>
                  <th className={styles.thIndex}>#</th>
                  <th>Candidate</th>
                  <th>Contact &amp; Joining</th>
                  <th>Documents</th>
                  <th>Stage</th>
                  <th className={styles.thActions}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredList.length === 0 ? (
                  <tr>
                    <td colSpan={6}>
                      <div className={styles.emptyState}>
                        <div className={styles.emptyIcon}>
                          <Users size={28} />
                        </div>
                        <h3 style={{ margin: 0, fontWeight: 700 }}>No candidates in onboarding</h3>
                        <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
                          No records match your selected filter criteria.
                        </p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredList.map((item, idx) => {
                    const uploadedEntries = Object.entries(item.documents || {}).filter(([_, d]) => {
                      if (!d) return false;
                      return Boolean(d.photo || d.photoFront || d.photoBack || d.fileUrl || (d.number && d.status !== 'Pending'));
                    });
                    const uploadedCount = uploadedEntries.length;
                    const verifiedCount = uploadedEntries.filter(([_, d]) => d?.status === 'Verified' || d?.status === 'Approved').length;
                    const isAllDocsVerified = uploadedCount > 0 && verifiedCount === uploadedCount;
                    const detailPath = `${basePrefix}/onboarding/${item._id || item.id}`;

                    return (
                      <tr
                        key={item.id}
                        className={styles.tableRow}
                        onClick={() => navigate(detailPath)}
                      >
                        {/* 1. # Index */}
                        <td className={styles.tdIndex}>
                          <span className={styles.indexNumber}>{idx + 1}</span>
                        </td>

                        {/* 2. Candidate Photo, Name & ID / Role */}
                        <td>
                          <div className={styles.candidateCell}>
                            {item.photo ? (
                              <img src={item.photo} alt={item.candidateName} className={styles.avatar} />
                            ) : (
                              <div className={styles.avatarFallback}>
                                {(item.candidateName || 'C').charAt(0).toUpperCase()}
                              </div>
                            )}
                            <div className={styles.candidateInfo}>
                              <Link
                                to={detailPath}
                                className={styles.candidateLink}
                                onClick={(e) => e.stopPropagation()}
                              >
                                {item.candidateName}
                              </Link>
                              <span className={styles.candidateCode}>
                                {item.id}{item.appliedFor ? ` • ${item.appliedFor}` : ''}
                              </span>
                            </div>
                          </div>
                        </td>

                        {/* 3. Contact & Joining */}
                        <td onClick={(e) => e.stopPropagation()}>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              <span className={styles.primaryCellText}>
                                <Phone size={12} style={{ color: 'var(--text-muted)', marginRight: 4, verticalAlign: 'middle' }} />
                                {item.mobile || '—'}
                              </span>
                              {item.mobile && (
                                <a
                                  href={`https://wa.me/91${item.mobile.replace(/[^0-9]/g, '')}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className={styles.contactIconBtn}
                                  title="WhatsApp Candidate"
                                >
                                  <MessageCircle size={12} style={{ color: '#16a34a' }} />
                                </a>
                              )}
                              {item.email && allowEdit && (
                                <button
                                  type="button"
                                  onClick={() => handleSendEmailInvite(item)}
                                  disabled={sendingEmailId === item.id}
                                  title={`Send Onboarding Invite to ${item.email}`}
                                  className={styles.inviteBtn}
                                >
                                  <Mail size={11} />
                                  <span>{sendingEmailId === item.id ? 'Sending...' : 'Invite'}</span>
                                </button>
                              )}
                            </div>
                            <div className={styles.secondaryCellText}>
                              Join: {item.proposedJoiningDate || 'TBD'} • {formatINR(item.offeredSalary)}
                            </div>
                          </div>
                        </td>

                        {/* 4. Documents Status */}
                        <td>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                            <span
                              className={styles.progressPill}
                              style={{
                                background: isAllDocsVerified ? '#ecfdf5' : '#fefce8',
                                color: isAllDocsVerified ? '#059669' : '#854d0e',
                                border: `1px solid ${isAllDocsVerified ? '#a7f3d0' : '#fef08a'}`,
                                width: 'fit-content'
                              }}
                            >
                              <FileCheck2 size={12} />
                              {uploadedCount > 0 ? `${verifiedCount} of ${uploadedCount} Verified` : '0 Uploaded'}
                            </span>
                            {item.selfSubmitted ? (
                              <span style={{ fontSize: 12.5, fontWeight: 600, color: '#16a34a', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                <CheckCircle2 size={12} /> Docs Uploaded
                              </span>
                            ) : (
                              <span className={styles.secondaryCellText} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                <Clock size={12} /> Awaiting Submission
                              </span>
                            )}
                          </div>
                        </td>

                        {/* 5. Current Stage */}
                        <td>{getStageBadge(item.stage)}</td>

                        {/* 6. Actions (Quick Edit + Options Dropdown matching All Employees & Recruitment) */}
                        <td onClick={(e) => e.stopPropagation()}>
                          <div className={styles.actionCell}>
                            {allowEdit && (
                              <button
                                type="button"
                                className={styles.quickEditBtn}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  navigate(`${detailPath}/edit`);
                                }}
                                title="Edit Onboarding Details"
                                aria-label="Edit onboarding details"
                              >
                                <Edit2 size={13} />
                              </button>
                            )}
                            <Dropdown
                              align="right"
                              trigger={
                                <button type="button" className={styles.optionsBtn} aria-label="Onboarding options">
                                  <span>Options</span>
                                  <ChevronDown size={13} className={styles.chevronIcon} />
                                </button>
                              }
                            >
                              <ul className={styles.menuList}>
                                <li>
                                  <button
                                    type="button"
                                    className={styles.menuItem}
                                    onClick={() => navigate(detailPath)}
                                  >
                                    <Eye size={14} />
                                    <span>View Dossier</span>
                                  </button>
                                </li>
                                {item.stage !== 'completed' ? (
                                  allowApprove && (
                                    <li>
                                      <button
                                        type="button"
                                        className={styles.menuItem}
                                        onClick={() => handleDirectConvert(item)}
                                        style={{ color: '#059669' }}
                                      >
                                        <Sparkles size={14} color="#059669" />
                                        <span>Convert to Employee</span>
                                      </button>
                                    </li>
                                  )
                                ) : (
                                  <li>
                                    <button
                                      type="button"
                                      className={styles.menuItem}
                                      disabled
                                      style={{ color: '#065f46', opacity: 0.85, cursor: 'default' }}
                                    >
                                      <CheckCircle2 size={14} color="#059669" />
                                      <span>Converted ({item.createdEmployeeCode})</span>
                                    </button>
                                  </li>
                                )}
                                {item.stage !== 'completed' && allowDelete && (
                                  <li>
                                    <button
                                      type="button"
                                      className={`${styles.menuItem} ${styles.deleteItem}`}
                                      onClick={() => setDeleteModal({ isOpen: true, candidate: item })}
                                    >
                                      <Trash2 size={14} />
                                      <span>Remove from Pipeline</span>
                                    </button>
                                  </li>
                                )}
                              </ul>
                            </Dropdown>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Confirm Delete Modal */}
        <ConfirmModal
          isOpen={deleteModal.isOpen}
          title="Remove from Onboarding?"
          description={
            deleteModal.candidate
              ? `Are you sure you want to remove ${deleteModal.candidate.candidateName} (${deleteModal.candidate.id}) from the onboarding pipeline? This will cancel their onboarding.`
              : ''
          }
          confirmLabel="Delete Record"
          variant="danger"
          onConfirm={handleConfirmDelete}
          onCancel={() => setDeleteModal({ isOpen: false, candidate: null })}
        />

        {/* Toast */}
        {toast.message && (
          <Toast
            message={toast.message}
            type={toast.type}
            onClose={() => setToast({ message: '', type: 'success' })}
          />
        )}
      </div>
    </AdminLayout>
  );
}

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  UserPlus,
  Users,
  CheckCircle2,
  Clock,
  Search,
  RotateCcw,
  Eye,
  Edit2,
  Trash2,
  Phone,
  MessageCircle,
  Mail,
  FileText,
  Sparkles,
  UserCheck,
  Loader2,
  ChevronDown
} from 'lucide-react';
import AdminLayout from '../../components/layout/AdminLayout';
import Toast from '../../components/common/Toast';
import ConfirmModal from '../../components/common/ConfirmModal';
import Dropdown from '../../components/common/Dropdown';
import { useCompany } from '../../context/CompanyContext';
import { usePermissions } from '../../context/PermissionContext';
import masterService from '../../services/masterService';
import {
  getStoredCandidates,
  fetchCompanyCandidates,
  updateCandidateStatus,
  deleteCandidate,
  CANDIDATE_STATUSES
} from '../../data/recruitmentData';
import { transferCandidateToOnboarding } from '../../data/onboardingData';
import styles from './Recruitment.module.css';

const formatINR = (val) => {
  if (!val && val !== 0) return '—';
  return `₹${Number(val).toLocaleString('en-IN')}`;
};

export default function Recruitment() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const basePrefix = location.pathname.startsWith('/user') ? '/user' : '/admin';

  const { canAdd, canEdit, canDelete, canApprove } = usePermissions();
  const allowAdd = canAdd('recruitment');
  const allowEdit = canEdit('recruitment');
  const allowDelete = canDelete('recruitment');
  const allowApprove = canApprove('recruitment');

  const { activeCompany } = useCompany();
  const currentCompanyId = activeCompany?.companyId || activeCompany?.id || 'RRS8392014SEC';

  const [candidates, setCandidates] = useState([]);
  const [categoriesList, setCategoriesList] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [selectedExp, setSelectedExp] = useState('all');
  const [statusTab, setStatusTab] = useState(() => searchParams.get('status') || 'all');
  const [toast, setToast] = useState({ message: '', type: 'success' });
  const [deleteModal, setDeleteModal] = useState({ isOpen: false, candidate: null });
  const [movingCandidateId, setMovingCandidateId] = useState(null);
  const [movingCandidate, setMovingCandidate] = useState(null);

  const [isLoading, setIsLoading] = useState(false);
  const isFetchingRef = useRef(false);
  const showToast = (message, type = 'success') => setToast({ message, type });

  const loadCandidates = useCallback(async () => {
    if (!currentCompanyId || isFetchingRef.current) return;
    isFetchingRef.current = true;
    const cached = getStoredCandidates(currentCompanyId);
    setCandidates(cached);
    setIsLoading(true);
    try {
      const live = await fetchCompanyCandidates(currentCompanyId);
      if (Array.isArray(live)) {
        setCandidates(live);
      }
    } catch (_) {}
    finally {
      setIsLoading(false);
      isFetchingRef.current = false;
    }
  }, [currentCompanyId]);

  useEffect(() => {
    loadCandidates();

    const handleUpdate = (e) => {
      if (!e.detail?.companyId || e.detail.companyId === currentCompanyId) {
        loadCandidates();
      }
    };
    window.addEventListener('recruitment-data-updated', handleUpdate);
    return () => window.removeEventListener('recruitment-data-updated', handleUpdate);
  }, [loadCandidates, currentCompanyId]);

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
    const status = searchParams.get('status');
    if (status) {
      setStatusTab(status);
    }
  }, [searchParams]);

  const handleStatusTabChange = (statusId) => {
    setStatusTab(statusId);
    if (statusId === 'all') {
      searchParams.delete('status');
      setSearchParams(searchParams);
    } else {
      setSearchParams({ status: statusId });
    }
  };

  const handleStatusChange = async (candidateId, newStatus) => {
    try {
      if (newStatus === 'moved_to_onboarding') {
        const candidate = candidates.find((c) => c.id === candidateId || c.candidateId === candidateId);
        if (candidate) {
          await handleMoveToOnboard(candidate);
          return;
        }
      }
      await updateCandidateStatus(candidateId, newStatus, currentCompanyId);
      const label = CANDIDATE_STATUSES.find((s) => s.id === newStatus)?.label || newStatus;
      showToast(`Status updated to "${label}"`, 'success');
      await loadCandidates();
    } catch (err) {
      showToast(err.message || 'Failed to update status', 'error');
    }
  };

  const handleResetFilters = () => {
    setSearchTerm('');
    setSelectedCategory('all');
    setSelectedExp('all');
    setStatusTab('all');
    navigate(`${basePrefix}/recruitment`);
  };

  const handleMoveToOnboard = async (candidate, e) => {
    if (e && e.stopPropagation) e.stopPropagation();
    try {
      setMovingCandidateId(candidate.id);
      setMovingCandidate(candidate);

      const liveOnboarding = await transferCandidateToOnboarding(
        candidate,
        {
          offeredSalary: candidate.expectedSalary,
          offeredDesignation: candidate.appliedFor
        },
        currentCompanyId
      );
      await updateCandidateStatus(candidate.id, 'moved_to_onboarding', currentCompanyId);

      const meta = liveOnboarding?._meta;
      const candidateEmail = (candidate.email || liveOnboarding?.email || '').trim();

      if (meta?.emailSent) {
        showToast(`✓ ${candidate.name} moved to Onboarding! Document verification email sent to ${candidateEmail}.`, 'success');
      } else if (!candidateEmail) {
        showToast(`${candidate.name} moved to Onboarding. (Notice: No email address specified on candidate profile)`, 'info');
      } else {
        showToast(`${candidate.name} moved to Onboarding. (Email notice: ${meta?.emailError || 'Configure SMTP in Company Preferences'})`, 'warning');
      }

      await loadCandidates();
      setTimeout(() => {
        navigate(`${basePrefix}/onboarding`);
      }, 750);
    } catch (err) {
      showToast(err.message || 'Failed to transfer candidate to onboarding', 'error');
      setMovingCandidateId(null);
      setMovingCandidate(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleteModal.candidate) return;
    try {
      await deleteCandidate(deleteModal.candidate.id, currentCompanyId);
      showToast(`Candidate ${deleteModal.candidate.name} removed.`, 'success');
      setDeleteModal({ isOpen: false, candidate: null });
      await loadCandidates();
    } catch (err) {
      showToast(err.message || 'Failed to delete candidate', 'error');
    }
  };

  // Metrics calculation (Active talent pool excludes candidates already moved to Onboarding)
  const metrics = useMemo(() => {
    const total = candidates.filter((c) => c.status !== 'moved_to_onboarding').length;
    const applied = candidates.filter((c) => c.status === 'applied').length;
    const selected = candidates.filter((c) => c.status === 'selected').length;
    const moved = candidates.filter((c) => c.status === 'moved_to_onboarding').length;
    return { total, applied, selected, moved };
  }, [candidates]);

  // Filtered Candidates - Candidates moved to onboarding are tracked in Onboarding tab, not Recruitment
  const filteredCandidates = useMemo(() => {
    return candidates.filter((c) => {
      // Exclude candidates already moved to onboarding from the Recruitment directory
      // unless specifically selected in the status filter dropdown
      if (statusTab !== 'moved_to_onboarding' && c.status === 'moved_to_onboarding') {
        return false;
      }

      // Status Tab filter
      if (statusTab !== 'all' && c.status !== statusTab) {
        return false;
      }
      // Department filter (supports both departments array and legacy jobCategory)
      if (selectedCategory !== 'all') {
        const deptValues = [
          ...(Array.isArray(c.departments) ? c.departments : (c.departments ? String(c.departments).split(',') : [])),
          ...(Array.isArray(c.jobCategory) ? c.jobCategory : (c.jobCategory ? String(c.jobCategory).split(',') : []))
        ].map((x) => x.trim().toLowerCase()).filter(Boolean);
        if (!deptValues.includes(selectedCategory.toLowerCase())) {
          return false;
        }
      }
      // Experience filter
      if (selectedExp !== 'all' && c.experience !== selectedExp) {
        return false;
      }
      // Search term
      if (searchTerm.trim()) {
        const query = searchTerm.toLowerCase();
        const matchName = (c.name || '').toLowerCase().includes(query);
        const matchId = (c.id || '').toLowerCase().includes(query);
        const matchMobile = (c.mobile || '').includes(query);
        const matchRole = (c.appliedFor || '').toLowerCase().includes(query);
        const matchCity = (c.city || '').toLowerCase().includes(query);
        const matchCompany = (c.lastCompany || '').toLowerCase().includes(query);
        const matchSkills = (c.skills || []).some((s) => s.toLowerCase().includes(query));
        if (!matchName && !matchId && !matchMobile && !matchRole && !matchCity && !matchCompany && !matchSkills) {
          return false;
        }
      }
      return true;
    });
  }, [candidates, statusTab, selectedCategory, selectedExp, searchTerm]);

  return (
    <AdminLayout>
      <div className={styles.container}>
        {/* Breadcrumb Navigation */}
        <nav className={styles.breadcrumb} aria-label="Breadcrumb">
          <Link to={`${basePrefix}/dashboard`} className={styles.crumbLink}>
            Dashboard
          </Link>
          <span className={styles.separator}>/</span>
          <span className={styles.crumbLink}>Talent & Recruitment</span>
          <span className={styles.separator}>/</span>
          <span className={styles.crumbActive}>Recruitment</span>
        </nav>

        {/* Header */}
        <header className={styles.header}>
          <div className={styles.titleArea}>
            <h1 className={styles.title}>
              <Users className={styles.titleIcon} size={18} />
              Candidate Directory & Recruitment
            </h1>
            <p className={styles.description}>
              Walk-in registrations, candidate profiles, fitment evaluation, and status-driven onboarding pipeline.
            </p>
          </div>

          {allowAdd && (
            <div className={styles.headerActions}>
              <Link to={`${basePrefix}/recruitment/add`} className={styles.primaryBtn}>
                <UserPlus size={13} />
                <span>Add New Candidate</span>
              </Link>
            </div>
          )}
        </header>

        {/* Unified Filter + Table Container (Matching All Employees) */}
        <div className={styles.filtersContainer}>
          <div className={styles.controlsRow}>
            <div className={styles.dropdownsGrid}>
              <div className={styles.fieldGroup}>
                <label className={styles.fieldLabel} htmlFor="rec-cat-filter">Department</label>
                <select
                  id="rec-cat-filter"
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
                <label className={styles.fieldLabel} htmlFor="rec-status-filter">Status</label>
                <select
                  id="rec-status-filter"
                  className={styles.select}
                  value={statusTab}
                  onChange={(e) => handleStatusTabChange(e.target.value)}
                >
                  <option value="all">All Statuses</option>
                  {CANDIDATE_STATUSES.filter((s) => s.id !== 'all').map((status) => (
                    <option key={status.id} value={status.id}>
                      {status.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className={styles.fieldGroup}>
                <label className={styles.fieldLabel} htmlFor="rec-exp-filter">Experience</label>
                <select
                  id="rec-exp-filter"
                  className={styles.select}
                  value={selectedExp}
                  onChange={(e) => setSelectedExp(e.target.value)}
                >
                  <option value="all">All Experience Levels</option>
                  <option value="Fresher">Freshers</option>
                  <option value="Experienced">Experienced Candidates</option>
                </select>
              </div>
            </div>

            <div className={styles.searchFieldGroup}>
              <label className={styles.fieldLabel} htmlFor="rec-search-input">Search Candidate</label>
              <div className={styles.searchBoxGroup}>
                <input
                  id="rec-search-input"
                  type="text"
                  placeholder="Search candidate name, ID, phone, skill, or role..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className={styles.searchInput}
                />
                <span className={styles.searchIconBtn} aria-hidden="true">
                  <Search size={15} />
                </span>
              </div>
            </div>

            {(searchTerm || selectedCategory !== 'all' || selectedExp !== 'all' || statusTab !== 'all') && (
              <button type="button" className={styles.resetBtn} onClick={handleResetFilters}>
                <RotateCcw size={13} />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>

        {/* Candidates Table (6-column compact pattern matching All Employees) */}
        <div className={styles.tableCard}>
          <div className={styles.tableWrap}>
            <table className={styles.candidateTable}>
              <thead>
                <tr>
                  <th className={styles.thIndex}>#</th>
                  <th>Candidate</th>
                  <th>Role &amp; Experience</th>
                  <th>Contact &amp; Location</th>
                  <th>Status</th>
                  <th className={styles.thActions}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredCandidates.length === 0 ? (
                  <tr>
                    <td colSpan={6}>
                      <div className={styles.emptyState}>
                        <div className={styles.emptyIcon}>
                          <Users size={28} />
                        </div>
                        <h3 style={{ margin: 0, fontWeight: 700 }}>No candidates found</h3>
                        <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
                          Try adjusting your search criteria or register a new candidate.
                        </p>
                        {allowAdd && (
                          <Link to={`${basePrefix}/recruitment/add`} className={styles.primaryBtn} style={{ marginTop: 8 }}>
                            <UserPlus size={13} />
                            <span>Add New Candidate</span>
                          </Link>
                        )}
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredCandidates.map((c, idx) => {
                    const isSelected = c.status === 'selected';
                    const isMoved = c.status === 'moved_to_onboarding';
                    const categoryLabel = Array.isArray(c.jobCategory)
                      ? c.jobCategory.join(', ')
                      : c.jobCategory;
                    const expLabel =
                      c.experience === 'Fresher'
                        ? 'Fresher'
                        : `${c.totalExperienceYears || 0} Yrs Exp`;

                    return (
                      <tr
                        key={c.id}
                        className={styles.candidateRow}
                        onClick={() => navigate(`${basePrefix}/recruitment/${c.id}`)}
                      >
                        {/* 1. # Index */}
                        <td className={styles.tdIndex}>
                          <span className={styles.indexNumber}>{idx + 1}</span>
                        </td>

                        {/* 2. Candidate Photo, Name & ID */}
                        <td>
                          <div className={styles.candidateCell}>
                            {c.photo ? (
                              <img src={c.photo} alt={c.name} className={styles.avatar} />
                            ) : (
                              <div className={styles.avatarFallback}>
                                {(c.name || 'C').charAt(0).toUpperCase()}
                              </div>
                            )}
                            <div className={styles.candidateInfo}>
                              <Link
                                to={`/admin/recruitment/${c.id}`}
                                className={styles.candidateNameLink}
                                onClick={(e) => e.stopPropagation()}
                              >
                                {c.name}
                              </Link>
                              <span className={styles.candidateCode}>{c.id}</span>
                            </div>
                          </div>
                        </td>

                        {/* 3. Role & Experience */}
                        <td>
                          <div className={styles.primaryCellText}>
                            {c.appliedFor || categoryLabel || '—'}
                          </div>
                          <div className={styles.secondaryCellText}>
                            {categoryLabel ? `${categoryLabel} • ${expLabel}` : expLabel}
                          </div>
                        </td>

                        {/* 4. Contact & Location */}
                        <td>
                          <div className={styles.contactCell} onClick={(e) => e.stopPropagation()}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              <span className={styles.contactPhone}>
                                <Phone size={12} style={{ color: 'var(--text-muted)' }} />
                                {c.mobile || '—'}
                              </span>
                              {c.whatsapp && (
                                <a
                                  href={`https://wa.me/91${c.whatsapp.replace(/[^0-9]/g, '')}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className={styles.contactIconBtn}
                                  title="WhatsApp Candidate"
                                >
                                  <MessageCircle size={12} style={{ color: '#16a34a' }} />
                                </a>
                              )}
                              {c.email && (
                                <a
                                  href={`mailto:${c.email}`}
                                  className={styles.contactIconBtn}
                                  title={`Email: ${c.email}`}
                                >
                                  <Mail size={12} style={{ color: '#2563eb' }} />
                                </a>
                              )}
                            </div>
                            <div className={styles.secondaryCellText}>
                              {c.city ? `${c.city}${c.state ? `, ${c.state}` : ''}` : c.preferredLocation || '—'}
                            </div>
                          </div>
                        </td>

                        {/* 5. Candidate Status & Reg Date */}
                        <td onClick={(e) => e.stopPropagation()}>
                          <select
                            value={c.status}
                            disabled={!allowEdit}
                            onChange={(e) => handleStatusChange(c.id, e.target.value)}
                            style={{
                              height: 28,
                              padding: '0 8px',
                              borderRadius: 5,
                              fontSize: 12,
                              fontWeight: 600,
                              cursor: allowEdit ? 'pointer' : 'not-allowed',
                              outline: 'none',
                              border: '1px solid #cbd5e1',
                              background:
                                c.status === 'selected'
                                  ? '#ecfdf5'
                                  : c.status === 'moved_to_onboarding'
                                  ? '#ecfeff'
                                  : c.status === 'rejected'
                                  ? '#fef2f2'
                                  : c.status === 'on_hold'
                                  ? '#fdf2f8'
                                  : '#eff6ff',
                              color:
                                c.status === 'selected'
                                  ? '#059669'
                                  : c.status === 'moved_to_onboarding'
                                  ? '#0891b2'
                                  : c.status === 'rejected'
                                  ? '#dc2626'
                                  : c.status === 'on_hold'
                                  ? '#db2777'
                                  : '#2563eb'
                            }}
                          >
                            <option value="applied">Applied</option>
                            <option value="selected">Selected</option>
                            <option value="on_hold">On Hold</option>
                            <option value="rejected">Rejected</option>
                            <option value="moved_to_onboarding">Moved to Onboarding</option>
                          </select>
                          <div className={styles.secondaryCellText} style={{ marginTop: 3 }}>
                            {c.registrationDate || '—'}
                          </div>
                        </td>

                        {/* 6. Actions (Matching All Employees: Quick Edit + Options Dropdown) */}
                        <td onClick={(e) => e.stopPropagation()}>
                          <div className={styles.actionCell}>
                            {allowEdit && (
                              <button
                                type="button"
                                className={styles.quickEditBtn}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  navigate(`${basePrefix}/recruitment/${c.id}/edit`);
                                }}
                                title="Edit Candidate"
                                aria-label="Edit Candidate"
                              >
                                <Edit2 size={13} />
                              </button>
                            )}
                            <Dropdown
                              align="right"
                              trigger={
                                <button type="button" className={styles.optionsBtn} aria-label="Candidate options">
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
                                    onClick={() => navigate(`${basePrefix}/recruitment/${c.id}`)}
                                  >
                                    <Eye size={14} />
                                    <span>View Profile</span>
                                  </button>
                                </li>
                                {isSelected && allowApprove && (
                                  <li>
                                    <button
                                      type="button"
                                      className={styles.menuItem}
                                      onClick={(e) => handleMoveToOnboard(c, e)}
                                      disabled={movingCandidateId === c.id || Boolean(movingCandidateId)}
                                      style={{ color: '#059669' }}
                                    >
                                      {movingCandidateId === c.id ? (
                                        <>
                                          <Loader2 size={14} className={styles.spinner} />
                                          <span>Moving...</span>
                                        </>
                                      ) : (
                                        <>
                                          <Sparkles size={14} color="#059669" />
                                          <span>Move to Onboard</span>
                                        </>
                                      )}
                                    </button>
                                  </li>
                                )}
                                {isMoved && (
                                  <li>
                                    <button
                                      type="button"
                                      className={styles.menuItem}
                                      onClick={() => navigate(`${basePrefix}/onboarding`)}
                                      style={{ color: '#0891b2' }}
                                    >
                                      <UserCheck size={14} color="#0891b2" />
                                      <span>View in Onboarding</span>
                                    </button>
                                  </li>
                                )}
                                {allowDelete && (
                                  <li>
                                    <button
                                      type="button"
                                      className={`${styles.menuItem} ${styles.deleteItem}`}
                                      onClick={() => setDeleteModal({ isOpen: true, candidate: c })}
                                    >
                                      <Trash2 size={14} />
                                      <span>Delete Candidate</span>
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

        {/* Delete Confirmation Modal */}
        <ConfirmModal
          isOpen={deleteModal.isOpen}
          title="Delete Candidate Record"
          message={`Are you sure you want to delete candidate ${deleteModal.candidate?.name} (${deleteModal.candidate?.id})? This action cannot be undone.`}
          confirmText="Yes, Delete"
          cancelText="Cancel"
          variant="danger"
          onConfirm={confirmDelete}
          onCancel={() => setDeleteModal({ isOpen: false, candidate: null })}
        />

        {/* Toast Notification */}
        {toast.message && (
          <Toast
            message={toast.message}
            type={toast.type}
            onClose={() => setToast({ message: '', type: 'success' })}
          />
        )}

        {/* Professional Moving-to-Onboarding Overlay */}
        {movingCandidate && (
          <div className={styles.movingOverlay}>
            <div className={styles.movingCard}>
              <div className={styles.spinnerWrapper}>
                <div className={styles.pulseRing}></div>
                <Loader2 className={styles.largeSpinner} size={36} />
              </div>
              <h3 className={styles.movingTitle}>Transferring to Onboarding</h3>
              <p className={styles.movingSubtitle}>
                Generating onboarding dossier for <strong>{movingCandidate.name}</strong> ({movingCandidate.id})
              </p>
              <div className={styles.movingProgressText}>
                <span className={styles.progressDot}></span>
                <span>Preparing digital verification link & dispatching email...</span>
              </div>
            </div>
          </div>
        )}
      </div>
    </AdminLayout>
  );
}

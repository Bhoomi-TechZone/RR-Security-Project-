import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  FileSignature,
  Clock3,
  CheckCircle2,
  Download,
  Plus,
  Search,
  Eye,
  X,
  Ban,
  FileText,
  FileCheck,
  ChevronDown,
  Loader2
} from 'lucide-react';
import StatusBadge from '../../components/common/StatusBadge';
import Dropdown from '../../components/common/Dropdown';
import Toast from '../../components/common/Toast';
import RequestBackButton from '../../components/common/RequestBackButton';
import authService from '../../services/authService';
import letterService from '../../services/letterService';
import { useCompany } from '../../context/CompanyContext';
import { generateLetterPdf } from '../../utils/letterPdfUtil';
import { LETTER_TYPES as ADMIN_LETTER_TYPES } from '../../data/letterManagementData';
import hrRequestService from '../../services/hrRequestService';
import styles from './EmployeeModulePage.module.css';

const LETTER_TYPES = [
  'Salary Certificate',
  'Bonafide / Employment Verification Letter',
  'Experience Certificate',
  'NOC (Bank Loan / Visa / Passport)',
  'Address Proof Letter',
  'Transfer / Relieving Letter Copy'
];

const INITIAL_LETTER_REQUESTS = [
  {
    id: 'LTR-2026-201',
    letterType: 'Salary Certificate',
    purpose: 'Required by SBI branch for housing loan verification.',
    urgency: 'Normal',
    deliveryMode: 'Signed PDF',
    requestedOn: '2026-11-18',
    status: 'Pending',
    hrRemarks: ''
  },
  {
    id: 'LTR-2026-175',
    letterType: 'Bonafide / Employment Verification Letter',
    purpose: 'School admission verification for dependent.',
    urgency: 'High',
    deliveryMode: 'Signed PDF',
    requestedOn: '2026-11-04',
    status: 'Approved',
    hrRemarks: 'Issued and signed by HR Manager.'
  },
  {
    id: 'LTR-2026-140',
    letterType: 'Address Proof Letter',
    purpose: 'Bank KYC address update.',
    urgency: 'Normal',
    deliveryMode: 'Hard Copy + PDF',
    requestedOn: '2026-10-15',
    status: 'Approved',
    hrRemarks: 'Dispatched to site supervisor.'
  }
];

const STORAGE_KEY = 'novaspark_emp_letters_ui_v1';

const formatDate = (dateStr) => {
  if (!dateStr) return '—';
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  }).format(d);
};

export default function MyLetters() {
  const navigate = useNavigate();
  const { activeCompany } = useCompany();
  const currentUser = authService.getCurrentUser() || {};
  const companyId = activeCompany?.companyId || activeCompany?.id || currentUser?.companyId || 'RRS8392014SEC';
  const employeeId = currentUser?.employeeCode || currentUser?.employeeId || currentUser?.id || 'RRS0104';
  const employeeName = currentUser?.name || currentUser?.employeeName || 'Rajeshwar Dayal Singh';

  const [activeSection, setActiveSection] = useState('issued'); // 'issued' | 'requests'
  const [issuedLetters, setIssuedLetters] = useState([]);
  const [loadingIssued, setLoadingIssued] = useState(true);
  const [issuedSearch, setIssuedSearch] = useState('');
  const [issuedTypeFilter, setIssuedTypeFilter] = useState('All');
  const [issuedStatusFilter, setIssuedStatusFilter] = useState('All');
  const [openMenuId, setOpenMenuId] = useState(null);
  const [selectedIssuedLetter, setSelectedIssuedLetter] = useState(null);
  const menuContainerRef = useRef(null);

  useEffect(() => {
    const handleOutsideClick = (event) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(event.target)) {
        setOpenMenuId(null);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  useEffect(() => {
    let isMounted = true;
    const fetchIssuedLetters = async () => {
      setLoadingIssued(true);
      try {
        const res = await letterService.getLetters(companyId, { employeeCode: employeeId });
        if (!isMounted) return;
        const list = Array.isArray(res?.letters) ? res.letters : [];
        // Show only issued/sent/downloaded letters to employee (exclude Draft & Revoked)
        setIssuedLetters(list.filter((l) => l.status !== 'Draft' && l.status !== 'Revoked'));
      } catch (err) {
        console.error('Error loading employee issued letters:', err);
        if (isMounted) setIssuedLetters([]);
      } finally {
        if (isMounted) setLoadingIssued(false);
      }
    };
    fetchIssuedLetters();
    return () => {
      isMounted = false;
    };
  }, [companyId, employeeId]);

  const getIssuedLetterTitle = (letter) => {
    const builtIn = ADMIN_LETTER_TYPES.find((t) => t.id === letter.letterType);
    return letter.templateName || builtIn?.name || letter.letterType || 'Official Letter';
  };

  const handleDownloadIssuedPdf = async (letter) => {
    const builtIn = ADMIN_LETTER_TYPES.find((t) => t.id === letter.letterType);
    const title = letter.headerTitle || builtIn?.name?.toUpperCase() || getIssuedLetterTitle(letter).toUpperCase();
    await generateLetterPdf({
      title,
      company: {
        ...activeCompany,
        name: activeCompany?.name || 'RR Security & Facilities',
        signatoryName: letter.signatoryName || activeCompany?.signatoryName || 'Amitabh Sharma',
        signatoryDesignation: letter.signatoryDesignation || activeCompany?.signatoryDesignation || 'Director - Human Resources'
      },
      content: letter.content || '',
      referenceNo: letter.refNo,
      employeeName: letter.employeeName || employeeName,
      employeeCode: letter.employeeCode || employeeId,
      letterType: letter.letterType,
      issueDate: letter.issueDate,
      mode: 'download'
    });
    showToast(`✓ Downloaded ${letter.refNo || getIssuedLetterTitle(letter)} PDF.`);
  };

  const issuedTypeOptions = useMemo(() => {
    const names = new Set(issuedLetters.map((l) => getIssuedLetterTitle(l)));
    return ['All', ...Array.from(names)];
  }, [issuedLetters]);

  const filteredIssued = useMemo(() => {
    const q = issuedSearch.trim().toLowerCase();
    return issuedLetters.filter((l) => {
      const title = getIssuedLetterTitle(l);
      if (issuedTypeFilter !== 'All' && title !== issuedTypeFilter) return false;
      if (issuedStatusFilter !== 'All' && l.status !== issuedStatusFilter) return false;
      if (q && !`${l.refNo} ${title} ${l.designation} ${l.department} ${l.subject}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [issuedLetters, issuedTypeFilter, issuedStatusFilter, issuedSearch]);

  const issuedSummary = useMemo(() => {
    const total = issuedLetters.length;
    const sent = issuedLetters.filter((l) => l.status === 'Issued' || l.status === 'Sent').length;
    const downloaded = issuedLetters.filter((l) => l.status === 'Downloaded').length;
    return { total, sent, downloaded };
  }, [issuedLetters]);

  const [letters, setLetters] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return INITIAL_LETTER_REQUESTS;
  });

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedLetter, setSelectedLetter] = useState(null);
  const [toast, setToast] = useState({ show: false, message: '', type: 'success' });

  const [form, setForm] = useState({
    letterType: LETTER_TYPES[0],
    urgency: 'Normal',
    deliveryMode: 'Signed PDF',
    purpose: ''
  });

  const showToast = (message, type = 'success') => setToast({ show: true, message, type });

  const persist = (next) => {
    setLetters(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {}
  };

  const summary = useMemo(() => {
    const total = letters.length;
    const pending = letters.filter((l) => l.status === 'Pending').length;
    const issued = letters.filter((l) => l.status === 'Approved').length;
    return { total, pending, issued };
  }, [letters]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return letters.filter((l) => {
      if (typeFilter !== 'All' && l.letterType !== typeFilter) return false;
      if (statusFilter !== 'All' && l.status !== statusFilter) return false;
      if (q && !`${l.id} ${l.letterType} ${l.purpose}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [letters, typeFilter, statusFilter, search]);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!form.purpose.trim()) {
      showToast('Please provide the purpose for requesting this letter.', 'error');
      return;
    }

    const newId = `LTR-2026-${Math.floor(220 + Math.random() * 750)}`;
    const today = new Date().toISOString().slice(0, 10);

    const newItem = {
      id: newId,
      letterType: form.letterType,
      purpose: form.purpose.trim(),
      urgency: form.urgency,
      deliveryMode: form.deliveryMode,
      requestedOn: today,
      status: 'Pending',
      hrRemarks: ''
    };

    persist([newItem, ...letters]);

    hrRequestService.createRequest(companyId, {
      categoryId: 'letter-request',
      categoryLabel: 'HR Letters',
      employeeId,
      employeeName,
      designation: currentUser?.designation || 'Staff Member',
      site: currentUser?.site || currentUser?.siteLocation || 'Main Site',
      submittedDate: today,
      summary: `${form.letterType} (${form.deliveryMode})`,
      amountOrMetric: 'Official Letter',
      priority: form.urgency,
      stage: 'Pending HR Issuance',
      reason: form.purpose.trim(),
      details: {
        'Letter Type': form.letterType,
        Purpose: form.purpose.trim(),
        Format: form.deliveryMode
      }
    }).catch(() => {});

    setIsModalOpen(false);
    setForm({
      letterType: LETTER_TYPES[0],
      urgency: 'Normal',
      deliveryMode: 'Signed PDF',
      purpose: ''
    });
    showToast(`✓ Letter request ${newId} submitted to HR.`);
  };

  const handleWithdraw = (item) => {
    const next = letters.map((l) =>
      l.id === item.id ? { ...l, status: 'Cancelled', hrRemarks: 'Withdrawn by employee.' } : l
    );
    persist(next);
    showToast(`Letter request ${item.id} withdrawn.`, 'info');
  };

  return (
    <main className={styles.page}>
      <Toast
        show={toast.show}
        message={toast.message}
        type={toast.type}
        onClose={() => setToast((prev) => ({ ...prev, show: false }))}
      />

      <div className={styles.container}>
        <nav className={styles.breadcrumb} aria-label="Breadcrumb">
          <span onClick={() => navigate('/employee/dashboard')}>Employee Portal</span>
          <span>/</span>
          <span onClick={() => navigate('/employee/requests')}>Request Hub</span>
          <span>/</span>
          <strong>HR Letters & Certificates</strong>
        </nav>

        <header className={styles.pageHeader}>
          <div className={styles.headerLeft}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <RequestBackButton />
              <h1 className={styles.pageTitle}>My HR Letters & Certificates</h1>
            </div>
            <p className={styles.pageSubtitle}>
              View and download official letters issued by HR, or request salary certificates, bonafide letters, and NOCs.
            </p>
          </div>
          <div className={styles.headerActions}>
            <button
              type="button"
              className={styles.secondaryBtn}
              onClick={() => navigate('/employee/requests')}
            >
              All Requests Hub
            </button>
            <button
              type="button"
              className={styles.primaryBtn}
              onClick={() => setIsModalOpen(true)}
            >
              <Plus size={16} />
              <span>Request Letter</span>
            </button>
          </div>
        </header>

        {/* Section Tabs */}
        <div className={styles.tabsRow}>
          <button
            type="button"
            className={`${styles.tabBtn} ${activeSection === 'issued' ? styles.tabBtnActive : ''}`}
            onClick={() => setActiveSection('issued')}
          >
            <FileCheck size={15} />
            <span>Issued Letters ({issuedLetters.length})</span>
          </button>
          <button
            type="button"
            className={`${styles.tabBtn} ${activeSection === 'requests' ? styles.tabBtnActive : ''}`}
            onClick={() => setActiveSection('requests')}
          >
            <FileSignature size={15} />
            <span>Letter Requests ({letters.length})</span>
          </button>
        </div>

        {/* Summary KPIs */}
        {activeSection === 'issued' ? (
          <section className={styles.summaryGrid}>
            <div className={styles.summaryCard}>
              <div className={`${styles.iconWrap} ${styles.blue}`}>
                <FileSignature size={22} />
              </div>
              <div>
                <span className={styles.summaryLabel}>Total Issued</span>
                <strong className={styles.summaryValue}>{issuedSummary.total}</strong>
                <span className={styles.summaryMeta}>Official HR letters</span>
              </div>
            </div>

            <div className={styles.summaryCard}>
              <div className={`${styles.iconWrap} ${styles.green}`}>
                <CheckCircle2 size={22} />
              </div>
              <div>
                <span className={styles.summaryLabel}>Issued / Sent</span>
                <strong className={styles.summaryValue}>{issuedSummary.sent}</strong>
                <span className={styles.summaryMeta}>Ready to view &amp; download</span>
              </div>
            </div>

            <div className={styles.summaryCard}>
              <div className={`${styles.iconWrap} ${styles.amber}`}>
                <Download size={22} />
              </div>
              <div>
                <span className={styles.summaryLabel}>Downloaded</span>
                <strong className={styles.summaryValue}>{issuedSummary.downloaded}</strong>
                <span className={styles.summaryMeta}>PDF downloaded</span>
              </div>
            </div>

            <div className={styles.summaryCard}>
              <div className={`${styles.iconWrap} ${styles.purple}`}>
                <FileText size={22} />
              </div>
              <div>
                <span className={styles.summaryLabel}>Letter Types</span>
                <strong className={styles.summaryValue}>{Math.max(0, issuedTypeOptions.length - 1)}</strong>
                <span className={styles.summaryMeta}>Available categories</span>
              </div>
            </div>
          </section>
        ) : (
          <section className={styles.summaryGrid}>
            <div className={styles.summaryCard}>
              <div className={`${styles.iconWrap} ${styles.blue}`}>
                <FileSignature size={22} />
              </div>
              <div>
                <span className={styles.summaryLabel}>Total Requests</span>
                <strong className={styles.summaryValue}>{summary.total}</strong>
                <span className={styles.summaryMeta}>All letter requests</span>
              </div>
            </div>

            <div className={styles.summaryCard}>
              <div className={`${styles.iconWrap} ${styles.amber}`}>
                <Clock3 size={22} />
              </div>
              <div>
                <span className={styles.summaryLabel}>Pending HR</span>
                <strong className={styles.summaryValue}>{summary.pending}</strong>
                <span className={styles.summaryMeta}>In verification queue</span>
              </div>
            </div>

            <div className={styles.summaryCard}>
              <div className={`${styles.iconWrap} ${styles.green}`}>
                <CheckCircle2 size={22} />
              </div>
              <div>
                <span className={styles.summaryLabel}>Issued Letters</span>
                <strong className={styles.summaryValue}>{summary.issued}</strong>
                <span className={styles.summaryMeta}>Ready for download</span>
              </div>
            </div>

            <div className={styles.summaryCard}>
              <div className={`${styles.iconWrap} ${styles.purple}`}>
                <FileText size={22} />
              </div>
              <div>
                <span className={styles.summaryLabel}>Letter Types</span>
                <strong className={styles.summaryValue}>{LETTER_TYPES.length}</strong>
                <span className={styles.summaryMeta}>Official HR formats</span>
              </div>
            </div>
          </section>
        )}

        {activeSection === 'issued' ? (
          <>
            {/* Issued Letters Filters */}
            <div className={styles.filterCard}>
              <div className={styles.filterGrid}>
                <div className={styles.field}>
                  <label className={styles.fieldLabel}>Search</label>
                  <div className={styles.searchBox}>
                    <Search size={15} />
                    <input
                      className={styles.input}
                      value={issuedSearch}
                      onChange={(e) => setIssuedSearch(e.target.value)}
                      placeholder="Search ref no., letter name, designation..."
                    />
                  </div>
                </div>

                <div className={styles.field}>
                  <label className={styles.fieldLabel}>Letter Type</label>
                  <select
                    className={styles.select}
                    value={issuedTypeFilter}
                    onChange={(e) => setIssuedTypeFilter(e.target.value)}
                  >
                    {issuedTypeOptions.map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </div>

                <div className={styles.field}>
                  <label className={styles.fieldLabel}>Status</label>
                  <select
                    className={styles.select}
                    value={issuedStatusFilter}
                    onChange={(e) => setIssuedStatusFilter(e.target.value)}
                  >
                    <option value="All">All Statuses</option>
                    <option value="Issued">Issued</option>
                    <option value="Sent">Sent</option>
                    <option value="Downloaded">Downloaded</option>
                  </select>
                </div>

                <button
                  type="button"
                  className={styles.resetBtn}
                  onClick={() => {
                    setIssuedSearch('');
                    setIssuedTypeFilter('All');
                    setIssuedStatusFilter('All');
                  }}
                >
                  Reset Filters
                </button>
              </div>
            </div>

            {/* Issued Letters Table */}
            <div className={`${styles.tableCard} ${styles.tableCardVisible}`} ref={menuContainerRef}>
              <div className={styles.tableWrap} style={{ overflow: 'visible' }}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>Ref No.</th>
                      <th>Letter Name</th>
                      <th>Designation &amp; Dept</th>
                      <th>Issue Date</th>
                      <th>Status</th>
                      <th style={{ textAlign: 'right' }}>Options</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loadingIssued ? (
                      <tr>
                        <td colSpan="6" className={styles.emptyCell}>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                            <Loader2 size={16} /> Loading your issued letters...
                          </span>
                        </td>
                      </tr>
                    ) : filteredIssued.length === 0 ? (
                      <tr>
                        <td colSpan="6" className={styles.emptyCell}>
                          No official letters have been issued to your account yet.
                        </td>
                      </tr>
                    ) : (
                      filteredIssued.map((letter) => {
                        const rowId = letter.letterId || letter._id || letter.id || letter.refNo;
                        return (
                          <tr key={rowId}>
                            <td className={styles.codeCell}>{letter.refNo || '—'}</td>
                            <td>
                              <strong>{getIssuedLetterTitle(letter)}</strong>
                              {letter.subject && <small className={styles.subText}>{letter.subject}</small>}
                            </td>
                            <td>
                              <span>{letter.designation || '—'}</span>
                              {letter.department && <small className={styles.subText}>{letter.department}</small>}
                            </td>
                            <td>{formatDate(letter.issueDate)}</td>
                            <td>
                              <StatusBadge status={(letter.status || 'issued').toLowerCase()}>
                                {letter.status || 'Issued'}
                              </StatusBadge>
                            </td>
                            <td style={{ textAlign: 'right' }}>
                              <div className={styles.optionsWrap}>
                                <button
                                  type="button"
                                  className={styles.optionsBtn}
                                  aria-expanded={openMenuId === rowId}
                                  onClick={() => setOpenMenuId(openMenuId === rowId ? null : rowId)}
                                >
                                  <span>Options</span>
                                  <ChevronDown size={14} />
                                </button>
                                {openMenuId === rowId && (
                                  <div className={styles.optionsMenu}>
                                    <button
                                      type="button"
                                      className={styles.optionsMenuItem}
                                      onClick={() => {
                                        setSelectedIssuedLetter(letter);
                                        setOpenMenuId(null);
                                      }}
                                    >
                                      <Eye size={14} />
                                      <span>View</span>
                                    </button>
                                    <button
                                      type="button"
                                      className={styles.optionsMenuItem}
                                      onClick={() => {
                                        handleDownloadIssuedPdf(letter);
                                        setOpenMenuId(null);
                                      }}
                                    >
                                      <Download size={14} />
                                      <span>Download</span>
                                    </button>
                                  </div>
                                )}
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
          </>
        ) : (
          <>
            {/* Filters */}
        <div className={styles.filterCard}>
          <div className={styles.filterGrid}>
            <div className={styles.field}>
              <label className={styles.fieldLabel}>Search</label>
              <div className={styles.searchBox}>
                <Search size={15} />
                <input
                  className={styles.input}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search ID, letter type, purpose..."
                />
              </div>
            </div>

            <div className={styles.field}>
              <label className={styles.fieldLabel}>Letter Type</label>
              <select
                className={styles.select}
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
              >
                <option value="All">All Letter Types</option>
                {LETTER_TYPES.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>

            <div className={styles.field}>
              <label className={styles.fieldLabel}>Status</label>
              <select
                className={styles.select}
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="All">All Statuses</option>
                <option value="Pending">Pending</option>
                <option value="Approved">Issued / Approved</option>
                <option value="Rejected">Rejected</option>
                <option value="Cancelled">Cancelled</option>
              </select>
            </div>

            <button
              type="button"
              className={styles.resetBtn}
              onClick={() => {
                setSearch('');
                setTypeFilter('All');
                setStatusFilter('All');
              }}
            >
              Reset Filters
            </button>
          </div>
        </div>

        {/* Table */}
        <div className={styles.tableCard}>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Request ID</th>
                  <th>Letter Type</th>
                  <th>Purpose</th>
                  <th>Delivery Mode</th>
                  <th>Requested On</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'center' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan="7" className={styles.emptyCell}>
                      No letter requests found.
                    </td>
                  </tr>
                ) : (
                  filtered.map((item) => (
                    <tr key={item.id}>
                      <td className={styles.codeCell}>{item.id}</td>
                      <td>
                        <strong>{item.letterType}</strong>
                        <small className={styles.subText}>{item.urgency} Priority</small>
                      </td>
                      <td className={styles.reasonCell}>{item.purpose}</td>
                      <td>{item.deliveryMode}</td>
                      <td>{formatDate(item.requestedOn)}</td>
                      <td>
                        <StatusBadge status={item.status.toLowerCase()}>
                          {item.status === 'Approved' ? 'Issued' : item.status}
                        </StatusBadge>
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <Dropdown
                          align="right"
                          trigger={
                            <button
                              type="button"
                              className={styles.optionsBtn}
                              aria-label="Letter request options"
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
                                onClick={() => setSelectedLetter(item)}
                              >
                                <Eye size={14} />
                                <span>View Details</span>
                              </button>
                            </li>
                            {item.status === 'Approved' && (
                              <li>
                                <button
                                  type="button"
                                  className={styles.actionLink}
                                  onClick={() => showToast(`Preparing PDF download for ${item.id}...`, 'info')}
                                >
                                  <Download size={14} />
                                  <span>Download PDF</span>
                                </button>
                              </li>
                            )}
                            {item.status === 'Pending' && (
                              <li>
                                <button
                                  type="button"
                                  className={`${styles.actionLink} ${styles.dangerAction}`}
                                  onClick={() => handleWithdraw(item)}
                                >
                                  <Ban size={14} />
                                  <span>Withdraw Request</span>
                                </button>
                              </li>
                            )}
                          </ul>
                        </Dropdown>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
          </>
        )}
      </div>

      {/* Request Letter Modal */}
      {isModalOpen && (
        <div className={styles.modalBackdrop} onClick={() => setIsModalOpen(false)}>
          <div className={styles.modalCard} onClick={(e) => e.stopPropagation()}>
            <div className={styles.modalHeader}>
              <h3>Request Official HR Letter</h3>
              <button type="button" className={styles.closeBtn} onClick={() => setIsModalOpen(false)}>
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleSubmit} className={styles.modalBody}>
              <div className={styles.field}>
                <label className={styles.fieldLabel}>Letter Type *</label>
                <select
                  className={styles.select}
                  value={form.letterType}
                  onChange={(e) => setForm({ ...form, letterType: e.target.value })}
                >
                  {LETTER_TYPES.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>

              <div className={styles.formGrid2}>
                <div className={styles.field}>
                  <label className={styles.fieldLabel}>Delivery Format</label>
                  <select
                    className={styles.select}
                    value={form.deliveryMode}
                    onChange={(e) => setForm({ ...form, deliveryMode: e.target.value })}
                  >
                    <option value="Signed PDF">Signed Digital PDF</option>
                    <option value="Hard Copy + PDF">Hard Copy + Digital PDF</option>
                  </select>
                </div>
                <div className={styles.field}>
                  <label className={styles.fieldLabel}>Priority</label>
                  <select
                    className={styles.select}
                    value={form.urgency}
                    onChange={(e) => setForm({ ...form, urgency: e.target.value })}
                  >
                    <option value="Normal">Normal (3-5 Working Days)</option>
                    <option value="High">High (Within 48 Hours)</option>
                    <option value="Urgent">Urgent</option>
                  </select>
                </div>
              </div>

              <div className={styles.field}>
                <label className={styles.fieldLabel}>Purpose / Addressee Details *</label>
                <textarea
                  rows={3}
                  className={styles.textarea}
                  value={form.purpose}
                  onChange={(e) => setForm({ ...form, purpose: e.target.value })}
                  placeholder="Mention bank name, embassy, school, or exact purpose for HR letter..."
                  required
                />
              </div>

              <div className={styles.modalFooter}>
                <button type="button" className={styles.secondaryBtn} onClick={() => setIsModalOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className={styles.primaryBtn}>
                  Submit Request
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Details Drawer */}
      {selectedLetter && (
        <div className={styles.drawerOverlay} onClick={() => setSelectedLetter(null)}>
          <aside className={styles.drawer} onClick={(e) => e.stopPropagation()}>
            <div className={styles.drawerHeader}>
              <div>
                <h3>Letter Request Details</h3>
                <span className={styles.subText}>{selectedLetter.id}</span>
              </div>
              <button type="button" className={styles.closeBtn} onClick={() => setSelectedLetter(null)}>
                <X size={18} />
              </button>
            </div>
            <div className={styles.drawerBody}>
              <div className={styles.detailRow}>
                <span>Status</span>
                <StatusBadge status={selectedLetter.status.toLowerCase()}>
                  {selectedLetter.status === 'Approved' ? 'Issued' : selectedLetter.status}
                </StatusBadge>
              </div>
              <div className={styles.detailRow}>
                <span>Letter Type</span>
                <strong>{selectedLetter.letterType}</strong>
              </div>
              <div className={styles.detailRow}>
                <span>Delivery Mode</span>
                <strong>{selectedLetter.deliveryMode}</strong>
              </div>
              <div className={styles.detailRow}>
                <span>Priority</span>
                <strong>{selectedLetter.urgency}</strong>
              </div>
              <div className={styles.detailRow}>
                <span>Requested On</span>
                <strong>{formatDate(selectedLetter.requestedOn)}</strong>
              </div>
              <div className={styles.detailBlock}>
                <span className={styles.fieldLabel}>Purpose</span>
                <p>{selectedLetter.purpose}</p>
              </div>
              {selectedLetter.hrRemarks && (
                <div className={styles.detailBlock}>
                  <span className={styles.fieldLabel}>HR Remarks</span>
                  <p>{selectedLetter.hrRemarks}</p>
                </div>
              )}
            </div>
          </aside>
        </div>
      )}
      {/* Issued Letter Preview Drawer */}
      {selectedIssuedLetter && (
        <div className={styles.drawerOverlay} onClick={() => setSelectedIssuedLetter(null)}>
          <aside className={styles.drawer} style={{ maxWidth: '560px', width: '100%' }} onClick={(e) => e.stopPropagation()}>
            <div className={styles.drawerHeader}>
              <div>
                <h3>{getIssuedLetterTitle(selectedIssuedLetter)}</h3>
                <span className={styles.subText}>{selectedIssuedLetter.refNo}</span>
              </div>
              <button type="button" className={styles.closeBtn} onClick={() => setSelectedIssuedLetter(null)}>
                <X size={18} />
              </button>
            </div>
            <div className={styles.drawerBody}>
              <div className={styles.detailRow}>
                <span>Status</span>
                <StatusBadge status={(selectedIssuedLetter.status || 'issued').toLowerCase()}>
                  {selectedIssuedLetter.status || 'Issued'}
                </StatusBadge>
              </div>
              <div className={styles.detailRow}>
                <span>Issue Date</span>
                <strong>{formatDate(selectedIssuedLetter.issueDate)}</strong>
              </div>
              <div className={styles.detailRow}>
                <span>Designation</span>
                <strong>{selectedIssuedLetter.designation || '—'}</strong>
              </div>
              <div className={styles.detailRow}>
                <span>Department</span>
                <strong>{selectedIssuedLetter.department || '—'}</strong>
              </div>
              {selectedIssuedLetter.subject && (
                <div className={styles.detailBlock}>
                  <span className={styles.fieldLabel}>Subject</span>
                  <p>{selectedIssuedLetter.subject}</p>
                </div>
              )}
              <div className={styles.letterPreviewBox}>
                {selectedIssuedLetter.content || 'No letter content available.'}
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '4px' }}>
                <button
                  type="button"
                  className={styles.secondaryBtn}
                  onClick={() => setSelectedIssuedLetter(null)}
                >
                  Close
                </button>
                <button
                  type="button"
                  className={styles.primaryBtn}
                  onClick={() => handleDownloadIssuedPdf(selectedIssuedLetter)}
                >
                  <Download size={15} />
                  <span>Download PDF</span>
                </button>
              </div>
            </div>
          </aside>
        </div>
      )}
    </main>
  );
}

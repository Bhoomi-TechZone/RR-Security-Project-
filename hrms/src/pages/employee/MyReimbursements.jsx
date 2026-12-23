import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Receipt,
  Clock3,
  CheckCircle2,
  Wallet,
  Plus,
  Search,
  Eye,
  X,
  Upload,
  Ban,
  FileText,
  ChevronDown
} from 'lucide-react';
import StatusBadge from '../../components/common/StatusBadge';
import Dropdown from '../../components/common/Dropdown';
import Toast from '../../components/common/Toast';
import RequestBackButton from '../../components/common/RequestBackButton';
import { useCompany } from '../../context/CompanyContext';
import authService from '../../services/authService';
import reimbursementService from '../../services/reimbursementService';
import storageService, { resolveFileUrl } from '../../services/storageService';
import styles from './EmployeeModulePage.module.css';

const formatINR = (val) => `₹${Number(val || 0).toLocaleString('en-IN')}`;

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

const normalizeApprovalStatus = (raw = '') => {
  const s = String(raw || '').toLowerCase();
  if (s.includes('approved')) return 'Approved';
  if (s.includes('rejected')) return 'Rejected';
  if (s.includes('sent back')) return 'Sent Back';
  if (s.includes('withdrawn') || s.includes('cancelled')) return 'Withdrawn';
  return 'Pending';
};

const mapDbClaim = (c) => ({
  _id: c._id,
  id: c.claimId || c._id,
  claimId: c.claimId || c._id,
  expenseType: c.expenseType || 'General Expense',
  expenseDate: c.expenseDate || '',
  merchant: c.merchantName || '—',
  claimedAmount: Number(c.claimedAmount ?? c.amount ?? 0),
  approvedAmount: Number(c.approvedAmount || 0),
  paidAmount: Number(c.paidAmount || 0),
  receiptName: c.receiptName || (c.billAttachmentUrl ? 'Attached Receipt' : 'No Receipt'),
  billAttachmentUrl: c.billAttachmentUrl || '',
  description: c.description || c.purpose || '',
  submittedOn: c.createdAt ? String(c.createdAt).slice(0, 10) : (c.expenseDate || ''),
  approvalStatus: c.approvalStatus || 'Pending Approval',
  status: normalizeApprovalStatus(c.approvalStatus),
  paymentStatus: c.paymentStatus || 'Unpaid',
  reviewerNotes: c.approverRemarks || c.rejectionReason || c.sendBackReason || ''
});

export default function MyReimbursements() {
  const navigate = useNavigate();
  const { activeCompanyId, activeCompany } = useCompany();
  const currentUser = authService.getCurrentUser() || {};
  const companyId =
    currentUser?.companyId || activeCompanyId || activeCompany?.companyId || 'RRS8392014SEC';
  const employeeId = currentUser?.employeeId || currentUser?.employeeCode || currentUser?.id || '';
  const employeeName = currentUser?.name || currentUser?.employeeName || 'Employee';

  const [claims, setClaims] = useState([]);
  const [expenseTypes, setExpenseTypes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [uploadingReceipt, setUploadingReceipt] = useState(false);

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedClaim, setSelectedClaim] = useState(null);
  const [toast, setToast] = useState({ show: false, message: '', type: 'success' });

  const [form, setForm] = useState({
    expenseType: '',
    expenseDate: new Date().toISOString().slice(0, 10),
    payrollMonth: new Date().toISOString().slice(0, 7),
    merchant: '',
    claimedAmount: '',
    receiptName: '',
    billAttachmentUrl: '',
    description: ''
  });

  const activeExpenseMeta = useMemo(
    () => expenseTypes.find((t) => t.name === form.expenseType) || expenseTypes[0] || null,
    [expenseTypes, form.expenseType]
  );

  const showToast = (message, type = 'success') => setToast({ show: true, message, type });

  const loadData = useCallback(async () => {
    if (!companyId) return;
    setLoading(true);
    try {
      const [claimDocs, typeDocs] = await Promise.all([
        reimbursementService.getClaims(companyId, employeeId ? { employeeId } : {}),
        reimbursementService.getExpenseTypes(companyId)
      ]);
      const mappedClaims = (claimDocs || []).map(mapDbClaim);
      const activeTypes = (typeDocs || []).filter((t) => t.status !== 'Inactive');
      setClaims(mappedClaims);
      setExpenseTypes(activeTypes);
      setForm((prev) => ({
        ...prev,
        expenseType: prev.expenseType || activeTypes[0]?.name || ''
      }));
    } catch (err) {
      console.error('Error loading employee reimbursements:', err);
      showToast(err.message || 'Failed to load reimbursements', 'error');
    } finally {
      setLoading(false);
    }
  }, [companyId, employeeId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const summary = useMemo(() => {
    const totalClaimed = claims.reduce((s, c) => s + Number(c.claimedAmount || 0), 0);
    const pendingCount = claims.filter((c) => c.status === 'Pending').length;
    const approvedTotal = claims
      .filter((c) => c.status === 'Approved')
      .reduce((s, c) => s + Number(c.approvedAmount || c.claimedAmount || 0), 0);
    const paidTotal = claims
      .filter((c) => c.paymentStatus === 'Paid')
      .reduce((s, c) => s + Number(c.paidAmount || c.approvedAmount || c.claimedAmount || 0), 0);

    return { totalClaimed, pendingCount, approvedTotal, paidTotal };
  }, [claims]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return claims.filter((c) => {
      if (typeFilter !== 'All' && c.expenseType !== typeFilter) return false;
      if (statusFilter !== 'All' && c.status !== statusFilter) return false;
      if (q && !`${c.id} ${c.expenseType} ${c.merchant} ${c.description}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [claims, typeFilter, statusFilter, search]);

  const handleReceiptChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingReceipt(true);
    setForm((prev) => ({ ...prev, receiptName: file.name }));
    try {
      const uploaded = await storageService.uploadFile(file, 'documents', companyId);
      setForm((prev) => ({
        ...prev,
        receiptName: file.name,
        billAttachmentUrl: uploaded?.url || ''
      }));
    } catch (err) {
      showToast(err.message || 'Failed to upload receipt file.', 'error');
    } finally {
      setUploadingReceipt(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    const amt = Number(form.claimedAmount);
    if (!amt || amt <= 0 || !form.merchant.trim() || !form.description.trim()) {
      showToast('Please enter merchant, valid claim amount, and expense description.', 'error');
      return;
    }

    const selectedCategory = expenseTypes.find((t) => t.name === form.expenseType);
    if (selectedCategory?.requiresReceipt && !form.receiptName) {
      showToast(`Receipt upload is mandatory for ${selectedCategory.name}.`, 'error');
      return;
    }

    try {
      setSubmitting(true);
      const created = await reimbursementService.createClaim(companyId, {
        employeeId,
        employeeCode: employeeId,
        employeeName,
        department: currentUser?.department || 'Operations',
        designation: currentUser?.designation || 'Staff',
        site: currentUser?.site || currentUser?.siteLocation || 'Main Site',
        expenseType: form.expenseType || expenseTypes[0]?.name || 'General Expense',
        expenseCategory: selectedCategory?.category || 'Operations',
        expenseDate: form.expenseDate,
        payrollMonth: form.payrollMonth,
        merchantName: form.merchant.trim(),
        claimedAmount: amt,
        receiptName: form.receiptName || '',
        billAttachmentUrl: form.billAttachmentUrl || '',
        description: form.description.trim(),
        purpose: form.description.trim()
      });

      setClaims((prev) => [mapDbClaim(created), ...prev]);
      setIsModalOpen(false);
      setForm({
        expenseType: expenseTypes[0]?.name || '',
        expenseDate: new Date().toISOString().slice(0, 10),
        payrollMonth: new Date().toISOString().slice(0, 7),
        merchant: '',
        claimedAmount: '',
        receiptName: '',
        billAttachmentUrl: '',
        description: ''
      });
      showToast(`✓ Reimbursement claim ${created?.claimId || ''} submitted for HR approval.`);
    } catch (err) {
      console.error('Failed to submit reimbursement claim:', err);
      showToast(err.message || 'Failed to submit reimbursement claim.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleWithdraw = async (claim) => {
    try {
      const updated = await reimbursementService.updateClaim(companyId, claim._id || claim.id, {
        approvalStatus: 'Withdrawn'
      });
      setClaims((prev) =>
        prev.map((c) => (c.id === claim.id ? mapDbClaim(updated) : c))
      );
      showToast(`Claim ${claim.id} withdrawn.`, 'info');
    } catch (err) {
      showToast(err.message || 'Failed to withdraw claim.', 'error');
    }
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
          <strong>My Reimbursements</strong>
        </nav>

        <header className={styles.pageHeader}>
          <div className={styles.headerLeft}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <RequestBackButton />
              <h1 className={styles.pageTitle}>My Reimbursements & Expense Claims</h1>
            </div>
            <p className={styles.pageSubtitle}>
              Submit travel, conveyance, medical, or site operational expense bills and track payouts.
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
              <span>Submit Claim</span>
            </button>
          </div>
        </header>

        {/* Summary KPIs */}
        <section className={styles.summaryGrid}>
          <div className={styles.summaryCard}>
            <div className={`${styles.iconWrap} ${styles.blue}`}>
              <Receipt size={22} />
            </div>
            <div>
              <span className={styles.summaryLabel}>Total Claimed</span>
              <strong className={styles.summaryValue}>{formatINR(summary.totalClaimed)}</strong>
              <span className={styles.summaryMeta}>{claims.length} claims</span>
            </div>
          </div>

          <div className={styles.summaryCard}>
            <div className={`${styles.iconWrap} ${styles.amber}`}>
              <Clock3 size={22} />
            </div>
            <div>
              <span className={styles.summaryLabel}>Pending Review</span>
              <strong className={styles.summaryValue}>{summary.pendingCount}</strong>
              <span className={styles.summaryMeta}>HR / Accounts queue</span>
            </div>
          </div>

          <div className={styles.summaryCard}>
            <div className={`${styles.iconWrap} ${styles.green}`}>
              <CheckCircle2 size={22} />
            </div>
            <div>
              <span className={styles.summaryLabel}>Approved Amount</span>
              <strong className={styles.summaryValue}>{formatINR(summary.approvedTotal)}</strong>
              <span className={styles.summaryMeta}>Sanctioned total</span>
            </div>
          </div>

          <div className={styles.summaryCard}>
            <div className={`${styles.iconWrap} ${styles.purple}`}>
              <Wallet size={22} />
            </div>
            <div>
              <span className={styles.summaryLabel}>Paid / Settled</span>
              <strong className={styles.summaryValue}>{formatINR(summary.paidTotal)}</strong>
              <span className={styles.summaryMeta}>Disbursed to bank</span>
            </div>
          </div>
        </section>

        {/* Filters */}
        <div className={styles.filterCard}>
          <div className={styles.filterGrid}>
            <div className={styles.field}>
              <label className={styles.fieldLabel}>Search Claims</label>
              <div className={styles.searchBox}>
                <Search size={15} />
                <input
                  className={styles.input}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search claim ID, merchant, category..."
                />
              </div>
            </div>

            <div className={styles.field}>
              <label className={styles.fieldLabel}>Expense Category</label>
              <select
                className={styles.select}
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
              >
                <option value="All">All Categories</option>
                {expenseTypes.map((t) => (
                  <option key={t._id || t.id || t.code || t.name} value={t.name}>{t.name}</option>
                ))}
              </select>
            </div>

            <div className={styles.field}>
              <label className={styles.fieldLabel}>Approval Status</label>
              <select
                className={styles.select}
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="All">All Statuses</option>
                <option value="Pending">Pending</option>
                <option value="Approved">Approved</option>
                <option value="Rejected">Rejected</option>
                <option value="Sent Back">Sent Back</option>
                <option value="Withdrawn">Withdrawn</option>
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
                  <th>Claim ID</th>
                  <th>Expense Date</th>
                  <th>Category & Merchant</th>
                  <th>Claimed</th>
                  <th>Receipt</th>
                  <th>Payment</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'center' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan="8" className={styles.emptyCell}>
                      Loading reimbursement claims from database...
                    </td>
                  </tr>
                ) : filtered.length === 0 ? (
                  <tr>
                    <td colSpan="8" className={styles.emptyCell}>
                      No reimbursement claims found.
                    </td>
                  </tr>
                ) : (
                  filtered.map((claim) => (
                    <tr key={claim.id}>
                      <td className={styles.codeCell}>{claim.id}</td>
                      <td>{formatDate(claim.expenseDate)}</td>
                      <td>
                        <strong>{claim.expenseType}</strong>
                        <small className={styles.subText}>{claim.merchant}</small>
                      </td>
                      <td>
                        <strong>{formatINR(claim.claimedAmount)}</strong>
                      </td>
                      <td>
                        {claim.billAttachmentUrl ? (
                          <a
                            href={resolveFileUrl(claim.billAttachmentUrl)}
                            target="_blank"
                            rel="noreferrer"
                            className={styles.fileChip}
                            style={{ color: '#2563eb', textDecoration: 'underline' }}
                            title="Open uploaded bill"
                          >
                            <FileText size={12} /> {claim.receiptName}
                          </a>
                        ) : (
                          <span className={styles.fileChip}>
                            <FileText size={12} /> {claim.receiptName}
                          </span>
                        )}
                      </td>
                      <td>
                        <span className={claim.paymentStatus === 'Paid' ? styles.paidPill : styles.unpaidPill}>
                          {claim.paymentStatus}
                        </span>
                      </td>
                      <td>
                        <StatusBadge status={claim.status.toLowerCase()} />
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <Dropdown
                          align="right"
                          trigger={
                            <button
                              type="button"
                              className={styles.optionsBtn}
                              aria-label="Reimbursement claim options"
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
                                onClick={() => setSelectedClaim(claim)}
                              >
                                <Eye size={14} />
                                <span>View Details</span>
                              </button>
                            </li>
                            {claim.status === 'Pending' && (
                              <li>
                                <button
                                  type="button"
                                  className={`${styles.actionLink} ${styles.dangerAction}`}
                                  onClick={() => handleWithdraw(claim)}
                                >
                                  <Ban size={14} />
                                  <span>Withdraw Claim</span>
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
      </div>

      {/* New Claim Modal */}
      {isModalOpen && (
        <div className={styles.modalBackdrop} onClick={() => setIsModalOpen(false)}>
          <div className={styles.modalCard} onClick={(e) => e.stopPropagation()}>
            <div className={styles.modalHeader}>
              <h3>Submit Expense Reimbursement</h3>
              <button type="button" className={styles.closeBtn} onClick={() => setIsModalOpen(false)}>
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleSubmit} className={styles.modalBody}>
              <div className={styles.formGrid2}>
                <div className={styles.field}>
                  <label className={styles.fieldLabel}>Expense Category *</label>
                  <select
                    className={styles.select}
                    value={form.expenseType}
                    onChange={(e) => setForm({ ...form, expenseType: e.target.value })}
                    required
                  >
                    {expenseTypes.map((t) => (
                      <option key={t._id || t.id || t.code || t.name} value={t.name}>
                        {t.name} (Cap: ₹{Number(t.maxLimit || 0).toLocaleString('en-IN')})
                      </option>
                    ))}
                  </select>
                </div>
                <div className={styles.field}>
                  <label className={styles.fieldLabel}>Expense Date *</label>
                  <input
                    type="date"
                    className={styles.input}
                    max={new Date().toISOString().slice(0, 10)}
                    value={form.expenseDate}
                    onChange={(e) => setForm({ ...form, expenseDate: e.target.value })}
                    required
                  />
                </div>
                <div className={styles.field}>
                  <label className={styles.fieldLabel}>Merchant / Vendor *</label>
                  <input
                    type="text"
                    className={styles.input}
                    value={form.merchant}
                    onChange={(e) => setForm({ ...form, merchant: e.target.value })}
                    placeholder="e.g., IndianOil, Uber, Apollo Pharmacy"
                    required
                  />
                </div>
                <div className={styles.field}>
                  <label className={styles.fieldLabel}>Claimed Amount (₹) *</label>
                  <input
                    type="number"
                    min="1"
                    className={styles.input}
                    value={form.claimedAmount}
                    onChange={(e) => setForm({ ...form, claimedAmount: e.target.value })}
                    placeholder="e.g., 1200"
                    required
                  />
                  {activeExpenseMeta && (
                    <span style={{ fontSize: '11.5px', color: '#64748b', marginTop: '4px', display: 'block' }}>
                      Policy Limit: <strong>₹{Number(activeExpenseMeta.maxLimit || 0).toLocaleString('en-IN')}</strong>
                    </span>
                  )}
                </div>
                <div className={styles.field}>
                  <label className={styles.fieldLabel}>Payroll Month</label>
                  <input
                    type="month"
                    className={styles.input}
                    value={form.payrollMonth}
                    onChange={(e) => setForm({ ...form, payrollMonth: e.target.value })}
                  />
                </div>
              </div>

              <div className={styles.field}>
                <label className={styles.fieldLabel}>
                  Upload Bill / Receipt {activeExpenseMeta?.requiresReceipt ? '*' : ''}
                </label>
                <label className={styles.uploadBox}>
                  <Upload size={16} />
                  <span>
                    {uploadingReceipt
                      ? 'Uploading receipt...'
                      : (form.receiptName || 'Click to attach invoice PDF or photo')}
                  </span>
                  <input
                    type="file"
                    accept=".pdf,.jpg,.jpeg,.png"
                    style={{ display: 'none' }}
                    onChange={handleReceiptChange}
                  />
                </label>
              </div>

              <div className={styles.field}>
                <label className={styles.fieldLabel}>Expense Purpose / Description *</label>
                <textarea
                  rows={3}
                  className={styles.textarea}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Describe the operational purpose of this expense..."
                  required
                />
              </div>

              <div className={styles.modalFooter}>
                <button type="button" className={styles.secondaryBtn} onClick={() => setIsModalOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className={styles.primaryBtn} disabled={submitting || uploadingReceipt}>
                  {uploadingReceipt ? 'Uploading...' : submitting ? 'Submitting...' : 'Submit Claim'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Details Drawer */}
      {selectedClaim && (
        <div className={styles.drawerOverlay} onClick={() => setSelectedClaim(null)}>
          <aside className={styles.drawer} onClick={(e) => e.stopPropagation()}>
            <div className={styles.drawerHeader}>
              <div>
                <h3>Claim Details</h3>
                <span className={styles.subText}>{selectedClaim.id}</span>
              </div>
              <button type="button" className={styles.closeBtn} onClick={() => setSelectedClaim(null)}>
                <X size={18} />
              </button>
            </div>
            <div className={styles.drawerBody}>
              <div className={styles.detailRow}>
                <span>Approval Status</span>
                <StatusBadge status={selectedClaim.status.toLowerCase()} />
              </div>
              <div className={styles.detailRow}>
                <span>Payment Status</span>
                <strong>{selectedClaim.paymentStatus}</strong>
              </div>
              <div className={styles.detailRow}>
                <span>Expense Category</span>
                <strong>{selectedClaim.expenseType}</strong>
              </div>
              <div className={styles.detailRow}>
                <span>Expense Date</span>
                <strong>{formatDate(selectedClaim.expenseDate)}</strong>
              </div>
              <div className={styles.detailRow}>
                <span>Merchant</span>
                <strong>{selectedClaim.merchant}</strong>
              </div>
              <div className={styles.detailRow}>
                <span>Claimed Amount</span>
                <strong>{formatINR(selectedClaim.claimedAmount)}</strong>
              </div>
              <div className={styles.detailRow}>
                <span>Supporting Bill</span>
                <strong>{selectedClaim.receiptName}</strong>
              </div>
              <div className={styles.detailBlock}>
                <span className={styles.fieldLabel}>Description</span>
                <p>{selectedClaim.description}</p>
              </div>
              {selectedClaim.reviewerNotes && (
                <div className={styles.detailBlock}>
                  <span className={styles.fieldLabel}>Reviewer Notes</span>
                  <p>{selectedClaim.reviewerNotes}</p>
                </div>
              )}
            </div>
          </aside>
        </div>
      )}
    </main>
  );
}

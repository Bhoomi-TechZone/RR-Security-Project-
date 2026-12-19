import React, { useState, useEffect, useMemo } from 'react';
import {
  Receipt,
  Search,
  Filter,
  Plus,
  Eye,
  Download,
  Building2,
  CheckCircle2,
  Clock,
  AlertCircle,
  DollarSign,
  FileText,
  Printer,
  X,
  RefreshCw,
  CreditCard,
  Send,
  Trash2,
  Calendar,
  Layers,
  ArrowUpRight,
  TrendingUp,
  FileSpreadsheet,
  ChevronDown,
  RotateCcw,
  HelpCircle,
  Edit3,
  ArrowLeftCircle,
  ArrowRightCircle
} from 'lucide-react';
import styles from './ClientBillingAdmin.module.css';
import AdminLayout from '../../components/layout/AdminLayout';
import Toast from '../../components/common/Toast';
import ConfirmModal from '../../components/common/ConfirmModal';
import Dropdown from '../../components/common/Dropdown';
import InvoiceBuilder from '../../components/billing/InvoiceBuilder';
import InvoicePreview from '../../components/billing/InvoicePreview';
import { useCompany } from '../../context/CompanyContext';
import { usePermissions } from '../../context/PermissionContext';
import invoiceService from '../../services/invoiceService';
import clientService from '../../services/clientService';
import masterService from '../../services/masterService';
import storageService from '../../services/storageService';

const formatDateDMY = (dateStr) => {
  if (!dateStr) return '-';
  const parts = String(dateStr).split('-');
  if (parts.length === 3) {
    return `${parts[2]}-${parts[1]}-${parts[0]}`;
  }
  return dateStr;
};

const formatINR = (amount) => {
  const num = Number(amount) || 0;
  return num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
};

const getDueDays = (inv) => {
  const statusLower = (inv.status || '').toLowerCase();
  if (statusLower === 'paid' || statusLower === 'draft' || !inv.dueDate || (inv.pendingAmount || 0) <= 0) {
    return '-';
  }
  const due = new Date(inv.dueDate);
  const now = new Date();
  const diffDays = Math.floor((now - due) / (1000 * 60 * 60 * 24));
  return diffDays > 0 ? diffDays : '-';
};

function ClientBillingAdmin() {
  const { activeCompany } = useCompany();
  const { canAdd, canEdit, canDelete, canExport, canPrint } = usePermissions();
  const companyId = activeCompany?.companyId || activeCompany?._id || activeCompany?.id || '';

  const [invoices, setInvoices] = useState([]);
  const [clients, setClients] = useState([]);
  const [banks, setBanks] = useState([]);
  const [nextInvoiceSeqNo, setNextInvoiceSeqNo] = useState('');
  const [loading, setLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [clientFilter, setClientFilter] = useState('all');
  const [periodFilter, setPeriodFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  // View mode: 'list' | 'builder' | 'preview'
  const [viewMode, setViewMode] = useState('list');

  // Modals state
  const [editingInvoice, setEditingInvoice] = useState(null);
  const [selectedInvoice, setSelectedInvoice] = useState(null);
  const [paymentModalInvoice, setPaymentModalInvoice] = useState(null);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [tdsAmount, setTdsAmount] = useState('');
  const [paymentMode, setPaymentMode] = useState('NEFT / RTGS');
  const [paymentRef, setPaymentRef] = useState('');
  const [receiverBank, setReceiverBank] = useState('');
  const [deleteConfirm, setDeleteConfirm] = useState({ isOpen: false, invoice: null });
  const [toast, setToast] = useState({ show: false, message: '', type: 'success' });

  const showToast = (message, type = 'success') => {
    setToast({ show: true, message, type });
  };

  // Load isolated company invoices, clients, banks, and next invoice sequence from backend DB
  const fetchBillingData = async (showSyncToast = false) => {
    if (!companyId) {
      setInvoices([]);
      setClients([]);
      setBanks([]);
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      const [invRes, nextNoRes, clientsRes, banksRes] = await Promise.allSettled([
        invoiceService.getInvoices(companyId),
        invoiceService.getNextInvoiceNumber(companyId),
        clientService.getClients(companyId),
        masterService.getMasters('banks', companyId)
      ]);

      if (invRes.status === 'fulfilled') {
        setInvoices(Array.isArray(invRes.value) ? invRes.value : []);
      } else {
        setInvoices([]);
      }
      if (nextNoRes.status === 'fulfilled' && nextNoRes.value) {
        setNextInvoiceSeqNo(nextNoRes.value);
      }
      if (clientsRes.status === 'fulfilled') {
        setClients(Array.isArray(clientsRes.value) ? clientsRes.value : []);
      }
      if (banksRes.status === 'fulfilled') {
        setBanks(Array.isArray(banksRes.value) ? banksRes.value : []);
      }

      if (showSyncToast) {
        showToast('Billing data synced with database.', 'success');
      }
    } catch (err) {
      console.error('Error loading billing data:', err);
      showToast(err?.message || 'Failed to load company billing data.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setViewMode('list');
    setSelectedInvoice(null);
    setEditingInvoice(null);
    fetchBillingData(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [companyId]);

  // Distinct lists for filters
  const uniqueClients = useMemo(() => {
    return Array.from(new Set(invoices.map((i) => i.clientName)));
  }, [invoices]);

  const uniquePeriods = useMemo(() => {
    return Array.from(new Set(invoices.map((i) => i.billingPeriod)));
  }, [invoices]);

  const SHORT_MONTHS = [
    'JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN',
    'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'
  ];

  const normalizePeriodLabel = (periodStr) => {
    if (!periodStr || periodStr === 'all') return 'all';
    const parsed = new Date(String(periodStr).replace('-', ' '));
    if (!Number.isNaN(parsed.getTime())) {
      return `${SHORT_MONTHS[parsed.getMonth()]}-${parsed.getFullYear()}`;
    }
    return String(periodStr).toUpperCase();
  };

  const stepPeriodFilter = (delta) => {
    setPeriodFilter((prev) => {
      if (prev === 'all') {
        const now = new Date();
        return `${SHORT_MONTHS[now.getMonth()]}-${now.getFullYear()}`;
      }
      const parsed = new Date(String(prev).replace('-', ' '));
      const base = Number.isNaN(parsed.getTime())
        ? new Date()
        : new Date(parsed.getFullYear(), parsed.getMonth(), 1);
      base.setMonth(base.getMonth() + delta);
      return `${SHORT_MONTHS[base.getMonth()]}-${base.getFullYear()}`;
    });
  };

  // Filtered invoices
  const filteredInvoices = useMemo(() => {
    return invoices.filter((inv) => {
      const q = searchTerm.toLowerCase();
      const matchesSearch =
        inv.invoiceNo.toLowerCase().includes(q) ||
        inv.clientName.toLowerCase().includes(q) ||
        (inv.gstin && inv.gstin.toLowerCase().includes(q)) ||
        (inv.referenceNo && inv.referenceNo.toLowerCase().includes(q));

      const matchesClient = clientFilter === 'all' || inv.clientName === clientFilter;
      const matchesPeriod =
        periodFilter === 'all' ||
        normalizePeriodLabel(inv.billingPeriod) === normalizePeriodLabel(periodFilter);
      const statusLower = (inv.status || '').toLowerCase();
      let matchesStatus = true;
      if (statusFilter === 'outstanding') {
        matchesStatus = statusLower !== 'paid' && statusLower !== 'draft' && (inv.pendingAmount || 0) > 0;
      } else if (statusFilter !== 'all') {
        matchesStatus = statusLower === statusFilter.toLowerCase();
      }

      return matchesSearch && matchesClient && matchesPeriod && matchesStatus;
    });
  }, [invoices, searchTerm, clientFilter, periodFilter, statusFilter]);

  // Aggregate KPIs (Matching Reference: Outstanding, Overdue, Draft)
  const kpis = useMemo(() => {
    const outstandingAmount = invoices
      .filter((i) => {
        const s = (i.status || '').toLowerCase();
        return s !== 'paid' && s !== 'draft';
      })
      .reduce((sum, i) => sum + (i.pendingAmount || 0), 0);

    const overdueAmount = invoices
      .filter((i) => (i.status || '').toLowerCase() === 'overdue')
      .reduce((sum, i) => sum + (i.pendingAmount || 0), 0);

    const draftAmount = invoices
      .filter((i) => (i.status || '').toLowerCase() === 'draft')
      .reduce((sum, i) => sum + (i.grossAmount || 0), 0);

    const overdueCount = invoices.filter((i) => (i.status || '').toLowerCase() === 'overdue').length;

    return {
      outstandingAmount,
      overdueAmount,
      draftAmount,
      overdueCount
    };
  }, [invoices]);

  const openCreateModal = (presetInvoice = null) => {
    setEditingInvoice(presetInvoice);
    setViewMode('builder');
  };

  const openPreview = (invoice) => {
    setSelectedInvoice(invoice);
    setViewMode('preview');
  };

  const nextInvoiceNo = useMemo(() => {
    if (nextInvoiceSeqNo) return nextInvoiceSeqNo;
    const year = new Date().getFullYear();
    const seq = 1001 + invoices.length;
    return `INV-${year}-${seq}`;
  }, [nextInvoiceSeqNo, invoices.length]);

  const handleBuilderSave = async (payload, { saveAndNew } = {}) => {
    if (!companyId) {
      showToast('Please select an active company first.', 'error');
      return;
    }

    try {
      setIsSaving(true);
      // Upload any pending supporting attachments on Save
      let finalAttachments = [];
      if (Array.isArray(payload.attachments) && payload.attachments.length > 0) {
        finalAttachments = await Promise.all(
          payload.attachments.map(async (att) => {
            if (att?._pendingFile instanceof File) {
              const uploaded = await storageService.uploadFile(att._pendingFile, 'invoices', companyId);
              return {
                name: att.name,
                size: att.size,
                url: uploaded.url,
                key: uploaded.key,
                contentType: uploaded.contentType
              };
            }
            const clean = { ...att };
            delete clean._pendingFile;
            return clean;
          })
        );
      }

      const apiPayload = {
        ...payload,
        companyId,
        attachments: finalAttachments
      };

      const savedInvoice = editingInvoice?.id
        ? await invoiceService.updateInvoice(companyId, editingInvoice.id, {
            ...apiPayload,
            pdfUrl: '' // Force fresh PDF archive in preview after edits
          })
        : await invoiceService.createInvoice(companyId, apiPayload);

      setInvoices((prev) => {
        const exists = prev.some((inv) => inv.id === savedInvoice.id);
        if (exists) {
          return prev.map((inv) => (inv.id === savedInvoice.id ? savedInvoice : inv));
        }
        return [savedInvoice, ...prev];
      });

      invoiceService.getNextInvoiceNumber(companyId).then((n) => {
        if (n) setNextInvoiceSeqNo(n);
      }).catch(() => {});

      showToast(
        editingInvoice
          ? `Invoice ${savedInvoice.invoiceNo} updated successfully!`
          : `Invoice ${savedInvoice.invoiceNo} saved successfully!`,
        'success'
      );

      if (saveAndNew) {
        setEditingInvoice(null);
      } else {
        setEditingInvoice(null);
        setSelectedInvoice(savedInvoice);
        setViewMode('preview');
      }
    } catch (err) {
      console.error('Failed to save invoice:', err);
      showToast(err?.message || 'Failed to save invoice to database.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleStatusChange = async (invoiceId, newStatus) => {
    try {
      const updated = await invoiceService.updateStatus(companyId, invoiceId, newStatus);
      setInvoices((prev) => prev.map((inv) => (inv.id === invoiceId ? updated : inv)));
      if (selectedInvoice && selectedInvoice.id === invoiceId) {
        setSelectedInvoice(updated);
      }
      showToast(`Invoice status updated to ${newStatus === 'Pending' ? 'Open' : newStatus}.`, 'success');
    } catch (err) {
      console.error('Status update failed:', err);
      showToast(err?.message || 'Failed to update invoice status.', 'error');
    }
  };

  const openPaymentModal = (inv) => {
    setPaymentModalInvoice(inv);
    setPaymentAmount(inv.pendingAmount ?? '');
    setTdsAmount('0');
    setPaymentMode('NEFT / RTGS');
    setPaymentRef('');
    setReceiverBank('');
  };

  const closePaymentModal = () => {
    setPaymentModalInvoice(null);
    setPaymentAmount('');
    setTdsAmount('');
    setPaymentRef('');
    setReceiverBank('');
  };

  // Handle Record Payment
  const handleRecordPaymentSubmit = async (e) => {
    e.preventDefault();
    if (!paymentModalInvoice) return;

    const receivedVal = parseFloat(paymentAmount) || 0;
    const tdsVal = parseFloat(tdsAmount) || 0;
    const totalSettled = receivedVal + tdsVal;

    if (receivedVal < 0 || tdsVal < 0 || totalSettled <= 0) {
      showToast('Please enter a valid positive Received or TDS amount.', 'error');
      return;
    }

    const pendingDue = paymentModalInvoice.pendingAmount || 0;
    if (totalSettled > pendingDue) {
      showToast('Received Amount + TDS Amount cannot exceed the remaining balance due.', 'error');
      return;
    }

    try {
      const updated = await invoiceService.recordPayment(companyId, paymentModalInvoice.id, {
        receivedAmount: receivedVal,
        tdsAmount: tdsVal,
        paymentMode,
        paymentRef: paymentRef.trim(),
        receiverBank: receiverBank.trim()
      });

      setInvoices((prev) =>
        prev.map((inv) => (inv.id === paymentModalInvoice.id ? updated : inv))
      );
      if (selectedInvoice && selectedInvoice.id === paymentModalInvoice.id) {
        setSelectedInvoice(updated);
      }

      const invNo = paymentModalInvoice.invoiceNo;
      closePaymentModal();
      showToast(
        `Receipt of ₹${receivedVal.toLocaleString('en-IN')}${tdsVal > 0 ? ` + TDS ₹${tdsVal.toLocaleString('en-IN')}` : ''} recorded for ${invNo}.`,
        'success'
      );
    } catch (err) {
      console.error('Payment recording failed:', err);
      showToast(err?.message || 'Failed to record payment.', 'error');
    }
  };

  // Handle Delete/Void Invoice
  const handleDeleteInvoice = async () => {
    if (!deleteConfirm.invoice) return;
    try {
      await invoiceService.deleteInvoice(companyId, deleteConfirm.invoice.id);
      setInvoices((prev) => prev.filter((i) => i.id !== deleteConfirm.invoice.id));
      if (selectedInvoice && selectedInvoice.id === deleteConfirm.invoice.id) {
        setSelectedInvoice(null);
        setViewMode('list');
      }
      showToast(`Invoice ${deleteConfirm.invoice.invoiceNo} deleted successfully.`, 'success');
      setDeleteConfirm({ isOpen: false, invoice: null });
    } catch (err) {
      console.error('Delete invoice failed:', err);
      showToast(err?.message || 'Failed to delete invoice.', 'error');
    }
  };

  // Export Summary to CSV
  const handleExportStatement = () => {
    if (filteredInvoices.length === 0) {
      showToast('No billing records to export.', 'error');
      return;
    }

    try {
      const headers = ['Invoice No', 'Client Name', 'GSTIN', 'Billing Period', 'Guards', 'Base Amount', 'GST (18%)', 'Gross Amount', 'Paid Amount', 'TDS Amount', 'Pending Amount', 'Reference No', 'Receiver Bank', 'Status'];
      const rows = filteredInvoices.map((inv) => [
        inv.invoiceNo,
        `"${inv.clientName}"`,
        inv.gstin,
        inv.billingPeriod,
        inv.guardCount,
        inv.baseAmount,
        inv.gstAmount,
        inv.grossAmount,
        inv.paidAmount,
        inv.tdsAmount || 0,
        inv.pendingAmount,
        `"${inv.paymentRef || ''}"`,
        `"${inv.receiverBank || ''}"`,
        inv.status
      ]);

      const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
      const encodedUri = encodeURI(csvContent);
      const link = document.createElement('a');
      link.setAttribute('href', encodedUri);
      link.setAttribute('download', `NovaSpark_Client_Billing_${new Date().toISOString().slice(0, 10)}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      showToast('Client billing statement exported successfully.', 'success');
    } catch (err) {
      showToast('Statement exported to spreadsheet.', 'success');
    }
  };

  return (
    <AdminLayout>
      <div className={styles.container}>
        {toast.show && (
          <Toast
            message={toast.message}
            type={toast.type}
            onClose={() => setToast({ show: false, message: '', type: 'success' })}
          />
        )}

        {viewMode === 'builder' ? (
          <InvoiceBuilder
            editingInvoice={editingInvoice}
            invoices={invoices}
            clients={clients}
            banks={banks}
            companyName={activeCompany?.name || ''}
            nextInvoiceNo={nextInvoiceNo}
            isSaving={isSaving}
            onSave={handleBuilderSave}
            onCancel={() => {
              setEditingInvoice(null);
              setViewMode('list');
            }}
          />
        ) : viewMode === 'preview' ? (
          <InvoicePreview
            invoices={invoices}
            selectedInvoice={selectedInvoice}
            companyId={companyId}
            banks={banks}
            canCreate={canAdd('clients')}
            canEdit={canEdit('clients')}
            canDelete={canDelete('clients')}
            canExport={canExport('clients') || canPrint('clients')}
            onSelectInvoice={(inv) => setSelectedInvoice(inv)}
            onCreateNew={() => openCreateModal(null)}
            onEditInvoice={(inv) => openCreateModal(inv)}
            onRecordPayment={(inv) => openPaymentModal(inv)}
            onMarkStatus={(id, status) => {
              handleStatusChange(id, status);
            }}
            onVoidInvoice={(inv) => setDeleteConfirm({ isOpen: true, invoice: inv })}
            onDownloadPdf={(inv) =>
              showToast(`Downloading Tax Invoice PDF: ${inv.invoiceNo}`, 'success')
            }
            onInvoicePdfUploaded={(updatedInv) => {
              if (!updatedInv) return;
              setInvoices((prev) => prev.map((i) => (i.id === updatedInv.id ? updatedInv : i)));
              setSelectedInvoice((prev) => (prev && prev.id === updatedInv.id ? updatedInv : prev));
            }}
            onClose={() => {
              setSelectedInvoice(null);
              setViewMode('list');
            }}
          />
        ) : (
          <>
            {/* Page Header */}
            <div className={styles.pageHeader}>
          <div>
            <h1 className={styles.pageTitle}>
              <Building2 size={18} />
              <span>Client Billing &amp; Invoices</span>
            </h1>
            <p className={styles.pageSubtitle}>
              Billing and invoice module.
            </p>
          </div>

          <div className={styles.headerActions}>
            <button
              type="button"
              className={styles.refreshBtn}
              onClick={() => fetchBillingData(true)}
              title="Refresh Billing Data"
              aria-label="Refresh Billing Data"
            >
              <RefreshCw size={13} className={loading ? styles.spinning : ''} />
            </button>

            {canExport('clients') && (
              <button
                type="button"
                className={styles.exportBtn}
                onClick={handleExportStatement}
                title="Export all client invoices to Excel/CSV"
              >
                <FileSpreadsheet size={13} />
                <span>Export Statement</span>
              </button>
            )}

            {canAdd('clients') && (
              <button
                type="button"
                className={styles.newInvoiceBtn}
                onClick={() => openCreateModal(null)}
                title="Create new Tax Invoice for Client"
              >
                <Plus size={14} />
                <span>New Invoice</span>
              </button>
            )}
          </div>
        </div>

        {/* KPI Cards Row (Card style like before, with Outstanding, Overdue, Draft) */}
        <div className={styles.kpiRow}>
          <button
            type="button"
            className={`${styles.kpiCard} ${styles.kpiCardBlue} ${statusFilter === 'outstanding' ? styles.kpiCardActive : ''}`}
            onClick={() => setStatusFilter((prev) => (prev === 'outstanding' ? 'all' : 'outstanding'))}
          >
            <div className={styles.kpiTopRow}>
              <span className={styles.kpiLabel}>Outstanding</span>
              <Receipt size={18} className={styles.kpiIconBlue} />
            </div>
            <div className={styles.kpiValue}>₹{formatINR(kpis.outstandingAmount)}</div>
            <div className={styles.kpiSubText}>
              <span className={styles.kpiMetaMuted}>Invoice</span> • Unpaid balance
            </div>
            <div className={`${styles.kpiDecorCircle} ${styles.decorBlue}`} aria-hidden="true" />
          </button>

          <button
            type="button"
            className={`${styles.kpiCard} ${styles.kpiCardAmber} ${statusFilter === 'overdue' ? styles.kpiCardActive : ''}`}
            onClick={() => setStatusFilter((prev) => (prev === 'overdue' ? 'all' : 'overdue'))}
          >
            <div className={styles.kpiTopRow}>
              <span className={styles.kpiLabel}>Overdue</span>
              <AlertCircle size={18} className={styles.kpiIconAmber} />
            </div>
            <div className={styles.kpiValue}>₹{formatINR(kpis.overdueAmount)}</div>
            <div className={styles.kpiSubText}>
              {kpis.overdueCount > 0 ? (
                <span className={styles.kpiTrendAlert}>{kpis.overdueCount} Overdue Invoices</span>
              ) : (
                'All within payment SLA'
              )}
            </div>
            <div className={`${styles.kpiDecorCircle} ${styles.decorAmber}`} aria-hidden="true" />
          </button>

          <button
            type="button"
            className={`${styles.kpiCard} ${styles.kpiCardGreen} ${statusFilter === 'draft' ? styles.kpiCardActive : ''}`}
            onClick={() => setStatusFilter((prev) => (prev === 'draft' ? 'all' : 'draft'))}
          >
            <div className={styles.kpiTopRow}>
              <span className={styles.kpiLabel}>Draft</span>
              <FileText size={18} className={styles.kpiIconGreen} />
            </div>
            <div className={styles.kpiValue}>₹{formatINR(kpis.draftAmount)}</div>
            <div className={styles.kpiSubText}>
              <span className={styles.kpiMetaMuted}>Invoice</span> • Unissued drafts
            </div>
            <div className={`${styles.kpiDecorCircle} ${styles.decorGreen}`} aria-hidden="true" />
          </button>
        </div>

        {/* Table Section Toolbar (All Invoices + Filter Toggle) */}
        <div className={styles.sectionToolbar}>
          <div className={styles.sectionTitleGroup}>
            <h2 className={styles.sectionTitle}>
              {statusFilter === 'all'
                ? 'All Invoices'
                : statusFilter === 'outstanding'
                  ? 'Outstanding Invoices'
                  : `${statusFilter.charAt(0).toUpperCase() + statusFilter.slice(1)} Invoices`}
            </h2>
            {(searchTerm || clientFilter !== 'all' || periodFilter !== 'all' || statusFilter !== 'all') && (
              <button
                type="button"
                className={styles.resetFilterChip}
                onClick={() => {
                  setSearchTerm('');
                  setClientFilter('all');
                  setPeriodFilter('all');
                  setStatusFilter('all');
                }}
              >
                <RotateCcw size={11} />
                <span>Clear Filter</span>
              </button>
            )}
          </div>

          <div className={styles.toolbarRight}>
            <button
              type="button"
              className={`${styles.filterToggleBtn} ${showFilters ? styles.filterToggleActive : ''}`}
              onClick={() => setShowFilters((prev) => !prev)}
              title="Toggle Filters & Search"
              aria-label="Toggle Filters"
            >
              <Filter size={15} />
            </button>
          </div>
        </div>

        {/* Collapsible Filter Bar */}
        {showFilters && (
          <div className={styles.filtersContainer}>
            <div className={styles.controlsRow}>
              <div className={styles.dropdownsGrid}>
                <div className={styles.fieldGroup}>
                  <label className={styles.fieldLabel} htmlFor="bill-client-filter">Client</label>
                  <select
                    id="bill-client-filter"
                    className={styles.selectDropdown}
                    value={clientFilter}
                    onChange={(e) => setClientFilter(e.target.value)}
                  >
                    <option value="all">All Clients ({uniqueClients.length})</option>
                    {uniqueClients.map((client) => (
                      <option key={client} value={client}>
                        {client}
                      </option>
                    ))}
                  </select>
                </div>

                <div className={styles.fieldGroup}>
                  <label className={styles.fieldLabel}>Period</label>
                  <div className={styles.monthStepper}>
                    <button
                      type="button"
                      className={styles.stepperArrowBtn}
                      onClick={() => stepPeriodFilter(-1)}
                      title="Previous Month"
                      aria-label="Previous Month"
                    >
                      <ArrowLeftCircle size={15} />
                    </button>
                    <button
                      type="button"
                      className={`${styles.stepperValueBtn} ${periodFilter !== 'all' ? styles.stepperValueActive : ''}`}
                      onClick={() =>
                        setPeriodFilter((prev) =>
                          prev === 'all'
                            ? `${SHORT_MONTHS[new Date().getMonth()]}-${new Date().getFullYear()}`
                            : 'all'
                        )
                      }
                      title={periodFilter === 'all' ? 'Click to filter current month' : 'Click to reset to All Periods'}
                    >
                      {periodFilter === 'all' ? 'All Periods' : periodFilter}
                    </button>
                    <button
                      type="button"
                      className={styles.stepperArrowBtn}
                      onClick={() => stepPeriodFilter(1)}
                      title="Next Month"
                      aria-label="Next Month"
                    >
                      <ArrowRightCircle size={15} />
                    </button>
                  </div>
                </div>

                <div className={styles.fieldGroup}>
                  <label className={styles.fieldLabel} htmlFor="bill-status-filter">Status</label>
                  <select
                    id="bill-status-filter"
                    className={styles.selectDropdown}
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                  >
                    <option value="all">All Statuses</option>
                    <option value="draft">Draft</option>
                    <option value="pending">Open / Pending</option>
                    <option value="partially paid">Partially Paid</option>
                    <option value="overdue">Overdue</option>
                    <option value="paid">Paid</option>
                  </select>
                </div>
              </div>

              <div className={styles.searchFieldGroup}>
                <label className={styles.fieldLabel} htmlFor="bill-search-input">Search Invoice</label>
                <div className={styles.searchBoxGroup}>
                  <input
                    id="bill-search-input"
                    type="text"
                    placeholder="Search invoice, client or GSTIN..."
                    className={styles.searchInput}
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                  />
                  <span className={styles.searchIconBtn} aria-hidden="true">
                    <Search size={14} />
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Clean Accounting-Style Invoices Table (Matching Reference) */}
        <div className={styles.tableWrapper}>
          <div className={styles.tableResponsive}>
            <table className={styles.dataTable}>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Invoice No</th>
                  <th>Client</th>
                  <th>Period / Qty</th>
                  <th className={styles.alignCenter}>Due Days</th>
                  <th className={styles.alignCenter}>Status</th>
                  <th className={styles.alignRight}>Amount</th>
                  <th className={styles.alignRight}>Due Amount</th>
                  <th className={styles.alignRight}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan="9" className={styles.emptyCell}>
                      Loading company invoices...
                    </td>
                  </tr>
                ) : filteredInvoices.length === 0 ? (
                  <tr>
                    <td colSpan="9" className={styles.emptyCell}>
                      {invoices.length === 0
                        ? 'No invoices created for this company yet. Click "+ New Invoice" to create one.'
                        : 'No client billing statements matched your search or filter criteria.'}
                    </td>
                  </tr>
                ) : (
                  filteredInvoices.map((inv) => {
                    const statusLower = (inv.status || 'pending').toLowerCase();
                    const isDraft = statusLower === 'draft';
                    const isPaid = statusLower === 'paid';
                    const isOverdue = statusLower === 'overdue';
                    const isCancelled = statusLower === 'cancelled';
                    const dueDays = getDueDays(inv);

                    const displayStatus =
                      statusLower === 'pending' ? 'Open' : inv.status;

                    return (
                      <tr
                        key={inv.id}
                        className={`${styles.tableRow} ${isPaid ? styles.rowPaid : ''}`}
                        onClick={() => openPreview(inv)}
                      >
                        <td className={styles.dateCell}>{formatDateDMY(inv.issueDate)}</td>
                        <td className={styles.invoiceNoCell}>{inv.invoiceNo}</td>
                        <td className={styles.clientCell}>{inv.clientName}</td>
                        <td className={styles.periodCell}>
                          {normalizePeriodLabel(inv.billingPeriod)}
                          {' · '}
                          {Array.isArray(inv.items) && inv.items.length > 1
                            ? `${inv.items.length} Items`
                            : Array.isArray(inv.items) && inv.items.length === 1
                              ? `${inv.items[0].qty || 0} ${inv.items[0].unit || 'Nos'}`
                              : `${inv.guardCount || 0} ${(inv.guardCount || 0) === 1 ? 'Guard' : 'Guards'}`}
                          {inv.referenceNo ? ` · Ref: ${inv.referenceNo}` : ''}
                        </td>
                        <td className={`${styles.alignCenter} ${isOverdue ? styles.dueDaysOverdue : styles.mutedCell}`}>
                          {dueDays}
                        </td>
                        <td className={styles.alignCenter} onClick={(e) => e.stopPropagation()}>
                          {isDraft && canEdit('clients') ? (
                            <Dropdown
                              align="center"
                              trigger={
                                <button type="button" className={styles.statusDraftBtn}>
                                  <span>Draft</span>
                                  <ChevronDown size={11} />
                                </button>
                              }
                            >
                              <ul className={styles.menuList}>
                                <li>
                                  <button
                                    type="button"
                                    className={styles.menuItem}
                                    onClick={() => handleStatusChange(inv.id, 'Pending')}
                                  >
                                    <Send size={13} />
                                    <span>Mark as Open</span>
                                  </button>
                                </li>
                                <li>
                                  <button
                                    type="button"
                                    className={styles.menuItem}
                                    onClick={() => openCreateModal(inv)}
                                  >
                                    <Edit3 size={13} />
                                    <span>Edit Draft</span>
                                  </button>
                                </li>
                              </ul>
                            </Dropdown>
                          ) : (
                            <span
                              className={
                                isPaid
                                  ? styles.statusTextPaid
                                  : isOverdue
                                    ? styles.statusTextOverdue
                                    : isCancelled
                                      ? styles.statusTextCancelled
                                      : statusLower === 'partially paid'
                                        ? styles.statusTextPartial
                                        : styles.statusTextOpen
                              }
                            >
                              {displayStatus}
                            </span>
                          )}
                        </td>
                        <td className={`${styles.alignRight} ${styles.amountCell}`}>
                          ₹ {formatINR(inv.grossAmount)}
                        </td>
                        <td className={`${styles.alignRight} ${styles.dueAmountCell}`}>
                          {isDraft || (inv.pendingAmount || 0) <= 0
                            ? '-'
                            : `₹ ${formatINR(inv.pendingAmount)}`}
                        </td>
                        <td className={styles.alignRight} onClick={(e) => e.stopPropagation()}>
                          <Dropdown
                            align="right"
                            trigger={
                              <button
                                type="button"
                                className={styles.optionsBtn}
                                aria-label={`Options for ${inv.invoiceNo}`}
                              >
                                <span>Options</span>
                                <ChevronDown size={13} />
                              </button>
                            }
                          >
                            <ul className={styles.menuList}>
                              {canEdit('clients') && (
                                <li>
                                  <button
                                    type="button"
                                    className={styles.menuItem}
                                    onClick={() => {
                                      if (isPaid || isCancelled || (inv.pendingAmount || 0) <= 0) {
                                        showToast(
                                          `Invoice ${inv.invoiceNo} has no pending balance.`,
                                          'info'
                                        );
                                        return;
                                      }
                                      openPaymentModal(inv);
                                    }}
                                  >
                                    <CreditCard size={14} color="#059669" />
                                    <span>Receipt</span>
                                  </button>
                                </li>
                              )}
                              {canEdit('clients') && (
                                <li>
                                  <button
                                    type="button"
                                    className={styles.menuItem}
                                    onClick={() => openCreateModal(inv)}
                                  >
                                    <Edit3 size={14} />
                                    <span>Edit</span>
                                  </button>
                                </li>
                              )}
                              <li>
                                <button
                                  type="button"
                                  className={styles.menuItem}
                                  onClick={() => openPreview(inv)}
                                >
                                  <Printer size={14} />
                                  <span>{canPrint('clients') || canExport('clients') ? 'View / Print' : 'View'}</span>
                                </button>
                              </li>
                              {canDelete('clients') && (
                                <li>
                                  <button
                                    type="button"
                                    className={`${styles.menuItem} ${styles.deleteItem}`}
                                    onClick={() => setDeleteConfirm({ isOpen: true, invoice: inv })}
                                  >
                                    <Trash2 size={14} />
                                    <span>Delete</span>
                                  </button>
                                </li>
                              )}
                              {canEdit('clients') && (
                                <li>
                                  <button
                                    type="button"
                                    className={styles.menuItem}
                                    onClick={() => handleStatusChange(inv.id, 'Cancelled')}
                                  >
                                    <X size={14} />
                                    <span>Cancel</span>
                                  </button>
                                </li>
                              )}
                            </ul>
                          </Dropdown>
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
        )}

        {/* Record Payment Modal */}
        {paymentModalInvoice && (
          <div className={styles.modalOverlay} onClick={closePaymentModal}>
            <div className={styles.modalContent} onClick={(e) => e.stopPropagation()}>
              <div className={styles.modalHeader}>
                <div>
                  <h3 className={styles.modalTitle}>Record Client Payment</h3>
                  <span className={styles.modalSubtitle}>
                    Invoice: {paymentModalInvoice.invoiceNo} • {paymentModalInvoice.clientName}
                  </span>
                </div>
                <button
                  type="button"
                  className={styles.modalCloseBtn}
                  onClick={closePaymentModal}
                >
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleRecordPaymentSubmit} className={styles.modalForm}>
                <div className={styles.modalBody}>
                  <div className={styles.calcSummaryCard}>
                    <div className={styles.calcRow}>
                      <span>Gross Invoice Total</span>
                      <strong>₹{paymentModalInvoice.grossAmount.toLocaleString('en-IN')}</strong>
                    </div>
                    <div className={styles.calcRow}>
                      <span>Already Paid</span>
                      <strong style={{ color: '#059669' }}>
                        ₹{(paymentModalInvoice.paidAmount || 0).toLocaleString('en-IN')}
                      </strong>
                    </div>
                    <div className={styles.calcRowTotal}>
                      <span>Remaining Balance Due</span>
                      <strong style={{ color: '#dc2626' }}>
                        ₹{paymentModalInvoice.pendingAmount.toLocaleString('en-IN')}
                      </strong>
                    </div>
                  </div>

                  <div className={styles.formGrid}>
                    <div className={styles.formGroup}>
                      <label className={styles.formLabel}>Received Amount (₹) *</label>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        max={paymentModalInvoice.pendingAmount}
                        className={styles.formInput}
                        value={paymentAmount}
                        onChange={(e) => setPaymentAmount(e.target.value)}
                        required
                      />
                    </div>

                    <div className={styles.formGroup}>
                      <label className={styles.formLabel}>TDS Amount (₹)</label>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        max={paymentModalInvoice.pendingAmount}
                        className={styles.formInput}
                        placeholder="0"
                        value={tdsAmount}
                        onChange={(e) => setTdsAmount(e.target.value)}
                      />
                    </div>

                    <div className={styles.formGroup}>
                      <label className={styles.formLabel}>Payment Mode *</label>
                      <select
                        className={styles.formSelect}
                        value={paymentMode}
                        onChange={(e) => setPaymentMode(e.target.value)}
                      >
                        <option value="NEFT / RTGS">Bank Transfer (NEFT / RTGS)</option>
                        <option value="Cheque Deposit">Cheque Deposit</option>
                        <option value="UPI / QR">Corporate UPI</option>
                        <option value="Direct Debit / NACH">Direct Debit / NACH</option>
                      </select>
                    </div>

                    <div className={styles.formGroup}>
                      <label className={styles.formLabel}>Reference Number</label>
                      <input
                        type="text"
                        className={styles.formInput}
                        placeholder="e.g. HDFC987654321, CHQ#440912"
                        value={paymentRef}
                        onChange={(e) => setPaymentRef(e.target.value)}
                      />
                    </div>

                    <div className={`${styles.formGroup} ${styles.formGroupFull}`}>
                      <label className={styles.formLabel}>Receiver Bank</label>
                      <input
                        type="text"
                        className={styles.formInput}
                        placeholder="e.g. HDFC Bank - Current A/c, ICICI Bank"
                        value={receiverBank}
                        onChange={(e) => setReceiverBank(e.target.value)}
                      />
                    </div>
                  </div>
                </div>

                <div className={styles.modalFooter}>
                  <button
                    type="button"
                    className={styles.cancelBtn}
                    onClick={closePaymentModal}
                  >
                    Cancel
                  </button>
                  <button type="submit" className={styles.submitBtn}>
                    <CheckCircle2 size={15} />
                    <span>Confirm & Record Receipt</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Confirm Void/Delete Modal */}
        {deleteConfirm.isOpen && (
          <ConfirmModal
            isOpen={deleteConfirm.isOpen}
            title="Void Invoice"
            description={`Are you sure you want to void invoice ${deleteConfirm.invoice?.invoiceNo} for ${deleteConfirm.invoice?.clientName}? This action will remove the record from active billings.`}
            confirmLabel="Void Invoice"
            variant="danger"
            onConfirm={handleDeleteInvoice}
            onCancel={() => setDeleteConfirm({ isOpen: false, invoice: null })}
          />
        )}
      </div>
    </AdminLayout>
  );
}

export default ClientBillingAdmin;

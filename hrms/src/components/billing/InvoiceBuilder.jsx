import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  HelpCircle,
  ChevronDown,
  Settings,
  GripVertical,
  Paperclip,
  Edit3,
  Plus,
  Trash2,
  X,
  Check,
  ArrowLeft,
  ArrowLeftCircle,
  ArrowRightCircle
} from 'lucide-react';
import styles from './InvoiceBuilder.module.css';
import {
  SERVICE_ITEM_PRESETS,
  BANK_ACCOUNTS,
  INDIAN_STATES,
  INVOICE_TYPES,
  PAYMENT_TERMS,
  TAX_OPTIONS,
  UNIT_OPTIONS,
  MONTHLY_PRORATA_UNITS,
  RATE_TIERS,
  computeLineAmounts,
  computeInvoiceTotals,
  normalizeInvoiceToItems,
  formatINR
} from './billingConstants';

const createEmptyRow = (idx = 1, defaultDays = 30) => ({
  id: `row-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
  description: '',
  sku: '',
  hsnSac: '',
  taxRate: 18,
  qty: '',
  unit: 'Nos',
  workedDays: defaultDays,
  monthDays: defaultDays,
  rate: '',
  discount: '',
  account: 'Manpower Services'
});

const SHORT_MONTHS = [
  'JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN',
  'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'
];

const formatPeriodLabel = (dateObj) => {
  const m = SHORT_MONTHS[dateObj.getMonth()];
  const y = dateObj.getFullYear();
  return `${m}-${y}`;
};

const parsePeriodToDate = (periodStr) => {
  if (!periodStr) return new Date();
  const parsed = new Date(periodStr.replace('-', ' '));
  if (!Number.isNaN(parsed.getTime())) {
    return new Date(parsed.getFullYear(), parsed.getMonth(), 1);
  }
  return new Date();
};

const shiftPeriod = (periodStr, deltaMonths) => {
  const base = parsePeriodToDate(periodStr);
  base.setMonth(base.getMonth() + deltaMonths);
  return formatPeriodLabel(base);
};

const getCalendarDaysForPeriod = (periodStr) => {
  const base = parsePeriodToDate(periodStr);
  return new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate();
};

const addDaysToISO = (isoDate, days) => {
  if (!isoDate || days === null || days === undefined) return isoDate;
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return isoDate;
  d.setDate(d.getDate() + Number(days));
  return d.toISOString().slice(0, 10);
};

function InvoiceBuilder({
  editingInvoice = null,
  invoices = [],
  clients = [],
  banks = [],
  companyName = '',
  nextInvoiceNo,
  isSaving = false,
  onSave,
  onCancel
}) {
  const todayISO = new Date().toISOString().slice(0, 10);

  const dynamicClients = useMemo(() => {
    return (clients || [])
      .filter((c) => c && c.name)
      .map((c) => ({
        id: c.clientId || c.id || c._id || '',
        name: c.name || '',
        gstin: c.gstin || '',
        placeOfSupply: c.placeOfSupply || '09 - Uttar Pradesh',
        billingAddress: c.billingAddress || c.address || '',
        shippingAddress: c.shippingAddress || c.address || '',
        phone: c.contactNumber || c.phone || '',
        email: c.email || ''
      }));
  }, [clients]);

  const dynamicBanks = useMemo(() => {
    if (Array.isArray(banks) && banks.length > 0) {
      return banks
        .filter((b) => !b.status || b.status.toLowerCase() === 'active')
        .map((b, idx) => ({
          id: b._id || b.id || `bank_${idx}`,
          label: b.bankName || b.name || `Bank ${idx + 1}`,
          accountNo: b.accountNumber || b.accountNo || '-',
          accountName: b.accountHolder || companyName || b.name || '',
          bankName: b.bankName || b.name || '',
          branch: b.branchName || b.branch || '-',
          ifsc: b.ifsc || b.ifscCode || '-'
        }));
    }
    return BANK_ACCOUNTS;
  }, [banks, companyName]);

  const initialClient = useMemo(() => {
    if (editingInvoice) {
      const matched = dynamicClients.find((c) => c.name === editingInvoice.clientName);
      return {
        clientId: editingInvoice.clientId || matched?.id || '',
        clientName: editingInvoice.clientName || '',
        gstin: editingInvoice.gstin || matched?.gstin || '',
        placeOfSupply:
          editingInvoice.placeOfSupply || matched?.placeOfSupply || '09 - Uttar Pradesh',
        billingAddress:
          editingInvoice.billingAddress ||
          editingInvoice.address ||
          matched?.billingAddress ||
          '',
        shippingAddress:
          editingInvoice.shippingAddress ||
          editingInvoice.address ||
          matched?.shippingAddress ||
          '',
        sameAsBilling:
          editingInvoice.sameAsBilling !== undefined ? editingInvoice.sameAsBilling : true
      };
    }
    return {
      clientId: '',
      clientName: '',
      gstin: '',
      placeOfSupply: '09 - Uttar Pradesh',
      billingAddress: '',
      shippingAddress: '',
      sameAsBilling: true
    };
  }, [editingInvoice, dynamicClients]);

  const [invoiceNo, setInvoiceNo] = useState(
    editingInvoice?.invoiceNo || nextInvoiceNo || 'INV-2026-1102'
  );
  const [invoiceDate, setInvoiceDate] = useState(editingInvoice?.issueDate || todayISO);
  const [paymentTerm, setPaymentTerm] = useState(editingInvoice?.paymentTerm || '15 Days');
  const [dueDate, setDueDate] = useState(
    editingInvoice?.dueDate || addDaysToISO(todayISO, 15)
  );
  const [referenceNo, setReferenceNo] = useState(editingInvoice?.referenceNo || '');
  const [invoiceType, setInvoiceType] = useState(editingInvoice?.invoiceType || 'Regular');
  const [billingPeriod, setBillingPeriod] = useState(() =>
    editingInvoice?.billingPeriod
      ? formatPeriodLabel(parsePeriodToDate(editingInvoice.billingPeriod))
      : formatPeriodLabel(new Date())
  );

  // Customer state
  const [customerSearch, setCustomerSearch] = useState(initialClient.clientName);
  const [isFilteringCustomer, setIsFilteringCustomer] = useState(false);
  const [showCustomerDropdown, setShowCustomerDropdown] = useState(false);
  const [clientData, setClientData] = useState(initialClient);
  const [isEditingCustomer, setIsEditingCustomer] = useState(false);
  const [isEditingBillingAddr, setIsEditingBillingAddr] = useState(false);
  const [isEditingShippingAddr, setIsEditingShippingAddr] = useState(false);

  // Table & item rows
  const [items, setItems] = useState(() => {
    const initialDays = getCalendarDaysForPeriod(
      editingInvoice?.billingPeriod
        ? formatPeriodLabel(parsePeriodToDate(editingInvoice.billingPeriod))
        : formatPeriodLabel(new Date())
    );
    if (editingInvoice) {
      const normalized = normalizeInvoiceToItems(editingInvoice);
      return normalized.length >= 3
        ? normalized
        : [
            ...normalized,
            ...Array.from({ length: 3 - normalized.length }, (_, i) =>
              createEmptyRow(i + 2, initialDays)
            )
          ];
    }
    return [
      createEmptyRow(1, initialDays),
      createEmptyRow(2, initialDays),
      createEmptyRow(3, initialDays)
    ];
  });

  const handleBillingPeriodStep = (delta) => {
    const nextPeriod = shiftPeriod(billingPeriod, delta);
    const prevDays = getCalendarDaysForPeriod(billingPeriod);
    const nextDays = getCalendarDaysForPeriod(nextPeriod);
    setBillingPeriod(nextPeriod);
    setItems((prev) =>
      prev.map((row) => {
        const curWorked = Number(row.workedDays ?? prevDays);
        const curMonth = Number(row.monthDays ?? prevDays);
        const wasFullMonth = curWorked === curMonth;
        return {
          ...row,
          monthDays: nextDays,
          workedDays: wasFullMonth ? nextDays : Math.min(curWorked, nextDays)
        };
      })
    );
  };

  const [rateTier, setRateTier] = useState(editingInvoice?.rateTier || 'baserate');
  const [discountType, setDiscountType] = useState(editingInvoice?.discountType || 'percent');
  const [taxMode, setTaxMode] = useState(editingInvoice?.taxMode || 'exclusive');
  const [reverseCharge, setReverseCharge] = useState(Boolean(editingInvoice?.reverseCharge));
  const [roundOff, setRoundOff] = useState(editingInvoice?.roundOff ?? 0);

  // Column visibility (Gear icon)
  const [visibleCols, setVisibleCols] = useState({
    sku: true,
    hsnSac: true,
    tax: true,
    units: true,
    days: true,
    discount: true
  });
  const [draftVisibleCols, setDraftVisibleCols] = useState(visibleCols);
  const [showColSettings, setShowColSettings] = useState(false);

  // Bottom fields
  const [notes, setNotes] = useState(
    editingInvoice?.notes || 'Thank you for your continued business.'
  );
  const [termsConditions, setTermsConditions] = useState(
    editingInvoice?.termsConditions ||
      'Payment due within agreed SLA terms. Please quote Invoice No on NEFT/RTGS.'
  );
  const [bankId, setBankId] = useState(
    editingInvoice?.bankId || (dynamicBanks[0]?.id || 'sbi')
  );
  const [attachments, setAttachments] = useState(editingInvoice?.attachments || []);

  const [showPosDropdown, setShowPosDropdown] = useState(false);

  const customerBoxRef = useRef(null);
  const posBoxRef = useRef(null);
  const colSettingsRef = useRef(null);
  const fileInputRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (customerBoxRef.current && !customerBoxRef.current.contains(e.target)) {
        setShowCustomerDropdown(false);
      }
      if (posBoxRef.current && !posBoxRef.current.contains(e.target)) {
        setShowPosDropdown(false);
      }
      if (colSettingsRef.current && !colSettingsRef.current.contains(e.target)) {
        setShowColSettings(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Outstanding balance per customer from existing invoices
  const customerBalances = useMemo(() => {
    const map = {};
    invoices.forEach((inv) => {
      if (inv.status !== 'Draft' && inv.status !== 'Paid') {
        map[inv.clientName] = (map[inv.clientName] || 0) + (inv.pendingAmount || 0);
      }
    });
    return map;
  }, [invoices]);

  const filteredClients = useMemo(() => {
    if (!isFilteringCustomer) return dynamicClients;
    const q = customerSearch.trim().toLowerCase();
    if (!q) return dynamicClients;
    return dynamicClients.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        String(c.id).toLowerCase().includes(q) ||
        String(c.gstin).toLowerCase().includes(q)
    );
  }, [dynamicClients, customerSearch, isFilteringCustomer]);

  const handleSelectCustomer = (client) => {
    setCustomerSearch(client.name);
    setIsFilteringCustomer(false);
    setClientData({
      clientId: client.id,
      clientName: client.name,
      gstin: client.gstin,
      placeOfSupply: client.placeOfSupply,
      billingAddress: client.billingAddress,
      shippingAddress: client.shippingAddress,
      sameAsBilling: true
    });
    setShowCustomerDropdown(false);
    setIsEditingCustomer(false);
  };

  const handlePaymentTermChange = (termLabel) => {
    setPaymentTerm(termLabel);
    const term = PAYMENT_TERMS.find((t) => t.label === termLabel);
    if (term && term.days !== null) {
      setDueDate(addDaysToISO(invoiceDate, term.days));
    }
  };

  const handleInvoiceDateChange = (newDate) => {
    setInvoiceDate(newDate);
    const term = PAYMENT_TERMS.find((t) => t.label === paymentTerm);
    if (term && term.days !== null) {
      setDueDate(addDaysToISO(newDate, term.days));
    }
  };

  const handleItemPresetSelect = (rowIndex, description) => {
    const preset = SERVICE_ITEM_PRESETS.find((p) => p.description === description);
    setItems((prev) =>
      prev.map((row, idx) => {
        if (idx !== rowIndex) return row;
        if (!preset) {
          return { ...row, description };
        }
        return {
          ...row,
          description: preset.description,
          sku: preset.sku,
          hsnSac: preset.hsnSac,
          taxRate: preset.taxRate,
          unit: preset.unit,
          account: preset.account,
          qty: row.qty || 1,
          rate: preset.rates[rateTier] ?? preset.rates.baserate
        };
      })
    );
  };

  const handleRateTierChange = (newTier) => {
    setRateTier(newTier);
    setItems((prev) =>
      prev.map((row) => {
        const preset = SERVICE_ITEM_PRESETS.find((p) => p.description === row.description);
        if (!preset) return row;
        return {
          ...row,
          rate: preset.rates[newTier] ?? row.rate
        };
      })
    );
  };

  const updateRowField = (rowIndex, field, value) => {
    setItems((prev) =>
      prev.map((row, idx) => (idx === rowIndex ? { ...row, [field]: value } : row))
    );
  };

  const moveRowUp = (idx) => {
    if (idx <= 0) return;
    setItems((prev) => {
      const next = [...prev];
      [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
      return next;
    });
  };

  const removeRow = (idx) => {
    setItems((prev) => {
      if (prev.length <= 1) return [createEmptyRow(1)];
      return prev.filter((_, i) => i !== idx);
    });
  };

  const validItems = useMemo(
    () =>
      items.filter(
        (r) =>
          (r.description && r.description.trim() !== '') ||
          (parseFloat(r.qty) > 0 && parseFloat(r.rate) > 0)
      ),
    [items]
  );

  const totals = useMemo(
    () =>
      computeInvoiceTotals({
        items: validItems,
        taxMode,
        discountType,
        placeOfSupply: clientData.placeOfSupply,
        roundOff,
        invoiceType
      }),
    [validItems, taxMode, discountType, clientData.placeOfSupply, roundOff, invoiceType]
  );

  const handleFileAttach = (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    const mapped = files.map((f) => ({
      name: f.name,
      size: `${Math.max(1, Math.round(f.size / 1024))} KB`,
      url: URL.createObjectURL(f),
      _pendingFile: f
    }));
    setAttachments((prev) => [...prev, ...mapped]);
    e.target.value = '';
  };

  const handleSubmit = (saveAndNew = false, asDraft = true) => {
    if (isSaving) return;
    if (!clientData.clientName.trim()) {
      alert('Please select or enter a Customer.');
      return;
    }
    if (validItems.length === 0) {
      alert('Please add at least one line item with quantity and rate.');
      return;
    }

    const guardCount = validItems.reduce((sum, r) => sum + (parseInt(r.qty, 10) || 0), 0);
    const firstRate = parseFloat(validItems[0]?.rate) || 0;
    const selectedBank = dynamicBanks.find((b) => b.id === bankId) || dynamicBanks[0] || BANK_ACCOUNTS[0];

    const payload = {
      id: editingInvoice?.id || undefined,
      invoiceNo,
      clientId: clientData.clientId || `CL-${Date.now().toString().slice(-4)}`,
      clientName: clientData.clientName,
      gstin: clientData.gstin,
      placeOfSupply: clientData.placeOfSupply,
      address: clientData.billingAddress,
      billingAddress: clientData.billingAddress,
      shippingAddress: clientData.sameAsBilling
        ? clientData.billingAddress
        : clientData.shippingAddress,
      sameAsBilling: clientData.sameAsBilling,
      billingPeriod,
      issueDate: invoiceDate,
      dueDate,
      paymentTerm,
      referenceNo,
      invoiceType,
      rateTier,
      discountType,
      taxMode,
      reverseCharge,
      roundOff: totals.roundOff,
      items: validItems,
      guardCount,
      ratePerGuard: firstRate,
      slaCharges: 0,
      baseAmount: Math.round(totals.subTotal),
      gstAmount: Math.round(totals.totalTax),
      cgstAmount: totals.cgst,
      sgstAmount: totals.sgst,
      igstAmount: totals.igst,
      isIntraState: totals.isIntraState,
      grossAmount: Math.round(totals.grandTotal),
      paidAmount: editingInvoice?.paidAmount || 0,
      pendingAmount: Math.max(
        0,
        Math.round(totals.grandTotal) - (editingInvoice?.paidAmount || 0)
      ),
      status: editingInvoice
        ? editingInvoice.status
        : asDraft
          ? 'Draft'
          : 'Pending',
      notes,
      termsConditions,
      bankId: selectedBank.id,
      bankName: selectedBank.label,
      bankDetails: selectedBank,
      attachments,
      paymentMode: editingInvoice?.paymentMode || (asDraft ? 'Draft - Not Issued' : 'Pending Client Settlement')
    };

    onSave(payload, { saveAndNew });

    if (saveAndNew) {
      const seq = Math.floor(1000 + Math.random() * 9000);
      setInvoiceNo(`INV-${new Date().getFullYear()}-${seq}`);
      setReferenceNo('');
      setItems([createEmptyRow(1), createEmptyRow(2), createEmptyRow(3)]);
      setRoundOff(0);
      setAttachments([]);
    }
  };

  const renderActionButtons = () => (
    <div className={styles.actionBtnGroup}>
      <button
        type="button"
        className={styles.saveNewBtn}
        disabled={isSaving}
        onClick={() => handleSubmit(true, false)}
      >
        {isSaving ? 'Saving...' : 'Save & New'}
      </button>
      <button
        type="button"
        className={styles.saveBtn}
        disabled={isSaving}
        onClick={() => handleSubmit(false, !editingInvoice)}
      >
        {isSaving ? 'Saving...' : 'Save'}
      </button>
    </div>
  );

  return (
    <div className={styles.builderContainer}>
      {/* Top Bar */}
      <div className={styles.topBar}>
        <h2 className={styles.builderTitle}>
          {editingInvoice ? `Edit Invoice: ${editingInvoice.invoiceNo}` : 'New Invoice Details'}
        </h2>
        <button type="button" className={styles.topBackBtn} onClick={onCancel}>
          <ArrowLeft size={14} />
          <span>Back</span>
        </button>
      </div>

      {/* Metadata Row */}
      <div className={styles.metaGrid}>
        <div className={styles.metaField}>
          <label className={styles.fieldLabel}>
            Invoice No <HelpCircle size={12} className={styles.helpIcon} />
          </label>
          <div className={styles.invoiceNoDisplay}>{invoiceNo}</div>
        </div>

        <div className={styles.metaField}>
          <label className={styles.fieldLabel} htmlFor="inv-date">
            Invoice Date <HelpCircle size={12} className={styles.helpIcon} />
          </label>
          <input
            id="inv-date"
            type="date"
            className={styles.controlInput}
            value={invoiceDate}
            onChange={(e) => handleInvoiceDateChange(e.target.value)}
          />
        </div>

        <div className={styles.metaField}>
          <label className={styles.fieldLabel}>
            Due Date <HelpCircle size={12} className={styles.helpIcon} />
          </label>
          <div className={styles.dueDateComposite}>
            <select
              className={styles.termSelect}
              value={paymentTerm}
              onChange={(e) => handlePaymentTermChange(e.target.value)}
              aria-label="Payment Terms"
            >
              {PAYMENT_TERMS.map((t) => (
                <option key={t.label} value={t.label}>
                  {t.label}
                </option>
              ))}
            </select>
            <input
              type="date"
              className={styles.dueDateInput}
              value={dueDate}
              onChange={(e) => {
                setDueDate(e.target.value);
                setPaymentTerm('Custom');
              }}
            />
          </div>
        </div>

        <div className={styles.metaField}>
          <label className={styles.fieldLabel} htmlFor="inv-ref">
            Reference # <HelpCircle size={12} className={styles.helpIcon} />
          </label>
          <input
            id="inv-ref"
            type="text"
            className={styles.controlInput}
            placeholder="PO / Order #"
            value={referenceNo}
            onChange={(e) => setReferenceNo(e.target.value)}
          />
        </div>

        <div className={styles.metaField}>
          <label className={styles.fieldLabel} htmlFor="inv-type">
            Types <HelpCircle size={12} className={styles.helpIcon} />
          </label>
          <select
            id="inv-type"
            className={styles.controlSelect}
            value={invoiceType}
            onChange={(e) => setInvoiceType(e.target.value)}
          >
            {INVOICE_TYPES.map((type) => (
              <option key={type} value={type}>
                {type}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Customer & Addresses Row */}
      <div className={styles.customerSection}>
        <div className={styles.customerLeft}>
          <div className={styles.customerLabelRow}>
            <label className={styles.customerLabel}>
              Customer <HelpCircle size={12} className={styles.helpIcon} />{' '}
              <span className={styles.reqStar}>*</span>
            </label>
            {clientData.clientName && (
              <button
                type="button"
                className={styles.inlineEditLink}
                onClick={() => setIsEditingCustomer((prev) => !prev)}
              >
                {isEditingCustomer ? 'Done' : 'Edit'}
              </button>
            )}
          </div>

          <div className={styles.customerDropdownWrap} ref={customerBoxRef}>
            <div className={styles.customerInputBox}>
              <input
                type="text"
                className={styles.customerInput}
                placeholder="Select or type customer name..."
                value={customerSearch}
                onFocus={() => {
                  setIsFilteringCustomer(false);
                  setShowCustomerDropdown(true);
                }}
                onChange={(e) => {
                  setCustomerSearch(e.target.value);
                  setIsFilteringCustomer(true);
                  setClientData((prev) => ({ ...prev, clientName: e.target.value }));
                  setShowCustomerDropdown(true);
                }}
              />
              <button
                type="button"
                className={styles.customerCaretBtn}
                onClick={() => {
                  setIsFilteringCustomer(false);
                  setShowCustomerDropdown((prev) => !prev);
                }}
                aria-label="Toggle customer list"
              >
                <ChevronDown size={14} />
              </button>
            </div>

            {showCustomerDropdown && (
              <div className={styles.customerMenu}>
                {filteredClients.length === 0 ? (
                  <div className={styles.customerEmpty}>
                    No preset match — custom customer &ldquo;{customerSearch}&rdquo; will be used.
                  </div>
                ) : (
                  filteredClients.map((c) => {
                    const bal = customerBalances[c.name] || 0;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        className={styles.customerOption}
                        onClick={() => handleSelectCustomer(c)}
                      >
                        <span className={styles.customerOptName}>{c.name}</span>
                        {bal > 0 && (
                          <span className={styles.customerOptBal}>₹ {formatINR(bal)}</span>
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </div>

          {/* GSTIN & Place of Supply (Shown when customer selected or editing) */}
          {(clientData.clientName || isEditingCustomer) && (
            <div className={styles.gstPosGrid}>
              <div className={styles.subField}>
                <label className={styles.subFieldLabel}>GSTIN</label>
                <input
                  type="text"
                  className={styles.controlInput}
                  value={clientData.gstin}
                  onChange={(e) =>
                    setClientData((prev) => ({ ...prev, gstin: e.target.value }))
                  }
                  placeholder="Client GSTIN"
                />
              </div>

              <div className={styles.subField}>
                <label className={styles.subFieldLabel}>Place of Supply</label>
                <div className={styles.posDropdownWrap} ref={posBoxRef}>
                  <button
                    type="button"
                    className={styles.posTriggerBtn}
                    onClick={() => setShowPosDropdown((prev) => !prev)}
                  >
                    <span className={styles.posTriggerText}>{clientData.placeOfSupply}</span>
                    <ChevronDown size={14} className={styles.posCaret} />
                  </button>

                  {showPosDropdown && (
                    <div className={styles.posMenu}>
                      {INDIAN_STATES.map((st) => (
                        <button
                          key={st}
                          type="button"
                          className={`${styles.posOption} ${
                            clientData.placeOfSupply === st ? styles.posOptionActive : ''
                          }`}
                          onClick={() => {
                            setClientData((prev) => ({ ...prev, placeOfSupply: st }));
                            setShowPosDropdown(false);
                          }}
                          title={st}
                        >
                          {st}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Billing & Shipping Addresses */}
        {clientData.clientName && (
          <div className={styles.addressesGrid}>
            <div className={styles.addressBox}>
              <div className={styles.addressHeader}>
                <span className={styles.addressTitle}>Consignee (Ship To)</span>
                <button
                  type="button"
                  className={styles.addrEditBtn}
                  onClick={() => setIsEditingBillingAddr((p) => !p)}
                  title="Edit Consignee (Ship To)"
                >
                  {isEditingBillingAddr ? <Check size={13} /> : <Edit3 size={13} />}
                </button>
              </div>
              {isEditingBillingAddr ? (
                <textarea
                  className={styles.addrTextarea}
                  rows={3}
                  value={clientData.billingAddress}
                  onChange={(e) =>
                    setClientData((prev) => ({
                      ...prev,
                      billingAddress: e.target.value,
                      shippingAddress: prev.sameAsBilling ? e.target.value : prev.shippingAddress
                    }))
                  }
                />
              ) : (
                <div className={styles.addressText}>
                  <strong>{clientData.clientName}</strong>
                  <p>{clientData.billingAddress || 'No billing address set'}</p>
                  <span>{clientData.placeOfSupply}</span>
                </div>
              )}
            </div>

            <div className={styles.addressBox}>
              <div className={styles.addressHeader}>
                <span className={styles.addressTitle}>Buyer (Bill-To)</span>
                <button
                  type="button"
                  className={styles.addrEditBtn}
                  onClick={() => setIsEditingShippingAddr((p) => !p)}
                  title="Edit Buyer (Bill-To)"
                >
                  {isEditingShippingAddr ? <Check size={13} /> : <Edit3 size={13} />}
                </button>
                <label className={styles.sameAsCheck}>
                  <input
                    type="checkbox"
                    checked={clientData.sameAsBilling}
                    onChange={(e) =>
                      setClientData((prev) => ({
                        ...prev,
                        sameAsBilling: e.target.checked,
                        shippingAddress: e.target.checked
                          ? prev.billingAddress
                          : prev.shippingAddress
                      }))
                    }
                  />
                  <span>Same as consignee</span>
                </label>
              </div>
              {isEditingShippingAddr && !clientData.sameAsBilling ? (
                <textarea
                  className={styles.addrTextarea}
                  rows={3}
                  value={clientData.shippingAddress}
                  onChange={(e) =>
                    setClientData((prev) => ({ ...prev, shippingAddress: e.target.value }))
                  }
                />
              ) : (
                <div className={styles.addressText}>
                  <strong>{clientData.clientName}</strong>
                  <p>
                    {(clientData.sameAsBilling
                      ? clientData.billingAddress
                      : clientData.shippingAddress) || 'No shipping address set'}
                  </p>
                  <span>{clientData.placeOfSupply}</span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Billing Period Month Stepper (Matching Reference: [<-] DEC-2026 [->]) */}
        <div className={styles.periodFieldWrap}>
          <label className={styles.subFieldLabel}>Billing Period</label>
          <div className={styles.monthStepper}>
            <button
              type="button"
              className={styles.stepperArrowBtn}
              onClick={() => handleBillingPeriodStep(-1)}
              title="Previous Month"
              aria-label="Previous Month"
            >
              <ArrowLeftCircle size={16} />
            </button>
            <span className={styles.stepperValue}>{billingPeriod}</span>
            <button
              type="button"
              className={styles.stepperArrowBtn}
              onClick={() => handleBillingPeriodStep(1)}
              title="Next Month"
              aria-label="Next Month"
            >
              <ArrowRightCircle size={16} />
            </button>
          </div>
        </div>
      </div>

      {/* Multi-Row Line Items Table */}
      <div className={styles.itemsSection}>
        <div className={styles.itemsTableScroll}>
          <table className={styles.itemsTable}>
            <thead>
              <tr>
                <th className={styles.thGrip} />
                <th className={styles.thDesc}>
                  Description <HelpCircle size={12} className={styles.helpIcon} />
                </th>
                {visibleCols.sku && (
                  <th className={styles.thSmall}>
                    SKU <HelpCircle size={12} className={styles.helpIcon} />
                  </th>
                )}
                {visibleCols.hsnSac && (
                  <th className={styles.thSmall}>
                    HSN / SAC <HelpCircle size={12} className={styles.helpIcon} />
                  </th>
                )}
                {visibleCols.tax && <th className={styles.thTax}>Tax</th>}
                <th className={styles.thQty}>Qty</th>
                {visibleCols.units && <th className={styles.thUnit}>Unit</th>}
                {visibleCols.days && (
                  <th className={styles.thDays}>
                    <div className={styles.thStacked}>
                      <span>Days</span>
                      <span className={styles.headerSubNote}>Worked / Month</span>
                    </div>
                  </th>
                )}
                <th className={styles.thRate}>
                  <div className={styles.thStacked}>
                    <span>Rate ₹</span>
                    <select
                      className={styles.headerMiniSelect}
                      value={rateTier}
                      onChange={(e) => handleRateTierChange(e.target.value)}
                    >
                      {RATE_TIERS.map((tier) => (
                        <option key={tier.key} value={tier.key}>
                          {tier.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </th>
                {visibleCols.discount && (
                  <th className={styles.thDiscount}>
                    <div className={styles.thStacked}>
                      <span>Discount</span>
                      <select
                        className={styles.headerBlueSelect}
                        value={discountType}
                        onChange={(e) => setDiscountType(e.target.value)}
                        aria-label="Discount Type"
                      >
                        <option value="percent">%</option>
                        <option value="flat">₹</option>
                      </select>
                    </div>
                  </th>
                )}
                <th className={styles.thAmount}>
                  <div className={styles.thStackedRight}>
                    <span>Amount</span>
                    <select
                      className={styles.headerBlueSelect}
                      value={taxMode}
                      onChange={(e) => setTaxMode(e.target.value)}
                    >
                      <option value="exclusive">Exclusive Tax</option>
                      <option value="inclusive">Inclusive Tax</option>
                    </select>
                  </div>
                </th>
                <th className={styles.thGear}>
                  <div className={styles.gearWrap} ref={colSettingsRef}>
                    <button
                      type="button"
                      className={styles.gearBtn}
                      onClick={() => {
                        setDraftVisibleCols(visibleCols);
                        setShowColSettings((p) => !p);
                      }}
                      title="Show / Hide Columns"
                    >
                      <Settings size={14} />
                    </button>

                    {showColSettings && (
                      <div className={styles.colSettingsMenu}>
                        {[
                          { key: 'sku', label: 'SKU' },
                          { key: 'hsnSac', label: 'HSN/SAC' },
                          { key: 'tax', label: 'Tax' },
                          { key: 'units', label: 'Units (Qty)' },
                          { key: 'days', label: 'Days (Pro-Rata)' },
                          { key: 'discount', label: 'Discount' }
                        ].map((col) => (
                          <label key={col.key} className={styles.colSettingItem}>
                            <input
                              type="checkbox"
                              checked={draftVisibleCols[col.key]}
                              onChange={(e) =>
                                setDraftVisibleCols((prev) => ({
                                  ...prev,
                                  [col.key]: e.target.checked
                                }))
                              }
                            />
                            <span>{col.label}</span>
                          </label>
                        ))}
                        <div className={styles.colSettingActions}>
                          <button
                            type="button"
                            className={styles.colApplyBtn}
                            onClick={() => {
                              setVisibleCols(draftVisibleCols);
                              setShowColSettings(false);
                            }}
                          >
                            Apply
                          </button>
                          <button
                            type="button"
                            className={styles.colCancelBtn}
                            onClick={() => setShowColSettings(false)}
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((row, idx) => {
                const { lineTotal } = computeLineAmounts(row, taxMode, discountType);
                return (
                  <tr key={row.id} className={styles.itemRow}>
                    <td className={styles.tdGrip}>
                      <button
                        type="button"
                        className={styles.gripBtn}
                        onClick={() => moveRowUp(idx)}
                        title="Move row up"
                      >
                        <GripVertical size={14} />
                      </button>
                    </td>
                    <td>
                      <div className={styles.descCellWrap}>
                        <input
                          type="text"
                          list={`service-presets-${idx}`}
                          className={styles.rowInput}
                          placeholder="Select or type item..."
                          value={row.description}
                          onChange={(e) => handleItemPresetSelect(idx, e.target.value)}
                        />
                        <datalist id={`service-presets-${idx}`}>
                          {SERVICE_ITEM_PRESETS.map((p) => (
                            <option key={p.id} value={p.description} />
                          ))}
                        </datalist>
                      </div>
                    </td>
                    {visibleCols.sku && (
                      <td>
                        <input
                          type="text"
                          className={styles.rowInput}
                          value={row.sku}
                          onChange={(e) => updateRowField(idx, 'sku', e.target.value)}
                          placeholder="SKU"
                        />
                      </td>
                    )}
                    {visibleCols.hsnSac && (
                      <td>
                        <input
                          type="text"
                          className={styles.rowInput}
                          value={row.hsnSac}
                          onChange={(e) => updateRowField(idx, 'hsnSac', e.target.value)}
                          placeholder="HSN / SAC"
                        />
                      </td>
                    )}
                    {visibleCols.tax && (
                      <td>
                        <select
                          className={styles.rowSelect}
                          value={row.taxRate}
                          onChange={(e) =>
                            updateRowField(idx, 'taxRate', parseFloat(e.target.value))
                          }
                        >
                          {TAX_OPTIONS.map((t) => (
                            <option key={t.rate} value={t.rate}>
                              {t.label}
                            </option>
                          ))}
                        </select>
                      </td>
                    )}
                    <td>
                      <input
                        type="number"
                        min="0"
                        className={`${styles.rowInput} ${styles.numInput}`}
                        value={row.qty}
                        onChange={(e) => updateRowField(idx, 'qty', e.target.value)}
                        placeholder="0"
                      />
                    </td>
                    {visibleCols.units && (
                      <td>
                        <select
                          className={styles.rowSelect}
                          value={row.unit}
                          onChange={(e) => updateRowField(idx, 'unit', e.target.value)}
                        >
                          {UNIT_OPTIONS.map((u) => (
                            <option key={u} value={u}>
                              {u}
                            </option>
                          ))}
                        </select>
                      </td>
                    )}
                    {visibleCols.days && (
                      <td>
                        {MONTHLY_PRORATA_UNITS.includes(row.unit || 'Nos') ? (
                          <div className={styles.daysPairGroup}>
                            <input
                              type="number"
                              min="0"
                              max={row.monthDays || 31}
                              className={styles.daysInput}
                              value={row.workedDays ?? 30}
                              onChange={(e) => updateRowField(idx, 'workedDays', e.target.value)}
                              title="Worked Days"
                            />
                            <span className={styles.daysSlash}>/</span>
                            <input
                              type="number"
                              min="1"
                              max="31"
                              className={styles.daysInput}
                              value={row.monthDays ?? 30}
                              onChange={(e) => updateRowField(idx, 'monthDays', e.target.value)}
                              title="Total Month Days"
                            />
                          </div>
                        ) : (
                          <div className={styles.daysDash}>-</div>
                        )}
                      </td>
                    )}
                    <td>
                      <input
                        type="number"
                        min="0"
                        className={`${styles.rowInput} ${styles.numInput}`}
                        value={row.rate}
                        onChange={(e) => updateRowField(idx, 'rate', e.target.value)}
                        placeholder="0.00"
                      />
                    </td>
                    {visibleCols.discount && (
                      <td>
                        <input
                          type="number"
                          min="0"
                          max={discountType === 'percent' ? 100 : undefined}
                          className={`${styles.rowInput} ${styles.numInput}`}
                          value={row.discount}
                          onChange={(e) => updateRowField(idx, 'discount', e.target.value)}
                          placeholder="0"
                        />
                      </td>
                    )}
                    <td className={styles.amountCell}>
                      {lineTotal > 0 ? `₹${formatINR(lineTotal)}` : ''}
                    </td>
                    <td className={styles.tdRemove}>
                      <button
                        type="button"
                        className={styles.removeRowBtn}
                        onClick={() => removeRow(idx)}
                        title="Remove row"
                      >
                        <Trash2 size={13} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Add Line + Totals Breakdown */}
        <div className={styles.tableFooterGrid}>
          <div className={styles.addRowWrap}>
            <button
              type="button"
              className={styles.addRowBtn}
              onClick={() =>
                setItems((prev) => [
                  ...prev,
                  createEmptyRow(prev.length + 1, getCalendarDaysForPeriod(billingPeriod))
                ])
              }
            >
              <Plus size={13} />
              <span>Add Item Row</span>
            </button>
          </div>

          <div className={styles.totalsBox}>
            <div className={styles.totalsRow}>
              <label className={styles.reverseChargeLabel}>
                <input
                  type="checkbox"
                  checked={reverseCharge}
                  onChange={(e) => setReverseCharge(e.target.checked)}
                />
                <span>Reverse Charge</span>
              </label>
              <span className={styles.totalsLabel}>Sub Total</span>
              <span className={styles.totalsVal}>₹{formatINR(totals.subTotal)}</span>
            </div>

            {totals.totalTax > 0 && totals.isIntraState && (() => {
              const halfPct =
                totals.subTotal > 0
                  ? Number(((totals.cgst / totals.subTotal) * 100).toFixed(2))
                  : 0;
              return (
                <>
                  <div className={styles.totalsRow}>
                    <span />
                    <span className={styles.totalsLabel}>CGST {halfPct}%</span>
                    <span className={styles.totalsVal}>₹{formatINR(totals.cgst)}</span>
                  </div>
                  <div className={styles.totalsRow}>
                    <span />
                    <span className={styles.totalsLabel}>SGST {halfPct}%</span>
                    <span className={styles.totalsVal}>₹{formatINR(totals.sgst)}</span>
                  </div>
                </>
              );
            })()}

            {totals.totalTax > 0 && !totals.isIntraState && (() => {
              const fullPct =
                totals.subTotal > 0
                  ? Number(((totals.igst / totals.subTotal) * 100).toFixed(2))
                  : 0;
              return (
                <div className={styles.totalsRow}>
                  <span />
                  <span className={styles.totalsLabel}>IGST {fullPct}%</span>
                  <span className={styles.totalsVal}>₹{formatINR(totals.igst)}</span>
                </div>
              );
            })()}

            <div className={styles.totalsRow}>
              <span />
              <span className={styles.totalsLabel}>Round Off</span>
              <input
                type="number"
                step="0.01"
                className={styles.roundOffInput}
                value={roundOff}
                onChange={(e) => setRoundOff(e.target.value)}
              />
            </div>

            <div className={`${styles.totalsRow} ${styles.grandTotalRow}`}>
              <span />
              <span className={styles.totalsLabel}>Total</span>
              <span className={styles.grandTotalVal}>₹{formatINR(totals.grandTotal)}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Section: Notes, Terms & Conditions, Bank, Attach File */}
      <div className={styles.bottomGrid}>
        <div className={styles.bottomField}>
          <label className={styles.fieldLabel}>
            Notes <HelpCircle size={12} className={styles.helpIcon} />
          </label>
          <textarea
            className={styles.bottomTextarea}
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>

        <div className={styles.bottomField}>
          <label className={styles.fieldLabel}>
            Terms &amp; Conditions <HelpCircle size={12} className={styles.helpIcon} />
          </label>
          <textarea
            className={styles.bottomTextarea}
            rows={2}
            value={termsConditions}
            onChange={(e) => setTermsConditions(e.target.value)}
          />
        </div>

        <div className={styles.bottomField}>
          <label className={styles.fieldLabel} htmlFor="inv-bank">
            Bank
          </label>
          <select
            id="inv-bank"
            className={styles.controlSelect}
            value={bankId}
            onChange={(e) => setBankId(e.target.value)}
          >
            {dynamicBanks.map((b) => (
              <option key={b.id} value={b.id}>
                {b.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Attach File & Bottom Action Bar */}
      <div className={styles.footerBar}>
        <div className={styles.attachWrap}>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            className={styles.hiddenFileInput}
            onChange={handleFileAttach}
          />
          <button
            type="button"
            className={styles.attachBtn}
            onClick={() => fileInputRef.current?.click()}
          >
            <Paperclip size={14} />
            <span>Attach File</span>
          </button>

          {attachments.length > 0 && (
            <div className={styles.attachedChips}>
              {attachments.map((file, i) => (
                <span key={`${file.name}-${i}`} className={styles.fileChip}>
                  <span>
                    {file.name} ({file.size})
                  </span>
                  <button
                    type="button"
                    className={styles.fileRemoveBtn}
                    onClick={() =>
                      setAttachments((prev) => prev.filter((_, idx) => idx !== i))
                    }
                  >
                    <X size={11} />
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>

        {renderActionButtons()}
      </div>
    </div>
  );
}

export default InvoiceBuilder;

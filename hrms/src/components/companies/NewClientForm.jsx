import React, { useState, useEffect, useRef } from 'react';
import { Layers, ChevronDown, Search, Check, X, Image, Save } from 'lucide-react';
import styles from '../employees/NewEmployeeForm.module.css';
import companyStyles from './CompanyForm.module.css';
import { useCompany } from '../../context/CompanyContext';
import clientService from '../../services/clientService';
import masterService from '../../services/masterService';
import storageService from '../../services/storageService';
import { INVOICE_TYPES, INDIAN_STATES } from '../billing/billingConstants';

const EMPTY_ADDRESS = {
  line1: '',
  line2: '',
  city: '',
  pincode: '',
  state: '09 - Uttar Pradesh',
  country: 'India'
};

const formatStructuredAddress = (addr) => {
  if (!addr) return '';
  const hasCoreDetails = Boolean(
    addr.line1?.trim() || addr.line2?.trim() || addr.city?.trim() || addr.pincode?.trim()
  );
  if (!hasCoreDetails) return '';
  const cityPin = [addr.city?.trim(), addr.pincode?.trim()].filter(Boolean).join(' - ');
  const stateName = (addr.state || '').replace(/^\d+\s*-\s*/, '').trim();
  return [addr.line1?.trim(), addr.line2?.trim(), cityPin, stateName, addr.country?.trim()]
    .filter(Boolean)
    .join(', ');
};

const FALLBACK_BUSINESS_TYPES = [
  { id: 'cs_1', name: 'Security Guard Services', status: 'active' },
  { id: 'cs_2', name: 'Security Supervisor Services', status: 'active' },
  { id: 'cs_3', name: 'Armed Security Services', status: 'active' },
  { id: 'cs_4', name: 'CCTV Surveillance & Monitoring', status: 'active' },
  { id: 'cs_5', name: 'Housekeeping Services', status: 'active' },
  { id: 'cs_6', name: 'Facility Management Services', status: 'active' },
  { id: 'cs_7', name: 'Bouncer & Event Security', status: 'active' },
  { id: 'cs_8', name: 'Driver & Transport Staff', status: 'active' }
];

function NewClientForm({ onSubmit, onClose, onSwitchToDetailed }) {
  const { activeCompany } = useCompany();
  const currentCompanyId = activeCompany?.companyId || activeCompany?.id;

  const [clientId, setClientId] = useState('CLI-001');
  const [name, setName] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [contactNumber, setContactNumber] = useState('');
  const [email, setEmail] = useState('');
  const [clientType, setClientType] = useState('Regular');
  const [gstin, setGstin] = useState('');
  const [panNumber, setPanNumber] = useState('');
  const [contractStartDate, setContractStartDate] = useState('');
  const [contractEndDate, setContractEndDate] = useState('');
  const [status, setStatus] = useState('active');
  const [logo, setLogo] = useState(null);
  const [documentFile, setDocumentFile] = useState(null);
  const [typeOfService, setTypeOfService] = useState([]);
  const [billTo, setBillTo] = useState({ ...EMPTY_ADDRESS });
  const [shipTo, setShipTo] = useState({ ...EMPTY_ADDRESS });
  const [sameAsBillTo, setSameAsBillTo] = useState(false);
  const [addressModalTarget, setAddressModalTarget] = useState(null); // 'billTo' | 'shipTo' | null
  const [draftAddress, setDraftAddress] = useState({ ...EMPTY_ADDRESS });

  const [availableServices, setAvailableServices] = useState(FALLBACK_BUSINESS_TYPES);
  const [isServiceDropdownOpen, setIsServiceDropdownOpen] = useState(false);
  const [serviceSearchTerm, setServiceSearchTerm] = useState('');
  const serviceDropdownRef = useRef(null);

  const [logoError, setLogoError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    let isMounted = true;
    if (currentCompanyId) {
      clientService
        .getNextClientId(currentCompanyId)
        .then((nextId) => {
          if (isMounted && nextId) setClientId(nextId);
        })
        .catch(() => {});
    }
    return () => {
      isMounted = false;
    };
  }, [currentCompanyId]);

  useEffect(() => {
    let isMounted = true;
    const loadServices = async () => {
      if (!currentCompanyId) return;
      try {
        const services = await masterService.getMasters('client-services', currentCompanyId, true);
        if (isMounted && Array.isArray(services) && services.length > 0) {
          setAvailableServices(services);
          return;
        }
      } catch (e) {}
      if (isMounted) {
        try {
          const cached = localStorage.getItem(`novaspark_client_services_${currentCompanyId}`);
          if (cached) {
            const parsed = JSON.parse(cached);
            if (Array.isArray(parsed) && parsed.length > 0) {
              setAvailableServices(parsed);
            }
          }
        } catch (e) {}
      }
    };
    loadServices();
    return () => {
      isMounted = false;
    };
  }, [currentCompanyId]);

  useEffect(() => {
    if (!isServiceDropdownOpen) return;
    const handleClickOutside = (e) => {
      if (serviceDropdownRef.current && !serviceDropdownRef.current.contains(e.target)) {
        setIsServiceDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isServiceDropdownOpen]);

  const handleLogoChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setLogoError('Please select an image file (PNG, JPG, SVG, WebP).');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setLogoError('Logo file size must be less than 5MB.');
      return;
    }
    setLogoError('');
    try {
      const compId = currentCompanyId || 'RRS8392014SEC';
      const uploaded = await storageService.uploadFile(file, 'images', compId);
      setLogo(uploaded.url);
    } catch {
      const reader = new FileReader();
      reader.onloadend = () => setLogo(reader.result);
      reader.readAsDataURL(file);
    }
  };

  const handleDocumentChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compId = currentCompanyId || 'RRS8392014SEC';
      const uploaded = await storageService.uploadFile(file, 'documents', compId);
      setDocumentFile({
        name: file.name,
        size: file.size,
        type: file.type,
        url: uploaded.url,
        data: uploaded.url,
        key: uploaded.key
      });
    } catch {
      const reader = new FileReader();
      reader.onloadend = () => {
        setDocumentFile({
          name: file.name,
          size: file.size,
          type: file.type,
          data: reader.result
        });
      };
      reader.readAsDataURL(file);
    }
  };

  const handleServiceToggle = (serviceName) => {
    setTypeOfService((prev) =>
      prev.includes(serviceName) ? prev.filter((s) => s !== serviceName) : [...prev, serviceName]
    );
  };

  const openAddressModal = (target) => {
    setAddressModalTarget(target);
    setDraftAddress(target === 'billTo' ? { ...billTo } : { ...shipTo });
  };

  const handleSaveAddressModal = () => {
    if (addressModalTarget === 'billTo') {
      const nextBill = { ...draftAddress };
      setBillTo(nextBill);
      if (sameAsBillTo) {
        setShipTo(nextBill);
      }
    } else if (addressModalTarget === 'shipTo') {
      setSameAsBillTo(false);
      setShipTo({ ...draftAddress });
    }
    setAddressModalTarget(null);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting || !name.trim()) return;

    const initials = name
      .trim()
      .split(' ')
      .slice(0, 2)
      .map((w) => w[0])
      .join('')
      .toUpperCase();

    const docPayload = documentFile
      ? documentFile.data || documentFile.name || null
      : null;

    const formattedBillTo = formatStructuredAddress(billTo);
    const formattedShipTo = formatStructuredAddress(sameAsBillTo ? billTo : shipTo);

    const payload = {
      clientId,
      name: name.trim(),
      contactPerson: contactPerson.trim(),
      contactNumber: contactNumber.trim(),
      email: email.trim(),
      clientType,
      gstin: gstin.trim().toUpperCase(),
      panNumber: panNumber.trim().toUpperCase(),
      contractStartDate,
      contractEndDate,
      status,
      logo: logo || null,
      document: docPayload,
      typeOfService: typeOfService.join(', '),
      servicesRequired: typeOfService,
      services: typeOfService,
      billingAddress: formattedBillTo,
      shippingAddress: formattedShipTo,
      billingAddressDetails: billTo,
      shippingAddressDetails: sameAsBillTo ? billTo : shipTo,
      address: formattedBillTo,
      initials
    };

    try {
      setIsSubmitting(true);
      await onSubmit(payload);
    } catch (err) {
      console.error('Error submitting new client form:', err);
    } finally {
      setIsSubmitting(false);
    }
  };

  const activeServicesList = availableServices.filter(
    (s) => !s.status || s.status.toLowerCase() === 'active'
  );
  const filteredServices = activeServicesList.filter((s) =>
    (s.name || s || '').toLowerCase().includes(serviceSearchTerm.trim().toLowerCase())
  );

  return (
    <div className={styles.container}>
      {/* Top Header */}
      <div className={styles.header}>
        <div className={styles.titleArea}>
          <h1 className={styles.title}>New Client</h1>
          <p className={styles.subtitle}>
            Add new client record by entering client details.
          </p>
        </div>

        <div className={styles.headerActions}>
          {onSwitchToDetailed && (
            <button
              type="button"
              className={styles.toggleDetailedBtn}
              onClick={onSwitchToDetailed}
              title="Open full sectioned client registration form"
            >
              <Layers size={14} />
              <span>Detailed Form</span>
            </button>
          )}
        </div>
      </div>

      {/* Main 2-Column Form Grid */}
      <form onSubmit={handleSubmit} className={styles.formGrid}>
        {/* LEFT COLUMN: Core Client Details */}
        <div className={styles.leftColumn}>
          {/* Row 1: Client Logo + Client Code */}
          <div className={styles.twoColRow} style={{ alignItems: 'start' }}>
            <div className={styles.fieldGroup} style={{ alignItems: 'flex-start' }}>
              <label className={styles.fieldLabel}>Client Logo</label>
              {logo ? (
                <div className={companyStyles.passportLogoPreview}>
                  <img
                    src={logo}
                    alt="Client Logo"
                    className={companyStyles.logoPreviewImage}
                  />
                  <button
                    type="button"
                    className={companyStyles.logoRemoveBtn}
                    onClick={() => setLogo(null)}
                    title="Remove Logo"
                    aria-label="Remove logo"
                  >
                    <X size={12} />
                  </button>
                </div>
              ) : (
                <label className={companyStyles.passportLogoPlaceholder}>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/jpg,image/svg+xml,image/webp"
                    className={companyStyles.hiddenFileInput}
                    onChange={handleLogoChange}
                  />
                  <Image size={24} color="#2563eb" />
                  <span>Choose Logo</span>
                </label>
              )}
              <span className={companyStyles.fileHint} style={{ lineHeight: '1.35' }}>
                PNG, JPG, SVG up to 3MB
              </span>
              {logoError && <span style={{ fontSize: '11.5px', color: '#dc2626' }}>{logoError}</span>}
            </div>

            <div className={styles.fieldGroup}>
              <label className={styles.fieldLabel}>Client Code</label>
              <input
                type="text"
                className={styles.inputField}
                style={{ backgroundColor: '#f1f5f9', fontWeight: 600, fontFamily: 'monospace' }}
                value={clientId}
                readOnly
              />
              <p className={styles.helperText}>Will be auto-generated</p>
            </div>
          </div>

          {/* Row 2: Client Name + Contact Person */}
          <div className={styles.twoColRow}>
            <div className={styles.fieldGroup}>
              <label className={styles.fieldLabel}>
                Client Name <span className={styles.required}>*</span>
              </label>
              <input
                type="text"
                className={styles.inputField}
                placeholder="Enter client name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>

            <div className={styles.fieldGroup}>
              <label className={styles.fieldLabel}>Contact Person</label>
              <input
                type="text"
                className={styles.inputField}
                placeholder="Enter contact person name"
                value={contactPerson}
                onChange={(e) => setContactPerson(e.target.value)}
              />
            </div>
          </div>

          {/* Row 3: Contact Number + Email */}
          <div className={styles.twoColRow}>
            <div className={styles.fieldGroup}>
              <label className={styles.fieldLabel}>Contact Number</label>
              <input
                type="text"
                className={styles.inputField}
                placeholder="Enter contact number"
                value={contactNumber}
                onChange={(e) => setContactNumber(e.target.value)}
              />
            </div>

            <div className={styles.fieldGroup}>
              <label className={styles.fieldLabel}>Email</label>
              <input
                type="email"
                className={styles.inputField}
                placeholder="e.g. contact@clientcompany.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
          </div>

          {/* Types of Business + Status */}
          <div className={styles.twoColRow}>
            <div className={styles.fieldGroup} ref={serviceDropdownRef}>
              <label className={styles.fieldLabel}>
                Types of Business
                {typeOfService.length > 0 && (
                  <span style={{ fontSize: '11px', color: '#2563eb', marginLeft: '6px' }}>
                    ({typeOfService.length} selected)
                  </span>
                )}
              </label>

              <div className={companyStyles.multiSelectContainer}>
                <div
                  tabIndex={0}
                  role="combobox"
                  aria-expanded={isServiceDropdownOpen}
                  className={`${companyStyles.multiSelectTrigger} ${isServiceDropdownOpen ? companyStyles.multiSelectTriggerOpen : ''}`}
                  onClick={() => setIsServiceDropdownOpen((prev) => !prev)}
                >
                  <div className={companyStyles.multiSelectValuesWrap}>
                    {typeOfService.length === 0 ? (
                      <span className={companyStyles.multiSelectPlaceholder}>
                        Select business types...
                      </span>
                    ) : (
                      <>
                        {typeOfService.slice(0, 2).map((srv) => (
                          <span key={srv} className={companyStyles.multiSelectTag} title={srv}>
                            <span>{srv}</span>
                            <button
                              type="button"
                              className={companyStyles.multiSelectTagRemove}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleServiceToggle(srv);
                              }}
                            >
                              <X size={10} />
                            </button>
                          </span>
                        ))}
                        {typeOfService.length > 2 && (
                          <span className={companyStyles.multiSelectMoreBadge}>
                            +{typeOfService.length - 2} more
                          </span>
                        )}
                      </>
                    )}
                  </div>
                  <ChevronDown size={15} />
                </div>

                {isServiceDropdownOpen && (
                  <div className={companyStyles.multiSelectDropdownMenu}>
                    <div className={companyStyles.dropdownSearchWrap}>
                      <Search size={14} color="#94a3b8" />
                      <input
                        type="text"
                        className={companyStyles.dropdownSearchInput}
                        placeholder="Filter business types..."
                        value={serviceSearchTerm}
                        onChange={(e) => setServiceSearchTerm(e.target.value)}
                        onClick={(e) => e.stopPropagation()}
                      />
                    </div>
                    <div className={companyStyles.dropdownList}>
                      {filteredServices.map((srv) => {
                        const srvName = srv.name || srv;
                        const checked = typeOfService.includes(srvName);
                        return (
                          <div
                            key={srv.id || srv._id || srvName}
                            className={`${companyStyles.dropdownOption} ${checked ? companyStyles.dropdownOptionSelected : ''}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleServiceToggle(srvName);
                            }}
                          >
                            <input
                              type="checkbox"
                              className={companyStyles.dropdownCheckbox}
                              checked={checked}
                              readOnly
                            />
                            <span className={companyStyles.dropdownOptionText}>{srvName}</span>
                            {checked && (
                              <Check size={14} color="#2563eb" style={{ marginLeft: 'auto' }} />
                            )}
                          </div>
                        );
                      })}
                    </div>
                    <div className={companyStyles.dropdownFooter}>
                      <button
                        type="button"
                        className={companyStyles.dropdownDoneBtn}
                        onClick={(e) => {
                          e.stopPropagation();
                          setIsServiceDropdownOpen(false);
                        }}
                      >
                        Done
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className={styles.fieldGroup}>
              <label className={styles.fieldLabel}>Status</label>
              <div className={styles.selectWrapper}>
                <select
                  className={styles.selectField}
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                >
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
                <ChevronDown size={14} className={styles.selectArrow} />
              </div>
            </div>
          </div>

          {/* Contract Start Date + Contract End Date */}
          <div className={styles.twoColRow}>
            <div className={styles.fieldGroup}>
              <label className={styles.fieldLabel}>Contract Start Date</label>
              <input
                type="date"
                className={styles.inputField}
                value={contractStartDate}
                onChange={(e) => setContractStartDate(e.target.value)}
              />
            </div>

            <div className={styles.fieldGroup}>
              <label className={styles.fieldLabel}>Contract End Date</label>
              <input
                type="date"
                className={styles.inputField}
                value={contractEndDate}
                onChange={(e) => setContractEndDate(e.target.value)}
              />
            </div>
          </div>

          {/* Action Buttons */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', paddingTop: '6px' }}>
            <button
              type="submit"
              disabled={isSubmitting}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                padding: '9px 20px',
                backgroundColor: '#2563eb',
                color: '#ffffff',
                border: 'none',
                borderRadius: '6px',
                fontSize: '13.5px',
                fontWeight: 600,
                cursor: isSubmitting ? 'not-allowed' : 'pointer',
                opacity: isSubmitting ? 0.7 : 1
              }}
            >
              <Save size={15} />
              <span>{isSubmitting ? 'Saving...' : 'Save Client'}</span>
            </button>

            {onClose && (
              <button
                type="button"
                onClick={onClose}
                disabled={isSubmitting}
                style={{
                  padding: '9px 18px',
                  backgroundColor: '#ffffff',
                  color: '#475569',
                  border: '1px solid #cbd5e1',
                  borderRadius: '6px',
                  fontSize: '13.5px',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                Cancel
              </button>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN: Optional Cards (Matching NewEmployeeForm) */}
        <div className={styles.rightCard}>
          {/* Tax & Documents Card */}
          <div className={styles.cardSection}>
            <div className={styles.cardSectionHeader}>
              <h3 className={styles.cardSectionTitle}>Tax &amp; Documents (Optional)</h3>
              <p className={styles.cardSectionDesc}>
                Select client type, GSTIN number, and upload agreement document.
              </p>
            </div>

            <div className={styles.dropdownGroup}>
              <label className={styles.dropdownLabel}>Types</label>
              <div className={styles.selectWrapper}>
                <select
                  className={styles.selectField}
                  value={clientType}
                  onChange={(e) => setClientType(e.target.value)}
                >
                  {INVOICE_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
                <ChevronDown size={14} className={styles.selectArrow} />
              </div>
            </div>

            <div className={styles.dropdownGroup}>
              <label className={styles.dropdownLabel}>GSTIN Number</label>
              <input
                type="text"
                className={styles.inputField}
                placeholder="e.g. 09ABCDE1234F1Z5"
                value={gstin}
                onChange={(e) => setGstin(e.target.value)}
              />
            </div>

            <div className={styles.dropdownGroup}>
              <label className={styles.dropdownLabel}>PAN Number</label>
              <input
                type="text"
                maxLength={10}
                className={styles.inputField}
                placeholder="e.g. ABCDE1234F"
                value={panNumber}
                onChange={(e) => setPanNumber(e.target.value)}
              />
            </div>

            <div className={styles.dropdownGroup}>
              <label className={styles.dropdownLabel}>Upload Document</label>
              <input
                type="file"
                className={companyStyles.fileInput}
                accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
                onChange={handleDocumentChange}
              />
              {documentFile && (
                <span className={companyStyles.fileName}>{documentFile.name}</span>
              )}
            </div>
          </div>

          {/* Address Card (Bill To & Ship To) */}
          <div className={styles.cardSection}>
            <div className={styles.cardSectionHeader}>
              <h3 className={styles.cardSectionTitle}>Address</h3>
              <p className={styles.cardSectionDesc}>
                Add Bill To and Ship To addresses for this client.
              </p>
            </div>

            {/* Bill To Field */}
            <div className={styles.dropdownGroup}>
              <label className={styles.dropdownLabel}>Bill To</label>
              <textarea
                rows="2"
                readOnly
                className={companyStyles.textarea}
                style={{ backgroundColor: '#f8fafc', cursor: 'pointer' }}
                placeholder="Click to add Bill To address"
                value={formatStructuredAddress(billTo)}
                onClick={() => openAddressModal('billTo')}
              />
            </div>

            {/* Ship To Field */}
            <div className={styles.dropdownGroup}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                <label className={styles.dropdownLabel}>Ship To</label>
                <label
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    fontSize: '11.5px',
                    color: '#475569',
                    cursor: 'pointer'
                  }}
                >
                  <input
                    type="checkbox"
                    checked={sameAsBillTo}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setSameAsBillTo(checked);
                      if (checked) {
                        setShipTo({ ...billTo });
                      }
                    }}
                  />
                  <span>Same as Bill To</span>
                </label>
              </div>
              <textarea
                rows="2"
                readOnly
                className={companyStyles.textarea}
                style={{ backgroundColor: '#f8fafc', cursor: sameAsBillTo ? 'default' : 'pointer' }}
                placeholder="Click to add Ship To address"
                value={formatStructuredAddress(sameAsBillTo ? billTo : shipTo)}
                onClick={() => {
                  if (!sameAsBillTo) openAddressModal('shipTo');
                }}
              />
            </div>
          </div>
        </div>
      </form>

      {/* Add / Edit Address Modal */}
      {addressModalTarget && (
        <div
          className={companyStyles.overlay}
          onClick={() => setAddressModalTarget(null)}
        >
          <div
            style={{
              background: '#ffffff',
              borderRadius: '12px',
              width: '92%',
              maxWidth: '520px',
              boxShadow: '0 20px 25px -5px rgba(15, 23, 42, 0.15), 0 8px 10px -6px rgba(15, 23, 42, 0.1)',
              overflow: 'hidden',
              border: '1px solid #e2e8f0'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'flex-end',
                alignItems: 'center',
                padding: '12px 16px 0'
              }}
            >
              <button
                type="button"
                className={companyStyles.closeBtn}
                onClick={() => setAddressModalTarget(null)}
                aria-label="Close address modal"
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ padding: '8px 22px 20px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '115px 1fr', alignItems: 'center', gap: '10px' }}>
                <label className={styles.dropdownLabel}>Address Line 1</label>
                <input
                  type="text"
                  className={styles.inputField}
                  placeholder="Street, building, area"
                  value={draftAddress.line1}
                  onChange={(e) => setDraftAddress((prev) => ({ ...prev, line1: e.target.value }))}
                  autoFocus
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '115px 1fr', alignItems: 'center', gap: '10px' }}>
                <label className={styles.dropdownLabel}>Address Line 2</label>
                <input
                  type="text"
                  className={styles.inputField}
                  placeholder="Landmark, locality"
                  value={draftAddress.line2}
                  onChange={(e) => setDraftAddress((prev) => ({ ...prev, line2: e.target.value }))}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '115px 1fr 120px', alignItems: 'center', gap: '10px' }}>
                <label className={styles.dropdownLabel}>City &amp; Pincode</label>
                <input
                  type="text"
                  className={styles.inputField}
                  placeholder="Enter City"
                  value={draftAddress.city}
                  onChange={(e) => setDraftAddress((prev) => ({ ...prev, city: e.target.value }))}
                />
                <input
                  type="text"
                  className={styles.inputField}
                  placeholder="Enter Pincode"
                  maxLength={10}
                  value={draftAddress.pincode}
                  onChange={(e) => setDraftAddress((prev) => ({ ...prev, pincode: e.target.value }))}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '115px 1fr', alignItems: 'center', gap: '10px' }}>
                <label className={styles.dropdownLabel}>State</label>
                <div className={styles.selectWrapper}>
                  <select
                    className={styles.selectField}
                    value={draftAddress.state}
                    onChange={(e) => setDraftAddress((prev) => ({ ...prev, state: e.target.value }))}
                  >
                    {INDIAN_STATES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                  <ChevronDown size={14} className={styles.selectArrow} />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '115px 1fr', alignItems: 'center', gap: '10px' }}>
                <label className={styles.dropdownLabel}>Country</label>
                <input
                  type="text"
                  className={styles.inputField}
                  placeholder="Country"
                  value={draftAddress.country}
                  onChange={(e) => setDraftAddress((prev) => ({ ...prev, country: e.target.value }))}
                />
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                justifyContent: 'flex-end',
                alignItems: 'center',
                gap: '10px',
                padding: '12px 22px',
                borderTop: '1px solid #e2e8f0',
                backgroundColor: '#f8fafc'
              }}
            >
              <button
                type="button"
                className={companyStyles.cancelBtn}
                onClick={() => setAddressModalTarget(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className={companyStyles.submitBtn}
                onClick={handleSaveAddressModal}
              >
                Save Address
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default NewClientForm;

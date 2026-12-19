import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { X, Loader2, ChevronLeft, ChevronRight, Image, ChevronDown, Search, Check, Save, Users, CreditCard, Key, Eye, EyeOff, Sparkles, Copy, Mail, Send, ShieldCheck, Lock, AlertCircle } from 'lucide-react';
import { useCompany } from '../../context/CompanyContext';
import { usePermissions } from '../../context/PermissionContext';
import authService from '../../services/authService';
import clientService from '../../services/clientService';
import employeeService from '../../services/employeeService';
import masterService from '../../services/masterService';
import storageService from '../../services/storageService';
import styles from './CompanyForm.module.css';
import credStyles from './ClientCredentialsModal.module.css';
import ClientSummaryStep from './ClientSummaryStep';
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

/**
 * CompanyForm component
 * Supports both full-page mode (isPageMode=true) and modal dialog mode.
 */
function CompanyForm({
  isOpen,
  isPageMode = false,
  onClose,
  onSubmit,
  onBackToQuick,
  company = null, // if present, we are in EDIT mode
  hasPrevClient = false,
  hasNextClient = false,
  onPrevClient,
  onNextClient
}) {
  const navigate = useNavigate();
  const { activeCompany } = useCompany();
  const { canAdd, canEdit } = usePermissions();
  const allowSaveClient = company ? canEdit('clients') : canAdd('clients');
  const currentCompanyId = activeCompany?.companyId || activeCompany?.id;
  const [autoClientId, setAutoClientId] = useState('CLI-001');
  const [availableServices, setAvailableServices] = useState([]);
  const [activeNavBtn, setActiveNavBtn] = useState(null);
  const shouldShow = isPageMode || isOpen;

  // Multi-select dropdown state
  const serviceDropdownRef = useRef(null);
  const [isServiceDropdownOpen, setIsServiceDropdownOpen] = useState(false);
  const [serviceSearchTerm, setServiceSearchTerm] = useState('');

  const [formData, setFormData] = useState({
    clientId: '',
    name: '',
    logo: null,
    gstin: '',
    panNumber: '',
    clientType: 'Regular',
    contactPerson: '',
    contactNumber: '',
    email: '',
    password: '',
    enablePortalAccess: true,
    recipientEmail: '',
    contractStartDate: '',
    contractEndDate: '',
    status: 'active',
    address: '',
    billingAddress: '',
    shippingAddress: '',
    typeOfService: [],
    document: null,
    overtimeType: '',
    overtimeBasis: '',
    compliance: {
      pf: null,
      esi: null,
      lwf: null,
      tds: null,
    }
  });

  const [errors, setErrors] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [activeSection, setActiveSection] = useState('section-summary');
  const [billTo, setBillTo] = useState({ ...EMPTY_ADDRESS });
  const [shipTo, setShipTo] = useState({ ...EMPTY_ADDRESS });
  const [sameAsBillTo, setSameAsBillTo] = useState(false);
  const [addressModalTarget, setAddressModalTarget] = useState(null); // 'billTo' | 'shipTo' | null
  const [draftAddress, setDraftAddress] = useState({ ...EMPTY_ADDRESS });
  const [assignedEmployees, setAssignedEmployees] = useState([]);
  const [loadingEmployees, setLoadingEmployees] = useState(false);
  const [clientInvoices, setClientInvoices] = useState([]);
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [copiedLoginId, setCopiedLoginId] = useState(false);
  const [isSendingLoginEmail, setIsSendingLoginEmail] = useState(false);
  const [loginStatusMsg, setLoginStatusMsg] = useState({ text: '', type: '' });

  useEffect(() => {
    let isMounted = true;
    if (!company && shouldShow && currentCompanyId) {
      clientService.getNextClientId(currentCompanyId)
        .then((nextId) => {
          if (isMounted && nextId) {
            setAutoClientId(nextId);
            setFormData((prev) => ({ ...prev, clientId: nextId }));
          }
        })
        .catch(() => {});
    }
    return () => { isMounted = false; };
  }, [company, shouldShow, currentCompanyId]);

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
      } catch (e) {
        console.error('Failed to load client services in form:', e);
      }
      if (isMounted) {
        try {
          const cached = localStorage.getItem(`novaspark_client_services_${currentCompanyId}`);
          if (cached) {
            const parsed = JSON.parse(cached);
            if (Array.isArray(parsed) && parsed.length > 0) {
              setAvailableServices(parsed);
              return;
            }
          }
        } catch (e) {}
        setAvailableServices([
          { id: 'cs_1', name: 'Security Guard Services', status: 'active' },
          { id: 'cs_2', name: 'Security Supervisor Services', status: 'active' },
          { id: 'cs_3', name: 'Armed Security Services', status: 'active' },
          { id: 'cs_4', name: 'CCTV Surveillance & Monitoring', status: 'active' },
          { id: 'cs_5', name: 'Housekeeping Services', status: 'active' },
          { id: 'cs_6', name: 'Facility Management Services', status: 'active' },
          { id: 'cs_7', name: 'Bouncer & Event Security', status: 'active' },
          { id: 'cs_8', name: 'Driver & Transport Staff', status: 'active' }
        ]);
      }
    };

    loadServices();

    const handleServicesUpdated = () => {
      loadServices();
    };

    window.addEventListener('client-services-updated', handleServicesUpdated);
    window.addEventListener('masters-updated', handleServicesUpdated);
    return () => {
      isMounted = false;
      window.removeEventListener('client-services-updated', handleServicesUpdated);
      window.removeEventListener('masters-updated', handleServicesUpdated);
    };
  }, [currentCompanyId]);

  useEffect(() => {
    if (company) {
      const parseServices = (val) => {
        if (!val) return [];
        if (Array.isArray(val)) return val;
        if (typeof val === 'string') {
          return val.split(',').map((s) => s.trim()).filter(Boolean);
        }
        return [];
      };

      setFormData({
        clientId: company.clientId || 'CLI-001',
        name: company.name || '',
        logo: company.logo || null,
        gstin: company.gstin || '',
        panNumber: company.panNumber || company.pan || '',
        clientType: company.clientType || company.invoiceType || 'Regular',
        contactPerson: company.contactPerson || '',
        contactNumber: company.contactNumber || '',
        email: company.email || '',
        password: company.savedPassword || company.password || '',
        enablePortalAccess: company.enablePortalAccess !== false && company.enablePortalAccess !== 'false',
        recipientEmail: (company.email || company.authorizedSignatoryEmail || company.contactPersonEmail || '').trim(),
        contractStartDate: company.contractStartDate || '',
        contractEndDate: company.contractEndDate || '',
        status: company.status || 'active',
        address: company.address || '',
        billingAddress: company.billingAddress || company.address || '',
        shippingAddress: company.shippingAddress || company.address || '',
        typeOfService: parseServices(company.typeOfService || company.servicesRequired || company.services),
        document: company.document || null,
        overtimeType: company.overtimeType || company.compliance?.overtimeType || '',
        overtimeBasis: company.overtimeBasis || company.compliance?.overtimeBasis || '',
        compliance: {
          pf: company.compliance?.pf ?? null,
          esi: company.compliance?.esi ?? null,
          lwf: company.compliance?.lwf ?? null,
          tds: company.compliance?.tds ?? null,
        }
      });
      const nextBill = company.billingAddressDetails
        ? { ...EMPTY_ADDRESS, ...company.billingAddressDetails }
        : { ...EMPTY_ADDRESS, line1: company.billingAddress || company.address || '' };
      const nextShip = company.shippingAddressDetails
        ? { ...EMPTY_ADDRESS, ...company.shippingAddressDetails }
        : { ...EMPTY_ADDRESS, line1: company.shippingAddress || company.address || '' };
      setBillTo(nextBill);
      setShipTo(nextShip);
      setSameAsBillTo(false);
    } else {
      setFormData({
        clientId: autoClientId,
        name: '',
        logo: null,
        gstin: '',
        panNumber: '',
        clientType: 'Regular',
        contactPerson: '',
        contactNumber: '',
        email: '',
        password: '',
        enablePortalAccess: true,
        recipientEmail: '',
        contractStartDate: '',
        contractEndDate: '',
        status: 'active',
        address: '',
        billingAddress: '',
        shippingAddress: '',
        typeOfService: [],
        document: null,
        overtimeType: '',
        overtimeBasis: '',
        compliance: {
          pf: null,
          esi: null,
          lwf: null,
          tds: null,
        }
      });
      setBillTo({ ...EMPTY_ADDRESS });
      setShipTo({ ...EMPTY_ADDRESS });
      setSameAsBillTo(false);
    }
    setErrors({});
  }, [company, shouldShow, autoClientId]);

  // Load assigned employees & billing records when editing a client in page mode
  useEffect(() => {
    if (!isPageMode || !company || !currentCompanyId) {
      setAssignedEmployees([]);
      setClientInvoices([]);
      return;
    }

    let isMounted = true;
    const targetClientId = company.id || company.clientId || company._id;
    setLoadingEmployees(true);
    employeeService
      .getEmployees(currentCompanyId, { clientId: targetClientId, minimal: true })
      .then((list) => {
        if (!isMounted || !Array.isArray(list)) return;
        const filtered = list.filter((e) =>
          e && (
            e.companyId === company.id ||
            e.companyId === company.clientId ||
            e.companyId === company._id ||
            e.clientId === company.id ||
            e.clientId === company.clientId ||
            e.clientId === company._id ||
            (e.clientName && company.name && e.clientName.toLowerCase() === company.name.toLowerCase()) ||
            (e.companyName && company.name && e.companyName.toLowerCase() === company.name.toLowerCase())
          )
        );
        setAssignedEmployees(filtered);
      })
      .catch(() => {
        if (isMounted) setAssignedEmployees([]);
      })
      .finally(() => {
        if (isMounted) setLoadingEmployees(false);
      });

    try {
      const savedInvoices = localStorage.getItem('novaspark_admin_client_invoices_v1');
      if (savedInvoices) {
        const parsed = JSON.parse(savedInvoices);
        if (Array.isArray(parsed)) {
          const matched = parsed.filter((inv) =>
            inv && (
              (inv.clientId && company.clientId && inv.clientId === company.clientId) ||
              (inv.clientName && company.name && inv.clientName.toLowerCase() === company.name.toLowerCase())
            )
          );
          setClientInvoices(matched);
        }
      }
    } catch {
      setClientInvoices([]);
    }

    return () => {
      isMounted = false;
    };
  }, [isPageMode, company, currentCompanyId]);

  // Click outside to close dropdown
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

  // Escape key closes modal (only when modal mode)
  useEffect(() => {
    if (!isOpen || isPageMode) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isPageMode, onClose]);

  if (!shouldShow) return null;

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (errors[name]) {
      setErrors((prev) => ({ ...prev, [name]: '' }));
    }
  };

  const handleFileChange = async (e) => {
    const file = e.target.files[0];
    if (file) {
      try {
        const compId = currentCompanyId || 'RRS8392014SEC';
        const uploaded = await storageService.uploadFile(file, 'documents', compId);
        setFormData((prev) => ({
          ...prev,
          document: {
            name: file.name,
            size: file.size,
            type: file.type,
            url: uploaded.url,
            data: uploaded.url,
            key: uploaded.key
          }
        }));
      } catch (err) {
        console.warn('R2 file upload failed, fallback:', err);
        const reader = new FileReader();
        reader.onloadend = () => {
          setFormData((prev) => ({
            ...prev,
            document: {
              name: file.name,
              size: file.size,
              type: file.type,
              data: reader.result
            }
          }));
        };
        reader.readAsDataURL(file);
      }
      if (errors.document) {
        setErrors((prev) => ({ ...prev, document: '' }));
      }
    }
  };

  const handleLogoChange = async (e) => {
    const file = e.target.files?.[0];
    if (file) {
      if (!file.type.startsWith('image/')) {
        setErrors((prev) => ({ ...prev, logo: 'Please select an image file (PNG, JPG, SVG, WebP).' }));
        return;
      }
      if (file.size > 5 * 1024 * 1024) {
        setErrors((prev) => ({ ...prev, logo: 'Logo file size must be less than 5MB.' }));
        return;
      }
      try {
        const compId = currentCompanyId || 'RRS8392014SEC';
        const uploaded = await storageService.uploadFile(file, 'images', compId);
        setFormData((prev) => ({ ...prev, logo: uploaded.url }));
      } catch (err) {
        console.warn('R2 logo upload failed, fallback:', err);
        const reader = new FileReader();
        reader.onloadend = () => {
          setFormData((prev) => ({ ...prev, logo: reader.result }));
        };
        reader.readAsDataURL(file);
      }
      if (errors.logo) {
        setErrors((prev) => ({ ...prev, logo: '' }));
      }
    }
  };

  const handleRemoveLogo = () => {
    setFormData((prev) => ({ ...prev, logo: null }));
  };

  const handleServiceToggle = (serviceName) => {
    setFormData((prev) => {
      const current = Array.isArray(prev.typeOfService)
        ? prev.typeOfService
        : (prev.typeOfService ? [prev.typeOfService] : []);
      const exists = current.includes(serviceName);
      const next = exists
        ? current.filter((s) => s !== serviceName)
        : [...current, serviceName];
      return { ...prev, typeOfService: next };
    });
    if (errors.typeOfService) {
      setErrors((prev) => ({ ...prev, typeOfService: '' }));
    }
  };

  const handleSelectAllServices = () => {
    const allNames = availableServices
      .filter((s) => !s.status || s.status.toLowerCase() === 'active')
      .map((s) => s.name || s);
    setFormData((prev) => ({ ...prev, typeOfService: allNames }));
    if (errors.typeOfService) {
      setErrors((prev) => ({ ...prev, typeOfService: '' }));
    }
  };

  const handleClearAllServices = () => {
    setFormData((prev) => ({ ...prev, typeOfService: [] }));
  };

  const handleRemoveSingleService = (e, serviceName) => {
    e.stopPropagation();
    handleServiceToggle(serviceName);
  };

  const handleTriggerClear = (e) => {
    e.stopPropagation();
    handleClearAllServices();
  };

  const openAddressModal = (target) => {
    setAddressModalTarget(target);
    setDraftAddress(target === 'billTo' ? { ...billTo } : { ...shipTo });
  };

  const handleSaveAddressModal = () => {
    if (addressModalTarget === 'billTo') {
      const nextBill = { ...draftAddress };
      const formatted = formatStructuredAddress(nextBill);
      setBillTo(nextBill);
      setFormData((prev) => ({
        ...prev,
        billingAddress: formatted,
        address: formatted,
        ...(sameAsBillTo ? { shippingAddress: formatted } : {})
      }));
      if (sameAsBillTo) setShipTo(nextBill);
    } else if (addressModalTarget === 'shipTo') {
      const nextShip = { ...draftAddress };
      const formatted = formatStructuredAddress(nextShip);
      setSameAsBillTo(false);
      setShipTo(nextShip);
      setFormData((prev) => ({
        ...prev,
        shippingAddress: formatted
      }));
    }
    setAddressModalTarget(null);
  };

  const handleSubmit = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (isSubmitting) return;

    const initials = formData.name
      .split(' ')
      .slice(0, 2)
      .map((word) => word[0])
      .join('')
      .toUpperCase();

    let docPayload = null;
    if (formData.document) {
      if (typeof formData.document === 'string') {
        docPayload = formData.document;
      } else if (typeof formData.document === 'object') {
        docPayload = formData.document.data || formData.document.name || null;
      }
    }

    const serviceArray = Array.isArray(formData.typeOfService)
      ? formData.typeOfService
      : (formData.typeOfService ? [formData.typeOfService] : []);
    const typeOfServiceStr = serviceArray.join(', ');

    const formattedBill = (formData.billingAddress || formatStructuredAddress(billTo) || formData.address || '').trim();
    const formattedShip = (formData.shippingAddress || formatStructuredAddress(sameAsBillTo ? billTo : shipTo) || '').trim();

    const dataToSubmit = {
      ...formData,
      address: formattedBill,
      billingAddress: formattedBill,
      shippingAddress: formattedShip,
      billingAddressDetails: billTo,
      shippingAddressDetails: sameAsBillTo ? billTo : shipTo,
      clientId: formData.clientId || (company ? company.clientId : autoClientId),
      document: docPayload,
      typeOfService: typeOfServiceStr,
      servicesRequired: serviceArray,
      services: serviceArray,
      logo: formData.logo || null,
      initials,
      email: (formData.email || formData.recipientEmail || '').trim(),
      gstin: (formData.gstin || '').trim().toUpperCase(),
      panNumber: (formData.panNumber || '').trim().toUpperCase(),
      ...(formData.password ? { password: formData.password } : {}),
      enablePortalAccess: Boolean(formData.enablePortalAccess)
    };

    try {
      setIsSubmitting(true);
      await onSubmit(dataToSubmit);
    } catch (err) {
      console.error('Error saving client:', err);
    } finally {
      setIsSubmitting(false);
    }
  };

  const renderBasicDetailsFields = () => {
    const selectedServices = Array.isArray(formData.typeOfService)
      ? formData.typeOfService
      : (formData.typeOfService ? [formData.typeOfService] : []);

    const activeServicesList = availableServices.filter(
      (s) => !s.status || s.status.toLowerCase() === 'active'
    );

    const filteredServices = activeServicesList.filter((service) => {
      const name = (service.name || service || '').toLowerCase();
      return name.includes((serviceSearchTerm || '').toLowerCase().trim());
    });

    return (
      <>
        {/* Row 1 Col 1: Client Logo (Passport Preview) */}
        <div className={styles.formGroup}>
          <label className={styles.label}>Client Logo</label>
          <div className={styles.logoUploadRow}>
            {formData.logo ? (
              <div className={styles.passportLogoPreview}>
                <img
                  src={formData.logo}
                  alt="Client Logo"
                  className={styles.logoPreviewImage}
                />
                <button
                  type="button"
                  className={styles.logoRemoveBtn}
                  onClick={handleRemoveLogo}
                  title="Remove Logo"
                  aria-label="Remove logo"
                >
                  <X size={12} />
                </button>
              </div>
            ) : (
              <label className={styles.logoUploadBox}>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/jpg,image/svg+xml,image/webp"
                  className={styles.hiddenFileInput}
                  onChange={handleLogoChange}
                />
                <Image size={15} color="#2563eb" />
                <span>Choose Logo</span>
              </label>
            )}
            <span className={styles.fileHint}>Passport preview (PNG, JPG, SVG up to 3MB)</span>
          </div>
          {errors.logo && <span className={styles.errorText}>{errors.logo}</span>}
        </div>

        {/* Row 1 Col 2: Client Code */}
        <div className={styles.formGroup}>
          <label htmlFor="clientId" className={styles.label}>
            Client Code
          </label>
          <input
            id="clientId"
            name="clientId"
            type="text"
            className={styles.input}
            style={{ backgroundColor: 'var(--surface-alt, #f8fafc)', fontWeight: 600, fontFamily: 'monospace', letterSpacing: '0.5px' }}
            value={formData.clientId || autoClientId}
            readOnly
          />
          <span style={{ fontSize: '11px', color: 'var(--text-muted, #64748b)', marginTop: '2px', display: 'block' }}>
            Auto-generated unique ID for this company profile.
          </span>
        </div>

        {/* Row 1 Col 3: Client Name */}
        <div className={styles.formGroup}>
          <label htmlFor="name" className={styles.label}>
            Client Name
          </label>
          <input
            id="name"
            name="name"
            type="text"
            className={`${styles.input} ${errors.name ? styles.inputError : ''}`}
            placeholder="Enter client name"
            value={formData.name || ''}
            onChange={handleChange}
          />
          {errors.name && <span className={styles.errorText}>{errors.name}</span>}
        </div>

        {/* Row 2 Col 1: Contact Person */}
        <div className={styles.formGroup}>
          <label htmlFor="contactPerson" className={styles.label}>Contact Person</label>
          <input
            id="contactPerson"
            name="contactPerson"
            type="text"
            className={styles.input}
            placeholder="Enter contact person name"
            value={formData.contactPerson || ''}
            onChange={handleChange}
          />
        </div>

        {/* Row 2 Col 2: Contact Number */}
        <div className={styles.formGroup}>
          <label htmlFor="contactNumber" className={styles.label}>Contact Number</label>
          <input
            id="contactNumber"
            name="contactNumber"
            type="text"
            className={styles.input}
            placeholder="Enter contact number"
            value={formData.contactNumber || ''}
            onChange={handleChange}
          />
        </div>

        {/* Row 2 Col 3: Types */}
        <div className={styles.formGroup}>
          <label htmlFor="clientType" className={styles.label}>Types</label>
          <div className={styles.selectWrapper}>
            <select
              id="clientType"
              name="clientType"
              className={styles.select}
              value={formData.clientType || 'Regular'}
              onChange={handleChange}
            >
              {INVOICE_TYPES.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Row 3 Col 1: GSTIN Number */}
        <div className={styles.formGroup}>
          <label htmlFor="gstin" className={styles.label}>GSTIN Number</label>
          <input
            id="gstin"
            name="gstin"
            type="text"
            className={`${styles.input} ${errors.gstin ? styles.inputError : ''}`}
            placeholder="Enter GSTIN (e.g. 09ABCDE1234F1Z5)"
            value={formData.gstin || ''}
            onChange={handleChange}
          />
          {errors.gstin && <span className={styles.errorText}>{errors.gstin}</span>}
        </div>

        {/* Row 3 Col 2: Types of Business (Multi-Select Dropdown) */}
        <div className={styles.formGroup} ref={serviceDropdownRef}>
          <label htmlFor="typeOfServiceTrigger" className={styles.label}>
            Types of Business
            {selectedServices.length > 0 && (
              <span style={{ fontSize: '11px', color: 'var(--primary, #2563eb)', marginLeft: '6px', fontWeight: 600 }}>
                ({selectedServices.length} selected)
              </span>
            )}
          </label>
          
          <div className={styles.multiSelectContainer}>
            <div
              id="typeOfServiceTrigger"
              tabIndex={0}
              role="combobox"
              aria-expanded={isServiceDropdownOpen}
              aria-haspopup="listbox"
              className={`${styles.multiSelectTrigger} ${isServiceDropdownOpen ? styles.multiSelectTriggerOpen : ''}`}
              onClick={() => setIsServiceDropdownOpen((prev) => !prev)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setIsServiceDropdownOpen((prev) => !prev);
                }
              }}
            >
              <div className={styles.multiSelectValuesWrap}>
                {selectedServices.length === 0 ? (
                  <span className={styles.multiSelectPlaceholder}>Select service types...</span>
                ) : (
                  <>
                    {selectedServices.slice(0, 2).map((srv) => (
                      <span key={srv} className={styles.multiSelectTag} title={srv}>
                        <span>{srv}</span>
                        <button
                          type="button"
                          className={styles.multiSelectTagRemove}
                          onClick={(e) => handleRemoveSingleService(e, srv)}
                          aria-label={`Remove ${srv}`}
                        >
                          <X size={10} />
                        </button>
                      </span>
                    ))}
                    {selectedServices.length > 2 && (
                      <span className={styles.multiSelectMoreBadge}>
                        +{selectedServices.length - 2} more
                      </span>
                    )}
                  </>
                )}
              </div>

              <div className={styles.multiSelectActionsRight}>
                {selectedServices.length > 0 && (
                  <button
                    type="button"
                    className={styles.multiSelectClearBtn}
                    onClick={handleTriggerClear}
                    title="Clear all selected"
                    aria-label="Clear all services"
                  >
                    <X size={13} />
                  </button>
                )}
                <ChevronDown
                  size={16}
                  className={isServiceDropdownOpen ? styles.chevronRotated : styles.chevron}
                />
              </div>
            </div>

            {/* Dropdown Menu Popover */}
            {isServiceDropdownOpen && (
              <div className={styles.multiSelectDropdownMenu}>
                {/* Filter Search Input */}
                <div className={styles.dropdownSearchWrap}>
                  <Search size={14} color="#94a3b8" />
                  <input
                    type="text"
                    className={styles.dropdownSearchInput}
                    placeholder="Filter services..."
                    value={serviceSearchTerm}
                    onChange={(e) => setServiceSearchTerm(e.target.value)}
                    autoFocus
                    onClick={(e) => e.stopPropagation()}
                  />
                  {serviceSearchTerm && (
                    <button
                      type="button"
                      className={styles.clearSearchBtn}
                      onClick={(e) => {
                        e.stopPropagation();
                        setServiceSearchTerm('');
                      }}
                      title="Clear filter"
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>

                {/* Control Bar: Count + Select/Clear All */}
                <div className={styles.dropdownControlBar}>
                  <span className={styles.dropdownSelectedCount}>
                    {selectedServices.length} of {activeServicesList.length} selected
                  </span>
                  <div className={styles.dropdownControlActions}>
                    <button
                      type="button"
                      className={styles.dropdownQuickBtn}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleSelectAllServices();
                      }}
                    >
                      Select All
                    </button>
                    <span style={{ color: '#cbd5e1' }}>•</span>
                    <button
                      type="button"
                      className={styles.dropdownQuickBtn}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleClearAllServices();
                      }}
                    >
                      Clear All
                    </button>
                  </div>
                </div>

                {/* Scrollable Checkbox List */}
                <div className={styles.dropdownList}>
                  {filteredServices.length === 0 ? (
                    <div className={styles.noServicesFound}>
                      No services found matching "{serviceSearchTerm}"
                    </div>
                  ) : (
                    filteredServices.map((service) => {
                      const serviceName = service.name || service;
                      const isChecked = selectedServices.includes(serviceName);
                      return (
                        <div
                          key={service.id || service._id || serviceName}
                          className={`${styles.dropdownOption} ${isChecked ? styles.dropdownOptionSelected : ''}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleServiceToggle(serviceName);
                          }}
                        >
                          <input
                            type="checkbox"
                            className={styles.dropdownCheckbox}
                            checked={isChecked}
                            onChange={() => {}}
                            onClick={(e) => e.stopPropagation()}
                            onChangeCapture={() => handleServiceToggle(serviceName)}
                          />
                          <span className={styles.dropdownOptionText}>{serviceName}</span>
                          {isChecked && (
                            <Check size={14} color="#2563eb" style={{ marginLeft: 'auto', flexShrink: 0 }} />
                          )}
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Dropdown Footer with Done button */}
                <div className={styles.dropdownFooter}>
                  <button
                    type="button"
                    className={styles.dropdownDoneBtn}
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
          {errors.typeOfService && (
            <span className={styles.errorText}>{errors.typeOfService}</span>
          )}
        </div>

        {/* Row 3 Col 3: Contract Start Date */}
        <div className={styles.formGroup}>
          <label htmlFor="contractStartDate" className={styles.label}>
            Contract Start Date
          </label>
          <input
            id="contractStartDate"
            name="contractStartDate"
            type="date"
            className={`${styles.input} ${errors.contractStartDate ? styles.inputError : ''}`}
            value={formData.contractStartDate || ''}
            onChange={handleChange}
          />
          {errors.contractStartDate && (
            <span className={styles.errorText}>{errors.contractStartDate}</span>
          )}
        </div>

        {/* Row 4 Col 1: Contract End Date */}
        <div className={styles.formGroup}>
          <label htmlFor="contractEndDate" className={styles.label}>
            Contract End Date
          </label>
          <input
            id="contractEndDate"
            name="contractEndDate"
            type="date"
            className={`${styles.input} ${errors.contractEndDate ? styles.inputError : ''}`}
            value={formData.contractEndDate || ''}
            onChange={handleChange}
          />
          {errors.contractEndDate && (
            <span className={styles.errorText}>{errors.contractEndDate}</span>
          )}
        </div>

        {/* Row 4 Col 2: Upload Document */}
        <div className={styles.formGroup}>
          <label htmlFor="document" className={styles.label}>
            Upload Document
          </label>
          <input
            id="document"
            name="document"
            type="file"
            className={styles.fileInput}
            accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
            onChange={handleFileChange}
          />
          {formData.document && (
            <span className={styles.fileName}>{formData.document.name}</span>
          )}
          {errors.document && <span className={styles.errorText}>{errors.document}</span>}
        </div>

        {/* Row 4 Col 3: Status */}
        <div className={styles.formGroup}>
          <label htmlFor="status" className={styles.label}>Status</label>
          <div className={styles.selectWrapper}>
            <select
              id="status"
              name="status"
              className={styles.select}
              value={formData.status || 'active'}
              onChange={handleChange}
            >
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </div>
        </div>
      </>
    );
  };

  const renderComplianceFields = () => (
    <>
      {/* PF */}
      <div className={styles.complianceItem}>
        <div className={styles.complianceLabel}>PF (Provident Fund)</div>
        <div className={styles.checkboxRow}>
          <label className={styles.checkboxOption}>
            <input
              type="checkbox"
              name="pf-yes"
              className={styles.checkbox}
              checked={formData.compliance?.pf === true}
              onChange={(e) => {
                if (e.target.checked) {
                  setFormData(prev => ({
                    ...prev,
                    compliance: { ...(prev.compliance || {}), pf: true }
                  }));
                }
              }}
            />
            <span>YES</span>
          </label>
          <label className={styles.checkboxOption}>
            <input
              type="checkbox"
              name="pf-no"
              className={styles.checkbox}
              checked={formData.compliance?.pf === false}
              onChange={(e) => {
                if (e.target.checked) {
                  setFormData(prev => ({
                    ...prev,
                    compliance: { ...(prev.compliance || {}), pf: false }
                  }));
                }
              }}
            />
            <span>NO</span>
          </label>
        </div>
      </div>

      {/* ESI */}
      <div className={styles.complianceItem}>
        <div className={styles.complianceLabel}>ESI (Employee State Insurance)</div>
        <div className={styles.checkboxRow}>
          <label className={styles.checkboxOption}>
            <input
              type="checkbox"
              name="esi-yes"
              className={styles.checkbox}
              checked={formData.compliance?.esi === true}
              onChange={(e) => {
                if (e.target.checked) {
                  setFormData(prev => ({
                    ...prev,
                    compliance: { ...(prev.compliance || {}), esi: true }
                  }));
                }
              }}
            />
            <span>YES</span>
          </label>
          <label className={styles.checkboxOption}>
            <input
              type="checkbox"
              name="esi-no"
              className={styles.checkbox}
              checked={formData.compliance?.esi === false}
              onChange={(e) => {
                if (e.target.checked) {
                  setFormData(prev => ({
                    ...prev,
                    compliance: { ...(prev.compliance || {}), esi: false }
                  }));
                }
              }}
            />
            <span>NO</span>
          </label>
        </div>
      </div>

      {/* LWF */}
      <div className={styles.complianceItem}>
        <div className={styles.complianceLabel}>LWF (Labour Welfare Fund)</div>
        <div className={styles.checkboxRow}>
          <label className={styles.checkboxOption}>
            <input
              type="checkbox"
              name="lwf-yes"
              className={styles.checkbox}
              checked={formData.compliance?.lwf === true}
              onChange={(e) => {
                if (e.target.checked) {
                  setFormData(prev => ({
                    ...prev,
                    compliance: { ...(prev.compliance || {}), lwf: true }
                  }));
                }
              }}
            />
            <span>YES</span>
          </label>
          <label className={styles.checkboxOption}>
            <input
              type="checkbox"
              name="lwf-no"
              className={styles.checkbox}
              checked={formData.compliance?.lwf === false}
              onChange={(e) => {
                if (e.target.checked) {
                  setFormData(prev => ({
                    ...prev,
                    compliance: { ...(prev.compliance || {}), lwf: false }
                  }));
                }
              }}
            />
            <span>NO</span>
          </label>
        </div>
      </div>

      {/* TDS */}
      <div className={styles.complianceItem}>
        <div className={styles.complianceLabel}>TDS (Tax Deducted at Source)</div>
        <div className={styles.checkboxRow}>
          <label className={styles.checkboxOption}>
            <input
              type="checkbox"
              name="tds-yes"
              className={styles.checkbox}
              checked={formData.compliance?.tds === true}
              onChange={(e) => {
                if (e.target.checked) {
                  setFormData(prev => ({
                    ...prev,
                    compliance: { ...(prev.compliance || {}), tds: true }
                  }));
                }
              }}
            />
            <span>YES</span>
          </label>
          <label className={styles.checkboxOption}>
            <input
              type="checkbox"
              name="tds-no"
              className={styles.checkbox}
              checked={formData.compliance?.tds === false}
              onChange={(e) => {
                if (e.target.checked) {
                  setFormData(prev => ({
                    ...prev,
                    compliance: { ...(prev.compliance || {}), tds: false }
                  }));
                }
              }}
            />
            <span>NO</span>
          </label>
        </div>
      </div>

      {/* Overtime (Single / Double) */}
      <div className={styles.formGroup}>
        <label htmlFor="overtimeType" className={styles.label}>
          Overtime
        </label>
        <div className={styles.selectWrapper}>
          <select
            id="overtimeType"
            name="overtimeType"
            className={styles.select}
            value={formData.overtimeType || ''}
            onChange={handleChange}
          >
            <option value="">Select</option>
            <option value="Single">Single</option>
            <option value="Double">Double</option>
          </select>
        </div>
      </div>

      {/* Overtime (Hours / Day / Both) */}
      <div className={styles.formGroup}>
        <label htmlFor="overtimeBasis" className={styles.label}>
          Overtime Type
        </label>
        <div className={styles.selectWrapper}>
          <select
            id="overtimeBasis"
            name="overtimeBasis"
            className={styles.select}
            value={formData.overtimeBasis || ''}
            onChange={handleChange}
          >
            <option value="">Select</option>
            <option value="Hours">Hours</option>
            <option value="Day">Day</option>
            <option value="Both">Both</option>
          </select>
        </div>
      </div>
    </>
  );

  if (isPageMode) {
    const selectedServices = Array.isArray(formData.typeOfService) ? formData.typeOfService : [];
    const activeServicesList = availableServices.filter(
      (s) => !s.status || s.status.toLowerCase() === 'active'
    );
    const filteredServices = activeServicesList.filter((service) => {
      const name = (service.name || service || '').toLowerCase();
      return name.includes((serviceSearchTerm || '').toLowerCase().trim());
    });

    const CLIENT_NAV_SECTIONS = [
      { id: 'section-summary', number: '01', label: 'Summary' },
      { id: 'section-basic', number: '02', label: 'Basic Details' },
      { id: 'section-address', number: '03', label: 'Address' },
      { id: 'section-employees', number: '04', label: 'Employees' },
      { id: 'section-billing', number: '05', label: 'Billing' },
      { id: 'section-login', number: '06', label: 'Login Access' }
    ];

    return (
      <div className={styles.stackedPageWrap}>
        {/* Top Action Buttons */}
        {(onClose || onBackToQuick) && (
          <div className={styles.stackedTopActionBar} style={{ gap: '10px' }}>
            {onBackToQuick && (
              <button
                type="button"
                onClick={onBackToQuick}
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
                <span>Client Form</span>
              </button>
            )}
            {onClose && (
              <button
                type="button"
                className={styles.colorfulBackBtn}
                onClick={onClose}
                disabled={isSubmitting}
              >
                <ChevronLeft size={14} />
                <span>Back to Clients</span>
              </button>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} className={styles.stackedLayout}>
          {/* Left Quick Navigation Sidebar (Matching EmployeeForm) */}
          <aside className={styles.quickNavWrapper} aria-label="Quick Navigation">
            {company ? (
              <div className={styles.sidebarRecordHeader}>
                <div className={styles.navRoundButtonsRow}>
                  <button
                    type="button"
                    className={`${styles.roundNavBtn} ${activeNavBtn === 'prev' ? styles.roundNavBtnActive : ''}`}
                    onClick={() => {
                      setActiveNavBtn('prev');
                      onPrevClient?.();
                      setTimeout(() => setActiveNavBtn(null), 350);
                    }}
                    disabled={!hasPrevClient}
                    title={hasPrevClient ? 'Previous Client' : 'No previous client'}
                    aria-label="Previous Client"
                  >
                    <ChevronLeft size={15} strokeWidth={2.5} />
                  </button>
                  <button
                    type="button"
                    className={`${styles.roundNavBtn} ${activeNavBtn === 'next' ? styles.roundNavBtnActive : ''}`}
                    onClick={() => {
                      setActiveNavBtn('next');
                      onNextClient?.();
                      setTimeout(() => setActiveNavBtn(null), 350);
                    }}
                    disabled={!hasNextClient}
                    title={hasNextClient ? 'Next Client' : 'No next client'}
                    aria-label="Next Client"
                  >
                    <ChevronRight size={15} strokeWidth={2.5} />
                  </button>
                </div>

                <div className={styles.sidebarDivider} />

                <div className={styles.sidebarRecordInfo}>
                  <h3 className={styles.sidebarRecordName}>
                    {formData.name || company.name || 'Client Details'}
                  </h3>
                  <div className={styles.sidebarRecordCode}>
                    {formData.clientId || autoClientId || '—'}
                  </div>
                </div>
              </div>
            ) : (
              <div className={styles.quickNavHeader}>
                <div className={styles.quickNavTitle}>Quick Navigation</div>
              </div>
            )}
            <div className={styles.quickNavList}>
              {CLIENT_NAV_SECTIONS.map((sec) => {
                const isActive = activeSection === sec.id;
                return (
                  <button
                    key={sec.id}
                    type="button"
                    className={`${styles.quickNavItem} ${isActive ? styles.quickNavItemActive : ''}`}
                    onClick={() => setActiveSection(sec.id)}
                  >
                    <span
                      className={`${styles.quickNavNumber} ${isActive ? styles.quickNavNumberActive : ''}`}
                    >
                      {sec.number}
                    </span>
                    <span className={styles.quickNavLabel}>{sec.label}</span>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Right Sectioned Cards */}
          <div className={styles.allSectionsWrapper}>
            {/* 01. Summary */}
            <section
              id="section-summary"
              className={styles.empSectionCard}
              style={{ display: activeSection === 'section-summary' ? 'block' : 'none' }}
            >
              <ClientSummaryStep data={formData} autoClientId={autoClientId} />
            </section>

            {/* 02. Basic Details */}
            <section
              id="section-basic"
              className={styles.empSectionCard}
              style={{ display: activeSection === 'section-basic' ? 'block' : 'none' }}
            >
              <div className={styles.empSectionHeader}>
                <div className={styles.empSectionHeaderLeft}>
                  <div>
                    <h2 className={styles.empSectionTitle}>
                      {company ? 'Edit Client — Basic Details' : 'Basic Details'}
                    </h2>
                    <p className={styles.empSectionSubtitle}>
                      Client identity, GSTIN, contact person, contract dates, and branding.
                    </p>
                  </div>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 160px', gap: '24px', alignItems: 'start' }}>
                {/* Left Side: All Form Fields */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '18px', minWidth: 0 }}>
                  {/* Row 1: Client Code, Client Name */}
                <div className={styles.empTwoColRow}>
                  <div className={styles.formGroup}>
                    <label htmlFor="clientId" className={styles.label}>
                      Client Code
                    </label>
                    <input
                      id="clientId"
                      name="clientId"
                      type="text"
                      className={styles.input}
                      style={{
                        backgroundColor: '#f1f5f9',
                        fontWeight: 600,
                        fontFamily: 'monospace',
                        letterSpacing: '0.5px'
                      }}
                      value={formData.clientId || autoClientId}
                      readOnly
                    />
                  </div>

                  <div className={styles.formGroup}>
                    <label htmlFor="name" className={styles.label}>
                      Client Name <span className={styles.required}>*</span>
                    </label>
                    <input
                      id="name"
                      name="name"
                      type="text"
                      className={`${styles.input} ${errors.name ? styles.inputError : ''}`}
                      placeholder="Enter client name"
                      value={formData.name || ''}
                      onChange={handleChange}
                    />
                    {errors.name && <span className={styles.errorText}>{errors.name}</span>}
                  </div>
                </div>

                {/* Row 2: Contact Person, Contact Number, Email */}
                <div className={styles.empThreeColRow}>
                  <div className={styles.formGroup}>
                    <label htmlFor="contactPerson" className={styles.label}>
                      Contact Person
                    </label>
                    <input
                      id="contactPerson"
                      name="contactPerson"
                      type="text"
                      className={styles.input}
                      placeholder="Enter contact person name"
                      value={formData.contactPerson || ''}
                      onChange={handleChange}
                    />
                  </div>

                  <div className={styles.formGroup}>
                    <label htmlFor="contactNumber" className={styles.label}>
                      Contact Number
                    </label>
                    <input
                      id="contactNumber"
                      name="contactNumber"
                      type="text"
                      className={styles.input}
                      placeholder="Enter contact number"
                      value={formData.contactNumber || ''}
                      onChange={handleChange}
                    />
                  </div>

                  <div className={styles.formGroup}>
                    <label htmlFor="email" className={styles.label}>
                      Email
                    </label>
                    <input
                      id="email"
                      name="email"
                      type="email"
                      className={styles.input}
                      placeholder="e.g. contact@clientcompany.com"
                      value={formData.email || ''}
                      onChange={handleChange}
                    />
                  </div>
                </div>

                {/* Row 3: Types of Business, Status */}
                <div className={styles.empTwoColRow}>
                  <div className={styles.formGroup} ref={serviceDropdownRef}>
                    <label htmlFor="typeOfServiceTrigger" className={styles.label}>
                      Types of Business
                      {selectedServices.length > 0 && (
                        <span style={{ fontSize: '11px', color: '#2563eb', marginLeft: '6px', fontWeight: 600 }}>
                          ({selectedServices.length} selected)
                        </span>
                      )}
                    </label>

                    <div className={styles.multiSelectContainer}>
                      <div
                        id="typeOfServiceTrigger"
                        tabIndex={0}
                        role="combobox"
                        aria-expanded={isServiceDropdownOpen}
                        aria-haspopup="listbox"
                        className={`${styles.multiSelectTrigger} ${isServiceDropdownOpen ? styles.multiSelectTriggerOpen : ''}`}
                        onClick={() => setIsServiceDropdownOpen((prev) => !prev)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setIsServiceDropdownOpen((prev) => !prev);
                          }
                        }}
                      >
                        <div className={styles.multiSelectValuesWrap}>
                          {selectedServices.length === 0 ? (
                            <span className={styles.multiSelectPlaceholder}>Select business types...</span>
                          ) : (
                            <>
                              {selectedServices.slice(0, 2).map((srv) => (
                                <span key={srv} className={styles.multiSelectTag} title={srv}>
                                  <span>{srv}</span>
                                  <button
                                    type="button"
                                    className={styles.multiSelectTagRemove}
                                    onClick={(e) => handleRemoveSingleService(e, srv)}
                                    aria-label={`Remove ${srv}`}
                                  >
                                    <X size={10} />
                                  </button>
                                </span>
                              ))}
                              {selectedServices.length > 2 && (
                                <span className={styles.multiSelectMoreBadge}>
                                  +{selectedServices.length - 2} more
                                </span>
                              )}
                            </>
                          )}
                        </div>

                        <div className={styles.multiSelectActionsRight}>
                          {selectedServices.length > 0 && (
                            <button
                              type="button"
                              className={styles.multiSelectClearBtn}
                              onClick={handleTriggerClear}
                              title="Clear all selected"
                              aria-label="Clear all business types"
                            >
                              <X size={13} />
                            </button>
                          )}
                          <ChevronDown
                            size={16}
                            className={isServiceDropdownOpen ? styles.chevronRotated : styles.chevron}
                          />
                        </div>
                      </div>

                      {isServiceDropdownOpen && (
                        <div className={styles.multiSelectDropdownMenu}>
                          <div className={styles.dropdownSearchWrap}>
                            <Search size={14} color="#94a3b8" />
                            <input
                              type="text"
                              className={styles.dropdownSearchInput}
                              placeholder="Filter business types..."
                              value={serviceSearchTerm}
                              onChange={(e) => setServiceSearchTerm(e.target.value)}
                              autoFocus
                              onClick={(e) => e.stopPropagation()}
                            />
                            {serviceSearchTerm && (
                              <button
                                type="button"
                                className={styles.clearSearchBtn}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setServiceSearchTerm('');
                                }}
                                title="Clear filter"
                              >
                                <X size={12} />
                              </button>
                            )}
                          </div>

                          <div className={styles.dropdownControlBar}>
                            <span className={styles.dropdownSelectedCount}>
                              {selectedServices.length} of {activeServicesList.length} selected
                            </span>
                            <div className={styles.dropdownControlActions}>
                              <button
                                type="button"
                                className={styles.dropdownQuickBtn}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleSelectAllServices();
                                }}
                              >
                                Select All
                              </button>
                              <span style={{ color: '#cbd5e1' }}>•</span>
                              <button
                                type="button"
                                className={styles.dropdownQuickBtn}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleClearAllServices();
                                }}
                              >
                                Clear All
                              </button>
                            </div>
                          </div>

                          <div className={styles.dropdownList}>
                            {filteredServices.length === 0 ? (
                              <div className={styles.noServicesFound}>
                                No business types found matching "{serviceSearchTerm}"
                              </div>
                            ) : (
                              filteredServices.map((service) => {
                                const serviceName = service.name || service;
                                const isChecked = selectedServices.includes(serviceName);
                                return (
                                  <div
                                    key={service.id || service._id || serviceName}
                                    className={`${styles.dropdownOption} ${isChecked ? styles.dropdownOptionSelected : ''}`}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleServiceToggle(serviceName);
                                    }}
                                  >
                                    <input
                                      type="checkbox"
                                      className={styles.dropdownCheckbox}
                                      checked={isChecked}
                                      onChange={() => {}}
                                      onClick={(e) => e.stopPropagation()}
                                      onChangeCapture={() => handleServiceToggle(serviceName)}
                                    />
                                    <span className={styles.dropdownOptionText}>{serviceName}</span>
                                    {isChecked && (
                                      <Check size={14} color="#2563eb" style={{ marginLeft: 'auto', flexShrink: 0 }} />
                                    )}
                                  </div>
                                );
                              })
                            )}
                          </div>

                          <div className={styles.dropdownFooter}>
                            <button
                              type="button"
                              className={styles.dropdownDoneBtn}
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
                    {errors.typeOfService && (
                      <span className={styles.errorText}>{errors.typeOfService}</span>
                    )}
                  </div>

                  <div className={styles.formGroup}>
                    <label htmlFor="clientType" className={styles.label}>
                      Types
                    </label>
                    <div className={styles.selectWrapper}>
                      <select
                        id="clientType"
                        name="clientType"
                        className={styles.select}
                        value={formData.clientType || 'Regular'}
                        onChange={handleChange}
                      >
                        {INVOICE_TYPES.map((typeOption) => (
                          <option key={typeOption} value={typeOption}>
                            {typeOption}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                {/* Row 4: GSTIN Number, PAN Number */}
                <div className={styles.empTwoColRow}>
                  <div className={styles.formGroup}>
                    <label htmlFor="gstin" className={styles.label}>
                      GSTIN Number
                    </label>
                    <input
                      id="gstin"
                      name="gstin"
                      type="text"
                      className={`${styles.input} ${errors.gstin ? styles.inputError : ''}`}
                      placeholder="e.g. 09ABCDE1234F1Z5"
                      value={formData.gstin || ''}
                      onChange={handleChange}
                    />
                    {errors.gstin && <span className={styles.errorText}>{errors.gstin}</span>}
                  </div>

                  <div className={styles.formGroup}>
                    <label htmlFor="panNumber" className={styles.label}>
                      PAN Number
                    </label>
                    <input
                      id="panNumber"
                      name="panNumber"
                      type="text"
                      maxLength={10}
                      className={styles.input}
                      placeholder="e.g. ABCDE1234F"
                      value={formData.panNumber || ''}
                      onChange={handleChange}
                    />
                  </div>
                </div>

                {/* Row 5: Contract Start Date, Contract End Date, Status */}
                <div className={styles.empThreeColRow}>
                  <div className={styles.formGroup}>
                    <label htmlFor="contractStartDate" className={styles.label}>
                      Contract Start Date
                    </label>
                    <input
                      id="contractStartDate"
                      name="contractStartDate"
                      type="date"
                      className={`${styles.input} ${errors.contractStartDate ? styles.inputError : ''}`}
                      value={formData.contractStartDate || ''}
                      onChange={handleChange}
                    />
                    {errors.contractStartDate && (
                      <span className={styles.errorText}>{errors.contractStartDate}</span>
                    )}
                  </div>

                  <div className={styles.formGroup}>
                    <label htmlFor="contractEndDate" className={styles.label}>
                      Contract End Date
                    </label>
                    <input
                      id="contractEndDate"
                      name="contractEndDate"
                      type="date"
                      className={`${styles.input} ${errors.contractEndDate ? styles.inputError : ''}`}
                      value={formData.contractEndDate || ''}
                      onChange={handleChange}
                    />
                    {errors.contractEndDate && (
                      <span className={styles.errorText}>{errors.contractEndDate}</span>
                    )}
                  </div>

                  <div className={styles.formGroup}>
                    <label htmlFor="status" className={styles.label}>
                      Status
                    </label>
                    <div className={styles.selectWrapper}>
                      <select
                        id="status"
                        name="status"
                        className={styles.select}
                        value={formData.status || 'active'}
                        onChange={handleChange}
                      >
                        <option value="active">Active</option>
                        <option value="inactive">Inactive</option>
                      </select>
                    </div>
                  </div>
                </div>

                </div>

                {/* Right Side: Client Logo & Upload Document */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '18px', alignItems: 'center' }}>
                  <div className={styles.formGroup} style={{ alignItems: 'center' }}>
                    <label className={styles.label} style={{ textAlign: 'center', width: '100%' }}>
                      Client Logo
                    </label>
                    {formData.logo ? (
                      <div className={styles.passportLogoPreview}>
                        <img
                          src={formData.logo}
                          alt="Client Logo"
                          className={styles.logoPreviewImage}
                        />
                        <button
                          type="button"
                          className={styles.logoRemoveBtn}
                          onClick={handleRemoveLogo}
                          title="Remove Logo"
                          aria-label="Remove logo"
                        >
                          <X size={12} />
                        </button>
                      </div>
                    ) : (
                      <label className={styles.passportLogoPlaceholder}>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/jpg,image/svg+xml,image/webp"
                          className={styles.hiddenFileInput}
                          onChange={handleLogoChange}
                        />
                        <Image size={24} color="#2563eb" />
                        <span>Choose Logo</span>
                      </label>
                    )}
                    <span className={styles.fileHint} style={{ textAlign: 'center', lineHeight: '1.35' }}>
                      PNG, JPG, SVG<br />up to 3MB
                    </span>
                    {errors.logo && <span className={styles.errorText}>{errors.logo}</span>}
                  </div>

                  <div className={styles.formGroup} style={{ alignItems: 'center' }}>
                    <label htmlFor="document" className={styles.label} style={{ textAlign: 'center', width: '100%' }}>
                      Upload Document
                    </label>
                    {formData.document ? (
                      <div className={styles.passportLogoPreview} style={{ flexDirection: 'column', gap: '6px', padding: '10px', textAlign: 'center' }}>
                        <Save size={22} color="#2563eb" />
                        <span
                          style={{
                            fontSize: '11px',
                            color: '#1e293b',
                            fontWeight: 600,
                            wordBreak: 'break-word',
                            maxHeight: '54px',
                            overflow: 'hidden'
                          }}
                          title={formData.document.name}
                        >
                          {formData.document.name}
                        </span>
                        <button
                          type="button"
                          className={styles.logoRemoveBtn}
                          onClick={() => setFormData((prev) => ({ ...prev, document: null }))}
                          title="Remove Document"
                          aria-label="Remove document"
                        >
                          <X size={12} />
                        </button>
                      </div>
                    ) : (
                      <label className={styles.passportLogoPlaceholder}>
                        <input
                          id="document"
                          name="document"
                          type="file"
                          className={styles.hiddenFileInput}
                          accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
                          onChange={handleFileChange}
                        />
                        <Save size={22} color="#2563eb" />
                        <span>Choose File</span>
                      </label>
                    )}
                    <span className={styles.fileHint} style={{ textAlign: 'center', lineHeight: '1.35' }}>
                      PDF, DOC,<br />JPG, PNG
                    </span>
                    {errors.document && <span className={styles.errorText}>{errors.document}</span>}
                  </div>
                </div>
              </div>
            </section>

            {/* 03. Address (Bill To & Ship To) */}
            <section
              id="section-address"
              className={styles.empSectionCard}
              style={{ display: activeSection === 'section-address' ? 'block' : 'none' }}
            >
              <div className={styles.empSectionHeader}>
                <div className={styles.empSectionHeaderLeft}>
                  <div>
                    <h2 className={styles.empSectionTitle}>
                      {company ? 'Edit Client — Address' : 'Address'}
                    </h2>
                    <p className={styles.empSectionSubtitle}>
                      Billing (Bill to) and Shipping (Ship to) address details for this client.
                    </p>
                  </div>
                </div>
              </div>

              <div className={styles.empTwoColRow}>
                <div className={styles.formGroup}>
                  <label htmlFor="billingAddress" className={styles.label}>
                    Bill To
                  </label>
                  <textarea
                    id="billingAddress"
                    name="billingAddress"
                    rows="3"
                    readOnly
                    className={`${styles.textarea} ${errors.billingAddress ? styles.inputError : ''}`}
                    style={{ backgroundColor: '#f8fafc', cursor: 'pointer' }}
                    placeholder="Click to add Bill To address"
                    value={formData.billingAddress || ''}
                    onClick={() => openAddressModal('billTo')}
                  />
                  {errors.billingAddress && (
                    <span className={styles.errorText}>{errors.billingAddress}</span>
                  )}
                </div>

                <div className={styles.formGroup}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <label htmlFor="shippingAddress" className={styles.label}>
                      Ship To
                    </label>
                    <label
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        fontSize: '12px',
                        color: '#475569',
                        cursor: 'pointer',
                        fontWeight: 500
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
                            setFormData((prev) => ({
                              ...prev,
                              shippingAddress: prev.billingAddress || ''
                            }));
                          }
                        }}
                      />
                      <span>Same as Bill To</span>
                    </label>
                  </div>
                  <textarea
                    id="shippingAddress"
                    name="shippingAddress"
                    rows="3"
                    readOnly
                    className={`${styles.textarea} ${errors.shippingAddress ? styles.inputError : ''}`}
                    style={{ backgroundColor: '#f8fafc', cursor: sameAsBillTo ? 'default' : 'pointer' }}
                    placeholder="Click to add Ship To address"
                    value={formData.shippingAddress || ''}
                    onClick={() => {
                      if (!sameAsBillTo) openAddressModal('shipTo');
                    }}
                  />
                  {errors.shippingAddress && (
                    <span className={styles.errorText}>{errors.shippingAddress}</span>
                  )}
                </div>
              </div>
            </section>

            {/* Address Modal (Matching NewClientForm) */}
            {addressModalTarget && (
              <div
                className={styles.overlay}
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
                      className={styles.closeBtn}
                      onClick={() => setAddressModalTarget(null)}
                      aria-label="Close address modal"
                    >
                      <X size={18} />
                    </button>
                  </div>

                  <div style={{ padding: '8px 22px 20px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    <div style={{ display: 'grid', gridTemplateColumns: '115px 1fr', alignItems: 'center', gap: '10px' }}>
                      <label className={styles.label}>Address Line 1</label>
                      <input
                        type="text"
                        className={styles.input}
                        placeholder="Street, building, area"
                        value={draftAddress.line1}
                        onChange={(e) => setDraftAddress((prev) => ({ ...prev, line1: e.target.value }))}
                        autoFocus
                      />
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '115px 1fr', alignItems: 'center', gap: '10px' }}>
                      <label className={styles.label}>Address Line 2</label>
                      <input
                        type="text"
                        className={styles.input}
                        placeholder="Landmark, locality"
                        value={draftAddress.line2}
                        onChange={(e) => setDraftAddress((prev) => ({ ...prev, line2: e.target.value }))}
                      />
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '115px 1fr 120px', alignItems: 'center', gap: '10px' }}>
                      <label className={styles.label}>City &amp; Pincode</label>
                      <input
                        type="text"
                        className={styles.input}
                        placeholder="Enter City"
                        value={draftAddress.city}
                        onChange={(e) => setDraftAddress((prev) => ({ ...prev, city: e.target.value }))}
                      />
                      <input
                        type="text"
                        className={styles.input}
                        placeholder="Enter Pincode"
                        maxLength={10}
                        value={draftAddress.pincode}
                        onChange={(e) => setDraftAddress((prev) => ({ ...prev, pincode: e.target.value }))}
                      />
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '115px 1fr', alignItems: 'center', gap: '10px' }}>
                      <label className={styles.label}>State</label>
                      <div className={styles.selectWrapper}>
                        <select
                          className={styles.select}
                          value={draftAddress.state}
                          onChange={(e) => setDraftAddress((prev) => ({ ...prev, state: e.target.value }))}
                        >
                          {INDIAN_STATES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '115px 1fr', alignItems: 'center', gap: '10px' }}>
                      <label className={styles.label}>Country</label>
                      <input
                        type="text"
                        className={styles.input}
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
                      className={styles.cancelBtn}
                      onClick={() => setAddressModalTarget(null)}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      className={styles.submitBtn}
                      onClick={handleSaveAddressModal}
                    >
                      Save Address
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* 04. Employees */}
            <section
              id="section-employees"
              className={styles.empSectionCard}
              style={{ display: activeSection === 'section-employees' ? 'block' : 'none' }}
            >
              <div className={styles.empSectionHeader}>
                <div className={styles.empSectionHeaderLeft}>
                  <div>
                    <h2 className={styles.empSectionTitle}>Employees</h2>
                    <p className={styles.empSectionSubtitle}>
                      Workforce assigned to this client organization.
                    </p>
                  </div>
                </div>
              </div>

              {loadingEmployees ? (
                <div style={{ padding: '28px', textAlign: 'center', color: '#64748b', fontSize: '13px' }}>
                  Loading assigned employees...
                </div>
              ) : assignedEmployees.length === 0 ? (
                <div
                  style={{
                    padding: '32px 20px',
                    textAlign: 'center',
                    background: '#f8fafc',
                    border: '1px dashed #cbd5e1',
                    borderRadius: '8px',
                    color: '#64748b'
                  }}
                >
                  <Users size={28} style={{ color: '#94a3b8', marginBottom: '8px' }} />
                  <div style={{ fontSize: '14px', fontWeight: 600, color: '#1e293b', marginBottom: '4px' }}>
                    {company ? 'No employees assigned yet' : 'Employees will appear after saving client'}
                  </div>
                  <div style={{ fontSize: '12.5px' }}>
                    {company
                      ? `Assign workforce to ${company.name} from the Employees module.`
                      : 'Save this client record first, then assign employees from the Employees module.'}
                  </div>
                </div>
              ) : (
                <div style={{ overflowX: 'auto', border: '1px solid #e2e8f0', borderRadius: '8px' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                    <thead>
                      <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', textAlign: 'left', color: '#475569', fontSize: '12px' }}>
                        <th style={{ padding: '10px 12px' }}>Employee</th>
                        <th style={{ padding: '10px 12px' }}>Code</th>
                        <th style={{ padding: '10px 12px' }}>Department</th>
                        <th style={{ padding: '10px 12px' }}>Designation</th>
                        <th style={{ padding: '10px 12px' }}>Contact</th>
                        <th style={{ padding: '10px 12px' }}>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {assignedEmployees.map((emp) => (
                        <tr
                          key={emp._id || emp.id || emp.employeeCode}
                          onClick={() => navigate(`/admin/employees/${emp._id || emp.id || emp.employeeCode}`)}
                          style={{ borderBottom: '1px solid #f1f5f9', cursor: 'pointer' }}
                        >
                          <td style={{ padding: '10px 12px', fontWeight: 600, color: '#0f172a' }}>{emp.name}</td>
                          <td style={{ padding: '10px 12px', fontFamily: 'monospace', color: '#475569' }}>
                            {emp.employeeId || emp.employeeCode || '—'}
                          </td>
                          <td style={{ padding: '10px 12px', color: '#334155' }}>{emp.department || '—'}</td>
                          <td style={{ padding: '10px 12px', color: '#334155' }}>{emp.designation || '—'}</td>
                          <td style={{ padding: '10px 12px', color: '#334155' }}>{emp.contact || emp.mobile || '—'}</td>
                          <td style={{ padding: '10px 12px', textTransform: 'capitalize', color: '#15803d', fontWeight: 600 }}>
                            {emp.status || 'active'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* 05. Billing */}
            <section
              id="section-billing"
              className={styles.empSectionCard}
              style={{ display: activeSection === 'section-billing' ? 'block' : 'none' }}
            >
              <div className={styles.empSectionHeader}>
                <div className={styles.empSectionHeaderLeft}>
                  <div>
                    <h2 className={styles.empSectionTitle}>Billing</h2>
                    <p className={styles.empSectionSubtitle}>
                      Invoices, settlements, and pending dues for this client.
                    </p>
                  </div>
                </div>
              </div>

              {clientInvoices.length === 0 ? (
                <div
                  style={{
                    padding: '32px 20px',
                    textAlign: 'center',
                    background: '#f8fafc',
                    border: '1px dashed #cbd5e1',
                    borderRadius: '8px',
                    color: '#64748b'
                  }}
                >
                  <CreditCard size={28} style={{ color: '#94a3b8', marginBottom: '8px' }} />
                  <div style={{ fontSize: '14px', fontWeight: 600, color: '#1e293b', marginBottom: '4px' }}>
                    {company ? 'No invoices found for this client' : 'Billing records will appear after saving client'}
                  </div>
                  <div style={{ fontSize: '12.5px' }}>
                    Create and manage client invoices, receipts, and TDS settlements in Client Billing.
                  </div>
                </div>
              ) : (
                <div style={{ overflowX: 'auto', border: '1px solid #e2e8f0', borderRadius: '8px' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                    <thead>
                      <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', textAlign: 'left', color: '#475569', fontSize: '12px' }}>
                        <th style={{ padding: '10px 12px' }}>Invoice No</th>
                        <th style={{ padding: '10px 12px' }}>Period</th>
                        <th style={{ padding: '10px 12px' }}>Date</th>
                        <th style={{ padding: '10px 12px', textAlign: 'right' }}>Amount</th>
                        <th style={{ padding: '10px 12px', textAlign: 'right' }}>Due Amount</th>
                        <th style={{ padding: '10px 12px' }}>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {clientInvoices.map((inv) => (
                        <tr
                          key={inv.id}
                          onClick={() => navigate('/admin/clients/billing')}
                          style={{ borderBottom: '1px solid #f1f5f9', cursor: 'pointer' }}
                        >
                          <td style={{ padding: '10px 12px', fontWeight: 600, color: '#0f172a' }}>{inv.invoiceNo}</td>
                          <td style={{ padding: '10px 12px', color: '#475569' }}>{inv.billingPeriod || '—'}</td>
                          <td style={{ padding: '10px 12px', color: '#475569' }}>{inv.issueDate || '—'}</td>
                          <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 600 }}>
                            ₹{Number(inv.grossAmount || 0).toLocaleString('en-IN')}
                          </td>
                          <td style={{ padding: '10px 12px', textAlign: 'right', color: '#dc2626', fontWeight: 600 }}>
                            ₹{Number(inv.pendingAmount || 0).toLocaleString('en-IN')}
                          </td>
                          <td style={{ padding: '10px 12px', fontWeight: 600, color: '#334155' }}>{inv.status}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* 06. Login Access */}
            <section
              id="section-login"
              className={styles.empSectionCard}
              style={{ display: activeSection === 'section-login' ? 'block' : 'none' }}
            >
              {(() => {
                const loginClientId = formData.clientId || autoClientId;
                const loginClientName = formData.name || company?.name || 'New Client';
                const loginInitial = (
                  company?.initials ||
                  loginClientName
                    .split(' ')
                    .filter(Boolean)
                    .slice(0, 2)
                    .map((w) => w[0])
                    .join('') ||
                  'CL'
                ).toUpperCase();
                const currentRecipientEmail = (formData.recipientEmail || formData.email || '').trim();
                const hasEmailInput = currentRecipientEmail.length > 0;
                const isEmailValid = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(currentRecipientEmail);
                const showEmailError = hasEmailInput && !isEmailValid;

                const saveCredentialsAction = async (sendWelcomeEmail) => {
                  const pwd = formData.password || '';
                  if (pwd && pwd.length < 6) {
                    setLoginStatusMsg({ text: 'Please enter a secure password with at least 6 characters.', type: 'error' });
                    return;
                  }
                  if (!pwd && formData.enablePortalAccess && !company?.password && !company?.savedPassword) {
                    setLoginStatusMsg({
                      text: 'Please set an account password for this client to enable portal login access.',
                      type: 'error'
                    });
                    return;
                  }
                  if (sendWelcomeEmail && !isEmailValid) {
                    setLoginStatusMsg({ text: 'Please enter a valid recipient email address first.', type: 'error' });
                    return;
                  }
                  if (hasEmailInput && !isEmailValid) {
                    setLoginStatusMsg({ text: 'Please enter a valid email address (e.g. client@company.com).', type: 'error' });
                    return;
                  }

                  const targetId = company?._id || company?.id || company?.clientId;
                  const token = authService.getToken();
                  if (!token || !targetId) return;

                  setIsSendingLoginEmail(true);
                  setLoginStatusMsg({ text: '', type: '' });
                  try {
                    const API_BASE = import.meta.env.VITE_API_URL;
                    const res = await fetch(`${API_BASE}/clients/${targetId}`, {
                      method: 'PUT',
                      headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${token}`,
                        'x-company-id': currentCompanyId
                      },
                      body: JSON.stringify({
                        ...(pwd ? { password: pwd } : {}),
                        ...(currentRecipientEmail ? { email: currentRecipientEmail } : {}),
                        enablePortalAccess: Boolean(formData.enablePortalAccess),
                        sendWelcomeEmail,
                        recipientEmail: currentRecipientEmail
                      })
                    });
                    const data = await res.json();
                    if (!res.ok) throw new Error(data.message || 'Failed to save client credentials.');
                    window.dispatchEvent(new CustomEvent('clients-updated'));
                    setLoginStatusMsg({
                      text: sendWelcomeEmail
                        ? `✓ Credentials updated and Welcome Email dispatched to ${currentRecipientEmail}!`
                        : '✓ Client login credentials saved successfully.',
                      type: 'success'
                    });
                  } catch (err) {
                    setLoginStatusMsg({
                      text: err.message || 'Failed to save client credentials.',
                      type: 'error'
                    });
                  } finally {
                    setIsSendingLoginEmail(false);
                  }
                };

                return (
                  <>
                    <div className={styles.empSectionHeader}>
                      <div className={styles.empSectionHeaderLeft}>
                        <div className={credStyles.iconWrap}>
                          <Key size={18} strokeWidth={2.2} />
                        </div>
                        <div>
                          <h2 className={styles.empSectionTitle}>Client Login Credentials</h2>
                          <p className={styles.empSectionSubtitle}>
                            View, set password and manage client portal login access
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Client Summary Card */}
                    <div className={credStyles.clientCard} style={{ marginBottom: '18px' }}>
                      <div className={credStyles.avatarBox}>
                        <span>{loginInitial}</span>
                      </div>
                      <div className={credStyles.clientMeta}>
                        <div className={credStyles.clientNameRow}>
                          <span className={credStyles.clientName}>{loginClientName}</span>
                          <span className={credStyles.clientIdBadge}>{loginClientId}</span>
                        </div>
                        <div className={credStyles.clientSub}>
                          Contact: {formData.contactPerson || 'Authorized Representative'}{' '}
                          {formData.contactNumber ? `• ${formData.contactNumber}` : ''}
                        </div>
                      </div>
                    </div>

                    {loginStatusMsg.text && (
                      <div
                        className={credStyles.errorAlert}
                        style={{
                          marginBottom: '16px',
                          ...(loginStatusMsg.type === 'success'
                            ? { background: '#f0fdf4', color: '#15803d', borderColor: '#bbf7d0' }
                            : {})
                        }}
                      >
                        {loginStatusMsg.text}
                      </div>
                    )}

                    {/* 2-Column Form Grid */}
                    <div className={credStyles.formGrid}>
                      {/* Left Column: Client Login ID */}
                      <div className={credStyles.field}>
                        <div className={credStyles.fieldLabelRow}>
                          <label htmlFor="cred-client-id" className={credStyles.fieldLabel}>
                            Client Login ID / Username
                          </label>
                          <button
                            type="button"
                            className={credStyles.quickGenBtn}
                            onClick={() => {
                              if (loginClientId) {
                                navigator.clipboard.writeText(loginClientId);
                                setCopiedLoginId(true);
                                setTimeout(() => setCopiedLoginId(false), 2000);
                              }
                            }}
                          >
                            {copiedLoginId ? <Check size={12} color="#16a34a" /> : <Copy size={12} />}
                            <span>{copiedLoginId ? 'Copied' : 'Copy ID'}</span>
                          </button>
                        </div>
                        <div className={credStyles.inputWrapper}>
                          <input
                            id="cred-client-id"
                            type="text"
                            className={`${credStyles.input} ${credStyles.readOnlyInput}`}
                            value={loginClientId}
                            readOnly
                            disabled
                            tabIndex="-1"
                          />
                        </div>
                      </div>

                      {/* Right Column: Account Password */}
                      <div className={credStyles.field}>
                        <div className={credStyles.fieldLabelRow}>
                          <label htmlFor="cred-password" className={credStyles.fieldLabel}>
                            Account Password *
                          </label>
                          <button
                            type="button"
                            className={credStyles.quickGenBtn}
                            onClick={() => {
                              const cleanName = (loginClientName.trim().split(' ')[0] || 'Client').replace(/[^a-zA-Z]/g, '') || 'Client';
                              const cleanPrefix = cleanName.charAt(0).toUpperCase() + cleanName.slice(1).toLowerCase();
                              const cleanCode = (loginClientId || '001').replace(/[^a-zA-Z0-9]/g, '');
                              setFormData((prev) => ({ ...prev, password: `${cleanPrefix}@${cleanCode || '2026'}` }));
                              setShowLoginPassword(true);
                              setLoginStatusMsg({ text: '', type: '' });
                            }}
                          >
                            <Sparkles size={12} />
                            <span>Generate New</span>
                          </button>
                        </div>
                        <div className={credStyles.inputWrapper}>
                          <input
                            id="cred-password"
                            type={showLoginPassword ? 'text' : 'password'}
                            className={`${credStyles.input} ${credStyles.inputWithBtn}`}
                            placeholder="Enter or generate password (min 6 chars)"
                            value={formData.password || ''}
                            onChange={(e) => {
                              setFormData((prev) => ({ ...prev, password: e.target.value }));
                              setLoginStatusMsg({ text: '', type: '' });
                            }}
                            autoComplete="new-password"
                          />
                          <button
                            type="button"
                            className={credStyles.inputActionBtn}
                            onClick={() => setShowLoginPassword((prev) => !prev)}
                            aria-label={showLoginPassword ? 'Hide password' : 'View password'}
                          >
                            {showLoginPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                          </button>
                        </div>
                      </div>

                      {/* Left Column: Portal Access Status */}
                      <div className={credStyles.field}>
                        <label htmlFor="cred-portal-access" className={credStyles.fieldLabel}>
                          Client Portal Login Access
                        </label>
                        <select
                          id="cred-portal-access"
                          className={credStyles.select}
                          value={formData.enablePortalAccess ? 'true' : 'false'}
                          onChange={(e) =>
                            setFormData((prev) => ({ ...prev, enablePortalAccess: e.target.value === 'true' }))
                          }
                        >
                          <option value="true">Enabled (Client can login)</option>
                          <option value="false">Disabled (Login blocked)</option>
                        </select>
                        <span className={credStyles.fieldHint}>
                          Controls whether client can access deployed workforce &amp; billing portal.
                        </span>
                      </div>

                      {/* Right Column: Recipient Email Address */}
                      <div className={credStyles.field}>
                        <div className={credStyles.fieldLabelRow}>
                          <label htmlFor="cred-email" className={credStyles.fieldLabel}>
                            Recipient Email Address *
                          </label>
                          {isEmailValid ? (
                            <span className={credStyles.verifiedTag}>
                              <Check size={11} strokeWidth={2.5} /> Valid Email
                            </span>
                          ) : showEmailError ? (
                            <span className={credStyles.invalidTag}>
                              <AlertCircle size={11} strokeWidth={2.5} /> Invalid Email
                            </span>
                          ) : null}
                        </div>
                        <div className={credStyles.inputWrapper}>
                          <div
                            className={`${credStyles.inputPrefixIcon} ${
                              showEmailError
                                ? credStyles.prefixIconError
                                : isEmailValid
                                  ? credStyles.prefixIconSuccess
                                  : ''
                            }`}
                          >
                            <Mail size={15} />
                          </div>
                          <input
                            id="cred-email"
                            type="email"
                            className={`${credStyles.input} ${credStyles.inputWithPrefix} ${
                              showEmailError
                                ? credStyles.inputError
                                : isEmailValid
                                  ? credStyles.inputSuccess
                                  : ''
                            }`}
                            placeholder="Enter recipient email"
                            value={formData.recipientEmail || formData.email || ''}
                            onChange={(e) => {
                              const val = e.target.value;
                              setFormData((prev) => ({ ...prev, recipientEmail: val, email: prev.email || val }));
                              setLoginStatusMsg({ text: '', type: '' });
                            }}
                            autoComplete="email"
                            spellCheck="false"
                          />
                        </div>
                        {showEmailError ? (
                          <span className={credStyles.fieldErrorHint}>
                            Please enter a valid email address (e.g. name@company.com)
                          </span>
                        ) : isEmailValid ? (
                          <span className={credStyles.fieldSuccessHint}>
                            ✓ Ready to dispatch credentials to {currentRecipientEmail}
                          </span>
                        ) : (
                          <span className={credStyles.fieldHint}>
                            Please enter valid email to send credentials.
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Login Guideline Banner */}
                    <div className={credStyles.infoBanner} style={{ marginTop: '18px' }}>
                      <ShieldCheck size={18} style={{ flexShrink: 0, marginTop: '1px', color: '#2563eb' }} />
                      <div>
                        The client representative can log into the client portal at <strong>/login</strong> using their{' '}
                        <strong>Client ID ({loginClientId})</strong> or{' '}
                        <strong>Email ({currentRecipientEmail || 'specified email'})</strong> with this password.
                      </div>
                    </div>

                    {/* Credential Actions in Edit Mode */}
                    {company && allowSaveClient && (
                      <div className={credStyles.actions} style={{ marginTop: '18px' }}>
                        <button
                          type="button"
                          className={credStyles.saveOnlyBtn}
                          onClick={() => saveCredentialsAction(false)}
                          disabled={isSendingLoginEmail}
                        >
                          <Lock size={14} />
                          <span>Save Only</span>
                        </button>
                        <button
                          type="button"
                          className={credStyles.sendEmailBtn}
                          onClick={() => saveCredentialsAction(true)}
                          disabled={isSendingLoginEmail || !isEmailValid}
                        >
                          {isSendingLoginEmail ? (
                            <>
                              <Loader2 size={14} className={credStyles.spinner} />
                              <span>Sending Mail...</span>
                            </>
                          ) : (
                            <>
                              <Send size={14} />
                              <span>Send Notification</span>
                            </>
                          )}
                        </button>
                      </div>
                    )}
                  </>
                );
              })()}
            </section>

            {/* Bottom Save / Cancel Bar */}
            <div className={styles.pageBottomBar}>
              {allowSaveClient && (
                <button
                  type="submit"
                  className={styles.empSaveBtn}
                  disabled={isSubmitting}
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 size={16} className={styles.spinner} />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <>
                      <Save size={16} />
                      <span>{company ? 'Save Changes' : 'Save Client'}</span>
                    </>
                  )}
                </button>
              )}

              {onClose && (
                <button
                  type="button"
                  className={styles.cancelBtn}
                  onClick={onClose}
                  disabled={isSubmitting}
                >
                  Cancel
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className={styles.overlay} onClick={isSubmitting ? undefined : onClose}>
      <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
        <div className={styles.header}>
          <div>
            <h2 className={styles.title}>
              {company ? 'Edit Client' : 'Add Client'}
            </h2>
            <p className={styles.subtitle}>
              {company 
                ? 'Modify the details of this client company.' 
                : 'Add a new client company to your organization.'}
            </p>
          </div>
          <button className={styles.closeBtn} onClick={onClose} aria-label="Close form" disabled={isSubmitting}>
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className={styles.form}>
          <div className={styles.grid}>
            {renderBasicDetailsFields()}
          </div>

          <div className={styles.complianceContainer}>
            <div className={styles.empTwoColRow}>
              <div className={styles.formGroup}>
                <label htmlFor="modalBillingAddress" className={styles.label}>
                  Bill To
                </label>
                <textarea
                  id="modalBillingAddress"
                  name="billingAddress"
                  rows="3"
                  className={styles.textarea}
                  placeholder="Enter Bill To address"
                  value={formData.billingAddress || ''}
                  onChange={handleChange}
                />
              </div>

              <div className={styles.formGroup}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <label htmlFor="modalShippingAddress" className={styles.label}>
                    Ship To
                  </label>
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
                      checked={
                        Boolean(formData.billingAddress) &&
                        formData.shippingAddress === formData.billingAddress
                      }
                      onChange={(e) => {
                        if (e.target.checked) {
                          setFormData((prev) => ({
                            ...prev,
                            shippingAddress: prev.billingAddress || ''
                          }));
                        }
                      }}
                    />
                    <span>Same as Bill To</span>
                  </label>
                </div>
                <textarea
                  id="modalShippingAddress"
                  name="shippingAddress"
                  rows="3"
                  className={styles.textarea}
                  placeholder="Enter Ship To address"
                  value={formData.shippingAddress || ''}
                  onChange={handleChange}
                />
              </div>
            </div>
          </div>

          <div className={styles.footer}>
            <button type="button" className={styles.cancelBtn} onClick={onClose} disabled={isSubmitting}>
              Cancel
            </button>
            {allowSaveClient && (
              <button type="submit" className={styles.submitBtn} disabled={isSubmitting}>
                {isSubmitting ? (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                    <Loader2 size={16} className={styles.spinner} />
                    <span>Saving...</span>
                  </span>
                ) : (
                  company ? 'Update Client' : 'Add Client'
                )}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}

export default CompanyForm;
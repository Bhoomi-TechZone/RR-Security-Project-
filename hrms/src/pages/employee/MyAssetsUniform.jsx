import React, { useState, useEffect, useMemo } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import {
  Shirt,
  Shield,
  Radio,
  CreditCard,
  Package,
  CheckCircle2,
  Clock3,
  RotateCcw,
  Search,
  Filter,
  Eye,
  FileText,
  AlertTriangle,
  Info,
  Download,
  Printer,
  X,
  Lock,
  Calendar,
  Sparkles,
  Tag,
  Plus,
  Send,
  Loader2,
  Trash2,
  Check,
  AlertCircle
} from 'lucide-react';
import styles from './MyAssetsUniform.module.css';
import StatusBadge from '../../components/common/StatusBadge';
import Toast from '../../components/common/Toast';
import RequestBackButton from '../../components/common/RequestBackButton';
import { useCompany } from '../../context/CompanyContext';
import authService from '../../services/authService';
import preferenceService from '../../services/preferenceService';
import inventoryService from '../../services/inventoryService';
import employeeService from '../../services/employeeService';

const STANDARD_SIZES = [
  'Free Size', 'S', 'M', 'L', 'XL', 'XXL', '3XL',
  '28', '30', '32', '34', '36', '38',
  '6', '7', '8', '9', '10', '11',
  'Standard', 'N/A'
];

const REQUISITION_REASONS = [
  'New Joining Issue',
  'Damaged Item Replacement',
  'Worn Out / Torn Condition',
  'Size Mismatch / Fitting Adjustment',
  'Lost / Missing Equipment',
  'Additional Duty Set Requirement',
  'Transfer to New Client Site',
  'Seasonal Gear (Winter / Rain Jacket)',
  'Other Operational Requirement'
];

function getItemIcon(category, itemType) {
  const cat = (category || '').toLowerCase();
  if (cat.includes('uniform') || cat.includes('cloth') || cat.includes('shirt') || cat.includes('trouser')) {
    return Shirt;
  }
  if (cat.includes('safe') || cat.includes('shield') || cat.includes('vest')) {
    return Shield;
  }
  if (cat.includes('radio') || cat.includes('walkie') || cat.includes('torch') || cat.includes('equipment')) {
    return Radio;
  }
  if (cat.includes('card') || cat.includes('id') || cat.includes('badge')) {
    return CreditCard;
  }
  return Package;
}

export default function MyAssetsUniform() {
  const { activeCompany } = useCompany();
  const currentUser = authService.getCurrentUser() || {};
  const companyId = activeCompany?.companyId || activeCompany?.id || currentUser?.companyId || 'RRS8392014SEC';
  const employeeId = currentUser?.employeeCode || currentUser?.employeeId || currentUser?.id || currentUser?._id || '';
  const employeeName = currentUser?.name || currentUser?.fullName || currentUser?.employeeName || '';
  const employeeEmail = currentUser?.email || '';

  const [portalAccess, setPortalAccess] = useState({
    enabled: true,
    allowAssetsUniform: true
  });
  const [loading, setLoading] = useState(true);
  const [issuedItems, setIssuedItems] = useState([]);
  const [returnRecords, setReturnRecords] = useState([]);
  const [requests, setRequests] = useState([]);
  const [masterItems, setMasterItems] = useState([]);
  
  const location = useLocation();
  const isFromRequestsHub = Boolean(location.state?.fromRequestsHub);
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTabParam = searchParams.get('tab');
  const typeParam = searchParams.get('type');
  const sectionMode = location.pathname.includes('/employee/uniforms') || typeParam === 'uniform' ? 'uniform' : 'asset';
  const isUniformMode = sectionMode === 'uniform';

  const [activeTab, setActiveTab] = useState(() =>
    initialTabParam && ['issued', 'requests', 'returns'].includes(initialTabParam)
      ? initialTabParam
      : 'issued'
  ); // 'issued' | 'requests' | 'returns'
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedItem, setSelectedItem] = useState(null);
  const [toast, setToast] = useState({ show: false, message: '', type: 'success' });

  // Requisition Modal State
  const [isApplyModalOpen, setIsApplyModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formData, setFormData] = useState({
    requestType: sectionMode, // 'uniform' | 'asset'
    itemId: '',
    itemCode: '',
    itemName: '',
    category: isUniformMode ? 'Uniform' : 'Equipment',
    brand: '',
    size: isUniformMode ? '36' : 'Standard',
    color: isUniformMode ? 'Navy Blue' : 'Standard',
    quantity: 1,
    unit: 'Pcs',
    reason: 'New Joining Issue',
    urgency: 'Normal',
    notes: ''
  });

  useEffect(() => {
    const t = searchParams.get('tab');
    if (t && ['issued', 'requests', 'returns'].includes(t)) {
      setActiveTab(t);
    } else {
      setActiveTab('issued');
    }
    setSearchQuery('');
    setStatusFilter('all');
    setFormData((prev) => ({
      ...prev,
      requestType: sectionMode,
      itemId: '',
      itemCode: '',
      itemName: '',
      category: sectionMode === 'asset' ? 'Equipment' : 'Uniform',
      size: sectionMode === 'asset' ? 'Standard' : '36',
      color: sectionMode === 'asset' ? 'Standard' : 'Navy Blue',
    }));
  }, [searchParams, sectionMode]);

  const handleTabChange = (nextTab) => {
    setActiveTab(nextTab);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('tab', nextTab);
      return next;
    });
  };

  const showToast = (message, type = 'success') => {
    setToast({ show: true, message, type });
  };

  // 1. Fetch Portal Access, Issued Items, Requests & Master Catalog
  const fetchData = async () => {
    try {
      setLoading(true);
      // Load company preferences to check if Assets/Uniform permission is granted
      const access = await preferenceService.getEmployeePortalAccess(companyId);
      if (access) {
        setPortalAccess(access);
      }

      // Load Issued items strictly for this employee
      let items = [];
      try {
        items = await inventoryService.getIssuedItems(companyId, {
          employeeId,
          employeeName,
          employeeEmail
        });
      } catch (e) {
        console.warn('Could not load issued items from backend:', e);
      }

      const normCode = (val) => String(val || '').replace(/[^a-z0-9]/gi, '').toLowerCase();
      const curEmpIds = [
        employeeId,
        currentUser?.employeeId,
        currentUser?.employeeCode,
        currentUser?.id,
        currentUser?._id
      ]
        .filter(Boolean)
        .map(normCode);

      // Extra safeguard: Only keep records assigned to this employee
      const myIssuedItems = (items || []).filter((item) => {
        const itemEmpIdNorm = normCode(item.employeeId || item.employeeCode);
        const itemEmpName = String(item.employeeName || '').trim().toLowerCase();
        const curEmpName = String(employeeName || '').trim().toLowerCase();
        const itemEmail = String(item.employeeEmail || item.email || '').trim().toLowerCase();
        const curEmail = String(employeeEmail || '').trim().toLowerCase();

        const matchId = Boolean(itemEmpIdNorm && curEmpIds.includes(itemEmpIdNorm));
        const matchName = Boolean(curEmpName && itemEmpName && itemEmpName === curEmpName);
        const matchEmail = Boolean(curEmail && itemEmail && itemEmail === curEmail);

        return matchId || matchName || matchEmail;
      });

      // Fallback/merge: also check employee.assets / employee.assetList on the Employee document
      try {
        const empLookupId = currentUser?._id || employeeId;
        if (empLookupId) {
          const empRes = await employeeService.getEmployeeById(companyId, empLookupId, { section: 'assets' });
          const empDoc = empRes?.employee || empRes;
          const profileAssets = Array.isArray(empDoc?.assets) && empDoc.assets.length > 0
            ? empDoc.assets
            : (Array.isArray(empDoc?.assetList) ? empDoc.assetList : []);

          const seenKeys = new Set(
            myIssuedItems.map((row) =>
              `${String(row.itemName || '').trim().toLowerCase()}|${String(row.serialNumber || row.itemCode || '').trim().toLowerCase()}`
            )
          );
          const seenIds = new Set(
            myIssuedItems.flatMap((row) => [row.id, row.issueId, row._id].filter(Boolean).map(String))
          );

          profileAssets.forEach((asset, idx) => {
            if (!asset || typeof asset !== 'object') return;
            const assetName = asset.assetName || asset.itemName || '';
            const serial = asset.serialNumber || asset.itemCode || '';
            if (!assetName) return;
            const assetId = String(asset.id || asset.issueId || `emp_asset_${idx}`);
            const key = `${assetName.trim().toLowerCase()}|${String(serial).trim().toLowerCase()}`;
            if (seenIds.has(assetId) || seenKeys.has(key)) return;

            const rateVal = Number(asset.estValue || asset.rate || 0);
            myIssuedItems.push({
              id: assetId,
              issueId: assetId,
              issueType: 'asset',
              companyId,
              employeeId,
              employeeName,
              itemId: asset.inventoryItemId || assetId,
              itemCode: asset.itemCode || serial || 'AST',
              itemName: assetName,
              category: asset.assetType || asset.category || 'Equipment',
              brand: asset.brand || assetName,
              serialNumber: serial,
              quantity: 1,
              returnedQuantity: 0,
              pendingQuantity: 1,
              unit: 'Pcs',
              rate: rateVal,
              issueRate: rateVal,
              totalAmount: rateVal,
              issueDate: asset.issueDate || '',
              expectedReturnDate: asset.warrantyExpires && asset.warrantyExpires !== 'Not Specified' ? asset.warrantyExpires : null,
              status: 'Issued',
              condition: 'Issued',
              remarks: asset.remarks || ''
            });
          });
        }
      } catch (empAssetErr) {
        console.warn('Could not load employee profile assets fallback:', empAssetErr);
      }

      // Load Return Records strictly for this employee
      let returns = [];
      try {
        returns = await inventoryService.getReturnRecords(companyId, { 
          employeeId,
          employeeName
        });
      } catch (e) {
        console.warn('Could not load returns from backend:', e);
      }

      // Load Employee's Requisition Requests
      let reqs = [];
      try {
        reqs = await inventoryService.getRequests(companyId, { 
          employeeId,
          employeeName
        });
      } catch (e) {
        console.warn('Could not load requests from backend:', e);
      }

      // Load Inventory Masters for selection dropdown in Requisition form
      let masters = [];
      try {
        masters = await inventoryService.getItems(companyId);
      } catch (e) {
        console.warn('Could not load master items from backend:', e);
      }

      setIssuedItems(myIssuedItems);
      setReturnRecords(returns || []);
      setRequests(reqs || []);
      setMasterItems(masters || []);
    } catch (err) {
      console.error('Error loading employee assets:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [companyId, employeeId]);

  const isUniformMaster = (m) => {
    if (!m) return false;
    const cat = (m.category || '').toLowerCase();
    if (['uniform', 'accessory', 'clothing', 'apparel'].includes(cat)) return true;
    return m.itemType === 'uniform';
  };

  const itemTypeLookup = useMemo(() => {
    const map = new Map();
    masterItems.forEach((m) => {
      const resolved = isUniformMaster(m) ? 'uniform' : 'asset';
      if (m.id) map.set(`id:${String(m.id).toLowerCase()}`, resolved);
      if (m.itemId) map.set(`id:${String(m.itemId).toLowerCase()}`, resolved);
      if (m._id) map.set(`id:${String(m._id).toLowerCase()}`, resolved);
      if (m.itemCode) map.set(`code:${String(m.itemCode).trim().toLowerCase()}`, resolved);
      if (m.itemName) map.set(`name:${String(m.itemName).trim().toLowerCase()}`, resolved);
    });
    return map;
  }, [masterItems]);

  const isUniformRecord = (item) => {
    if (!item) return false;
    const cat = (item.category || '').toLowerCase();
    if (['uniform', 'accessory', 'clothing', 'apparel'].includes(cat)) return true;
    const byId = item.itemId ? itemTypeLookup.get(`id:${String(item.itemId).toLowerCase()}`) : null;
    if (byId) return byId === 'uniform';
    const byCode = item.itemCode ? itemTypeLookup.get(`code:${String(item.itemCode).trim().toLowerCase()}`) : null;
    if (byCode) return byCode === 'uniform';
    const byName = item.itemName ? itemTypeLookup.get(`name:${String(item.itemName).trim().toLowerCase()}`) : null;
    if (byName) return byName === 'uniform';
    if (item.itemType === 'uniform' || item.requestType === 'uniform') return true;
    if (item.itemType === 'asset' || item.requestType === 'asset') return false;
    return false;
  };

  // Partitioned data scoped to the current sidebar section ('uniform' vs 'asset')
  const scopedIssuedItems = useMemo(() => {
    return issuedItems.filter((i) => (isUniformMode ? isUniformRecord(i) : !isUniformRecord(i)));
  }, [issuedItems, isUniformMode, itemTypeLookup]);

  const scopedRequests = useMemo(() => {
    return requests.filter((r) => (isUniformMode ? isUniformRecord(r) : !isUniformRecord(r)));
  }, [requests, isUniformMode, itemTypeLookup]);

  const scopedReturns = useMemo(() => {
    return returnRecords.filter((r) => (isUniformMode ? isUniformRecord(r) : !isUniformRecord(r)));
  }, [returnRecords, isUniformMode, itemTypeLookup]);

  const issuedCount = scopedIssuedItems.length;
  const requestsCount = scopedRequests.length;
  const returnCount = scopedReturns.length;
  const assignedCount = useMemo(
    () => scopedRequests.filter((r) => ['Assigned', 'Approved'].includes(r.status)).length,
    [scopedRequests]
  );

  // Dynamic Catalog Items for the chosen request type (Uniform vs Asset)
  const catalogItems = useMemo(() => {
    return masterItems.filter((m) => {
      const isUniform =
        m.itemType === 'uniform' ||
        ['uniform', 'accessory', 'clothing', 'apparel'].includes((m.category || '').toLowerCase());
      return formData.requestType === 'uniform' ? isUniform : !isUniform;
    });
  }, [masterItems, formData.requestType]);

  // Distinct Items by item name (no duplicate rows, clean catalog list)
  const distinctCatalogItems = useMemo(() => {
    const seen = new Set();
    const unique = [];
    for (const item of catalogItems) {
      const name = (item.itemName || '').trim();
      const lower = name.toLowerCase();
      if (name && !seen.has(lower)) {
        seen.add(lower);
        unique.push(item);
      }
    }
    return unique;
  }, [catalogItems]);

  // Selected Master Item object from Admin Stock
  const selectedMasterItem = useMemo(() => {
    if (!formData.itemName) return null;
    return masterItems.find(
      (m) => (m.itemName || '').toLowerCase().trim() === formData.itemName.toLowerCase().trim()
    ) || null;
  }, [formData.itemName, masterItems]);

  // Dynamic Unit of Measurement options derived from Admin Master Catalog
  const availableUnits = useMemo(() => {
    const units = Array.from(new Set(catalogItems.map((m) => m.unit).filter(Boolean)));
    if (units.length > 0) {
      return units;
    }
    return formData.requestType === 'uniform' ? ['Pcs', 'Pair', 'Set', 'Kit', 'Box'] : ['Pcs', 'Set', 'Kit', 'Box', 'Nos'];
  }, [catalogItems, formData.requestType]);

  // Dynamic Sizes derived from Admin Master Catalog for selected item + Standard Sizes
  const availableSizes = useMemo(() => {
    if (formData.requestType !== 'uniform') return ['Standard', 'N/A'];

    // 1. Sizes configured by admin for items with this exact item name
    const matchingItems = masterItems.filter(
      (m) =>
        m.itemName &&
        formData.itemName &&
        m.itemName.toLowerCase().trim() === formData.itemName.toLowerCase().trim()
    );
    const itemSpecificSizes = Array.from(new Set(matchingItems.map((m) => m.size).filter(Boolean)));

    // 2. All sizes in admin uniform inventory
    const allUniformSizes = Array.from(
      new Set(
        masterItems
          .filter((m) => m.itemType === 'uniform' || (m.category || '').toLowerCase().includes('uniform'))
          .map((m) => m.size)
          .filter(Boolean)
      )
    );

    // Combine item-specific sizes, inventory sizes, then standard sizes without duplicates
    const combined = Array.from(
      new Set([...itemSpecificSizes, ...allUniformSizes, ...STANDARD_SIZES])
    );
    return combined;
  }, [masterItems, formData.itemName, formData.requestType]);

  // Dynamic Colours derived from Admin Master Catalog for selected item + Standard Colours
  const availableColors = useMemo(() => {
    if (formData.requestType !== 'uniform') return ['Standard / N/A'];

    // 1. Colours configured by admin for items with this exact item name
    const matchingItems = masterItems.filter(
      (m) =>
        m.itemName &&
        formData.itemName &&
        m.itemName.toLowerCase().trim() === formData.itemName.toLowerCase().trim()
    );
    const itemSpecificColors = Array.from(new Set(matchingItems.map((m) => m.color).filter(Boolean)));

    // 2. All colours in admin uniform inventory
    const allUniformColors = Array.from(
      new Set(
        masterItems
          .filter((m) => m.itemType === 'uniform' || (m.category || '').toLowerCase().includes('uniform'))
          .map((m) => m.color)
          .filter(Boolean)
      )
    );

    const standardColors = [
      'Navy Blue',
      'Khaki',
      'Black',
      'White',
      'Steel Grey',
      'High-Vis Orange',
      'Fluorescent Green',
      'Standard / N/A'
    ];

    return Array.from(new Set([...itemSpecificColors, ...allUniformColors, ...standardColors]));
  }, [masterItems, formData.itemName, formData.requestType]);

  // Handle Master Item Selection in Form by Name
  const handleItemSelect = (e) => {
    const selectedName = e.target.value;
    if (!selectedName) {
      setFormData((prev) => ({
        ...prev,
        itemId: '',
        itemCode: '',
        itemName: '',
        category: prev.requestType === 'uniform' ? 'Uniform' : 'Equipment',
        brand: '',
        size: prev.requestType === 'uniform' ? '36' : 'Standard',
        color: prev.requestType === 'uniform' ? 'Navy Blue' : 'Standard',
        unit: availableUnits[0] || 'Pcs'
      }));
      return;
    }

    const item = masterItems.find(
      (m) => (m.itemName || '').trim().toLowerCase() === selectedName.trim().toLowerCase()
    );
    if (item) {
      setFormData((prev) => ({
        ...prev,
        itemId: item.id || item.itemId || item._id || '',
        itemCode: item.itemCode || '',
        itemName: item.itemName || selectedName,
        category: item.category || (prev.requestType === 'uniform' ? 'Uniform' : 'Equipment'),
        brand: item.brand || '',
        size: item.size || (prev.requestType === 'uniform' ? '36' : 'Standard'),
        color: item.color || (prev.requestType === 'uniform' ? 'Navy Blue' : 'Standard'),
        unit: item.unit || availableUnits[0] || 'Pcs'
      }));
    } else {
      setFormData((prev) => ({
        ...prev,
        itemName: selectedName
      }));
    }
  };

  // Submit Requisition Request
  const handleSubmitRequisition = async (e) => {
    e.preventDefault();
    if (!formData.itemName.trim()) {
      showToast('Please select or specify the uniform/asset item name.', 'error');
      return;
    }

    try {
      setIsSubmitting(true);
      const payload = {
        ...formData,
        employeeId,
        employeeName,
        designation: currentUser.designation || currentUser.role || 'Security Guard',
        department: currentUser.department || 'Operations',
        clientName: currentUser.clientName || activeCompany?.name || 'Central Post',
        site: currentUser.site || currentUser.workLocation || 'Main Facility'
      };

      const res = await inventoryService.createRequest(companyId, payload);
      showToast(res.message || 'Uniform/Asset request submitted successfully!', 'success');
      setIsApplyModalOpen(false);
      
      // Reset form preserving current section mode
      setFormData({
        requestType: sectionMode,
        itemId: '',
        itemCode: '',
        itemName: '',
        category: isUniformMode ? 'Uniform' : 'Equipment',
        brand: '',
        size: isUniformMode ? '36' : 'Standard',
        color: isUniformMode ? 'Navy Blue' : 'Standard',
        quantity: 1,
        unit: 'Pcs',
        reason: 'New Joining Issue',
        urgency: 'Normal',
        notes: ''
      });

      // Refresh data and switch to requests tab
      await fetchData();
      handleTabChange('requests');
    } catch (err) {
      console.error('Failed to submit asset request:', err);
      showToast(err.message || 'Failed to submit request. Please try again.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Cancel Request
  const handleCancelRequest = async (reqId) => {
    if (!window.confirm('Are you sure you want to cancel this requisition request?')) return;
    try {
      await inventoryService.deleteRequest(companyId, reqId);
      showToast('Requisition request cancelled.', 'info');
      setRequests((prev) => prev.filter((r) => r.id !== reqId && r.requestId !== reqId));
    } catch (err) {
      showToast(err.message || 'Failed to cancel request.', 'error');
    }
  };

  // Filtered List
  const filteredItems = useMemo(() => {
    return scopedIssuedItems.filter((item) => {
      if (activeTab === 'returns' || activeTab === 'requests') return false;

      if (statusFilter !== 'all') {
        if (item.status?.toLowerCase() !== statusFilter.toLowerCase()) return false;
      }

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesName = (item.itemName || '').toLowerCase().includes(q);
        const matchesCode = (item.itemCode || '').toLowerCase().includes(q);
        const matchesBrand = (item.brand || '').toLowerCase().includes(q);
        const matchesSerial = (item.serialNumber || '').toLowerCase().includes(q);
        const matchesIssueId = (item.issueId || '').toLowerCase().includes(q);
        return matchesName || matchesCode || matchesBrand || matchesSerial || matchesIssueId;
      }

      return true;
    });
  }, [scopedIssuedItems, activeTab, statusFilter, searchQuery]);

  // If Assets/Uniform tab is disabled by Company Admin in Preferences
  if (!loading && (portalAccess.enabled === false || portalAccess.allowAssetsUniform === false)) {
    return (
      <div className={styles.container}>
        <div className={styles.disabledBanner}>
          <Lock size={48} className={styles.disabledIcon} />
          <h2 className={styles.disabledTitle}>Assets & Uniform Access Disabled</h2>
          <p className={styles.disabledDesc}>
            The Assets & Uniform self-service module is currently not enabled for employees by your
            organization administrator in Company Preferences. Please contact HR or Operations Desk
            for uniform queries.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      {toast.show && (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast({ show: false, message: '', type: 'success' })}
        />
      )}

      {/* Header Section */}
      <div className={styles.headerSection}>
        <div>
          <div className={styles.eyebrow}>Employee Self-Service / Custody & Requisition</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <RequestBackButton />
            <h1 className={styles.title}>
              {isUniformMode ? (
                <Shirt size={28} className={styles.titleIcon} />
              ) : (
                <Shield size={28} className={styles.titleIcon} />
              )}
              {isFromRequestsHub && activeTab === 'requests'
                ? isUniformMode
                  ? 'My Uniform Requisitions'
                  : 'My Asset Requisitions'
                : isUniformMode
                ? 'My Uniforms'
                : 'My Assets'}
            </h1>
          </div>
          <p className={styles.subtitle}>
            {isFromRequestsHub && activeTab === 'requests'
              ? isUniformMode
                ? 'Submit new uniform or safety footwear requisitions and track admin approval status.'
                : 'Submit new equipment or asset requisitions and track admin approval status.'
              : isUniformMode
              ? 'View assigned duty uniforms, apply for new sets or size replacements, and track approval & return logs.'
              : 'View assigned company assets and equipment, apply for field gear, and track approval & return logs.'}
          </p>
        </div>

        <div className={styles.headerActions}>
          <button
            type="button"
            className={styles.applyActionBtn}
            onClick={() => setIsApplyModalOpen(true)}
          >
            <Plus size={15} strokeWidth={2.5} />
            <span>
              {isUniformMode ? 'Apply for Uniform' : 'Apply for Asset'}
            </span>
          </button>

          {!isFromRequestsHub && (
            <button
              type="button"
              className={styles.actionBtn}
              onClick={() => window.print()}
            >
              <Printer size={15} />
              <span>Print Custody Card</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Card with Tabs & Grid */}
      <div className={styles.mainCard}>
        {/* Toolbar */}
        <div className={styles.toolbar}>
          {!isFromRequestsHub && (
            <div className={styles.tabsGroup}>
              <button
                type="button"
                className={`${activeTab === 'issued' ? styles.tabBtnActive : styles.tabBtn} ${styles.tabRed}`}
                onClick={() => handleTabChange('issued')}
              >
                {isUniformMode ? <Shirt size={15} /> : <Shield size={15} />}
                <span>{isUniformMode ? 'Issued Uniforms' : 'Issued Assets'}</span>
              </button>
              <button
                type="button"
                className={`${activeTab === 'requests' ? styles.tabBtnActive : styles.tabBtn} ${styles.tabSlate}`}
                onClick={() => handleTabChange('requests')}
              >
                <FileText size={15} />
                <span>My Requests</span>
              </button>
              <button
                type="button"
                className={`${activeTab === 'returns' ? styles.tabBtnActive : styles.tabBtn} ${styles.tabPeach}`}
                onClick={() => handleTabChange('returns')}
              >
                <RotateCcw size={15} />
                <span>Return History</span>
              </button>
            </div>
          )}

          <div className={styles.filtersGroup}>
            <div className={styles.searchBox}>
              <Search size={15} className={styles.searchIcon} />
              <input
                type="text"
                className={styles.searchInput}
                placeholder="Search item, code, brand, serial..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>

            {activeTab !== 'returns' && activeTab !== 'requests' && (
              <select
                className={styles.selectInput}
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="all">All Statuses</option>
                <option value="Issued">Issued</option>
                <option value="Active">Active</option>
                <option value="Returned">Returned</option>
              </select>
            )}
          </div>
        </div>

        {/* 1. MY REQUESTS TAB */}
        {activeTab === 'requests' ? (() => {
          const displayedRequests = scopedRequests.filter((req) => {
            if (searchQuery.trim()) {
              const q = searchQuery.toLowerCase();
              if (!`${req.requestId || ''} ${req.itemName || ''} ${req.category || ''} ${req.reason || ''}`.toLowerCase().includes(q)) {
                return false;
              }
            }
            return true;
          });
          return (
          <div style={{ padding: '20px' }}>
            {displayedRequests.length === 0 ? (
              <div className={styles.emptyState}>
                <div className={styles.emptyIcon}>
                  <FileText size={28} />
                </div>
                <h3 className={styles.emptyTitle}>No {isUniformMode ? 'Uniform' : 'Asset'} Requisitions Yet</h3>
                <p className={styles.emptyDesc}>
                  {isUniformMode
                    ? 'Need a new security uniform, cap, belt, or replacement shoes? Click "Apply for Uniform" above to submit a requisition to Admin.'
                    : 'Need a flashlight, walkie-talkie, ID card, or safety equipment? Click "Apply for Asset" above to submit a requisition to Admin.'}
                </p>
                <button
                  type="button"
                  className={styles.applyActionBtn}
                  style={{ marginTop: '8px' }}
                  onClick={() => setIsApplyModalOpen(true)}
                >
                  <Plus size={15} /> Apply Now
                </button>
              </div>
            ) : (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>Item & Category</th>
                      <th>Size / Qty</th>
                      <th>Reason</th>
                      <th>Urgency</th>
                      <th>Request Date</th>
                      <th>Status</th>
                      <th style={{ textAlign: 'right' }}>Action / Remarks</th>
                    </tr>
                  </thead>
                  <tbody>
                    {displayedRequests.map((req) => {
                      const isPending = req.status === 'Pending Review';
                      const isApproved = req.status === 'Approved';
                      const isAssigned = req.status === 'Assigned';

                      return (
                        <tr key={req.id || req._id || req.requestId}>
                          <td>
                            <strong className={styles.tableItemTitle}>{req.itemName}</strong>
                            <div className={styles.tableSub}>
                              {req.category} {req.brand ? `• ${req.brand}` : ''}
                            </div>
                          </td>
                          <td>
                            <strong>{req.size || 'Free Size'}</strong> ({req.quantity} {req.unit || 'Pcs'})
                          </td>
                          <td>{req.reason}</td>
                          <td>
                            <span
                              className={
                                req.urgency === 'Urgent'
                                  ? styles.urgencyUrgent
                                  : req.urgency === 'High'
                                  ? styles.urgencyHigh
                                  : styles.urgencyNormal
                              }
                            >
                              {req.urgency || 'Normal'}
                            </span>
                          </td>
                          <td>{req.requestDate || '—'}</td>
                          <td>
                            <StatusBadge status={req.status || 'Pending Review'} />
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            {isPending ? (
                              <button
                                type="button"
                                className={styles.cancelActionBtn}
                                onClick={() => handleCancelRequest(req.id || req.requestId)}
                                title="Cancel this pending request"
                              >
                                <Trash2 size={14} /> Cancel
                              </button>
                            ) : (
                              <span className={styles.tableSub}>
                                {req.adminRemarks || (isAssigned ? 'Item Assigned' : isApproved ? 'Approved by Admin' : 'Closed')}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
          );
        })() : activeTab === 'returns' ? (
          /* 2. RETURN HISTORY TAB */
          <div style={{ padding: '20px' }}>
            {scopedReturns.length === 0 ? (
              <div className={styles.emptyState}>
                <div className={styles.emptyIcon}>
                  <RotateCcw size={28} />
                </div>
                <h3 className={styles.emptyTitle}>No Returned {isUniformMode ? 'Uniforms' : 'Assets'} Found</h3>
                <p className={styles.emptyDesc}>
                  You have not surrendered or returned any {isUniformMode ? 'uniform' : 'asset or equipment'} items yet.
                </p>
              </div>
            ) : (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>Item Name & Code</th>
                      <th>Return Date</th>
                      <th>Returned Condition</th>
                      <th>Quantity</th>
                      <th>Received By</th>
                    </tr>
                  </thead>
                  <tbody>
                    {scopedReturns.map((ret) => (
                      <tr key={ret.id || ret._id}>
                        <td>
                          <strong className={styles.tableItemTitle}>{ret.itemName}</strong>
                          <div className={styles.tableSub}>{ret.itemCode}</div>
                        </td>
                        <td>{ret.returnDate || '—'}</td>
                        <td>
                          <StatusBadge status={ret.condition || 'Good'} />
                        </td>
                        <td>
                          <strong>{ret.quantity || 1} {ret.unit || 'Pcs'}</strong>
                        </td>
                        <td>{ret.receivedBy || 'Logistics Admin'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : (
          /* 3. ISSUED ASSETS & UNIFORMS TABLE */
          <div style={{ padding: '20px' }}>
            {filteredItems.length === 0 ? (
              <div className={styles.emptyState}>
                <div className={styles.emptyIcon}>
                  <Package size={28} />
                </div>
                <h3 className={styles.emptyTitle}>No Issued {isUniformMode ? 'Uniforms' : 'Assets'} Match Filter</h3>
                <p className={styles.emptyDesc}>
                  Try clearing your search query or submit an application if you need {isUniformMode ? 'uniform' : 'asset'} items.
                </p>
                <button
                  type="button"
                  className={styles.applyActionBtn}
                  style={{ marginTop: '8px' }}
                  onClick={() => setIsApplyModalOpen(true)}
                >
                  <Plus size={15} /> {isUniformMode ? 'Apply for Uniform' : 'Apply for Asset'}
                </button>
              </div>
            ) : (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>{isUniformMode ? 'Uniform Item' : 'Asset Item'}</th>
                      <th>Quantity</th>
                      <th>{isUniformMode ? 'Size / Color' : 'Serial / Spec'}</th>
                      <th>Issued Date</th>
                      <th>Condition</th>
                      <th>Status</th>
                      <th style={{ textAlign: 'right' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredItems.map((item) => {
                      const ItemIcon = getItemIcon(item.category, item.itemType);
                      return (
                        <tr key={item.id || item._id || item.issueId}>
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                              <div className={styles.itemIconCircle}>
                                <ItemIcon size={18} />
                              </div>
                              <div>
                                <strong className={styles.tableItemTitle}>{item.itemName}</strong>
                                <div className={styles.tableSub}>
                                  {[item.itemCode, item.brand || 'NovaGear'].filter(Boolean).join(' • ')}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td>
                            <span className={styles.qtyBadge}>
                              {item.quantity} {item.unit || 'Pcs'}
                            </span>
                          </td>
                          <td>
                            {isUniformMode ? (
                              <>
                                <strong>{item.size || 'Free Size'}</strong>
                                {item.color && <div className={styles.tableSub}>{item.color}</div>}
                              </>
                            ) : (
                              <>
                                <strong>{item.serialNumber || item.size || 'Standard'}</strong>
                                {item.color && <div className={styles.tableSub}>{item.color}</div>}
                              </>
                            )}
                          </td>
                          <td>{item.issueDate || '—'}</td>
                          <td>{item.condition || 'Brand New'}</td>
                          <td>
                            <StatusBadge status={item.status || 'Issued'} />
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            <button
                              type="button"
                              className={styles.viewTableBtn}
                              onClick={() => setSelectedItem(item)}
                            >
                              <Eye size={14} />
                              <span>View Details</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Uniform & Safety Care Policy Callout */}
      <div className={styles.policyCard}>
        <Info size={22} className={styles.policyIcon} />
        <div className={styles.policyContent}>
          <h4>Guard Uniform & Asset Custody Guidelines</h4>
          <p>
            Issued uniforms, badges, flashlights and tactical gear remain the property of the
            organization. Security personnel are responsible for the daily maintenance, cleanliness,
            and secure custody of all assigned assets.
          </p>
          <ul className={styles.policyList}>
            <li>Wear clean, pressed uniforms and official photo badge on duty at all times.</li>
            <li>Report damaged, lost, or malfunctioning equipment to your Site Supervisor immediately.</li>
            <li>Submit a Requisition Request whenever replacement or size exchange is needed.</li>
            <li>All issued equipment must be returned to HR/Logistics upon transfer or separation.</li>
          </ul>
        </div>
      </div>

      {/* =========================================================================
          MODAL 1: APPLY FOR UNIFORM / ASSET REQUISITION FORM
          ========================================================================= */}
      {isApplyModalOpen && (
        <div className={styles.modalBackdrop} onClick={() => !isSubmitting && setIsApplyModalOpen(false)}>
          <div className={styles.modalContent} style={{ maxWidth: '640px' }} onClick={(e) => e.stopPropagation()}>
            <div className={styles.modalHeader}>
              <h3 className={styles.modalTitle}>
                <Plus size={18} style={{ color: '#2563eb', verticalAlign: 'middle', marginRight: 6 }} />
                {isUniformMode ? 'Apply for Uniform Requisition' : 'Apply for Asset Requisition'}
              </h3>
              <button
                type="button"
                className={styles.modalCloseBtn}
                disabled={isSubmitting}
                onClick={() => setIsApplyModalOpen(false)}
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSubmitRequisition}>
              <div className={styles.modalBody}>

                {/* 2. Select from Master Catalog added by Admin */}
                <div className={styles.formGroup}>
                  <label className={styles.formLabel}>
                    Select {formData.requestType === 'uniform' ? 'Uniform Item' : 'Asset Item'} (Added by Admin) <span className={styles.requiredStar}>*</span>
                  </label>
                  <select
                    className={styles.formSelect}
                    value={formData.itemName}
                    onChange={handleItemSelect}
                  >
                    <option value="">
                      -- Choose {formData.requestType === 'uniform' ? 'Uniform Item' : 'Asset Item'} --
                    </option>
                    {distinctCatalogItems.map((m) => (
                      <option key={m.itemName} value={m.itemName}>
                        {m.itemName}
                      </option>
                    ))}
                  </select>
                </div>

                {/* 3. Item Name & Category */}
                <div className={styles.formRow}>
                  <div className={styles.formGroup}>
                    <label className={styles.formLabel}>
                      Item Name <span className={styles.requiredStar}>*</span>
                    </label>
                    <input
                      type="text"
                      className={styles.formInput}
                      placeholder={formData.requestType === 'uniform' ? 'e.g. Guard Shirt, Trousers, Peak Cap' : 'e.g. Torch, Walkie Talkie, Safety Vest, ID Card'}
                      value={formData.itemName}
                      required
                      onChange={(e) => setFormData({ ...formData, itemName: e.target.value })}
                    />
                  </div>

                  <div className={styles.formGroup}>
                    <label className={styles.formLabel}>
                      Category <span className={styles.requiredStar}>*</span>
                    </label>
                    {formData.requestType === 'uniform' ? (
                      <select
                        className={styles.formSelect}
                        value={formData.category}
                        onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                      >
                        <option value="Uniform">Uniform</option>
                        <option value="Accessory">Accessory</option>
                        <option value="Clothing">Clothing</option>
                      </select>
                    ) : (
                      <select
                        className={styles.formSelect}
                        value={formData.category}
                        onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                      >
                        <option value="Equipment">Equipment</option>
                        <option value="Safety Gear">Safety Gear</option>
                        <option value="ID Card">ID Card</option>
                        <option value="Security Kit">Security Kit</option>
                        <option value="Other">Other Asset</option>
                      </select>
                    )}
                  </div>
                </div>

                {/* 4. UNIFORM ONLY: Size and Colour */}
                {formData.requestType === 'uniform' && (
                  <div className={styles.formRow}>
                    <div className={styles.formGroup}>
                      <label className={styles.formLabel}>
                        Size Required <span className={styles.requiredStar}>*</span>
                      </label>
                      <select
                        className={styles.formSelect}
                        value={formData.size}
                        onChange={(e) => setFormData({ ...formData, size: e.target.value })}
                      >
                        {availableSizes.map((sz) => (
                          <option key={sz} value={sz}>
                            {sz}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className={styles.formGroup}>
                      <label className={styles.formLabel}>
                        Colour <span className={styles.requiredStar}>*</span>
                      </label>
                      <select
                        className={styles.formSelect}
                        value={formData.color}
                        onChange={(e) => setFormData({ ...formData, color: e.target.value })}
                      >
                        {availableColors.map((col) => (
                          <option key={col} value={col}>
                            {col}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}

                {/* 5. Quantity & Unit of Measurement */}
                <div className={styles.formRow}>
                  <div className={styles.formGroup}>
                    <label className={styles.formLabel}>
                      Quantity <span className={styles.requiredStar}>*</span>
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="20"
                      className={styles.formInput}
                      value={formData.quantity}
                      required
                      onChange={(e) => setFormData({ ...formData, quantity: parseInt(e.target.value, 10) || 1 })}
                    />
                  </div>

                  <div className={styles.formGroup}>
                    <label className={styles.formLabel}>
                      Unit of Measurement <span className={styles.requiredStar}>*</span>
                    </label>
                    <select
                      className={styles.formSelect}
                      value={formData.unit}
                      onChange={(e) => setFormData({ ...formData, unit: e.target.value })}
                    >
                      {availableUnits.map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* 6. Reason & Urgency Priority */}
                <div className={styles.formRow}>
                  <div className={styles.formGroup}>
                    <label className={styles.formLabel}>
                      Reason for Requisition <span className={styles.requiredStar}>*</span>
                    </label>
                    <select
                      className={styles.formSelect}
                      value={formData.reason}
                      onChange={(e) => setFormData({ ...formData, reason: e.target.value })}
                    >
                      {REQUISITION_REASONS.map((rsn) => (
                        <option key={rsn} value={rsn}>{rsn}</option>
                      ))}
                    </select>
                  </div>

                  <div className={styles.formGroup}>
                    <label className={styles.formLabel}>
                      Urgency Priority <span className={styles.requiredStar}>*</span>
                    </label>
                    <select
                      className={styles.formSelect}
                      value={formData.urgency}
                      onChange={(e) => setFormData({ ...formData, urgency: e.target.value })}
                    >
                      <option value="Normal">Normal (Routine Cycle)</option>
                      <option value="High">High (Immediate Duty Deployment)</option>
                      <option value="Urgent">Urgent (Damaged / Lost Critical Gear)</option>
                    </select>
                  </div>
                </div>

                {/* 7. Notes & Measurements */}
                <div className={styles.formGroup}>
                  <label className={styles.formLabel}>
                    Additional Notes / Measurements / Details
                  </label>
                  <textarea
                    className={styles.formTextarea}
                    placeholder="Provide additional details regarding replacement reasons, fitting requirements, or specific requests..."
                    value={formData.notes}
                    onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  />
                </div>
              </div>

              <div className={styles.modalFooter}>
                <button
                  type="button"
                  className={styles.btnSecondary}
                  disabled={isSubmitting}
                  onClick={() => setIsApplyModalOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className={styles.btnPrimary}
                  disabled={isSubmitting}
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 size={15} style={{ animation: 'spin 1s linear infinite' }} />
                      <span>Submitting Request...</span>
                    </>
                  ) : (
                    <>
                      <Send size={14} />
                      <span>Submit Requisition</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =========================================================================
          MODAL 2: VIEW CUSTODY DETAILS MODAL
          ========================================================================= */}
      {selectedItem && (
        <div className={styles.modalBackdrop} onClick={() => setSelectedItem(null)}>
          <div className={styles.modalContent} onClick={(e) => e.stopPropagation()}>
            <div className={styles.modalHeader}>
              <h3 className={styles.modalTitle}>Asset & Uniform Custody Record</h3>
              <button
                type="button"
                className={styles.modalCloseBtn}
                onClick={() => setSelectedItem(null)}
              >
                <X size={18} />
              </button>
            </div>

            <div className={styles.modalBody}>
              <div style={{ display: 'flex', gap: '14px', alignItems: 'center' }}>
                <div className={styles.itemIconCircle} style={{ width: '48px', height: '48px' }}>
                  {React.createElement(getItemIcon(selectedItem.category, selectedItem.itemType), { size: 24 })}
                </div>
                <div>
                  <h4 style={{ margin: '0 0 4px 0', fontSize: '16px', color: '#0f172a' }}>
                    {selectedItem.itemName}
                  </h4>
                  <div style={{ fontSize: '12px', color: '#64748b' }}>
                    Code: <strong style={{ color: '#0f172a' }}>{selectedItem.itemCode}</strong> | Issue ID:{' '}
                    <strong>{selectedItem.issueId}</strong>
                  </div>
                </div>
              </div>

              <div className={styles.modalGrid}>
                <div className={styles.detailRow}>
                  <span className={styles.detailLabel}>Category</span>
                  <span className={styles.detailValue}>{selectedItem.category || 'Uniform'}</span>
                </div>
                <div className={styles.detailRow}>
                  <span className={styles.detailLabel}>Brand</span>
                  <span className={styles.detailValue}>{selectedItem.brand || 'NovaGear'}</span>
                </div>
                <div className={styles.detailRow}>
                  <span className={styles.detailLabel}>Size</span>
                  <span className={styles.detailValue}>{selectedItem.size || 'Standard'}</span>
                </div>
                <div className={styles.detailRow}>
                  <span className={styles.detailLabel}>Color</span>
                  <span className={styles.detailValue}>{selectedItem.color || 'Standard'}</span>
                </div>
                <div className={styles.detailRow}>
                  <span className={styles.detailLabel}>Quantity</span>
                  <span className={styles.detailValue}>{selectedItem.quantity} {selectedItem.unit || 'Pcs'}</span>
                </div>
                <div className={styles.detailRow}>
                  <span className={styles.detailLabel}>Issued Condition</span>
                  <span className={styles.detailValue}>{selectedItem.condition || 'Brand New'}</span>
                </div>
                <div className={styles.detailRow}>
                  <span className={styles.detailLabel}>Issued Date</span>
                  <span className={styles.detailValue}>{selectedItem.issueDate || '—'}</span>
                </div>
                <div className={styles.detailRow}>
                  <span className={styles.detailLabel}>Issued By</span>
                  <span className={styles.detailValue}>{selectedItem.issuedBy || 'Logistics Admin'}</span>
                </div>
                {selectedItem.serialNumber && (
                  <div className={styles.detailRow} style={{ gridColumn: 'span 2' }}>
                    <span className={styles.detailLabel}>Asset Serial / RFID Tag</span>
                    <span className={styles.detailValue} style={{ fontFamily: 'monospace' }}>
                      {selectedItem.serialNumber}
                    </span>
                  </div>
                )}
                {selectedItem.remarks && (
                  <div className={styles.detailRow} style={{ gridColumn: 'span 2' }}>
                    <span className={styles.detailLabel}>Issuance Remarks</span>
                    <span className={styles.detailValue}>{selectedItem.remarks}</span>
                  </div>
                )}
              </div>

              <div style={{ background: '#f8fafc', padding: '12px', borderRadius: '8px', fontSize: '12px', color: '#475569' }}>
                <strong>Digital Custody Status:</strong> Acknowledged & Signed by {employeeName}. Return due upon reassignment or separation clearance.
              </div>
            </div>

            <div className={styles.modalFooter}>
              <button
                type="button"
                className={styles.btnSecondary}
                onClick={() => setSelectedItem(null)}
              >
                Close
              </button>
              <button
                type="button"
                className={styles.btnPrimary}
                onClick={() => {
                  showToast('Custody acknowledgment statement downloaded.', 'success');
                  setSelectedItem(null);
                }}
              >
                <Download size={14} />
                <span>Download Receipt</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

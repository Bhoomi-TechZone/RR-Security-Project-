import React, { useMemo, useState, useEffect, useCallback, useRef } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Download, MoreVertical, Package, PackageCheck, PackageOpen, Plus,
  RotateCcw, Search, X, AlertTriangle, ShieldCheck, DollarSign,
  ArrowRightLeft, FileSpreadsheet, User, Eye, Edit3, ArrowUpRight, ShieldAlert, CheckCircle,
  Shirt, Shield, Trash2, Loader2, ChevronDown
} from 'lucide-react';
import AdminLayout from '../../components/layout/AdminLayout';
import EmptyState from '../../components/common/EmptyState';
import Pagination from '../../components/common/Pagination';
import Toast from '../../components/common/Toast';
import StatusBadge from '../../components/common/StatusBadge';
import RequestBackButton from '../../components/common/RequestBackButton';
import {
  INVENTORY_CATEGORIES,
  INVENTORY_SIZES,
  INVENTORY_COLORS,
  INVENTORY_UNITS
} from '../../data/inventoryMasterData';
import { useCompany } from '../../context/CompanyContext';
import { usePermissions } from '../../context/PermissionContext';
import inventoryService from '../../services/inventoryService';

import InventoryItemModal from '../../components/inventory/InventoryItemModal';
import InventoryIssueModal from '../../components/inventory/InventoryIssueModal';
import InventoryReturnModal from '../../components/inventory/InventoryReturnModal';
import EmployeeAssetModal from '../../components/inventory/EmployeeAssetModal';
import AssetClearanceModal from '../../components/inventory/AssetClearanceModal';
import StockMovementTable from '../../components/inventory/StockMovementTable';
import InventoryReportsModal from '../../components/inventory/InventoryReportsModal';
import InventoryDetailsDrawer from '../../components/inventory/InventoryDetailsDrawer';
import RequisitionDetailsModal from '../../components/inventory/RequisitionDetailsModal';

import styles from './Inventory.module.css';

const PAGE_SIZE = 8;

const formatDate = (value) => {
  if (!value) return '—';
  try {
    return new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(`${value}T00:00:00`));
  } catch {
    return value;
  }
};

const stockStatus = (item) => {
  if (item.status === 'Inactive') return 'inactive';
  if ((item.availableQuantity ?? 0) === 0) return 'out-of-stock';
  if ((item.availableQuantity ?? 0) <= (item.minimumStock ?? 0)) return 'low-stock';
  return 'in-stock';
};

const formatStatusText = (status) => {
  switch (status) {
    case 'in-stock':
    case 'In Stock':
      return 'In Stock';
    case 'low-stock':
    case 'Low Stock':
      return 'Low Stock';
    case 'out-of-stock':
    case 'Out of Stock':
      return 'Out of Stock';
    case 'inactive':
    case 'Inactive':
      return 'Inactive';
    case 'Issued':
      return 'Issued';
    case 'Partially Returned':
      return 'Partially Returned';
    case 'Returned':
    case 'Fully Returned':
      return 'Returned';
    case 'Damaged':
      return 'Damaged';
    case 'Lost':
      return 'Lost';
    default:
      return status;
  }
};

const getStatusBadgeClass = (status) => {
  const norm = String(status).toLowerCase();
  if (norm.includes('in-stock') || norm === 'in stock' || norm === 'good' || norm === 'fully cleared' || norm === 'returned' || norm === 'fully returned') {
    return styles.inStock;
  }
  if (norm.includes('low-stock') || norm === 'low stock' || norm.includes('partial') || norm === 'partially cleared' || norm === 'damaged') {
    return styles.lowStock;
  }
  if (norm.includes('out-of-stock') || norm === 'out of stock' || norm === 'lost' || norm === 'pending' || norm === 'inactive') {
    return styles.outStock;
  }
  return styles.inStock;
};

// Filters Bar
function Filters({ values, setValue, onReset, inventoryType = 'uniform' }) {
  const categories = inventoryType === 'uniform'
    ? ['Uniform', 'Accessory', 'Clothing']
    : ['Equipment', 'ID Card', 'Safety Gear', 'Security Kit', 'Other'];

  return (
    <div className={styles.filterCard}>
      <div className={styles.filterGrid}>
        <div className={styles.field}>
          <label className={styles.fieldLabel}>Search Master / Register</label>
          <div className={styles.searchBox}>
            <Search size={16} />
            <input
              className={styles.input}
              value={values.search}
              onChange={(e) => setValue('search', e.target.value)}
              placeholder={inventoryType === 'uniform' ? 'Search uniform name, vendor, size, brand...' : 'Search asset name, serial, brand, code...'}
            />
          </div>
        </div>

        <div className={styles.field}>
          <label className={styles.fieldLabel}>Category</label>
          <select
            className={styles.select}
            value={values.category}
            onChange={(e) => setValue('category', e.target.value)}
          >
            <option value="">All Categories</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        {inventoryType === 'uniform' && (
          <div className={styles.field}>
            <label className={styles.fieldLabel}>Size Filter</label>
            <select
              className={styles.select}
              value={values.size}
              onChange={(e) => setValue('size', e.target.value)}
            >
              <option value="">All Sizes</option>
              {INVENTORY_SIZES.map((sz) => (
                <option key={sz} value={sz}>
                  {sz}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className={styles.field}>
          <label className={styles.fieldLabel}>Stock Status</label>
          <select
            className={styles.select}
            value={values.status}
            onChange={(e) => setValue('status', e.target.value)}
          >
            <option value="">All Statuses</option>
            <option value="in-stock">In Stock</option>
            <option value="low-stock">Low Stock Alert</option>
            <option value="out-of-stock">Out of Stock</option>
            <option value="inactive">Inactive Master</option>
          </select>
        </div>

        <button type="button" className={styles.resetButton} onClick={onReset}>
          Reset Filters
        </button>
      </div>
    </div>
  );
}

function DeleteItemConfirmModal({ isOpen, item, isDeleting, onClose, onConfirm }) {
  if (!isOpen || !item) return null;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(15, 23, 42, 0.45)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1060,
        padding: 16
      }}
      role="dialog"
      aria-modal="true"
    >
      <div
        style={{
          background: 'var(--surface, #ffffff)',
          borderRadius: 14,
          padding: '24px',
          maxWidth: 440,
          width: '100%',
          boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)',
          border: '1px solid var(--border-color, #e2e8f0)'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
          <div
            style={{
              width: 42,
              height: 42,
              borderRadius: '50%',
              background: '#fef2f2',
              color: '#ef4444',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
          >
            <Trash2 size={22} />
          </div>
          <div>
            <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 600, color: 'var(--text-main, #0f172a)' }}>
              Delete Inventory Item
            </h3>
            <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-muted, #64748b)' }}>
              Permanent database deletion
            </p>
          </div>
        </div>

        <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary, #334155)', lineHeight: 1.5, marginBottom: 20 }}>
          Are you sure you want to delete <strong>"{item.itemName}"</strong> ({item.itemCode || item.itemId}) from the database? This action cannot be undone.
        </p>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <button
            type="button"
            onClick={onClose}
            disabled={isDeleting}
            style={{
              padding: '8px 16px',
              borderRadius: 8,
              border: '1px solid var(--border-color, #e2e8f0)',
              background: '#fff',
              color: 'var(--text-main, #334155)',
              fontWeight: 500,
              cursor: isDeleting ? 'not-allowed' : 'pointer'
            }}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isDeleting}
            style={{
              padding: '8px 18px',
              borderRadius: 8,
              border: 'none',
              background: '#ef4444',
              color: '#fff',
              fontWeight: 600,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              cursor: isDeleting ? 'not-allowed' : 'pointer'
            }}
          >
            {isDeleting && <Loader2 size={16} style={{ animation: 'spin 1s linear infinite' }} />}
            {isDeleting ? 'Deleting...' : 'Delete Master Item'}
          </button>
        </div>
      </div>
    </div>
  );
}

// 1. Enhanced Stock Table
function StockTable({ rows, onView, onEdit, onIssue, onToggleStatus, onDelete, inventoryType = 'uniform' }) {
  const [openMenuId, setOpenMenuId] = useState(null);
  const menuContainerRef = useRef(null);
  const isUniform = inventoryType === 'uniform';

  useEffect(() => {
    const handleOutsideClick = (event) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(event.target)) {
        setOpenMenuId(null);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  return (
    <div className={styles.tableCard} ref={menuContainerRef}>
      <div className={styles.tableWrapper}>
        <table className={styles.table}>
          <thead>
            {isUniform ? (
              <tr>
                <th>Uniform Item</th>
                <th>Category</th>
                <th>Size</th>
                <th>Available Stock</th>
                <th>Issued</th>
                <th>Purchase Rate</th>
                <th>Stock Value</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            ) : (
              <tr>
                <th>Asset Item</th>
                <th>Category</th>
                <th>Available Stock</th>
                <th>Issued</th>
                <th>Purchase Rate</th>
                <th>Stock Value</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            )}
          </thead>
          <tbody>
            {rows.map((item) => {
              const status = stockStatus(item);
              const currentStock = Number(item.availableQuantity ?? 0);
              const rate = Number(item.purchaseRate ?? 0);
              const stockValue = currentStock * rate;
              const isLow = currentStock <= (item.minimumStock ?? 0);
              const rowId = item.id || item.itemId;
              const subDetails = isUniform
                ? [item.vendorName || item.vendor, item.color].filter(Boolean).join(' • ')
                : [item.itemCode || item.itemId, item.brand].filter(Boolean).join(' • ');

              return (
                <tr key={rowId}>
                  <td>
                    <div className={styles.itemCell}>
                      <span className={styles.itemIcon}>
                        {isUniform ? <Shirt size={18} /> : <Shield size={18} />}
                      </span>
                      <div>
                        <strong className={styles.itemTitle}>{item.itemName}</strong>
                        {subDetails && <span className={styles.cellSub}>{subDetails}</span>}
                      </div>
                    </div>
                  </td>

                  <td>
                    <span className={styles.categoryBadge}>{item.category}</span>
                  </td>

                  {isUniform && (
                    <td>
                      <span className={styles.sizeTag}>{item.size || 'Free Size'}</span>
                    </td>
                  )}

                  <td>
                    <span className={isLow ? styles.textDanger : styles.available}>
                      {currentStock} {item.unit || 'Pcs'}
                    </span>
                  </td>
                  <td className={styles.issuedCell}>{item.issuedQuantity ?? 0} {item.unit || 'Pcs'}</td>
                  <td className={styles.rateCell}>₹{rate.toLocaleString('en-IN')}</td>
                  <td>
                    <strong className={styles.valueHighlight}>₹{stockValue.toLocaleString('en-IN')}</strong>
                  </td>

                  <td>
                    <span className={`${styles.statusBadge} ${getStatusBadgeClass(status)}`}>
                      {formatStatusText(status)}
                    </span>
                  </td>
                  <td className={styles.actionCell}>
                    <button
                      type="button"
                      className={styles.optionsButton}
                      aria-label="Open options"
                      aria-expanded={openMenuId === rowId}
                      onClick={() => setOpenMenuId(openMenuId === rowId ? null : rowId)}
                    >
                      <span>Options</span>
                      <ChevronDown size={15} />
                    </button>
                    {openMenuId === rowId && (
                      <div className={styles.actionMenu}>
                        <button
                          type="button"
                          onClick={() => {
                            onView(item);
                            setOpenMenuId(null);
                          }}
                        >
                          <Eye size={15} style={{ marginRight: 8 }} /> View Stock Details
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onEdit(item);
                            setOpenMenuId(null);
                          }}
                        >
                          <Edit3 size={15} style={{ marginRight: 8 }} /> Edit Item Master
                        </button>
                        {currentStock > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              onIssue(item);
                              setOpenMenuId(null);
                            }}
                          >
                            <ArrowUpRight size={15} style={{ marginRight: 8 }} /> Issue to Employee
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            onToggleStatus(item);
                            setOpenMenuId(null);
                          }}
                        >
                          {item.status === 'Inactive' ? 'Activate Item' : 'Deactivate Item'}
                        </button>
                        {onDelete && (
                          <button
                            type="button"
                            style={{ color: '#ef4444' }}
                            onClick={() => {
                              onDelete(item);
                              setOpenMenuId(null);
                            }}
                          >
                            <Trash2 size={15} style={{ marginRight: 8 }} /> Delete Item Master
                          </button>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}


// 2. Enhanced Issued Items Register Table
function IssuedTable({ rows, onViewEmployee, onReturn, onEdit, onDelete, onReceipt }) {
  const [openMenuId, setOpenMenuId] = useState(null);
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

  return (
    <div className={styles.tableCard} ref={menuContainerRef}>
      <div className={styles.tableWrapper}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Employee</th>
              <th>Client & Site</th>
              <th>Item & Category</th>
              <th>Quantity</th>
              <th>Issue Date</th>
              <th>Total Amount</th>
              <th>Status</th>
              <th style={{ textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((item) => {
              const pending = item.pendingQuantity ?? (item.quantity - (item.returnedQuantity || 0));
              const rate = item.rate || item.issueRate || 450;
              const totalAmount = item.totalAmount ?? ((item.quantity || 1) * rate);

              return (
                <tr key={item.id}>
                  <td>
                    <div
                      className={styles.employeeCell}
                      onClick={() => onViewEmployee(item)}
                      role="button"
                      style={{ cursor: 'pointer' }}
                      title="Click to view Employee Asset Profile"
                    >
                      <span className={styles.avatar}>{item.initials || 'EM'}</span>
                      <div>
                        <strong className={styles.empLink}>{item.employeeName}</strong>
                        <span className={styles.cellSub}>{item.employeeId}</span>
                      </div>
                    </div>
                  </td>
                  <td>
                    <strong className={styles.itemTitle}>{item.clientName || 'ABC Security'}</strong>
                    <span className={styles.cellSub}>{item.site || 'Site A'}</span>
                  </td>
                  <td>
                    <strong className={styles.itemTitle}>{item.itemName}</strong>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4 }}>
                      <span className={styles.categoryBadge}>{item.category}</span>
                      {item.size && <span className={styles.sizeTag}>{item.size}</span>}
                    </div>
                  </td>
                  <td>
                    <strong className={styles.itemTitle}>{item.quantity}</strong>
                    {pending > 0 && <span className={styles.pendingHint}>{pending} pending</span>}
                  </td>
                  <td className={styles.issuedCell}>{formatDate(item.issueDate)}</td>
                  <td>
                    <strong className={styles.valueHighlight}>₹{totalAmount.toLocaleString('en-IN')}</strong>
                    <span className={styles.cellSub}>Rate: ₹{rate}</span>
                  </td>
                  <td>
                    <span className={`${styles.statusBadge} ${getStatusBadgeClass(item.status)}`}>
                      {item.status}
                    </span>
                  </td>
                  <td className={styles.actionCell}>
                    <button
                      type="button"
                      className={styles.optionsButton}
                      aria-label="Open options"
                      aria-expanded={openMenuId === item.id}
                      onClick={() => setOpenMenuId(openMenuId === item.id ? null : item.id)}
                    >
                      <span>Options</span>
                      <ChevronDown size={15} />
                    </button>
                    {openMenuId === item.id && (
                      <div className={styles.actionMenu}>
                        <button
                          type="button"
                          onClick={() => {
                            onEdit(item);
                            setOpenMenuId(null);
                          }}
                        >
                          <Edit3 size={15} style={{ marginRight: 8 }} /> Edit Issue Record
                        </button>
                        {pending > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              onReturn(item);
                              setOpenMenuId(null);
                            }}
                          >
                            <RotateCcw size={15} style={{ marginRight: 8 }} /> Return Item to Stock
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            onViewEmployee(item);
                            setOpenMenuId(null);
                          }}
                        >
                          <User size={15} style={{ marginRight: 8 }} /> View Employee Assets
                        </button>
                        <button
                          type="button"
                          style={{ color: 'var(--danger, #dc2626)' }}
                          onClick={() => {
                            onDelete(item);
                            setOpenMenuId(null);
                          }}
                        >
                          <Trash2 size={15} style={{ marginRight: 8, color: 'var(--danger, #dc2626)' }} /> Delete Issue Record
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// 3. Enhanced Return History Table
function ReturnTable({ rows }) {
  return (
    <div className={styles.tableCard}>
      <div className={styles.tableWrapper}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Employee</th>
              <th>Item & Category</th>
              <th>Returned Qty</th>
              <th>Return Date</th>
              <th>Condition</th>
              <th>Total Value</th>
              <th>Remarks</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((item) => (
              <tr key={item.id}>
                <td>
                  <strong className={styles.itemTitle}>{item.employeeName}</strong>
                  <span className={styles.cellSub}>{item.employeeId}</span>
                </td>
                <td>
                  <strong className={styles.itemTitle}>{item.itemName}</strong>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4 }}>
                    <span className={styles.categoryBadge}>{item.category}</span>
                    {item.size && <span className={styles.sizeTag}>{item.size}</span>}
                  </div>
                </td>
                <td>
                  <span className={styles.available}>{item.returnedQuantity || item.quantity}</span>
                </td>
                <td className={styles.issuedCell}>{formatDate(item.returnDate)}</td>
                <td>
                  <span className={`${styles.statusBadge} ${getStatusBadgeClass(item.condition)}`}>
                    {item.condition}
                  </span>
                </td>
                <td>
                  <strong className={styles.valueHighlight}>
                    ₹{(item.totalReturnValue || (item.returnedQuantity * (item.returnValue || 450))).toLocaleString('en-IN')}
                  </strong>
                </td>
                <td className={styles.remarksCell}>{item.remarks || 'Returned'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// 4. Employee Exit Clearance Register Table
function ClearanceTable({ rows, onInspectClearance }) {
  return (
    <div className={styles.tableCard}>
      <div className={styles.tableWrapper}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Employee</th>
              <th>Client / Site</th>
              <th>Exit Date</th>
              <th>Assigned Items</th>
              <th>Pending Returns</th>
              <th>Clearance Status</th>
              <th style={{ textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => {
              const pendingCount = c.assignedAssets.reduce((sum, a) => sum + (a.pendingQty || 0), 0);
              const initials = (c.employeeName || 'EM')
                .split(' ')
                .map((w) => w[0])
                .join('')
                .slice(0, 2)
                .toUpperCase();
              return (
                <tr key={c.id}>
                  <td>
                    <div className={styles.employeeCell}>
                      <span className={styles.avatar}>{initials}</span>
                      <div>
                        <strong className={styles.itemTitle}>{c.employeeName}</strong>
                        <span className={styles.cellSub}>{c.employeeId}{c.designation ? ` • ${c.designation}` : ''}</span>
                      </div>
                    </div>
                  </td>
                  <td>
                    <strong className={styles.itemTitle}>{c.clientName}</strong>
                    <span className={styles.cellSub}>{c.site}</span>
                  </td>
                  <td className={styles.issuedCell}>{formatDate(c.exitDate)}</td>
                  <td className={styles.issuedCell}>{c.assignedAssets.length} item types</td>
                  <td>
                    {pendingCount > 0 ? (
                      <span className={styles.pendingTag}>{pendingCount} items pending</span>
                    ) : (
                      <span className={styles.clearedTag}>All Cleared</span>
                    )}
                  </td>
                  <td>
                    <span className={`${styles.statusBadge} ${getStatusBadgeClass(c.clearanceStatus)}`}>
                      {c.clearanceStatus}
                    </span>
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <button
                      type="button"
                      className={styles.optionsButton}
                      onClick={() => onInspectClearance(c)}
                    >
                      Audit & Clearance
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// 5b. Enhanced Uniform & Asset Requests Table
function RequestsTable({ rows, onViewDetails, onAssign, onReject }) {
  return (
    <div className={styles.tableCard}>
      <div className={styles.tableWrapper}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Request ID & Date</th>
              <th>Employee Details</th>
              <th>Client & Site</th>
              <th>Item Requested</th>
              <th>Type & Category</th>
              <th>Size / Colour</th>
              <th>Quantity</th>
              <th>Reason & Priority</th>
              <th>Status</th>
              <th style={{ textAlign: 'right' }}>Admin Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((req) => {
              const isUniform = req.requestType === 'uniform' || req.category === 'Uniform' || req.category === 'Accessory';
              const initials = (req.employeeName || 'EM')
                .split(' ')
                .map((w) => w[0])
                .join('')
                .slice(0, 2)
                .toUpperCase();

              return (
                <tr key={req.id || req._id || req.requestId}>
                  <td>
                    <strong style={{ fontFamily: 'monospace', color: '#0f172a', display: 'block' }}>
                      {req.requestId}
                    </strong>
                    <small style={{ color: '#64748b', fontSize: '11px' }}>
                      {req.requestDate || '—'}
                    </small>
                  </td>

                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <div
                        style={{
                          width: '34px',
                          height: '34px',
                          borderRadius: '50%',
                          background: '#eff6ff',
                          color: '#2563eb',
                          fontWeight: 700,
                          fontSize: '12px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0
                        }}
                      >
                        {initials}
                      </div>
                      <div>
                        <strong style={{ color: '#0f172a', display: 'block', fontSize: '13px' }}>
                          {req.employeeName}
                        </strong>
                        <div style={{ fontSize: '11px', color: '#64748b' }}>
                          {req.employeeId} • {req.designation || 'Security Staff'}
                        </div>
                      </div>
                    </div>
                  </td>

                  <td>
                    <div style={{ fontWeight: 600, color: '#334155', fontSize: '12px' }}>
                      {req.clientName || 'Central Stock'}
                    </div>
                    <small style={{ color: '#64748b', fontSize: '11px' }}>
                      {req.site || 'Main Facility'}
                    </small>
                  </td>

                  <td>
                    <div style={{ fontWeight: 600, color: '#0f172a' }}>{req.itemName}</div>
                    {req.brand && (
                      <div style={{ fontSize: '11px', color: '#64748b' }}>Make: {req.brand}</div>
                    )}
                  </td>

                  <td>
                    <span
                      style={{
                        fontSize: '11px',
                        fontWeight: 600,
                        padding: '2px 8px',
                        borderRadius: '6px',
                        backgroundColor: isUniform ? '#eff6ff' : '#f0fdf4',
                        color: isUniform ? '#1d4ed8' : '#15803d',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px'
                      }}
                    >
                      {isUniform ? <Shirt size={12} /> : <Shield size={12} />}
                      {req.category || (isUniform ? 'Uniform' : 'Equipment')}
                    </span>
                  </td>

                  <td>
                    {isUniform ? (
                      <div style={{ fontSize: '12px' }}>
                        <strong>{req.size || 'Free Size'}</strong>
                        {req.color && (
                          <div style={{ fontSize: '11px', color: '#64748b' }}>{req.color}</div>
                        )}
                      </div>
                    ) : (
                      <span style={{ fontSize: '12px', color: '#94a3b8' }}>N/A (Asset)</span>
                    )}
                  </td>

                  <td>
                    <strong style={{ color: '#0f172a', fontSize: '13px' }}>
                      {req.quantity} {req.unit || 'Pcs'}
                    </strong>
                  </td>

                  <td>
                    <div style={{ fontSize: '12px', color: '#334155' }}>{req.reason}</div>
                    <span
                      style={{
                        fontSize: '10px',
                        fontWeight: 700,
                        padding: '2px 6px',
                        borderRadius: '10px',
                        backgroundColor:
                          req.urgency === 'Urgent'
                            ? '#fee2e2'
                            : req.urgency === 'High'
                            ? '#fef3c7'
                            : '#f1f5f9',
                        color:
                          req.urgency === 'Urgent'
                            ? '#b91c1c'
                            : req.urgency === 'High'
                            ? '#b45309'
                            : '#475569',
                        display: 'inline-block',
                        marginTop: '2px'
                      }}
                    >
                      {req.urgency || 'Normal'} Priority
                    </span>
                  </td>

                  <td>
                    <StatusBadge status={req.status || 'Pending Review'} />
                  </td>

                  <td style={{ textAlign: 'right' }}>
                    <div style={{ display: 'flex', gap: '6px', justifyContent: 'flex-end', alignItems: 'center' }}>
                      <button
                        type="button"
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          background: '#ffffff',
                          border: '1px solid #cbd5e1',
                          borderRadius: '6px',
                          color: '#334155',
                          padding: '5px 8px',
                          fontSize: '11px',
                          fontWeight: 600,
                          cursor: 'pointer',
                          transition: 'all 0.15s'
                        }}
                        onClick={() => onViewDetails(req)}
                        title="View Full Requisition Dossier"
                      >
                        <Eye size={13} /> Details
                      </button>

                      {req.status === 'Pending Review' ? (
                        <>
                          <button
                            type="button"
                            className={styles.smallActionPrimary}
                            onClick={() => onAssign(req)}
                            title="Approve and Issue Item to Employee"
                          >
                            Assign
                          </button>
                          <button
                            type="button"
                            style={{
                              background: 'none',
                              border: '1px solid #fecaca',
                              borderRadius: '6px',
                              color: '#dc2626',
                              padding: '5px 8px',
                              fontSize: '11px',
                              fontWeight: 600,
                              cursor: 'pointer'
                            }}
                            onClick={() => onReject(req)}
                            title="Reject Request"
                          >
                            Reject
                          </button>
                        </>
                      ) : (
                        <span style={{ fontSize: '11px', color: '#64748b' }}>
                          {req.adminRemarks || (req.status === 'Assigned' ? 'Custody Issued' : req.status)}
                        </span>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// Main Inventory Component
export default function Inventory() {
  const { activeCompany } = useCompany();
  const { canAdd, canEdit, canDelete, canExport, canIssue, canReturn } = usePermissions();
  const companyId = activeCompany?.companyId || activeCompany?.id || activeCompany?._id;

  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState([]);
  const [issued, setIssued] = useState([]);
  const [returns, setReturns] = useState([]);
  const [movements, setMovements] = useState([]);
  const [clearances, setClearances] = useState([]);
  const [employees, setEmployees] = useState([]);

  const navigate = useNavigate();
  const location = useLocation();
  const isUserPanel = location.pathname.startsWith('/user');
  const isFromRequestsHub = Boolean(location.state?.fromRequestsHub);
  const [searchParams, setSearchParams] = useSearchParams();
  const requestTypeFilter = searchParams.get('type'); // 'asset' | 'uniform' | null

  // Navigation & filter state
  const initialTab = searchParams.get('tab') || 'stock';
  const [tab, setTab] = useState(initialTab); // 'stock' | 'requests' | 'issued' | 'returns' | 'movement' | 'clearance'
  const initialType = searchParams.get('type') === 'asset' ? 'asset' : 'uniform';
  const [inventoryType, setInventoryType] = useState(initialType); // 'uniform' | 'asset'
  const prevTypeRef = useRef(initialType);

  const handleSectionTabChange = (nextTab) => {
    setPage(1);
    setTab(nextTab);
    setSearchParams({ type: inventoryType, tab: nextTab });
  };

  useEffect(() => {
    const tabParam = searchParams.get('tab');
    const typeParam = searchParams.get('type');
    const nextType = typeParam === 'asset' ? 'asset' : 'uniform';

    if (tabParam && ['stock', 'requests', 'issued', 'returns', 'movement', 'clearance'].includes(tabParam)) {
      setTab(tabParam);
    } else {
      setTab('stock');
    }

    if (prevTypeRef.current !== nextType) {
      prevTypeRef.current = nextType;
      setInventoryType(nextType);
      setPage(1);
      setFilters((prev) => ({ ...prev, category: '', size: '' }));
    }
  }, [searchParams]);

  const [filters, setFilters] = useState({ search: '', category: '', size: '', status: '' });
  const [page, setPage] = useState(1);
  const [toast, setToast] = useState(null);

  const [requests, setRequests] = useState([]);

  // Modal / Drawer states
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [itemModalType, setItemModalType] = useState('uniform'); // 'uniform' | 'asset'
  const [editItem, setEditItem] = useState(null);
  const [isSavingItem, setIsSavingItem] = useState(false);

  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [itemToDelete, setItemToDelete] = useState(null);
  const [isDeletingItem, setIsDeletingItem] = useState(false);

  const [issueModalOpen, setIssueModalOpen] = useState(false);
  const [issueType, setIssueType] = useState('uniform'); // 'uniform' | 'asset'
  const [issueTargetItem, setIssueTargetItem] = useState(null);
  const [editIssue, setEditIssue] = useState(null);
  const [isSavingIssue, setIsSavingIssue] = useState(false);

  const [returnModalOpen, setReturnModalOpen] = useState(false);
  const [returnTargetIssue, setReturnTargetIssue] = useState(null);
  const [isSavingReturn, setIsSavingReturn] = useState(false);

  const [employeeAssetModalOpen, setEmployeeAssetModalOpen] = useState(false);
  const [selectedEmployeeForAssets, setSelectedEmployeeForAssets] = useState(null);

  const [clearanceModalOpen, setClearanceModalOpen] = useState(false);
  const [selectedClearanceRecord, setSelectedClearanceRecord] = useState(null);
  const [isApprovingClearance, setIsApprovingClearance] = useState(false);

  const [reportsModalOpen, setReportsModalOpen] = useState(false);

  const [detailsDrawerOpen, setDetailsDrawerOpen] = useState(false);
  const [drawerTargetItem, setDrawerTargetItem] = useState(null);

  const [requisitionDetailsModalOpen, setRequisitionDetailsModalOpen] = useState(false);
  const [selectedRequestForDetails, setSelectedRequestForDetails] = useState(null);
  const [isActingOnRequest, setIsActingOnRequest] = useState(false);

  const notify = (message, type = 'success') => setToast({ message, type });

  // Fetch all inventory data from MongoDB backend API
  const fetchInventoryData = useCallback(async () => {
    try {
      setLoading(true);
      const [itemsRes, issuedRes, returnsRes, movementsRes, clearancesRes, empRes, reqsRes] = await Promise.all([
        inventoryService.getItems(companyId),
        inventoryService.getIssuedItems(companyId),
        inventoryService.getReturnRecords(companyId),
        inventoryService.getMovements(companyId),
        inventoryService.getClearances(companyId),
        inventoryService.getEmployees(companyId),
        inventoryService.getRequests(companyId)
      ]);
      setItems(itemsRes);
      setIssued(issuedRes);
      setReturns(returnsRes);
      setMovements(movementsRes);
      setClearances(clearancesRes);
      setEmployees(empRes || []);
      setRequests(reqsRes || []);
    } catch (err) {
      console.error('Failed to load inventory data:', err);
      notify(err.message || 'Failed to load inventory from server', 'danger');
    } finally {
      setLoading(false);
    }
  }, [companyId]);

  useEffect(() => {
    fetchInventoryData();
  }, [fetchInventoryData]);

  const setFilter = (key, value) => {
    setPage(1);
    setFilters((prev) => ({ ...prev, [key]: value }));
  };

  const resetFilters = () => {
    setPage(1);
    setFilters({ search: '', category: '', size: '', status: '' });
  };

  const isUniformItem = (item) => {
    if (!item) return false;
    if (item.itemType === 'uniform') return true;
    if (item.itemType === 'asset') return false;
    const cat = (item.category || '').toLowerCase().trim();
    const code = (item.itemCode || item.itemId || item.id || '').toLowerCase();
    if (code.startsWith('uni-') || code.startsWith('acc-')) return true;
    if (code.startsWith('eqp-') || code.startsWith('idc-') || code.startsWith('saf-') || code.startsWith('sec-')) return false;
    return cat === 'uniform' || cat === 'accessory' || cat === 'clothing' || cat.includes('uniform');
  };

  const isAssetItem = (item) => !isUniformItem(item);

  // Partitioned datasets based on inventoryType
  const currentBaseItems = useMemo(() => {
    return items.filter((i) => (inventoryType === 'uniform' ? isUniformItem(i) : isAssetItem(i)));
  }, [items, inventoryType]);

  const currentBaseIssued = useMemo(() => {
    return issued.filter((i) => (inventoryType === 'uniform' ? isUniformItem(i) : isAssetItem(i)));
  }, [issued, inventoryType]);

  const currentBaseReturns = useMemo(() => {
    return returns.filter((i) => (inventoryType === 'uniform' ? isUniformItem(i) : isAssetItem(i)));
  }, [returns, inventoryType]);

  const itemTypeLookup = useMemo(() => {
    const map = new Map();
    const register = (record) => {
      if (!record) return;
      const resolved = isUniformItem(record) ? 'uniform' : 'asset';
      [record.id, record._id, record.itemId, record.itemCode]
        .filter(Boolean)
        .forEach((k) => map.set(`id:${String(k).toLowerCase()}`, resolved));
      if (record.itemName) {
        map.set(`name:${String(record.itemName).toLowerCase().trim()}`, resolved);
      }
    };
    (issued || []).forEach(register);
    (items || []).forEach(register);
    return map;
  }, [items, issued]);

  const resolveRecordInventoryType = useCallback((record) => {
    if (!record) return 'asset';
    if (record.itemType === 'uniform' || record.itemType === 'asset') {
      return record.itemType;
    }
    const idCandidates = [record.itemId, record.itemCode, record.id, record._id]
      .filter(Boolean)
      .map((k) => `id:${String(k).toLowerCase()}`);
    for (const key of idCandidates) {
      if (itemTypeLookup.has(key)) return itemTypeLookup.get(key);
    }
    if (record.itemName) {
      const nameKey = `name:${String(record.itemName).toLowerCase().trim()}`;
      if (itemTypeLookup.has(nameKey)) return itemTypeLookup.get(nameKey);
    }
    if (record.category) {
      return isUniformItem(record) ? 'uniform' : 'asset';
    }
    const nameLower = String(record.itemName || '').toLowerCase();
    if (/\b(pant|pants|trouser|trousers|shirt|uniform|blazer|jacket|cap|belt|tie|shoe|shoes|saree|kurta|apron)\b/.test(nameLower)) {
      return 'uniform';
    }
    return isUniformItem(record) ? 'uniform' : 'asset';
  }, [itemTypeLookup]);

  const currentBaseMovements = useMemo(() => {
    return movements.filter((m) => resolveRecordInventoryType(m) === inventoryType);
  }, [movements, inventoryType, resolveRecordInventoryType]);

  const currentBaseClearances = useMemo(() => {
    return clearances
      .map((c) => {
        const assets = Array.isArray(c.assignedAssets) ? c.assignedAssets : [];
        if (assets.length === 0) {
          return resolveRecordInventoryType(c) === inventoryType ? c : null;
        }
        const filteredAssets = assets.filter((a) => resolveRecordInventoryType(a) === inventoryType);
        if (filteredAssets.length === 0) return null;
        return { ...c, assignedAssets: filteredAssets };
      })
      .filter(Boolean);
  }, [clearances, inventoryType, resolveRecordInventoryType]);

  // Filtered Stock rows
  const filteredStock = useMemo(() => {
    return currentBaseItems.filter((item) => {
      const q = filters.search.toLowerCase().trim();
      if (q && !`${item.itemName} ${item.vendorName || ''} ${item.vendor || ''} ${item.itemCode || item.itemId} ${item.category} ${item.brand}`.toLowerCase().includes(q)) {
        return false;
      }
      if (filters.category && item.category !== filters.category) return false;
      if (filters.size && item.size !== filters.size) return false;
      if (filters.status && stockStatus(item) !== filters.status) return false;
      return true;
    });
  }, [currentBaseItems, filters]);

  // Filtered Issued rows
  const filteredIssued = useMemo(() => {
    return currentBaseIssued.filter((item) => {
      const q = filters.search.toLowerCase().trim();
      if (q && !`${item.employeeName} ${item.employeeId} ${item.itemName} ${item.id} ${item.clientName}`.toLowerCase().includes(q)) {
        return false;
      }
      if (filters.category && item.category !== filters.category) return false;
      return true;
    });
  }, [currentBaseIssued, filters]);

  // Filtered Return rows
  const filteredReturns = useMemo(() => {
    return currentBaseReturns.filter((item) => {
      const q = filters.search.toLowerCase().trim();
      if (q && !`${item.employeeName} ${item.employeeId} ${item.itemName} ${item.id}`.toLowerCase().includes(q)) {
        return false;
      }
      if (filters.category && item.category !== filters.category) return false;
      return true;
    });
  }, [currentBaseReturns, filters]);

  // Filtered Requisition rows
  const filteredRequests = useMemo(() => {
    return requests.filter((item) => {
      if (requestTypeFilter === 'uniform') {
        const isUniform =
          item.requestType === 'uniform' ||
          ['uniform', 'accessory', 'clothing'].includes((item.category || '').toLowerCase());
        if (!isUniform) return false;
      } else if (requestTypeFilter === 'asset') {
        const isUniform =
          item.requestType === 'uniform' ||
          ['uniform', 'accessory', 'clothing'].includes((item.category || '').toLowerCase());
        if (isUniform) return false;
      }
      const q = filters.search.toLowerCase().trim();
      if (q && !`${item.employeeName} ${item.employeeId} ${item.itemName} ${item.requestId} ${item.reason}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [requests, filters, requestTypeFilter]);

  // Active rows & pagination
  const activeRows = tab === 'stock' ? filteredStock : tab === 'requests' ? filteredRequests : tab === 'issued' ? filteredIssued : tab === 'returns' ? filteredReturns : currentBaseClearances;
  const pageRows = activeRows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  // Quick Assign Requisition Handler
  const handleAssignRequisition = async (req) => {
    try {
      setLoading(true);
      const res = await inventoryService.actionRequest(companyId, req.id || req.requestId, {
        action: 'assign',
        adminRemarks: `Approved and custody issued by admin.`
      });
      notify(res.message || 'Item assigned and issued to employee successfully!');
      await fetchInventoryData();
    } catch (err) {
      notify(err.message || 'Failed to assign item', 'danger');
    } finally {
      setLoading(false);
    }
  };

  // Reject Requisition Handler
  const handleRejectRequisition = async (req) => {
    const reason = window.prompt(`Reject requisition ${req.requestId} for ${req.employeeName}?\nEnter rejection reason:`, 'Item out of stock / Requirement not applicable.');
    if (reason === null) return;
    try {
      setLoading(true);
      const res = await inventoryService.actionRequest(companyId, req.id || req.requestId, {
        action: 'reject',
        adminRemarks: reason
      });
      notify(res.message || 'Request rejected.', 'info');
      await fetchInventoryData();
    } catch (err) {
      notify(err.message || 'Failed to reject request', 'danger');
    } finally {
      setLoading(false);
    }
  };

  // Requisition Modal Approve & Assign Handler
  const handleApproveAndAssignFromModal = async ({ request, adminRemarks, condition, serialNumber }) => {
    try {
      setIsActingOnRequest(true);
      const res = await inventoryService.actionRequest(companyId, request.id || request.requestId, {
        action: 'assign',
        adminRemarks,
        condition,
        serialNumber
      });
      notify(res.message || `✓ Item assigned and custody issued to ${request.employeeName}.`);
      setRequisitionDetailsModalOpen(false);
      setSelectedRequestForDetails(null);
      await fetchInventoryData();
    } catch (err) {
      notify(err.message || 'Failed to assign item', 'danger');
    } finally {
      setIsActingOnRequest(false);
    }
  };

  // Requisition Modal Reject Handler
  const handleRejectFromModal = async (request, remarks) => {
    try {
      setIsActingOnRequest(true);
      const res = await inventoryService.actionRequest(companyId, request.id || request.requestId, {
        action: 'reject',
        adminRemarks: remarks
      });
      notify(res.message || `Requisition ${request.requestId} was rejected.`, 'info');
      setRequisitionDetailsModalOpen(false);
      setSelectedRequestForDetails(null);
      await fetchInventoryData();
    } catch (err) {
      notify(err.message || 'Failed to reject requisition', 'danger');
    } finally {
      setIsActingOnRequest(false);
    }
  };

  // 1. Save or Update Item Master in Backend
  const handleSaveItemMaster = async (itemData) => {
    if (isSavingItem) return;
    try {
      setIsSavingItem(true);
      if (editItem) {
        await inventoryService.updateItem(companyId, editItem.id || editItem.itemId, itemData);
        notify(`✓ Item "${itemData.itemName}" updated successfully.`);
      } else {
        await inventoryService.createItem(companyId, itemData);
        notify(`✓ New inventory item "${itemData.itemName}" created with ${itemData.openingStock || 0} initial stock.`);
      }
      setItemModalOpen(false);
      setEditItem(null);
      await fetchInventoryData();
    } catch (err) {
      notify(err.message || 'Failed to save item master', 'danger');
    } finally {
      setIsSavingItem(false);
    }
  };

  // Toggle active/inactive in Backend
  const handleToggleItemStatus = async (item) => {
    try {
      const res = await inventoryService.toggleItemStatus(companyId, item.id || item.itemId);
      notify(res.message || `Item status updated.`);
      await fetchInventoryData();
    } catch (err) {
      notify(err.message || 'Failed to toggle item status', 'danger');
    }
  };

  // Delete Item Master in Backend
  const handleDeleteItemMaster = (item) => {
    setItemToDelete(item);
    setDeleteConfirmOpen(true);
  };

  const handleConfirmDeleteItem = async () => {
    if (!itemToDelete || isDeletingItem) return;
    try {
      setIsDeletingItem(true);
      await inventoryService.deleteItem(companyId, itemToDelete.id || itemToDelete.itemId);
      notify(`✓ Inventory item "${itemToDelete.itemName}" deleted successfully.`);
      setDeleteConfirmOpen(false);
      setItemToDelete(null);
      await fetchInventoryData();
    } catch (err) {
      notify(err.message || 'Failed to delete item', 'danger');
    } finally {
      setIsDeletingItem(false);
    }
  };

  // 2. Handle Issue Item Out (Create or Edit in Backend)
  const handleSaveIssue = async (issuePayloadOrList, isEdit = false) => {
    if (isSavingIssue) return;
    const list = Array.isArray(issuePayloadOrList) ? issuePayloadOrList : [issuePayloadOrList];
    if (!list.length) return;

    try {
      setIsSavingIssue(true);
      if (isEdit || editIssue) {
        const issuePayload = list[0];
        await inventoryService.updateIssuedItem(companyId, editIssue?.id || issuePayload.id, issuePayload);
        notify(`✓ Issue record "${editIssue?.id || issuePayload.id}" updated successfully.`);
      } else {
        await inventoryService.issueItems(companyId, list);
        if (list.length === 1) {
          notify(`✓ Issued ${list[0].quantity} ${list[0].unit || 'Pcs'} of ${list[0].itemName} to ${list[0].employeeName}.`);
        } else {
          notify(`✓ Successfully issued ${list.length} items to ${list[0].employeeName}.`);
        }
      }
      setIssueModalOpen(false);
      setEditIssue(null);
      await fetchInventoryData();
    } catch (err) {
      notify(err.message || 'Failed to issue inventory items', 'danger');
    } finally {
      setIsSavingIssue(false);
    }
  };

  // Delete Issue Record and restore stock in Backend
  const handleDeleteIssue = async (issueItem) => {
    const isConfirmed = window.confirm(
      `Are you sure you want to delete issue record "${issueItem.id}" for ${issueItem.employeeName}?\n\nThe issued quantity (${issueItem.quantity}) will be restored back to available stock.`
    );
    if (!isConfirmed) return;

    try {
      const res = await inventoryService.deleteIssuedItem(companyId, issueItem.id);
      notify(res.message || `✓ Issue record "${issueItem.id}" deleted.`);
      await fetchInventoryData();
    } catch (err) {
      notify(err.message || 'Failed to delete issue record', 'danger');
    }
  };

  // 3. Handle Return Item In in Backend
  const handleSaveReturn = async (returnPayload) => {
    if (isSavingReturn) return;
    try {
      setIsSavingReturn(true);
      const res = await inventoryService.processReturn(companyId, returnPayload);
      notify(res.message || '✓ Return processed successfully.');
      setReturnModalOpen(false);
      setReturnTargetIssue(null);
      await fetchInventoryData();
    } catch (err) {
      notify(err.message || 'Failed to process return', 'danger');
    } finally {
      setIsSavingReturn(false);
    }
  };

  // 4. Handle Employee Exit Clearance approval in Backend
  const handleApproveClearance = async (clearedData) => {
    if (isApprovingClearance) return;
    try {
      setIsApprovingClearance(true);
      const res = await inventoryService.approveClearance(companyId, clearedData.id, clearedData);
      notify(res.message || `✓ Exit clearance signed off for ${clearedData.employeeName}.`);
      setClearanceModalOpen(false);
      setSelectedClearanceRecord(null);
      await fetchInventoryData();
    } catch (err) {
      notify(err.message || 'Failed to approve clearance', 'danger');
    } finally {
      setIsApprovingClearance(false);
    }
  };


  return (
    <AdminLayout>
      <div className={styles.container}>
        {toast && (
          <Toast
            message={toast.message}
            type={toast.type}
            onClose={() => setToast(null)}
          />
        )}

        {/* Breadcrumb */}
        <div className={styles.breadcrumb} role="navigation" aria-label="Breadcrumb">
          <button
            type="button"
            style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'var(--primary)', font: 'inherit' }}
            onClick={() => navigate(isUserPanel ? '/user/dashboard' : '/admin/dashboard')}
          >
            Dashboard
          </button>
          <span>/</span>
          <strong>
            {tab === 'requests'
              ? requestTypeFilter === 'asset'
                ? 'Asset Requisitions'
                : requestTypeFilter === 'uniform'
                ? 'Uniform Requisitions'
                : 'Uniform & Asset Requisitions'
              : `${inventoryType === 'asset' ? 'Asset Management' : 'Uniform Management'}${
                  tab === 'issued'
                    ? (inventoryType === 'asset' ? ' / Issued Assets' : ' / Issued Uniforms')
                    : tab === 'returns'
                    ? ' / Return History'
                    : tab === 'movement'
                    ? ' / Stock Movements'
                    : tab === 'clearance'
                    ? (inventoryType === 'asset' ? ' / Asset Clearance' : ' / Uniform Clearance')
                    : ''
                }`}
          </strong>
        </div>

        {/* Page Header */}
        <header className={styles.pageHeader}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <RequestBackButton />
              <h1>
                {inventoryType === 'asset' ? <Shield size={18} /> : <Shirt size={18} />}
                <span>
                  {tab === 'requests'
                    ? requestTypeFilter === 'asset'
                      ? 'Asset Requisitions'
                      : requestTypeFilter === 'uniform'
                      ? 'Uniform Requisitions'
                      : 'Uniform & Asset Requisitions'
                    : inventoryType === 'asset'
                    ? 'Asset Management'
                    : 'Uniform Management'}
                </span>
              </h1>
            </div>
            <p>
              {tab === 'requests'
                ? requestTypeFilter === 'asset'
                  ? 'Review employee requests for tactical equipment, torches, ID cards, and assign custody stock.'
                  : requestTypeFilter === 'uniform'
                  ? 'Review employee requests for uniform sets, safety shoes, and assign custody stock.'
                  : 'Review employee requests for uniform sets, tactical equipment and assign custody stock.'
                : inventoryType === 'asset'
                ? 'Asset stock registers, equipment custody issues, return logs, stock movements, and exit clearance.'
                : 'Uniform stock registers, employee uniform issues, sizes, return logs, stock movements, and exit clearance.'}
            </p>
          </div>
          <div className={styles.headerActions}>
            {tab === 'stock' && (
              <button
                type="button"
                className={styles.headerBtnTeal}
                onClick={() => {
                  setDrawerTargetItem(currentBaseItems[0] || items[0]);
                  setDetailsDrawerOpen(true);
                }}
              >
                <Package size={15} /> View Stock
              </button>
            )}
            {canExport('inventory') && (
              <button
                type="button"
                className={styles.headerBtnGreen}
                onClick={() => setReportsModalOpen(true)}
              >
                <Download size={15} /> Download
              </button>
            )}
            {tab === 'stock' && canAdd('inventory') && (
              inventoryType === 'uniform' ? (
                <button
                  type="button"
                  className={styles.primaryButton}
                  onClick={() => {
                    setItemModalType('uniform');
                    setEditItem(null);
                    setItemModalOpen(true);
                  }}
                >
                  <Plus size={16} /> Add Uniform
                </button>
              ) : (
                <button
                  type="button"
                  className={styles.primaryButton}
                  onClick={() => {
                    setItemModalType('asset');
                    setEditItem(null);
                    setItemModalOpen(true);
                  }}
                >
                  <Plus size={16} /> Add Asset
                </button>
              )
            )}
          </div>
        </header>

        {/* Section Tabs inside Uniform Management / Asset Management */}
        {(tab === 'stock' || tab === 'issued' || tab === 'returns' || tab === 'movement' || tab === 'clearance') && (
          <div className={styles.typeSwitcherCard}>
            <div className={styles.subTabs}>
              {[
                {
                  key: 'stock',
                  label: inventoryType === 'asset' ? 'Asset Stock' : 'Uniform Stock',
                  icon: inventoryType === 'asset' ? <Shield size={16} /> : <Shirt size={16} />,
                  colorClass: styles.tabBlue,
                },
                {
                  key: 'issued',
                  label: inventoryType === 'asset' ? 'Issued Assets' : 'Issued Uniforms',
                  icon: <PackageOpen size={16} />,
                  colorClass: styles.tabPurple,
                },
                {
                  key: 'returns',
                  label: 'Return History',
                  icon: <RotateCcw size={16} />,
                  colorClass: styles.tabAmber,
                },
                {
                  key: 'movement',
                  label: 'Stock Movements',
                  icon: <ArrowRightLeft size={16} />,
                  colorClass: styles.tabTeal,
                },
                {
                  key: 'clearance',
                  label: inventoryType === 'asset' ? 'Asset Clearance' : 'Uniform Clearance',
                  icon: <ShieldCheck size={16} />,
                  colorClass: styles.tabGreen,
                },
              ].map((item) => (
                <button
                  key={item.key}
                  type="button"
                  className={`${tab === item.key ? styles.subTabActive : styles.subTab} ${item.colorClass}`}
                  onClick={() => handleSectionTabChange(item.key)}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Section Header with Quick Actions */}
        {!(isFromRequestsHub && tab === 'requests') && (
          <section className={styles.sectionIntro}>
          <div>
            <h2 className={styles.sectionTitle}>
              {tab === 'stock'
                ? (inventoryType === 'uniform' ? 'Uniform Stock Register' : 'Asset Stock Register')
                : tab === 'issued'
                  ? (inventoryType === 'uniform' ? 'Uniform Issue Register' : 'Asset Issue Register')
                  : tab === 'returns'
                    ? (inventoryType === 'uniform' ? 'Uniform Return History' : 'Asset Return History')
                    : tab === 'movement'
                      ? (inventoryType === 'uniform' ? 'Uniform Stock Movements & Audit Trail' : 'Asset Stock Movements & Audit Trail')
                      : (inventoryType === 'uniform' ? 'Employee Exit Uniform Clearance' : 'Employee Exit Asset Clearance')}
            </h2>
            <p className={styles.sectionSubtext}>
              {tab === 'stock'
                ? (inventoryType === 'uniform'
                  ? 'Real-time uniform stock valuation, unit metrics, sizes, reorder levels, and SKU actions.'
                  : 'Real-time company asset valuation, equipment tracking, reorder levels, and SKU actions.')
                : tab === 'issued'
                  ? (inventoryType === 'uniform'
                    ? 'Personnel uniform custody, issue rates, sizes, total amounts, and pending return tracking.'
                    : 'Personnel asset & equipment custody, issue rates, serial numbers, and pending return tracking.')
                  : tab === 'returns'
                    ? (inventoryType === 'uniform'
                      ? 'Uniform return inspection logs, returned condition grading, and recovery charges.'
                      : 'Asset return inspection logs, returned condition grading, and recovery charges.')
                    : tab === 'movement'
                      ? 'Complete chronological ledger of all inward, outward, and adjustment movements.'
                      : 'Mandatory asset verification and clearance certificate sign-off for exiting personnel.'}
            </p>
          </div>
          <div className={styles.introActions}>
            {tab === 'issued' && (
              inventoryType === 'uniform' ? (
                <button
                  type="button"
                  className={styles.primaryButton}
                  onClick={() => {
                    setIssueType('uniform');
                    const firstUniform = currentBaseItems.find((i) => (i.availableQuantity || 0) > 0) || currentBaseItems[0] || items[0];
                    setIssueTargetItem(firstUniform);
                    setIssueModalOpen(true);
                  }}
                >
                  <Shirt size={16} /> Issue Uniform
                </button>
              ) : (
                <button
                  type="button"
                  className={styles.primaryButton}
                  onClick={() => {
                    setIssueType('asset');
                    const firstAsset = currentBaseItems.find((i) => (i.availableQuantity || 0) > 0) || currentBaseItems[0] || items[0];
                    setIssueTargetItem(firstAsset);
                    setIssueModalOpen(true);
                  }}
                >
                  <Shield size={16} /> Issue Asset
                </button>
              )
            )}
            {tab === 'returns' && (
              <button
                type="button"
                className={styles.primaryButton}
                onClick={() => {
                  setReturnTargetIssue(null);
                  setReturnModalOpen(true);
                }}
              >
                <RotateCcw size={16} /> Receive Return IN
              </button>
            )}
          </div>
        </section>
        )}

        {/* Filters for Stock, Issued, Returns */}
        {tab !== 'movement' && tab !== 'clearance' && !(isFromRequestsHub && tab === 'requests') && (
          <Filters
            values={filters}
            setValue={setFilter}
            onReset={resetFilters}
            inventoryType={inventoryType}
          />
        )}

        {/* Loading Spinner or Tab Content Tables */}
        {loading ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: 320, gap: 14, background: 'var(--surface, #fff)', borderRadius: 12, border: '1px solid var(--border-color, #e2e8f0)', padding: 32, margin: '16px 0' }}>
            <Loader2 size={34} style={{ animation: 'spin 1s linear infinite', color: 'var(--primary, #2563eb)' }} />
            <p style={{ color: 'var(--text-muted, #64748b)', fontSize: '0.95rem', margin: 0, fontWeight: 500 }}>
              Loading inventory records from MongoDB Atlas...
            </p>
          </div>
        ) : (
          <>
            {tab === 'stock' && (
              <>
                {pageRows.length ? (
                  <StockTable
                    rows={pageRows}
                    inventoryType={inventoryType}
                    onView={(item) => {
                      setDrawerTargetItem(item);
                      setDetailsDrawerOpen(true);
                    }}
                    onEdit={(item) => {
                      const isUniform = isUniformItem(item);
                      setItemModalType(isUniform ? 'uniform' : 'asset');
                      setEditItem(item);
                      setItemModalOpen(true);
                    }}
                    onIssue={(item) => {
                      const isUniform = isUniformItem(item);
                      setIssueType(isUniform ? 'uniform' : 'asset');
                      setIssueTargetItem(item);
                      setIssueModalOpen(true);
                    }}
                    onToggleStatus={handleToggleItemStatus}
                    onDelete={handleDeleteItemMaster}
                  />
                ) : (
                  <div className={styles.emptyWrap}>
                    <EmptyState
                      title={`No ${inventoryType === 'uniform' ? 'uniform' : 'asset'} items found matching filters.`}
                      description="Try adjusting your category, size, or search query."
                      actionLabel="Reset Filters"
                      onAction={resetFilters}
                    />
                  </div>
                )}
                <Pagination
                  currentPage={page}
                  totalItems={filteredStock.length}
                  itemsPerPage={PAGE_SIZE}
                  onPageChange={setPage}
                  label="SKUs"
                />
              </>
            )}

            {tab === 'requests' && (
              <>
                {pageRows.length ? (
                  <RequestsTable
                    rows={pageRows}
                    onViewDetails={(req) => {
                      setSelectedRequestForDetails(req);
                      setRequisitionDetailsModalOpen(true);
                    }}
                    onAssign={handleAssignRequisition}
                    onReject={handleRejectRequisition}
                  />
                ) : (
                  <div className={styles.emptyWrap}>
                    <EmptyState
                      title="No employee uniform requisitions found."
                      description="Requests submitted by employees from the Employee Portal will appear here for admin review and assignment."
                      actionLabel="Reset Filters"
                      onAction={resetFilters}
                    />
                  </div>
                )}
                <Pagination
                  currentPage={page}
                  totalItems={filteredRequests.length}
                  itemsPerPage={PAGE_SIZE}
                  onPageChange={setPage}
                  label="Requisitions"
                />
              </>
            )}

            {tab === 'issued' && (
              <>
                {pageRows.length ? (
                  <IssuedTable
                    rows={pageRows}
                    onViewEmployee={(iss) => {
                      const emp = employees.find((e) => e.employeeId === iss.employeeId) || {
                        employeeId: iss.employeeId,
                        name: iss.employeeName,
                        client: iss.clientName,
                        site: iss.site,
                        department: iss.department || 'Security',
                        designation: iss.designation || 'Security Guard'
                      };
                      setSelectedEmployeeForAssets(emp);
                      setEmployeeAssetModalOpen(true);
                    }}
                    onReturn={(iss) => {
                      setReturnTargetIssue(iss);
                      setReturnModalOpen(true);
                    }}
                    onEdit={(iss) => {
                      const isUniform = iss.category === 'Uniform' || iss.category === 'Accessory' || iss.issueType === 'uniform';
                      setIssueType(isUniform ? 'uniform' : 'asset');
                      setEditIssue(iss);
                      setIssueTargetItem(null);
                      setIssueModalOpen(true);
                    }}
                    onDelete={handleDeleteIssue}
                    onReceipt={(iss) => {
                      notify(`Receipt generated for ${iss.id}`);
                    }}
                  />
                ) : (
                  <div className={styles.emptyWrap}>
                    <EmptyState
                      title="No issued items found."
                      description="Issue inventory to active employees to see records here."
                      actionLabel="Issue First Item"
                      onAction={() => {
                        setIssueType(inventoryType);
                        setIssueTargetItem(currentBaseItems.find((i) => (i.availableQuantity || 0) > 0) || currentBaseItems[0] || null);
                        setIssueModalOpen(true);
                      }}
                    />
                  </div>
                )}
                <Pagination
                  currentPage={page}
                  totalItems={filteredIssued.length}
                  itemsPerPage={PAGE_SIZE}
                  onPageChange={setPage}
                  label="Issued Records"
                />
              </>
            )}

            {tab === 'returns' && (
              <>
                {pageRows.length ? (
                  <ReturnTable rows={pageRows} />
                ) : (
                  <div className={styles.emptyWrap}>
                    <EmptyState
                      title="No return history records found."
                      description="Items returned by employees will appear here with condition logs."
                      actionLabel="Reset Filters"
                      onAction={resetFilters}
                    />
                  </div>
                )}
                <Pagination
                  currentPage={page}
                  totalItems={filteredReturns.length}
                  itemsPerPage={PAGE_SIZE}
                  onPageChange={setPage}
                  label="Returns"
                />
              </>
            )}

            {tab === 'movement' && (
              <StockMovementTable movements={currentBaseMovements} items={currentBaseItems} />
            )}

            {tab === 'clearance' && (
              currentBaseClearances.length ? (
                <ClearanceTable
                  rows={currentBaseClearances}
                  onInspectClearance={(c) => {
                    setSelectedClearanceRecord(c);
                    setClearanceModalOpen(true);
                  }}
                />
              ) : (
                <div className={styles.emptyWrap}>
                  <EmptyState
                    title={`No ${inventoryType === 'uniform' ? 'uniform' : 'asset'} clearance records found.`}
                    description={`Exit clearance records for ${inventoryType === 'uniform' ? 'uniforms' : 'assets'} will appear here.`}
                  />
                </div>
              )
            )}
          </>
        )}

        {/* Low Stock Alert Footer Ribbon */}
        {!(isFromRequestsHub && tab === 'requests') && (
          <div className={styles.alertRow}>
          <div className={styles.alertCard}>
            <div className={styles.alertIconWrap}>
              <AlertTriangle size={20} color="#ea580c" />
            </div>
            <div>
              <strong>Low Stock Items ({currentBaseItems.filter((item) => (item.availableQuantity || 0) <= (item.minimumStock || 0) && item.status !== 'Inactive').length})</strong>
              <p>Items have reached or fallen below minimum buffer levels. Reorder to prevent shortages.</p>
            </div>
            <button
              type="button"
              className={styles.alertBtn}
              onClick={() => {
                handleSectionTabChange('stock');
                setFilter('status', 'low-stock');
              }}
            >
              Filter Low Stock
            </button>
          </div>

          <div className={styles.overviewCard}>
            <h3 className={styles.overviewHeading}>
              {inventoryType === 'uniform' ? 'Uniform Stock Health' : 'Asset Stock Health'}
            </h3>
            <div className={styles.overviewGrid}>
              <span>Total Master SKUs: <strong>{currentBaseItems.length}</strong></span>
              <span>In Stock: <strong>{currentBaseItems.filter((i) => (i.availableQuantity || 0) > (i.minimumStock || 0)).length}</strong></span>
              <span>Low Stock: <strong style={{ color: '#ea580c' }}>{currentBaseItems.filter((i) => (i.availableQuantity || 0) <= (i.minimumStock || 0) && (i.availableQuantity || 0) > 0).length}</strong></span>
              <span>Out of Stock: <strong style={{ color: '#dc2626' }}>{currentBaseItems.filter((i) => (i.availableQuantity || 0) === 0).length}</strong></span>
              <span>Damaged Qty: <strong>{currentBaseItems.reduce((s, i) => s + (i.damagedQuantity || 0), 0)}</strong></span>
            </div>
          </div>
          </div>
        )}

        {/* All Enhanced Modals & Drawers */}
        <DeleteItemConfirmModal
          isOpen={deleteConfirmOpen}
          item={itemToDelete}
          isDeleting={isDeletingItem}
          onClose={() => {
            setDeleteConfirmOpen(false);
            setItemToDelete(null);
          }}
          onConfirm={handleConfirmDeleteItem}
        />

        <InventoryItemModal
          isOpen={itemModalOpen}
          mode={editItem ? 'edit' : 'add'}
          itemType={itemModalType}
          initialData={editItem}
          existingItems={items}
          isSubmitting={isSavingItem}
          onClose={() => {
            setItemModalOpen(false);
            setEditItem(null);
          }}
          onSave={handleSaveItemMaster}
        />

        <InventoryIssueModal
          isOpen={issueModalOpen}
          mode={editIssue ? 'edit' : 'add'}
          issueType={issueType}
          initialItem={issueTargetItem}
          initialIssue={editIssue}
          items={items}
          employees={employees}
          isSubmitting={isSavingIssue}
          onClose={() => {
            setIssueModalOpen(false);
            setIssueTargetItem(null);
            setEditIssue(null);
          }}
          onSave={handleSaveIssue}
        />

        <InventoryReturnModal
          isOpen={returnModalOpen}
          issueRecord={returnTargetIssue}
          issuedList={['stock', 'issued', 'returns'].includes(tab) ? currentBaseIssued : issued}
          isSubmitting={isSavingReturn}
          onClose={() => {
            setReturnModalOpen(false);
            setReturnTargetIssue(null);
          }}
          onSave={handleSaveReturn}
        />

        <EmployeeAssetModal
          isOpen={employeeAssetModalOpen}
          employee={selectedEmployeeForAssets}
          issuedList={issued}
          onClose={() => {
            setEmployeeAssetModalOpen(false);
            setSelectedEmployeeForAssets(null);
          }}
          onOpenReturn={(ast) => {
            setReturnTargetIssue(ast);
            setReturnModalOpen(true);
          }}
        />

        <AssetClearanceModal
          isOpen={clearanceModalOpen}
          clearanceRecord={selectedClearanceRecord}
          isSubmitting={isApprovingClearance}
          onClose={() => {
            setClearanceModalOpen(false);
            setSelectedClearanceRecord(null);
          }}
          onApproveClearance={handleApproveClearance}
        />

        <InventoryReportsModal
          isOpen={reportsModalOpen}
          items={currentBaseItems}
          issuedList={currentBaseIssued}
          returnHistory={currentBaseReturns}
          movements={currentBaseMovements}
          clearances={currentBaseClearances}
          onClose={() => setReportsModalOpen(false)}
        />

        <InventoryDetailsDrawer
          isOpen={detailsDrawerOpen}
          item={drawerTargetItem}
          issuedList={issued}
          movements={movements}
          onClose={() => {
            setDetailsDrawerOpen(false);
            setDrawerTargetItem(null);
          }}
          onEdit={(item) => {
            setEditItem(item);
            setItemModalOpen(true);
          }}
          onIssue={(item) => {
            setIssueTargetItem(item);
            setIssueModalOpen(true);
          }}
        />

        <RequisitionDetailsModal
          isOpen={requisitionDetailsModalOpen}
          request={selectedRequestForDetails}
          items={items}
          isSubmitting={isActingOnRequest}
          onClose={() => {
            setRequisitionDetailsModalOpen(false);
            setSelectedRequestForDetails(null);
          }}
          onApproveAndAssign={handleApproveAndAssignFromModal}
          onReject={handleRejectFromModal}
        />

      </div>
    </AdminLayout>
  );
}

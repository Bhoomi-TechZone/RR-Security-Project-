import React, { useState } from 'react';
import { ChevronDown, GripVertical, CheckCircle2, XCircle } from 'lucide-react';
import Dropdown from '../common/Dropdown';
import styles from './LeaveMasterSection.module.css';

const getLeaveDefaultColor = (code) => {
  const map = {
    CO: '#f59e0b',
    CL: '#d9a74a',
    EL: '#2dd4bf',
    SL: '#facc15',
    UL: '#f43f5e',
    LWP: '#f43f5e',
    ML: '#a855f7',
  };
  return map[(code || '').toUpperCase()] || '#3b82f6';
};

export default function LeaveMasterSection({
  leaveTypes,
  onAddClick,
  onEditClick,
  onViewClick,
  onToggleStatus,
  onDeleteClick
}) {
  const [filterType, setFilterType] = useState('ALL');

  const isPaidType = (t) => (t.paidType ? t.paidType !== 'unpaid' : (t.category || 'Paid') !== 'Unpaid');

  const totalTypes = leaveTypes.length;
  const paidTypes = leaveTypes.filter(isPaidType).length;
  const unpaidTypes = leaveTypes.filter(t => !isPaidType(t)).length;
  const activeTypes = leaveTypes.filter(t => (t.status || 'Active') === 'Active').length;

  const filteredList = leaveTypes.filter(t => {
    if (filterType === 'PAID') return isPaidType(t);
    if (filterType === 'UNPAID') return !isPaidType(t);
    if (filterType === 'ACTIVE') return (t.status || 'Active') === 'Active';
    return true;
  });

  return (
    <div className={styles.sectionContainer}>
      {/* Main Table Card */}
      <div className={styles.tableCard}>
        <div className={styles.cardHeader}>
          <div>
            <h3 className={styles.cardTitle}>Configured Leave Master</h3>
            <p className={styles.cardSubtitle}>Manage enterprise leave quota, carry-forward rules, and encashment settings.</p>
          </div>
          <div className={styles.headerActions}>
            <select
              className={styles.filterSelect}
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
              aria-label="Filter Leave Types"
            >
              <option value="ALL">All ({totalTypes})</option>
              <option value="PAID">Paid ({paidTypes})</option>
              <option value="UNPAID">Unpaid ({unpaidTypes})</option>
              <option value="ACTIVE">Active ({activeTypes})</option>
            </select>
          </div>
        </div>

        <div className={styles.tableWrapper}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Leave Name</th>
                <th>Alias</th>
                <th style={{ textAlign: 'center' }}>Color</th>
                <th style={{ textAlign: 'center' }}>Paid Leave</th>
                <th style={{ textAlign: 'center' }}>Track Balance</th>
                <th style={{ textAlign: 'center' }}>Probation</th>
                <th style={{ textAlign: 'center' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredList.map((item) => {
                const paid = isPaidType(item);
                const trackBalance = item.trackBalance !== undefined ? Boolean(item.trackBalance) : paid;
                return (
                <tr key={item.id || item._id || item.code}>
                  <td>
                    <div className={styles.leaveNameCell}>
                      <GripVertical size={15} className={styles.dragHandle} />
                      <span className={styles.typeName}>{item.name}</span>
                    </div>
                  </td>
                  <td>
                    <span className={styles.aliasText}>{item.code || '—'}</span>
                  </td>
                  <td style={{ textAlign: 'center' }}>
                    <span
                      className={styles.colorDot}
                      style={{ backgroundColor: item.color || getLeaveDefaultColor(item.code) }}
                      title={item.color || getLeaveDefaultColor(item.code)}
                    />
                  </td>
                  <td style={{ textAlign: 'center' }}>
                    {paid ? (
                      <CheckCircle2 size={18} color="#10b981" style={{ verticalAlign: 'middle' }} />
                    ) : (
                      <XCircle size={18} color="#f43f5e" style={{ verticalAlign: 'middle' }} />
                    )}
                  </td>
                  <td style={{ textAlign: 'center' }}>
                    {trackBalance ? (
                      <CheckCircle2 size={18} color="#10b981" style={{ verticalAlign: 'middle' }} />
                    ) : (
                      <XCircle size={18} color="#f43f5e" style={{ verticalAlign: 'middle' }} />
                    )}
                  </td>
                  <td style={{ textAlign: 'center' }}>
                    <span className={item.probation === 'disallow' ? styles.probationDisallow : styles.probationAllow}>
                      {item.probation === 'disallow' ? 'Disallow' : 'Allow'}
                    </span>
                  </td>
                  <td style={{ textAlign: 'center' }}>
                    <Dropdown
                      align="right"
                      trigger={
                        <button
                          type="button"
                          className={styles.optionsActionBtn}
                          aria-label="Open leave type actions"
                        >
                          <span>Options</span>
                          <ChevronDown size={13} />
                        </button>
                      }
                    >
                      <div className={styles.actionMenuList}>
                        <button
                          type="button"
                          className={styles.menuItemBtn}
                          onClick={() => onViewClick(item)}
                        >
                          View Details
                        </button>
                        <button
                          type="button"
                          className={styles.menuItemBtn}
                          onClick={() => onEditClick(item)}
                        >
                          Edit Leave Type
                        </button>
                        <button
                          type="button"
                          className={styles.menuItemBtn}
                          onClick={() => onToggleStatus(item)}
                        >
                          {item.status === 'Active' ? 'Deactivate' : 'Activate'}
                        </button>
                        <button
                          type="button"
                          className={styles.menuItemBtn}
                          style={{ color: '#dc2626' }}
                          onClick={() => onDeleteClick(item)}
                        >
                          Delete
                        </button>
                      </div>
                    </Dropdown>
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

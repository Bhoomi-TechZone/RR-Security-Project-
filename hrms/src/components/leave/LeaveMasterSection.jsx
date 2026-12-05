import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import Dropdown from '../common/Dropdown';
import styles from './LeaveMasterSection.module.css';

export default function LeaveMasterSection({
  leaveTypes,
  onAddClick,
  onEditClick,
  onViewClick,
  onToggleStatus,
  onDeleteClick
}) {
  const [filterType, setFilterType] = useState('ALL');

  const totalTypes = leaveTypes.length;
  const paidTypes = leaveTypes.filter(t => (t.category || 'Paid') === 'Paid').length;
  const unpaidTypes = leaveTypes.filter(t => t.category === 'Unpaid').length;
  const activeTypes = leaveTypes.filter(t => (t.status || 'Active') === 'Active').length;

  const filteredList = leaveTypes.filter(t => {
    if (filterType === 'PAID') return (t.category || 'Paid') === 'Paid';
    if (filterType === 'UNPAID') return t.category === 'Unpaid';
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
                <th>Leave Code</th>
                <th>Leave Name</th>
                <th>Paid / Unpaid</th>
                <th>Annual Quota</th>
                <th>Carry Forward</th>
                <th>Max Accumulation</th>
                <th>Encashment</th>
                <th>Status</th>
                <th style={{ textAlign: 'center' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredList.map((item) => (
                <tr key={item.id}>
                  <td>
                    <span className={styles.codeBadge}>{item.code}</span>
                  </td>
                  <td>
                    <span className={styles.typeName}>{item.name}</span>
                  </td>
                  <td>
                    <span className={item.category === 'Paid' ? styles.paidBadge : styles.unpaidBadge}>
                      {item.category}
                    </span>
                  </td>
                  <td className={styles.numberCell}>
                    <strong>
                      {Number(item.annualQuota ?? item.quota) > 0
                        ? `${item.annualQuota ?? item.quota} Days`
                        : (item.category === 'Unpaid' ? 'No Limit' : 'No Quota')}
                    </strong>
                  </td>
                  <td>
                    <span className={(item.carryForward === 'Yes' || item.carryForward === true) ? styles.yesBadge : styles.noBadge}>
                      {item.carryForward === true || item.carryForward === 'Yes' ? 'Yes' : 'No'}
                    </span>
                  </td>
                  <td className={styles.numberCell}>
                    {Number(item.maxAccumulation ?? item.maxCarryForward) > 0 ? `${item.maxAccumulation ?? item.maxCarryForward} Days` : '0'}
                  </td>
                  <td>
                    <span className={(item.encashment === 'Yes' || item.encashment === true) ? styles.yesBadge : styles.noBadge}>
                      {item.encashment === true || item.encashment === 'Yes' ? 'Yes' : 'No'}
                    </span>
                  </td>
                  <td>
                    <span className={(item.status || 'Active') === 'Active' ? styles.statusActive : styles.statusInactive}>
                      {item.status || 'Active'}
                    </span>
                  </td>
                  <td style={{ textAlign: 'right' }}>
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
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

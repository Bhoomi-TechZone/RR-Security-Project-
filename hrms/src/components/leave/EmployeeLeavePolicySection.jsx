import React, { useState } from 'react';
import { Search, ChevronDown } from 'lucide-react';
import Dropdown from '../common/Dropdown';
import styles from './EmployeeLeavePolicySection.module.css';

export default function EmployeeLeavePolicySection({
  employeeBalances = [],
  clients = [],
  departments = [],
  onAssignPolicyClick,
  onViewEmployeeLedger
}) {
  const [searchTerm, setSearchTerm] = useState('');
  const [clientFilter, setClientFilter] = useState('');
  const [deptFilter, setDeptFilter] = useState('');

  const filteredBalances = employeeBalances.filter((item) => {
    const query = searchTerm.toLowerCase().trim();
    if (query) {
      const matchName = item.employeeName?.toLowerCase().includes(query);
      const matchCode = item.employeeCode?.toLowerCase().includes(query);
      if (!matchName && !matchCode) return false;
    }
    if (clientFilter && item.client !== clientFilter) return false;
    if (deptFilter && item.department !== deptFilter) return false;
    return true;
  });

  return (
    <div className={styles.container}>
      {/* Filter and Action Header */}
      <div className={styles.cardHeader}>
        <div className={styles.searchWrap}>
          <Search size={16} className={styles.searchIcon} />
          <input
            type="text"
            className={styles.searchInput}
            placeholder="Search employee by name or code..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>

        <div className={styles.filtersGroup}>
          <select
            className={styles.selectFilter}
            value={clientFilter}
            onChange={(e) => setClientFilter(e.target.value)}
          >
            <option value="">All Clients</option>
            {clients.filter((c) => !c.status || c.status === 'active').map((c) => (
              <option key={c.id || c.name} value={c.name}>{c.name}</option>
            ))}
          </select>

          <select
            className={styles.selectFilter}
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
          >
            <option value="">All Departments</option>
            {departments.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Balances Table */}
      <div className={styles.tableCard}>
        <div className={styles.tableWrapper}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Employee</th>
                <th>Client &amp; Role</th>
                <th>Leave Policy</th>
                <th>Leave Balances</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredBalances.length === 0 ? (
                <tr>
                  <td colSpan="5" className={styles.noDataCell}>
                    No employee policy records found matching your filters.
                  </td>
                </tr>
              ) : (
                filteredBalances.map((item) => {
                  const cl = item.balances?.CL || { opening: 0, accrued: 0, used: 0, pending: 0, available: 0 };
                  const sl = item.balances?.SL || { opening: 0, accrued: 0, used: 0, pending: 0, available: 0 };
                  const el = item.balances?.EL || { opening: 0, accrued: 0, used: 0, pending: 0, available: 0 };
                  const lwp = item.balances?.LWP || { used: 0 };

                  const clAvail = cl.opening + cl.accrued - cl.used - cl.pending;
                  const slAvail = sl.opening + sl.accrued - sl.used - sl.pending;
                  const elAvail = el.opening + el.accrued - el.used - el.pending;

                  return (
                    <tr key={item.id || item.employeeCode}>
                      <td>
                        <div className={styles.employeeCell}>
                          <div className={styles.avatar}>
                            {item.employeeName?.slice(0, 2).toUpperCase() || 'EM'}
                          </div>
                          <div className={styles.empDetails}>
                            <span className={styles.empName}>{item.employeeName}</span>
                            <span className={styles.joiningDate}>
                              {item.employeeCode}{item.joiningDate ? ` • Joined ${item.joiningDate}` : ''}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td>
                        <div className={styles.deptCell}>
                          <span className={styles.clientText}>{item.client || '—'}</span>
                          <span className={styles.dept}>
                            {[item.designation, item.department].filter(Boolean).join(' • ') || '—'}
                          </span>
                        </div>
                      </td>
                      <td>
                        <span className={styles.policyBadge}>{item.policyName}</span>
                      </td>

                      {/* Combined Leave Balances */}
                      <td>
                        <div className={styles.balancesRow}>
                          <div className={styles.balancePillWrap} title={`CL Used: ${cl.used}`}>
                            <span className={styles.availLabel}>CL</span>
                            <span className={styles.availNumber}>{clAvail}</span>
                            <span className={styles.balanceDetail}>({cl.used} used)</span>
                          </div>
                          <div className={styles.balancePillWrap} title={`SL Used: ${sl.used}`}>
                            <span className={styles.availLabel}>SL</span>
                            <span className={styles.availNumber}>{slAvail}</span>
                            <span className={styles.balanceDetail}>({sl.used} used)</span>
                          </div>
                          <div className={styles.balancePillWrap} title={`EL Used: ${el.used}`}>
                            <span className={styles.availLabel}>EL</span>
                            <span className={styles.availNumber}>{elAvail}</span>
                            <span className={styles.balanceDetail}>({el.used} used)</span>
                          </div>
                          <div className={styles.lwpPill} title="Unpaid Leave">
                            <span className={styles.lwpLabel}>LWP</span>
                            <span className={styles.lwpNumber}>{lwp.used}d</span>
                          </div>
                        </div>
                      </td>

                      {/* Action */}
                      <td style={{ textAlign: 'right' }}>
                        <Dropdown
                          align="right"
                          trigger={
                            <button
                              type="button"
                              className={styles.optionsActionBtn}
                              aria-label="Open balance actions"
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
                              onClick={() => onAssignPolicyClick(item)}
                            >
                              Update Policy / Balance
                            </button>
                          </div>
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
    </div>
  );
}

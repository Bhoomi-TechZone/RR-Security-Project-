import React from 'react';
import { GripVertical, CheckCircle2, XCircle, Edit2, FileText, Trash2 } from 'lucide-react';
import StatusBadge from '../common/StatusBadge';
import MasterActionMenu from './MasterActionMenu';
import EmptyState from '../common/EmptyState';
import styles from './MasterTable.module.css';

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

/**
 * MasterTable Component
 * Universal table rendering data for all 12 Master categories.
 */
function MasterTable({
  activeTab,
  items = [],
  loading = false,
  onAction,
  onResetSearch,
  currentPage = 1,
  itemsPerPage = 8,
  subTab = null
}) {
  const getTabLabelPlural = () => {
    switch (activeTab) {
      case 'banks': return 'banks';
      case 'job-categories': return 'job categories';
      case 'client-services':
      case 'clients': return 'client services';
      case 'departments': return 'departments';
      case 'designations': return 'designations';
      case 'employee-types': return 'employee types';
      case 'sites': return 'sites';
      case 'posts': return 'posts';
      case 'shifts': return 'shifts';
      case 'leave-types': return 'leave types';
      case 'holidays': return 'holidays';
      case 'salary-components': return subTab === 'deductions' ? 'deductions' : 'earnings';
      case 'document-types': return 'document types';
      default: return 'records';
    }
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return 'N/A';
    const date = new Date(dateStr);
    if (isNaN(date)) return dateStr;
    return date.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    });
  };

  const formatTime = (timeStr) => {
    if (!timeStr) return '—';
    const [hours, minutes] = timeStr.split(':').map(Number);
    const suffix = hours >= 12 ? 'PM' : 'AM';
    const hour = hours % 12 || 12;
    return `${String(hour).padStart(2, '0')}:${String(minutes).padStart(2, '0')} ${suffix}`;
  };

  const formatWorkingHours = (item) => {
    if (item?.workingHours !== undefined && item?.workingHours !== null && item?.workingHours !== '') {
      const val = String(item.workingHours).trim();
      return /[a-zA-Z]/.test(val) ? val : `${val} hrs`;
    }
    if (!item?.startTime || !item?.endTime) return '—';
    const [sh, sm] = String(item.startTime).split(':').map(Number);
    const [eh, em] = String(item.endTime).split(':').map(Number);
    if (isNaN(sh) || isNaN(sm) || isNaN(eh) || isNaN(em)) return '—';
    const startMins = sh * 60 + sm;
    let endMins = eh * 60 + em;
    if (endMins <= startMins) endMins += 24 * 60;
    const breakMins = Number(item.breakDuration || 0);
    const netMins = Math.max(0, endMins - startMins - (isNaN(breakMins) ? 0 : breakMins));
    const hrs = Math.floor(netMins / 60);
    const mins = netMins % 60;
    return mins === 0 ? `${hrs} hrs` : `${hrs}h ${mins}m`;
  };

  if (loading) {
    return (
      <div className={styles.tableWrapper}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Name</th>
              <th>Code / Details</th>
              <th>Category / Info</th>
              <th>Status</th>
              <th className={styles.textCenter}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {[1, 2, 3, 4, 5].map((idx) => (
              <tr key={idx} className={styles.skeletonRow}>
                <td><div className={styles.skeletonBar} style={{ width: '160px' }} /></td>
                <td><div className={styles.skeletonBar} style={{ width: '100px' }} /></td>
                <td><div className={styles.skeletonBar} style={{ width: '120px' }} /></td>
                <td><div className={styles.skeletonBadge} /></td>
                <td><div className={styles.skeletonAction} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className={styles.emptyWrapper}>
        <EmptyState
          title={`No ${getTabLabelPlural()} found`}
          description={`No ${getTabLabelPlural()} match your current search criteria.`}
          actionLabel="Clear Search"
          onAction={onResetSearch}
        />
      </div>
    );
  }

  return (
    <div
      className={styles.container}
      style={activeTab === 'leave-types' ? { borderTop: '1px solid var(--border, #e2e8f0)', borderRadius: '8px', overflow: 'hidden' } : undefined}
    >
      <div className={styles.tableWrapper}>
        <table className={styles.table}>
          <thead>
            <tr>
              {/* Dynamic Headers based on activeTab */}
              {activeTab === 'banks' && (
                <>
                  <th>Bank Name</th>
                  <th>Short Code</th>
                </>
              )}

              {activeTab === 'job-categories' && (
                <>
                  <th style={{ width: '70px', textAlign: 'center' }}>S.No.</th>
                  <th>Job Category Name</th>
                  <th>Description</th>
                </>
              )}

              {(activeTab === 'client-services' || activeTab === 'clients') && (
                <>
                  <th style={{ width: '70px', textAlign: 'center' }}>S.No.</th>
                  <th>Service Name</th>
                  <th>Description</th>
                </>
              )}

              {activeTab === 'departments' && (
                <>
                  <th>Department</th>
                  <th>Code</th>
                  <th>Description</th>
                  <th>Employees</th>
                </>
              )}

              {activeTab === 'designations' && (
                <>
                  <th>Designation</th>
                  <th>Code</th>
                  <th>Department</th>
                  <th>Description</th>
                </>
              )}

              {activeTab === 'employee-types' && (
                <>
                  <th>Employee Type</th>
                  <th>Type Code</th>
                  <th>Description</th>
                </>
              )}

              {activeTab === 'sites' && (
                <>
                  <th>Site Name</th>
                  <th>Site Code</th>
                  <th>Client</th>
                  <th>Branch / Location</th>
                  <th>Min Manpower</th>
                </>
              )}

              {activeTab === 'posts' && (
                <>
                  <th>Post Name</th>
                  <th>Post Code</th>
                  <th>Description</th>
                </>
              )}

              {activeTab === 'shifts' && (
                <>
                  <th>Shift Name</th>
                  <th>Code</th>
                  <th>Timings</th>
                  <th>Break</th>
                  <th>Working Hours</th>
                  <th>Description</th>
                </>
              )}

              {activeTab === 'leave-types' && (
                <>
                  <th>Leave Name</th>
                  <th>Alias</th>
                  <th style={{ textAlign: 'center' }}>Color</th>
                  <th style={{ textAlign: 'center' }}>Paid Leave</th>
                  <th style={{ textAlign: 'center' }}>Track Balance</th>
                  <th style={{ textAlign: 'center' }}>Probation</th>
                </>
              )}

              {activeTab === 'holidays' && (
                <>
                  <th>Holiday Name</th>
                  <th>Date</th>
                  <th>Holiday Type</th>
                  <th>Applicable Location</th>
                </>
              )}

              {activeTab === 'salary-components' && (
                <>
                  <th>{subTab === 'deductions' ? 'Deduction Name' : 'Component Name'}</th>
                  <th>{subTab === 'deductions' ? 'Deduction Type' : 'Component Type'}</th>
                </>
              )}

              {activeTab === 'document-types' && (
                <>
                  <th>Document Type</th>
                  <th>Code</th>
                  <th>Required</th>
                  <th>Expiry Alert</th>
                  <th>Verification</th>
                </>
              )}

              {activeTab !== 'leave-types' && <th>Status</th>}
              <th className={styles.textCenter}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item, idx) => (
              <tr
                key={item.id || idx}
                className={activeTab === 'leave-types' && item.status === 'inactive' ? styles.inactiveRow : undefined}
              >
                {/* 1. BANKS */}
                {activeTab === 'banks' && (
                  <>
                    <td><span className={styles.primaryText}>{item.name}</span></td>
                    <td><span className={styles.codeBadge}>{item.code}</span></td>
                  </>
                )}

                {/* 2. CLIENT SERVICES */}
                {/* JOB CATEGORIES */}
                {activeTab === 'job-categories' && (
                  <>
                    <td style={{ textAlign: 'center', fontWeight: 600, color: 'var(--text-secondary, #64748b)' }}>
                      {(currentPage - 1) * itemsPerPage + idx + 1}
                    </td>
                    <td>
                      <span className={styles.primaryText}>{item.name}</span>
                    </td>
                    <td><span style={{ fontSize: '13px', color: 'var(--text-secondary, #64748b)' }}>{item.description || '—'}</span></td>
                  </>
                )}


              {(activeTab === 'client-services' || activeTab === 'clients') && (
                  <>
                    <td style={{ textAlign: 'center', fontWeight: 600, color: 'var(--text-secondary, #64748b)' }}>
                      {(currentPage - 1) * itemsPerPage + idx + 1}
                    </td>
                    <td>
                      <span className={styles.primaryText}>{item.name}</span>
                      {item.code && (
                        <span className={styles.codeBadge} style={{ marginLeft: '8px' }}>
                          {item.code}
                        </span>
                      )}
                    </td>
                    <td><span style={{ fontSize: '13px', color: 'var(--text-secondary, #64748b)' }}>{item.description || '—'}</span></td>
                  </>
                )}

                {/* 3. DEPARTMENTS */}
                {activeTab === 'departments' && (
                  <>
                    <td><span className={styles.primaryText}>{item.name}</span></td>
                    <td><span className={styles.codeBadge}>{item.code || '—'}</span></td>
                    <td><span className={styles.descText}>{item.description || '—'}</span></td>
                    <td><span className={styles.countText}>{item.employees || 0} Employees</span></td>
                  </>
                )}

                {/* 4. DESIGNATIONS */}
                {activeTab === 'designations' && (
                  <>
                    <td><span className={styles.primaryText}>{item.name}</span></td>
                    <td><span className={styles.codeBadge}>{item.code || '—'}</span></td>
                    <td><span className={styles.deptBadge}>{item.department || 'General'}</span></td>
                    <td><span className={styles.descText}>{item.description || '—'}</span></td>
                  </>
                )}

                {/* 5. EMPLOYEE TYPES */}
                {activeTab === 'employee-types' && (
                  <>
                    <td><span className={styles.primaryText}>{item.name}</span></td>
                    <td><span className={styles.codeBadge}>{item.code}</span></td>
                    <td><span className={styles.descText}>{item.description || '—'}</span></td>
                  </>
                )}

                {/* 6. SITES */}
                {activeTab === 'sites' && (
                  <>
                    <td>
                      <div className={styles.siteStack}>
                        <span className={styles.primaryText}>{item.name}</span>
                        {item.city && <span className={styles.siteCity}>{item.city}, {item.state}</span>}
                      </div>
                    </td>
                    <td><span className={styles.codeBadge}>{item.code}</span></td>
                    <td><span className={styles.clientBadge}>{item.clientName || 'N/A'}</span></td>
                    <td><span className={styles.branchText}>{item.workLocationName || 'All Branches'}</span></td>
                    <td><span className={styles.countText}>{item.minimumManpower || 0} Guards</span></td>
                  </>
                )}

                {/* 7. POSTS */}
                {activeTab === 'posts' && (
                  <>
                    <td><span className={styles.primaryText}>{item.name}</span></td>
                    <td><span className={styles.codeBadge}>{item.code}</span></td>
                    <td><span className={styles.descText}>{item.description || '—'}</span></td>
                  </>
                )}

                {/* 8. SHIFTS */}
                {activeTab === 'shifts' && (
                  <>
                    <td><span className={styles.primaryText}>{item.name}</span></td>
                    <td><span className={styles.codeBadge}>{item.code}</span></td>
                    <td>
                      <span className={styles.timeBadge}>
                        {formatTime(item.startTime)} - {formatTime(item.endTime)}
                      </span>
                    </td>
                    <td><span className={styles.countText}>{item.breakDuration || 0} mins</span></td>
                    <td><span className={styles.countText}>{formatWorkingHours(item)}</span></td>
                    <td><span className={styles.descText}>{item.description || '—'}</span></td>
                  </>
                )}

                {/* 9. LEAVE TYPES */}
                {activeTab === 'leave-types' && (
                  <>
                    <td>
                      <div className={styles.leaveNameCell}>
                        <GripVertical size={15} className={styles.dragHandle} />
                        <span className={styles.primaryText}>{item.name}</span>
                      </div>
                    </td>
                    <td><span className={styles.aliasText}>{item.code || '—'}</span></td>
                    <td style={{ textAlign: 'center' }}>
                      <span
                        className={styles.colorDot}
                        style={{ backgroundColor: item.color || getLeaveDefaultColor(item.code) }}
                        title={item.color || getLeaveDefaultColor(item.code)}
                      />
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      {item.paidType !== 'unpaid' ? (
                        <CheckCircle2 size={18} color="#10b981" style={{ verticalAlign: 'middle' }} />
                      ) : (
                        <XCircle size={18} color="#f43f5e" style={{ verticalAlign: 'middle' }} />
                      )}
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      {(item.trackBalance !== undefined ? item.trackBalance : item.paidType !== 'unpaid') ? (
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
                  </>
                )}

                {/* 10. HOLIDAYS */}
                {activeTab === 'holidays' && (
                  <>
                    <td><span className={styles.primaryText}>{item.name}</span></td>
                    <td><span className={styles.dateText}>{formatDate(item.date)}</span></td>
                    <td>
                      <span className={`${styles.holidayTypeBadge} ${styles[item.holidayType] || ''}`}>
                        {item.holidayType ? item.holidayType.toUpperCase() : 'GENERAL'}
                      </span>
                    </td>
                    <td><span className={styles.branchText}>{item.applicableLocation || 'All Locations'}</span></td>
                  </>
                )}

                {/* 11. SALARY COMPONENTS */}
                {activeTab === 'salary-components' && (
                  <>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span className={styles.primaryText}>{item.name}</span>
                        {(item.shortName || item.code) && (
                          <span className={styles.codeBadge}>{item.shortName || item.code}</span>
                        )}
                      </div>
                    </td>
                    <td>
                      <span
                        style={{
                          display: 'inline-block',
                          padding: '3px 10px',
                          borderRadius: '12px',
                          fontSize: '12px',
                          fontWeight: 600,
                          background: '#5c1d38',
                          color: '#ffffff'
                        }}
                      >
                        {item.deductionType || item.componentType || item.calculationType || (item.type === 'deduction' ? 'Fixed' : 'Fixed Salary')}
                      </span>
                    </td>
                  </>
                )}

                {/* 12. DOCUMENT TYPES */}
                {activeTab === 'document-types' && (
                  <>
                    <td><span className={styles.primaryText}>{item.name}</span></td>
                    <td><span className={styles.codeBadge}>{item.code}</span></td>
                    <td>
                      <span className={`${styles.typeBadge} ${item.requiredType === 'required' ? styles.typeRequired : styles.typeOptional}`}>
                        {item.requiredType === 'required' ? 'Mandatory' : 'Optional'}
                      </span>
                    </td>
                    <td><span className={styles.flagText}>{item.expiryRequired ? '✓ Track Expiry' : '✕ No Expiry'}</span></td>
                    <td><span className={styles.flagText}>{item.verificationRequired ? '✓ Required' : '✕ Not Required'}</span></td>
                  </>
                )}

                {/* STATUS & ACTIONS */}
                {activeTab !== 'leave-types' && (
                  <td>
                    <StatusBadge status={item.status} />
                  </td>
                )}
                <td className={styles.textCenter}>
                  {activeTab === 'leave-types' ? (
                    <div className={styles.leaveActionPills}>
                      <button
                        type="button"
                        className={styles.leaveEditPill}
                        onClick={() => onAction('edit', item)}
                      >
                        <Edit2 size={12} />
                        <span>Edit</span>
                      </button>
                      {(() => {
                        const isTrackBalance = item.trackBalance !== undefined ? item.trackBalance : item.paidType !== 'unpaid';
                        return (
                          <button
                            type="button"
                            className={`${styles.leavePolicyPill} ${!isTrackBalance ? styles.leavePolicyDisabled : ''}`}
                            disabled={!isTrackBalance}
                            onClick={() => onAction('view', item)}
                          >
                            <FileText size={12} />
                            <span>Policy</span>
                          </button>
                        );
                      })()}
                      <button
                        type="button"
                        className={styles.leaveDeletePill}
                        onClick={() => onAction('delete', item)}
                      >
                        <Trash2 size={12} />
                        <span>Delete</span>
                      </button>
                    </div>
                  ) : (
                    <MasterActionMenu
                      item={item}
                      activeTab={activeTab}
                      onAction={(actionType) => onAction(actionType, item)}
                    />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default MasterTable;

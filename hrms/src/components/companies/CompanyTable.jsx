import React from 'react';
import { Edit2 } from 'lucide-react';
import StatusBadge from '../common/StatusBadge';
import CompanyActionMenu from './CompanyActionMenu';
import EmptyState from '../common/EmptyState';
import styles from './CompanyTable.module.css';

/**
 * CompanyTable Component
 * Displays a list of companies in an enterprise table for desktop,
 * and a list of cards for mobile.
 */
function CompanyTable({
  companies = [],
  loading = false,
  onAction,
  onResetFilters
}) {
  if (loading) {
    return (
      <div className={styles.container}>
        <div className={styles.tableWrapper}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Client ID</th>
                <th>Client</th>
                <th>GSTIN</th>
                <th>Contact Person</th>
                <th>Contract Start</th>
                <th>Contract End</th>
                <th>Employees</th>
                <th>Status</th>
                <th className={styles.textCenter}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {[1, 2, 3, 4, 5].map((idx) => (
                <tr key={idx} className={styles.skeletonRow}>
                  <td><div className={styles.skeletonBarShort} style={{ width: '60px' }} /></td>
                  <td>
                    <div className={styles.skeletonCompany}>
                      <div className={styles.skeletonAvatar} />
                      <div className={styles.skeletonTextStack}>
                        <div className={styles.skeletonBarShort} style={{ width: '120px' }} />
                        <div className={styles.skeletonBarShort} style={{ width: '80px' }} />
                      </div>
                    </div>
                  </td>
                  <td><div className={styles.skeletonBarShort} style={{ width: '100px' }} /></td>
                  <td>
                    <div className={styles.skeletonTextStack}>
                      <div className={styles.skeletonBarShort} style={{ width: '90px' }} />
                      <div className={styles.skeletonBarShort} style={{ width: '70px' }} />
                    </div>
                  </td>
                  <td><div className={styles.skeletonBarShort} style={{ width: '80px' }} /></td>
                  <td><div className={styles.skeletonBarShort} style={{ width: '80px' }} /></td>
                  <td><div className={styles.skeletonBarShort} style={{ width: '50px' }} /></td>
                  <td><div className={styles.skeletonBadge} /></td>
                  <td><div className={styles.skeletonAction} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (companies.length === 0) {
    return (
      <div className={styles.emptyWrapper}>
        <EmptyState
          title="No clients found"
          description="Try changing your search or filters to locate client companies."
          actionLabel="Reset Filters"
          onAction={onResetFilters}
        />
      </div>
    );
  }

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

  return (
    <div className={styles.container}>
      {/* Desktop / Tablet Grid Table */}
      <div className={styles.tableWrapper}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th className={styles.thIndex}>#</th>
              <th>Client</th>
              <th>Contact &amp; GSTIN</th>
              <th>Contract &amp; Staff</th>
              <th>Status</th>
              <th className={styles.thActions}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {companies.map((company, index) => {
              const displayClientId = company.clientId || `CLI-${String(index + 1).padStart(3, '0')}`;
              return (
                <tr
                  key={company._id || company.id || company.clientId}
                  className={styles.tableRow}
                  onClick={() => onAction && onAction('view', company)}
                >
                  <td className={styles.tdIndex}>
                    <span className={styles.indexNumber}>{index + 1}</span>
                  </td>
                  <td>
                    <div className={styles.companyCell}>
                      <div className={styles.avatar}>
                        {company.logo ? (
                          <img
                            src={company.logo}
                            alt={company.name}
                            style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 'inherit' }}
                          />
                        ) : (
                          company.initials || (company.name ? company.name.substring(0, 2).toUpperCase() : 'CL')
                        )}
                      </div>
                      <div className={styles.info}>
                        <span
                          className={styles.companyName}
                          onClick={(e) => {
                            e.stopPropagation();
                            onAction && onAction('view', company);
                          }}
                          title="Click to view details"
                        >
                          {company.name}
                        </span>
                        <span className={styles.companyMeta}>
                          {displayClientId} • {company.address || 'No address provided'}
                        </span>
                      </div>
                    </div>
                  </td>
                  <td>
                    <div className={styles.contactCell}>
                      <span className={styles.contactName}>
                        {company.contactPerson || 'N/A'}{company.contactNumber ? ` • ${company.contactNumber}` : ''}
                      </span>
                      <span className={styles.contactMeta}>
                        GSTIN: {company.gstin || 'N/A'}
                      </span>
                    </div>
                  </td>
                  <td>
                    <div className={styles.contactCell}>
                      <span className={styles.employeeCount}>
                        {company.employees || 0} {company.employees === 1 ? 'Employee' : 'Employees'}
                      </span>
                      <span className={styles.contactMeta}>
                        {formatDate(company.contractStartDate)} – {formatDate(company.contractEndDate)}
                      </span>
                    </div>
                  </td>
                  <td>
                    <StatusBadge status={company.status} />
                  </td>
                  <td onClick={(e) => e.stopPropagation()}>
                    <div className={styles.actionsCell}>
                      <button
                        type="button"
                        className={styles.quickEditBtn}
                        onClick={(e) => {
                          e.stopPropagation();
                          onAction && onAction('edit', company);
                        }}
                        title="Edit Client"
                        aria-label="Edit Client"
                      >
                        <Edit2 size={13} />
                      </button>
                      <CompanyActionMenu company={company} onAction={onAction} />
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile Card Layout */}
      <div className={styles.mobileList}>
        {companies.map((company, index) => {
          const displayClientId = company.clientId || `CLI-${String(index + 1).padStart(3, '0')}`;
          return (
            <div key={company.id || company._id || index} className={styles.mobileCard}>
              <div className={styles.cardHeader}>
                <div className={styles.companyInfo}>
                  <div className={styles.avatar}>
                    {company.initials || (company.name ? company.name.substring(0, 2).toUpperCase() : 'CL')}
                  </div>
                  <div className={styles.info}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span className={styles.clientIdBadge}>{displayClientId}</span>
                      <h4 className={styles.companyName} style={{ margin: 0 }}>{company.name}</h4>
                    </div>
                    <span className={styles.companyAddress}>{company.address}</span>
                  </div>
                </div>
                <div className={styles.cardActions}>
                  <StatusBadge status={company.status} />
                  <CompanyActionMenu company={company} onAction={onAction} />
                </div>
              </div>
              <div className={styles.cardBody}>
                <div className={styles.cardRow}>
                  <span className={styles.cardLabel}>Client ID:</span>
                  <span className={styles.cardValue}>{displayClientId}</span>
                </div>
                <div className={styles.cardRow}>
                  <span className={styles.cardLabel}>GSTIN:</span>
                  <span className={styles.cardValue}>{company.gstin || 'N/A'}</span>
                </div>
                <div className={styles.cardRow}>
                  <span className={styles.cardLabel}>Contact:</span>
                  <span className={styles.cardValue}>
                    {company.contactPerson} {company.contactNumber && `(${company.contactNumber})`}
                  </span>
                </div>
                <div className={styles.cardRow}>
                  <span className={styles.cardLabel}>Start:</span>
                  <span className={styles.cardValue}>{formatDate(company.contractStartDate)}</span>
                </div>
                <div className={styles.cardRow}>
                  <span className={styles.cardLabel}>End:</span>
                  <span className={styles.cardValue}>{formatDate(company.contractEndDate)}</span>
                </div>
                <div className={styles.cardRow}>
                  <span className={styles.cardLabel}>Employees:</span>
                  <span className={`${styles.cardValue} ${styles.fontWeightBold}`}>
                    {company.employees || 0} {company.employees === 1 ? 'Employee' : 'Employees'}
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default CompanyTable;

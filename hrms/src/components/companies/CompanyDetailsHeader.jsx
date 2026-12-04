import React from 'react';
import StatusBadge from '../common/StatusBadge';
import styles from './CompanyDetailsHeader.module.css';

/**
 * CompanyDetailsHeader Component
 * Renders the top profile card in the Company Details view.
 */
function CompanyDetailsHeader({ company }) {
  if (!company) return null;

  const isCompanyActive = company.status === 'active';

  return (
    <div className={styles.card}>
      <div className={styles.profileSection}>
        <div className={styles.avatar}>
          {company.logo ? (
            <img
              src={company.logo}
              alt={company.name}
              style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 'inherit' }}
            />
          ) : (
            company.initials || company.name.substring(0, 2).toUpperCase()
          )}
        </div>
        <div className={styles.info}>
          <div className={styles.titleRow}>
            <h1 className={styles.name}>{company.name}</h1>
            {company.clientId && (
              <span style={{
                display: 'inline-flex',
                alignItems: 'center',
                padding: '2px 8px',
                backgroundColor: 'var(--primary-light, #eff6ff)',
                color: 'var(--primary, #2563eb)',
                fontFamily: 'monospace',
                fontWeight: 700,
                fontSize: '12px',
                borderRadius: '4px',
                border: '1px solid rgba(37, 99, 235, 0.2)',
                letterSpacing: '0.5px'
              }}>
                {company.clientId}
              </span>
            )}
            <StatusBadge status={company.status} />
          </div>
          <p className={styles.industry}>
            {company.typeOfService ? (
              {
                'SecurityGuard': 'Security Guard Services',
                'Housekeeping': 'Housekeeping Services',
                'Manufacturing': 'Manufacturing & Industrial Security',
                'UnarmedSecurity': 'Unarmed Security Services',
                'ArmedSecurity': 'Armed Security Services',
                'Finance': 'Finance & Banking Security',
                'Retail': 'Retail & Mall Security',
                'Construction': 'Construction Site Security',
                'Other': 'Specialized Services'
              }[company.typeOfService] || company.typeOfService
            ) : (company.industry || 'Facility Management & Services')}
          </p>
        </div>
      </div>
    </div>
  );
}

export default CompanyDetailsHeader;


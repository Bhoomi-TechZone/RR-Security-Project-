import React, { useState, useMemo } from 'react';
import {
  Copy,
  Check,
  Building2,
  MapPin,
  Calendar,
  CheckCircle2,
  AlertCircle,
  Phone,
  User,
  FileText,
  ShieldCheck
} from 'lucide-react';
import styles from '../employees/EmployeeSummaryStep.module.css';

function formatDisplayDate(dateStr) {
  if (!dateStr) return 'Not Added';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    const day = String(d.getDate()).padStart(2, '0');
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return `${day}-${months[d.getMonth()]}-${d.getFullYear()}`;
  } catch {
    return dateStr;
  }
}

function formatComplianceVal(val) {
  if (val === true) return 'YES';
  if (val === false) return 'NO';
  return 'Not Set';
}

function ClientSummaryStep({ data = {}, autoClientId = 'CLI-001' }) {
  const [copiedField, setCopiedField] = useState('');

  const completeness = useMemo(() => {
    const fields = [
      data.name,
      data.clientId || autoClientId,
      data.gstin,
      data.contactPerson,
      data.contactNumber,
      data.contractStartDate,
      data.contractEndDate,
      data.address,
      Array.isArray(data.typeOfService) && data.typeOfService.length > 0 ? 'yes' : '',
      data.overtimeType,
      data.logo,
      data.document
    ];
    const filled = fields.filter((f) => Boolean(f && (typeof f !== 'string' || f.trim()))).length;
    return Math.min(100, Math.max(10, Math.round((filled / fields.length) * 100)));
  }, [data, autoClientId]);

  const handleCopy = (val, key) => {
    if (!val || val === 'Not Added') return;
    navigator.clipboard.writeText(val);
    setCopiedField(key);
    setTimeout(() => setCopiedField(''), 2000);
  };

  const clientName = data.name || 'New Client';
  const clientCode = data.clientId || autoClientId || 'Pending';
  const gstin = data.gstin || 'Not Added';
  const address = data.address || 'Not Added';
  const contactPerson = data.contactPerson || 'Not Added';
  const contactNumber = data.contactNumber || 'Not Added';
  const services = Array.isArray(data.typeOfService) ? data.typeOfService : [];
  const isInactive = String(data.status || 'active').toLowerCase() === 'inactive';

  return (
    <div className={styles.container}>
      {/* Header */}
      <div className={styles.header}>
        <div className={styles.titleArea}>
          <h2 className={styles.title}>Summary</h2>
          <p className={styles.subtitle}>Summary of client&apos;s record (read-only mode).</p>
        </div>
      </div>

      {/* Main Two-Column Summary Layout */}
      <div className={styles.summaryGrid}>
        {/* LEFT CARD */}
        <div className={styles.leftCard}>
          <div className={styles.profileRow}>
            <div className={styles.profileMain}>
              <div className={styles.avatarBox}>
                {data.logo ? (
                  <img src={data.logo} alt={clientName} className={styles.avatarImg} />
                ) : (
                  <span className={styles.avatarFallback}>
                    {clientName.charAt(0).toUpperCase()}
                  </span>
                )}
              </div>

              <div className={styles.profileInfo}>
                <h3 className={styles.employeeName}>{clientName}</h3>
                <div className={styles.codeRow}>
                  <span className={styles.codeLabel}>Client ID</span>
                  <span className={styles.codeValue}>{clientCode}</span>
                  <button
                    type="button"
                    className={styles.copyIconBtn}
                    onClick={() => handleCopy(clientCode, 'code')}
                    title="Copy Client ID"
                  >
                    {copiedField === 'code' ? (
                      <Check size={13} style={{ color: '#16a34a' }} />
                    ) : (
                      <Copy size={13} />
                    )}
                  </button>
                </div>

                <div className={styles.metaItem}>
                  <ShieldCheck size={13} className={styles.metaIcon} />
                  <span>GSTIN: {gstin}</span>
                </div>

                <div className={styles.metaItem}>
                  <Building2 size={13} className={styles.metaIcon} />
                  <span>
                    {services.length > 0
                      ? `${services.length} Service${services.length > 1 ? 's' : ''} Active`
                      : 'No Services Selected'}
                  </span>
                </div>

                <div className={styles.metaItem}>
                  <MapPin size={13} className={styles.metaIcon} />
                  <span>{address}</span>
                </div>
              </div>
            </div>

            {/* Circular Progress Gauge */}
            <div className={styles.gaugeBox}>
              <svg width="68" height="68" viewBox="0 0 68 68">
                <circle
                  cx="34"
                  cy="34"
                  r="28"
                  fill="none"
                  stroke="#e2e8f0"
                  strokeWidth="5"
                />
                <circle
                  cx="34"
                  cy="34"
                  r="28"
                  fill="none"
                  stroke="#059669"
                  strokeWidth="5"
                  strokeDasharray="175.9"
                  strokeDashoffset={175.9 - (175.9 * completeness) / 100}
                  strokeLinecap="round"
                  transform="rotate(-90 34 34)"
                  style={{ transition: 'stroke-dashoffset 0.6s ease' }}
                />
                <text
                  x="34"
                  y="38"
                  textAnchor="middle"
                  fontSize="13"
                  fontWeight="700"
                  fill="#0f172a"
                >
                  {completeness}%
                </text>
              </svg>
              <span className={styles.gaugeText}>Profile Complete</span>
            </div>
          </div>

          {/* Divider: Contact Info */}
          <div className={styles.sectionDivider}>
            <span className={styles.dividerPill}>Contact Info</span>
          </div>

          <div className={styles.contactRow}>
            <div className={styles.contactItem}>
              <User size={13} className={styles.contactIcon} />
              <span>{contactPerson}</span>
            </div>

            <div className={styles.contactItem}>
              <Phone size={13} className={styles.contactIcon} />
              <span>{contactNumber}</span>
              {contactNumber !== 'Not Added' && (
                <button
                  type="button"
                  className={styles.copyIconBtn}
                  onClick={() => handleCopy(contactNumber, 'phone')}
                  title="Copy Contact Number"
                >
                  {copiedField === 'phone' ? (
                    <Check size={13} style={{ color: '#16a34a' }} />
                  ) : (
                    <Copy size={13} />
                  )}
                </button>
              )}
            </div>
          </div>

          {/* Divider: Services & Overtime */}
          <div className={styles.sectionDivider}>
            <span className={styles.dividerPill}>Services &amp; Overtime</span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '12.5px', color: '#334155' }}>
            <div>
              <strong>Services:</strong>{' '}
              {services.length > 0 ? services.join(', ') : 'Not Selected'}
            </div>
            <div>
              <strong>Overtime:</strong>{' '}
              {data.overtimeType || 'Not Set'}
              {data.overtimeBasis ? ` (${data.overtimeBasis})` : ''}
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN */}
        <div className={styles.rightColumn}>
          <div>
            <div className={styles.managerLabel}>CONTRACT RECORD</div>
            <div className={styles.infoGrid}>
              <div className={styles.infoField}>
                <div className={styles.infoFieldLabel}>CONTRACT START</div>
                <div className={styles.infoFieldValue}>
                  <Calendar size={14} className={styles.calendarIcon} />
                  <span>{formatDisplayDate(data.contractStartDate)}</span>
                </div>
              </div>

              <div className={styles.infoField}>
                <div className={styles.infoFieldLabel}>CONTRACT END</div>
                <div className={styles.infoFieldValue}>
                  <Calendar size={14} className={styles.confIcon} />
                  <span>{formatDisplayDate(data.contractEndDate)}</span>
                </div>
              </div>
            </div>

            <div className={`${styles.statusPill} ${!isInactive ? styles.statusPillActive : ''}`}>
              {isInactive ? <AlertCircle size={13} /> : <CheckCircle2 size={13} />}
              <span>{isInactive ? 'Inactive Client' : 'Active Client'}</span>
            </div>
          </div>

          <div>
            <div className={styles.managerLabel}>STATUTORY COMPLIANCE</div>
            <div className={styles.infoGrid}>
              <div className={styles.infoField}>
                <div className={styles.infoFieldLabel}>PF (PROVIDENT FUND)</div>
                <div className={styles.infoFieldValue}>{formatComplianceVal(data.compliance?.pf)}</div>
              </div>
              <div className={styles.infoField}>
                <div className={styles.infoFieldLabel}>ESI (STATE INSURANCE)</div>
                <div className={styles.infoFieldValue}>{formatComplianceVal(data.compliance?.esi)}</div>
              </div>
              <div className={styles.infoField}>
                <div className={styles.infoFieldLabel}>LWF (LABOUR WELFARE)</div>
                <div className={styles.infoFieldValue}>{formatComplianceVal(data.compliance?.lwf)}</div>
              </div>
              <div className={styles.infoField}>
                <div className={styles.infoFieldLabel}>TDS (TAX DEDUCTED)</div>
                <div className={styles.infoFieldValue}>{formatComplianceVal(data.compliance?.tds)}</div>
              </div>
            </div>
          </div>

          <div>
            <div className={styles.managerLabel}>DOCUMENT &amp; ADDRESS</div>
            <div className={styles.infoGrid}>
              <div className={styles.infoField}>
                <div className={styles.infoFieldLabel}>AGREEMENT DOCUMENT</div>
                <div className={styles.infoFieldValue}>
                  <FileText size={14} className={styles.contactIcon} />
                  <span>{data.document?.name || 'Not Uploaded'}</span>
                </div>
              </div>
              <div className={styles.infoField}>
                <div className={styles.infoFieldLabel}>OFFICE ADDRESS</div>
                <div className={styles.infoFieldValue}>{address}</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default ClientSummaryStep;

import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  FolderCheck,
  FileText,
  ShieldCheck,
  Search,
  Eye,
  Download,
  X,
  Loader2
} from 'lucide-react';
import StatusBadge from '../../components/common/StatusBadge';
import Toast from '../../components/common/Toast';
import authService from '../../services/authService';
import employeeService from '../../services/employeeService';
import { resolveFileUrl } from '../../services/storageService';
import { useCompany } from '../../context/CompanyContext';
import styles from './EmployeeModulePage.module.css';

const formatDisplayDate = (dateVal) => {
  if (!dateVal) return '—';
  try {
    const d = new Date(dateVal);
    if (Number.isNaN(d.getTime())) return dateVal;
    return new Intl.DateTimeFormat('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    }).format(d);
  } catch {
    return dateVal;
  }
};

export default function MyDocuments() {
  const navigate = useNavigate();
  const { activeCompany } = useCompany();
  const currentUser = authService.getCurrentUser() || {};
  const companyId = activeCompany?.companyId || activeCompany?.id || currentUser?.companyId || '';
  const empLookupId =
    currentUser?._id ||
    currentUser?.employeeId ||
    currentUser?.employeeCode ||
    currentUser?.id ||
    'me';

  const [docs, setDocs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [previewDoc, setPreviewDoc] = useState(null);
  const [toast, setToast] = useState({ show: false, message: '', type: 'success' });

  useEffect(() => {
    let isMounted = true;
    const fetchVisibleDocuments = async () => {
      setLoading(true);
      try {
        const res = await employeeService.getEmployeeDocuments(companyId, empLookupId);
        if (!isMounted) return;

        const list = [];

        // 1. Visible Licenses (only isHidden === false)
        if (Array.isArray(res?.licenseList)) {
          res.licenseList.forEach((lic, idx) => {
            if (!lic || lic.isHidden !== false) return;
            const fileUrl = lic.file || lic.photo || lic.url || '';
            if (!lic.licenseNo && !fileUrl) return;
            list.push({
              id: lic.id || `lic-${idx}`,
              category: 'License',
              name: lic.licenseType || 'Driving License',
              number: lic.licenseNo || '',
              date: lic.expiryDate || lic.date || '',
              file: fileUrl,
              fileName: lic.fileName || `${lic.licenseType || 'LICENSE'}.PDF`,
              title: lic.title || `${lic.licenseType || 'License'}`
            });
          });
        }

        // 2. Visible KYC / Admin Documents (only isHidden === false)
        if (Array.isArray(res?.documentList)) {
          res.documentList.forEach((doc, idx) => {
            if (!doc || doc.isHidden !== false) return;
            const fileUrl = doc.file || doc.photo || doc.url || '';
            if (!doc.name && !fileUrl) return;
            const cat = (doc.category || '').toLowerCase() === 'license' ? 'License' : 'KYC & Document';
            list.push({
              id: doc.id || `doc-${idx}`,
              category: cat,
              name: doc.name || doc.documentName || 'Document',
              number: doc.number || '',
              date: doc.date || '',
              file: fileUrl,
              fileName: doc.fileName || `${doc.name || 'DOCUMENT'}.PDF`,
              title: doc.title || doc.name || 'Document'
            });
          });
        }

        // 3. Visible structured documents map (only isHidden === false)
        if (res?.documents && typeof res.documents === 'object' && !Array.isArray(res.documents)) {
          Object.entries(res.documents).forEach(([docKey, docVal]) => {
            if (!docVal || typeof docVal !== 'object' || docVal.isHidden !== false) return;
            const baseName = docVal.documentName || docKey
              .replace(/([A-Z])/g, ' $1')
              .replace(/^./, (s) => s.toUpperCase())
              .trim();

            const entries = [];
            if (docVal.photoFront) entries.push({ suffix: ' (Front)', file: docVal.photoFront });
            if (docVal.photoBack) entries.push({ suffix: ' (Back)', file: docVal.photoBack });
            const single = docVal.file || docVal.photo || docVal.url || '';
            if (entries.length === 0 && single) {
              entries.push({ suffix: '', file: single });
            }

            entries.forEach((entry, subIdx) => {
              const nameWithSide = `${baseName}${entry.suffix}`;
              const dup = list.some(
                (item) =>
                  item.name.toLowerCase() === nameWithSide.toLowerCase() ||
                  (entry.file && item.file === entry.file)
              );
              if (!dup) {
                list.push({
                  id: `struct-${docKey}-${subIdx}`,
                  category: docKey.toLowerCase().includes('license') ? 'License' : 'KYC & Document',
                  name: nameWithSide,
                  number: docVal.number || '',
                  date: docVal.date || '',
                  file: entry.file,
                  fileName: docVal.fileName || `${nameWithSide}.PDF`,
                  title: nameWithSide
                });
              }
            });
          });
        }

        setDocs(list);
      } catch (err) {
        console.error('Failed to load employee documents:', err);
        if (isMounted) {
          setDocs([]);
          setToast({ show: true, message: 'Failed to load your documents.', type: 'error' });
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    fetchVisibleDocuments();
    return () => {
      isMounted = false;
    };
  }, [companyId, empLookupId]);

  const filteredDocs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return docs.filter((doc) => {
      if (categoryFilter !== 'All' && doc.category !== categoryFilter) return false;
      if (q && !`${doc.name} ${doc.number} ${doc.fileName} ${doc.title}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [docs, search, categoryFilter]);

  const summary = useMemo(() => {
    const total = docs.length;
    const kycCount = docs.filter((d) => d.category !== 'License').length;
    const licenseCount = docs.filter((d) => d.category === 'License').length;
    return { total, kycCount, licenseCount };
  }, [docs]);

  const handleDownload = (doc) => {
    const url = resolveFileUrl(doc.file);
    if (!url) {
      setToast({ show: true, message: 'No downloadable file attached to this record.', type: 'warning' });
      return;
    }
    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.download = doc.fileName || `${doc.name || 'document'}.pdf`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <main className={styles.page}>
      <Toast
        show={toast.show}
        message={toast.message}
        type={toast.type}
        onClose={() => setToast((prev) => ({ ...prev, show: false }))}
      />

      <div className={styles.container}>
        <nav className={styles.breadcrumb} aria-label="Breadcrumb">
          <span onClick={() => navigate('/employee/dashboard')}>Employee Portal</span>
          <span>/</span>
          <strong>My Documents</strong>
        </nav>

        <header className={styles.pageHeader}>
          <div className={styles.headerLeft}>
            <h1 className={styles.pageTitle}>My Documents</h1>
            <p className={styles.pageSubtitle}>
              View and download your KYC records, licenses, and documents made visible by HR.
            </p>
          </div>
        </header>

        {/* Summary KPIs */}
        <section className={styles.summaryGrid}>
          <div className={styles.summaryCard}>
            <div className={`${styles.iconWrap} ${styles.blue}`}>
              <FolderCheck size={22} />
            </div>
            <div>
              <span className={styles.summaryLabel}>Visible Documents</span>
              <strong className={styles.summaryValue}>{summary.total}</strong>
              <span className={styles.summaryMeta}>Available in your portal</span>
            </div>
          </div>

          <div className={styles.summaryCard}>
            <div className={`${styles.iconWrap} ${styles.green}`}>
              <FileText size={22} />
            </div>
            <div>
              <span className={styles.summaryLabel}>KYC &amp; Certificates</span>
              <strong className={styles.summaryValue}>{summary.kycCount}</strong>
              <span className={styles.summaryMeta}>Identity &amp; verification docs</span>
            </div>
          </div>

          <div className={styles.summaryCard}>
            <div className={`${styles.iconWrap} ${styles.purple}`}>
              <ShieldCheck size={22} />
            </div>
            <div>
              <span className={styles.summaryLabel}>Licenses</span>
              <strong className={styles.summaryValue}>{summary.licenseCount}</strong>
              <span className={styles.summaryMeta}>Driving &amp; security permits</span>
            </div>
          </div>
        </section>

        {/* Filters */}
        <div className={styles.filterCard}>
          <div className={styles.filterGrid}>
            <div className={styles.field}>
              <label className={styles.fieldLabel}>Search</label>
              <div className={styles.searchBox}>
                <Search size={15} />
                <input
                  className={styles.input}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search document name, number, file..."
                />
              </div>
            </div>

            <div className={styles.field}>
              <label className={styles.fieldLabel}>Category</label>
              <select
                className={styles.select}
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
              >
                <option value="All">All Categories</option>
                <option value="KYC & Document">KYC &amp; Certificates</option>
                <option value="License">Licenses</option>
              </select>
            </div>

            <button
              type="button"
              className={styles.resetBtn}
              onClick={() => {
                setSearch('');
                setCategoryFilter('All');
              }}
            >
              Reset Filters
            </button>
          </div>
        </div>

        {/* Documents Table */}
        <div className={styles.tableCard}>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Document Type</th>
                  <th>Document No.</th>
                  <th>Category</th>
                  <th>Date / Expiry</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan="6" className={styles.emptyCell}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                        <Loader2 size={16} /> Loading your documents...
                      </span>
                    </td>
                  </tr>
                ) : filteredDocs.length === 0 ? (
                  <tr>
                    <td colSpan="6" className={styles.emptyCell}>
                      No visible documents available yet. Documents marked Visible by HR will appear here.
                    </td>
                  </tr>
                ) : (
                  filteredDocs.map((doc) => (
                    <tr key={doc.id}>
                      <td>
                        <strong>{doc.name}</strong>
                        <small className={styles.subText}>{doc.fileName}</small>
                      </td>
                      <td className={styles.codeCell}>{doc.number || '—'}</td>
                      <td>{doc.category}</td>
                      <td>{formatDisplayDate(doc.date)}</td>
                      <td>
                        <StatusBadge status="approved">Visible</StatusBadge>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: '8px' }}>
                          {doc.file && (
                            <button
                              type="button"
                              className={styles.secondaryBtn}
                              style={{ padding: '6px 10px', fontSize: '12px' }}
                              onClick={() => setPreviewDoc(doc)}
                            >
                              <Eye size={14} />
                              <span>Preview</span>
                            </button>
                          )}
                          <button
                            type="button"
                            className={styles.primaryBtn}
                            style={{ padding: '6px 10px', fontSize: '12px' }}
                            onClick={() => handleDownload(doc)}
                          >
                            <Download size={14} />
                            <span>Download</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Preview Drawer */}
      {previewDoc && (
        <div className={styles.drawerOverlay} onClick={() => setPreviewDoc(null)}>
          <aside className={styles.drawer} style={{ maxWidth: '640px', width: '100%' }} onClick={(e) => e.stopPropagation()}>
            <div className={styles.drawerHeader}>
              <div>
                <h3>{previewDoc.name}</h3>
                <span className={styles.subText}>{previewDoc.fileName}</span>
              </div>
              <button type="button" className={styles.closeBtn} onClick={() => setPreviewDoc(null)}>
                <X size={18} />
              </button>
            </div>
            <div className={styles.drawerBody}>
              {(() => {
                const resolvedUrl = resolveFileUrl(previewDoc.file);
                const hint = `${previewDoc.file || ''} ${previewDoc.fileName || ''}`;
                const isImage = resolvedUrl && (
                  resolvedUrl.startsWith('data:image/') ||
                  /\.(jpeg|jpg|png|webp|gif)(\?|$)/i.test(hint)
                );
                const isPdf = resolvedUrl && (
                  resolvedUrl.startsWith('data:application/pdf') ||
                  /\.pdf(\?|$)/i.test(hint)
                );

                if (isImage) {
                  return (
                    <img
                      src={resolvedUrl}
                      alt={previewDoc.name}
                      style={{ width: '100%', maxHeight: '500px', objectFit: 'contain', borderRadius: '8px', border: '1px solid #e2e8f0' }}
                    />
                  );
                }
                if (isPdf) {
                  return (
                    <iframe
                      src={resolvedUrl}
                      title={previewDoc.name}
                      style={{ width: '100%', height: '500px', border: 'none', borderRadius: '8px' }}
                    />
                  );
                }
                return (
                  <p style={{ color: '#64748b', fontSize: '14px' }}>
                    Preview is not available for this file type. Click Download below to view it.
                  </p>
                );
              })()}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '12px' }}>
                <button type="button" className={styles.secondaryBtn} onClick={() => setPreviewDoc(null)}>
                  Close
                </button>
                <button type="button" className={styles.primaryBtn} onClick={() => handleDownload(previewDoc)}>
                  <Download size={14} />
                  <span>Download</span>
                </button>
              </div>
            </div>
          </aside>
        </div>
      )}
    </main>
  );
}

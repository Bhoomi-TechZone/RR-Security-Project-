import React, { useState, useEffect, useMemo } from 'react';
import { ChevronDown, CheckCircle2, X, Check } from 'lucide-react';
import Dropdown from '../common/Dropdown';
import styles from '../../pages/admin/Reimbursements.module.css';
import StatusBadge from '../common/StatusBadge';

export default function ExpenseTypeManager({
  expenseTypes = [],
  onSaveExpenseType,
  onToggleStatus,
  onDeleteExpenseType,
  addTrigger = 0
}) {
  const [modalState, setModalState] = useState({ isOpen: false, data: null });

  const uniqueExpenseTypes = useMemo(() => {
    const seen = new Set();
    return (expenseTypes || []).filter((t) => {
      const key = `${String(t.code || '').trim().toUpperCase()}::${String(t.name || '').trim().toLowerCase()}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [expenseTypes]);

  useEffect(() => {
    if (addTrigger > 0) {
      setModalState({ isOpen: true, data: null });
    }
  }, [addTrigger]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div>
        <h2 style={{ fontSize: '16px', fontWeight: 700, margin: 0, color: '#0f172a' }}>
          Configured Expense Categories &amp; Policy Limits
        </h2>
        <p style={{ fontSize: '13px', color: '#64748b', margin: '4px 0 0' }}>
          Define policy caps, receipt mandatory rules, and GL billing codes for claims.
        </p>
      </div>

      <div className={styles.tableContainer}>
        <table className={styles.dataTable}>
          <thead>
            <tr>
              <th>Expense Type</th>
              <th>Code</th>
              <th>Description</th>
              <th>Max Policy Limit</th>
              <th>Receipt Required</th>
              <th>Status</th>
              <th style={{ textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {uniqueExpenseTypes.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', padding: '32px', color: '#64748b' }}>
                  No expense categories configured for this company yet.
                </td>
              </tr>
            ) : uniqueExpenseTypes.map((type) => (
              <tr key={type._id || type.id || type.code}>
                <td style={{ whiteSpace: 'nowrap' }}>
                  <strong style={{ color: '#0f172a' }}>{type.name}</strong>
                </td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  <code style={{ background: '#eef2ff', color: '#4338ca', padding: '2px 6px', borderRadius: '4px', fontWeight: 700 }}>
                    {type.code}
                  </code>
                </td>
                <td style={{ color: '#1e293b', fontSize: '13px', fontWeight: 500, lineHeight: '1.45', wordBreak: 'break-word', whiteSpace: 'normal' }}>
                  {type.description}
                </td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  <strong style={{ color: '#0f172a', fontFamily: 'Consolas, monospace', fontSize: '13.5px' }}>
                    ₹{Number(type.maxLimit || 0).toLocaleString('en-IN')}
                  </strong>
                </td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  {type.requiresReceipt ? (
                    <span style={{ fontSize: '12px', color: '#15803d', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                      <CheckCircle2 size={13} /> Yes (Mandatory)
                    </span>
                  ) : (
                    <span style={{ fontSize: '12px', color: '#64748b', fontWeight: 500 }}>
                      Optional
                    </span>
                  )}
                </td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  <StatusBadge status={type.status} />
                </td>
                <td style={{ whiteSpace: 'nowrap', textAlign: 'right' }}>
                  <div className={styles.actionBtns}>
                    <Dropdown
                      align="right"
                      trigger={
                        <button
                          type="button"
                          className={styles.optionsActionBtn}
                          aria-label="Open expense type actions"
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
                          onClick={() => setModalState({ isOpen: true, data: type })}
                        >
                          Edit Category
                        </button>
                        <button
                          type="button"
                          className={styles.menuItemBtn}
                          style={{ color: type.status === 'Active' ? '#dc2626' : '#16a34a' }}
                          onClick={() => onToggleStatus(type)}
                        >
                          {type.status === 'Active' ? 'Deactivate' : 'Activate'}
                        </button>
                        {onDeleteExpenseType && (
                          <button
                            type="button"
                            className={styles.menuItemBtn}
                            style={{ color: '#dc2626' }}
                            onClick={() => onDeleteExpenseType(type)}
                          >
                            Delete Category
                          </button>
                        )}
                      </div>
                    </Dropdown>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Expense Type Edit Modal */}
      {modalState.isOpen && (
        <ExpenseTypeDialog
          initialData={modalState.data}
          onClose={() => setModalState({ isOpen: false, data: null })}
          onSave={(data) => {
            onSaveExpenseType(data);
            setModalState({ isOpen: false, data: null });
          }}
        />
      )}
    </div>
  );
}

function ExpenseTypeDialog({ initialData, onClose, onSave }) {
  const [name, setName] = useState(initialData?.name || '');
  const [code, setCode] = useState(initialData?.code || '');
  const [maxLimit, setMaxLimit] = useState(initialData?.maxLimit || 5000);
  const [requiresReceipt, setRequiresReceipt] = useState(initialData?.requiresReceipt ?? true);
  const [description, setDescription] = useState(initialData?.description || '');
  const [status, setStatus] = useState(initialData?.status || 'Active');

  const handleSubmit = (e) => {
    e.preventDefault();
    onSave({
      ...(initialData || {}),
      name,
      code: code.toUpperCase(),
      maxLimit: Number(maxLimit),
      requiresReceipt,
      description,
      status
    });
  };

  return (
    <div className={styles.modalOverlay} onClick={onClose}>
      <div className={styles.modalCard} onClick={(e) => e.stopPropagation()}>
        <div className={styles.modalHeader}>
          <h3 className={styles.modalTitle}>
            {initialData ? `Edit Expense Category: ${initialData.name}` : 'Add New Expense Category'}
          </h3>
          <button type="button" className={styles.iconBtn} onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className={styles.modalBody}>
            <div className={styles.formGrid}>
              <div className={styles.formGroup}>
                <label className={styles.label}>
                  Expense Type Name <span className={styles.requiredStar}>*</span>
                </label>
                <input
                  type="text"
                  className={styles.input}
                  placeholder="e.g. Travel / Conveyance"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>

              <div className={styles.formGroup}>
                <label className={styles.label}>
                  Category Code <span className={styles.requiredStar}>*</span>
                </label>
                <input
                  type="text"
                  className={styles.input}
                  placeholder="e.g. TRV, FUEL"
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  required
                />
              </div>

              <div className={styles.formGroup}>
                <label className={styles.label}>
                  Max Policy Cap (₹) <span className={styles.requiredStar}>*</span>
                </label>
                <input
                  type="number"
                  className={styles.input}
                  min={0}
                  value={maxLimit}
                  onChange={(e) => setMaxLimit(e.target.value)}
                  required
                />
              </div>

              <div className={styles.formGroup}>
                <label className={styles.label}>Category Status</label>
                <select
                  className={styles.select}
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                >
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </select>
              </div>
            </div>

            <div className={styles.formGroup}>
              <label className={styles.label}>Description / Scope</label>
              <textarea
                className={styles.textarea}
                placeholder="Clarify what expenditures fall under this head..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', color: '#334155', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={requiresReceipt}
                onChange={(e) => setRequiresReceipt(e.target.checked)}
              />
              Bill / Receipt upload is mandatory for this category
            </label>
          </div>

          <div className={styles.modalFooter}>
            <button type="button" className={styles.btnSecondary} onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className={styles.btnPrimary}>
              <Check size={15} />
              <span>Save Category</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

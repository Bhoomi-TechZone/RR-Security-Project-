import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { X, Loader2 } from 'lucide-react';
import Avatar from '../common/Avatar';
import payrollService from '../../services/payrollService';
import styles from './HoldSalaryTab.module.css';

const TITLE_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const formatTodayIso = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
};

const formatDisplayDate = (isoStr) => {
  if (!isoStr || !/^\d{4}-\d{2}-\d{2}$/.test(isoStr)) return isoStr || '—';
  const [y, m, d] = isoStr.split('-').map(Number);
  return `${String(d).padStart(2, '0')}-${TITLE_MONTHS[m - 1]}-${y}`;
};

export default function HoldSalaryTab({
  companyId,
  employees = [],
  records = [],
  addTrigger = 0,
  onRefreshData,
  onNotify
}) {
  const [holdList, setHoldList] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [removeTarget, setRemoveTarget] = useState(null);

  // Add / Edit Form State
  const [empSearch, setEmpSearch] = useState('');
  const [selectedEmpId, setSelectedEmpId] = useState('');
  const [selectedEmpName, setSelectedEmpName] = useState('');
  const [isSuggestOpen, setIsSuggestOpen] = useState(false);
  const [holdFrom, setHoldFrom] = useState(formatTodayIso);
  const [holdReason, setHoldReason] = useState('');

  // Load persisted holds from MongoDB strictly for active companyId
  const loadHolds = useCallback(async () => {
    if (!companyId) {
      setHoldList([]);
      setIsLoading(false);
      return;
    }
    setHoldList([]);
    setIsLoading(true);
    try {
      const list = await payrollService.getSalaryHolds(companyId);
      setHoldList(Array.isArray(list) ? list : []);
    } catch (err) {
      setHoldList([]);
      onNotify?.(err?.message || 'Failed to load salary holds.', 'error');
    } finally {
      setIsLoading(false);
    }
  }, [companyId, onNotify]);

  useEffect(() => {
    setIsFormOpen(false);
    setEditingItem(null);
    setRemoveTarget(null);
    setEmpSearch('');
    setSelectedEmpId('');
    setSelectedEmpName('');
    setIsSuggestOpen(false);
    setHoldFrom('');
    setHoldReason('');
    loadHolds();
  }, [companyId, loadHolds]);

  const employeeAvatarMap = useMemo(() => {
    const map = new Map();
    const source = employees.length > 0 ? employees : records;
    source.forEach((emp) => {
      const photo = emp.profilePhoto || emp.avatar || emp.photo || emp.image;
      if (!photo) return;
      [emp.employeeId, emp.empId, emp.employeeCode, emp.id, emp._id].forEach((k) => {
        if (k) map.set(String(k), photo);
      });
    });
    return map;
  }, [employees, records]);

  const employeeOptions = useMemo(() => {
    const q = empSearch.trim().toLowerCase();
    const source = employees.length > 0 ? employees : records;
    const seen = new Set();
    return source
      .filter((emp) => !emp.companyId || !companyId || String(emp.companyId) === String(companyId))
      .map((emp) => {
        const empId = String(emp.employeeId || emp.empId || emp.id || emp._id || '');
        const empName = String(emp.employeeName || emp.name || emp.fullName || empId);
        return {
          empId,
          empName,
          display: empId && empName !== empId ? `${empName} (${empId})` : empName
        };
      })
      .filter((opt) => {
        if (!opt.empId || seen.has(opt.empId)) return false;
        seen.add(opt.empId);
        return !q || opt.display.toLowerCase().includes(q);
      });
  }, [empSearch, employees, records, companyId]);

  const handleOpenAddModal = useCallback(() => {
    setEditingItem(null);
    setEmpSearch('');
    setSelectedEmpId('');
    setSelectedEmpName('');
    setIsSuggestOpen(false);
    setHoldFrom('');
    setHoldReason('');
    setIsFormOpen(true);
  }, []);

  useEffect(() => {
    if (addTrigger > 0) {
      handleOpenAddModal();
    }
  }, [addTrigger, handleOpenAddModal]);

  const handleOpenEditModal = (item) => {
    setEditingItem(item);
    setSelectedEmpId(item.employeeId);
    setSelectedEmpName(item.employeeName);
    setEmpSearch(`${item.employeeName} (${item.employeeId})`);
    setIsSuggestOpen(false);
    setHoldFrom(item.holdFrom || formatTodayIso());
    setHoldReason(item.holdReason || '');
    setIsFormOpen(true);
  };

  const handleSaveHold = async (e) => {
    e.preventDefault();
    if (isSaving) return;
    if (!companyId) {
      onNotify?.('Please select an active company first.', 'error');
      return;
    }
    if (!selectedEmpId) {
      onNotify?.('Please select an employee.', 'error');
      return;
    }
    if (!holdFrom) {
      onNotify?.('Please choose a Hold Start date.', 'error');
      return;
    }

    setIsSaving(true);
    try {
      if (editingItem) {
        const targetId = editingItem._id || editingItem.id || editingItem.employeeId;
        const updatedItem = await payrollService.updateSalaryHold(
          companyId,
          targetId,
          { holdFrom, holdReason: holdReason.trim() }
        );
        setHoldList((prev) =>
          prev.map((item) =>
            (item._id || item.id || item.employeeId) === targetId ? updatedItem : item
          )
        );
        onNotify?.(`Salary hold updated for ${editingItem.employeeName}.`, 'success');
      } else {
        if (holdList.some((item) => String(item.employeeId).toLowerCase() === String(selectedEmpId).toLowerCase())) {
          onNotify?.(`${selectedEmpName} is already in the Hold Salary list.`, 'error');
          setIsSaving(false);
          return;
        }
        const created = await payrollService.createSalaryHold(companyId, {
          employeeId: selectedEmpId,
          employeeName: selectedEmpName || selectedEmpId,
          holdFrom,
          holdReason: holdReason.trim(),
        });
        setHoldList((prev) => [created, ...prev]);
        onNotify?.(`Salary held for ${created.employeeName}.`, 'success');
      }

      setIsFormOpen(false);
      setEditingItem(null);
      await onRefreshData?.();
    } catch (err) {
      onNotify?.(err?.message || 'Failed to save salary hold.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmRemove = async () => {
    if (!removeTarget || isSaving || !companyId) return;
    setIsSaving(true);
    try {
      const targetId = removeTarget._id || removeTarget.id || removeTarget.employeeId;
      await payrollService.deleteSalaryHold(companyId, targetId);
      setHoldList((prev) =>
        prev.filter((item) => (item._id || item.id || item.employeeId) !== targetId)
      );
      onNotify?.(`Salary hold removed for ${removeTarget.employeeName}. Payroll processing will resume from the next applicable period.`, 'info');
      setRemoveTarget(null);
      await onRefreshData?.();
    } catch (err) {
      onNotify?.(err?.message || 'Failed to remove salary hold.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className={styles.wrapper}>
      <div className={styles.tableCard}>
        <div className={styles.tableScroll}>
          <table className={styles.holdTable}>
            <thead>
              <tr>
                <th>SR</th>
                <th>EMPLOYEE</th>
                <th>HOLD FROM</th>
                <th>HOLD REASON</th>
                <th className={styles.thCenter}>ACTIONS</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr>
                  <td colSpan={5} className={styles.emptyRow}>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', color: '#64748b' }}>
                      <Loader2 size={18} style={{ animation: 'spin 1s linear infinite' }} />
                      <span>Loading salary holds...</span>
                    </div>
                  </td>
                </tr>
              ) : holdList.length === 0 ? (
                <tr>
                  <td colSpan={5} className={styles.emptyRow}>
                    No employees on salary hold yet. Click <strong>Add New</strong> to hold salary for an employee.
                  </td>
                </tr>
              ) : (
                holdList.map((item, idx) => (
                  <tr key={item._id || item.id || item.employeeId}>
                    <td className={styles.srCell}>{idx + 1}</td>
                    <td>
                      <div className={styles.employeeCell}>
                        <Avatar
                          src={employeeAvatarMap.get(String(item.employeeId))}
                          name={item.employeeName}
                          size="sm"
                          status={null}
                        />
                        <div className={styles.empInfo}>
                          <span className={styles.empName}>{item.employeeName}</span>
                          <span className={styles.empCode}>{item.employeeId}</span>
                        </div>
                      </div>
                    </td>
                    <td>{formatDisplayDate(item.holdFrom)}</td>
                    <td>{item.holdReason || '—'}</td>
                    <td className={styles.actionsCell}>
                      <div className={styles.actionGroup}>
                        <button
                          type="button"
                          className={`${styles.actionBtn} ${styles.btnEdit}`}
                          onClick={() => handleOpenEditModal(item)}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className={`${styles.actionBtn} ${styles.btnRemove}`}
                          onClick={() => setRemoveTarget(item)}
                        >
                          Remove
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

      {/* Add / Edit Hold Salary Modal */}
      {isFormOpen && (
        <div className={styles.modalOverlay} onClick={() => setIsFormOpen(false)}>
          <div className={styles.modalCard} onClick={(e) => e.stopPropagation()}>
            <div className={styles.modalTopBar}>
              <h3 className={styles.modalTitle}>
                {editingItem ? 'Edit Salary Hold' : 'Hold Salary'}
              </h3>
              <button
                type="button"
                className={styles.modalCloseBtn}
                onClick={() => setIsFormOpen(false)}
                aria-label="Close"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSaveHold}>
              <div className={styles.modalBody}>
                <div className={styles.horizontalFieldRow}>
                  <label className={styles.rowLabel}>Employee</label>
                  <div className={styles.rowControlWrap}>
                    <input
                      type="text"
                      className={styles.formInput}
                      placeholder="Search Employee"
                      value={empSearch}
                      disabled={Boolean(editingItem)}
                      onFocus={() => !editingItem && setIsSuggestOpen(true)}
                      onChange={(e) => {
                        const val = e.target.value;
                        setEmpSearch(val);
                        setIsSuggestOpen(true);
                        if (selectedEmpId) {
                          setSelectedEmpId('');
                          setSelectedEmpName('');
                        }
                      }}
                    />
                    {!editingItem && isSuggestOpen && (
                      <div className={styles.suggestListFloating}>
                        {employeeOptions.length === 0 ? (
                          <div className={styles.suggestEmpty}>No matching employee found.</div>
                        ) : (
                          employeeOptions.map((opt) => (
                            <button
                              key={opt.empId}
                              type="button"
                              className={`${styles.suggestOptionBtn} ${
                                selectedEmpId === opt.empId ? styles.suggestOptionPicked : ''
                              }`}
                              onClick={() => {
                                setSelectedEmpId(opt.empId);
                                setSelectedEmpName(opt.empName);
                                setEmpSearch(opt.display);
                                setIsSuggestOpen(false);
                              }}
                            >
                              {opt.display}
                            </button>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className={styles.horizontalFieldRow}>
                  <div className={styles.rowLabelWithInfo}>
                    <label className={styles.rowLabel}>Hold Start</label>
                    <span className={styles.infoWrap} tabIndex={0} role="note" aria-label="Hold Start info">
                      <span className={styles.plumInfoBadge}>i</span>
                      <span className={styles.infoPopoverBox}>
                        Salary calculation and payouts are excluded for all payroll periods ending on or after this Hold Start date until the hold is removed.
                      </span>
                    </span>
                  </div>
                  <div className={styles.rowControlWrap}>
                    <input
                      type="date"
                      className={styles.dateInputCompact}
                      value={holdFrom}
                      onChange={(e) => setHoldFrom(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <div className={styles.horizontalFieldRow}>
                  <label className={styles.rowLabel}>Notes</label>
                  <div className={styles.rowControlWrap}>
                    <input
                      type="text"
                      className={styles.formInput}
                      placeholder="Optional note (recommended for audit & reference)"
                      value={holdReason}
                      onChange={(e) => setHoldReason(e.target.value)}
                    />
                  </div>
                </div>
              </div>

              <div className={styles.modalFooter}>
                <button
                  type="button"
                  className={styles.textCloseBtn}
                  onClick={() => setIsFormOpen(false)}
                >
                  Close
                </button>
                <button type="submit" className={styles.saveSolidBtn}>
                  Save
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Remove Hold Confirmation Modal */}
      {removeTarget && (
        <div className={styles.modalOverlay} onClick={() => setRemoveTarget(null)}>
          <div className={styles.confirmModalCard} onClick={(e) => e.stopPropagation()}>
            <div className={styles.confirmHeaderBar}>
              <span>Remove Salary Hold</span>
              <button
                type="button"
                className={styles.modalCloseBtn}
                onClick={() => setRemoveTarget(null)}
                aria-label="Close"
              >
                <X size={19} />
              </button>
            </div>
            <div className={styles.confirmBody}>
              <span className={styles.confirmQuestionBadge} aria-hidden="true">
                ?
              </span>
              <div className={styles.confirmContent}>
                <p className={styles.confirmText}>
                  Removing <strong>{removeTarget.employeeName} ({removeTarget.employeeId})</strong>{' '}
                  from salary hold will release their salary for upcoming payroll runs.
                </p>
                <p className={styles.confirmWarning}>
                  Are you sure you want to remove this salary hold?
                </p>
              </div>
            </div>
            <div className={styles.confirmFooter}>
              <button
                type="button"
                className={styles.confirmCancelBtn}
                onClick={() => setRemoveTarget(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className={styles.confirmAmberBtn}
                onClick={handleConfirmRemove}
              >
                Remove
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

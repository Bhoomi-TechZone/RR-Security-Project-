import React, { useState, useEffect } from 'react';
import { X, Info, Save } from 'lucide-react';
import styles from './LeaveTypeModal.module.css';

export default function LeaveTypeModal({
  isOpen,
  mode = 'add', // 'add' | 'edit' | 'view'
  initialData = null,
  onClose,
  onSave
}) {
  const [formData, setFormData] = useState({
    code: '',
    name: '',
    color: '#3b82f6',
    probation: 'allow',
    category: 'Paid',
    paidType: 'paid',
    trackBalance: true,
    allowLeaveRequests: true,
    allowFutureRequests: false,
    advanceLeaves: 0,
    pastDaysAllowed: 0,
    monthlyLimit: 0,
    annualQuota: 12,
    carryForward: 'No',
    maxAccumulation: 0,
    encashment: 'No',
    status: 'Active',
    description: ''
  });

  const [errors, setErrors] = useState({});

  useEffect(() => {
    if (initialData) {
      const isPaid = initialData.paidType
        ? initialData.paidType !== 'unpaid'
        : (initialData.category || 'Paid') !== 'Unpaid';
      const quotaVal = initialData.annualQuota ?? initialData.quota ?? (!isPaid ? 0 : 12);
      const cfVal = (initialData.carryForward === true || initialData.carryForward === 'Yes') ? 'Yes' : 'No';
      const maxAccVal = initialData.maxAccumulation ?? initialData.maxCarryForward ?? 0;
      const encashVal = (initialData.encashment === true || initialData.encashment === 'Yes') ? 'Yes' : 'No';

      setFormData({
        code: initialData.code || '',
        name: initialData.name || '',
        color: initialData.color || '#3b82f6',
        probation: initialData.probation || 'allow',
        category: isPaid ? 'Paid' : 'Unpaid',
        paidType: isPaid ? 'paid' : 'unpaid',
        trackBalance: initialData.trackBalance !== undefined ? Boolean(initialData.trackBalance) : isPaid,
        allowLeaveRequests: initialData.allowLeaveRequests !== false,
        allowFutureRequests: Boolean(initialData.allowFutureRequests),
        advanceLeaves: initialData.advanceLeaves ?? 0,
        pastDaysAllowed: initialData.pastDaysAllowed ?? 0,
        monthlyLimit: initialData.monthlyLimit ?? 0,
        annualQuota: quotaVal,
        carryForward: cfVal,
        maxAccumulation: maxAccVal,
        encashment: encashVal,
        status: initialData.status || 'Active',
        description: initialData.description || ''
      });
    } else {
      setFormData({
        code: '',
        name: '',
        color: '#3b82f6',
        probation: 'allow',
        category: 'Paid',
        paidType: 'paid',
        trackBalance: true,
        allowLeaveRequests: true,
        allowFutureRequests: false,
        advanceLeaves: 0,
        pastDaysAllowed: 0,
        monthlyLimit: 0,
        annualQuota: 12,
        carryForward: 'No',
        maxAccumulation: 0,
        encashment: 'No',
        status: 'Active',
        description: ''
      });
    }
    setErrors({});
  }, [initialData, isOpen]);

  if (!isOpen) return null;

  const isViewOnly = mode === 'view';

  const handleChange = (field, value) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: null }));
    }
  };

  const handleNumChange = (field, raw) => {
    const val = raw === '' ? '' : Math.max(0, parseInt(raw, 10) || 0);
    handleChange(field, val);
  };

  const handleNumBlur = (field) => {
    if (formData[field] === '' || formData[field] === undefined) {
      handleChange(field, 0);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (isViewOnly) {
      onClose();
      return;
    }

    const errs = {};
    if (!formData.name.trim()) errs.name = 'Leave name is required';
    if (!formData.code.trim()) errs.code = 'Short name is required (e.g. CL, SL, EL)';

    if (Object.keys(errs).length > 0) {
      setErrors(errs);
      return;
    }

    onSave({
      ...formData,
      advanceLeaves: formData.advanceLeaves === '' ? 0 : Number(formData.advanceLeaves || 0),
      pastDaysAllowed: formData.pastDaysAllowed === '' ? 0 : Number(formData.pastDaysAllowed || 0),
      monthlyLimit: formData.monthlyLimit === '' ? 0 : Number(formData.monthlyLimit || 0),
      annualQuota: Number(formData.annualQuota || 0),
      maxAccumulation: Number(formData.maxAccumulation || 0)
    });
  };

  return (
    <div className={styles.overlay} role="dialog" aria-modal="true" onClick={onClose}>
      <div className={styles.modalCard} onClick={(e) => e.stopPropagation()}>
        <div className={styles.header}>
          <h2 className={styles.title}>
            {mode === 'add' ? 'Add Leave Type' : mode === 'edit' ? 'Edit Leave Type' : 'Leave Type Details'}
          </h2>
          <button type="button" className={styles.closeBtn} onClick={onClose} aria-label="Close modal">
            <X size={18} />
          </button>
        </div>

        <form id="leaveTypeForm" onSubmit={handleSubmit} className={styles.body}>
          <div className={styles.leaveFormWrap}>
            <div className={styles.leaveHRow}>
              <label className={styles.leaveHLabel}>
                Leave Name <span className={styles.req}>*</span>
              </label>
              <div className={styles.leaveHControl}>
                <input
                  type="text"
                  placeholder="e.g. Casual Leave, Sick Leave"
                  className={`${styles.input} ${errors.name ? styles.inputError : ''}`}
                  value={formData.name}
                  onChange={(e) => handleChange('name', e.target.value)}
                  disabled={isViewOnly}
                />
                {errors.name && <span className={styles.errorText}>{errors.name}</span>}
              </div>
            </div>

            <div className={styles.leaveHRow}>
              <label className={styles.leaveHLabel}>
                Short Name <span className={styles.req}>*</span>
              </label>
              <div className={styles.leaveHControl}>
                <input
                  type="text"
                  placeholder="e.g. CL, SL, EL"
                  className={`${styles.input} ${errors.code ? styles.inputError : ''}`}
                  value={formData.code}
                  onChange={(e) => handleChange('code', e.target.value.toUpperCase())}
                  disabled={isViewOnly || (mode === 'edit' && Boolean(initialData?.code))}
                />
                {errors.code && <span className={styles.errorText}>{errors.code}</span>}
              </div>
            </div>

            <div className={styles.leaveHRow}>
              <label className={styles.leaveHLabel}>
                Color <span className={styles.req}>*</span>
              </label>
              <div className={styles.leaveHControl} style={{ flexDirection: 'row', alignItems: 'center', gap: '12px' }}>
                <input
                  type="color"
                  className={styles.input}
                  style={{ width: '180px', height: '38px', padding: '4px', cursor: isViewOnly ? 'not-allowed' : 'pointer' }}
                  value={formData.color || '#3b82f6'}
                  onChange={(e) => handleChange('color', e.target.value)}
                  disabled={isViewOnly}
                />
                <span
                  className={styles.leaveColorPreview}
                  style={{ backgroundColor: formData.color || '#3b82f6' }}
                  title={formData.color || '#3b82f6'}
                />
              </div>
            </div>

            <div className={styles.leaveHRow}>
              <label className={styles.leaveHLabel}>
                Probation Rule <span className={styles.req}>*</span>
                <span className={styles.leaveTooltipWrap} data-tooltip="Control whether employees on probation can avail this leave">
                  <Info size={14} className={styles.leaveInfoIcon} />
                </span>
              </label>
              <div className={styles.leaveHControl}>
                <select
                  className={styles.select}
                  style={{ width: '160px' }}
                  value={formData.probation}
                  onChange={(e) => handleChange('probation', e.target.value)}
                  disabled={isViewOnly}
                >
                  <option value="allow">Allow</option>
                  <option value="disallow">Disallow</option>
                </select>
              </div>
            </div>

            <div className={styles.leaveOptionsSection}>
              <div className={styles.leaveOptionsTitle}>Options</div>
              <div className={styles.leaveOptionsGrid}>
                <label className={styles.leaveCheckLabel}>
                  <input
                    type="checkbox"
                    checked={formData.paidType !== 'unpaid'}
                    onChange={(e) => {
                      const nextPaid = e.target.checked;
                      setFormData((prev) => ({
                        ...prev,
                        paidType: nextPaid ? 'paid' : 'unpaid',
                        category: nextPaid ? 'Paid' : 'Unpaid',
                      }));
                    }}
                    disabled={isViewOnly}
                  />
                  <span>This is a Paid Leave</span>
                </label>

                <label className={styles.leaveCheckLabel}>
                  <input
                    type="checkbox"
                    checked={formData.allowLeaveRequests !== false}
                    onChange={(e) => {
                      const nextAllow = e.target.checked;
                      setFormData((prev) => ({
                        ...prev,
                        allowLeaveRequests: nextAllow,
                        allowFutureRequests: nextAllow ? prev.allowFutureRequests : false,
                      }));
                    }}
                    disabled={isViewOnly}
                  />
                  <span>Allow Leave Requests</span>
                  <span className={styles.leaveTooltipWrap} data-tooltip="Allow employees to apply for this leave from portal">
                    <Info size={14} className={styles.leaveInfoIcon} />
                  </span>
                </label>

                <label className={styles.leaveCheckLabel}>
                  <input
                    type="checkbox"
                    checked={formData.trackBalance !== false}
                    onChange={(e) => handleChange('trackBalance', e.target.checked)}
                    disabled={isViewOnly}
                  />
                  <span>Maintain Leave Balance</span>
                </label>

                <label className={`${styles.leaveCheckLabel} ${formData.allowLeaveRequests === false ? styles.leaveCheckDisabled : ''}`}>
                  <input
                    type="checkbox"
                    disabled={isViewOnly || formData.allowLeaveRequests === false}
                    checked={Boolean(formData.allowFutureRequests)}
                    onChange={(e) => handleChange('allowFutureRequests', e.target.checked)}
                  />
                  <span>Allow Future Requests</span>
                  <span className={styles.leaveTooltipWrap} data-tooltip="Allow applying for future dates">
                    <Info size={14} className={styles.leaveInfoIcon} />
                  </span>
                </label>
              </div>
            </div>

            <div className={styles.leaveRulesStack}>
              <div className={styles.leaveRuleRow}>
                <span className={styles.leaveRulePrefix}>Allow</span>
                <input
                  type="number"
                  min="0"
                  className={styles.leaveRuleNumInput}
                  value={formData.advanceLeaves}
                  onChange={(e) => handleNumChange('advanceLeaves', e.target.value)}
                  onBlur={() => handleNumBlur('advanceLeaves')}
                  disabled={isViewOnly}
                />
                <span className={styles.leaveRuleSuffix}>advance leave(s)</span>
                <span className={styles.leaveTooltipWrap} data-tooltip="Maximum advance leaves allowed beyond current balance">
                  <Info size={14} className={styles.leaveInfoIcon} />
                </span>
              </div>

              <div className={styles.leaveRuleRow}>
                <span className={styles.leaveRulePrefix}>Requests allowed for</span>
                <input
                  type="number"
                  min="0"
                  className={styles.leaveRuleNumInput}
                  value={formData.pastDaysAllowed}
                  onChange={(e) => handleNumChange('pastDaysAllowed', e.target.value)}
                  onBlur={() => handleNumBlur('pastDaysAllowed')}
                  disabled={isViewOnly}
                />
                <span className={styles.leaveRuleSuffix}>day(s) in past</span>
                <span className={styles.leaveTooltipWrap} data-tooltip="Number of past days allowed for backdated leave requests">
                  <Info size={14} className={styles.leaveInfoIcon} />
                </span>
              </div>

              <div className={styles.leaveRuleRow}>
                <span className={styles.leaveRulePrefix}>Limit to</span>
                <input
                  type="number"
                  min="0"
                  className={styles.leaveRuleNumInput}
                  value={formData.monthlyLimit}
                  onChange={(e) => handleNumChange('monthlyLimit', e.target.value)}
                  onBlur={() => handleNumBlur('monthlyLimit')}
                  disabled={isViewOnly}
                />
                <span className={styles.leaveRuleSuffix}>leave(s) every month</span>
                <span className={styles.leaveTooltipWrap} data-tooltip="Maximum leaves allowed per month (0 = no monthly cap)">
                  <Info size={14} className={styles.leaveInfoIcon} />
                </span>
              </div>
            </div>
          </div>
        </form>

        <div className={styles.footer}>
          <button type="button" className={styles.closeTextBtn} onClick={onClose}>
            Close
          </button>
          {!isViewOnly && (
            <button type="submit" form="leaveTypeForm" className={styles.saveRedBtn}>
              <Save size={15} />
              <span>Save</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

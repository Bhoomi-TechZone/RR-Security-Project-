import React, { useState, useEffect } from 'react';
import { X, Info, Copy, ArrowRight } from 'lucide-react';
import styles from './LeavePolicyModal.module.css';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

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

const createEmptyMonthMap = () =>
  MONTHS.reduce((acc, m) => {
    acc[m] = 0;
    return acc;
  }, {});

const createDefaultPolicy = (existing = {}) => ({
  grantEnabled: Boolean(existing.grantEnabled),
  grantCondition: existing.grantCondition || 'presents_gte',
  grantThreshold: existing.grantThreshold ?? 0,
  grantMonths: { ...createEmptyMonthMap(), ...(existing.grantMonths || {}) },
  resetNegativeBalance: Boolean(existing.resetNegativeBalance),
  lapseEnabled: Boolean(existing.lapseEnabled),
  lapseMonths: { ...createEmptyMonthMap(), ...(existing.lapseMonths || {}) },
  doNotApplyDuringProbation: Boolean(existing.doNotApplyDuringProbation),
  doNotApplyAfterProbation: Boolean(existing.doNotApplyAfterProbation),
  autoApplyEnabled: Boolean(existing.autoApplyEnabled),
  autoApplyDays: existing.autoApplyDays ?? 0,
  grantOnJoining: existing.grantOnJoining ?? 0,
  grantOnConfirmation: existing.grantOnConfirmation ?? 0,
});

function LeavePolicyModal({ isOpen, onClose, leaveItem, onSave }) {
  const [policy, setPolicy] = useState(() => createDefaultPolicy(leaveItem?.policy));

  useEffect(() => {
    if (isOpen && leaveItem) {
      setPolicy(createDefaultPolicy(leaveItem.policy));
    }
  }, [isOpen, leaveItem]);

  if (!isOpen || !leaveItem) return null;

  const leaveColor = leaveItem.color || getLeaveDefaultColor(leaveItem.code);

  const handleNumberChange = (setterKey, raw) => {
    const val = raw === '' ? '' : Math.max(0, parseInt(raw, 10) || 0);
    setPolicy((prev) => ({ ...prev, [setterKey]: val }));
  };

  const handleNumberBlur = (setterKey) => {
    setPolicy((prev) => ({
      ...prev,
      [setterKey]: prev[setterKey] === '' || prev[setterKey] === undefined ? 0 : prev[setterKey],
    }));
  };

  const handleMonthChange = (mapKey, month, raw) => {
    const val = raw === '' ? '' : Math.max(0, parseInt(raw, 10) || 0);
    setPolicy((prev) => ({
      ...prev,
      [mapKey]: { ...prev[mapKey], [month]: val },
    }));
  };

  const handleMonthBlur = (mapKey, month) => {
    setPolicy((prev) => ({
      ...prev,
      [mapKey]: {
        ...prev[mapKey],
        [month]: prev[mapKey][month] === '' || prev[mapKey][month] === undefined ? 0 : prev[mapKey][month],
      },
    }));
  };

  const copyJanToAll = (mapKey) => {
    setPolicy((prev) => {
      const janVal = prev[mapKey].Jan === '' ? 0 : Number(prev[mapKey].Jan || 0);
      const updated = MONTHS.reduce((acc, m) => {
        acc[m] = janVal;
        return acc;
      }, {});
      return { ...prev, [mapKey]: updated };
    });
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const cleanMonths = (mObj) =>
      MONTHS.reduce((acc, m) => {
        acc[m] = mObj[m] === '' ? 0 : Number(mObj[m] || 0);
        return acc;
      }, {});

    onSave(leaveItem, {
      ...policy,
      grantThreshold: policy.grantThreshold === '' ? 0 : Number(policy.grantThreshold || 0),
      autoApplyDays: policy.autoApplyDays === '' ? 0 : Number(policy.autoApplyDays || 0),
      grantOnJoining: policy.grantOnJoining === '' ? 0 : Number(policy.grantOnJoining || 0),
      grantOnConfirmation: policy.grantOnConfirmation === '' ? 0 : Number(policy.grantOnConfirmation || 0),
      grantMonths: cleanMonths(policy.grantMonths),
      lapseMonths: cleanMonths(policy.lapseMonths),
    });
  };

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
        <div className={styles.header}>
          <div>
            <h2 className={styles.title}>Edit Leave Policy</h2>
            <div className={styles.leaveIdentity}>
              <span className={styles.colorDot} style={{ backgroundColor: leaveColor }} />
              <span className={styles.leaveName}>{leaveItem.name}</span>
            </div>
          </div>
          <button type="button" className={styles.closeBtn} onClick={onClose} aria-label="Close modal">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className={styles.form}>
          <div className={styles.grid}>
            {/* Column 1: Grant Leaves */}
            <div className={styles.grantCard}>
              <div className={styles.toggleHeader}>
                <button
                  type="button"
                  role="switch"
                  aria-checked={policy.grantEnabled}
                  className={`${styles.switchTrack} ${policy.grantEnabled ? styles.switchOn : ''}`}
                  onClick={() => setPolicy((prev) => ({ ...prev, grantEnabled: !prev.grantEnabled }))}
                >
                  <span className={styles.switchThumb} />
                </button>
                <span className={styles.cardHeading}>Grant Leaves</span>
              </div>

              {policy.grantEnabled && (
                <div className={styles.cardBody}>
                  <div className={styles.conditionRow}>
                    <select
                      className={styles.conditionSelect}
                      value={policy.grantCondition}
                      onChange={(e) => setPolicy((prev) => ({ ...prev, grantCondition: e.target.value }))}
                    >
                      <option value="presents_gte">If Presents are more than or equal to</option>
                      <option value="working_gte">If Working Days are more than or equal to</option>
                      <option value="always">Always grant monthly</option>
                    </select>
                    <input
                      type="number"
                      min="0"
                      className={styles.smallNumInput}
                      value={policy.grantThreshold}
                      onChange={(e) => handleNumberChange('grantThreshold', e.target.value)}
                      onBlur={() => handleNumberBlur('grantThreshold')}
                    />
                  </div>

                  <div className={styles.subText}>then grant leaves as follows:</div>

                  <div className={styles.monthsGrid}>
                    {MONTHS.map((m) => (
                      <div key={m} className={styles.monthCell}>
                        <div className={styles.monthLabelRow}>
                          <span>{m}</span>
                          {m === 'Jan' && (
                            <button
                              type="button"
                              className={styles.copyJanBtn}
                              onClick={() => copyJanToAll('grantMonths')}
                              title="Copy Jan value to all months"
                            >
                              <Copy size={11} />
                              <ArrowRight size={10} />
                            </button>
                          )}
                        </div>
                        <input
                          type="number"
                          min="0"
                          className={styles.monthInput}
                          value={policy.grantMonths[m]}
                          onChange={(e) => handleMonthChange('grantMonths', m, e.target.value)}
                          onBlur={() => handleMonthBlur('grantMonths', m)}
                        />
                      </div>
                    ))}
                  </div>

                  <label className={styles.checkboxRow}>
                    <input
                      type="checkbox"
                      checked={policy.resetNegativeBalance}
                      onChange={(e) => setPolicy((prev) => ({ ...prev, resetNegativeBalance: e.target.checked }))}
                    />
                    <span>Reset negative balance before grant</span>
                    <span className={styles.tooltipWrap} data-tooltip="Resets negative leave balance to 0 before adding monthly grant">
                      <Info size={14} className={styles.infoIcon} />
                    </span>
                  </label>
                </div>
              )}
            </div>

            {/* Column 2: Lapse Leaves */}
            <div className={styles.lapseCard}>
              <div className={styles.toggleHeader}>
                <button
                  type="button"
                  role="switch"
                  aria-checked={policy.lapseEnabled}
                  className={`${styles.switchTrack} ${policy.lapseEnabled ? styles.switchOn : ''}`}
                  onClick={() => setPolicy((prev) => ({ ...prev, lapseEnabled: !prev.lapseEnabled }))}
                >
                  <span className={styles.switchThumb} />
                </button>
                <span className={styles.cardHeading}>Lapse Leaves</span>
              </div>

              {policy.lapseEnabled && (
                <div className={styles.cardBody}>
                  <div className={styles.subText}>
                    Lapse balance of leaves <strong>above:</strong>
                  </div>

                  <div className={styles.monthsGrid}>
                    {MONTHS.map((m) => (
                      <div key={m} className={styles.monthCell}>
                        <div className={styles.monthLabelRow}>
                          <span>{m}</span>
                          {m === 'Jan' && (
                            <button
                              type="button"
                              className={styles.copyJanBtn}
                              onClick={() => copyJanToAll('lapseMonths')}
                              title="Copy Jan value to all months"
                            >
                              <Copy size={11} />
                              <ArrowRight size={10} />
                            </button>
                          )}
                        </div>
                        <input
                          type="number"
                          min="0"
                          className={styles.monthInput}
                          value={policy.lapseMonths[m]}
                          onChange={(e) => handleMonthChange('lapseMonths', m, e.target.value)}
                          onBlur={() => handleMonthBlur('lapseMonths', m)}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Column 3: Other Options & Fixed Grant */}
            <div className={styles.rightStack}>
              <div className={styles.outlineCard}>
                <div className={styles.outlineTitle}>Other Options</div>

                <label className={styles.checkboxRow}>
                  <input
                    type="checkbox"
                    checked={policy.doNotApplyDuringProbation}
                    onChange={(e) => setPolicy((prev) => ({ ...prev, doNotApplyDuringProbation: e.target.checked }))}
                  />
                  <span>
                    Do not apply <strong>during</strong> probation
                  </span>
                  <span className={styles.tooltipWrap} data-tooltip="Skip leave grant/lapse rules while employee is on probation">
                    <Info size={14} className={styles.infoIcon} />
                  </span>
                </label>

                <label className={styles.checkboxRow}>
                  <input
                    type="checkbox"
                    checked={policy.doNotApplyAfterProbation}
                    onChange={(e) => setPolicy((prev) => ({ ...prev, doNotApplyAfterProbation: e.target.checked }))}
                  />
                  <span>
                    Do not apply <strong>after</strong> probation
                  </span>
                  <span className={styles.tooltipWrap} data-tooltip="Stop applying this policy once probation is completed">
                    <Info size={14} className={styles.infoIcon} />
                  </span>
                </label>

                <div className={styles.autoApplyRow}>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={policy.autoApplyEnabled}
                    className={`${styles.switchTrack} ${policy.autoApplyEnabled ? styles.switchOn : ''}`}
                    onClick={() => setPolicy((prev) => ({ ...prev, autoApplyEnabled: !prev.autoApplyEnabled }))}
                  >
                    <span className={styles.switchThumb} />
                  </button>
                  <span className={styles.cardHeading}>Auto Apply</span>
                  <span className={styles.tooltipWrap} data-tooltip="Automatically adjust absences against this leave balance">
                    <Info size={14} className={styles.infoIcon} />
                  </span>
                  {policy.autoApplyEnabled && (
                    <div className={styles.autoApplyDaysWrap}>
                      <input
                        type="number"
                        min="0"
                        className={styles.smallNumInput}
                        style={{ width: '68px' }}
                        value={policy.autoApplyDays}
                        onChange={(e) => handleNumberChange('autoApplyDays', e.target.value)}
                        onBlur={() => handleNumberBlur('autoApplyDays')}
                      />
                      <span className={styles.unitText}>days</span>
                    </div>
                  )}
                </div>
              </div>

              <div className={styles.outlineCard}>
                <div className={styles.outlineTitle}>Fixed Grant</div>

                <div className={styles.fixedGrantRow}>
                  <span className={styles.fixedLabel}>Grant</span>
                  <input
                    type="number"
                    min="0"
                    className={styles.smallNumInput}
                    style={{ width: '68px' }}
                    value={policy.grantOnJoining}
                    onChange={(e) => handleNumberChange('grantOnJoining', e.target.value)}
                    onBlur={() => handleNumberBlur('grantOnJoining')}
                  />
                  <span className={styles.unitText}>leaves on joining</span>
                </div>

                <div className={styles.fixedGrantRow}>
                  <span className={styles.fixedLabel}>Grant</span>
                  <input
                    type="number"
                    min="0"
                    className={styles.smallNumInput}
                    style={{ width: '68px' }}
                    value={policy.grantOnConfirmation}
                    onChange={(e) => handleNumberChange('grantOnConfirmation', e.target.value)}
                    onBlur={() => handleNumberBlur('grantOnConfirmation')}
                  />
                  <span className={styles.unitText}>leaves on confirmation</span>
                </div>
              </div>
            </div>
          </div>

          <div className={styles.footer}>
            <button type="button" className={styles.cancelBtn} onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className={styles.saveBtn}>
              Save
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default LeavePolicyModal;

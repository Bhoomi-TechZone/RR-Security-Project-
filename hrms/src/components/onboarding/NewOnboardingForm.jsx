import React, { useState, useRef, useEffect } from 'react';
import { Layers, ChevronDown, Search, Check, X, Save } from 'lucide-react';
import styles from '../employees/NewEmployeeForm.module.css';
import companyStyles from '../companies/CompanyForm.module.css';

const parseListField = (val) => {
  if (!val) return [];
  if (Array.isArray(val)) return val;
  if (typeof val === 'string') {
    return val.split(',').map((s) => s.trim()).filter(Boolean);
  }
  return [];
};

function NewOnboardingForm({
  formData,
  setFormData,
  errors,
  candidates,
  selectedCandidateId,
  onCandidateSelect,
  availableDepartments,
  availableDesignations,
  onChange,
  onSubmit,
  onCancel,
  onSwitchToDetailed,
  isSubmitting
}) {
  const deptDropdownRef = useRef(null);
  const [isDeptDropdownOpen, setIsDeptDropdownOpen] = useState(false);
  const [deptSearchTerm, setDeptSearchTerm] = useState('');

  const desigDropdownRef = useRef(null);
  const [isDesigDropdownOpen, setIsDesigDropdownOpen] = useState(false);
  const [desigSearchTerm, setDesigSearchTerm] = useState('');

  useEffect(() => {
    if (!isDeptDropdownOpen && !isDesigDropdownOpen) return;
    const handleClickOutside = (e) => {
      if (deptDropdownRef.current && !deptDropdownRef.current.contains(e.target)) {
        setIsDeptDropdownOpen(false);
      }
      if (desigDropdownRef.current && !desigDropdownRef.current.contains(e.target)) {
        setIsDesigDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isDeptDropdownOpen, isDesigDropdownOpen]);

  const selectedDepartments = parseListField(formData.departments ?? formData.jobCategory);
  const deptOptions = Array.from(new Set([...availableDepartments, ...selectedDepartments]));
  const filteredDepartments = deptOptions.filter((d) =>
    (d || '').toLowerCase().includes(deptSearchTerm.trim().toLowerCase())
  );

  const selectedDesignations = parseListField(formData.appliedFor);
  const desigOptions = Array.from(new Set([...availableDesignations, ...selectedDesignations]));
  const filteredDesignations = desigOptions.filter((d) =>
    (d || '').toLowerCase().includes(desigSearchTerm.trim().toLowerCase())
  );

  const handleDeptToggle = (dept) => {
    const next = selectedDepartments.includes(dept)
      ? selectedDepartments.filter((d) => d !== dept)
      : [...selectedDepartments, dept];
    setFormData((prev) => ({
      ...prev,
      departments: next,
      jobCategory: next.join(', ')
    }));
  };

  const handleDesigToggle = (des) => {
    const next = selectedDesignations.includes(des)
      ? selectedDesignations.filter((d) => d !== des)
      : [...selectedDesignations, des];
    setFormData((prev) => ({ ...prev, appliedFor: next }));
  };

  return (
    <div className={styles.container}>
      {/* Top Header */}
      <div className={styles.header}>
        <div className={styles.titleArea}>
          <h1 className={styles.title}>New Candidate Onboarding</h1>
          <p className={styles.subtitle}>
            Add new onboarding record by entering candidate, joining, and banking details.
          </p>
        </div>

        <div className={styles.headerActions}>
          {onSwitchToDetailed && (
            <button
              type="button"
              className={styles.toggleDetailedBtn}
              onClick={onSwitchToDetailed}
              title="Open full sectioned onboarding form"
            >
              <Layers size={14} />
              <span>Detailed Form</span>
            </button>
          )}
        </div>
      </div>

      {/* Main 2-Column Form Grid */}
      <form onSubmit={onSubmit} className={styles.formGrid}>
        {/* LEFT COLUMN */}
        <div className={styles.leftColumn}>
          {/* Onboarding ID + Select Candidate */}
          <div className={styles.twoColRow}>
            <div className={styles.fieldGroup}>
              <label className={styles.fieldLabel}>Onboarding ID</label>
              <input
                type="text"
                className={styles.inputField}
                style={{ backgroundColor: '#f1f5f9', fontWeight: 600, fontFamily: 'monospace' }}
                value={formData.id}
                readOnly
              />
              <p className={styles.helperText}>Will be auto-generated</p>
            </div>

            <div className={styles.fieldGroup}>
              <label className={styles.fieldLabel}>Select Candidate (Optional)</label>
              <div className={styles.selectWrapper}>
                <select
                  className={styles.selectField}
                  value={selectedCandidateId}
                  onChange={(e) => onCandidateSelect(e.target.value)}
                >
                  <option value="">— Direct Entry / Walk-in —</option>
                  {candidates.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.id}) • {c.appliedFor}
                    </option>
                  ))}
                </select>
                <ChevronDown size={14} className={styles.selectArrow} />
              </div>
            </div>
          </div>

          {/* Candidate Full Name + Primary Mobile */}
          <div className={styles.twoColRow}>
            <div className={styles.fieldGroup}>
              <label className={styles.fieldLabel}>
                Candidate Full Name <span className={styles.required}>*</span>
              </label>
              <input
                type="text"
                name="candidateName"
                className={styles.inputField}
                placeholder="e.g. Ramesh Kumar Sharma"
                value={formData.candidateName}
                onChange={onChange}
                required
              />
              {errors.candidateName && (
                <span style={{ fontSize: '11.5px', color: '#dc2626' }}>{errors.candidateName}</span>
              )}
            </div>

            <div className={styles.fieldGroup}>
              <label className={styles.fieldLabel}>
                Primary Mobile Number <span className={styles.required}>*</span>
              </label>
              <input
                type="tel"
                name="mobile"
                maxLength={10}
                className={styles.inputField}
                placeholder="10-digit primary mobile"
                value={formData.mobile}
                onChange={onChange}
                required
              />
              {errors.mobile && (
                <span style={{ fontSize: '11.5px', color: '#dc2626' }}>{errors.mobile}</span>
              )}
            </div>
          </div>

          {/* Email ID + Offered Gross Salary */}
          <div className={styles.twoColRow}>
            <div className={styles.fieldGroup}>
              <label className={styles.fieldLabel}>Email ID</label>
              <input
                type="email"
                name="email"
                className={styles.inputField}
                placeholder="name@example.com"
                value={formData.email}
                onChange={onChange}
              />
            </div>

            <div className={styles.fieldGroup}>
              <label className={styles.fieldLabel}>
                Offered Gross Salary (₹) <span className={styles.required}>*</span>
              </label>
              <input
                type="number"
                name="offeredSalary"
                min="0"
                className={styles.inputField}
                placeholder="e.g. 19000"
                value={formData.offeredSalary}
                onChange={onChange}
                required
              />
              {errors.offeredSalary && (
                <span style={{ fontSize: '11.5px', color: '#dc2626' }}>{errors.offeredSalary}</span>
              )}
            </div>
          </div>

          {/* Departments (Multi-select) + Designation / Role (Multi-select) */}
          <div className={styles.twoColRow}>
            <div className={styles.fieldGroup} ref={deptDropdownRef}>
              <label className={styles.fieldLabel}>
                Departments
                {selectedDepartments.length > 0 && (
                  <span style={{ fontSize: '11px', color: '#2563eb', marginLeft: '4px' }}>
                    ({selectedDepartments.length})
                  </span>
                )}
              </label>
              <div className={companyStyles.multiSelectContainer}>
                <div
                  tabIndex={0}
                  role="combobox"
                  aria-expanded={isDeptDropdownOpen}
                  className={`${companyStyles.multiSelectTrigger} ${isDeptDropdownOpen ? companyStyles.multiSelectTriggerOpen : ''}`}
                  onClick={() => setIsDeptDropdownOpen((prev) => !prev)}
                >
                  <div className={companyStyles.multiSelectValuesWrap}>
                    {selectedDepartments.length === 0 ? (
                      <span className={companyStyles.multiSelectPlaceholder}>Select departments...</span>
                    ) : (
                      <>
                        {selectedDepartments.slice(0, 1).map((dept) => (
                          <span key={dept} className={companyStyles.multiSelectTag} title={dept}>
                            <span>{dept}</span>
                            <button
                              type="button"
                              className={companyStyles.multiSelectTagRemove}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeptToggle(dept);
                              }}
                            >
                              <X size={10} />
                            </button>
                          </span>
                        ))}
                        {selectedDepartments.length > 1 && (
                          <span className={companyStyles.multiSelectMoreBadge}>
                            +{selectedDepartments.length - 1} more
                          </span>
                        )}
                      </>
                    )}
                  </div>
                  <div className={companyStyles.multiSelectActionsRight}>
                    {selectedDepartments.length > 0 && (
                      <button
                        type="button"
                        className={companyStyles.multiSelectClearBtn}
                        onClick={(e) => {
                          e.stopPropagation();
                          setFormData((prev) => ({ ...prev, departments: [], jobCategory: '' }));
                        }}
                      >
                        <X size={13} />
                      </button>
                    )}
                    <ChevronDown size={15} />
                  </div>
                </div>

                {isDeptDropdownOpen && (
                  <div className={companyStyles.multiSelectDropdownMenu}>
                    <div className={companyStyles.dropdownSearchWrap}>
                      <Search size={14} color="#94a3b8" />
                      <input
                        type="text"
                        className={companyStyles.dropdownSearchInput}
                        placeholder="Filter departments..."
                        value={deptSearchTerm}
                        onChange={(e) => setDeptSearchTerm(e.target.value)}
                        onClick={(e) => e.stopPropagation()}
                      />
                    </div>
                    <div className={companyStyles.dropdownControlBar}>
                      <span className={companyStyles.dropdownSelectedCount}>
                        {selectedDepartments.length} of {deptOptions.length} selected
                      </span>
                      <div className={companyStyles.dropdownControlActions}>
                        <button
                          type="button"
                          className={companyStyles.dropdownQuickBtn}
                          onClick={(e) => {
                            e.stopPropagation();
                            setFormData((prev) => ({
                              ...prev,
                              departments: [...deptOptions],
                              jobCategory: deptOptions.join(', ')
                            }));
                          }}
                        >
                          Select All
                        </button>
                        <span style={{ color: '#cbd5e1' }}>•</span>
                        <button
                          type="button"
                          className={companyStyles.dropdownQuickBtn}
                          onClick={(e) => {
                            e.stopPropagation();
                            setFormData((prev) => ({ ...prev, departments: [], jobCategory: '' }));
                          }}
                        >
                          Clear All
                        </button>
                      </div>
                    </div>
                    <div className={companyStyles.dropdownList}>
                      {filteredDepartments.length === 0 ? (
                        <div className={companyStyles.noServicesFound}>No departments found</div>
                      ) : (
                        filteredDepartments.map((dept) => {
                          const checked = selectedDepartments.includes(dept);
                          return (
                            <div
                              key={dept}
                              className={`${companyStyles.dropdownOption} ${checked ? companyStyles.dropdownOptionSelected : ''}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeptToggle(dept);
                              }}
                            >
                              <input type="checkbox" className={companyStyles.dropdownCheckbox} checked={checked} readOnly />
                              <span className={companyStyles.dropdownOptionText}>{dept}</span>
                              {checked && <Check size={14} color="#2563eb" style={{ marginLeft: 'auto' }} />}
                            </div>
                          );
                        })
                      )}
                    </div>
                    <div className={companyStyles.dropdownFooter}>
                      <button
                        type="button"
                        className={companyStyles.dropdownDoneBtn}
                        onClick={(e) => {
                          e.stopPropagation();
                          setIsDeptDropdownOpen(false);
                        }}
                      >
                        Done
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className={styles.fieldGroup} ref={desigDropdownRef}>
              <label className={styles.fieldLabel}>
                Designation / Role
                {selectedDesignations.length > 0 && (
                  <span style={{ fontSize: '11px', color: '#2563eb', marginLeft: '4px' }}>
                    ({selectedDesignations.length})
                  </span>
                )}
              </label>
              <div className={companyStyles.multiSelectContainer}>
                <div
                  tabIndex={0}
                  role="combobox"
                  aria-expanded={isDesigDropdownOpen}
                  className={`${companyStyles.multiSelectTrigger} ${isDesigDropdownOpen ? companyStyles.multiSelectTriggerOpen : ''}`}
                  onClick={() => setIsDesigDropdownOpen((prev) => !prev)}
                >
                  <div className={companyStyles.multiSelectValuesWrap}>
                    {selectedDesignations.length === 0 ? (
                      <span className={companyStyles.multiSelectPlaceholder}>Select designations...</span>
                    ) : (
                      <>
                        {selectedDesignations.slice(0, 1).map((des) => (
                          <span key={des} className={companyStyles.multiSelectTag} title={des}>
                            <span>{des}</span>
                            <button
                              type="button"
                              className={companyStyles.multiSelectTagRemove}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDesigToggle(des);
                              }}
                            >
                              <X size={10} />
                            </button>
                          </span>
                        ))}
                        {selectedDesignations.length > 1 && (
                          <span className={companyStyles.multiSelectMoreBadge}>
                            +{selectedDesignations.length - 1} more
                          </span>
                        )}
                      </>
                    )}
                  </div>
                  <div className={companyStyles.multiSelectActionsRight}>
                    {selectedDesignations.length > 0 && (
                      <button
                        type="button"
                        className={companyStyles.multiSelectClearBtn}
                        onClick={(e) => {
                          e.stopPropagation();
                          setFormData((prev) => ({ ...prev, appliedFor: [] }));
                        }}
                      >
                        <X size={13} />
                      </button>
                    )}
                    <ChevronDown size={15} />
                  </div>
                </div>

                {isDesigDropdownOpen && (
                  <div className={companyStyles.multiSelectDropdownMenu}>
                    <div className={companyStyles.dropdownSearchWrap}>
                      <Search size={14} color="#94a3b8" />
                      <input
                        type="text"
                        className={companyStyles.dropdownSearchInput}
                        placeholder="Filter designations..."
                        value={desigSearchTerm}
                        onChange={(e) => setDesigSearchTerm(e.target.value)}
                        onClick={(e) => e.stopPropagation()}
                      />
                    </div>
                    <div className={companyStyles.dropdownControlBar}>
                      <span className={companyStyles.dropdownSelectedCount}>
                        {selectedDesignations.length} of {desigOptions.length} selected
                      </span>
                      <div className={companyStyles.dropdownControlActions}>
                        <button
                          type="button"
                          className={companyStyles.dropdownQuickBtn}
                          onClick={(e) => {
                            e.stopPropagation();
                            setFormData((prev) => ({ ...prev, appliedFor: [...desigOptions] }));
                          }}
                        >
                          Select All
                        </button>
                        <span style={{ color: '#cbd5e1' }}>•</span>
                        <button
                          type="button"
                          className={companyStyles.dropdownQuickBtn}
                          onClick={(e) => {
                            e.stopPropagation();
                            setFormData((prev) => ({ ...prev, appliedFor: [] }));
                          }}
                        >
                          Clear All
                        </button>
                      </div>
                    </div>
                    <div className={companyStyles.dropdownList}>
                      {filteredDesignations.length === 0 ? (
                        <div className={companyStyles.noServicesFound}>No designations found</div>
                      ) : (
                        filteredDesignations.map((des) => {
                          const checked = selectedDesignations.includes(des);
                          return (
                            <div
                              key={des}
                              className={`${companyStyles.dropdownOption} ${checked ? companyStyles.dropdownOptionSelected : ''}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDesigToggle(des);
                              }}
                            >
                              <input type="checkbox" className={companyStyles.dropdownCheckbox} checked={checked} readOnly />
                              <span className={companyStyles.dropdownOptionText}>{des}</span>
                              {checked && <Check size={14} color="#2563eb" style={{ marginLeft: 'auto' }} />}
                            </div>
                          );
                        })
                      )}
                    </div>
                    <div className={companyStyles.dropdownFooter}>
                      <button
                        type="button"
                        className={companyStyles.dropdownDoneBtn}
                        onClick={(e) => {
                          e.stopPropagation();
                          setIsDesigDropdownOpen(false);
                        }}
                      >
                        Done
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Submit + Cancel */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', paddingTop: '6px' }}>
            <button
              type="submit"
              disabled={isSubmitting}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                padding: '9px 20px',
                backgroundColor: '#2563eb',
                color: '#ffffff',
                border: 'none',
                borderRadius: '6px',
                fontSize: '13.5px',
                fontWeight: 600,
                cursor: isSubmitting ? 'not-allowed' : 'pointer',
                opacity: isSubmitting ? 0.7 : 1
              }}
            >
              <Save size={15} />
              <span>{isSubmitting ? 'Saving...' : 'Save & Onboard Candidate'}</span>
            </button>

            {onCancel && (
              <button
                type="button"
                onClick={onCancel}
                disabled={isSubmitting}
                style={{
                  padding: '9px 18px',
                  backgroundColor: '#ffffff',
                  color: '#475569',
                  border: '1px solid #cbd5e1',
                  borderRadius: '6px',
                  fontSize: '13.5px',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                Cancel
              </button>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN */}
        <div className={styles.rightColumn}>
          {/* Joining & Compliance */}
          <div className={styles.cardSection}>
            <div className={styles.cardSectionHeader}>
              <h3 className={styles.cardSectionTitle}>Joining &amp; Compliance</h3>
              <p className={styles.cardSectionDesc}>
                Set joining date and police verification status.
              </p>
            </div>

            <div className={styles.twoColRow}>
              <div className={styles.dropdownGroup}>
                <label className={styles.dropdownLabel}>Proposed Joining Date</label>
                <input
                  type="date"
                  name="proposedJoiningDate"
                  className={styles.inputField}
                  value={formData.proposedJoiningDate}
                  onChange={onChange}
                />
              </div>

              <div className={styles.dropdownGroup}>
                <label className={styles.dropdownLabel}>Police Verification</label>
                <div className={styles.selectWrapper}>
                  <select
                    name="policeVerificationStatus"
                    className={styles.selectField}
                    value={formData.policeVerificationStatus}
                    onChange={onChange}
                  >
                    <option value="Slip Submitted">Receipt / Slip Submitted</option>
                    <option value="Verified">✓ Cleared &amp; Verified</option>
                    <option value="Pending">Pending Application</option>
                  </select>
                  <ChevronDown size={14} className={styles.selectArrow} />
                </div>
              </div>
            </div>
          </div>

          {/* Banking & Remarks */}
          <div className={styles.cardSection}>
            <div className={styles.cardSectionHeader}>
              <h3 className={styles.cardSectionTitle}>Banking &amp; Remarks</h3>
              <p className={styles.cardSectionDesc}>
                Enter bank account details and onboarding notes.
              </p>
            </div>

            <div className={styles.dropdownGroup}>
              <label className={styles.dropdownLabel}>Bank Name</label>
              <input
                type="text"
                name="bankName"
                className={styles.inputField}
                placeholder="e.g. HDFC Bank / SBI"
                value={formData.bankName}
                onChange={onChange}
              />
            </div>

            <div className={styles.twoColRow}>
              <div className={styles.dropdownGroup}>
                <label className={styles.dropdownLabel}>Bank Account Number</label>
                <input
                  type="text"
                  name="bankAccount"
                  className={styles.inputField}
                  placeholder="e.g. 501002918271"
                  value={formData.bankAccount}
                  onChange={onChange}
                />
              </div>

              <div className={styles.dropdownGroup}>
                <label className={styles.dropdownLabel}>Bank IFSC Code</label>
                <input
                  type="text"
                  name="bankIfsc"
                  className={styles.inputField}
                  placeholder="e.g. HDFC0001824"
                  value={formData.bankIfsc}
                  onChange={onChange}
                />
              </div>
            </div>

            <div className={styles.dropdownGroup}>
              <label className={styles.dropdownLabel}>Joining Notes / Remarks</label>
              <textarea
                name="notes"
                rows="2"
                className={companyStyles.textarea}
                placeholder="Enter onboarding remarks or instructions..."
                value={formData.notes}
                onChange={onChange}
              />
            </div>
          </div>
        </div>
      </form>
    </div>
  );
}

export default NewOnboardingForm;

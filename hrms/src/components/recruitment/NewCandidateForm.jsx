import React, { useState, useRef, useEffect } from 'react';
import { Layers, ChevronDown, Search, Check, X, Image, FileText, Save } from 'lucide-react';
import styles from '../employees/NewEmployeeForm.module.css';
import companyStyles from '../companies/CompanyForm.module.css';

function NewCandidateForm({
  formData,
  setFormData,
  errors,
  availableDepartments,
  availableDesignations,
  recruitmentSources,
  indianStates,
  onChange,
  onCopyMobileToWhatsApp,
  onDepartmentToggle,
  onPhotoUpload,
  onResumeUpload,
  onSubmit,
  onCancel,
  onSwitchToDetailed,
  isSubmitting,
  isEdit
}) {
  const deptDropdownRef = useRef(null);
  const [isDeptDropdownOpen, setIsDeptDropdownOpen] = useState(false);
  const [deptSearchTerm, setDeptSearchTerm] = useState('');

  const desigDropdownRef = useRef(null);
  const [isDesigDropdownOpen, setIsDesigDropdownOpen] = useState(false);
  const [desigSearchTerm, setDesigSearchTerm] = useState('');

  // Structured Present Address Modal
  const [isAddressModalOpen, setIsAddressModalOpen] = useState(false);
  const [draftAddr, setDraftAddr] = useState({
    address: formData.address || '',
    city: formData.city || '',
    state: formData.state || 'Uttar Pradesh'
  });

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

  const selectedDepartments = Array.isArray(formData.departments)
    ? formData.departments
    : formData.departments
      ? [formData.departments]
      : [];

  const filteredDepartments = availableDepartments.filter((dept) =>
    (dept || '').toLowerCase().includes(deptSearchTerm.trim().toLowerCase())
  );

  const selectedDesignations = Array.isArray(formData.appliedFor)
    ? formData.appliedFor
    : typeof formData.appliedFor === 'string' && formData.appliedFor.trim()
      ? formData.appliedFor.split(',').map((s) => s.trim()).filter(Boolean)
      : [];

  const designationOptions = Array.from(new Set([...availableDesignations, ...selectedDesignations]));

  const filteredDesignations = designationOptions.filter((des) =>
    (des || '').toLowerCase().includes(desigSearchTerm.trim().toLowerCase())
  );

  const handleDesignationToggle = (des) => {
    const exists = selectedDesignations.includes(des);
    const next = exists
      ? selectedDesignations.filter((d) => d !== des)
      : [...selectedDesignations, des];
    setFormData((prev) => ({ ...prev, appliedFor: next }));
  };

  const formattedAddress = [
    formData.address?.trim(),
    formData.city?.trim(),
    formData.state?.trim()
  ]
    .filter(Boolean)
    .join(', ');

  const openAddressModal = () => {
    setDraftAddr({
      address: formData.address || '',
      city: formData.city || '',
      state: formData.state || 'Uttar Pradesh'
    });
    setIsAddressModalOpen(true);
  };

  const handleSaveAddress = () => {
    setFormData((prev) => ({
      ...prev,
      address: draftAddr.address,
      city: draftAddr.city,
      state: draftAddr.state
    }));
    setIsAddressModalOpen(false);
  };

  return (
    <div className={styles.container}>
      {/* Top Header */}
      <div className={styles.header}>
        <div className={styles.titleArea}>
          <h1 className={styles.title}>{isEdit ? 'Edit Candidate' : 'New Candidate'}</h1>
          <p className={styles.subtitle}>
            {isEdit
              ? 'Update candidate profile and recruitment details.'
              : 'Add new candidate record by entering candidate details.'}
          </p>
        </div>

        <div className={styles.headerActions}>
          {onSwitchToDetailed && (
            <button
              type="button"
              className={styles.toggleDetailedBtn}
              onClick={onSwitchToDetailed}
              title="Open full sectioned candidate form"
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
          <div className={styles.twoColRow} style={{ alignItems: 'start' }}>
            {/* Candidate ID */}
            <div className={styles.fieldGroup}>
              <label className={styles.fieldLabel}>Candidate ID</label>
              <input
                type="text"
                className={styles.inputField}
                style={{ backgroundColor: '#f1f5f9', fontWeight: 600, fontFamily: 'monospace' }}
                value={formData.id}
                readOnly
              />
              <p className={styles.helperText}>Will be auto-generated</p>
            </div>

            {/* Candidate Photo */}
            <div className={styles.fieldGroup} style={{ alignItems: 'flex-start' }}>
              <label className={styles.fieldLabel}>Candidate Photo</label>
              {formData.photo ? (
                <div className={companyStyles.passportLogoPreview}>
                  <img
                    src={formData.photo}
                    alt="Candidate"
                    className={companyStyles.logoPreviewImage}
                  />
                  <button
                    type="button"
                    className={companyStyles.logoRemoveBtn}
                    onClick={() => setFormData((p) => ({ ...p, photo: '', photoName: '' }))}
                    title="Remove Photo"
                  >
                    <X size={12} />
                  </button>
                </div>
              ) : (
                <label className={companyStyles.passportLogoPlaceholder}>
                  <input
                    type="file"
                    accept="image/png, image/jpeg, image/jpg"
                    className={companyStyles.hiddenFileInput}
                    onChange={onPhotoUpload}
                  />
                  <Image size={22} color="#2563eb" />
                  <span>Choose Photo</span>
                </label>
              )}
            </div>

            {/* Candidate Name (First, Middle, Last with individual labels) */}
            <div className={styles.nameRow} style={{ gridColumn: '1 / -1' }}>
              <div className={styles.fieldGroup}>
                <label className={styles.fieldLabel}>
                  First Name <span className={styles.required}>*</span>
                </label>
                <input
                  type="text"
                  name="firstName"
                  className={styles.inputField}
                  placeholder="First Name"
                  value={formData.firstName || ''}
                  onChange={(e) => {
                    const first = e.target.value;
                    setFormData((prev) => ({
                      ...prev,
                      firstName: first,
                      name: [first.trim(), (prev.middleName || '').trim(), (prev.lastName || '').trim()]
                        .filter(Boolean)
                        .join(' ')
                    }));
                  }}
                  required
                />
                {errors.name && <span style={{ fontSize: '11.5px', color: '#dc2626' }}>{errors.name}</span>}
              </div>

              <div className={styles.fieldGroup}>
                <label className={styles.fieldLabel}>Middle Name</label>
                <input
                  type="text"
                  name="middleName"
                  className={styles.inputField}
                  placeholder="Middle Name"
                  value={formData.middleName || ''}
                  onChange={(e) => {
                    const middle = e.target.value;
                    setFormData((prev) => ({
                      ...prev,
                      middleName: middle,
                      name: [(prev.firstName || '').trim(), middle.trim(), (prev.lastName || '').trim()]
                        .filter(Boolean)
                        .join(' ')
                    }));
                  }}
                />
              </div>

              <div className={styles.fieldGroup}>
                <label className={styles.fieldLabel}>Last Name</label>
                <input
                  type="text"
                  name="lastName"
                  className={styles.inputField}
                  placeholder="Last Name"
                  value={formData.lastName || ''}
                  onChange={(e) => {
                    const last = e.target.value;
                    setFormData((prev) => ({
                      ...prev,
                      lastName: last,
                      name: [(prev.firstName || '').trim(), (prev.middleName || '').trim(), last.trim()]
                        .filter(Boolean)
                        .join(' ')
                    }));
                  }}
                />
              </div>
            </div>

            {/* Mobile Number */}
            <div className={styles.fieldGroup}>
              <label className={styles.fieldLabel}>
                Mobile Number <span className={styles.required}>*</span>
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
              {errors.mobile && <span style={{ fontSize: '11.5px', color: '#dc2626' }}>{errors.mobile}</span>}
            </div>

            <div className={styles.fieldGroup}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <label className={styles.fieldLabel}>WhatsApp Number</label>
                <button
                  type="button"
                  onClick={onCopyMobileToWhatsApp}
                  style={{
                    background: 'none',
                    border: 'none',
                    padding: 0,
                    fontSize: '11px',
                    fontWeight: 600,
                    color: '#2563eb',
                    cursor: 'pointer'
                  }}
                >
                  Same as Mobile
                </button>
              </div>
              <input
                type="tel"
                name="whatsapp"
                maxLength={10}
                className={styles.inputField}
                placeholder="WhatsApp contact"
                value={formData.whatsapp}
                onChange={onChange}
              />
            </div>

            {/* Alternate Mobile */}
            <div className={styles.fieldGroup}>
              <label className={styles.fieldLabel}>Alternate Mobile</label>
              <input
                type="tel"
                name="altMobile"
                maxLength={10}
                className={styles.inputField}
                placeholder="Optional alternate mobile"
                value={formData.altMobile}
                onChange={onChange}
              />
            </div>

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

            {/* Departments */}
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
                                onDepartmentToggle(dept);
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
                          setFormData((prev) => ({ ...prev, departments: [] }));
                        }}
                        title="Clear all selected"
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
                        {selectedDepartments.length} of {availableDepartments.length} selected
                      </span>
                      <div className={companyStyles.dropdownControlActions}>
                        <button
                          type="button"
                          className={companyStyles.dropdownQuickBtn}
                          onClick={(e) => {
                            e.stopPropagation();
                            setFormData((prev) => ({ ...prev, departments: [...availableDepartments] }));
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
                            setFormData((prev) => ({ ...prev, departments: [] }));
                          }}
                        >
                          Clear All
                        </button>
                      </div>
                    </div>
                    <div className={companyStyles.dropdownList}>
                      {filteredDepartments.length === 0 ? (
                        <div className={companyStyles.noServicesFound}>
                          No departments found
                        </div>
                      ) : (
                        filteredDepartments.map((dept) => {
                          const checked = selectedDepartments.includes(dept);
                          return (
                            <div
                              key={dept}
                              className={`${companyStyles.dropdownOption} ${checked ? companyStyles.dropdownOptionSelected : ''}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                onDepartmentToggle(dept);
                              }}
                            >
                              <input
                                type="checkbox"
                                className={companyStyles.dropdownCheckbox}
                                checked={checked}
                                readOnly
                              />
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
                Applied For (Job Designation) <span className={styles.required}>*</span>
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
                                handleDesignationToggle(des);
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
                        title="Clear all selected"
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
                        {selectedDesignations.length} of {designationOptions.length} selected
                      </span>
                      <div className={companyStyles.dropdownControlActions}>
                        <button
                          type="button"
                          className={companyStyles.dropdownQuickBtn}
                          onClick={(e) => {
                            e.stopPropagation();
                            setFormData((prev) => ({ ...prev, appliedFor: [...designationOptions] }));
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
                        <div className={companyStyles.noServicesFound}>
                          No designations found
                        </div>
                      ) : (
                        filteredDesignations.map((des) => {
                          const isSelected = selectedDesignations.includes(des);
                          return (
                            <div
                              key={des}
                              className={`${companyStyles.dropdownOption} ${isSelected ? companyStyles.dropdownOptionSelected : ''}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDesignationToggle(des);
                              }}
                            >
                              <input
                                type="checkbox"
                                className={companyStyles.dropdownCheckbox}
                                checked={isSelected}
                                readOnly
                              />
                              <span className={companyStyles.dropdownOptionText}>{des}</span>
                              {isSelected && <Check size={14} color="#2563eb" style={{ marginLeft: 'auto' }} />}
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
              {errors.appliedFor && (
                <span style={{ fontSize: '11.5px', color: '#dc2626' }}>{errors.appliedFor}</span>
              )}
            </div>

            {/* Source */}
            <div className={styles.fieldGroup}>
              <label className={styles.fieldLabel}>Source</label>
              <div className={styles.selectWrapper}>
                <select
                  name="source"
                  className={styles.selectField}
                  value={formData.source}
                  onChange={onChange}
                >
                  {recruitmentSources.map((src) => (
                    <option key={src} value={src}>
                      {src}
                    </option>
                  ))}
                </select>
                <ChevronDown size={14} className={styles.selectArrow} />
              </div>
            </div>

            <div className={styles.fieldGroup}>
              <label className={styles.fieldLabel}>Candidate Status</label>
              <div className={styles.selectWrapper}>
                <select
                  name="status"
                  className={styles.selectField}
                  value={formData.status}
                  onChange={onChange}
                >
                  <option value="applied">Applied</option>
                  <option value="selected">Selected</option>
                  <option value="on_hold">On Hold</option>
                  <option value="rejected">Rejected</option>
                </select>
                <ChevronDown size={14} className={styles.selectArrow} />
              </div>
            </div>

            {/* Registration Date */}
            <div className={styles.fieldGroup}>
              <label className={styles.fieldLabel}>Registration Date</label>
              <input
                type="text"
                className={styles.inputField}
                style={{ backgroundColor: '#f1f5f9', color: '#64748b' }}
                value={formData.registrationDate}
                readOnly
              />
            </div>

            <div className={styles.fieldGroup}>
              <label className={styles.fieldLabel}>Preferred Location</label>
              <input
                type="text"
                name="preferredLocation"
                className={styles.inputField}
                placeholder="e.g. Noida Sector 62"
                value={formData.preferredLocation}
                onChange={onChange}
              />
            </div>

            {/* Upload Resume */}
            <div className={styles.fieldGroup} style={{ alignItems: 'flex-start' }}>
              <label className={styles.fieldLabel}>Upload Resume</label>
              {formData.resumeName ? (
                <div
                  className={companyStyles.passportLogoPreview}
                  style={{ flexDirection: 'column', gap: '6px', padding: '10px', textAlign: 'center' }}
                >
                  <FileText size={22} color="#2563eb" />
                  <span
                    style={{
                      fontSize: '11px',
                      color: '#1e293b',
                      fontWeight: 600,
                      wordBreak: 'break-word',
                      maxHeight: '54px',
                      overflow: 'hidden'
                    }}
                    title={formData.resumeName}
                  >
                    {formData.resumeName}
                  </span>
                  <button
                    type="button"
                    className={companyStyles.logoRemoveBtn}
                    onClick={() =>
                      setFormData((p) => ({ ...p, resumeUrl: '', resumeName: '', resumeSize: '' }))
                    }
                    title="Remove Resume"
                  >
                    <X size={12} />
                  </button>
                </div>
              ) : (
                <label className={companyStyles.passportLogoPlaceholder}>
                  <input
                    type="file"
                    accept=".pdf, .doc, .docx"
                    className={companyStyles.hiddenFileInput}
                    onChange={onResumeUpload}
                  />
                  <FileText size={22} color="#2563eb" />
                  <span>Choose File</span>
                </label>
              )}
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
              <span>{isSubmitting ? 'Saving...' : isEdit ? 'Save Changes' : 'Save Candidate'}</span>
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

        {/* RIGHT COLUMN: Experience & Salary + Address & Uploads */}
        <div className={styles.rightCard}>
          {/* Experience & Salary Card */}
          <div className={styles.cardSection}>
            <div className={styles.cardSectionHeader}>
              <h3 className={styles.cardSectionTitle}>Experience &amp; Salary</h3>
              <p className={styles.cardSectionDesc}>
                Enter work experience and expected salary details.
              </p>
            </div>

            <div className={styles.twoColRow}>
              <div className={styles.dropdownGroup}>
                <label className={styles.dropdownLabel}>Experience Level</label>
                <div className={styles.selectWrapper}>
                  <select
                    name="experience"
                    className={styles.selectField}
                    value={formData.experience}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === 'Fresher') {
                        setFormData((p) => ({
                          ...p,
                          experience: 'Fresher',
                          totalExperienceYears: 0,
                          lastCompany: '',
                          lastSalary: ''
                        }));
                      } else {
                        setFormData((p) => ({ ...p, experience: 'Experienced' }));
                      }
                    }}
                  >
                    <option value="Experienced">Experienced</option>
                    <option value="Fresher">Fresher</option>
                  </select>
                  <ChevronDown size={14} className={styles.selectArrow} />
                </div>
              </div>

              <div className={styles.dropdownGroup}>
                <label className={styles.dropdownLabel}>
                  Expected Salary (₹) <span className={styles.required}>*</span>
                </label>
                <input
                  type="number"
                  name="expectedSalary"
                  min="0"
                  className={styles.inputField}
                  placeholder="e.g. 19000"
                  value={formData.expectedSalary}
                  onChange={onChange}
                  required
                />
                {errors.expectedSalary && (
                  <span style={{ fontSize: '11.5px', color: '#dc2626' }}>{errors.expectedSalary}</span>
                )}
              </div>
            </div>

            {formData.experience === 'Experienced' && (
              <>
                <div className={styles.twoColRow}>
                  <div className={styles.dropdownGroup}>
                    <label className={styles.dropdownLabel}>Experience (Years)</label>
                    <input
                      type="number"
                      name="totalExperienceYears"
                      min="0"
                      max="40"
                      className={styles.inputField}
                      value={formData.totalExperienceYears}
                      onChange={onChange}
                    />
                  </div>

                  <div className={styles.dropdownGroup}>
                    <label className={styles.dropdownLabel}>Last Salary (₹)</label>
                    <input
                      type="number"
                      name="lastSalary"
                      min="0"
                      className={styles.inputField}
                      placeholder="e.g. 16500"
                      value={formData.lastSalary}
                      onChange={onChange}
                    />
                  </div>
                </div>

                <div className={styles.dropdownGroup}>
                  <label className={styles.dropdownLabel}>Last Company</label>
                  <input
                    type="text"
                    name="lastCompany"
                    className={styles.inputField}
                    placeholder="e.g. G4S / SIS / Peregrine"
                    value={formData.lastCompany}
                    onChange={onChange}
                  />
                </div>
              </>
            )}
          </div>

          {/* Address Card */}
          <div className={styles.cardSection}>
            <div className={styles.cardSectionHeader}>
              <h3 className={styles.cardSectionTitle}>Address</h3>
              <p className={styles.cardSectionDesc}>
                Add present address details for this candidate.
              </p>
            </div>

            <div className={styles.dropdownGroup}>
              <label className={styles.dropdownLabel}>Present Address</label>
              <textarea
                rows="2"
                readOnly
                className={companyStyles.textarea}
                style={{ backgroundColor: '#f8fafc', cursor: 'pointer' }}
                placeholder="Click to add present address"
                value={formattedAddress}
                onClick={openAddressModal}
              />
            </div>
          </div>
        </div>
      </form>

      {/* Address Modal */}
      {isAddressModalOpen && (
        <div
          className={companyStyles.overlay}
          onClick={() => setIsAddressModalOpen(false)}
        >
          <div
            style={{
              background: '#ffffff',
              borderRadius: '12px',
              width: '92%',
              maxWidth: '500px',
              boxShadow: '0 20px 25px -5px rgba(15, 23, 42, 0.15)',
              overflow: 'hidden',
              border: '1px solid #e2e8f0'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'flex-end', padding: '12px 16px 0' }}>
              <button
                type="button"
                className={companyStyles.closeBtn}
                onClick={() => setIsAddressModalOpen(false)}
                aria-label="Close address modal"
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ padding: '8px 22px 20px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '115px 1fr', alignItems: 'center', gap: '10px' }}>
                <label className={styles.dropdownLabel}>Street / Area</label>
                <input
                  type="text"
                  className={styles.inputField}
                  placeholder="House, street, area details"
                  value={draftAddr.address}
                  onChange={(e) => setDraftAddr((prev) => ({ ...prev, address: e.target.value }))}
                  autoFocus
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '115px 1fr', alignItems: 'center', gap: '10px' }}>
                <label className={styles.dropdownLabel}>City</label>
                <input
                  type="text"
                  className={styles.inputField}
                  placeholder="e.g. Noida / Gurugram"
                  value={draftAddr.city}
                  onChange={(e) => setDraftAddr((prev) => ({ ...prev, city: e.target.value }))}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '115px 1fr', alignItems: 'center', gap: '10px' }}>
                <label className={styles.dropdownLabel}>State</label>
                <div className={styles.selectWrapper}>
                  <select
                    className={styles.selectField}
                    value={draftAddr.state}
                    onChange={(e) => setDraftAddr((prev) => ({ ...prev, state: e.target.value }))}
                  >
                    {indianStates.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                  <ChevronDown size={14} className={styles.selectArrow} />
                </div>
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                justifyContent: 'flex-end',
                gap: '10px',
                padding: '12px 22px',
                borderTop: '1px solid #e2e8f0',
                backgroundColor: '#f8fafc'
              }}
            >
              <button
                type="button"
                className={companyStyles.cancelBtn}
                onClick={() => setIsAddressModalOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className={companyStyles.submitBtn}
                onClick={handleSaveAddress}
              >
                Save Address
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default NewCandidateForm;

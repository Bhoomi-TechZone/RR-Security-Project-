import React, { useState, useMemo, useRef, useEffect } from 'react';
import { Cake, ThumbsUp, Heart, CalendarDays, FileSpreadsheet, FileText, Loader2, RefreshCw, ChevronDown, Search, X } from 'lucide-react';
import employeeService from '../../services/employeeService';
import { generateReportPdf } from '../../utils/pdfExportUtil';
import { generateReportExcel } from '../../utils/excelExportUtil';
import reportStyles from '../../pages/admin/Reports.module.css';
import companyStyles from '../companies/CompanyForm.module.css';

const MONTHS = [
  { value: 1, label: 'January' },
  { value: 2, label: 'February' },
  { value: 3, label: 'March' },
  { value: 4, label: 'April' },
  { value: 5, label: 'May' },
  { value: 6, label: 'June' },
  { value: 7, label: 'July' },
  { value: 8, label: 'August' },
  { value: 9, label: 'September' },
  { value: 10, label: 'October' },
  { value: 11, label: 'November' },
  { value: 12, label: 'December' },
];

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const parseDateParts = (raw) => {
  if (!raw) return null;
  const s = String(raw).trim();
  const iso = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (iso) {
    return { year: parseInt(iso[1], 10), month: parseInt(iso[2], 10), day: parseInt(iso[3], 10) };
  }
  const d = new Date(s);
  if (!Number.isNaN(d.getTime())) {
    return { year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate() };
  }
  return null;
};

const isMonthInRange = (month, fromMonth, toMonth) => {
  if (fromMonth <= toMonth) {
    return month >= fromMonth && month <= toMonth;
  }
  return month >= fromMonth || month <= toMonth;
};

export default function EmployeeEventsReportView({
  companyId,
  activeCompany,
  filterOptions = {},
  onToast
}) {
  const [selectedClients, setSelectedClients] = useState([]);
  const [isClientDropdownOpen, setIsClientDropdownOpen] = useState(false);
  const [clientSearchTerm, setClientSearchTerm] = useState('');
  const clientDropdownRef = useRef(null);

  const [siteFilter, setSiteFilter] = useState('All Sites');
  const [departmentFilter, setDepartmentFilter] = useState('All Departments');
  const [employeeFilter, setEmployeeFilter] = useState('All Employees');

  useEffect(() => {
    if (!isClientDropdownOpen) return;
    const handleClickOutside = (e) => {
      if (clientDropdownRef.current && !clientDropdownRef.current.contains(e.target)) {
        setIsClientDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isClientDropdownOpen]);

  const [toggles, setToggles] = useState({
    birthday: true,
    'work-anniversary': true,
    'wedding-anniversary': true
  });

  const [fromMonth, setFromMonth] = useState(1);
  const [toMonth, setToMonth] = useState(12);

  const [allEmployees, setAllEmployees] = useState(null);
  const [hasViewed, setHasViewed] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [downloadingType, setDownloadingType] = useState(null);

  const clientOptions = useMemo(() => {
    const clients = Array.isArray(filterOptions.clients) ? filterOptions.clients : [];
    return Array.from(new Set(clients.map((c) => c.name || c.clientName).filter(Boolean)));
  }, [filterOptions.clients]);

  const filteredClientOptions = useMemo(() => {
    const q = clientSearchTerm.trim().toLowerCase();
    return clientOptions.filter((cli) => cli.toLowerCase().includes(q));
  }, [clientOptions, clientSearchTerm]);

  const handleClientToggle = (cli) => {
    setSelectedClients((prev) =>
      prev.includes(cli) ? prev.filter((c) => c !== cli) : [...prev, cli]
    );
    setSiteFilter('All Sites');
    setEmployeeFilter('All Employees');
  };

  const siteOptions = useMemo(() => {
    const siteRecords = Array.isArray(filterOptions.siteRecords) ? filterOptions.siteRecords : [];
    if (selectedClients.length > 0) {
      const selectedSet = new Set(selectedClients.map((c) => c.toLowerCase()));
      const matched = siteRecords
        .filter((s) => selectedSet.has((s.clientName || '').toLowerCase()))
        .map((s) => s.name)
        .filter(Boolean);
      if (matched.length > 0) return Array.from(new Set(matched)).sort();
    }
    const sites = Array.isArray(filterOptions.sites) ? filterOptions.sites : [];
    const fromEmps = (allEmployees || [])
      .map((e) => e.siteLocation || e.site)
      .filter(Boolean);
    return Array.from(new Set([...sites, ...fromEmps])).sort();
  }, [filterOptions.siteRecords, filterOptions.sites, selectedClients, allEmployees]);

  const departmentOptions = useMemo(() => {
    const depts = Array.isArray(filterOptions.departments) ? filterOptions.departments : [];
    const fromEmps = (allEmployees || []).map((e) => e.department).filter(Boolean);
    return Array.from(new Set([...depts, ...fromEmps])).sort();
  }, [filterOptions.departments, allEmployees]);

  const employeeOptions = useMemo(() => {
    const list = Array.isArray(allEmployees) && allEmployees.length > 0
      ? allEmployees
      : (Array.isArray(filterOptions.employees) ? filterOptions.employees : []);
    return list.filter((emp) => {
      if (selectedClients.length > 0) {
        const empCli = String(emp.clientName || emp.companyName || '').toLowerCase();
        const matchesAny = selectedClients.some((c) => empCli.includes(c.toLowerCase()));
        if (!matchesAny) return false;
      }
      if (siteFilter !== 'All Sites') {
        const siteLower = siteFilter.toLowerCase();
        const empSite = String(emp.siteLocation || emp.site || '').toLowerCase();
        if (!empSite.includes(siteLower)) return false;
      }
      if (departmentFilter !== 'All Departments') {
        if (String(emp.department || '').toLowerCase() !== departmentFilter.toLowerCase()) return false;
      }
      return true;
    });
  }, [allEmployees, filterOptions.employees, selectedClients, siteFilter, departmentFilter]);

  const ensureEmployeesLoaded = async () => {
    if (Array.isArray(allEmployees)) return allEmployees;
    const list = await employeeService.getEmployees(companyId);
    const arr = Array.isArray(list) ? list : [];
    setAllEmployees(arr);
    return arr;
  };

  const buildEventRows = (empList) => {
    const currentYear = new Date().getFullYear();
    const events = [];

    empList.forEach((emp) => {
      if (String(emp.status || '').toLowerCase() === 'inactive') return;

      const empName = emp.name || emp.employeeName || 'Staff';
      const empCode = emp.employeeCode || emp.employeeId || emp.code || '—';
      const empLoc =
        emp.siteLocation ||
        emp.site ||
        emp.workLocation ||
        [emp.address, emp.city].filter(Boolean).join(' ') ||
        activeCompany?.city ||
        '—';
      const empClient = emp.clientName || emp.companyName || '';
      const empDept = emp.department || '—';
      const empDesig = emp.designation || '—';

      if (selectedClients.length > 0) {
        const empCliLower = String(empClient).toLowerCase();
        const matchesAny = selectedClients.some((c) => empCliLower.includes(c.toLowerCase()));
        if (!matchesAny) return;
      }
      if (siteFilter !== 'All Sites') {
        const siteLower = siteFilter.toLowerCase();
        if (!String(empLoc).toLowerCase().includes(siteLower)) return;
      }
      if (departmentFilter !== 'All Departments') {
        if (String(empDept).toLowerCase() !== departmentFilter.toLowerCase()) return;
      }
      if (employeeFilter !== 'All Employees') {
        const empFilterLower = employeeFilter.toLowerCase();
        if (
          String(empCode).toLowerCase() !== empFilterLower &&
          String(empName).toLowerCase() !== empFilterLower
        ) {
          return;
        }
      }

      const pushEvent = (rawDate, typeKey, typeLabel) => {
        if (!toggles[typeKey]) return;
        const p = parseDateParts(rawDate);
        if (!p || !p.month || !p.day) return;
        if (!isMonthInRange(p.month, fromMonth, toMonth)) return;

        const displayYear = typeKey === 'birthday' && p.year ? p.year : currentYear;
        if (typeKey === 'work-anniversary' && p.year && displayYear - p.year < 0) return;

        const formattedDate = `${String(p.day).padStart(2, '0')}-${SHORT_MONTHS[p.month - 1]}-${displayYear}`;
        const sortKey = p.month * 100 + p.day;

        events.push({
          id: `${typeKey}-${empCode}-${p.month}-${p.day}`,
          sortKey,
          eventType: typeKey,
          eventTypeLabel: typeLabel,
          eventDate: formattedDate,
          name: empName,
          employeeId: empCode,
          location: empLoc,
          department: empDept,
          designation: empDesig
        });
      };

      pushEvent(emp.dob, 'birthday', 'Birthday');
      pushEvent(emp.joiningDate, 'work-anniversary', 'Work Anniversary');
      pushEvent(emp.marriageDate || emp.marriedDate, 'wedding-anniversary', 'Wedding Anniversary');
    });

    events.sort((a, b) => a.sortKey - b.sortKey);
    return events.map((ev, idx) => ({ ...ev, srNo: idx + 1 }));
  };

  const eventRows = useMemo(() => {
    if (!hasViewed || !Array.isArray(allEmployees)) return [];
    return buildEventRows(allEmployees);
  }, [hasViewed, allEmployees, selectedClients, siteFilter, departmentFilter, employeeFilter, toggles, fromMonth, toMonth]);

  const handleViewClick = async () => {
    setIsLoading(true);
    try {
      await Promise.all([
        ensureEmployeesLoaded(),
        new Promise((resolve) => setTimeout(resolve, 250))
      ]);
      setHasViewed(true);
    } catch (err) {
      onToast?.(`Failed to load employee events: ${err.message}`);
    } finally {
      setIsLoading(false);
    }
  };

  const handleDownload = async (format) => {
    setDownloadingType(format);
    try {
      const list = await ensureEmployeesLoaded();
      setHasViewed(true);
      const rows = buildEventRows(list);
      const fromLabel = MONTHS.find((m) => m.value === fromMonth)?.label || '';
      const toLabel = MONTHS.find((m) => m.value === toMonth)?.label || '';
      const period = { monthLabel: `${fromLabel} to ${toLabel}` };

      if (format === 'EXCEL' || format === 'CSV') {
        generateReportExcel({
          reportType: 'employee-events',
          title: 'Employee Events Report',
          period,
          companyInfo: activeCompany,
          records: rows,
          totals: { totalEvents: rows.length },
          format: format === 'CSV' ? 'csv' : 'xlsx'
        });
        onToast?.(`✓ Employee Events ${format} downloaded successfully.`);
      } else {
        generateReportPdf({
          reportType: 'employee-events',
          title: 'Employee Events Report',
          period,
          companyInfo: activeCompany,
          records: rows,
          totals: { totalEvents: rows.length },
          mode: 'download'
        });
        onToast?.('✓ Employee Events PDF downloaded successfully.');
      }
    } catch (err) {
      onToast?.(`Download failed: ${err.message}`);
    } finally {
      setDownloadingType(null);
    }
  };

  const renderEventIcon = (type) => {
    if (type === 'birthday') return <Cake size={15} color="#0284c7" />;
    if (type === 'work-anniversary') return <ThumbsUp size={15} color="#0d9488" />;
    return <Heart size={15} color="#e11d48" />;
  };

  const selectStyle = {
    height: '38px',
    padding: '0 12px',
    borderRadius: '6px',
    border: '1px solid #cbd5e1',
    backgroundColor: '#ffffff',
    color: '#0f172a',
    fontSize: '13.5px',
    outline: 'none',
    minWidth: '175px'
  };

  const labelStyle = {
    fontSize: '12px',
    fontWeight: 500,
    color: '#64748b',
    marginBottom: '5px',
    display: 'block'
  };

  const actionBtnStyle = {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '6px',
    height: '33px',
    padding: '0 12px',
    borderRadius: '6px',
    border: 'none',
    backgroundColor: '#6b7280',
    color: '#ffffff',
    fontSize: '12.5px',
    fontWeight: 600,
    cursor: 'pointer',
    whiteSpace: 'nowrap'
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '22px' }}>
      {/* Header */}
      <div style={{ borderBottom: '1px solid #e2e8f0', paddingBottom: '14px' }}>
        <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 700, color: '#0f172a' }}>
          Employee Events
        </h2>
        <p style={{ margin: '4px 0 0', fontSize: '13px', color: '#64748b' }}>
          View or download list of employee events like birthdays, work anniversaries and wedding anniversaries.
        </p>
      </div>

      {/* Row 1: Client, Sites, Department, Employee (Compact half-page width) */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(4, minmax(180px, 215px))',
          gap: '12px',
          alignItems: 'end'
        }}
      >
        <div ref={clientDropdownRef}>
          <label style={labelStyle}>
            Client
            {selectedClients.length > 0 && (
              <span style={{ fontSize: '11px', color: '#2563eb', marginLeft: '6px', fontWeight: 600 }}>
                ({selectedClients.length} selected)
              </span>
            )}
          </label>
          <div className={companyStyles.multiSelectContainer}>
            <div
              tabIndex={0}
              role="combobox"
              aria-expanded={isClientDropdownOpen}
              className={`${companyStyles.multiSelectTrigger} ${isClientDropdownOpen ? companyStyles.multiSelectTriggerOpen : ''}`}
              onClick={() => setIsClientDropdownOpen((prev) => !prev)}
            >
              <div className={companyStyles.multiSelectValuesWrap}>
                {selectedClients.length === 0 ? (
                  <span style={{ fontSize: '13.5px', color: '#0f172a' }}>All Clients</span>
                ) : (
                  <>
                    {selectedClients.slice(0, 1).map((cli) => (
                      <span key={cli} className={companyStyles.multiSelectTag} title={cli}>
                        <span style={{ maxWidth: '100px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {cli}
                        </span>
                        <button
                          type="button"
                          className={companyStyles.multiSelectTagRemove}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleClientToggle(cli);
                          }}
                        >
                          <X size={10} />
                        </button>
                      </span>
                    ))}
                    {selectedClients.length > 1 && (
                      <span className={companyStyles.multiSelectMoreBadge}>
                        +{selectedClients.length - 1} more
                      </span>
                    )}
                  </>
                )}
              </div>
              <div className={companyStyles.multiSelectActionsRight}>
                {selectedClients.length > 0 && (
                  <button
                    type="button"
                    className={companyStyles.multiSelectClearBtn}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedClients([]);
                      setSiteFilter('All Sites');
                      setEmployeeFilter('All Employees');
                    }}
                    title="Clear all"
                  >
                    <X size={13} />
                  </button>
                )}
                <ChevronDown size={15} style={{ color: '#64748b' }} />
              </div>
            </div>

            {isClientDropdownOpen && (
              <div className={companyStyles.multiSelectDropdownMenu} style={{ minWidth: '280px' }}>
                <div className={companyStyles.dropdownSearchWrap}>
                  <Search size={14} color="#94a3b8" />
                  <input
                    type="text"
                    className={companyStyles.dropdownSearchInput}
                    placeholder="Filter clients..."
                    value={clientSearchTerm}
                    onChange={(e) => setClientSearchTerm(e.target.value)}
                    onClick={(e) => e.stopPropagation()}
                  />
                </div>
                <div className={companyStyles.dropdownControlBar}>
                  <span className={companyStyles.dropdownSelectedCount}>
                    {selectedClients.length} of {clientOptions.length} selected
                  </span>
                  <div className={companyStyles.dropdownControlActions}>
                    <button
                      type="button"
                      className={companyStyles.dropdownQuickBtn}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedClients([...clientOptions]);
                        setSiteFilter('All Sites');
                        setEmployeeFilter('All Employees');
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
                        setSelectedClients([]);
                        setSiteFilter('All Sites');
                        setEmployeeFilter('All Employees');
                      }}
                    >
                      Clear All
                    </button>
                  </div>
                </div>
                <div className={companyStyles.dropdownList}>
                  {filteredClientOptions.length === 0 ? (
                    <div className={companyStyles.noServicesFound}>
                      No clients found
                    </div>
                  ) : (
                    filteredClientOptions.map((cli) => {
                      const isChecked = selectedClients.includes(cli);
                      return (
                        <div
                          key={cli}
                          className={`${companyStyles.dropdownOption} ${isChecked ? companyStyles.dropdownOptionSelected : ''}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleClientToggle(cli);
                          }}
                        >
                          <input
                            type="checkbox"
                            className={companyStyles.dropdownCheckbox}
                            checked={isChecked}
                            readOnly
                          />
                          <span className={companyStyles.dropdownOptionText}>{cli}</span>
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
                      setIsClientDropdownOpen(false);
                    }}
                  >
                    Done
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        <div>
          <label style={labelStyle}>Sites</label>
          <select
            style={{ ...selectStyle, width: '100%', minWidth: 0 }}
            value={siteFilter}
            onChange={(e) => {
              setSiteFilter(e.target.value);
              setEmployeeFilter('All Employees');
            }}
          >
            <option value="All Sites">All Sites</option>
            {siteOptions.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>

        <div>
          <label style={labelStyle}>Department</label>
          <select
            style={{ ...selectStyle, width: '100%', minWidth: 0 }}
            value={departmentFilter}
            onChange={(e) => {
              setDepartmentFilter(e.target.value);
              setEmployeeFilter('All Employees');
            }}
          >
            <option value="All Departments">All Departments</option>
            {departmentOptions.map((dept) => (
              <option key={dept} value={dept}>{dept}</option>
            ))}
          </select>
        </div>

        <div>
          <label style={labelStyle}>Employee</label>
          <select
            style={{ ...selectStyle, width: '100%', minWidth: 0 }}
            value={employeeFilter}
            onChange={(e) => setEmployeeFilter(e.target.value)}
          >
            <option value="All Employees">All Employees</option>
            {employeeOptions.map((emp) => {
              const code = emp.employeeCode || emp.employeeId || '';
              const label = emp.label || (code ? `${emp.name} (${code})` : emp.name);
              const val = code || emp.name;
              return (
                <option key={emp._id || emp.id || val} value={val}>
                  {label}
                </option>
              );
            })}
          </select>
        </div>
      </div>

      {/* Row 2: Event Type Toggles */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '20px', alignItems: 'center' }}>
        {[
          { key: 'birthday', label: 'Birthdays' },
          { key: 'work-anniversary', label: 'Work Anniversaries' },
          { key: 'wedding-anniversary', label: 'Wedding Anniversaries' }
        ].map((item) => {
          const isOn = Boolean(toggles[item.key]);
          return (
            <label
              key={item.key}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '9px',
                cursor: 'pointer',
                userSelect: 'none'
              }}
            >
              <input
                type="checkbox"
                checked={isOn}
                onChange={() => setToggles((prev) => ({ ...prev, [item.key]: !prev[item.key] }))}
                style={{ display: 'none' }}
              />
              <span
                style={{
                  width: '36px',
                  height: '20px',
                  borderRadius: '999px',
                  backgroundColor: isOn ? '#d04a3b' : '#cbd5e1',
                  position: 'relative',
                  transition: 'background-color 0.15s ease',
                  display: 'inline-block'
                }}
              >
                <span
                  style={{
                    width: '16px',
                    height: '16px',
                    borderRadius: '50%',
                    backgroundColor: '#ffffff',
                    position: 'absolute',
                    top: '2px',
                    left: isOn ? '18px' : '2px',
                    transition: 'left 0.15s ease',
                    boxShadow: '0 1px 2px rgba(0,0,0,0.2)'
                  }}
                />
              </span>
              <span style={{ fontSize: '13.5px', fontWeight: 500, color: '#1e293b' }}>
                {item.label}
              </span>
            </label>
          );
        })}
      </div>

      {/* Row 3: From Month, To Month, View, Download (EXCEL), Download (PDF) */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'flex-end' }}>
        <div>
          <label style={labelStyle}>From</label>
          <select
            style={{ ...selectStyle, height: '33px', fontSize: '12.5px', minWidth: '112px' }}
            value={fromMonth}
            onChange={(e) => setFromMonth(Number(e.target.value))}
          >
            {MONTHS.map((m) => (
              <option key={m.value} value={m.value}>{m.label}</option>
            ))}
          </select>
        </div>

        <div>
          <label style={labelStyle}>To</label>
          <select
            style={{ ...selectStyle, height: '33px', fontSize: '12.5px', minWidth: '112px' }}
            value={toMonth}
            onChange={(e) => setToMonth(Number(e.target.value))}
          >
            {MONTHS.map((m) => (
              <option key={m.value} value={m.value}>{m.label}</option>
            ))}
          </select>
        </div>

        <button
          type="button"
          style={actionBtnStyle}
          onClick={handleViewClick}
          disabled={isLoading}
        >
          {isLoading ? <RefreshCw size={14} className={reportStyles.spinIcon} /> : <CalendarDays size={14} />}
          <span>{isLoading ? 'Loading...' : 'View'}</span>
        </button>

        <button
          type="button"
          style={actionBtnStyle}
          onClick={() => handleDownload('EXCEL')}
          disabled={Boolean(downloadingType)}
        >
          {downloadingType === 'EXCEL' ? <Loader2 size={15} /> : <FileSpreadsheet size={15} />}
          <span>{downloadingType === 'EXCEL' ? 'Downloading...' : 'Download (EXCEL)'}</span>
        </button>

        <button
          type="button"
          style={actionBtnStyle}
          onClick={() => handleDownload('PDF')}
          disabled={Boolean(downloadingType)}
        >
          {downloadingType === 'PDF' ? <Loader2 size={15} /> : <FileText size={15} />}
          <span>{downloadingType === 'PDF' ? 'Downloading...' : 'Download (PDF)'}</span>
        </button>

        <button
          type="button"
          style={actionBtnStyle}
          onClick={() => handleDownload('CSV')}
          disabled={Boolean(downloadingType)}
        >
          {downloadingType === 'CSV' ? <Loader2 size={15} /> : <FileText size={15} />}
          <span>{downloadingType === 'CSV' ? 'Downloading...' : 'Download (CSV)'}</span>
        </button>
      </div>

      {/* Events Table */}
      {hasViewed && (
        <div
          style={{
            backgroundColor: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: '8px',
            overflow: 'hidden'
          }}
        >
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13.5px' }}>
              <thead>
                <tr
                  style={{
                    backgroundColor: '#f8fafc',
                    borderBottom: '1px solid #e2e8f0',
                    textAlign: 'left',
                    color: '#475569',
                    fontSize: '11.5px',
                    textTransform: 'uppercase',
                    letterSpacing: '0.4px'
                  }}
                >
                  <th style={{ padding: '12px 16px', fontWeight: 600 }}>Date</th>
                  <th style={{ padding: '12px 16px', fontWeight: 600 }}>Event Type</th>
                  <th style={{ padding: '12px 16px', fontWeight: 600 }}>Employee</th>
                  <th style={{ padding: '12px 16px', fontWeight: 600 }}>Location</th>
                  <th style={{ padding: '12px 16px', fontWeight: 600 }}>Department</th>
                  <th style={{ padding: '12px 16px', fontWeight: 600 }}>Designation</th>
                </tr>
              </thead>
              <tbody>
                {eventRows.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ padding: '36px 16px', textAlign: 'center', color: '#64748b' }}>
                      No employee events found for the selected filters and month range.
                    </td>
                  </tr>
                ) : (
                  eventRows.map((ev, idx) => (
                    <tr
                      key={ev.id || idx}
                      style={{ borderBottom: '1px solid #f1f5f9', backgroundColor: '#ffffff' }}
                    >
                      <td style={{ padding: '13px 16px', fontWeight: 600, color: '#0f172a', whiteSpace: 'nowrap' }}>
                        {ev.eventDate}
                      </td>
                      <td style={{ padding: '13px 16px', whiteSpace: 'nowrap' }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', color: '#1e293b', fontWeight: 500 }}>
                          {renderEventIcon(ev.eventType)}
                          <span>{ev.eventTypeLabel}</span>
                        </span>
                      </td>
                      <td style={{ padding: '13px 16px' }}>
                        <div style={{ fontWeight: 600, color: '#0f172a' }}>{ev.name}</div>
                        <div style={{ fontSize: '12px', color: '#475569', marginTop: '2px' }}>{ev.employeeId}</div>
                      </td>
                      <td style={{ padding: '13px 16px', color: '#1e293b', maxWidth: '240px' }}>
                        {ev.location}
                      </td>
                      <td style={{ padding: '13px 16px', color: '#1e293b' }}>
                        {ev.department}
                      </td>
                      <td style={{ padding: '13px 16px', color: '#1e293b' }}>
                        {ev.designation}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

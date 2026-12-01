import React, { useState, useEffect } from 'react';
import { Loader2, Save, Trash2 } from 'lucide-react';
import EmptyState from '../common/EmptyState';
import StatusBadge from '../common/StatusBadge';
import AttendanceActionMenu from './AttendanceActionMenu';
import { getDaysInMonth } from './AttendanceCorrectionModal';
import styles from './AttendanceTable.module.css';

function getInitialsBg(initials) {
  const colors = [
    '#2563eb', '#16a34a', '#d97706', '#dc2626',
    '#7c3aed', '#0369a1', '#0f766e', '#9333ea'
  ];
  const str = String(initials || 'EM');
  const idx = (str.charCodeAt(0) + (str.charCodeAt(1) || 0)) % colors.length;
  return colors[idx];
}

const MONTH_FULL_NAMES = {
  jan: 'January', january: 'January', '01': 'January', '1': 'January',
  feb: 'February', february: 'February', '02': 'February', '2': 'February',
  mar: 'March', march: 'March', '03': 'March', '3': 'March',
  apr: 'April', april: 'April', '04': 'April', '4': 'April',
  may: 'May', '05': 'May', '5': 'May',
  jun: 'June', june: 'June', '06': 'June', '6': 'June',
  jul: 'July', july: 'July', '07': 'July', '7': 'July',
  aug: 'August', august: 'August', '08': 'August', '8': 'August',
  sep: 'September', sept: 'September', september: 'September', '09': 'September', '9': 'September',
  oct: 'October', october: 'October', '10': 'October',
  nov: 'November', november: 'November', '11': 'November',
  dec: 'December', december: 'December', '12': 'December',
};

const formatDisplayDate = (dateVal) => {
  if (!dateVal) return '—';
  const str = String(dateVal).trim();
  if (str.includes('T')) {
    const d = new Date(str);
    if (!isNaN(d.getTime())) {
      return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    }
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    const [y, m, d] = str.split('-').map(Number);
    const dateObj = new Date(y, m - 1, d);
    if (!isNaN(dateObj.getTime())) {
      return dateObj.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    }
  }
  const d = new Date(str);
  if (!isNaN(d.getTime())) {
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  }
  return str;
};

const getStatusLabel = (status) => {
  if (!status) return 'Present';
  const clean = String(status).toLowerCase().replace(/[\s_-]+/g, '');
  const map = {
    present: 'Present',
    absent: 'Absent',
    halfday: 'Half Day',
    leave: 'On Leave',
    onleave: 'On Leave',
    late: 'Late',
    earlyout: 'Early Out',
    pendingcorrection: 'Pending Correction'
  };
  return map[clean] || (String(status).charAt(0).toUpperCase() + String(status).slice(1));
};

const formatMonthYearDisplay = (rec) => {
  const mStr = String(rec.month || '').trim();
  const yStr = rec.year ? String(rec.year) : '';

  // 1. If month is in YYYY-MM format (e.g. 2026-10)
  if (/^\d{4}-\d{1,2}$/.test(mStr)) {
    const [y, m] = mStr.split('-').map(Number);
    const d = new Date(y, m - 1, 1);
    return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  }

  // 2. If month is a number like 1-12
  const mNum = parseInt(mStr, 10);
  if (!isNaN(mNum) && mNum >= 1 && mNum <= 12) {
    const y = Number(yStr) || new Date().getFullYear();
    const d = new Date(y, mNum - 1, 1);
    return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  }

  // 3. If month is a name or abbreviation like "Oct", "October", "Sep"
  if (mStr) {
    const clean = mStr.toLowerCase().replace(/[^a-z0-9]/g, '');
    const fullName = MONTH_FULL_NAMES[clean] || (mStr.charAt(0).toUpperCase() + mStr.slice(1));
    if (yStr && !fullName.includes(yStr)) {
      return `${fullName} ${yStr}`;
    }
    return fullName;
  }

  // 4. Fallback to date
  if (rec.date) {
    const d = new Date(rec.date.includes('T') ? rec.date : `${rec.date}T00:00:00`);
    if (!isNaN(d.getTime())) {
      return new Intl.DateTimeFormat('en-US', {
        month: 'long',
        year: 'numeric'
      }).format(d);
    }
    return rec.date;
  }
  return '—';
};

function AttendanceTable({
  records,
  activeTab = 'daily',
  isLoading = false,
  startIndex = 0,
  onView,
  onEdit,
  onInlineSave,
  onReview,
  onDelete,
}) {
  const isDaily = activeTab !== 'overview';
  const totalCols = isDaily ? 5 : 13;
  const [drafts, setDrafts] = useState({});
  const [savingKey, setSavingKey] = useState(null);

  useEffect(() => {
    setDrafts({});
  }, [records, activeTab]);

  const getRowKey = (rec) => rec.id || rec._id || `${rec.employeeId}-${rec.date || rec.month || ''}`;

  const getFieldVal = (rec, key, field, fallback) => {
    const val = drafts[key]?.[field];
    return val !== undefined ? val : fallback;
  };

  const handleNumChange = (key, field, value) => {
    const num = value === '' ? '' : Math.max(0, Number(value) || 0);
    setDrafts((prev) => ({
      ...prev,
      [key]: {
        ...(prev[key] || {}),
        [field]: num,
      },
    }));
  };

  const handleSaveRow = async (rec, key, baseValues) => {
    if (!onInlineSave) return;
    const p = Number(getFieldVal(rec, key, 'present', baseValues.present)) || 0;
    const w = Number(getFieldVal(rec, key, 'weekOff', baseValues.weekOff)) || 0;
    const h = Number(getFieldVal(rec, key, 'holidays', baseValues.holidays)) || 0;
    const clVal = Number(getFieldVal(rec, key, 'cl', baseValues.cl)) || 0;
    const slVal = Number(getFieldVal(rec, key, 'sl', baseValues.sl)) || 0;
    const elVal = Number(getFieldVal(rec, key, 'el', baseValues.el)) || 0;
    const absentVal = Number(getFieldVal(rec, key, 'absent', baseValues.absent)) || 0;
    const lwpVal = Number(getFieldVal(rec, key, 'lwp', baseValues.lwp)) || 0;
    const otVal = Number(getFieldVal(rec, key, 'overtimeHours', baseValues.overtimeHours)) || 0;
    const paid = p + w + h + clVal + slVal + elVal;

    setSavingKey(key);
    try {
      await onInlineSave({
        ...rec,
        present: p,
        weekOff: w,
        holidays: h,
        cl: clVal,
        sl: slVal,
        el: elVal,
        absent: absentVal,
        lwp: lwpVal,
        overtimeHours: otVal,
        totalPaidDays: paid,
        workingDays: rec.workingDays && Number(rec.workingDays) > 1 ? rec.workingDays : paid,
      });
    } finally {
      setSavingKey(null);
    }
  };

  const handleAction = (action, rec) => {
    if (action === 'view') {
      onView(rec);
    } else if (action === 'edit') {
      onEdit(rec);
    } else if (action === 'review') {
      onReview(rec);
    } else if (action === 'delete') {
      if (onDelete) onDelete(rec);
    }
  };

  if (!isLoading && records.length === 0) {
    return (
      <EmptyState
        title="No records found"
        description="No attendance records match the current filters."
      />
    );
  }

  return (
    <>
      {/* Desktop table */}
      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            {isDaily ? (
              <tr>
                <th>Employee</th>
                <th>Client / Company</th>
                <th>Date</th>
                <th>Status</th>
                <th className={styles.actionsCol}>Actions</th>
              </tr>
            ) : (
              <tr>
                <th className={styles.snCol}>SN</th>
                <th>Employee</th>
                <th className={styles.numHead} title="Present">P</th>
                <th className={styles.numHead} title="Absent">A</th>
                <th className={styles.numHead} title="Holidays">H</th>
                <th className={styles.numHead} title="Week Off">W</th>
                <th className={styles.numHead} title="Casual Leave">CL</th>
                <th className={styles.numHead} title="Earn Leave">EL</th>
                <th className={styles.numHead} title="Sick Leave">SL</th>
                <th className={styles.numHead} title="Leave Without Pay">LWP</th>
                <th className={styles.numHead} title="Overtime Hours">OT (Hrs)</th>
                <th className={styles.numHead} title="Total Paid Days">Total</th>
                <th className={styles.actionsCol}></th>
              </tr>
            )}
          </thead>
          <tbody>
            {isLoading ? (
              <tr>
                <td colSpan={totalCols} className={styles.loaderCell}>
                  <div className={styles.loaderContainer}>
                    <div className={styles.spinnerWrapper}>
                      <Loader2 size={32} className={styles.spinnerIcon} />
                    </div>
                    <div className={styles.loaderTextWrap}>
                      <h4 className={styles.loaderTitle}>Loading Attendance Records</h4>
                      <p className={styles.loaderSubtitle}>
                        Fetching workforce muster and attendance logs from database…
                      </p>
                    </div>
                  </div>
                </td>
              </tr>
            ) : (
              records.map((rec, idx) => {
              const present = rec.present !== undefined ? rec.present : (rec.status === 'present' ? 1 : 0);
              const weekOff = rec.weekOff !== undefined ? rec.weekOff : 0;
              const holidays = rec.holidays !== undefined ? rec.holidays : 0;
              const cl = rec.cl !== undefined ? rec.cl : 0;
              const sl = rec.sl !== undefined ? rec.sl : 0;
              const el = rec.el !== undefined ? rec.el : 0;
              const lwp = rec.lwp !== undefined ? rec.lwp : 0;
              const workingDays =
                (rec.workingDays && Number(rec.workingDays) > 1)
                  ? rec.workingDays
                  : (rec.month || rec.date
                    ? getDaysInMonth(rec.month || rec.date.slice(0, 7), rec.year || rec.date?.slice(0, 4))
                    : 30);

              if (isDaily) {
                return (
                  <tr key={rec.id || rec._id || `${rec.employeeId}-${rec.date}`} className={styles.row} onClick={() => onView(rec)}>
                    <td>
                      <div className={styles.empCell}>
                        <div
                          className={styles.avatar}
                          style={{ background: getInitialsBg(rec.initials) }}
                        >
                          {rec.initials || 'EM'}
                        </div>
                        <div>
                          <div className={styles.empName}>{rec.employeeName}</div>
                          <div className={styles.empId}>{rec.employeeId}</div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <span style={{ fontWeight: 600, color: '#0f172a' }}>
                        {rec.companyName || rec.clientName || '—'}
                      </span>
                    </td>
                    <td>
                      <span className={styles.dateText}>{formatDisplayDate(rec.date)}</span>
                    </td>
                    <td>
                      <StatusBadge status={rec.status || 'present'}>
                        {getStatusLabel(rec.status)}
                      </StatusBadge>
                    </td>
                    <td
                      className={styles.actionsCell}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <AttendanceActionMenu
                        record={rec}
                        onAction={handleAction}
                      />
                    </td>
                  </tr>
                );
              }

              const absentCount = rec.absent !== undefined ? rec.absent : (rec.status === 'absent' ? 1 : 0);
              const overtimeHours = rec.overtimeHours !== undefined ? rec.overtimeHours : (rec.otHours !== undefined ? rec.otHours : 0);
              const rowKey = getRowKey(rec);
              const baseVals = { present, weekOff, holidays, cl, sl, el, absent: absentCount, lwp, overtimeHours };
              const pVal = getFieldVal(rec, rowKey, 'present', present);
              const aVal = getFieldVal(rec, rowKey, 'absent', absentCount);
              const hVal = getFieldVal(rec, rowKey, 'holidays', holidays);
              const wVal = getFieldVal(rec, rowKey, 'weekOff', weekOff);
              const clVal = getFieldVal(rec, rowKey, 'cl', cl);
              const elVal = getFieldVal(rec, rowKey, 'el', el);
              const slVal = getFieldVal(rec, rowKey, 'sl', sl);
              const lwpVal = getFieldVal(rec, rowKey, 'lwp', lwp);
              const otVal = getFieldVal(rec, rowKey, 'overtimeHours', overtimeHours);
              const rowTotal =
                (Number(pVal) || 0) +
                (Number(hVal) || 0) +
                (Number(wVal) || 0) +
                (Number(clVal) || 0) +
                (Number(elVal) || 0) +
                (Number(slVal) || 0);

              return (
                <tr key={rowKey} className={styles.row}>
                  <td className={styles.snCell}>{startIndex + idx + 1}</td>
                  <td onClick={() => onView(rec)} style={{ cursor: 'pointer' }}>
                    <div className={styles.empCell}>
                      <div
                        className={styles.avatar}
                        style={{ background: getInitialsBg(rec.initials) }}
                      >
                        {rec.initials || 'EM'}
                      </div>
                      <div>
                        <div className={styles.empName}>{rec.employeeName}</div>
                        <div className={styles.empId}>{rec.employeeId}</div>
                      </div>
                    </div>
                  </td>
                  <td className={styles.numCell}>
                    <input
                      type="number"
                      min="0"
                      step="0.5"
                      className={styles.numInput}
                      value={pVal}
                      onChange={(e) => handleNumChange(rowKey, 'present', e.target.value)}
                      aria-label="Present"
                    />
                  </td>
                  <td className={styles.numCell}>
                    <input
                      type="number"
                      min="0"
                      step="0.5"
                      className={styles.numInput}
                      value={aVal}
                      onChange={(e) => handleNumChange(rowKey, 'absent', e.target.value)}
                      aria-label="Absent"
                    />
                  </td>
                  <td className={styles.numCell}>
                    <input
                      type="number"
                      min="0"
                      step="0.5"
                      className={styles.numInput}
                      value={hVal}
                      onChange={(e) => handleNumChange(rowKey, 'holidays', e.target.value)}
                      aria-label="Holidays"
                    />
                  </td>
                  <td className={styles.numCell}>
                    <input
                      type="number"
                      min="0"
                      step="0.5"
                      className={styles.numInput}
                      value={wVal}
                      onChange={(e) => handleNumChange(rowKey, 'weekOff', e.target.value)}
                      aria-label="Week Off"
                    />
                  </td>
                  <td className={styles.numCell}>
                    <input
                      type="number"
                      min="0"
                      step="0.5"
                      className={styles.numInput}
                      value={clVal}
                      onChange={(e) => handleNumChange(rowKey, 'cl', e.target.value)}
                      aria-label="Casual Leave"
                    />
                  </td>
                  <td className={styles.numCell}>
                    <input
                      type="number"
                      min="0"
                      step="0.5"
                      className={styles.numInput}
                      value={elVal}
                      onChange={(e) => handleNumChange(rowKey, 'el', e.target.value)}
                      aria-label="Earned Leave"
                    />
                  </td>
                  <td className={styles.numCell}>
                    <input
                      type="number"
                      min="0"
                      step="0.5"
                      className={styles.numInput}
                      value={slVal}
                      onChange={(e) => handleNumChange(rowKey, 'sl', e.target.value)}
                      aria-label="Sick Leave"
                    />
                  </td>
                  <td className={styles.numCell}>
                    <input
                      type="number"
                      min="0"
                      step="0.5"
                      className={styles.numInput}
                      value={lwpVal}
                      onChange={(e) => handleNumChange(rowKey, 'lwp', e.target.value)}
                      aria-label="Leave Without Pay"
                    />
                  </td>
                  <td className={styles.numCell}>
                    <input
                      type="number"
                      min="0"
                      step="0.5"
                      className={styles.numInput}
                      value={otVal}
                      onChange={(e) => handleNumChange(rowKey, 'overtimeHours', e.target.value)}
                      aria-label="Overtime Hours"
                    />
                  </td>
                  <td className={styles.totalCell}>{rowTotal}</td>
                  <td className={styles.actionsCell}>
                    <div className={styles.circleActionGroup}>
                      <button
                        type="button"
                        className={styles.saveCircleBtn}
                        onClick={() => handleSaveRow(rec, rowKey, baseVals)}
                        disabled={savingKey === rowKey}
                        title="Save attendance"
                        aria-label="Save attendance"
                      >
                        <Save size={14} />
                      </button>
                      <button
                        type="button"
                        className={styles.deleteCircleBtn}
                        onClick={() => onDelete && onDelete(rec)}
                        title="Delete attendance"
                        aria-label="Delete attendance"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            }))}
          </tbody>
        </table>
      </div>

      {/* Mobile cards */}
      <div className={styles.cards}>
        {isLoading ? (
          <div className={styles.mobileLoader}>
            <div className={styles.spinnerWrapper}>
              <Loader2 size={28} className={styles.spinnerIcon} />
            </div>
            <h4 className={styles.loaderTitle}>Loading Attendance Records</h4>
            <p className={styles.loaderSubtitle}>Fetching workforce records…</p>
          </div>
        ) : (
          records.map((rec) => {
          const present = rec.present !== undefined ? rec.present : (rec.status === 'present' ? 1 : 0);
          const weekOff = rec.weekOff !== undefined ? rec.weekOff : 0;
          const holidays = rec.holidays !== undefined ? rec.holidays : 0;
          const cl = rec.cl !== undefined ? rec.cl : 0;
          const sl = rec.sl !== undefined ? rec.sl : 0;
          const el = rec.el !== undefined ? rec.el : 0;
          const lwp = rec.lwp !== undefined ? rec.lwp : 0;
          const workingDays =
            rec.workingDays ||
            (rec.month && rec.year
              ? getDaysInMonth(rec.month, rec.year)
              : rec.totalPaidDays !== undefined
              ? rec.totalPaidDays
              : present + weekOff + holidays + cl + sl + el);

          if (isDaily) {
            return (
              <div key={rec.id || rec._id || `${rec.employeeId}-${rec.date}`} className={styles.card} onClick={() => onView(rec)}>
                <div className={styles.cardHeader}>
                  <div className={styles.empCell}>
                    <div
                      className={styles.avatar}
                      style={{ background: getInitialsBg(rec.initials) }}
                    >
                      {rec.initials || 'EM'}
                    </div>
                    <div>
                      <div className={styles.empName}>{rec.employeeName}</div>
                      <div className={styles.empId}>{rec.employeeId}</div>
                    </div>
                  </div>
                  <StatusBadge status={rec.status || 'present'}>
                    {getStatusLabel(rec.status)}
                  </StatusBadge>
                </div>
                <div className={styles.cardBody}>
                  <div className={styles.cardRow}>
                    <span>Client</span>
                    <span style={{ fontWeight: 600 }}>{rec.companyName || rec.clientName || '—'}</span>
                  </div>
                  <div className={styles.cardRow}>
                    <span>Date</span>
                    <span className={styles.dateText}>{formatDisplayDate(rec.date)}</span>
                  </div>
                  <div className={styles.cardRow}>
                    <span>Status</span>
                    <StatusBadge status={rec.status || 'present'}>
                      {getStatusLabel(rec.status)}
                    </StatusBadge>
                  </div>
                </div>
                <div
                  className={styles.cardActions}
                  onClick={(e) => e.stopPropagation()}
                >
                  <AttendanceActionMenu
                    record={rec}
                    onAction={handleAction}
                  />
                </div>
              </div>
            );
          }

          return (
            <div key={rec.id || rec._id || `${rec.employeeId}-${rec.date}`} className={styles.card} onClick={() => onView(rec)}>
              <div className={styles.cardHeader}>
                <div className={styles.empCell}>
                  <div
                    className={styles.avatar}
                    style={{ background: getInitialsBg(rec.initials) }}
                  >
                    {rec.initials || 'EM'}
                  </div>
                  <div>
                    <div className={styles.empName}>{rec.employeeName}</div>
                    <div className={styles.empId}>
                      {rec.employeeId} {rec.fatherName ? `· S/O: ${rec.fatherName}` : ''}
                    </div>
                  </div>
                </div>
                <span className={styles.totalPaidBadge}>
                  {workingDays} Days
                </span>
              </div>
              <div className={styles.cardBody}>
                <div className={styles.cardRow}>
                  <span>Client</span>
                  <span style={{ fontWeight: 600 }}>{rec.companyName || rec.clientName || '—'}</span>
                </div>
                <div className={styles.cardRow}>
                  <span>Present / Week Off / Holidays</span>
                  <span>
                    <strong style={{ color: '#16a34a' }}>{present}P</strong> / <strong style={{ color: '#2563eb' }}>{weekOff}WO</strong> / <strong style={{ color: '#d97706' }}>{holidays}H</strong>
                  </span>
                </div>
                <div className={styles.cardRow}>
                  <span>Leaves (CL / SL / EL / LWP)</span>
                  <span>
                    {cl} CL &bull; {sl} SL &bull; {el} EL &bull; <span style={{ color: '#dc2626' }}>{lwp} LWP</span>
                  </span>
                </div>
              </div>
              <div
                className={styles.cardActions}
                onClick={(e) => e.stopPropagation()}
              >
                <AttendanceActionMenu
                  record={rec}
                  onAction={handleAction}
                />
              </div>
            </div>
          );
        }))}
      </div>
    </>
  );
}

export default AttendanceTable;

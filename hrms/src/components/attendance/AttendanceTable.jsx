import React, { useState, useEffect } from 'react';
import { Loader2, Save, Trash2 } from 'lucide-react';
import EmptyState from '../common/EmptyState';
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

const DAY_COLUMNS = [
  { key: 'present', label: 'P', title: 'Present' },
  { key: 'absent', label: 'A', title: 'Absent' },
  { key: 'holidays', label: 'H', title: 'Holidays' },
  { key: 'weekOff', label: 'W', title: 'Week Off' },
  { key: 'cl', label: 'CL', title: 'Casual Leave' },
  { key: 'el', label: 'EL', title: 'Earn Leave' },
  { key: 'sl', label: 'SL', title: 'Sick Leave' },
  { key: 'lwp', label: 'LWP', title: 'Leave Without Pay' }
];

const OT_COLUMN = { key: 'overtimeHours', label: 'OT (Hrs)', title: 'Overtime Hours' };
const MUSTER_COLUMNS = [...DAY_COLUMNS, OT_COLUMN];

function AttendanceTable({
  records = [],
  isLoading = false,
  disabled = false,
  startIndex = 0,
  onView,
  onInlineSave,
  onDelete,
}) {
  const [drafts, setDrafts] = useState({});
  const [savingKey, setSavingKey] = useState(null);

  useEffect(() => {
    setDrafts({});
  }, [records]);

  const getRowKey = (rec) => rec.id || rec._id || `${rec.employeeId}-${rec.date || rec.month || ''}`;

  const getBaseValues = (rec) => ({
    present: rec.present !== undefined ? rec.present : (rec.status === 'present' ? 1 : 0),
    absent: rec.absent !== undefined ? rec.absent : (rec.status === 'absent' ? 1 : 0),
    holidays: rec.holidays !== undefined ? rec.holidays : 0,
    weekOff: rec.weekOff !== undefined ? rec.weekOff : 0,
    cl: rec.cl !== undefined ? rec.cl : 0,
    el: rec.el !== undefined ? rec.el : 0,
    sl: rec.sl !== undefined ? rec.sl : 0,
    lwp: rec.lwp !== undefined ? rec.lwp : 0,
    overtimeHours: rec.overtimeHours !== undefined ? rec.overtimeHours : (rec.otHours !== undefined ? rec.otHours : 0),
  });

  const getFieldVal = (key, field, fallback) => {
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

  const handleSaveRow = async (rec, key, baseVals) => {
    if (!onInlineSave) return;
    const p = Number(getFieldVal(key, 'present', baseVals.present)) || 0;
    const w = Number(getFieldVal(key, 'weekOff', baseVals.weekOff)) || 0;
    const h = Number(getFieldVal(key, 'holidays', baseVals.holidays)) || 0;
    const clVal = Number(getFieldVal(key, 'cl', baseVals.cl)) || 0;
    const slVal = Number(getFieldVal(key, 'sl', baseVals.sl)) || 0;
    const elVal = Number(getFieldVal(key, 'el', baseVals.el)) || 0;
    const absentVal = Number(getFieldVal(key, 'absent', baseVals.absent)) || 0;
    const lwpVal = Number(getFieldVal(key, 'lwp', baseVals.lwp)) || 0;
    const otVal = Number(getFieldVal(key, 'overtimeHours', baseVals.overtimeHours)) || 0;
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

  const renderNumberInput = (rowKey, col, baseVals) => (
    <input
      type="number"
      min="0"
      step="0.5"
      className={styles.numInput}
      value={getFieldVal(rowKey, col.key, baseVals[col.key])}
      onChange={(e) => handleNumChange(rowKey, col.key, e.target.value)}
      disabled={disabled}
      aria-label={col.title}
    />
  );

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
            <tr>
              <th className={styles.snCol}>SN</th>
              <th>Employee</th>
              {DAY_COLUMNS.map((col) => (
                <th key={col.key} className={styles.numHead} title={col.title}>
                  {col.label}
                </th>
              ))}
              <th className={`${styles.numHead} ${styles.totalHead}`} title="Total Paid Days">Total Days</th>
              <th className={styles.numHead} title={OT_COLUMN.title}>
                {OT_COLUMN.label}
              </th>
              <th className={styles.actionsCol}></th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr>
                <td colSpan={13} className={styles.loaderCell}>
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
                const rowKey = getRowKey(rec);
                const baseVals = getBaseValues(rec);
                const rowTotal =
                  (Number(getFieldVal(rowKey, 'present', baseVals.present)) || 0) +
                  (Number(getFieldVal(rowKey, 'holidays', baseVals.holidays)) || 0) +
                  (Number(getFieldVal(rowKey, 'weekOff', baseVals.weekOff)) || 0) +
                  (Number(getFieldVal(rowKey, 'cl', baseVals.cl)) || 0) +
                  (Number(getFieldVal(rowKey, 'el', baseVals.el)) || 0) +
                  (Number(getFieldVal(rowKey, 'sl', baseVals.sl)) || 0);

                return (
                  <tr key={rowKey} className={styles.row}>
                    <td className={styles.snCell}>{startIndex + idx + 1}</td>
                    <td onClick={() => onView && onView(rec)} style={{ cursor: 'pointer' }}>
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
                    {DAY_COLUMNS.map((col) => (
                      <td key={col.key} className={styles.numCell}>
                        {renderNumberInput(rowKey, col, baseVals)}
                      </td>
                    ))}
                    <td className={styles.totalCell}>{rowTotal}</td>
                    <td className={styles.numCell}>
                      {renderNumberInput(rowKey, OT_COLUMN, baseVals)}
                    </td>
                    <td className={styles.actionsCell}>
                      <div className={styles.circleActionGroup}>
                        <button
                          type="button"
                          className={styles.saveCircleBtn}
                          onClick={() => handleSaveRow(rec, rowKey, baseVals)}
                          disabled={disabled || savingKey === rowKey}
                          title="Save attendance"
                          aria-label="Save attendance"
                        >
                          {savingKey === rowKey ? <Loader2 size={14} className={styles.spinnerIcon} /> : <Save size={14} />}
                        </button>
                        <button
                          type="button"
                          className={styles.deleteCircleBtn}
                          onClick={() => onDelete && onDelete(rec)}
                          disabled={disabled || !rec.isSaved}
                          title={rec.isSaved ? 'Delete attendance' : 'No saved entry to delete'}
                          aria-label="Delete attendance"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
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
            const rowKey = getRowKey(rec);
            const baseVals = getBaseValues(rec);
            const rowTotal =
              (Number(getFieldVal(rowKey, 'present', baseVals.present)) || 0) +
              (Number(getFieldVal(rowKey, 'holidays', baseVals.holidays)) || 0) +
              (Number(getFieldVal(rowKey, 'weekOff', baseVals.weekOff)) || 0) +
              (Number(getFieldVal(rowKey, 'cl', baseVals.cl)) || 0) +
              (Number(getFieldVal(rowKey, 'el', baseVals.el)) || 0) +
              (Number(getFieldVal(rowKey, 'sl', baseVals.sl)) || 0);

            return (
              <div key={rowKey} className={styles.card}>
                <div className={styles.cardHeader} onClick={() => onView && onView(rec)}>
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
                  <div className={styles.totalCell}>Total Days: {rowTotal}</div>
                </div>
                <div className={styles.cardBody}>
                  {MUSTER_COLUMNS.map((col) => (
                    <div key={col.key} className={styles.cardRow}>
                      <span>{col.title} ({col.label})</span>
                      {renderNumberInput(rowKey, col, baseVals)}
                    </div>
                  ))}
                </div>
                <div className={styles.cardActions}>
                  <div className={styles.circleActionGroup}>
                    <button
                      type="button"
                      className={styles.saveCircleBtn}
                      onClick={() => handleSaveRow(rec, rowKey, baseVals)}
                      disabled={disabled || savingKey === rowKey}
                      title="Save attendance"
                      aria-label="Save attendance"
                    >
                      {savingKey === rowKey ? <Loader2 size={14} className={styles.spinnerIcon} /> : <Save size={14} />}
                    </button>
                    <button
                      type="button"
                      className={styles.deleteCircleBtn}
                      onClick={() => onDelete && onDelete(rec)}
                      disabled={disabled || !rec.isSaved}
                      title={rec.isSaved ? 'Delete attendance' : 'No saved entry to delete'}
                      aria-label="Delete attendance"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </>
  );
}

export default AttendanceTable;

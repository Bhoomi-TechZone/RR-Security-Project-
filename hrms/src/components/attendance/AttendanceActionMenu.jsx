import React from 'react';
import { Eye, Edit2, CheckSquare, Trash2, ChevronDown } from 'lucide-react';
import Dropdown from '../common/Dropdown';
import styles from './AttendanceActionMenu.module.css';
import { usePermissions } from '../../context/PermissionContext';

/**
 * AttendanceActionMenu Component
 * Renders the Options dropdown action menu for attendance records.
 */
function AttendanceActionMenu({ record, onAction }) {
  const { canEdit, canDelete, canApprove } = usePermissions();

  const allowEdit = canEdit('attendance');
  const allowDelete = canDelete('attendance');
  const allowApprove = canApprove('attendance');

  return (
    <Dropdown
      align="right"
      trigger={
        <button type="button" className={styles.actionBtn} aria-label="Attendance actions">
          <span>Options</span>
          <ChevronDown size={14} />
        </button>
      }
    >
      <ul className={styles.menuList}>
        <li>
          <button
            type="button"
            className={styles.menuItem}
            onClick={() => onAction('view', record)}
          >
            <Eye size={14} />
            <span>View Details</span>
          </button>
        </li>
        {allowEdit && (
          <li>
            <button
              type="button"
              className={styles.menuItem}
              onClick={() => onAction('edit', record)}
            >
              <Edit2 size={14} />
              <span>Edit Attendance</span>
            </button>
          </li>
        )}
        {allowApprove && record.status === 'pendingCorrection' && (
          <li>
            <button
              type="button"
              className={`${styles.menuItem} ${styles.reviewItem}`}
              onClick={() => onAction('review', record)}
            >
              <CheckSquare size={14} />
              <span>Review Correction</span>
            </button>
          </li>
        )}
        {allowDelete && (
          <li>
            <button
              type="button"
              className={`${styles.menuItem} ${styles.deleteItem}`}
              onClick={() => onAction('delete', record)}
            >
              <Trash2 size={14} />
              <span>Delete Attendance</span>
            </button>
          </li>
        )}
      </ul>
    </Dropdown>
  );
}

export default AttendanceActionMenu;


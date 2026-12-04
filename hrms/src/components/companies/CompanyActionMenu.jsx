import React from 'react';
import { Eye, Power, ChevronDown, Key, Trash2 } from 'lucide-react';
import Dropdown from '../common/Dropdown';
import styles from './CompanyActionMenu.module.css';
import { usePermissions } from '../../context/PermissionContext';

/**
 * CompanyActionMenu Component
 * Renders the three-dot actions menu for each company in the table/cards.
 */
function CompanyActionMenu({ company, onAction }) {
  const isCompanyActive = company.status === 'active';
  const { canEdit, canDelete } = usePermissions();

  const allowEdit = canEdit('clients');
  const allowDelete = canDelete('clients');

  return (
    <Dropdown
      align="right"
      trigger={
        <button type="button" className={styles.optionsBtn} aria-label="Company action menu">
          <span>Options</span>
          <ChevronDown size={13} className={styles.chevronIcon} />
        </button>
      }
    >
      <ul className={styles.menuList}>
        <li>
          <button className={styles.menuItem} onClick={() => onAction('view', company)}>
            <Eye size={14} />
            <span>View Details</span>
          </button>
        </li>
        {allowEdit && (
          <li>
            <button className={styles.menuItem} onClick={() => onAction('credentials', company)}>
              <Key size={14} />
              <span>Credentials</span>
            </button>
          </li>
        )}
        {(allowEdit || allowDelete) && (
          <li>
            <button 
              className={`${styles.menuItem} ${isCompanyActive ? styles.deactivate : styles.activate}`}
              onClick={() => onAction(isCompanyActive ? 'deactivate' : 'activate', company)}
            >
              <Power size={14} />
              <span>{isCompanyActive ? 'Deactivate' : 'Activate'}</span>
            </button>
          </li>
        )}
        {allowDelete && (
          <>
            <li className={styles.menuDivider} role="separator" />
            <li>
              <button 
                className={`${styles.menuItem} ${styles.deleteItem}`}
                onClick={() => onAction('delete', company)}
              >
                <Trash2 size={14} />
                <span>Delete Client</span>
              </button>
            </li>
          </>
        )}
      </ul>
    </Dropdown>
  );
}

export default CompanyActionMenu;


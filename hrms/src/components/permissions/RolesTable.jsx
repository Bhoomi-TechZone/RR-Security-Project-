import React, { useState } from 'react';
import {
  Eye,
  Shield,
  ShieldCheck,
  ShieldAlert,
  KeyRound,
  MoreVertical,
  Edit2,
  Copy,
  Users,
  Power,
  Trash2,
  Lock,
  Sparkles,
  Search,
  Filter,
  RotateCcw,
  CheckCircle2,
  XCircle,
  Clock,
  Loader2,
  ChevronDown
} from 'lucide-react';
import styles from './RolesTable.module.css';
import Dropdown from '../common/Dropdown';
import { usePermissions } from '../../context/PermissionContext';
import { countRolePermissions, getEnabledModulesCount } from '../../data/rolesPermissionsData';

function RolesTable({
  roles = [],
  users = [],
  isLoading = false,
  onViewRole,
  onEditPermissions,
  onEditRoleInfo,
  onDuplicateRole,
  onViewUsers,
  onToggleStatus,
  onDeleteRole,
  onAssignUsers,
  onOpenCreateRole
}) {
  const { canAdd, canEdit, canDelete } = usePermissions();
  const allowAddRole = canAdd('roles_permissions');
  const allowEditRole = canEdit('roles_permissions');
  const allowDeleteRole = canDelete('roles_permissions');

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');

  const filteredRoles = roles.filter(role => {
    const matchesSearch = 
      role.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (role.description && role.description.toLowerCase().includes(searchTerm.toLowerCase()));

    const matchesStatus = 
      statusFilter === 'all' || 
      (statusFilter === 'active' && role.status === 'Active') ||
      (statusFilter === 'inactive' && role.status === 'Inactive');

    const matchesType = 
      typeFilter === 'all' || 
      role.type === typeFilter;

    return matchesSearch && matchesStatus && matchesType;
  });

  const handleResetFilters = () => {
    setSearchTerm('');
    setStatusFilter('all');
    setTypeFilter('all');
  };

  return (
    <div className={styles.container}>
      {/* Table Filter Toolbar */}
      <div className={styles.toolbar}>
        <div className={styles.searchWrapper}>
          <Search size={16} className={styles.searchIcon} />
          <input
            type="text"
            className={styles.searchInput}
            placeholder="Search roles by title or description..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            aria-label="Search roles"
          />
          {searchTerm && (
            <button 
              type="button" 
              className={styles.clearSearchBtn}
              onClick={() => setSearchTerm('')}
              aria-label="Clear search"
            >
              ×
            </button>
          )}
        </div>

        <div className={styles.filtersGroup}>
          <div className={styles.selectWrapper}>
            <select
              className={styles.select}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter by role status"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </div>

          <div className={styles.selectWrapper}>
            <select
              className={styles.select}
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              aria-label="Filter by role type"
            >
              <option value="all">All Types</option>
              <option value="system">System Roles</option>
              <option value="custom">Custom Roles</option>
            </select>
          </div>

          {(searchTerm || statusFilter !== 'all' || typeFilter !== 'all') && (
            <button
              type="button"
              className={styles.resetBtn}
              onClick={handleResetFilters}
              title="Reset all filters"
            >
              <RotateCcw size={14} />
              <span>Reset</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Roles Table */}
      <div className={styles.tableCard}>
        <div className={styles.tableResponsive}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Role Name</th>
                <th>Type</th>
                <th>Description</th>
                <th>Assigned Users</th>
                <th>Permissions</th>
                <th>Status</th>
                <th>Created On</th>
                <th className={styles.thActions}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr>
                  <td colSpan={8} className={styles.loaderCell}>
                    <div className={styles.loaderContainer}>
                      <div className={styles.spinnerWrapper}>
                        <Loader2 size={32} className={styles.spinnerIcon} />
                      </div>
                      <div className={styles.loaderTextWrap}>
                        <h4 className={styles.loaderTitle}>Loading Roles & Permissions</h4>
                        <p className={styles.loaderSubtitle}>
                          Fetching configured roles and module permissions from database...
                        </p>
                      </div>
                    </div>
                  </td>
                </tr>
              ) : roles.length === 0 ? (
                <tr>
                  <td colSpan={8} className={styles.emptyTd}>
                    <div className={styles.emptyState}>
                      <Shield size={40} className={styles.emptyIcon} />
                      <h3>No Roles Configured</h3>
                      <p>No roles have been created for this company yet. Click below to create your first role.</p>
                      {onOpenCreateRole && allowAddRole && (
                        <button 
                          type="button" 
                          className={styles.emptyResetBtn}
                          onClick={onOpenCreateRole}
                        >
                          + Add New Role
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ) : filteredRoles.length === 0 ? (
                <tr>
                  <td colSpan={8} className={styles.emptyTd}>
                    <div className={styles.emptyState}>
                      <ShieldAlert size={36} className={styles.emptyIcon} />
                      <h3>No Matching Roles Found</h3>
                      <p>Try adjusting your search criteria or filter selections.</p>
                      <button 
                        type="button" 
                        className={styles.emptyResetBtn}
                        onClick={handleResetFilters}
                      >
                        Clear Filters
                      </button>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredRoles.map((role) => {
                  const isSystem = role.type === 'system';
                  const isActive = role.status === 'Active';
                  const totalPerms = countRolePermissions(role);
                  const enabledMods = getEnabledModulesCount(role);
                  const roleUsersCount = Array.isArray(users) && users.length > 0
                    ? users.filter(u => u.roleId === role.id || u.roleId === role.roleId || (u.roleName && u.roleName.toLowerCase() === role.name.toLowerCase())).length
                    : (role.usersCount || 0);

                  return (
                    <tr key={role.id} className={styles.row}>
                      <td>
                        <div className={styles.roleNameCell}>
                          <div className={`${styles.roleIconBadge} ${isSystem ? styles.systemIcon : styles.customIcon}`}>
                            {isSystem ? <Shield size={16} /> : <KeyRound size={16} />}
                          </div>
                          <div>
                            <strong className={styles.roleNameText}>{role.name}</strong>
                            {isSystem && (
                              <span className={styles.protectedIndicator} title="System role is protected from deletion">
                                <Lock size={10} /> Protected
                              </span>
                            )}
                          </div>
                        </div>
                      </td>

                      <td>
                        <span className={`${styles.typeBadge} ${isSystem ? styles.badgeSystem : styles.badgeCustom}`}>
                          {isSystem ? 'System' : 'Custom'}
                        </span>
                      </td>

                      <td>
                        <p className={styles.descText} title={role.description}>
                          {role.description || '—'}
                        </p>
                      </td>

                      <td>
                        <button
                          type="button"
                          className={styles.userCountBtn}
                          onClick={() => onViewUsers && onViewUsers(role)}
                          title={`View ${roleUsersCount} users assigned to ${role.name}`}
                        >
                          <Users size={14} />
                          <span>{roleUsersCount} {roleUsersCount === 1 ? 'User' : 'Users'}</span>
                        </button>
                      </td>

                      <td>
                        <div className={styles.permCell}>
                          <strong className={styles.permCountText}>{totalPerms}</strong>
                          <span className={styles.permSubText}>
                            ({enabledMods} {enabledMods === 1 ? 'module' : 'modules'})
                          </span>
                        </div>
                      </td>

                      <td>
                        <span className={`${styles.statusBadge} ${isActive ? styles.statusActive : styles.statusInactive}`}>
                          {isActive ? (
                            <>
                              <span className={styles.statusDotActive} />
                              Active
                            </>
                          ) : (
                            <>
                              <span className={styles.statusDotInactive} />
                              Inactive
                            </>
                          )}
                        </span>
                      </td>

                      <td>
                        <span className={styles.dateText}>
                          {role.createdOn || '—'}
                        </span>
                      </td>

                      <td className={styles.tdActions}>
                        <div className={styles.actionBtns}>
                          <button
                            type="button"
                            className={styles.btnView}
                            onClick={() => onViewRole(role)}
                            title="View role details"
                            aria-label="View role details"
                          >
                            <Eye size={15} />
                          </button>

                          {allowEditRole && (
                            <button
                              type="button"
                              className={styles.btnPermissions}
                              onClick={() => onEditPermissions(role)}
                              title="Configure role permissions"
                              aria-label="Configure role permissions"
                            >
                              <KeyRound size={15} />
                            </button>
                          )}

                          {/* Row Actions Dropdown */}
                          <Dropdown
                            align="right"
                            trigger={
                              <button
                                type="button"
                                className={styles.btnMore}
                                aria-label={`Actions for ${role.name}`}
                              >
                                <span>Options</span>
                                <ChevronDown size={14} />
                              </button>
                            }
                          >
                            <ul className={styles.dropdownMenu}>
                              <li className={styles.dropdownItem}>
                                <button
                                  type="button"
                                  className={styles.dropdownBtn}
                                  onClick={() => onViewRole && onViewRole(role)}
                                >
                                  <Eye size={14} />
                                  <span>View Details</span>
                                </button>
                              </li>

                              {allowEditRole && (
                                <li className={styles.dropdownItem}>
                                  <button
                                    type="button"
                                    className={styles.dropdownBtn}
                                    onClick={() => onEditPermissions && onEditPermissions(role)}
                                  >
                                    <KeyRound size={14} />
                                    <span>Edit Permissions</span>
                                  </button>
                                </li>
                              )}

                              {allowEditRole && (
                                <li className={styles.dropdownItem}>
                                  <button
                                    type="button"
                                    className={styles.dropdownBtn}
                                    onClick={() => onEditRoleInfo && onEditRoleInfo(role)}
                                  >
                                    <Edit2 size={14} />
                                    <span>Edit Role Info</span>
                                  </button>
                                </li>
                              )}

                              {allowAddRole && (
                                <li className={styles.dropdownItem}>
                                  <button
                                    type="button"
                                    className={styles.dropdownBtn}
                                    onClick={() => onDuplicateRole && onDuplicateRole(role)}
                                  >
                                    <Copy size={14} />
                                    <span>Duplicate Role</span>
                                  </button>
                                </li>
                              )}

                              <li className={styles.dropdownItem}>
                                <button
                                  type="button"
                                  className={styles.dropdownBtn}
                                  onClick={() => onViewUsers && onViewUsers(role)}
                                >
                                  <Users size={14} />
                                  <span>View Assigned Users</span>
                                </button>
                              </li>

                              {(allowEditRole || allowDeleteRole) && <li className={styles.dropdownDivider} />}

                              {allowEditRole && (
                                <li className={styles.dropdownItem}>
                                  <button
                                    type="button"
                                    className={`${styles.dropdownBtn} ${isActive ? styles.btnDeactivate : styles.btnActivate}`}
                                    onClick={() => onToggleStatus && onToggleStatus(role)}
                                  >
                                    <Power size={14} />
                                    <span>{isActive ? 'Deactivate Role' : 'Activate Role'}</span>
                                  </button>
                                </li>
                              )}

                              {allowDeleteRole && (
                                <li className={styles.dropdownItem}>
                                  <button
                                    type="button"
                                    className={`${styles.dropdownBtn} ${styles.btnDelete}`}
                                    onClick={() => onDeleteRole && onDeleteRole(role)}
                                  >
                                    <Trash2 size={14} />
                                    <span>Delete Role</span>
                                  </button>
                                </li>
                              )}
                            </ul>
                          </Dropdown>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Responsive Mobile Cards List */}
        <div className={styles.mobileList}>
          {isLoading ? (
            <div className={styles.mobileLoader}>
              <div className={styles.spinnerWrapper}>
                <Loader2 size={28} className={styles.spinnerIcon} />
              </div>
              <h4 className={styles.loaderTitle}>Loading Roles & Permissions</h4>
              <p className={styles.loaderSubtitle}>Fetching roles from database...</p>
            </div>
          ) : (
            filteredRoles.map(role => {
            const isSystem = role.type === 'system';
            const isActive = role.status === 'Active';
            const totalPerms = countRolePermissions(role);
            const enabledMods = getEnabledModulesCount(role);

            return (
              <div key={role.id} className={styles.mobileCard}>
                <div className={styles.mobileCardHeader}>
                  <div className={styles.roleNameCell}>
                    <div className={`${styles.roleIconBadge} ${isSystem ? styles.systemIcon : styles.customIcon}`}>
                      {isSystem ? <Shield size={16} /> : <KeyRound size={16} />}
                    </div>
                    <div>
                      <strong className={styles.roleNameText}>{role.name}</strong>
                      <span className={`${styles.typeBadge} ${isSystem ? styles.badgeSystem : styles.badgeCustom}`}>
                        {isSystem ? 'System' : 'Custom'}
                      </span>
                    </div>
                  </div>

                  <span className={`${styles.statusBadge} ${isActive ? styles.statusActive : styles.statusInactive}`}>
                    {role.status}
                  </span>
                </div>

                <p className={styles.descTextMobile}>{role.description || 'No description provided.'}</p>

                <div className={styles.mobileGrid}>
                  <div className={styles.mobileGridItem}>
                    <span className={styles.mobileLabel}>Assigned Users</span>
                    <strong className={styles.mobileValue}>{role.usersCount || 0} Users</strong>
                  </div>
                  <div className={styles.mobileGridItem}>
                    <span className={styles.mobileLabel}>Permissions</span>
                    <strong className={styles.mobileValue}>{totalPerms} in {enabledMods} modules</strong>
                  </div>
                  <div className={styles.mobileGridItem}>
                    <span className={styles.mobileLabel}>Created On</span>
                    <span className={styles.mobileValue}>{role.createdOn || '—'}</span>
                  </div>
                </div>

                <div className={styles.mobileActions}>
                  <button
                    type="button"
                    className={styles.mobileBtnSecondary}
                    onClick={() => onViewRole(role)}
                  >
                    <Eye size={14} />
                    <span>View</span>
                  </button>

                  {allowEditRole && (
                    <button
                      type="button"
                      className={styles.mobileBtnPrimary}
                      onClick={() => onEditPermissions(role)}
                    >
                      <KeyRound size={14} />
                      <span>Permissions</span>
                    </button>
                  )}

                  {allowDeleteRole && (
                    <button
                      type="button"
                      className={styles.mobileBtnDelete || styles.mobileBtnSecondary}
                      onClick={() => onDeleteRole(role)}
                      style={{ color: '#ef4444' }}
                    >
                      <Trash2 size={14} />
                      <span>Delete</span>
                    </button>
                  )}
                </div>
              </div>
            );
          }))}
        </div>
      </div>
    </div>
  );
}

export default RolesTable;

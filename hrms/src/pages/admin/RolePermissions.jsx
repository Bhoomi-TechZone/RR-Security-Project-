import React, { useState, useEffect, useCallback } from 'react';
import { useLocation, useSearchParams, useNavigate } from 'react-router-dom';
import {
  ShieldCheck,
  Plus,
  Users,
  Shield,
  KeyRound,
  RotateCcw,
  Sparkles,
  Layers,
  ArrowRight,
} from 'lucide-react';
import styles from './RolePermissions.module.css';

import AdminLayout from '../../components/layout/AdminLayout';
import RoleSummaryCards from '../../components/permissions/RoleSummaryCards';
import RolesTable from '../../components/permissions/RolesTable';
import RoleFormModal from '../../components/permissions/RoleFormModal';
import RoleDetailsDrawer from '../../components/permissions/RoleDetailsDrawer';
import PermissionMatrix from '../../components/permissions/PermissionMatrix';
import AssignedUsersTable from '../../components/permissions/AssignedUsersTable';
import AssignUserModal from '../../components/permissions/AssignUserModal';
import ConfirmModal from '../../components/common/ConfirmModal';
import Toast from '../../components/common/Toast';

import {
  PERMISSION_MODULES,
  createFullPermissions,
  createEmptyPermissions,
} from '../../data/rolesPermissionsData';

import { useCompany } from '../../context/CompanyContext';
import { usePermissions } from '../../context/PermissionContext';
import roleService from '../../services/roleService';
import authService from '../../services/authService';
import userService from '../../services/userService';

const API_BASE_URL = import.meta.env.VITE_API_URL;

function RolePermissions() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const isFromOrgSettings = location.state?.fromOrganisationSettings === true;

  const { activeCompany } = useCompany();
  const { canAdd, canEdit, canDelete } = usePermissions();
  const companyId = activeCompany?.companyId || activeCompany?.id || 'RRS8392014SEC';

  const tabParam = searchParams.get('tab');
  const roleIdParam = searchParams.get('roleId');

  // Page mode: 'roles' | 'permissions'
  const [viewMode, setViewMode] = useState(() =>
    tabParam === 'permissions' || tabParam === 'matrix' ? 'permissions' : 'roles'
  );
  const [selectedRoleForPermissions, setSelectedRoleForPermissions] = useState(null);

  // Active main tab under 'roles' mode: 'roles' | 'users'
  const [activeTab, setActiveTab] = useState(() =>
    tabParam === 'users' ? 'users' : 'roles'
  );

  // Sync tab with URL search parameters
  useEffect(() => {
    const currentTab = searchParams.get('tab');
    if (currentTab === 'permissions' || currentTab === 'matrix') {
      setViewMode('permissions');
    } else if (currentTab === 'users') {
      setViewMode('roles');
      setActiveTab('users');
    } else {
      setViewMode('roles');
      setActiveTab('roles');
    }
  }, [searchParams]);

  const handleTabChange = (tabId) => {
    setActiveTab(tabId);
    if (tabId === 'users') {
      setSearchParams({ tab: 'users' });
    } else {
      setSearchParams({});
    }
  };

  const handleOpenMatrix = (role = null) => {
    const targetId = role ? (role.id || role.roleId) : roleIdParam;
    if (role) setSelectedRoleForPermissions(role);
    setViewMode('permissions');
    setSearchParams(targetId ? { tab: 'permissions', roleId: targetId } : { tab: 'permissions' });
  };

  const handleBackToRoles = () => {
    setViewMode('roles');
    if (activeTab === 'users') {
      setSearchParams({ tab: 'users' });
    } else {
      setSearchParams({});
    }
  };

  // Summary card active filter
  const [cardFilter, setCardFilter] = useState('all');

  // Dynamic Roles state from Backend
  const [roles, setRoles] = useState([]);
  // Assigned Users state from Backend
  const [users, setUsers] = useState([]);
  // Dynamic User Accounts from Backend
  const [companyUsers, setCompanyUsers] = useState([]);
  const [loading, setLoading] = useState(true);

  // Toast feedback state
  const [toast, setToast] = useState({
    show: false,
    message: '',
    type: 'success',
  });

  const showToast = (message, type = 'success') => {
    setToast({ show: true, message, type });
  };

  // Fetch Roles, Assigned Users, and Company User Accounts for the active company
  const fetchData = useCallback(async () => {
    if (!companyId) return;
    setLoading(true);
    try {
      const [fetchedRoles, fetchedUsers, fetchedCompanyUsers] = await Promise.all([
        roleService.getRoles(companyId),
        roleService.getAssignedUsers(companyId),
        userService.getUsers(companyId).catch(() => []),
      ]);
      const normalizedRoles = Array.isArray(fetchedRoles) ? fetchedRoles : [];
      setRoles(normalizedRoles);
      if (roleIdParam && normalizedRoles.length > 0) {
        const matched = normalizedRoles.find(
          (r) => r.id === roleIdParam || r.roleId === roleIdParam || r._id === roleIdParam
        );
        if (matched) setSelectedRoleForPermissions(matched);
      } else if (normalizedRoles.length > 0) {
        setSelectedRoleForPermissions((prev) => {
          if (!prev) return prev;
          const prevId = prev.id || prev.roleId || prev._id;
          return normalizedRoles.find((r) => (r.id || r.roleId || r._id) === prevId) || prev;
        });
      }
      setUsers(Array.isArray(fetchedUsers) ? fetchedUsers : []);
      setCompanyUsers(Array.isArray(fetchedCompanyUsers) ? fetchedCompanyUsers : []);
    } catch (err) {
      console.error('Failed to load roles/permissions from backend:', err);
      showToast('Could not load roles and permissions. Please try again.', 'danger');
    } finally {
      setLoading(false);
    }
  }, [companyId]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Modals & Drawers state
  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [editingRole, setEditingRole] = useState(null);
  const [isDuplicateRole, setIsDuplicateRole] = useState(false);

  const [isDetailsDrawerOpen, setIsDetailsDrawerOpen] = useState(false);
  const [selectedRoleForDetails, setSelectedRoleForDetails] = useState(null);

  const [isAssignModalOpen, setIsAssignModalOpen] = useState(false);
  const [editingUserRole, setEditingUserRole] = useState(null);
  const [defaultRoleForAssignment, setDefaultRoleForAssignment] = useState('');

  // Confirmation dialogs
  const [confirmDialog, setConfirmDialog] = useState({
    isOpen: false,
    title: '',
    description: '',
    confirmLabel: '',
    variant: 'danger',
    onConfirm: null,
  });

  // Directory of User Accounts eligible for role assignment from MongoDB
  const directoryUserAccounts = (companyUsers && companyUsers.length > 0)
    ? companyUsers.map((u) => ({
        id: u.id || u._id || u.userId,
        userId: u.userId,
        name: u.name,
        initials: u.initials || (u.name || '')
          .split(' ')
          .map((n) => n[0])
          .join('')
          .toUpperCase()
          .slice(0, 2) || 'US',
        email: u.email || '',
        mobile: u.mobile || '',
        employeeId: u.employeeId || null,
        company: u.companyName || activeCompany?.name || 'RR Security',
        designation: u.roleName || (u.employeeId ? 'Employee User' : 'Standalone User'),
        department: u.department || 'General',
        roleId: u.roleId || '',
        roleName: u.roleName || '',
        status: u.status || 'Active',
      }))
    : [];

  // Handlers for Role Actions
  const handleOpenCreateRole = () => {
    setEditingRole(null);
    setIsDuplicateRole(false);
    setIsFormModalOpen(true);
  };

  const handleOpenEditRoleInfo = (role) => {
    if (role.type === 'system') {
      showToast('System roles cannot have their metadata edited.', 'danger');
      return;
    }
    setEditingRole(role);
    setIsDuplicateRole(false);
    setIsFormModalOpen(true);
  };

  const handleOpenDuplicateRole = (role) => {
    setEditingRole(role);
    setIsDuplicateRole(true);
    setIsFormModalOpen(true);
  };

  const handleFormModalSubmit = async ({ name, description, status, cloneFromId, goToPermissions }) => {
    setIsFormModalOpen(false);

    try {
      if (editingRole && !isDuplicateRole) {
        // Update existing role info
        const updated = await roleService.updateRole(
          companyId,
          editingRole.id || editingRole.roleId,
          { name, description, status }
        );

        setRoles((prev) =>
          prev.map((r) => (r.id === updated.id || r.roleId === updated.id ? updated : r))
        );

        // Update roleName in local users list
        setUsers((prev) =>
          prev.map((u) => (u.roleId === editingRole.id ? { ...u, roleName: name } : u))
        );

        showToast(`✓ Role "${name}" updated successfully.`);
      } else {
        // Create new role or duplicate
        let permissions = createEmptyPermissions();

        if (cloneFromId) {
          const sourceRole = roles.find((r) => r.id === cloneFromId || r.roleId === cloneFromId);
          if (sourceRole && sourceRole.permissions) {
            permissions = JSON.parse(JSON.stringify(sourceRole.permissions));
          }
        }

        const created = await roleService.createRole(companyId, {
          name,
          description,
          status,
          permissions,
        });

        setRoles((prev) => [...prev, created]);
        showToast(`✓ Role "${name}" created successfully.`);

        if (goToPermissions) {
          setSelectedRoleForPermissions(created);
          setViewMode('permissions');
        }
      }
    } catch (err) {
      console.error('Error saving role:', err);
      showToast(err.message || 'Failed to save role.', 'danger');
    }
  };

  // View Role Details Drawer
  const handleViewRole = (role) => {
    setSelectedRoleForDetails(role);
    setIsDetailsDrawerOpen(true);
  };

  // Open Permission Matrix View
  const handleEditPermissions = (role) => {
    handleOpenMatrix(role);
  };

  // Save Permissions from Matrix
  const handleSavePermissions = async (roleId, updatedPermissions) => {
    try {
      const updatedRole = await roleService.updateRolePermissions(companyId, roleId, updatedPermissions);
      const updatedMatchesRequested = !updatedRole || (
        updatedRole._id === roleId ||
        updatedRole.id === roleId ||
        updatedRole.roleId === roleId
      );
      if (!updatedMatchesRequested) {
        throw new Error(
          `Backend returned "${updatedRole.name}" (${updatedRole.roleId || updatedRole.id}) instead of the selected role. Please restart the Backend server so the latest update takes effect.`
        );
      }

      const savedPermissions = updatedRole?.permissions || updatedPermissions;
      window.dispatchEvent(new CustomEvent('roles-updated'));

      const savedRoleKey = updatedRole?._id || updatedRole?.id || updatedRole?.roleId || roleId;
      setRoles((prev) =>
        prev.map((r) => {
          const matches =
            (r._id && (r._id === roleId || r._id === savedRoleKey)) ||
            (r.id && (r.id === roleId || r.id === savedRoleKey)) ||
            (r.roleId && (r.roleId === roleId || r.roleId === savedRoleKey));
          if (matches) {
            return updatedRole ? { ...r, ...updatedRole, permissions: savedPermissions } : { ...r, permissions: savedPermissions };
          }
          return r;
        })
      );

      setSelectedRoleForPermissions((prev) => {
        if (updatedRole) return { ...(prev || {}), ...updatedRole, permissions: savedPermissions };
        return prev ? { ...prev, permissions: savedPermissions } : prev;
      });

      // If active user belongs to this role, immediately sync their active session
      try {
        const activeUserStr = localStorage.getItem('novaspark_active_user');
        if (activeUserStr) {
          const activeUser = JSON.parse(activeUserStr);
          if (
            activeUser.roleId === roleId ||
            activeUser.roleId === updatedRole?.roleId ||
            activeUser.roleId === updatedRole?.id ||
            activeUser.role === roleId ||
            (updatedRole?.name && activeUser.roleName === updatedRole.name)
          ) {
            activeUser.permissions = savedPermissions;
            localStorage.setItem('novaspark_active_user', JSON.stringify(activeUser));
            window.dispatchEvent(new Event('storage'));
          }
        }
      } catch (_) {}

      showToast('✓ Role permissions updated and saved successfully.');
    } catch (err) {
      console.error('Error saving permissions:', err);
      showToast(err.message || 'Failed to update role permissions.', 'danger');
    }
  };

  // Toggle Active / Inactive status of a role
  const handleToggleRoleStatus = (role) => {
    if (role.type === 'system' && role.name === 'Admin') {
      showToast('The Admin system role cannot be deactivated.', 'danger');
      return;
    }

    const isDeactivating = role.status === 'Active' || role.status === 'active';
    const newStatus = isDeactivating ? 'Inactive' : 'Active';

    setConfirmDialog({
      isOpen: true,
      title: isDeactivating ? `Deactivate "${role.name}" Role?` : `Activate "${role.name}" Role?`,
      description: isDeactivating
        ? `Users currently assigned to this role may lose access to protected features while the role is inactive.`
        : `Activating this role will restore permission access for all assigned users.`,
      confirmLabel: isDeactivating ? 'Deactivate Role' : 'Activate Role',
      variant: isDeactivating ? 'warning' : 'primary',
      onConfirm: async () => {
        try {
          const roleId = role.id || role.roleId;
          const updated = await roleService.updateRole(companyId, roleId, { status: newStatus });
          setRoles((prev) =>
            prev.map((r) => (r.id === roleId || r.roleId === roleId ? { ...r, status: newStatus } : r))
          );
          setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
          showToast(`✓ Role "${role.name}" is now ${newStatus}.`);
        } catch (err) {
          console.error('Error toggling role status:', err);
          showToast(err.message || 'Failed to update role status.', 'danger');
        }
      },
    });
  };

  // Delete role handler
  const handleDeleteRole = (role) => {
    const roleId = role.id || role.roleId;
    const assignedUsersCount = users.filter((u) => u.roleId === roleId).length;

    if (assignedUsersCount > 0) {
      setConfirmDialog({
        isOpen: true,
        title: `Delete "${role.name}" Role?`,
        description: `This role currently has ${assignedUsersCount} active user(s) assigned. Deleting this role will also remove this role assignment for those users. Are you sure you want to proceed?`,
        confirmLabel: 'Delete Role & Unassign Users',
        variant: 'danger',
        onConfirm: async () => {
          try {
            await roleService.deleteRole(companyId, roleId);
            setRoles((prev) => prev.filter((r) => r.id !== roleId && r.roleId !== roleId));
            setUsers((prev) => prev.filter((u) => u.roleId !== roleId));
            setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
            showToast(`✓ Role "${role.name}" was permanently deleted.`);
          } catch (err) {
            console.error('Error deleting role:', err);
            showToast(err.message || 'Failed to delete role.', 'danger');
          }
        },
      });
      return;
    }

    setConfirmDialog({
      isOpen: true,
      title: `Delete "${role.name}" Role?`,
      description: `Are you sure you want to permanently delete this role? This action cannot be undone.`,
      confirmLabel: 'Delete Role',
      variant: 'danger',
      onConfirm: async () => {
        try {
          await roleService.deleteRole(companyId, roleId);
          setRoles((prev) => prev.filter((r) => r.id !== roleId && r.roleId !== roleId));
          setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
          showToast(`✓ Role "${role.name}" was permanently deleted.`);
        } catch (err) {
          console.error('Error deleting role:', err);
          showToast(err.message || 'Failed to delete role.', 'danger');
        }
      },
    });
  };

  // User Assignment Actions
  const handleOpenAssignUserModal = (targetRole = null) => {
    setEditingUserRole(null);
    setDefaultRoleForAssignment(targetRole ? (targetRole.id || targetRole.roleId) : (roles[0]?.id || roles[0]?.roleId));
    setIsAssignModalOpen(true);
  };

  const handleOpenChangeUserRoleModal = (user) => {
    setEditingUserRole(user);
    setDefaultRoleForAssignment(user.roleId);
    setIsAssignModalOpen(true);
  };

  const handleAssignUserSubmit = async ({ userId, roleId, status, userObject }) => {
    setIsAssignModalOpen(false);
    const targetRole = roles.find((r) => r.id === roleId || r.roleId === roleId);
    const roleName = targetRole ? targetRole.name : 'Custom Role';

    try {
      const payload = {
        name: userObject.name,
        email: userObject.email || '',
        userId: userObject.userId || userObject.id,
        employeeId: userObject.employeeId || '',
        roleId,
        roleName,
        department: userObject.department || 'General',
        status: status || 'Active',
      };

      const result = await roleService.assignUser(companyId, payload);

      // Sync user role in user management collection if applicable
      const targetUserId = userObject.id || userObject.userId;
      if (targetUserId) {
        userService.changeUserRole(companyId, targetUserId, { roleId, roleName }).catch(console.warn);
      }

      setUsers((prev) => {
        const existingIdx = prev.findIndex((u) => u.userId === targetUserId || (u.email && u.email === userObject.email));
        if (existingIdx !== -1) {
          const clone = [...prev];
          clone[existingIdx] = result;
          return clone;
        }
        return [result, ...prev];
      });

      // Also update companyUsers list in memory
      setCompanyUsers((prev) =>
        prev.map((u) => (u.id === targetUserId || u._id === targetUserId || u.userId === targetUserId)
          ? { ...u, roleId, roleName, status: status || u.status }
          : u
        )
      );

      // Refresh roles to update usersCount
      setRoles((prev) =>
        prev.map((r) => {
          const rId = r.id || r.roleId;
          const count = (rId === roleId) ? (r.usersCount || 0) + 1 : r.usersCount;
          return { ...r, usersCount: count };
        })
      );

      showToast(`✓ User ${userObject.name} assigned to "${roleName}" role.`);
    } catch (err) {
      console.error('Error assigning user:', err);
      showToast(err.message || 'Failed to assign user to role.', 'danger');
    }
  };

  const handleToggleUserStatus = (user) => {
    const isDeactivating = user.status === 'Active' || user.status === 'active';
    const newStatus = isDeactivating ? 'Inactive' : 'Active';

    setConfirmDialog({
      isOpen: true,
      title: isDeactivating ? `Deactivate User "${user.name}"?` : `Activate User "${user.name}"?`,
      description: isDeactivating
        ? `This user will no longer be permitted to log in or access permission-protected modules.`
        : `This user will regain access according to their assigned role "${user.roleName}".`,
      confirmLabel: isDeactivating ? 'Deactivate User' : 'Activate User',
      variant: isDeactivating ? 'warning' : 'primary',
      onConfirm: async () => {
        try {
          const updated = await roleService.assignUser(companyId, {
            ...user,
            status: newStatus,
          });
          setUsers((prev) =>
            prev.map((u) => (u.id === user.id || u.userId === user.id ? { ...u, status: newStatus } : u))
          );
          setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
          showToast(`✓ User ${user.name} is now ${newStatus}.`);
        } catch (err) {
          console.error('Error toggling user status:', err);
          showToast(err.message || 'Failed to update user status.', 'danger');
        }
      },
    });
  };

  const handleRemoveUserFromRole = (user) => {
    setConfirmDialog({
      isOpen: true,
      title: `Remove User Assignment?`,
      description: `Are you sure you want to remove "${user.name}" from the "${user.roleName}" role?`,
      confirmLabel: 'Remove Assignment',
      variant: 'danger',
      onConfirm: async () => {
        try {
          const userId = user.id || user.userId;
          await roleService.removeUser(companyId, userId);
          setUsers((prev) => prev.filter((u) => u.id !== userId && u.userId !== userId));
          setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
          showToast(`✓ Removed user assignment for ${user.name}.`);
        } catch (err) {
          console.error('Error removing user:', err);
          showToast(err.message || 'Failed to remove user assignment.', 'danger');
        }
      },
    });
  };

  // Card click filter handler
  const handleCardFilterClick = (filterType) => {
    setCardFilter(filterType);
    if (filterType === 'users') {
      handleTabChange('users');
    } else {
      handleTabChange('roles');
    }
  };

  const isUserPanel = location.pathname.startsWith('/user');
  return (
    <AdminLayout>
      <div className={styles.container}>
        {/* Breadcrumb Bar */}
        <div className={styles.topBar}>
          <div className={styles.breadcrumb}>
            <span onClick={() => navigate(isUserPanel ? '/user/dashboard' : '/admin/dashboard')} style={{ cursor: 'pointer' }}>
              Dashboard
            </span>
            <span className={styles.crumbDivider}>/</span>
            <span 
              onClick={handleBackToRoles}
              style={{ 
                cursor: (viewMode === 'permissions' || activeTab === 'users') ? 'pointer' : 'default',
                color: (viewMode === 'permissions' || activeTab === 'users') ? 'var(--primary-color, #2563eb)' : 'inherit',
                fontWeight: (viewMode === 'permissions' || activeTab === 'users') ? 500 : 600
              }}
            >
              Role & Permissions
            </span>
            {viewMode === 'permissions' ? (
              <>
                <span className={styles.crumbDivider}>/</span>
                <span className={styles.currentCrumb}>Permission Matrix</span>
              </>
            ) : activeTab === 'users' ? (
              <>
                <span className={styles.crumbDivider}>/</span>
                <span className={styles.currentCrumb}>Assigned Users</span>
              </>
            ) : (
              <>
                <span className={styles.crumbDivider}>/</span>
                <span className={styles.currentCrumb}>Role & Access</span>
              </>
            )}
          </div>
        </div>

        <div className={styles.rolesMainView}>
          {/* Page Header */}
          <header className={styles.header}>
            <div className={styles.headerTitleArea}>
              <h1 className={styles.title}>
                <ShieldCheck size={18} />
                <span>Role & Permissions</span>
              </h1>
              <p className={styles.description}>
                Configure system roles, fine-grained module permissions and user assignments for{' '}
                <strong>{activeCompany?.name || 'RR Security'}</strong>.
              </p>
            </div>

            <div className={styles.headerActions}>
              {viewMode !== 'permissions' && activeTab === 'users' ? (
                canEdit('roles_permissions') && (
                  <button
                    onClick={() => handleOpenAssignUserModal(null)}
                    className={styles.createBtn}
                  >
                    <Plus size={15} />
                    <span>Assign User</span>
                  </button>
                )
              ) : (
                canAdd('roles_permissions') && (
                  <button
                    onClick={handleOpenCreateRole}
                    className={styles.createBtn}
                  >
                    <Plus size={15} />
                    <span>Add New Role</span>
                  </button>
                )
              )}
            </div>
          </header>

          {/* Colorful Section Tabs */}
          <div className={styles.subTabs}>
            <button
              type="button"
              className={`${viewMode !== 'permissions' && activeTab === 'roles' ? styles.subTabActive : styles.subTab} ${styles.tabRed}`}
              onClick={() => {
                setViewMode('roles');
                handleTabChange('roles');
              }}
            >
              <Shield size={16} />
              <span>Role & Access</span>
            </button>
            <button
              type="button"
              className={`${viewMode !== 'permissions' && activeTab === 'users' ? styles.subTabActive : styles.subTab} ${styles.tabSlate}`}
              onClick={() => {
                setViewMode('roles');
                handleTabChange('users');
              }}
            >
              <Users size={16} />
              <span>Assigned Users</span>
            </button>
            <button
              type="button"
              className={`${viewMode === 'permissions' ? styles.subTabActive : styles.subTab} ${styles.tabPeach}`}
              onClick={() => handleOpenMatrix(selectedRoleForPermissions || roles[0])}
            >
              <KeyRound size={16} />
              <span>Permission Matrix</span>
            </button>
          </div>

          {/* Main Content: Roles Table, Assigned Users Table, or Permission Matrix */}
          {viewMode === 'permissions' ? (
            <div className={styles.matrixWrapper}>
              <PermissionMatrix
                role={selectedRoleForPermissions || roles.find((r) => (r.id || r.roleId) === roleIdParam) || roles[0]}
                roles={roles}
                initialSelectedRoleId={
                  selectedRoleForPermissions
                    ? (selectedRoleForPermissions.id || selectedRoleForPermissions.roleId)
                    : (roleIdParam || roles[0]?.id)
                }
                onSelectRole={(role) => handleOpenMatrix(role)}
                onSavePermissions={handleSavePermissions}
                onBack={handleBackToRoles}
              />
            </div>
          ) : activeTab === 'roles' ? (
            <RolesTable
              roles={roles}
              users={users}
              isLoading={loading}
              onViewRole={handleViewRole}
              onEditPermissions={handleEditPermissions}
              onEditRoleInfo={handleOpenEditRoleInfo}
              onDuplicateRole={handleOpenDuplicateRole}
              onViewUsers={() => handleTabChange('users')}
              onToggleStatus={handleToggleRoleStatus}
              onDeleteRole={handleDeleteRole}
              onAssignUsers={handleOpenAssignUserModal}
              onOpenCreateRole={handleOpenCreateRole}
            />
          ) : (
            <AssignedUsersTable
              users={users}
              roles={roles}
              isLoading={loading}
              onAssignUser={() => handleOpenAssignUserModal(null)}
              onChangeRole={handleOpenChangeUserRoleModal}
              onToggleStatus={handleToggleUserStatus}
              onRemoveUser={handleRemoveUserFromRole}
            />
          )}
        </div>

        {/* Modals & Drawers */}
        <RoleFormModal
          isOpen={isFormModalOpen}
          onClose={() => setIsFormModalOpen(false)}
          onSubmit={handleFormModalSubmit}
          initialRole={editingRole}
          isEditing={Boolean(editingRole && !isDuplicateRole)}
          isDuplicate={isDuplicateRole}
          existingRoles={roles}
        />

        <RoleDetailsDrawer
          isOpen={isDetailsDrawerOpen}
          role={selectedRoleForDetails}
          users={users}
          onClose={() => setIsDetailsDrawerOpen(false)}
          onEditPermissions={handleEditPermissions}
          onEditRoleInfo={handleOpenEditRoleInfo}
          onDeleteRole={(targetRole) => {
            setIsDetailsDrawerOpen(false);
            handleDeleteRole(targetRole);
          }}
          onAssignUser={(targetRole) => {
            setIsDetailsDrawerOpen(false);
            handleOpenAssignUserModal(targetRole);
          }}
          onChangeUserRole={(targetUser) => {
            setIsDetailsDrawerOpen(false);
            handleOpenChangeUserRoleModal(targetUser);
          }}
          onRemoveUserFromRole={handleRemoveUserFromRole}
        />

        <AssignUserModal
          isOpen={isAssignModalOpen}
          onClose={() => setIsAssignModalOpen(false)}
          onSubmit={handleAssignUserSubmit}
          roles={roles}
          user={editingUserRole}
          defaultRoleId={defaultRoleForAssignment}
          directoryUsers={directoryUserAccounts}
        />

        {/* Generic Confirmation Modal */}
        <ConfirmModal
          isOpen={confirmDialog.isOpen}
          title={confirmDialog.title}
          description={confirmDialog.description}
          confirmLabel={confirmDialog.confirmLabel}
          variant={confirmDialog.variant}
          onConfirm={confirmDialog.onConfirm}
          onCancel={() => setConfirmDialog((prev) => ({ ...prev, isOpen: false }))}
        />

        {/* Toast Feedback */}
        <Toast
          show={toast.show}
          message={toast.message}
          type={toast.type}
          onClose={() => setToast({ show: false, message: '', type: 'success' })}
        />
      </div>
    </AdminLayout>
  );
}

export default RolePermissions;

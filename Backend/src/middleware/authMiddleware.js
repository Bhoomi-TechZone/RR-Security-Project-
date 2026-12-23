
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import User from '../models/userModel.js';
import Company from '../models/companyModel.js';
import Employee from '../models/employeeModel.js';
import UserRole from '../models/userRoleModel.js';
import Client from '../models/clientModel.js';
import Role from '../models/roleModel.js';

// Route segment to standard permission module key mapping
const ROUTE_MODULE_MAP = {
  candidates: 'recruitment',
  recruitment: 'recruitment',
  onboarding: 'onboarding',
  clients: 'clients',
  invoices: 'clients',
  employees: 'employees',
  transfers: 'employees',
  'hr-requests': 'hr_management',
  greetings: 'hr_management',
  letters: 'letter_management',
  attendance: 'attendance',
  'biometric-attendance': 'attendance',
  corrections: 'attendance',
  shifts: 'shifts',
  payroll: 'payroll',
  separations: 'payroll',
  'income-tax': 'payroll',
  'payroll-setup': 'payroll_setup',
  'statutory-setup': 'statutory_setup',
  'advances-loans': 'advances_loans',
  loans: 'advances_loans',
  advances: 'advances_loans',
  reimbursements: 'reimbursements',
  overtime: 'overtime',
  leaves: 'leave',
  leave: 'leave',
  inventory: 'inventory',
  reports: 'reports',
  masters: 'masters',
  'work-locations': 'work_locations',
  'company-setup': 'company_setup',
  company: 'company_setup',
  companies: 'company_setup',
  preferences: 'preferences',
  templates: 'templates',
  'document-compliance': 'docs_compliance',
  compliance: 'docs_compliance',
  notifications: 'notifications',
  announcements: 'notifications',
  roles: 'roles_permissions',
  'roles-permissions': 'roles_permissions',
  'user-roles': 'user_management',
  'user-accounts': 'user_management',
  users: 'user_management'
};

/**
 * Protect routes - verify JWT token
 */
export const protect = async (req, res, next) => {
  let token;

  if (
    req.headers.authorization &&
    req.headers.authorization.startsWith('Bearer')
  ) {
    try {
      token = req.headers.authorization.split(' ')[1];

      let decoded = null;
      try {
        decoded = jwt.verify(
          token,
          process.env.JWT_SECRET || 'novaspark_hrms_super_secure_jwt_secret_key_2026'
        );
      } catch (jwtErr) {
        // Token might be expired or invalid - allow fallback lookup
        return res.status(401).json({
          success: false,
          message: 'Not authorized, invalid or expired token.'
        });
      }

      let user = null;
      if (decoded?.id) {
        user = await User.findById(decoded.id);
        if (user) {
          user = {
            ...user.toJSON(),
            role: user.role || 'admin',
            permissions: { '*': ['*'] }
          };
        } else {
          const emp = await Employee.findById(decoded.id);
          if (emp) {
            if (emp.enablePortalAccess === false || emp.enablePortalAccess === 'false') {
              return res.status(403).json({
                success: false,
                message: 'Your employee portal access has been disabled by the administrator.'
              });
            }
            user = {
              _id: emp._id,
              id: emp.employeeId || emp._id.toString(),
              name: emp.name,
              email: emp.email || `${emp.employeeId}@rrsecurity.internal`,
              adminEmail: emp.adminEmail,
              role: 'employee',
              employeeId: emp.employeeId,
              companyId: emp.companyId,
              status: emp.employeeStatus || emp.status || 'Active'
            };
          } else {
            const client = await Client.findById(decoded.id);
            if (client) {
              if (client.enablePortalAccess === false || client.enablePortalAccess === 'false') {
                return res.status(403).json({
                  success: false,
                  message: 'Your client portal access has been disabled by the administrator.'
                });
              }
              user = {
                _id: client._id,
                id: client.clientId || client._id.toString(),
                clientId: client.clientId,
                name: client.name,
                contactPerson: client.contactPerson || client.name,
                email: client.email || client.adminEmail,
                adminEmail: client.adminEmail,
                role: 'client',
                companyId: client.companyId,
                status: client.status || 'active'
              };
            } else {
              const uRole = await UserRole.findById(decoded.id);
              if (uRole) {
                const { roleName: resolvedRoleName, permissions: resolvedPermissions } =
                  await resolveUserRoleDetails(uRole);

                user = {
                  _id: uRole._id,
                  id: uRole._id.toString(),
                  userId: uRole.userId,
                  name: uRole.name,
                  email: uRole.email,
                  adminEmail: uRole.adminEmail,
                  role: 'user',
                  roleId: uRole.roleId,
                  roleName: resolvedRoleName,
                  permissions: resolvedPermissions,
                  companyId: uRole.companyId,
                  status: uRole.status || 'Active'
                };
              }
            }
          }
        }
      }
      if (!user && decoded?.email) {
        user = await User.findOne({ email: decoded.email.toLowerCase() });
        if (user) {
          user = {
            ...user.toJSON(),
            role: user.role || 'admin',
            permissions: { '*': ['*'] }
          };
        }
      }

      if (!user) {
        return res.status(401).json({
          success: false,
          message: 'The user belonging to this token no longer exists.'
        });
      }

      if (user.status && user.status.toLowerCase() !== 'active') {
        return res.status(403).json({
          success: false,
          message: 'Your account is inactive or suspended.'
        });
      }

      // Check if user's company workspace is deactivated (unless master RR Security admin)
      if (user.companyId && user.companyId !== 'RRS8392014SEC') {
        const isMaster = user.email && (
          user.email.toLowerCase() === 'rrsecurity@gmail.com' ||
          user.email.toLowerCase() === 'admin@rrsecurity.com'
        );
        if (!isMaster) {
          const comp = await Company.findOne({ companyId: user.companyId });
          if (comp && comp.status === 'Inactive') {
            return res.status(403).json({
              success: false,
              message: `Company workspace "${comp.name}" is currently deactivated. Access is suspended.`
            });
          }
        }
      }

      req.user = user;
      return next();
    } catch (error) {
      console.error('Authentication middleware error:', error);
      return res.status(401).json({
        success: false,
        message: 'Not authorized, invalid or expired token.'
      });
    }
  }

  if (!token) {
    return res.status(401).json({
      success: false,
      message: 'Not authorized, no token provided.'
    });
  }
};

/**
 * Resolve role name & live MongoDB permissions for a UserRole record.
 * Matches within the user's company first (prioritizing roleId/_id over name),
 * and returns empty permissions if the role does not exist or is Inactive.
 */
export const resolveUserRoleDetails = async (uRole) => {
  if (!uRole || (!uRole.roleId && !uRole.roleName)) {
    return { roleName: uRole?.roleName || 'Custom Role', permissions: {} };
  }

  let companyIds = [uRole.companyId].filter(Boolean);
  if (uRole.companyId) {
    try {
      const orComp = [{ companyId: uRole.companyId }, { name: uRole.companyId }];
      if (mongoose.Types.ObjectId.isValid(uRole.companyId)) {
        orComp.push({ _id: uRole.companyId });
      }
      const comps = await Company.find({ $or: orComp }).select('companyId name _id').lean();
      const idSet = new Set(companyIds);
      comps.forEach((c) => {
        if (c.companyId) idSet.add(c.companyId);
        if (c._id) idSet.add(c._id.toString());
        if (c.name) idSet.add(c.name);
      });
      companyIds = Array.from(idSet);
    } catch (_) { }
  }

  const companyQuery = companyIds.length > 0 ? { companyId: { $in: companyIds } } : {};
  let roleDoc = null;

  if (uRole.roleId) {
    const idConditions = [{ roleId: uRole.roleId }];
    if (mongoose.Types.ObjectId.isValid(uRole.roleId)) {
      idConditions.push({ _id: uRole.roleId });
    }
    roleDoc = await Role.findOne({ $and: [companyQuery, { $or: idConditions }] }).lean();
    if (!roleDoc) {
      roleDoc = await Role.findOne({ $or: idConditions }).lean();
    }
  }

  if (!roleDoc && uRole.roleName) {
    const escaped = String(uRole.roleName).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const nameRegex = new RegExp(`^${escaped}$`, 'i');
    roleDoc = await Role.findOne({ ...companyQuery, name: nameRegex }).lean();
    if (!roleDoc) {
      roleDoc = await Role.findOne({ name: nameRegex }).lean();
    }
  }

  if (!roleDoc || String(roleDoc.status || '').toLowerCase() === 'inactive') {
    return {
      roleName: roleDoc?.name || uRole.roleName || 'Custom Role',
      permissions: {}
    };
  }

  return {
    roleName: roleDoc.name || uRole.roleName || 'Custom Role',
    permissions:
      roleDoc.permissions && typeof roleDoc.permissions === 'object' ? roleDoc.permissions : {}
  };
};

const resolveUserModuleAction = (req, overrideModule = null) => {
  const url = `${req.baseUrl || ''}${req.path || ''}` || req.originalUrl || '';
  const cleanUrl = url.split('?')[0];
  const segments = cleanUrl.split('/').filter(Boolean);

  let targetModule = overrideModule;
  if (!targetModule) {
    for (const seg of segments) {
      const lower = seg.toLowerCase();
      if (ROUTE_MODULE_MAP[lower]) {
        targetModule = ROUTE_MODULE_MAP[lower];
        break;
      }
    }
  }

  let targetAction = 'view';
  const method = req.method.toUpperCase();
  const lowerUrl = cleanUrl.toLowerCase();

  if (method === 'GET') {
    if (lowerUrl.includes('/export') || lowerUrl.includes('/download')) {
      targetAction = 'export';
    } else {
      targetAction = 'view';
    }
  } else if (method === 'POST') {
    if (
      lowerUrl.includes('/approve') ||
      lowerUrl.includes('/reject') ||
      lowerUrl.includes('/review') ||
      lowerUrl.includes('/clearance') ||
      lowerUrl.includes('/finalize') ||
      lowerUrl.includes('/convert')
    ) {
      targetAction = 'approve';
    } else if (lowerUrl.includes('/issued') || lowerUrl.includes('/issue')) {
      targetAction = 'issue';
    } else if (lowerUrl.includes('/returns') || lowerUrl.includes('/return')) {
      targetAction = 'return';
    } else if (
      lowerUrl.includes('/payment') ||
      lowerUrl.includes('/pay') ||
      lowerUrl.includes('/send-credentials') ||
      lowerUrl.includes('/send-invite') ||
      lowerUrl.includes('/status') ||
      lowerUrl.includes('/assign') ||
      lowerUrl.includes('/change') ||
      lowerUrl.includes('/pdf') ||
      lowerUrl.includes('/rehire') ||
      lowerUrl.includes('/deductions/record')
    ) {
      targetAction = 'edit';
    } else {
      targetAction = 'add';
    }
  } else if (method === 'PUT' || method === 'PATCH') {
    if (
      lowerUrl.includes('/approve') ||
      lowerUrl.includes('/reject') ||
      lowerUrl.includes('/review') ||
      lowerUrl.includes('/authorize') ||
      lowerUrl.includes('/action')
    ) {
      targetAction = 'approve';
    } else {
      targetAction = 'edit';
    }
  } else if (method === 'DELETE') {
    targetAction = 'delete';
  }

  return { targetModule, targetAction };
};

const evaluateUserModulePermission = (req, res, next, overrideModule = null) => {
  const permissions = req.user.permissions || {};
  const { targetModule, targetAction } = resolveUserModuleAction(req, overrideModule);

  if (targetModule) {
    const legacyFallback = targetModule === 'clients' ? permissions.companies : undefined;
    const allowedActions = permissions[targetModule] || legacyFallback || [];
    if (Array.isArray(allowedActions) && (allowedActions.includes(targetAction) || allowedActions.includes('*'))) {
      return next();
    }
    return res.status(403).json({
      success: false,
      message: `Access denied. You do not have '${targetAction}' permission for '${targetModule}'.`
    });
  }

  return next();
};

/**
 * Enforce assigned module & action permissions strictly for role-based 'user' accounts,
 * while permitting admin, employee, and client portal roles through to route/controller checks.
 */
export const enforceUserPermissions = (moduleKey = null) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: 'Not authorized, please log in.'
      });
    }
    if (req.user.role === 'user') {
      return evaluateUserModulePermission(req, res, next, moduleKey);
    }
    return next();
  };
};

/**
 * Restrict access to specified roles or permissions
 */
export const authorizeRoles = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(403).json({
        success: false,
        message: 'Role (Guest) is not allowed to access this resource.'
      });
    }
    if (req.user.role === 'user' && roles.some((r) => ['admin', 'superadmin', 'hr', 'manager'].includes(r))) {
      return evaluateUserModulePermission(req, res, next);
    }
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: `Role (${req.user?.role || 'Guest'}) is not allowed to access this resource.`
      });
    }
    next();
  };
};

export const authorize = authorizeRoles;

/**
 * Restrict access to Admin or Permitted Role Users
 */
export const adminOnly = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({
      success: false,
      message: 'Not authorized, please log in.'
    });
  }

  // Super admin has full permissions across all modules
  if (req.user.role === 'admin') {
    return next();
  }

  // Role-based user dynamic permission evaluation
  if (req.user.role === 'user') {
    return evaluateUserModulePermission(req, res, next);
  }

  return res.status(403).json({
    success: false,
    message: `Role (${req.user?.role || 'Guest'}) is not allowed to access this resource.`
  });
};

/**
 * Explicit module + action permission check middleware
 */
export const checkPermission = (moduleKey, actionKey = 'view') => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Unauthorized' });
    }
    if (req.user.role === 'admin') {
      return next();
    }
    const permissions = req.user.permissions || {};
    const actions = permissions[moduleKey] || [];
    if (Array.isArray(actions) && (actions.includes(actionKey) || actions.includes('*'))) {
      return next();
    }
    return res.status(403).json({
      success: false,
      message: `Access denied. You do not have permission to ${actionKey} in ${moduleKey}.`
    });
  };
};

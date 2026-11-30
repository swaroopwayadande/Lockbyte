'use strict';

const ApiError = require('../utils/ApiError');

const ROLE_RANK = { VIEWER: 0, EMPLOYEE: 1, MANAGER: 2, ADMIN: 3 };

function requireRole(...roles) {
  return (req, _res, next) => {
    if (!req.user) return next(ApiError.unauthorized());
    if (!roles.includes(req.user.role)) return next(ApiError.forbidden('Insufficient role privileges'));
    next();
  };
}

function requireMinRole(role) {
  return (req, _res, next) => {
    if (!req.user) return next(ApiError.unauthorized());
    if ((ROLE_RANK[req.user.role] || 0) < (ROLE_RANK[role] || 99)) {
      return next(ApiError.forbidden('Insufficient role privileges'));
    }
    next();
  };
}

/** Resource-level check: owner or explicit permission within the same org. */
function canAccessFile(file, user, access = 'VIEWER') {
  if (!file || !user) return false;
  if (file.organizationId.toString() !== user.organizationId.toString()) return false;
  if (file.deletedAt) return false;
  if (file.ownerId.toString() === user._id.toString()) return true;
  const rank = { VIEWER: 1, EDITOR: 2 };
  const permission = file.permissions.find((p) => p.userId.toString() === user._id.toString());
  if (!permission) return false;
  return rank[permission.access] >= rank[access];
}

function isAdmin(user) {
  return user?.role === 'ADMIN';
}

module.exports = { requireRole, requireMinRole, canAccessFile, isAdmin, ROLE_RANK };

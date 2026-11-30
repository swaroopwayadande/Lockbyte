'use strict';

const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const { verifyAccess } = require('../services/auth/tokens');
const { User, Organization, OrganizationMembership } = require('../models');
const config = require('../config');

function extractToken(req) {
  const cookieToken = req.cookies?.[config.auth.sessionCookieName];
  if (cookieToken) return cookieToken;
  const header = req.headers.authorization;
  if (typeof header === 'string' && header.startsWith('Bearer ')) return header.slice(7).trim();
  return null;
}

const requireAuth = asyncHandler(async (req, _res, next) => {
  const token = extractToken(req);
  if (!token) throw ApiError.unauthorized('Authentication required');
  const payload = verifyAccess(token);
  const user = await User.findById(payload.sub);
  if (!user || user.status !== 'active') throw ApiError.unauthorized('Account is unavailable');
  const org = await Organization.findById(user.organizationId);
  if (!org || org.status !== 'active') throw ApiError.unauthorized('Organization is unavailable');
  // Enforce membership on the backend, never trust a frontend role check.
  const membership = await OrganizationMembership.findOne({
    userId: user._id, organizationId: org._id, status: 'active',
  });
  if (!membership) {
    const isOwner = org.ownerId.toString() === user._id.toString();
    if (!isOwner && org.type !== 'personal') throw ApiError.forbidden('You are not a member of this workspace');
    await OrganizationMembership.create({
      organizationId: org._id,
      userId: user._id,
      role: isOwner ? 'OWNER' : 'MEMBER',
    });
  }
  req.user = user;
  req.userId = user._id;
  req.organizationId = user.organizationId;
  req.sessionClaims = payload;
  next();
});

/** Allows access only when the requested user belongs to the caller's org. */
const requireSameOrganization = asyncHandler(async (req, _res, next) => {
  const targetId = req.params.userId || req.body?.userId;
  if (!targetId) return next();
  const { User: UserModel } = require('../models');
  const target = await UserModel.findById(targetId).select('_id organizationId');
  if (!target || target.organizationId.toString() !== req.organizationId.toString()) {
    throw ApiError.notFound('User not found');
  }
  next();
});

module.exports = { requireAuth, requireSameOrganization, extractToken };

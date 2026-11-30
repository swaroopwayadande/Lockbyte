'use strict';

const { Organization, User, OrganizationMembership, OrganizationInvitation } = require('../models');
const { parse } = require('../utils/validate');
const validators = require('../validators');
const { randomToken, hashToken } = require('../services/crypto');
const { pagination } = require('../utils/http');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const audit = require('../services/audit');

const get = asyncHandler(async (req, res) => {
  const organization = await Organization.findById(req.organizationId).select('name slug plan settings createdAt');
  if (!organization) throw ApiError.notFound('Organization not found');
  res.json({ success: true, data: { organization } });
});

const update = asyncHandler(async (req, res) => {
  const { name, allowEmployeeSharing, allowExternalLinks, maxStorageBytes } = req.body || {};
  const organization = await Organization.findById(req.organizationId);
  if (!organization) throw ApiError.notFound('Organization not found');
  if (typeof name === 'string' && name.trim().length >= 2) organization.name = name.trim().slice(0, 100);
  if (typeof allowEmployeeSharing === 'boolean') organization.settings.allowEmployeeSharing = allowEmployeeSharing;
  if (typeof allowExternalLinks === 'boolean') organization.settings.allowExternalLinks = allowExternalLinks;
  if (Number.isFinite(maxStorageBytes) && maxStorageBytes > 0) organization.settings.maxStorageBytes = maxStorageBytes;
  await organization.save();
  await audit.log(req, { action: 'ORGANIZATION_SETTINGS_UPDATED', resourceType: 'organization', resourceId: organization._id });
  res.json({ success: true, data: { organization } });
});

const members = asyncHandler(async (req, res) => {
  const { page, limit, skip } = pagination(req.query);
  const filter = { organizationId: req.organizationId };
  const [docs, total] = await Promise.all([
    OrganizationMembership.find(filter).sort({ joinedAt: 1 }).skip(skip).limit(limit)
      .populate('userId', 'name email status role lastLoginAt'),
    OrganizationMembership.countDocuments(filter),
  ]);
  res.json({
    success: true,
    data: {
      members: docs.map((m) => ({
        id: m._id, userId: m.userId?._id, name: m.userId?.name, email: m.userId?.email,
        userStatus: m.userId?.status, role: m.role, status: m.status, joinedAt: m.joinedAt,
        lastLoginAt: m.userId?.lastLoginAt,
      })),
      total, page, limit, pages: Math.ceil(total / limit),
    },
  });
});

const invitations = asyncHandler(async (req, res) => {
  const { page, limit, skip } = pagination(req.query);
  const filter = { organizationId: req.organizationId };
  const [docs, total] = await Promise.all([
    OrganizationInvitation.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).populate('invitedBy', 'name email'),
    OrganizationInvitation.countDocuments(filter),
  ]);
  const now = new Date();
  res.json({
    success: true,
    data: {
      invitations: docs.map((inv) => ({
        id: inv._id, email: inv.email, role: inv.role, createdAt: inv.createdAt,
        expiresAt: inv.expiresAt, acceptedAt: inv.acceptedAt, revokedAt: inv.revokedAt,
        invitedBy: inv.invitedBy?.name || null,
        status: inv.acceptedAt ? 'ACCEPTED' : inv.revokedAt ? 'REVOKED' : inv.expiresAt <= now ? 'EXPIRED' : 'PENDING',
      })),
      total, page, limit, pages: Math.ceil(total / limit),
    },
  });
});

const createInvitation = asyncHandler(async (req, res) => {
  const data = parse(validators.invitationCreate, req.body);
  const organization = await Organization.findById(req.organizationId);
  if (!organization || organization.status !== 'active') throw ApiError.forbidden('Workspace is unavailable');
  if (await User.exists({ email: data.email, organizationId: req.organizationId })) {
    throw ApiError.conflict('This user is already a member of the workspace');
  }
  const token = randomToken(32);
  const invitation = await OrganizationInvitation.create({
    organizationId: req.organizationId,
    email: data.email,
    role: data.role,
    tokenHash: hashToken(token),
    invitedBy: req.user._id,
    expiresAt: new Date(Date.now() + (data.expiresInHours || 168) * 3600000),
  });
  await audit.log(req, {
    organizationId: req.organizationId,
    action: 'INVITATION_CREATED',
    resourceType: 'invitation',
    resourceId: invitation._id,
    metadata: { email: invitation.email, role: invitation.role },
  });
  res.status(201).json({
    success: true,
    data: {
      invitation: { id: invitation._id, email: invitation.email, role: invitation.role, expiresAt: invitation.expiresAt },
      token,
      warning: 'Store this token safely. Only its hash is kept and it will not be shown again.',
    },
  });
});

const revokeInvitation = asyncHandler(async (req, res) => {
  const invitation = await OrganizationInvitation.findOne({
    _id: req.params.invitationId, organizationId: req.organizationId,
  });
  if (!invitation) throw ApiError.notFound('Invitation not found');
  if (invitation.revokedAt) throw ApiError.badRequest('Invitation is already revoked');
  invitation.revokedAt = new Date();
  invitation.revokedBy = req.user._id;
  await invitation.save();
  await audit.log(req, {
    organizationId: req.organizationId,
    action: 'INVITATION_REVOKED',
    resourceType: 'invitation',
    resourceId: invitation._id,
  });
  res.json({ success: true, data: {} });
});

module.exports = { get, update, members, invitations, createInvitation, revokeInvitation };

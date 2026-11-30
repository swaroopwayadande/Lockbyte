'use strict';

const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const mongoose = require('mongoose');
const config = require('../config');
const {
  User, Organization, OrganizationMembership, OrganizationInvitation,
} = require('../models');
const { parse } = require('../utils/validate');
const validators = require('../validators');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { clientIp, safeString } = require('../utils/http');
const audit = require('../services/audit');
const detection = require('../services/detection');
const deviceService = require('../services/device');
const mfaService = require('../services/auth/mfa');
const tokenService = require('../services/auth/tokens');
const { setSession, clearSession } = require('../services/auth/session');
const { randomToken, hashToken } = require('../services/crypto');

function slugify(value) {
  return value.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'org';
}

async function uniqueSlug(name) {
  const base = slugify(name);
  let slug = base;
  for (let i = 0; i < 5; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    if (!(await Organization.exists({ slug }))) return slug;
    slug = `${base}-${randomToken(3).toLowerCase()}`;
  }
  return `${base}-${crypto.randomBytes(4).toString('hex')}`;
}

async function issueSession(user, req, res) {
  const accessToken = tokenService.signAccess(user);
  const { token: refreshToken } = await tokenService.issueRefresh(user, req);
  setSession(res, accessToken, refreshToken);
  return { accessToken };
}

function lockThreshold(attempts) {
  if (attempts < 5) return 0;
  return Math.min(60 * 60 * 1000, 60 * 1000 * 2 ** (attempts - 5));
}

const register = asyncHandler(async (req, res) => {
  const data = parse(validators.register, req.body);
  if (await User.exists({ email: data.email })) throw ApiError.conflict('An account with this email already exists');

  const mode = data.mode || (data.organizationName ? 'organization' : 'personal');
  const organizationName = mode === 'personal'
    ? `${data.name}'s Personal`
    : data.organizationName;
  if (!organizationName) throw ApiError.badRequest('Organization name is required for an organization account');
  const slug = await uniqueSlug(organizationName);
  const ownerId = new mongoose.Types.ObjectId();
  const organization = await Organization.create({ name: organizationName, slug, ownerId, type: mode });
  const passwordHash = await bcrypt.hash(data.password, 12);
  const user = await User.create({
    _id: ownerId,
    name: data.name,
    email: data.email,
    passwordHash,
    organizationId: organization._id,
    role: 'ADMIN',
  });
  organization.ownerId = user._id;
  await organization.save();
  await OrganizationMembership.create({
    organizationId: organization._id, userId: user._id, role: 'OWNER',
  });
  await detection.seedRules(organization._id, user._id);

  const session = await issueSession(user, req, res);
  await audit.log(req, {
    organizationId: organization._id,
    userId: user._id,
    action: 'USER_REGISTERED',
    resourceType: 'organization',
    resourceId: organization._id,
    metadata: { organizationName, mode },
  });

  res.status(201).json({
    success: true,
    data: { user: user.toSafeObject(), organization: { id: organization._id, name: organization.name, slug: organization.slug, type: mode }, ...session },
  });
});

const login = asyncHandler(async (req, res) => {
  const data = parse(validators.login, req.body);
  const user = await User.findOne({ email: data.email }).select('+passwordHash');
  const failAudit = () => audit.log(req, {
    organizationId: user?.organizationId,
    userId: user?._id,
    userEmail: data.email,
    action: 'LOGIN_FAILED',
    result: 'failure',
    metadata: { reason: 'invalid_credentials' },
  });

  if (!user) {
    await failAudit();
    await detection.evaluate(null, { type: 'FAILED_LOGIN', subject: `${clientIp(req)}:${data.email}`, ip: clientIp(req) });
    throw ApiError.unauthorized('Invalid email or password');
  }

  if (user.lockedUntil && user.lockedUntil > new Date()) {
    await failAudit();
    throw ApiError.tooMany('Account is temporarily locked due to failed login attempts');
  }

  const valid = await bcrypt.compare(data.password, user.passwordHash);
  if (!valid) {
    user.failedLoginAttempts += 1;
    const delay = lockThreshold(user.failedLoginAttempts);
    if (delay) user.lockedUntil = new Date(Date.now() + delay);
    await user.save();
    await failAudit();
    await detection.evaluate(user.organizationId, {
      type: 'FAILED_LOGIN',
      subject: `${data.email}:${clientIp(req)}`,
      userId: user._id,
      userEmail: user.email,
      ip: clientIp(req),
    });
    if (delay) throw ApiError.tooMany('Account temporarily locked. Try again later.');
    throw ApiError.unauthorized('Invalid email or password');
  }

  if (user.mfaEnabled && !(data.mfaCode || data.recoveryCode)) {
    return res.status(202).json({ success: true, data: { mfaRequired: true } });
  }

  if (user.mfaEnabled) {
    const result = await mfaService.verifyChallenge(user._id, data.mfaCode || data.recoveryCode);
    if (!result) {
      await audit.log(req, { organizationId: user.organizationId, userId: user._id, action: 'MFA_LOGIN_FAILED', result: 'failure' });
      await detection.evaluate(user.organizationId, {
        type: 'MFA_FAILURE', subject: user._id, userId: user._id, userEmail: user.email, ip: clientIp(req),
      });
      throw ApiError.unauthorized('Invalid MFA code');
    }
  }

  user.failedLoginAttempts = 0;
  user.lockedUntil = null;
  user.lastLoginAt = new Date();
  user.lastLoginIp = clientIp(req);
  await user.save();

  const observed = await deviceService.observeLogin(user, req);
  if (observed.isNewDevice) {
    await detection.evaluate(user.organizationId, {
      type: 'NEW_DEVICE_LOGIN', subject: user._id, userId: user._id, userEmail: user.email, ip: clientIp(req),
      description: `A login from a new device (${safeString(req.headers['user-agent'], 80)}) was recorded.`,
    });
  }
  if (observed.isNewIp) {
    await detection.evaluate(user.organizationId, {
      type: 'NEW_IP_LOGIN', subject: user._id, userId: user._id, userEmail: user.email, ip: clientIp(req),
      description: `A login from a new IP address (${observed.ip}) was recorded.`,
    });
  }

  const session = await issueSession(user, req, res);
  await audit.log(req, { organizationId: user.organizationId, userId: user._id, action: 'LOGIN_SUCCESS', metadata: { mfa: user.mfaEnabled ? (data.recoveryCode ? 'recovery' : 'totp') : 'disabled' } });
  res.json({ success: true, data: { user: user.toSafeObject(), ...session } });
});

const refresh = asyncHandler(async (req, res) => {
  const raw = req.cookies?.[config.auth.refreshCookieName];
  if (!raw) throw ApiError.unauthorized('No refresh token');
  const result = await tokenService.rotateRefresh(raw, req);

  if (result.reused) {
    await audit.log(req, {
      organizationId: result.record.organizationId,
      userId: result.record.userId,
      action: 'REFRESH_TOKEN_REUSE',
      result: 'failure',
      metadata: { reason: 'revoked token replayed' },
    });
    await detection.evaluate(result.record.organizationId, {
      type: 'UNAUTHORIZED_ACCESS', subject: result.record.userId, userId: result.record.userId,
      description: 'A revoked refresh token was replayed. The token family was revoked.',
    });
    clearSession(res);
    throw ApiError.unauthorized('Refresh token reuse detected. Please sign in again.');
  }

  const accessToken = tokenService.signAccess(result.user);
  setSession(res, accessToken, result.token);
  res.json({ success: true, data: { accessToken, user: result.user.toSafeObject() } });
});

const logout = asyncHandler(async (req, res) => {
  const raw = req.cookies?.[config.auth.refreshCookieName];
  if (raw) {
    const record = await require('../models').RefreshToken.findOne({ tokenHash: hashToken(raw) });
    if (record) await tokenService.revokeFamily(record.familyId, 'LOGOUT');
  }
  if (req.user) await audit.log(req, { action: 'LOGOUT', userId: req.user._id });
  clearSession(res);
  res.json({ success: true, data: {} });
});

async function workspacesFor(user) {
  const memberships = await OrganizationMembership.find({ userId: user._id, status: 'active' })
    .populate('organizationId', 'name slug type plan')
    .sort({ createdAt: 1 });
  return memberships.filter((m) => m.organizationId).map((m) => ({
    id: m.organizationId._id.toString(),
    name: m.organizationId.name,
    slug: m.organizationId.slug,
    type: m.organizationId.type,
    role: m.role,
    active: m.organizationId._id.toString() === user.organizationId.toString(),
  }));
}

const me = asyncHandler(async (req, res) => {
  const orgDoc = await Organization.findById(req.organizationId).select('name slug plan settings type');
  const organization = orgDoc && {
    id: orgDoc._id.toString(), _id: orgDoc._id, name: orgDoc.name, slug: orgDoc.slug,
    plan: orgDoc.plan, settings: orgDoc.settings, type: orgDoc.type,
  };
  res.json({
    success: true,
    data: {
      user: req.user.toSafeObject(),
      organization,
      workspaces: await workspacesFor(req.user),
      security: {
        malwareScanningEnabled: config.malware.enabled,
        cacheFallback: require('../services/cache').usingFallback(),
      },
    },
  });
});

const csrf = asyncHandler(async (req, res) => {
  res.json({ success: true, data: { csrfToken: req.csrfToken || null } });
});

const setupMfa = asyncHandler(async (req, res) => {
  const setup = await mfaService.beginSetup(req.user);
  await audit.log(req, { action: 'MFA_SETUP_STARTED', userId: req.user._id });
  res.json({ success: true, data: setup });
});

const verifyMfaSetup = asyncHandler(async (req, res) => {
  const { code } = parse(validators.mfaVerify, req.body);
  const result = await mfaService.completeSetup(req.user, code);
  await audit.log(req, { action: 'MFA_ENABLED', userId: req.user._id });
  res.json({ success: true, data: result });
});

const regenerateRecovery = asyncHandler(async (req, res) => {
  const result = await mfaService.regenerateRecoveryCodes(req.user._id);
  await audit.log(req, { action: 'MFA_RECOVERY_CODES_REGENERATED', userId: req.user._id });
  res.json({ success: true, data: result });
});

const disableMfa = asyncHandler(async (req, res) => {
  const { password } = req.body || {};
  if (typeof password !== 'string') throw ApiError.badRequest('Password is required to disable MFA');
  const user = await User.findById(req.user._id).select('+passwordHash');
  if (!(await bcrypt.compare(password, user.passwordHash))) throw ApiError.unauthorized('Incorrect password');
  await mfaService.disable(req.user._id);
  await audit.log(req, { action: 'MFA_DISABLED', userId: req.user._id });
  res.json({ success: true, data: {} });
});

const changePassword = asyncHandler(async (req, res) => {
  const data = parse(validators.changePassword, req.body);
  const user = await User.findById(req.user._id).select('+passwordHash');
  if (!(await bcrypt.compare(data.currentPassword, user.passwordHash))) throw ApiError.unauthorized('Current password is incorrect');
  user.passwordHash = await bcrypt.hash(data.newPassword, 12);
  user.passwordChangedAt = new Date();
  await user.save();
  await tokenService.revokeAllForUser(user._id, 'PASSWORD_CHANGE');
  await audit.log(req, { action: 'PASSWORD_CHANGED', userId: user._id });
  res.json({ success: true, data: {} });
});

const switchWorkspace = asyncHandler(async (req, res) => {
  const data = parse(validators.workspaceSwitch, req.body);
  const membership = await OrganizationMembership.findOne({
    userId: req.user._id, organizationId: data.organizationId, status: 'active',
  });
  if (!membership) throw ApiError.forbidden('You are not a member of that workspace');
  const organization = await Organization.findById(data.organizationId);
  if (!organization || organization.status !== 'active') throw ApiError.forbidden('Workspace is unavailable');

  req.user.organizationId = organization._id;
  await req.user.save();
  await audit.log(req, {
    organizationId: organization._id,
    userId: req.user._id,
    action: 'WORKSPACE_SWITCHED',
    metadata: { workspace: organization.name },
  });
  const session = await issueSession(req.user, req, res);
  res.json({
    success: true,
    data: {
      user: req.user.toSafeObject(),
      organization: { id: organization._id, name: organization.name, slug: organization.slug, type: organization.type },
      workspaces: await workspacesFor(req.user),
      ...session,
    },
  });
});

/** Accept an admin-generated invitation, creating a personal account if needed. */
const acceptInvitation = asyncHandler(async (req, res) => {
  const token = req.params.token;
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{20,100}$/.test(token)) throw ApiError.notFound('Invitation not found');
  const invitation = await OrganizationInvitation.findOne({ tokenHash: hashToken(token) });
  if (!invitation) throw ApiError.notFound('Invitation not found');
  if (invitation.revokedAt) throw ApiError.forbidden('This invitation was revoked');
  if (invitation.acceptedAt) throw ApiError.conflict('This invitation has already been used');
  if (invitation.expiresAt <= new Date()) throw ApiError.forbidden('This invitation has expired');
  if (invitation.attempts >= 5) throw ApiError.tooMany('Too many failed attempts. Ask an administrator for a new invitation.');

  const data = parse(validators.invitationAccept, req.body || {});
  let user = await User.findOne({ email: invitation.email }).select('+passwordHash');
  if (user) {
    if (req.user && req.user._id.toString() !== user._id.toString()) {
      throw ApiError.forbidden('Sign in with the invited email address to accept this invitation');
    }
    if (!data.password || !(await bcrypt.compare(data.password, user.passwordHash))) {
      invitation.attempts += 1;
      await invitation.save();
      throw ApiError.unauthorized('Incorrect password for the invited account');
    }
  } else {
    if (!data.name || !data.password) throw ApiError.badRequest('Name and password are required to create your personal account');
    const slug = await uniqueSlug(`${data.name}'s Personal`);
    const ownerId = new mongoose.Types.ObjectId();
    const personal = await Organization.create({
      name: `${data.name}'s Personal`, slug, ownerId, type: 'personal',
    });
    user = await User.create({
      _id: ownerId,
      name: data.name,
      email: invitation.email,
      passwordHash: await bcrypt.hash(data.password, 12),
      organizationId: personal._id,
      role: 'ADMIN',
    });
    personal.ownerId = user._id;
    await personal.save();
    await OrganizationMembership.create({ organizationId: personal._id, userId: user._id, role: 'OWNER' });
    await detection.seedRules(personal._id, user._id);
  }

  let membership = await OrganizationMembership.findOne({ userId: user._id, organizationId: invitation.organizationId });
  if (membership?.status === 'suspended') throw ApiError.forbidden('Your membership is suspended');
  if (!membership) {
    membership = await OrganizationMembership.create({
      organizationId: invitation.organizationId,
      userId: user._id,
      role: invitation.role === 'ADMIN' ? 'ADMIN' : invitation.role === 'VIEWER' ? 'VIEWER' : 'MEMBER',
      invitedBy: invitation.invitedBy,
    });
  }
  invitation.acceptedAt = new Date();
  invitation.acceptedBy = user._id;
  await invitation.save();

  user.organizationId = invitation.organizationId;
  await user.save();
  await audit.log(req, {
    organizationId: invitation.organizationId,
    userId: user._id,
    action: 'INVITATION_ACCEPTED',
    metadata: { role: membership.role },
  });
  const joinedOrganization = await Organization.findById(invitation.organizationId).select('name slug type plan');
  const session = await issueSession(user, req, res);
  res.json({
    success: true,
    data: {
      user: user.toSafeObject(),
      organization: {
        id: joinedOrganization._id.toString(),
        name: joinedOrganization.name,
        slug: joinedOrganization.slug,
        type: joinedOrganization.type,
        plan: joinedOrganization.plan,
      },
      workspaces: await workspacesFor(user),
      ...session,
    },
  });
});

module.exports = {
  register,
  login,
  refresh,
  logout,
  me,
  csrf,
  setupMfa,
  verifyMfaSetup,
  regenerateRecovery,
  disableMfa,
  changePassword,
  switchWorkspace,
  acceptInvitation,
};

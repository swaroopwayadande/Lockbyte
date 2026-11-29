'use strict';

const jwt = require('jsonwebtoken');
const config = require('../../config');
const { RefreshToken } = require('../../models');
const { randomToken, hashToken } = require('../crypto');
const ApiError = require('../../utils/ApiError');
const { clientIp, userAgent } = require('../../utils/http');

function msFromTtl(ttl) {
  const match = /^(\d+)([smhd])$/.exec(ttl);
  if (!match) throw ApiError.internal('Invalid refresh TTL configuration');
  const value = Number(match[1]);
  return value * { s: 1000, m: 60000, h: 3600000, d: 86400000 }[match[2]];
}

function signAccess(user) {
  if (!config.auth.accessSecret || config.auth.accessSecret.length < 32) {
    throw ApiError.internal('JWT_ACCESS_SECRET must be at least 32 characters');
  }
  return jwt.sign(
    { sub: user._id.toString(), org: user.organizationId.toString(), role: user.role, type: 'access' },
    config.auth.accessSecret,
    {
      expiresIn: config.auth.accessTtl,
      issuer: config.auth.issuer,
      audience: config.auth.audience,
      jwtid: randomToken(8),
    }
  );
}

function verifyAccess(token) {
  try {
    const payload = jwt.verify(token, config.auth.accessSecret, {
      issuer: config.auth.issuer,
      audience: config.auth.audience,
    });
    if (payload.type !== 'access' || !payload.sub || !payload.org) throw new Error('Invalid token type');
    return payload;
  } catch (error) {
    throw ApiError.unauthorized(error.name === 'TokenExpiredError' ? 'Session expired' : 'Invalid session');
  }
}

async function issueRefresh(user, req, familyId) {
  const raw = randomToken(32);
  const family = familyId || randomToken(16);
  await RefreshToken.create({
    userId: user._id,
    organizationId: user.organizationId,
    tokenHash: hashToken(raw),
    familyId: family,
    generation: familyId ? 2 : 1,
    expiresAt: new Date(Date.now() + msFromTtl(config.auth.refreshTtl)),
    ip: req ? clientIp(req) : '',
    userAgent: req ? userAgent(req) : '',
  });
  return { token: raw, familyId: family };
}

/**
 * Rotate a refresh token. Detects reuse of an already-consumed token and
 * revokes the entire token family.
 */
async function rotateRefresh(rawToken, req) {
  const tokenHash = hashToken(rawToken);
  const record = await RefreshToken.findOne({ tokenHash }).select('+tokenHash');
  if (!record) throw ApiError.unauthorized('Invalid refresh token');
  if (record.revokedAt) {
    await RefreshToken.updateMany({ familyId: record.familyId, revokedAt: null }, { revokedAt: new Date(), revokedReason: 'FAMILY_REUSE_DETECTED' });
    return { reused: true, record };
  }
  if (record.expiresAt <= new Date()) throw ApiError.unauthorized('Refresh token expired');

  const user = await require('../../models').User.findById(record.userId).select('+passwordHash');
  if (!user || user.status !== 'active') throw ApiError.unauthorized('Account unavailable');

  const next = await issueRefresh(user, req, record.familyId);
  record.revokedAt = new Date();
  record.revokedReason = 'ROTATED';
  record.replacedByHash = hashToken(next.token);
  await record.save();
  return { reused: false, user, ...next };
}

async function revokeFamily(familyId, reason = 'LOGOUT') {
  if (!familyId) return;
  await RefreshToken.updateMany({ familyId, revokedAt: null }, { revokedAt: new Date(), revokedReason: reason });
}

async function revokeAllForUser(userId, reason = 'SECURITY') {
  await RefreshToken.updateMany({ userId, revokedAt: null }, { revokedAt: new Date(), revokedReason: reason });
}

function cookieOptions(maxAgeMs, { path = '/' } = {}) {
  return {
    httpOnly: true,
    secure: config.auth.cookieSecure,
    sameSite: config.auth.cookieSameSite,
    domain: config.auth.cookieDomain,
    path,
    maxAge: maxAgeMs,
  };
}

module.exports = {
  signAccess,
  verifyAccess,
  issueRefresh,
  rotateRefresh,
  revokeFamily,
  revokeAllForUser,
  cookieOptions,
  msFromTtl,
};

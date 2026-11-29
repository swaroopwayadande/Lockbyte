'use strict';

const crypto = require('crypto');
const config = require('../../config');
const ApiError = require('../../utils/ApiError');

const ALGORITHM = 'aes-256-gcm';

function appKey() {
  const secret = config.auth.accessSecret;
  if (!secret || secret.length < 16) {
    throw ApiError.internal('Server authentication secret is not configured');
  }
  return crypto.createHash('sha256').update(secret).digest();
}

/** Encrypt a small secret (e.g. a TOTP seed) at rest. */
function encryptSecret(plaintext) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, appKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString('base64');
}

function decryptSecret(payload) {
  try {
    const raw = Buffer.from(payload, 'base64');
    const iv = raw.subarray(0, 12);
    const tag = raw.subarray(12, 28);
    const encrypted = raw.subarray(28);
    const decipher = crypto.createDecipheriv(ALGORITHM, appKey(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
  } catch {
    throw ApiError.internal('Unable to decrypt stored secret');
  }
}

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function randomToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('base64url');
}

function randomId(bytes = 16) {
  return crypto.randomBytes(bytes).toString('hex');
}

/** Constant-time comparison for passwords / tokens of equal-ish length. */
function safeEqual(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

module.exports = { encryptSecret, decryptSecret, hashToken, randomToken, randomId, safeEqual };

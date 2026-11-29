'use strict';

const crypto = require('crypto');
const mongoose = require('mongoose');
const ApiError = require('./ApiError');

function clientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  const raw = Array.isArray(forwarded) ? forwarded[0] : (forwarded || '').split(',')[0];
  const ip = (raw || req.socket?.remoteAddress || '').trim();
  return ip.startsWith('::ffff:') ? ip.slice(7) : ip;
}

function userAgent(req) {
  const ua = req.headers['user-agent'];
  return typeof ua === 'string' ? ua.slice(0, 500) : 'unknown';
}

function deviceId(req) {
  // Stable, non-secret fingerprint of the client UA + a salted hash of IP.
  // Used only for "new device" style alerts; never as an authentication factor.
  const ua = userAgent(req);
  const ip = clientIp(req);
  return crypto
    .createHash('sha256')
    .update(`${ua}|${ip}`)
    .digest('hex');
}

function toObjectId(value, field = 'id') {
  if (typeof value !== 'string' || !mongoose.isValidObjectId(value)) {
    throw ApiError.badRequest(`Invalid ${field}`);
  }
  return new mongoose.Types.ObjectId(value);
}

function pagination(query = {}) {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const rawLimit = Number.parseInt(query.limit, 10) || 25;
  const limit = Math.min(100, Math.max(1, rawLimit));
  return { page, limit, skip: (page - 1) * limit };
}

function safeString(value, maxLength = 200) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, maxLength);
}

module.exports = { clientIp, userAgent, deviceId, toObjectId, pagination, safeString };

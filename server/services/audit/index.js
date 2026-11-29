'use strict';

const { AuditLog } = require('../../models');
const logger = require('../../config/logger');
const { clientIp, userAgent, safeString } = require('../../utils/http');

function sanitizeMetadata(metadata = {}) {
  const out = {};
  for (const [key, value] of Object.entries(metadata)) {
    if (/password|secret|token|key|recovery|content|buffer/i.test(key)) continue;
    if (typeof value === 'string') out[key] = safeString(value, 500);
    else if (typeof value === 'number' || typeof value === 'boolean' || value === null) out[key] = value;
    else out[key] = '[omitted]';
  }
  return out;
}

/**
 * Append an audit record. Never throws into the request path: a failed audit
 * write is logged loudly but must not corrupt the primary operation's result.
 */
async function log(req, payload) {
  try {
    const user = req?.user;
    await AuditLog.create({
      organizationId: payload.organizationId || user?.organizationId || null,
      userId: payload.userId ?? user?._id ?? null,
      userEmail: payload.userEmail ?? user?.email ?? '',
      action: safeString(payload.action, 100),
      resourceType: payload.resourceType ? safeString(payload.resourceType, 50) : null,
      resourceId: payload.resourceId ? String(payload.resourceId).slice(0, 100) : null,
      result: payload.result || 'success',
      ip: payload.ip ?? (req ? clientIp(req) : ''),
      userAgent: payload.userAgent ?? (req ? userAgent(req) : ''),
      metadata: sanitizeMetadata(payload.metadata),
      happenedAt: payload.happenedAt || new Date(),
    });
  } catch (error) {
    logger.error('Audit log write failed', { action: payload.action, reason: error.message });
  }
}

module.exports = { log, sanitizeMetadata };

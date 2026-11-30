'use strict';

const config = require('../../config');
const { DetectionRule, SecurityEvent } = require('../../models');
const cache = require('../cache');
const notification = require('../notification');
const logger = require('../../config/logger');

const RULE_DEFAULTS = [
  ['FAILED_LOGIN', config.detection.failedLogin.count, config.detection.failedLogin.windowMs, 'HIGH'],
  ['MFA_FAILURE', config.detection.mfaFailure.count, config.detection.mfaFailure.windowMs, 'HIGH'],
  ['EXCESSIVE_DOWNLOAD', config.detection.download.count, config.detection.download.windowMs, 'HIGH'],
  ['UNAUTHORIZED_ACCESS', config.detection.unauthorized.count, config.detection.unauthorized.windowMs, 'MEDIUM'],
  ['MASS_DELETE', config.detection.delete.count, config.detection.delete.windowMs, 'CRITICAL'],
  ['NEW_DEVICE_LOGIN', 1, config.detection.failedLogin.windowMs, 'MEDIUM'],
  ['NEW_IP_LOGIN', 1, config.detection.failedLogin.windowMs, 'MEDIUM'],
  ['PRIVILEGE_CHANGE', 1, config.detection.failedLogin.windowMs, 'HIGH'],
  ['MALWARE_DETECTED', 1, config.detection.failedLogin.windowMs, 'CRITICAL'],
  ['PROCESS_EXECUTION', 1, config.detection.failedLogin.windowMs, 'HIGH'],
  ['EXPIRED_LINK_ACCESS', 3, config.detection.failedLogin.windowMs, 'MEDIUM'],
];

const EVENT_COPY = {
  FAILED_LOGIN: ['Repeated failed login attempts', 'Multiple failed login attempts were recorded for the same account within a short window.'],
  MFA_FAILURE: ['Repeated MFA failures', 'Several MFA verification attempts failed in a short window.'],
  EXCESSIVE_DOWNLOAD: ['Unusual download volume', 'A user downloaded an unusually large number of files in a short window.'],
  UNAUTHORIZED_ACCESS: ['Repeated unauthorized access attempts', 'A principal repeatedly attempted to access resources they are not authorized to use.'],
  MASS_DELETE: ['Mass file deletion detected', 'A large number of files were deleted within a short window.'],
  NEW_DEVICE_LOGIN: ['Login from a new device', 'A successful login originated from a device not previously seen for this account.'],
  NEW_IP_LOGIN: ['Login from a new IP address', 'A successful login originated from an IP address not previously seen for this account.'],
  PRIVILEGE_CHANGE: ['Privilege change', 'A user role or privileged setting was changed.'],
  MALWARE_DETECTED: ['Malware detected in upload', 'The malware scanner found a signature in an uploaded file.'],
  PROCESS_EXECUTION: ['Suspicious process execution', 'The host process monitor recorded a process associated with Lockbyte services or storage.'],
  EXPIRED_LINK_ACCESS: ['Repeated expired link access', 'A share link was repeatedly accessed after expiration.'],
};

async function seedRules(organizationId, createdBy) {
  const ops = RULE_DEFAULTS.map(([type, threshold, windowMs, severity]) => ({
    updateOne: {
      filter: { organizationId, type },
      update: { $setOnInsert: { organizationId, type, threshold, windowMs, severity, enabled: true, createdBy } },
      upsert: true,
    },
  }));
  await DetectionRule.bulkWrite(ops);
}

/**
 * Rule-based evaluation. These are deterministic thresholds, not behavioural
 * or machine-learning detection, and are labelled as such throughout the UI.
 */
async function evaluate(organizationId, event) {
  try {
    const { type } = event;
    const rule = await DetectionRule.findOne({ organizationId, type, enabled: true });
    if (!rule) return null;

    const subject = String(event.subject || event.userId || event.ip || 'global').slice(0, 120);
    const counterKey = `lockbyte:detect:${organizationId}:${type}:${subject}`;
    const firedKey = `lockbyte:detect:fired:${organizationId}:${type}:${subject}`;
    const count = await cache.increment(counterKey, rule.windowMs);
    if (count < rule.threshold) return null;
    if (await cache.get(firedKey)) return null;

    await cache.set(firedKey, '1', rule.windowMs);
    const [title, description] = EVENT_COPY[type] || [type, 'A security rule was triggered.'];
    const securityEvent = await SecurityEvent.create({
      organizationId,
      type,
      severity: event.severity || rule.severity,
      title,
      description: event.description || description,
      userId: event.userId || null,
      userEmail: event.userEmail || '',
      ip: event.ip || '',
      resourceType: event.resourceType || null,
      resourceId: event.resourceId ? String(event.resourceId) : null,
      metadata: event.metadata || { count },
      occurredAt: new Date(),
    });

    await notification.createForAdmins(organizationId, {
      type: 'SECURITY_ALERT',
      title: `${rule.severity}: ${title}`,
      message: description,
      data: { securityEventId: securityEvent._id.toString(), severity: rule.severity },
    });
    return securityEvent;
  } catch (error) {
    logger.error('Detection evaluation failed', { type: event.type, reason: error.message });
    return null;
  }
}

module.exports = { seedRules, evaluate, RULE_DEFAULTS };

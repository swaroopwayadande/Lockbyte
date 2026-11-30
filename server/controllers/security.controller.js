'use strict';

const { SecurityEvent, DetectionRule, AuditLog, ProcessExecutionEvent } = require('../models');
const monitor = require('../services/monitor');
const { parse } = require('../utils/validate');
const validators = require('../validators');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { pagination, toObjectId } = require('../utils/http');
const audit = require('../services/audit');
const notification = require('../services/notification');

const list = asyncHandler(async (req, res) => {
  const { page, limit, skip } = pagination(req.query);
  const filter = { organizationId: req.organizationId };
  if (req.query.severity) filter.severity = req.query.severity;
  if (req.query.status) filter.status = req.query.status;
  if (req.query.type) filter.type = String(req.query.type).slice(0, 80);
  const [events, total] = await Promise.all([
    SecurityEvent.find(filter).sort({ occurredAt: -1 }).skip(skip).limit(limit),
    SecurityEvent.countDocuments(filter),
  ]);
  res.json({ success: true, data: { events, total, page, limit, pages: Math.ceil(total / limit) } });
});

const getById = asyncHandler(async (req, res) => {
  const event = await SecurityEvent.findOne({ _id: toObjectId(req.params.eventId, 'eventId'), organizationId: req.organizationId });
  if (!event) throw ApiError.notFound('Security event not found');
  res.json({ success: true, data: { event } });
});

const update = asyncHandler(async (req, res) => {
  const data = parse(validators.securityUpdate, req.body);
  const event = await SecurityEvent.findOne({ _id: toObjectId(req.params.eventId, 'eventId'), organizationId: req.organizationId });
  if (!event) throw ApiError.notFound('Security event not found');
  event.status = data.status;
  if (data.notes) event.resolutionNotes = String(data.notes).slice(0, 2000);
  if (data.status === 'RESOLVED') {
    event.resolvedBy = req.user._id;
    event.resolvedAt = new Date();
  } else {
    event.resolvedBy = null;
    event.resolvedAt = null;
  }
  await event.save();
  await audit.log(req, { action: 'SECURITY_EVENT_UPDATED', resourceType: 'security_event', resourceId: event._id, metadata: { status: data.status } });
  res.json({ success: true, data: { event } });
});

const stats = asyncHandler(async (req, res) => {
  const org = req.organizationId;
  const since = new Date(Date.now() - 30 * 86400000);
  const [total, critical, bySeverity, failedLogins, malware, recent, topUsers, timeline] = await Promise.all([
    SecurityEvent.countDocuments({ organizationId: org }),
    SecurityEvent.countDocuments({ organizationId: org, severity: 'CRITICAL' }),
    SecurityEvent.aggregate([{ $match: { organizationId: org } }, { $group: { _id: '$severity', count: { $sum: 1 } } }]),
    SecurityEvent.countDocuments({ organizationId: org, type: 'FAILED_LOGIN', occurredAt: { $gte: since } }),
    SecurityEvent.countDocuments({ organizationId: org, type: 'MALWARE_DETECTED' }),
    SecurityEvent.find({ organizationId: org }).sort({ occurredAt: -1 }).limit(8),
    AuditLog.aggregate([
      { $match: { organizationId: org, happenedAt: { $gte: since }, userId: { $ne: null } } },
      { $group: { _id: '$userId', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 6 },
      { $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'user' } },
      { $project: { count: 1, name: { $arrayElemAt: ['$user.name', 0] }, email: { $arrayElemAt: ['$user.email', 0] } } },
    ]),
    SecurityEvent.aggregate([
      { $match: { organizationId: org, occurredAt: { $gte: new Date(Date.now() - 14 * 86400000) } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$occurredAt' } }, count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]),
  ]);
  const severity = { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0, INFO: 0 };
  bySeverity.forEach((row) => { severity[row._id] = row.count; });
  const [monitoring, processEventCount] = await Promise.all([
    monitor.health(),
    ProcessExecutionEvent.countDocuments({ organizationId: org, severity: { $in: ['HIGH', 'CRITICAL'] } }),
  ]);
  res.json({
    success: true,
    data: {
      total,
      critical,
      failedLogins,
      malwareDetections: malware,
      suspiciousActivities: total - failedLogins,
      severity,
      recent,
      topUsers,
      monitoring: {
        available: monitoring.available,
        healthy: monitoring.healthy,
        collector: monitoring.collector || null,
        error: monitoring.error || null,
      },
      processAlerts: processEventCount,
      timeline: timeline.map((t) => ({ date: t._id, count: t.count })),
    },
  });
});

const rules = asyncHandler(async (req, res) => {
  const docs = await DetectionRule.find({ organizationId: req.organizationId }).sort({ type: 1 });
  res.json({ success: true, data: { rules: docs } });
});

const updateRule = asyncHandler(async (req, res) => {
  const data = parse(validators.detectionRuleUpdate, req.body);
  const rule = await DetectionRule.findOne({ _id: toObjectId(req.params.ruleId, 'ruleId'), organizationId: req.organizationId });
  if (!rule) throw ApiError.notFound('Detection rule not found');
  Object.assign(rule, data);
  await rule.save();
  await audit.log(req, { action: 'DETECTION_RULE_UPDATED', resourceType: 'detection_rule', resourceId: rule._id, metadata: data });
  res.json({ success: true, data: { rule } });
});

const acknowledge = asyncHandler(async (req, res) => {
  const event = await SecurityEvent.findOne({ _id: toObjectId(req.params.eventId, 'eventId'), organizationId: req.organizationId });
  if (!event) throw ApiError.notFound('Security event not found');
  if (event.status === 'OPEN') event.status = 'INVESTIGATING';
  await event.save();
  await notification.createForAdmins(req.organizationId, { type: 'SECURITY_UPDATE', title: 'Alert acknowledged', message: event.title, data: { eventId: event._id.toString() } });
  res.json({ success: true, data: { event } });
});

const monitorHealth = asyncHandler(async (_req, res) => {
  res.json({ success: true, data: await monitor.health() });
});

const monitorEvents = asyncHandler(async (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 50, 200);
  res.json({ success: true, data: { events: await monitor.events(limit) } });
});

const monitorAlerts = asyncHandler(async (req, res) => {
  const minSeverity = ['INFO', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].includes(req.query.severity)
    ? req.query.severity : undefined;
  res.json({ success: true, data: { alerts: await monitor.alerts(minSeverity) } });
});

const processEvents = asyncHandler(async (req, res) => {
  const { page, limit, skip } = pagination(req.query);
  const filter = { organizationId: req.organizationId };
  const [events, total] = await Promise.all([
    ProcessExecutionEvent.find(filter).sort({ timestamp: -1 }).skip(skip).limit(limit),
    ProcessExecutionEvent.countDocuments(filter),
  ]);
  res.json({ success: true, data: { events, total, page, limit, pages: Math.ceil(total / limit) } });
});

module.exports = {
  list, getById, update, stats, rules, updateRule, acknowledge,
  monitorHealth, monitorEvents, monitorAlerts, processEvents,
};

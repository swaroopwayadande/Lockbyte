'use strict';

const { AuditLog } = require('../models');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const { pagination, toObjectId, safeString } = require('../utils/http');

function buildFilter(req) {
  const filter = { organizationId: req.organizationId };
  if (req.query.userId) filter.userId = toObjectId(req.query.userId, 'userId');
  if (req.query.action) filter.action = safeString(req.query.action, 100);
  if (req.query.result === 'success' || req.query.result === 'failure') filter.result = req.query.result;
  if (req.query.severity) filter['metadata.severity'] = safeString(req.query.severity, 20);
  if (req.query.from || req.query.to) {
    filter.happenedAt = {};
    if (req.query.from) {
      const from = new Date(req.query.from);
      if (!Number.isNaN(from.getTime())) filter.happenedAt.$gte = from;
    }
    if (req.query.to) {
      const to = new Date(req.query.to);
      if (!Number.isNaN(to.getTime())) filter.happenedAt.$lte = to;
    }
  }
  return filter;
}

const list = asyncHandler(async (req, res) => {
  const { page, limit, skip } = pagination(req.query);
  const filter = buildFilter(req);
  const [logs, total] = await Promise.all([
    AuditLog.find(filter).sort({ happenedAt: -1 }).skip(skip).limit(limit).lean(),
    AuditLog.countDocuments(filter),
  ]);
  res.json({ success: true, data: { logs, total, page, limit, pages: Math.ceil(total / limit) } });
});

function csvCell(value) {
  const text = value == null ? '' : String(value);
  return `"${text.replace(/"/g, '""').replace(/[\r\n]/g, ' ')}"`;
}

const exportCsv = asyncHandler(async (req, res) => {
  const filter = buildFilter(req);
  const logs = await AuditLog.find(filter).sort({ happenedAt: -1 }).limit(5000).lean();
  const header = ['timestamp', 'user', 'action', 'resourceType', 'resourceId', 'result', 'ip', 'userAgent', 'metadata'];
  const rows = logs.map((log) => [
    log.happenedAt?.toISOString?.() || '',
    log.userEmail || log.userId || '',
    log.action,
    log.resourceType || '',
    log.resourceId || '',
    log.result,
    log.ip || '',
    log.userAgent || '',
    JSON.stringify(log.metadata || {}),
  ].map(csvCell).join(','));
  res.set({
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': 'attachment; filename="lockbyte-audit-log.csv"',
    'X-Content-Type-Options': 'nosniff',
  });
  res.send([header.join(','), ...rows].join('\n'));
});

module.exports = { list, exportCsv };

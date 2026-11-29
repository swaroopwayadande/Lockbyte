'use strict';

const config = require('../config');
const { User, File, ShareLink, AuditLog, SecurityEvent, MalwareScan } = require('../models');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const { pagination } = require('../utils/http');
const encryption = require('../services/encryption');

const overview = asyncHandler(async (req, res) => {
  const org = req.organizationId;
  const [users, files, storage, activeLinks, alerts, recentActivity, filesByStatus, malware] = await Promise.all([
    User.countDocuments({ organizationId: org }),
    File.countDocuments({ organizationId: org, deletedAt: null, status: 'CLEAN' }),
    File.aggregate([{ $match: { organizationId: org, deletedAt: null } }, { $group: { _id: null, bytes: { $sum: '$size' } } }]),
    ShareLink.countDocuments({ organizationId: org, revokedAt: null, expiresAt: { $gt: new Date() } }),
    SecurityEvent.countDocuments({ organizationId: org, status: { $ne: 'RESOLVED' } }),
    AuditLog.find({ organizationId: org }).sort({ happenedAt: -1 }).limit(10).lean(),
    File.aggregate([{ $match: { organizationId: org, deletedAt: null } }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
    MalwareScan.countDocuments({ organizationId: org, status: 'INFECTED' }),
  ]);
  res.json({
    success: true,
    data: {
      users,
      files,
      storageBytes: storage[0]?.bytes || 0,
      activeLinks,
      alerts,
      malwareDetections: malware,
      recentActivity,
      filesByStatus,
    },
  });
});

const organizationFiles = asyncHandler(async (req, res) => {
  const { page, limit, skip } = pagination(req.query);
  const filter = { organizationId: req.organizationId, deletedAt: null };
  if (req.query.status) filter.status = String(req.query.status).slice(0, 30);
  const [files, total] = await Promise.all([
    File.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).select('-encryption').populate('ownerId', 'name email'),
    File.countDocuments(filter),
  ]);
  res.json({ success: true, data: { files, total, page, limit, pages: Math.ceil(total / limit) } });
});

const links = asyncHandler(async (req, res) => {
  const { page, limit, skip } = pagination(req.query);
  const filter = { organizationId: req.organizationId };
  const [docs, total] = await Promise.all([
    ShareLink.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).populate('fileId', 'originalName'),
    ShareLink.countDocuments(filter),
  ]);
  const now = new Date();
  const links = docs.map((link) => ({
    id: link._id,
    fileName: link.fileId?.originalName || 'deleted file',
    expiresAt: link.expiresAt,
    downloadCount: link.downloadCount,
    maxDownloads: link.maxDownloads,
    createdAt: link.createdAt,
    revokedAt: link.revokedAt,
    hasPassword: Boolean(link.passwordHash),
    isActive: !link.revokedAt && link.expiresAt > now && (!link.maxDownloads || link.downloadCount < link.maxDownloads),
  }));
  res.json({ success: true, data: { links, total, page, limit, pages: Math.ceil(total / limit) } });
});

const revokeLink = asyncHandler(async (req, res) => {
  const link = await ShareLink.findOne({ _id: req.params.linkId, organizationId: req.organizationId });
  if (!link) throw require('../utils/ApiError').notFound('Share link not found');
  link.revokedAt = new Date();
  link.revokedBy = req.user._id;
  await link.save();
  await require('../services/audit').log(req, { action: 'ADMIN_SHARE_LINK_REVOKED', resourceType: 'share_link', resourceId: link._id });
  res.json({ success: true, data: {} });
});

const scans = asyncHandler(async (req, res) => {
  const { page, limit, skip } = pagination(req.query);
  const [docs, total] = await Promise.all([
    MalwareScan.find({ organizationId: req.organizationId }).sort({ createdAt: -1 }).skip(skip).limit(limit).populate('fileId', 'originalName'),
    MalwareScan.countDocuments({ organizationId: req.organizationId }),
  ]);
  res.json({ success: true, data: { scans: docs, total, page, limit, pages: Math.ceil(total / limit) } });
});

/**
 * Re-wrap every file DEK under the current KEK. Ciphertext is untouched.
 * Returns the number of files migrated and any files that could not be
 * migrated because their old key material is unavailable.
 */
const rotateKeys = asyncHandler(async (req, res) => {
  const files = await File.find({
    organizationId: req.organizationId,
    deletedAt: null,
    'encryption.keyVersion': { $ne: config.encryption.currentVersion },
  });
  let rotated = 0;
  const failed = [];
  for (const file of files) {
    // eslint-disable-next-line no-await-in-loop
    const original = file.encryption.toObject();
    try {
      const next = encryption.rewrapMetadata(original);
      file.encryption = next;
      // eslint-disable-next-line no-await-in-loop
      await file.save();
      rotated += 1;
    } catch {
      failed.push(file._id.toString());
    }
  }
  await require('../services/audit').log(req, {
    action: 'ENCRYPTION_KEYS_ROTATED',
    resourceType: 'encryption',
    metadata: { rotated, failed: failed.length },
  });
  if (failed.length) throw ApiError.internal(`${rotated} keys rotated; ${failed.length} failed because old key material is unavailable`);
  res.json({ success: true, data: { rotated, currentVersion: config.encryption.currentVersion } });
});

module.exports = { overview, organizationFiles, links, revokeLink, scans, rotateKeys };

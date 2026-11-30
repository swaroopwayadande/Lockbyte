'use strict';

const bcrypt = require('bcryptjs');
const nodeCrypto = require('crypto');
const fs = require('fs/promises');
const { createReadStream } = require('fs');
const path = require('path');
const config = require('../config');
const logger = require('../config/logger');
const { File, ShareLink, User, Organization } = require('../models');
const { parse } = require('../utils/validate');
const validators = require('../validators');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { pagination, toObjectId, clientIp, userAgent, safeString } = require('../utils/http');
const { canAccessFile } = require('../middleware/rbac');
const { randomToken, hashToken } = require('../services/crypto');
const { decryptFileToPath } = require('../services/encryption');
const storage = require('../services/storage');
const audit = require('../services/audit');
const detection = require('../services/detection');
const notification = require('../services/notification');

async function ownedFile(req, id) {
  const file = await File.findOne({ _id: toObjectId(id, 'fileId'), organizationId: req.organizationId, deletedAt: null });
  if (!file) throw ApiError.notFound('File not found');
  if (file.ownerId.toString() !== req.user._id.toString() && req.user.role !== 'ADMIN') {
    throw ApiError.forbidden('Only the file owner may manage its sharing');
  }
  return file;
}

function publicLink(link) {
  return {
    id: link._id,
    fileId: link.fileId,
    createdAt: link.createdAt,
    expiresAt: link.expiresAt,
    maxDownloads: link.maxDownloads,
    downloadCount: link.downloadCount,
    viewCount: link.viewCount,
    revokedAt: link.revokedAt,
    hasPassword: Boolean(link.passwordHash),
    lastAccessedAt: link.lastAccessedAt,
    isActive: !link.revokedAt && link.expiresAt > new Date() && (!link.maxDownloads || link.downloadCount < link.maxDownloads),
  };
}

const grantPermission = asyncHandler(async (req, res) => {
  const data = parse(validators.shareFile, req.body);
  const file = await ownedFile(req, req.params.fileId);
  if (file.status !== 'CLEAN' || file.storageArea !== 'files') throw ApiError.forbidden('This file cannot be shared until it passes malware scanning');
  const target = await User.findOne({ _id: toObjectId(data.userId, 'userId'), organizationId: req.organizationId, status: 'active' });
  if (!target) throw ApiError.notFound('User not found in your organization');
  const existing = file.permissions.find((p) => p.userId.toString() === target._id.toString());
  if (existing) existing.access = data.access;
  else file.permissions.push({ userId: target._id, access: data.access, grantedBy: req.user._id });

  if (!file.permissions.some((p) => p.userId.toString() === req.user._id.toString())) {
    file.permissions.push({ userId: req.user._id, access: 'EDITOR', grantedBy: req.user._id });
  }
  await file.save();
  await audit.log(req, { action: 'FILE_SHARED', resourceType: 'file', resourceId: file._id, metadata: { targetUserId: target._id, access: data.access } });
  await notification.create(req.organizationId, {
    userId: target._id, type: 'FILE_SHARED', title: 'A file was shared with you',
    message: `${req.user.name} shared "${safeString(file.originalName, 80)}" with you (${data.access.toLowerCase()}).`,
    data: { fileId: file._id.toString(), access: data.access },
  });
  res.json({ success: true, data: { file: { ...file.toObject(), encryption: undefined } } });
});

const updatePermission = asyncHandler(async (req, res) => {
  const data = parse(validators.shareFile, req.body);
  const file = await ownedFile(req, req.params.fileId);
  const permission = file.permissions.find((p) => p.userId.toString() === req.params.userId);
  if (!permission) throw ApiError.notFound('Permission not found');
  permission.access = data.access;
  permission.grantedBy = req.user._id;
  await file.save();
  await audit.log(req, { action: 'FILE_PERMISSION_CHANGED', resourceType: 'file', resourceId: file._id, metadata: { targetUserId: permission.userId, access: data.access } });
  await notification.create(req.organizationId, {
    userId: permission.userId, type: 'PERMISSION_CHANGED', title: 'Your file access changed',
    message: `Your access to "${safeString(file.originalName, 80)}" is now ${data.access.toLowerCase()}.`,
    data: { fileId: file._id.toString(), access: data.access },
  });
  res.json({ success: true, data: { file: { ...file.toObject(), encryption: undefined } } });
});

const revokePermission = asyncHandler(async (req, res) => {
  const file = await ownedFile(req, req.params.fileId);
  const permission = file.permissions.find((p) => p.userId.toString() === req.params.userId);
  if (!permission) throw ApiError.notFound('Permission not found');
  if (file.ownerId.toString() === permission.userId.toString()) throw ApiError.badRequest('Cannot revoke the owner access');
  file.permissions = file.permissions.filter((p) => p.userId.toString() !== permission.userId.toString());
  await file.save();
  await audit.log(req, { action: 'FILE_ACCESS_REVOKED', resourceType: 'file', resourceId: file._id, metadata: { targetUserId: permission.userId } });
  await notification.create(req.organizationId, {
    userId: permission.userId, type: 'FILE_ACCESS_REVOKED', title: 'File access revoked',
    message: `Your access to "${safeString(file.originalName, 80)}" was revoked.`,
    data: { fileId: file._id.toString() },
  });
  res.json({ success: true, data: {} });
});

const createLink = asyncHandler(async (req, res) => {
  const data = parse(validators.shareLinkCreate, req.body);
  const file = await ownedFile(req, req.params.fileId);
  if (file.status !== 'CLEAN' || file.storageArea !== 'files') throw ApiError.forbidden('This file cannot be shared until it passes malware scanning');
  const organization = await Organization.findById(req.organizationId);
  if (!organization.settings.allowExternalLinks) throw ApiError.forbidden('Share links are disabled for this organization');

  const token = randomToken(32);
  const link = await ShareLink.create({
    organizationId: req.organizationId,
    fileId: file._id,
    createdBy: req.user._id,
    tokenHash: hashToken(token),
    passwordHash: data.password ? await bcrypt.hash(data.password, 10) : null,
    expiresAt: new Date(Date.now() + data.expiresInHours * 3600000),
    maxDownloads: data.maxDownloads || null,
  });
  await audit.log(req, { action: 'SHARE_LINK_CREATED', resourceType: 'share_link', resourceId: link._id, metadata: { fileId: file._id, expiresAt: link.expiresAt } });
  res.status(201).json({ success: true, data: { link: publicLink(link), token } });
});

const listLinks = asyncHandler(async (req, res) => {
  const { page, limit, skip } = pagination(req.query);
  const filter = { organizationId: req.organizationId };
  if (req.user.role !== 'ADMIN') filter.createdBy = req.user._id;
  const [links, total] = await Promise.all([
    ShareLink.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).populate('fileId', 'originalName size mimeType'),
    ShareLink.countDocuments(filter),
  ]);
  res.json({ success: true, data: { links: links.map(publicLink).map((l, i) => ({ ...l, fileName: links[i].fileId?.originalName || 'deleted' })), total, page, limit, pages: Math.ceil(total / limit) } });
});

const revokeLink = asyncHandler(async (req, res) => {
  const link = await ShareLink.findOne({ _id: toObjectId(req.params.linkId, 'linkId'), organizationId: req.organizationId });
  if (!link) throw ApiError.notFound('Share link not found');
  if (link.createdBy.toString() !== req.user._id.toString() && req.user.role !== 'ADMIN') throw ApiError.forbidden('Not your share link');
  link.revokedAt = new Date();
  link.revokedBy = req.user._id;
  await link.save();
  await audit.log(req, { action: 'SHARE_LINK_REVOKED', resourceType: 'share_link', resourceId: link._id });
  res.json({ success: true, data: {} });
});

async function resolveLink(token) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{20,100}$/.test(token)) throw ApiError.notFound('Invalid share link');
  const link = await ShareLink.findOne({ tokenHash: hashToken(token) }).populate('fileId');
  if (!link) throw ApiError.notFound('Share link not found');
  return link;
}

function linkState(link) {
  if (link.revokedAt) return 'REVOKED';
  if (link.expiresAt <= new Date()) return 'EXPIRED';
  if (link.maxDownloads && link.downloadCount >= link.maxDownloads) return 'LIMIT_REACHED';
  return 'ACTIVE';
}

const linkMetadata = asyncHandler(async (req, res) => {
  const link = await resolveLink(req.params.token);
  const state = linkState(link);
  if (state === 'EXPIRED' || state === 'LIMIT_REACHED') {
    await detection.evaluate(link.organizationId, {
      type: 'EXPIRED_LINK_ACCESS', subject: link._id, ip: clientIp(req),
      resourceType: 'share_link', resourceId: link._id,
    });
  }
  link.accessLog.push({ at: new Date(), ip: clientIp(req), userAgent: userAgent(req), outcome: state === 'ACTIVE' ? 'VIEWED' : state === 'EXPIRED' ? 'DENIED_EXPIRED' : state === 'LIMIT_REACHED' ? 'DENIED_LIMIT' : 'DENIED_REVOKED' });
  link.viewCount += 1;
  link.lastAccessedAt = new Date();
  await link.save();
  const file = link.fileId;
  res.json({
    success: true,
    data: {
      state,
      requiresPassword: Boolean(link.passwordHash),
      file: file && !file.deletedAt ? { name: file.originalName, size: file.size, mimeType: file.mimeType, extension: file.extension } : null,
      expiresAt: link.expiresAt,
    },
  });
});

const linkDownload = asyncHandler(async (req, res) => {
  const data = parse(validators.linkAccess, req.body);
  const link = await resolveLink(req.params.token);
  const state = linkState(link);
  if (state !== 'ACTIVE') throw ApiError.forbidden(`Share link is ${state.toLowerCase()}`);

  if (link.passwordHash) {
    if (!data.password || !(await bcrypt.compare(data.password, link.passwordHash))) {
      link.accessLog.push({ at: new Date(), ip: clientIp(req), userAgent: userAgent(req), outcome: 'DENIED_PASSWORD' });
      await link.save();
      throw ApiError.unauthorized('Incorrect share link password');
    }
  }
  const file = await File.findOne({ _id: link.fileId, organizationId: link.organizationId, deletedAt: null });
  if (!file || file.status !== 'CLEAN' || file.storageArea !== 'files') throw ApiError.notFound('File is no longer available');

  const tempPath = path.join(config.storage.uploadTempDir, `share-${nodeCrypto.randomBytes(16).toString('hex')}.tmp`);
  try {
    await decryptFileToPath(
      storage.resolvePath('files', file.storageName),
      tempPath,
      file.encryption,
      file._id.toString()
    );
  } catch (error) {
    await fs.unlink(tempPath).catch(() => {});
    logger.error('Share download decryption failed', { reason: error.message });
    throw ApiError.internal('Unable to decrypt file');
  }
  link.downloadCount += 1;
  link.lastAccessedAt = new Date();
  link.accessLog.push({ at: new Date(), ip: clientIp(req), userAgent: userAgent(req), outcome: 'DOWNLOADED' });
  await link.save();
  file.downloadCount += 1;
  await file.save();
  await audit.log(req, {
    action: 'SHARE_LINK_DOWNLOAD', resourceType: 'share_link', resourceId: link._id,
    organizationId: link.organizationId, metadata: { fileId: file._id },
  });

  const safeName = file.originalName.replace(/[\r\n"]/g, '_');
  res.set({
    'Content-Type': 'application/octet-stream',
    'Content-Disposition': `attachment; filename="${safeName}"`,
    'Content-Length': String(file.size),
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, no-store',
  });
  const stream = createReadStream(tempPath);
  const cleanup = () => {
    stream.destroy();
    fs.unlink(tempPath).catch(() => {});
  };
  res.on('close', cleanup);
  stream.on('error', (error) => {
    logger.warn('Share download stream failed', { reason: error.message });
    if (!res.headersSent) res.status(500).json({ success: false, error: 'Unable to stream file' });
    else res.destroy(error);
  });
  stream.pipe(res);
});

module.exports = {
  grantPermission,
  updatePermission,
  revokePermission,
  createLink,
  listLinks,
  revokeLink,
  linkMetadata,
  linkDownload,
};

'use strict';

const mongoose = require('mongoose');
const multer = require('multer');
const config = require('../config');
const { File, Folder, MalwareScan, ShareLink } = require('../models');
const { parse } = require('../utils/validate');
const validators = require('../validators');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { pagination, toObjectId, safeString } = require('../utils/http');
const { canAccessFile } = require('../middleware/rbac');
const { validateFile } = require('../services/file/validation');
const encryption = require('../services/encryption');
const storage = require('../services/storage');
const malware = require('../services/malware');
const audit = require('../services/audit');
const detection = require('../services/detection');
const notification = require('../services/notification');
const logger = require('../config/logger');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.storage.maxFileSizeBytes, files: config.storage.maxFilesPerUpload, fields: 5 },
}).array('files', config.storage.maxFilesPerUpload);

function baseQuery(req, scope) {
  const filter = { organizationId: req.organizationId, deletedAt: null };
  if (scope === 'owned') filter.ownerId = req.user._id;
  else if (scope === 'shared') filter['permissions.userId'] = req.user._id;
  else if (req.user.role !== 'ADMIN') {
    filter.$or = [{ ownerId: req.user._id }, { 'permissions.userId': req.user._id }];
  }
  if (req.query.folderId) {
    filter.folderId = req.query.folderId === 'root' ? null : toObjectId(req.query.folderId, 'folderId');
  }
  if (req.query.search) {
    const escaped = safeString(req.query.search, 120).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.originalName = { $regex: escaped, $options: 'i' };
  }
  return filter;
}

async function findScopedFile(req, id, access = 'VIEWER') {
  const file = await File.findOne({ _id: toObjectId(id, 'fileId'), organizationId: req.organizationId, deletedAt: null });
  if (!file || !canAccessFile(file, req.user, access)) throw ApiError.notFound('File not found');
  return file;
}

const list = asyncHandler(async (req, res) => {
  const { page, limit, skip } = pagination(req.query);
  const scope = ['all', 'owned', 'shared'].includes(req.query.scope) ? req.query.scope : 'all';
  const filter = baseQuery(req, scope);
  const [files, total] = await Promise.all([
    File.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).select('-encryption'),
    File.countDocuments(filter),
  ]);
  res.json({ success: true, data: { files, total, page, limit, pages: Math.ceil(total / limit) } });
});

const getById = asyncHandler(async (req, res) => {
  const file = await findScopedFile(req, req.params.fileId);
  const permissions = await Promise.all(
    file.permissions.map(async (p) => {
      const u = await mongoose.model('User').findById(p.userId).select('name email');
      return u ? { userId: p.userId, name: u.name, email: u.email, access: p.access, grantedAt: p.grantedAt } : null;
    })
  );
  const links = await ShareLink.find({ fileId: file._id, revokedAt: null }).select('expiresAt maxDownloads downloadCount createdAt');
  res.json({
    success: true,
    data: {
      file: { ...file.toObject(), encryption: undefined },
      permissions: permissions.filter(Boolean),
      links,
      canEdit: canAccessFile(file, req.user, 'EDITOR'),
    },
  });
});

const uploadFiles = asyncHandler(async (req, res) => {
  if (!req.files?.length) throw ApiError.badRequest('No files were uploaded');
  await storage.ensureDirectories();
  const results = [];

  for (const uploaded of req.files) {
    // eslint-disable-next-line no-await-in-loop
    const validated = await validateFile(uploaded, req.user._id);
    const fileId = new mongoose.Types.ObjectId();
    const quarantineName = storage.generateStorageName();
    const finalName = storage.generateStorageName();
    const context = fileId.toString();
    const encrypted = encryption.encryptBuffer(uploaded.buffer, context);

    // Quarantine the encrypted file until scanning completes.
    // eslint-disable-next-line no-await-in-loop
    await storage.writeFile('quarantine', quarantineName, encrypted.ciphertext);
    const scan = await malware.scanBuffer(uploaded.buffer);

    if (scan.status === 'INFECTED' || (scan.status === 'ERROR' && config.isProduction)) {
      await storage.deleteFile('quarantine', quarantineName);
      // eslint-disable-next-line no-await-in-loop
      const record = await MalwareScan.create({
        organizationId: req.organizationId,
        fileId,
        uploadedBy: req.user._id,
        status: scan.status,
        signatureName: scan.signature,
        detail: scan.detail,
        scanDurationMs: scan.scanDurationMs,
        scannedAt: new Date(),
        quarantinedAt: new Date(),
      });
      if (scan.status === 'INFECTED') {
        // eslint-disable-next-line no-await-in-loop
        await detection.evaluate(req.organizationId, {
          type: 'MALWARE_DETECTED', subject: fileId, userId: req.user._id, userEmail: req.user.email,
          resourceType: 'file', resourceId: fileId,
          description: `Malware signature "${scan.signature}" was detected in "${validated.originalName}".`,
        });
        // eslint-disable-next-line no-await-in-loop
        await notification.create({
          organizationId: req.organizationId,
          userId: req.user._id,
          type: 'MALWARE_DETECTED',
          title: 'Malware detected in your upload',
          message: `"${validated.originalName}" was rejected because it matched ${scan.signature}.`,
          data: { fileName: validated.originalName },
        });
      }
      await audit.log(req, {
        action: 'FILE_UPLOAD_REJECTED', resourceType: 'file', resourceId: fileId,
        result: 'failure', metadata: { fileName: validated.originalName, scanStatus: scan.status },
      });
      results.push({ rejected: true, name: validated.originalName, reason: scan.status === 'INFECTED' ? `Malware detected: ${scan.signature}` : 'Malware scanner unavailable' });
      continue;
    }

    // eslint-disable-next-line no-await-in-loop
    const duplicate = await File.findOne({
      organizationId: req.organizationId, ownerId: req.user._id, sha256: validated.sha256,
      originalName: validated.originalName, deletedAt: null, status: 'CLEAN',
    }).select('-encryption');
    if (duplicate) {
      await storage.deleteFile('quarantine', quarantineName);
      results.push({ duplicate: true, file: duplicate });
      continue;
    }

    // eslint-disable-next-line no-await-in-loop
    const scanRecord = await MalwareScan.create({
      organizationId: req.organizationId,
      fileId,
      uploadedBy: req.user._id,
      status: scan.status,
      signatureName: scan.signature,
      detail: scan.detail,
      scanDurationMs: scan.scanDurationMs,
      scannedAt: scan.status === 'SKIPPED_DEV' ? null : new Date(),
    });

    const folderId = req.body.folderId && req.body.folderId !== 'root' ? toObjectId(req.body.folderId, 'folderId') : null;
    if (folderId) {
      // eslint-disable-next-line no-await-in-loop
      const folder = await Folder.findOne({ _id: folderId, organizationId: req.organizationId, ownerId: req.user._id });
      if (!folder) throw ApiError.notFound('Folder not found');
    }

    const file = await File.create({
      _id: fileId,
      organizationId: req.organizationId,
      ownerId: req.user._id,
      folderId,
      originalName: validated.originalName,
      storageName: finalName,
      size: validated.size,
      mimeType: validated.mimeType,
      extension: validated.extension,
      sha256: validated.sha256,
      status: 'CLEAN',
      encryption: encrypted.metadata,
      malwareScanId: scanRecord._id,
    });
    await storage.moveToFiles(quarantineName, finalName);
    await audit.log(req, {
      action: 'FILE_UPLOADED', resourceType: 'file', resourceId: file._id,
      metadata: { fileName: file.originalName, size: file.size, mimeType: file.mimeType, scanStatus: scan.status },
    });
    results.push({ file: { ...file.toObject(), encryption: undefined } });
  }

  res.status(201).json({
    success: true,
    data: {
      results,
      warning: !config.malware.enabled ? 'Development mode: uploads were not malware-scanned.' : null,
    },
  });
});

async function sendFile(req, res, inline) {
  const file = await findScopedFile(req, req.params.fileId);
  if (file.status !== 'CLEAN') throw ApiError.forbidden('This file is not available for download');
  let plaintext;
  try {
    plaintext = await encryption.decryptFile(storage.resolvePath('files', file.storageName), file.encryption, file._id.toString());
  } catch (error) {
    logger.error('Download decryption failed', { fileId: file._id, reason: error.message });
    throw ApiError.internal('Unable to decrypt file');
  }
  file.downloadCount += 1;
  await file.save();
  await audit.log(req, { action: inline ? 'FILE_VIEWED' : 'FILE_DOWNLOADED', resourceType: 'file', resourceId: file._id });
  await detection.evaluate(req.organizationId, {
    type: 'EXCESSIVE_DOWNLOAD', subject: req.user._id, userId: req.user._id, userEmail: req.user.email,
    resourceType: 'file', resourceId: file._id,
  });

  const safeName = file.originalName.replace(/[\r\n"]/g, '_');
  res.set({
    'Content-Type': inline ? file.mimeType : 'application/octet-stream',
    'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${safeName}"`,
    'Content-Length': String(plaintext.length),
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, no-store',
  });
  if (inline) res.set('Content-Security-Policy', "default-src 'none'; sandbox");
  return res.send(plaintext);
}

const download = asyncHandler(async (req, res) => sendFile(req, res, false));
const preview = asyncHandler(async (req, res) => sendFile(req, res, true));

const update = asyncHandler(async (req, res) => {
  const data = parse(validators.fileUpdate, req.body);
  const file = await findScopedFile(req, req.params.fileId, 'EDITOR');
  if (data.originalName) file.originalName = data.originalName;
  if (data.isStarred !== undefined) file.isStarred = data.isStarred;
  if (data.folderId !== undefined) {
    if (data.folderId === null || data.folderId === 'root') {
      file.folderId = null;
    } else {
      const folder = await Folder.findOne({ _id: toObjectId(data.folderId, 'folderId'), organizationId: req.organizationId });
      if (!folder) throw ApiError.notFound('Folder not found');
      file.folderId = folder._id;
    }
  }
  await file.save();
  await audit.log(req, { action: 'FILE_UPDATED', resourceType: 'file', resourceId: file._id, metadata: { changes: Object.keys(data) } });
  res.json({ success: true, data: { file: { ...file.toObject(), encryption: undefined } } });
});

const remove = asyncHandler(async (req, res) => {
  const file = await File.findOne({
    _id: toObjectId(req.params.fileId, 'fileId'), organizationId: req.organizationId, deletedAt: null,
  });
  if (!file) throw ApiError.notFound('File not found');
  if (file.ownerId.toString() !== req.user._id.toString() && req.user.role !== 'ADMIN') throw ApiError.forbidden('Only the owner may delete this file');
  file.deletedAt = new Date();
  file.deletedBy = req.user._id;
  await file.save();
  await ShareLink.updateMany({ fileId: file._id, revokedAt: null }, { revokedAt: new Date(), revokedBy: req.user._id });
  await audit.log(req, { action: 'FILE_DELETED', resourceType: 'file', resourceId: file._id });
  await detection.evaluate(req.organizationId, { type: 'MASS_DELETE', subject: req.user._id, userId: req.user._id, resourceType: 'file', resourceId: file._id });
  res.json({ success: true, data: {} });
});

module.exports = { upload, list, getById, uploadFiles, download, preview, update, remove };

'use strict';

const crypto = require('crypto');
const mongoose = require('mongoose');
const multer = require('multer');
const fs = require('fs/promises');
const { createReadStream } = require('fs');
const path = require('path');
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
const { scanFileWithEngines } = require('../services/malware/engines');
const scanQueue = require('../services/malware/queue');
const audit = require('../services/audit');
const detection = require('../services/detection');
const notification = require('../services/notification');
const logger = require('../config/logger');

const uploadStorage = multer.diskStorage({
  destination(_req, _file, cb) {
    fs.mkdir(config.storage.uploadTempDir, { recursive: true })
      .then(() => cb(null, config.storage.uploadTempDir))
      .catch(cb);
  },
  filename(_req, _file, cb) {
    cb(null, `${crypto.randomBytes(16).toString('hex')}.upload`);
  },
});

const upload = multer({
  storage: uploadStorage,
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

  const cleanup = async () => {
    await Promise.all(req.files.map((file) => fs.unlink(file.path).catch(() => {})));
  };

  try {
    for (const uploaded of req.files) {
      const validated = await validateFile({
        filePath: uploaded.path,
        mimetype: uploaded.mimetype,
        originalname: uploaded.originalname,
      }, req.user._id);

      // eslint-disable-next-line no-await-in-loop
      const duplicate = await File.findOne({
        organizationId: req.organizationId,
        ownerId: req.user._id,
        sha256: validated.sha256,
        originalName: validated.originalName,
        deletedAt: null,
        status: 'CLEAN',
      }).select('-encryption');
      if (duplicate) {
        results.push({ duplicate: true, file: duplicate });
        continue;
      }

      const fileId = new mongoose.Types.ObjectId();
      const quarantineName = storage.generateStorageName();
      const finalName = storage.generateStorageName();
      const context = fileId.toString();
      // eslint-disable-next-line no-await-in-loop
      const encrypted = await encryption.encryptFile(
        uploaded.path,
        storage.resolvePath('quarantine', quarantineName),
        context
      );

      const folderId = req.body.folderId && req.body.folderId !== 'root'
        ? toObjectId(req.body.folderId, 'folderId')
        : null;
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
        storageName: quarantineName,
        storageArea: 'quarantine',
        size: validated.size,
        mimeType: validated.mimeType,
        extension: validated.extension,
        category: validated.category,
        riskLevel: validated.riskLevel,
        previewPolicy: validated.previewPolicy,
        signatureVerified: validated.signatureVerified,
        activeContent: validated.activeContent,
        archive: validated.archive,
        sha256: validated.sha256,
        status: 'SCANNING',
        encryption: encrypted.metadata,
      });

      // eslint-disable-next-line no-await-in-loop
      const scanRecord = await MalwareScan.create({
        organizationId: req.organizationId,
        fileId: file._id,
        uploadedBy: req.user._id,
        status: 'SCANNING',
        scanType: 'UPLOAD',
        engine: 'ClamAV',
      });
      file.malwareScanId = scanRecord._id;
      // eslint-disable-next-line no-await-in-loop
      await file.save();

      // eslint-disable-next-line no-await-in-loop
      const scan = await scanQueue.run(() => scanFileWithEngines(uploaded.path), `upload:${file._id}`);

      scanRecord.status = scan.status;
      scanRecord.engine = scan.engine || 'ClamAV';
      scanRecord.engineVersion = scan.engineVersion || null;
      scanRecord.signatureVersion = scan.signatureVersion || null;
      scanRecord.signatureName = scan.signature || null;
      scanRecord.detail = scan.detail || '';
      scanRecord.scanDurationMs = scan.scanDurationMs;
      scanRecord.scannedAt = scan.status === 'SKIPPED_DEV' ? null : new Date();
      // eslint-disable-next-line no-await-in-loop
      await scanRecord.save();

      if (scan.status === 'CLEAN') {
        // eslint-disable-next-line no-await-in-loop
        await storage.moveToFiles(quarantineName, finalName);
        file.storageName = finalName;
        file.storageArea = 'files';
        file.status = 'CLEAN';
        file.lastScanAt = new Date();
        // eslint-disable-next-line no-await-in-loop
        await audit.log(req, {
          action: 'FILE_UPLOADED', resourceType: 'file', resourceId: file._id,
          metadata: {
            fileName: file.originalName, size: file.size, mimeType: file.mimeType,
            category: file.category, riskLevel: file.riskLevel, scanStatus: scan.status,
          },
        });
      } else if (scan.status === 'INFECTED') {
        file.status = 'QUARANTINED';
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
          message: `"${validated.originalName}" was quarantined because it matched ${scan.signature}.`,
          data: { fileName: validated.originalName },
        });
        // eslint-disable-next-line no-await-in-loop
        await audit.log(req, {
          action: 'FILE_UPLOAD_REJECTED', resourceType: 'file', resourceId: file._id,
          result: 'failure', metadata: { fileName: validated.originalName, scanStatus: scan.status, signature: scan.signature },
        });
      } else {
        file.status = scan.status === 'SKIPPED_DEV' ? 'SKIPPED_DEV' : 'ERROR';
        // eslint-disable-next-line no-await-in-loop
        await audit.log(req, {
          action: 'FILE_UPLOAD_SCAN_FAILED', resourceType: 'file', resourceId: file._id,
          result: 'failure', metadata: { fileName: validated.originalName, scanStatus: scan.status, detail: scan.detail },
        });
      }

      // eslint-disable-next-line no-await-in-loop
      await file.save();
      results.push({
        file: { ...file.toObject(), encryption: undefined },
        warning: validated.warning || (scan.status === 'SKIPPED_DEV'
          ? 'Development mode: this file was not scanned and cannot be downloaded.'
          : scan.status === 'ERROR' ? 'The malware scanner failed. This file is quarantined and cannot be downloaded until a rescan succeeds.' : null),
      });
    }
  } catch (error) {
    await cleanup();
    throw error;
  }

  await cleanup();
  res.status(201).json({
    success: true,
    data: {
      results,
      warning: !config.malware.enabled ? 'Malware scanning is disabled. Unscanned files are not downloadable.' : null,
    },
  });
});

async function sendFile(req, res, inline) {
  const file = await findScopedFile(req, req.params.fileId);
  if (file.status !== 'CLEAN' || file.storageArea !== 'files') {
    throw ApiError.forbidden('This file is not available for download');
  }
  const safeInline = Boolean(inline) && file.previewPolicy === 'inline';
  // Decrypt to a private temp file, then stream it. The plaintext is never
  // held in memory as a whole, even for a 100 MB file.
  const tempPath = path.join(config.storage.uploadTempDir, `download-${crypto.randomBytes(16).toString('hex')}.tmp`);
  try {
    await encryption.decryptFileToPath(
      storage.resolvePath('files', file.storageName),
      tempPath,
      file.encryption,
      file._id.toString()
    );
  } catch (error) {
    await fs.unlink(tempPath).catch(() => {});
    logger.error('Download decryption failed', { fileId: file._id, reason: error.message });
    throw ApiError.internal('Unable to decrypt file');
  }
  file.downloadCount += 1;
  await file.save();
  await audit.log(req, { action: safeInline ? 'FILE_VIEWED' : 'FILE_DOWNLOADED', resourceType: 'file', resourceId: file._id });
  await detection.evaluate(req.organizationId, {
    type: 'EXCESSIVE_DOWNLOAD', subject: req.user._id, userId: req.user._id, userEmail: req.user.email,
    resourceType: 'file', resourceId: file._id,
  });

  const safeName = file.originalName.replace(/[\r\n"]/g, '_');
  res.set({
    'Content-Type': safeInline ? file.mimeType : 'application/octet-stream',
    'Content-Disposition': `${safeInline ? 'inline' : 'attachment'}; filename="${safeName}"`,
    'Content-Length': String(file.size),
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, no-store',
  });
  if (safeInline) res.set('Content-Security-Policy', "default-src 'none'; sandbox");

  const stream = createReadStream(tempPath);
  const cleanup = () => {
    stream.destroy();
    fs.unlink(tempPath).catch(() => {});
  };
  res.on('close', cleanup);
  stream.on('error', (error) => {
    logger.error('Download stream failed', { fileId: file._id, reason: error.message });
    if (!res.headersSent) res.status(500).json({ success: false, error: 'Unable to stream file' });
    else res.destroy(error);
  });
  return stream.pipe(res);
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

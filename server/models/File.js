'use strict';

const mongoose = require('mongoose');

const permissionSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    access: { type: String, enum: ['VIEWER', 'EDITOR'], required: true },
    grantedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    grantedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const fileSchema = new mongoose.Schema(
  {
    organizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true },
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    folderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Folder', default: null },
    originalName: { type: String, required: true, maxlength: 255 },
    storageName: { type: String, required: true, unique: true },
    size: { type: Number, required: true },
    mimeType: { type: String, required: true },
    extension: { type: String, required: true },
    sha256: { type: String, required: true },
    status: {
      type: String,
      enum: [
        'UPLOADING', 'PENDING', 'SCANNING', 'QUARANTINED', 'CLEAN', 'INFECTED',
        'ERROR', 'SKIPPED_DEV', 'REJECTED', 'FAILED',
      ],
      default: 'PENDING',
    },
    // Encrypted bytes live in quarantine until a scan says CLEAN.
    storageArea: { type: String, enum: ['files', 'quarantine'], default: 'quarantine' },
    category: { type: String, default: null },
    riskLevel: { type: String, enum: ['low', 'medium', 'high', null], default: null },
    previewPolicy: { type: String, enum: ['inline', 'download', 'none', null], default: null },
    signatureVerified: { type: Boolean, default: false },
    activeContent: { type: Boolean, default: false },
    archive: { type: mongoose.Schema.Types.Mixed, default: null },
    lastScanAt: { type: Date, default: null },
    encryption: {
      algorithm: { type: String, enum: ['aes-256-gcm'], required: true },
      keyVersion: { type: String, required: true },
      wrappedKey: { type: String, required: true },
      iv: { type: String, required: true },
      authTags: { type: [String], required: true },
      chunkSize: { type: Number, required: true },
    },
    malwareScanId: { type: mongoose.Schema.Types.ObjectId, ref: 'MalwareScan' },
    permissions: { type: [permissionSchema], default: [] },
    downloadCount: { type: Number, default: 0 },
    isStarred: { type: Boolean, default: false },
    deletedAt: { type: Date, default: null },
    deletedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

fileSchema.index({ organizationId: 1, ownerId: 1, deletedAt: 1 });
fileSchema.index({ organizationId: 1, folderId: 1, deletedAt: 1 });
fileSchema.index({ 'permissions.userId': 1, deletedAt: 1 });
fileSchema.index({ organizationId: 1, createdAt: -1 });
fileSchema.index({ organizationId: 1, status: 1, lastScanAt: 1 });

fileSchema.virtual('isShared').get(function () {
  return this.permissions.length > 0;
});

module.exports = mongoose.model('File', fileSchema);

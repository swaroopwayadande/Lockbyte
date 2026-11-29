'use strict';

const mongoose = require('mongoose');

const accessEntrySchema = new mongoose.Schema(
  {
    at: { type: Date, default: Date.now },
    ip: { type: String, default: '' },
    userAgent: { type: String, default: '' },
    outcome: { type: String, enum: ['VIEWED', 'DOWNLOADED', 'DENIED_PASSWORD', 'DENIED_EXPIRED', 'DENIED_LIMIT', 'DENIED_REVOKED'], required: true },
  },
  { _id: false }
);

const shareLinkSchema = new mongoose.Schema(
  {
    organizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true },
    fileId: { type: mongoose.Schema.Types.ObjectId, ref: 'File', required: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    // SHA-256 hash of a 32-byte random token. The raw token is shown once.
    tokenHash: { type: String, required: true, unique: true },
    // Optional bcrypt hash of a password chosen by the creator.
    passwordHash: { type: String, default: null },
    expiresAt: { type: Date, required: true },
    maxDownloads: { type: Number, default: null },
    downloadCount: { type: Number, default: 0 },
    viewCount: { type: Number, default: 0 },
    revokedAt: { type: Date, default: null },
    revokedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    lastAccessedAt: { type: Date, default: null },
    accessLog: { type: [accessEntrySchema], default: [] },
  },
  { timestamps: true }
);

shareLinkSchema.index({ organizationId: 1, createdBy: 1, createdAt: -1 });
shareLinkSchema.index({ fileId: 1 });

module.exports = mongoose.model('ShareLink', shareLinkSchema);

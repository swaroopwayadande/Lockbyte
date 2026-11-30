'use strict';

const mongoose = require('mongoose');

const invitationSchema = new mongoose.Schema(
  {
    organizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    role: { type: String, enum: ['ADMIN', 'MEMBER', 'VIEWER'], required: true },
    tokenHash: { type: String, required: true, unique: true },
    invitedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    expiresAt: { type: Date, required: true },
    acceptedAt: { type: Date, default: null },
    acceptedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    revokedAt: { type: Date, default: null },
    revokedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    attempts: { type: Number, default: 0 },
  },
  { timestamps: true }
);

invitationSchema.index({ organizationId: 1, createdAt: -1 });
invitationSchema.index({ email: 1, organizationId: 1 });

module.exports = mongoose.model('OrganizationInvitation', invitationSchema);

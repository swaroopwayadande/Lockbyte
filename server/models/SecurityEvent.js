'use strict';

const mongoose = require('mongoose');

const securityEventSchema = new mongoose.Schema(
  {
    organizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true },
    // Rule identifier, e.g. "FAILED_LOGIN_THRESHOLD"
    type: { type: String, required: true, maxlength: 80 },
    severity: {
      type: String,
      enum: ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFO'],
      required: true,
      default: 'MEDIUM',
    },
    title: { type: String, required: true, maxlength: 200 },
    description: { type: String, default: '', maxlength: 2000 },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    userEmail: { type: String, default: '' },
    ip: { type: String, default: '' },
    resourceType: { type: String, default: null },
    resourceId: { type: String, default: null },
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
    status: { type: String, enum: ['OPEN', 'INVESTIGATING', 'RESOLVED'], default: 'OPEN' },
    resolutionNotes: { type: String, default: '' },
    resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    resolvedAt: { type: Date, default: null },
    occurredAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

securityEventSchema.index({ organizationId: 1, occurredAt: -1 });
securityEventSchema.index({ organizationId: 1, severity: 1, status: 1 });
securityEventSchema.index({ organizationId: 1, type: 1, occurredAt: -1 });

module.exports = mongoose.model('SecurityEvent', securityEventSchema);

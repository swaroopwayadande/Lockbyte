'use strict';

const mongoose = require('mongoose');

const detectionRuleSchema = new mongoose.Schema(
  {
    organizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true },
    type: {
      type: String,
      required: true,
      enum: [
        'FAILED_LOGIN',
        'NEW_DEVICE_LOGIN',
        'NEW_IP_LOGIN',
        'MFA_FAILURE',
        'EXCESSIVE_DOWNLOAD',
        'UNAUTHORIZED_ACCESS',
        'MASS_DELETE',
        'PRIVILEGE_CHANGE',
        'MALWARE_DETECTED',
        'EXPIRED_LINK_ACCESS',
      ],
    },
    enabled: { type: Boolean, default: true },
    threshold: { type: Number, required: true, min: 1 },
    windowMs: { type: Number, required: true, min: 1000 },
    severity: {
      type: String,
      enum: ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFO'],
      default: 'MEDIUM',
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

detectionRuleSchema.index({ organizationId: 1, type: 1 }, { unique: true });

module.exports = mongoose.model('DetectionRule', detectionRuleSchema);

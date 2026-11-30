'use strict';

const mongoose = require('mongoose');

const organizationSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 120 },
    type: { type: String, enum: ['personal', 'organization'], default: 'organization' },
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    status: { type: String, enum: ['active', 'suspended'], default: 'active' },
    plan: { type: String, enum: ['free', 'team', 'business'], default: 'team' },
    settings: {
      allowEmployeeSharing: { type: Boolean, default: true },
      allowExternalLinks: { type: Boolean, default: true },
      maxStorageBytes: { type: Number, default: 10 * 1024 * 1024 * 1024 },
    },
  },
  { timestamps: true }
);

organizationSchema.index({ ownerId: 1 });

module.exports = mongoose.model('Organization', organizationSchema);

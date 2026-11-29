'use strict';

const mongoose = require('mongoose');

const folderSchema = new mongoose.Schema(
  {
    organizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true },
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    parentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Folder', default: null },
    name: { type: String, required: true, trim: true, minlength: 1, maxlength: 120 },
    color: { type: String, default: null },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

folderSchema.index({ organizationId: 1, ownerId: 1, parentId: 1 });

module.exports = mongoose.model('Folder', folderSchema);

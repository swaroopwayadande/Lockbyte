'use strict';

const mongoose = require('mongoose');

const processExecutionSchema = new mongoose.Schema(
  {
    eventId: { type: String, required: true, unique: true },
    organizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', default: null },
    timestamp: { type: Date, default: Date.now },
    pid: { type: Number, default: null },
    ppid: { type: Number, default: null },
    uid: { type: Number, default: null },
    username: { type: String, default: null },
    exe: { type: String, default: null },
    argv: { type: [String], default: [] },
    parentExe: { type: String, default: null },
    cwd: { type: String, default: null },
    ancestry: { type: [String], default: [] },
    fromLockbytePath: { type: Boolean, default: false },
    relatedFileId: { type: String, default: null },
    severity: {
      type: String,
      enum: ['INFO', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL'],
      required: true,
    },
    ruleId: { type: String, default: null },
    detectionReason: { type: String, default: null },
    collector: { type: String, default: null },
  },
  { timestamps: true }
);

processExecutionSchema.index({ organizationId: 1, timestamp: -1 });
processExecutionSchema.index({ severity: 1, timestamp: -1 });

module.exports = mongoose.model('ProcessExecutionEvent', processExecutionSchema);

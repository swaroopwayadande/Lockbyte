'use strict';

const mongoose = require('mongoose');

const auditLogSchema = new mongoose.Schema(
  {
    organizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true },
    // null for unauthenticated events such as failed logins
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    userEmail: { type: String, default: '' },
    action: { type: String, required: true, maxlength: 100 },
    resourceType: { type: String, default: null, maxlength: 50 },
    resourceId: { type: String, default: null, maxlength: 100 },
    result: { type: String, enum: ['success', 'failure'], required: true },
    ip: { type: String, default: '' },
    userAgent: { type: String, default: '' },
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
    happenedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

auditLogSchema.index({ organizationId: 1, happenedAt: -1 });
auditLogSchema.index({ organizationId: 1, action: 1, happenedAt: -1 });
auditLogSchema.index({ organizationId: 1, userId: 1, happenedAt: -1 });
auditLogSchema.index({ organizationId: 1, result: 1, happenedAt: -1 });

// Append-only: audit records cannot be modified or deleted through Mongoose.
const immutableError = () => new Error('Audit logs are append-only');
for (const hook of ['findOneAndUpdate', 'updateOne', 'updateMany', 'deleteOne', 'deleteMany', 'findOneAndDelete', 'findOneAndReplace']) {
  auditLogSchema.pre(hook, function () {
    throw immutableError();
  });
}
auditLogSchema.pre('save', function (next) {
  if (!this.isNew) return next(immutableError());
  next();
});

module.exports = mongoose.model('AuditLog', auditLogSchema);

'use strict';

const mongoose = require('mongoose');

const mfaSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    organizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true },
    // Encrypted with a key derived from JWT_ACCESS_SECRET. Never stored in plaintext.
    encryptedSecret: { type: String, required: true },
    recoveryCodeHashes: [{ type: String }], // bcrypt hashes
    enabled: { type: Boolean, default: false },
    verifiedAt: { type: Date, default: null },
    lastUsedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

mfaSchema.index({ organizationId: 1, userId: 1 });

module.exports = mongoose.model('MFAConfiguration', mfaSchema);

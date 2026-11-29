'use strict';

const mongoose = require('mongoose');
const config = require('../config');
const cache = require('../services/cache');
const fs = require('fs/promises');
const path = require('path');

const health = async (_req, res) => {
  const checks = {
    mongo: mongoose.connection.readyState === 1 ? 'ok' : 'down',
    redis: cache.usingFallback() ? 'fallback' : 'ok',
    encryptionKeyConfigured: Boolean(config.encryption.masterKey),
    malwareScanning: config.malware.enabled ? 'enabled' : 'dev-disabled',
  };
  let storage = 'ok';
  try {
    await fs.access(path.join(config.storage.root, 'files'));
  } catch {
    storage = 'missing';
  }
  checks.storage = storage;
  const healthy = checks.mongo === 'ok' && checks.encryptionKeyConfigured;
  res.status(healthy ? 200 : 503).json({ success: healthy, data: checks });
};

module.exports = { health };

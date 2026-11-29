'use strict';

process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = 'lockbyte-test-secret-that-is-at-least-32-characters';
process.env.FILE_ENCRYPTION_MASTER_KEY = Buffer.alloc(48, 7).toString('base64');
process.env.FILE_ENCRYPTION_CURRENT_VERSION = 'v1';
process.env.FILE_ENCRYPTION_PREVIOUS_KEYS = JSON.stringify({ v0: Buffer.alloc(32, 9).toString('base64') });
process.env.MALWARE_SCANNING_ENABLED = 'false';
process.env.REDIS_ENABLED = 'false';
process.env.CLIENT_ORIGIN = 'http://localhost:5173';
process.env.ALLOWED_ORIGINS = 'http://localhost:5173';
process.env.COOKIE_SECURE = 'false';

// Pin a binary that exists for this host; the auto-detected distro is not
// published by MongoDB for some Debian-derived distributions.
process.env.MONGOMS_VERSION = process.env.MONGOMS_VERSION || '7.0.14';
process.env.MONGOMS_DISTRO = process.env.MONGOMS_DISTRO || 'ubuntu-22.04';

const { MongoMemoryServer } = require('mongodb-memory-server');
const mongoose = require('mongoose');

beforeAll(async () => {
  if (!globalThis.__mongoMemory) {
    globalThis.__mongoMemory = await MongoMemoryServer.create();
  }
  if (mongoose.connection.readyState !== 1) {
    await mongoose.connect(globalThis.__mongoMemory.getUri('lockbyte-test'));
  }
  const storage = require('../services/storage');
  await storage.ensureDirectories();
});

afterAll(async () => {
  // Keep the shared in-memory server alive across files in a single fork.
  if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
});

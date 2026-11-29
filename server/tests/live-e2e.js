'use strict';

/*
 * Live end-to-end verification against a real ClamAV daemon and a real
 * in-memory MongoDB. Run manually:
 *   node tests/live-e2e.js
 * Requires clamd listening on CLAMAV_HOST:CLAMAV_PORT (default 127.0.0.1:3310).
 */

process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = 'live-e2e-secret-that-is-at-least-32-characters-long';
process.env.FILE_ENCRYPTION_MASTER_KEY = Buffer.alloc(48, 11).toString('base64');
process.env.MALWARE_SCANNING_ENABLED = 'true';
process.env.REDIS_ENABLED = 'false';
process.env.CLIENT_ORIGIN = 'http://localhost:5173';
process.env.ALLOWED_ORIGINS = 'http://localhost:5173';
process.env.MONGOMS_VERSION = process.env.MONGOMS_VERSION || '7.0.14';
process.env.MONGOMS_DISTRO = process.env.MONGOMS_DISTRO || 'ubuntu-22.04';

const assert = require('assert');
const { MongoMemoryServer } = require('mongodb-memory-server');
const mongoose = require('mongoose');
const request = require('supertest');

const EICAR = 'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*';

async function main() {
  const mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri('lockbyte-live'));
  const app = require('../app');
  const { MalwareScan, SecurityEvent, File } = require('../models');
  const storage = require('../services/storage');
  await storage.ensureDirectories();

  const client = request.agent(app);
  const csrf = (await client.get('/api/auth/csrf')).body.data.csrfToken;
  client.set('X-CSRF-Token', csrf);

  const registered = await client.post('/api/auth/register').send({
    name: 'Live Tester',
    email: `live-${Date.now()}@example.com`,
    password: 'StrongPass123',
    confirmPassword: 'StrongPass123',
    organizationName: 'Live Org',
  });
  assert.strictEqual(registered.status, 201, JSON.stringify(registered.body));

  const clean = await client.post('/api/files/upload').attach('files', Buffer.from('live clean document\n'), 'clean.txt');
  assert.strictEqual(clean.status, 201, JSON.stringify(clean.body));
  assert.strictEqual(clean.body.data.results[0].file.status, 'CLEAN');

  const infected = await client.post('/api/files/upload').attach('files', Buffer.from(EICAR), 'eicar.txt');
  assert.strictEqual(infected.status, 201, JSON.stringify(infected.body));
  assert.strictEqual(infected.body.data.results[0].rejected, true);
  assert.match(infected.body.data.results[0].reason, /Malware detected/i);

  const download = await client.get(`/api/files/${clean.body.data.results[0].file._id}/download`);
  assert.strictEqual(download.status, 200);
  assert.strictEqual(download.body.toString(), 'live clean document\n');

  const scans = await MalwareScan.find({}).sort({ createdAt: 1 });
  assert.deepStrictEqual(scans.map((s) => s.status), ['CLEAN', 'INFECTED']);
  assert.strictEqual(scans[1].signatureName, 'Eicar-Test-Signature');
  assert.ok(await SecurityEvent.findOne({ type: 'MALWARE_DETECTED', severity: 'CRITICAL' }));
  assert.strictEqual(await File.countDocuments({}), 1);

  const stats = await client.get('/api/security/stats');
  assert.strictEqual(stats.body.data.malwareDetections, 1);

  console.log(JSON.stringify({
    verified: true,
   clam: 'Eicar-Test-Signature detected and upload rejected',
    cleanUpload: 'encrypted, downloaded and decrypted',
    malwareEvents: stats.body.data.malwareDetections,
    scanResults: scans.map((s) => ({ status: s.status, signature: s.signatureName, ms: s.scanDurationMs })),
  }, null, 2));

  await mongoose.disconnect();
  await mongo.stop();
}

main().catch((error) => {
  console.error('LIVE E2E FAILED', error);
  process.exit(1);
});

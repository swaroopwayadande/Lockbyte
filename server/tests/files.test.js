'use strict';

import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'fs/promises';
import { agent, registerUser, createMember, loginAs, cleanup, request, app } from './helpers';
import { File, ShareLink, User, SecurityEvent } from '../models';
import storage from '../services/storage';

const unique = (p) => `${p}-${Date.now()}-${Math.random().toString(16).slice(2)}@example.com`;

async function upload(client, name = 'notes.txt', content = 'Confidential meeting notes for the team.\n') {
  return client.post('/api/files/upload').attach('files', Buffer.from(content), name);
}

describe('Secure file management', () => {
  beforeEach(async () => { await cleanup(); });

  it('uploads, encrypts at rest, lists and downloads a file', async () => {
    const email = unique('files');
    const { client } = await registerUser('File Owner', email);
    const uploaded = await upload(client);
    expect(uploaded.status).toBe(201);
    const fileId = uploaded.body.data.results[0].file._id;
    const file = await File.findById(fileId);
    expect(file.status).toBe('CLEAN');
    expect(file.encryption.algorithm).toBe('aes-256-gcm');
    expect(file.encryption.wrappedKey).toBeTruthy();
    expect(file.storageName).toMatch(/^[a-f0-9]{32}\.enc$/);

    const onDisk = await fs.readFile(storage.resolvePath('files', file.storageName));
    expect(onDisk.toString()).not.toContain('Confidential meeting notes');

    const downloaded = await client.get(`/api/files/${fileId}/download`);
    expect(downloaded.status).toBe(200);
    expect(downloaded.body.toString()).toBe('Confidential meeting notes for the team.\n');
    expect(downloaded.headers['x-content-type-options']).toBe('nosniff');
    expect(downloaded.headers['content-disposition']).toContain('attachment');
  });

  it('detects ciphertext tampering through GCM authentication', async () => {
    const { client } = await registerUser('Tamper', unique('tamper'));
    const uploaded = await upload(client);
    const file = await File.findById(uploaded.body.data.results[0].file._id);
    const target = storage.resolvePath('files', file.storageName);
    const buffer = await fs.readFile(target);
    buffer[0] ^= 0xff;
    await fs.writeFile(target, buffer);
    const downloaded = await client.get(`/api/files/${file._id}/download`);
    expect(downloaded.status).toBe(500);
  });

  it('rejects disallowed extensions and path-like filenames', async () => {
    const { client } = await registerUser('Validation', unique('validate'));
    const bad = await client.post('/api/files/upload').attach('files', Buffer.from('MZ\x90\x00binary'), 'malware.exe');
    expect(bad.status).toBe(400);
    const traversal = await upload(client, '../../etc/passwd.txt');
    expect(traversal.status).toBe(201);
    expect(traversal.body.data.results[0].file.originalName).toBe('passwd.txt');
    expect(() => storage.resolvePath('files', '../../etc/passwd')).toThrow();
  });

  it('enforces RBAC and organization isolation on downloads', async () => {
    const owner = await registerUser('Owner', unique('owner'), 'Org A');
    const outsider = await registerUser('Outsider', unique('outsider'), 'Org B');
    const uploaded = await upload(owner.client);
    const fileId = uploaded.body.data.results[0].file._id;

    const denied = await outsider.client.get(`/api/files/${fileId}/download`);
    expect(denied.status).toBe(404);

    const member = await createMember((await User.findById(owner.user.id)).organizationId, unique('member'));
    const memberClient = await loginAs(member.email);
    expect((await memberClient.get(`/api/files/${fileId}/download`)).status).toBe(404);

    await owner.client.post(`/api/files/${fileId}/permissions`).send({ userId: member._id.toString(), access: 'VIEWER' });
    const allowed = await memberClient.get(`/api/files/${fileId}/download`);
    expect(allowed.status).toBe(200);
  });

  it('supports expiring, password-protected share links and revocation', async () => {
    const { client } = await registerUser('Linker', unique('linker'));
    const uploaded = await upload(client);
    const fileId = uploaded.body.data.results[0].file._id;
    const created = await client.post(`/api/files/${fileId}/links`).send({
      expiresInHours: 24, password: 'sharepass123', maxDownloads: 1,
    });
    expect(created.status).toBe(201);
    const token = created.body.data.token;
    expect(token).toBeTruthy();
    expect(created.body.data.link.token).toBeUndefined();

    const recipient = await agent();
    const meta = await recipient.get(`/api/shares/t/${token}`);
    expect(meta.status).toBe(200);
    expect(meta.body.data.requiresPassword).toBe(true);

    const wrong = await recipient.post(`/api/shares/t/${token}/download`).send({ password: 'wrong' });
    expect(wrong.status).toBe(401);

    const good = await recipient.post(`/api/shares/t/${token}/download`).send({ password: 'sharepass123' });
    expect(good.status).toBe(200);
    expect(good.body.toString()).toContain('Confidential meeting notes');

    const limit = await recipient.post(`/api/shares/t/${token}/download`).send({ password: 'sharepass123' });
    expect(limit.status).toBe(403);

    const stored = await ShareLink.findOne({});
    expect(stored.tokenHash).not.toBe(token);
    await client.delete(`/api/shares/links/${stored._id}`);
    const revoked = await request(app).get(`/api/shares/t/${token}`);
    expect(revoked.body.data.state).toBe('REVOKED');
  });

  it('creates a detection event after repeated expired link access', async () => {
    const { client } = await registerUser('Expired', unique('expired'));
    const uploaded = await upload(client);
    const fileId = uploaded.body.data.results[0].file._id;
    const created = await client.post(`/api/files/${fileId}/links`).send({ expiresInHours: 1 });
    const token = created.body.data.token;
    await ShareLink.updateOne({ tokenHash: require('../services/crypto').hashToken(token) }, { expiresAt: new Date(Date.now() - 1000) });
    for (let i = 0; i < 3; i += 1) {
      // eslint-disable-next-line no-await-in-loop
      const res = await request(app).get(`/api/shares/t/${token}`);
      expect(res.body.data.state).toBe('EXPIRED');
    }
    const event = await SecurityEvent.findOne({ type: 'EXPIRED_LINK_ACCESS' });
    expect(event).toBeTruthy();
  });

  it('audits uploads, downloads, sharing and deletion', async () => {
    const { client } = await registerUser('Audit', unique('audit'));
    const uploaded = await upload(client);
    const fileId = uploaded.body.data.results[0].file._id;
    await client.get(`/api/files/${fileId}/download`);
    await client.delete(`/api/files/${fileId}`);
    const { AuditLog } = require('../models');
    const actions = await AuditLog.find({ action: { $in: ['FILE_UPLOADED', 'FILE_DOWNLOADED', 'FILE_DELETED'] } }).distinct('action');
    expect(actions).toEqual(expect.arrayContaining(['FILE_UPLOADED', 'FILE_DOWNLOADED', 'FILE_DELETED']));
  });
});

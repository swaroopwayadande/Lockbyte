'use strict';

import { describe, it, expect, beforeEach } from 'vitest';
import { registerUser, cleanup } from './helpers';
import { File } from '../models';
import encryption from '../services/encryption';
import config from '../config';
import fs from 'fs/promises';
import storage from '../services/storage';

const unique = (p) => `${p}-${Date.now()}-${Math.random().toString(16).slice(2)}@example.com`;

describe('Key rotation', () => {
  beforeEach(async () => { await cleanup(); });

  it('re-wraps a file DEK under the current key without changing ciphertext', async () => {
    const { client } = await registerUser('Rotate', unique('rotate'));
    const uploaded = await client.post('/api/files/upload').attach('files', Buffer.from('rotate me\n'), 'rotate.txt');
    expect(uploaded.status).toBe(201);
    const file = await File.findById(uploaded.body.data.results[0].file._id);

    // Simulate a file written under the old key version.
    const plain = await fs.readFile(storage.resolvePath('files', file.storageName));
    const DEK = encryption.unwrapKey(file.encryption.wrappedKey, file.encryption.keyVersion);
    const wrapped = encryption.wrapKey(DEK, 'v0');
    DEK.fill(0);
    const oldMetadata = { ...file.encryption.toObject(), wrappedKey: wrapped.wrappedKey, keyVersion: 'v0' };
    file.encryption = oldMetadata;
    await file.save();
    const ciphertextBefore = await fs.readFile(storage.resolvePath('files', file.storageName));

    const response = await client.post('/api/admin/rotate-keys');
    expect(response.status).toBe(200);
    expect(response.body.data.rotated).toBe(1);
    expect(response.body.data.currentVersion).toBe(config.encryption.currentVersion);

    const after = await File.findById(file._id);
    expect(after.encryption.keyVersion).toBe(config.encryption.currentVersion);
    const ciphertextAfter = await fs.readFile(storage.resolvePath('files', after.storageName));
    expect(ciphertextAfter.equals(plain)).toBe(true);
    expect(ciphertextAfter.equals(ciphertextBefore)).toBe(true);

    const download = await client.get(`/api/files/${file._id}/download`);
    expect(download.body.toString()).toBe('rotate me\n');
  });
});

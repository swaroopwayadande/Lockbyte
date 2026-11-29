'use strict';

import { describe, it, expect } from 'vitest';
import fs from 'fs/promises';
import encryption from '../services/encryption';
import crypto from '../services/crypto';
import storage from '../services/storage';

describe('Encryption service', () => {
  it('uses a unique key and IV per file and round-trips content', async () => {
    const context = new (require('mongoose').Types.ObjectId)().toString();
    const a = encryption.encryptBuffer(Buffer.from('first secret'), context);
    const b = encryption.encryptBuffer(Buffer.from('second secret'), context);
    expect(a.metadata.wrappedKey).not.toBe(b.metadata.wrappedKey);
    expect(a.metadata.iv).not.toBe(b.metadata.iv);
    expect(a.ciphertext.toString()).not.toContain('first secret');

    const name = storage.generateStorageName();
    const path = await storage.writeFile('quarantine', name, a.ciphertext);
    const plain = await encryption.decryptFile(path, a.metadata, context);
    expect(plain.toString()).toBe('first secret');
    await storage.deleteFile('quarantine', name);
  });

  it('binds chunks to the file context so swapped ciphertext fails', async () => {
    const context = 'aaaaaaaaaaaaaaaaaaaaaaaa';
    const encrypted = encryption.encryptBuffer(Buffer.alloc(2 * 1024 * 1024, 'x'), context);
    const name = storage.generateStorageName();
    const path = await storage.writeFile('quarantine', name, encrypted.ciphertext);
    await expect(encryption.decryptFile(path, encrypted.metadata, 'bbbbbbbbbbbbbbbbbbbbbbbb')).rejects.toThrow();
    await storage.deleteFile('quarantine', name);
  });

  it('redacts sensitive keys from structured logs', () => {
    const logger = require('../config/logger');
    const original = process.stderr.write;
    let captured = '';
    process.stderr.write = (chunk) => { captured += String(chunk); return true; };
    logger.error('test', { password: 'hunter2', encryptionKey: 'secret', safe: 'ok' });
    process.stderr.write = original;
    expect(captured).not.toContain('hunter2');
    expect(captured).not.toContain('secret');
    expect(captured).toContain('[REDACTED]');
  });

  it('hashes tokens without exposing the raw value', () => {
    const token = crypto.randomToken(32);
    expect(crypto.hashToken(token)).not.toBe(token);
    expect(crypto.hashToken(token)).toMatch(/^[a-f0-9]{64}$/);
  });
});

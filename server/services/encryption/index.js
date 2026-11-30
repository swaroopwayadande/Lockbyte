'use strict';

const crypto = require('crypto');
const fs = require('fs/promises');
const config = require('../../config');
const logger = require('../../config/logger');
const ApiError = require('../../utils/ApiError');

const ALGORITHM = 'aes-256-gcm';
const CHUNK_SIZE = 1024 * 1024; // 1 MiB per authenticated chunk
const BASE_IV_BYTES = 8;

function masterKeys() {
  const keys = { ...config.encryption.previousKeys };
  keys[config.encryption.currentVersion] = config.encryption.masterKey;
  if (!config.encryption.masterKey) {
    throw ApiError.internal('FILE_ENCRYPTION_MASTER_KEY is not configured');
  }
  for (const [version, raw] of Object.entries(keys)) {
    if (!raw) throw ApiError.internal(`Encryption key material missing for version ${version}`);
  }
  return keys;
}

function kek(version) {
  const keys = masterKeys();
  const raw = keys[version];
  if (!raw) throw ApiError.internal(`Unknown encryption key version: ${version}`);
  const key = Buffer.from(raw, 'base64');
  if (key.length < 32) throw ApiError.internal(`Encryption key ${version} is too short`);
  return key.subarray(0, 32);
}

/** Wrap a per-file data encryption key with the environment KEK. */
function wrapKey(DEK, version = config.encryption.currentVersion) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, kek(version), iv);
  const wrapped = Buffer.concat([cipher.update(DEK), cipher.final()]);
  const tag = cipher.getAuthTag();
  return { wrappedKey: Buffer.concat([iv, tag, wrapped]).toString('base64'), keyVersion: version };
}

function unwrapKey(wrappedKey, version) {
  try {
    const raw = Buffer.from(wrappedKey, 'base64');
    const iv = raw.subarray(0, 12);
    const tag = raw.subarray(12, 28);
    const data = raw.subarray(28);
    const decipher = crypto.createDecipheriv(ALGORITHM, kek(version), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]);
  } catch {
    throw ApiError.internal('Unable to unwrap file encryption key. Key material may be unavailable.');
  }
}

function chunkIv(baseIv, counter) {
  const suffix = Buffer.alloc(4);
  suffix.writeUInt32BE(counter, 0);
  return Buffer.concat([baseIv, suffix]);
}

function aad(fileContext, counter) {
  return Buffer.from(`${fileContext}:${counter}`);
}

/**
 * Encrypt a plaintext buffer using AES-256-GCM with a unique DEK per file.
 * Each 1 MiB chunk has its own IV and GCM authentication tag bound to the
 * file context and chunk index, so ciphertext chunks cannot be swapped.
 */
function encryptBuffer(plaintext, fileContext) {
  const DEK = crypto.randomBytes(32);
  const baseIv = crypto.randomBytes(BASE_IV_BYTES);
  const authTags = [];
  const chunks = [];

  for (let offset = 0, counter = 0; offset < plaintext.length; offset += CHUNK_SIZE, counter += 1) {
    const chunk = plaintext.subarray(offset, Math.min(offset + CHUNK_SIZE, plaintext.length));
    const cipher = crypto.createCipheriv(ALGORITHM, DEK, chunkIv(baseIv, counter));
    cipher.setAAD(aad(fileContext, counter));
    chunks.push(cipher.update(chunk));
    chunks.push(cipher.final());
    authTags.push(cipher.getAuthTag().toString('base64'));
  }

  // Empty files still need a valid metadata record but produce no ciphertext.
  const { wrappedKey, keyVersion } = wrapKey(DEK);
  DEK.fill(0);
  return {
    ciphertext: Buffer.concat(chunks),
    metadata: {
      algorithm: ALGORITHM,
      keyVersion,
      wrappedKey,
      iv: baseIv.toString('base64'),
      authTags,
      chunkSize: CHUNK_SIZE,
    },
  };
}

/**
 * Encrypt a file on disk in 1 MiB authenticated chunks, writing ciphertext to
 * a separate file. The plaintext is never held in memory as a whole.
 */
async function encryptFile(inputPath, outputPath, fileContext) {
  const DEK = crypto.randomBytes(32);
  const baseIv = crypto.randomBytes(BASE_IV_BYTES);
  const authTags = [];
  const input = await fs.open(inputPath, 'r');
  const output = await fs.open(outputPath, 'wx', 0o600);
  const buffer = Buffer.alloc(CHUNK_SIZE);
  let counter = 0;
  try {
    for (;;) {
      // eslint-disable-next-line no-await-in-loop
      const { bytesRead } = await input.read(buffer, 0, CHUNK_SIZE, null);
      if (bytesRead === 0) break;
      const chunk = buffer.subarray(0, bytesRead);
      const cipher = crypto.createCipheriv(ALGORITHM, DEK, chunkIv(baseIv, counter));
      cipher.setAAD(aad(fileContext, counter));
      const encrypted = Buffer.concat([cipher.update(chunk), cipher.final()]);
      // eslint-disable-next-line no-await-in-loop
      await output.write(encrypted);
      authTags.push(cipher.getAuthTag().toString('base64'));
      counter += 1;
    }
    const { wrappedKey, keyVersion } = wrapKey(DEK);
    return {
      metadata: {
        algorithm: ALGORITHM,
        keyVersion,
        wrappedKey,
        iv: baseIv.toString('base64'),
        authTags,
        chunkSize: CHUNK_SIZE,
      },
      chunks: counter,
    };
  } catch (error) {
    await fs.unlink(outputPath).catch(() => {});
    throw error;
  } finally {
    DEK.fill(0);
    await input.close().catch(() => {});
    await output.close().catch(() => {});
  }
}

/** Decrypt an encrypted file to a temporary plaintext path (for rescanning). */
async function decryptFileToPath(storagePath, outputPath, metadata, fileContext) {
  const DEK = unwrapKey(metadata.wrappedKey, metadata.keyVersion);
  const input = await fs.open(storagePath, 'r');
  const output = await fs.open(outputPath, 'wx', 0o600);
  try {
    const baseIv = Buffer.from(metadata.iv, 'base64');
    if (baseIv.length !== BASE_IV_BYTES) throw new Error('Invalid IV');
    const chunkSize = metadata.chunkSize;
    const buffer = Buffer.alloc(chunkSize + 16);
    let counter = 0;
    for (;;) {
      // eslint-disable-next-line no-await-in-loop
      const { bytesRead } = await input.read(buffer, 0, buffer.length, null);
      if (bytesRead === 0) break;
      if (!metadata.authTags[counter]) throw new Error('Missing authentication tag');
      const decipher = crypto.createDecipheriv(ALGORITHM, DEK, chunkIv(baseIv, counter));
      decipher.setAAD(aad(fileContext, counter));
      decipher.setAuthTag(Buffer.from(metadata.authTags[counter], 'base64'));
      const plaintext = Buffer.concat([decipher.update(buffer.subarray(0, bytesRead)), decipher.final()]);
      // eslint-disable-next-line no-await-in-loop
      await output.write(plaintext);
      counter += 1;
    }
    if (counter !== metadata.authTags.length) throw new Error('Chunk count mismatch - possible truncation');
  } catch (error) {
    if (error instanceof ApiError) throw error;
    logger.error('File decryption to path failed', { fileContext, reason: error.message });
    throw ApiError.internal('File integrity check failed');
  } finally {
    DEK.fill(0);
    await input.close().catch(() => {});
    await output.close().catch(() => {});
  }
}

/** Decrypt and authenticate a file from disk, verifying every chunk tag. */
async function decryptFile(storagePath, metadata, fileContext) {
  const DEK = unwrapKey(metadata.wrappedKey, metadata.keyVersion);
  try {
    const baseIv = Buffer.from(metadata.iv, 'base64');
    if (baseIv.length !== BASE_IV_BYTES) throw new Error('Invalid IV');
    const ciphertext = await fs.readFile(storagePath);
    const chunkSize = metadata.chunkSize;
    const parts = [];
    let counter = 0;
    for (let offset = 0; offset < ciphertext.length; offset += chunkSize, counter += 1) {
      const chunk = ciphertext.subarray(offset, Math.min(offset + chunkSize, ciphertext.length));
      if (!metadata.authTags[counter]) throw new Error('Missing authentication tag');
      const decipher = crypto.createDecipheriv(ALGORITHM, DEK, chunkIv(baseIv, counter));
      decipher.setAAD(aad(fileContext, counter));
      decipher.setAuthTag(Buffer.from(metadata.authTags[counter], 'base64'));
      parts.push(decipher.update(chunk));
      parts.push(decipher.final());
    }
    if (counter !== metadata.authTags.length) throw new Error('Chunk count mismatch - possible truncation');
    return Buffer.concat(parts);
  } catch (error) {
    if (error instanceof ApiError) throw error;
    logger.error('File decryption failed', { fileContext, reason: error.message });
    throw ApiError.internal('File integrity check failed');
  } finally {
    DEK.fill(0);
  }
}

/** Re-wrap a file DEK under the current KEK without touching encrypted content. */
function rewrapMetadata(metadata) {
  const DEK = unwrapKey(metadata.wrappedKey, metadata.keyVersion);
  try {
    const wrapped = wrapKey(DEK);
    return { ...metadata, wrappedKey: wrapped.wrappedKey, keyVersion: wrapped.keyVersion };
  } finally {
    DEK.fill(0);
  }
}

module.exports = {
  encryptBuffer,
  encryptFile,
  decryptFile,
  decryptFileToPath,
  rewrapMetadata,
  unwrapKey,
  wrapKey,
  ALGORITHM,
  CHUNK_SIZE,
};

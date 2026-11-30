'use strict';

const crypto = require('crypto');
const fs = require('fs/promises');

const MAGIC = Buffer.from('LBK1', 'ascii');
const SALT_BYTES = 16;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const HEADER_BYTES = MAGIC.length + SALT_BYTES + IV_BYTES + TAG_BYTES;
const KEY_LENGTH = 32;

function keyFromPassphrase(passphrase, salt) {
  return crypto.scryptSync(passphrase, salt, KEY_LENGTH, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
}

/** Stream-encrypt a file with AES-256-GCM. Returns metadata written to the header. */
async function encryptFile(inputPath, outputPath, passphrase) {
  const salt = crypto.randomBytes(SALT_BYTES);
  const iv = crypto.randomBytes(IV_BYTES);
  const key = keyFromPassphrase(passphrase, salt);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);

  const input = await fs.open(inputPath, 'r');
  const output = await fs.open(outputPath, 'wx', 0o600);
  try {
    await output.write(MAGIC);
    await output.write(salt);
    await output.write(iv);
    await output.write(Buffer.alloc(TAG_BYTES));
    const buffer = Buffer.alloc(1024 * 1024);
    for (;;) {
      // eslint-disable-next-line no-await-in-loop
      const { bytesRead } = await input.read(buffer, 0, buffer.length, null);
      if (bytesRead === 0) break;
      const encrypted = cipher.update(buffer.subarray(0, bytesRead));
      if (encrypted.length) {
        // eslint-disable-next-line no-await-in-loop
        await output.write(encrypted);
      }
    }
    const tail = cipher.final();
    if (tail.length) await output.write(tail);
    await output.write(cipher.getAuthTag(), 0, TAG_BYTES, MAGIC.length + SALT_BYTES + IV_BYTES);
  } finally {
    key.fill(0);
    await input.close().catch(() => {});
    await output.close().catch(() => {});
  }
  return { salt: salt.toString('base64'), iv: iv.toString('base64'), headerBytes: HEADER_BYTES };
}

/** Stream-decrypt and authenticate a backup. A wrong passphrase throws. */
async function decryptFile(inputPath, outputPath, passphrase) {
  const input = await fs.open(inputPath, 'r');
  const header = Buffer.alloc(HEADER_BYTES);
  const { bytesRead } = await input.read(header, 0, HEADER_BYTES, 0);
  if (bytesRead !== HEADER_BYTES || !header.subarray(0, MAGIC.length).equals(MAGIC)) {
    await input.close();
    throw new Error('Not a Lockbyte encrypted backup');
  }
  const salt = header.subarray(MAGIC.length, MAGIC.length + SALT_BYTES);
  const iv = header.subarray(MAGIC.length + SALT_BYTES, MAGIC.length + SALT_BYTES + IV_BYTES);
  const tag = header.subarray(MAGIC.length + SALT_BYTES + IV_BYTES, HEADER_BYTES);
  const key = keyFromPassphrase(passphrase, salt);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  const output = await fs.open(outputPath, 'wx', 0o600);
  try {
    const buffer = Buffer.alloc(1024 * 1024);
    let position = HEADER_BYTES;
    for (;;) {
      // eslint-disable-next-line no-await-in-loop
      const result = await input.read(buffer, 0, buffer.length, position);
      if (result.bytesRead === 0) break;
      position += result.bytesRead;
      const plaintext = decipher.update(buffer.subarray(0, result.bytesRead));
      if (plaintext.length) {
        // eslint-disable-next-line no-await-in-loop
        await output.write(plaintext);
      }
    }
    const tail = decipher.final();
    if (tail.length) await output.write(tail);
  } catch (error) {
    await fs.unlink(outputPath).catch(() => {});
    throw new Error(`Backup authentication failed: ${error.message}`);
  } finally {
    key.fill(0);
    await input.close().catch(() => {});
    await output.close().catch(() => {});
  }
}

module.exports = { encryptFile, decryptFile, MAGIC, HEADER_BYTES };

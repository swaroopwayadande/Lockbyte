'use strict';

const fs = require('fs/promises');
const path = require('path');
const config = require('../../config');
const logger = require('../../config/logger');
const ApiError = require('../../utils/ApiError');
const { randomId } = require('../crypto');

const ROOT = config.storage.root;
const DIRS = {
  quarantine: path.join(ROOT, 'quarantine'),
  files: path.join(ROOT, 'files'),
  temp: path.join(ROOT, 'temp'),
};

async function ensureDirectories() {
  await Promise.all(Object.values(DIRS).map((dir) => fs.mkdir(dir, { recursive: true })));
}

/**
 * Resolve a storage path from an internally-generated storage name.
 * The supplied name is validated against a strict pattern so a malicious DB
 * value or request parameter can never escape the storage root.
 */
function resolvePath(kind, storageName) {
  if (!DIRS[kind]) throw ApiError.internal('Invalid storage area');
  const pattern = kind === 'temp'
    ? /^[a-f0-9]{32}\.upload$/
    : /^[a-f0-9]{32}\.enc$/;
  if (typeof storageName !== 'string' || !pattern.test(storageName)) {
    throw ApiError.internal('Invalid storage name');
  }
  const resolved = path.resolve(DIRS[kind], storageName);
  if (!resolved.startsWith(`${path.resolve(DIRS[kind])}${path.sep}`)) {
    throw ApiError.internal('Path traversal attempt blocked');
  }
  return resolved;
}

function generateStorageName() {
  return `${randomId(16)}.enc`;
}

async function writeFile(kind, storageName, buffer) {
  await ensureDirectories();
  const target = resolvePath(kind, storageName);
  await fs.writeFile(target, buffer, { flag: 'wx', mode: 0o600 });
  return target;
}

async function readFile(kind, storageName) {
  return fs.readFile(resolvePath(kind, storageName));
}

async function moveToFiles(quarantineName, finalName) {
  await ensureDirectories();
  await fs.rename(resolvePath('quarantine', quarantineName), resolvePath('files', finalName));
}

/** Move encrypted bytes between the two permanent areas (e.g. on rescan). */
async function moveFile(fromKind, fromName, toKind, toName) {
  await ensureDirectories();
  await fs.rename(resolvePath(fromKind, fromName), resolvePath(toKind, toName));
}

async function deleteTemp(tempName) {
  await deleteFile('temp', tempName);
}

async function deleteFile(kind, storageName) {
  try {
    await fs.unlink(resolvePath(kind, storageName));
  } catch (error) {
    if (error.code !== 'ENOENT') {
      logger.warn('Failed to delete stored file', { kind, reason: error.message });
    }
  }
}

module.exports = { ensureDirectories, resolvePath, generateStorageName, writeFile, readFile, moveToFiles, moveFile, deleteFile, deleteTemp, DIRS };

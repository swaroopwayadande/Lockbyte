'use strict';

const fsp = require('fs/promises');
const path = require('path');
const { TOOL_NAME, TOOL_VERSION, MANIFEST_SUFFIX } = require('./constants');
const { IntegrityError, BackupError } = require('./errors');
const { atomicWriteJson, readJsonFile, sanitizeForLog } = require('./util');

const MANIFEST_FORMAT = 'lockbyte-backup-manifest';
const MANIFEST_VERSION = 1;

function buildManifest({
  archive,
  createdAt = new Date().toISOString(),
  appVersion = 'unknown',
  hostname,
  platform,
  mongo,
  storage,
  config,
  engine = 'native',
}) {
  const collections = (mongo.collections || []).map((collection) => ({
    name: collection.name,
    type: collection.type || 'collection',
    count: collection.count || 0,
  }));
  return {
    format: MANIFEST_FORMAT,
    manifestVersion: MANIFEST_VERSION,
    archive,
    createdAt,
    hostname: hostname || 'unknown',
    platform: platform || `${process.platform}-${process.arch}`,
    tool: { name: TOOL_NAME, version: TOOL_VERSION },
    app: { name: 'lockbyte', version: appVersion },
    engine,
    mongo: {
      database: mongo.database,
      collectionCount: collections.length,
      totalDocuments: collections.reduce((sum, item) => sum + item.count, 0),
      collections,
    },
    storage: {
      fileCount: Number(storage.fileCount) || 0,
      totalBytes: Number(storage.totalBytes) || 0,
    },
    config: {
      fileCount: (config.files || []).length,
      files: [...(config.files || [])],
      includeSecrets: Boolean(config.includeSecrets),
    },
    payload: { format: 'tar.gz', sha256: null, bytes: null, tarBytes: null },
  };
}

function isNonNegativeInt(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

function validateManifest(manifest, { requireFinalPayload = true } = {}) {
  const fail = (message) => {
    throw new IntegrityError(`Invalid backup manifest: ${message}`, { code: 'MANIFEST' });
  };
  if (!manifest || typeof manifest !== 'object') fail('manifest is not an object');
  if (manifest.format !== MANIFEST_FORMAT) fail('unknown manifest format');
  if (manifest.manifestVersion !== MANIFEST_VERSION) fail('unsupported manifest version');
  if (typeof manifest.archive !== 'string' || !manifest.archive.endsWith('.lbbackup')) fail('invalid archive name');
  if (typeof manifest.createdAt !== 'string' || Number.isNaN(Date.parse(manifest.createdAt))) fail('invalid createdAt');
  if (typeof manifest.hostname !== 'string' || !manifest.hostname) fail('missing hostname');
  if (!manifest.tool || typeof manifest.tool.version !== 'string') fail('missing tool version');
  if (!manifest.app || typeof manifest.app.version !== 'string') fail('missing app version');
  if (!manifest.mongo || typeof manifest.mongo.database !== 'string' || !manifest.mongo.database) fail('missing mongo database');
  if (!Array.isArray(manifest.mongo.collections)) fail('missing collection list');
  if (!isNonNegativeInt(manifest.mongo.collectionCount)) fail('invalid collectionCount');
  if (!isNonNegativeInt(manifest.mongo.totalDocuments)) fail('invalid totalDocuments');
  if (manifest.mongo.collectionCount !== manifest.mongo.collections.length) fail('collectionCount does not match collection list');
  const names = new Set();
  let total = 0;
  for (const collection of manifest.mongo.collections) {
    if (!collection || typeof collection.name !== 'string' || !collection.name) fail('invalid collection name');
    if (names.has(collection.name)) fail(`duplicate collection name: ${collection.name}`);
    names.add(collection.name);
    if (!isNonNegativeInt(collection.count)) fail(`invalid document count for ${collection.name}`);
    if (collection.type !== 'collection' && collection.type !== 'view') fail(`invalid collection type for ${collection.name}`);
    total += collection.count;
  }
  if (total !== manifest.mongo.totalDocuments) fail('totalDocuments does not match collection counts');
  if (!manifest.storage || !isNonNegativeInt(manifest.storage.fileCount) || !isNonNegativeInt(manifest.storage.totalBytes)) {
    fail('invalid storage counts');
  }
  if (!manifest.config || !Array.isArray(manifest.config.files) || !isNonNegativeInt(manifest.config.fileCount)) {
    fail('invalid config file list');
  }
  if (manifest.config.fileCount !== manifest.config.files.length) fail('config fileCount mismatch');
  for (const file of manifest.config.files) {
    if (typeof file !== 'string' || file.includes('\0') || path.isAbsolute(file) || file.split('/').includes('..')) {
      fail(`invalid config file path: ${file}`);
    }
  }
  if (!manifest.payload || manifest.payload.format !== 'tar.gz') fail('invalid payload description');
  if (!manifest.payload || !isNonNegativeInt(manifest.payload.bytes)) fail('invalid payload size');
  if (requireFinalPayload) {
    if (!/^[a-f0-9]{64}$/.test(String(manifest.payload.sha256 || ''))) fail('invalid payload SHA-256');
    if (!isNonNegativeInt(manifest.payload.tarBytes)) fail('invalid uncompressed payload size');
  } else if (manifest.payload.sha256 !== null) {
    // The embedded copy intentionally carries a null hash because the hash
    // of the archive cannot be known until after the tar is built.
    if (!/^[a-f0-9]{64}$/.test(String(manifest.payload.sha256))) fail('invalid payload SHA-256');
  }
  return true;
}

function finalizeManifest(manifest, payload) {
  return {
    ...manifest,
    payload: {
      format: 'tar.gz',
      sha256: payload.sha256,
      bytes: payload.bytes,
      tarBytes: payload.tarBytes,
    },
  };
}

function manifestSidecarPath(archivePath) {
  if (!archivePath.endsWith('.lbbackup')) throw new BackupError(`Archive path must end with .lbbackup: ${archivePath}`);
  return `${archivePath}${MANIFEST_SUFFIX.slice('.lbbackup'.length)}`;
}

async function writeManifestSidecar(archivePath, manifest) {
  validateManifest(manifest, { requireFinalPayload: true });
  await atomicWriteJson(manifestSidecarPath(archivePath), manifest, 0o600);
}

async function readManifestSidecar(archivePath) {
  try {
    const manifest = await readJsonFile(manifestSidecarPath(archivePath));
    validateManifest(manifest, { requireFinalPayload: true });
    return manifest;
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

function manifestCore(manifest) {
  return {
    archive: manifest.archive,
    createdAt: manifest.createdAt,
    hostname: manifest.hostname,
    platform: manifest.platform,
    tool: manifest.tool,
    app: manifest.app,
    engine: manifest.engine,
    mongo: manifest.mongo,
    storage: manifest.storage,
    config: manifest.config,
  };
}

function manifestSummary(manifest) {
  return sanitizeForLog({
    archive: manifest.archive,
    createdAt: manifest.createdAt,
    hostname: manifest.hostname,
    appVersion: manifest.app?.version,
    toolVersion: manifest.tool?.version,
    database: manifest.mongo?.database,
    collections: manifest.mongo?.collectionCount,
    documents: manifest.mongo?.totalDocuments,
    storageFiles: manifest.storage?.fileCount,
    storageBytes: manifest.storage?.totalBytes,
    configFiles: manifest.config?.fileCount,
    includesSecrets: Boolean(manifest.config?.includeSecrets),
    payloadSha256: manifest.payload?.sha256,
    payloadBytes: manifest.payload?.bytes,
  });
}

module.exports = {
  MANIFEST_FORMAT,
  MANIFEST_VERSION,
  buildManifest,
  validateManifest,
  finalizeManifest,
  manifestSidecarPath,
  writeManifestSidecar,
  readManifestSidecar,
  manifestCore,
  manifestSummary,
};

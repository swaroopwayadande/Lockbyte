'use strict';

const crypto = require('crypto');
const fsp = require('fs/promises');
const path = require('path');
const { TOOL_NAME, TOOL_VERSION, STATE_FILE } = require('./constants');
const { BackupError } = require('./errors');
const { atomicWriteJson, sanitizeForLog, safeErrorMessage } = require('./util');
const { manifestSummary } = require('./manifest');

const STATE_VERSION = 1;
const MAX_JOBS = 200;

function statePath(destination) {
  return path.join(destination, STATE_FILE);
}

function defaultState({ destination, engine = 'native' } = {}) {
  const now = new Date().toISOString();
  return {
    version: STATE_VERSION,
    tool: { name: TOOL_NAME, version: TOOL_VERSION },
    initializedAt: null,
    createdAt: now,
    updatedAt: now,
    destination: destination || null,
    engine,
    lastBackup: null,
    lastVerify: null,
    lastRestore: null,
    lastPrune: null,
    backups: {},
    jobs: [],
  };
}

async function readState(destination, { tolerateMissing = true } = {}) {
  const file = statePath(destination);
  let raw;
  try {
    raw = await fsp.readFile(file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT' && tolerateMissing) return defaultState({ destination });
    throw new BackupError(`Unable to read backup state: ${error.message}`, { code: 'STATE', cause: error });
  }
  let state;
  try {
    state = JSON.parse(raw);
  } catch (error) {
    throw new BackupError(
      `Backup state file is corrupt (${file}). Refusing to overwrite it. ` +
        `Move it aside or run "init --force" to reset state; existing archives are not deleted.`,
      { code: 'STATE_CORRUPT', cause: error }
    );
  }
  if (!state || typeof state !== 'object' || state.version !== STATE_VERSION) {
    throw new BackupError(`Backup state has an unsupported format: ${file}`, { code: 'STATE_CORRUPT' });
  }
  if (!state.backups || typeof state.backups !== 'object') state.backups = {};
  if (!Array.isArray(state.jobs)) state.jobs = [];
  if (!state.destination) state.destination = destination;
  return state;
}

async function writeState(destination, state) {
  state.updatedAt = new Date().toISOString();
  state.tool = { name: TOOL_NAME, version: TOOL_VERSION };
  if (state.jobs.length > MAX_JOBS) state.jobs = state.jobs.slice(0, MAX_JOBS);
  await atomicWriteJson(statePath(destination), state, 0o600);
  return state;
}

function beginJob(state, { type, command, archive = null, options = {} } = {}) {
  const job = {
    id: crypto.randomUUID(),
    type,
    command: command || type,
    status: 'running',
    startedAt: new Date().toISOString(),
    finishedAt: null,
    durationMs: null,
    pid: process.pid,
    hostname: require('os').hostname(),
    archive: archive || null,
    options: sanitizeForLog(options),
    result: null,
    error: null,
  };
  state.jobs.unshift(job);
  return job;
}

function finishJob(state, job, { status = 'success', error = null, result = null } = {}) {
  job.status = status;
  job.finishedAt = new Date().toISOString();
  job.durationMs = Math.max(0, Date.parse(job.finishedAt) - Date.parse(job.startedAt));
  if (error) {
    job.error = {
      code: error.code || 'ERROR',
      message: safeErrorMessage(error),
    };
  }
  if (result !== null && result !== undefined) job.result = sanitizeForLog(result);
  return job;
}

function recordBackup(state, { manifest, archivePath, sizeBytes, verification, sidecarPath }) {
  const name = path.basename(archivePath);
  const summary = manifestSummary(manifest);
  const now = new Date().toISOString();
  state.backups[name] = {
    name,
    createdAt: manifest.createdAt,
    archivePath,
    sidecarPath: sidecarPath || null,
    sizeBytes,
    engine: manifest.engine || 'native',
    verified: Boolean(verification?.ok),
    verifiedAt: verification?.ok ? now : null,
    verification: verification
      ? {
          ok: Boolean(verification.ok),
          checkedAt: verification.checkedAt || now,
          storageFiles: verification.storageFiles,
          collectionDocuments: verification.collectionDocuments,
        }
      : null,
    manifest: summary,
    manual: /-manual\.lbbackup$/.test(name),
  };
  state.lastBackup = {
    name,
    createdAt: manifest.createdAt,
    completedAt: now,
    sizeBytes,
    verified: Boolean(verification?.ok),
    database: manifest.mongo.database,
    collections: manifest.mongo.collectionCount,
    documents: manifest.mongo.totalDocuments,
    storageFiles: manifest.storage.fileCount,
    storageBytes: manifest.storage.totalBytes,
    includesSecrets: Boolean(manifest.config.includeSecrets),
  };
  return state.backups[name];
}

function recordVerify(state, { archivePath, ok, error, result = null }) {
  const name = path.basename(archivePath);
  const now = new Date().toISOString();
  if (state.backups[name]) {
    state.backups[name].verified = Boolean(ok);
    state.backups[name].verifiedAt = ok ? now : state.backups[name].verifiedAt;
    state.backups[name].verification = {
      ok: Boolean(ok),
      checkedAt: now,
      error: ok ? null : safeErrorMessage(error),
    };
  }
  state.lastVerify = {
    name,
    checkedAt: now,
    ok: Boolean(ok),
    error: ok ? null : safeErrorMessage(error),
    result: result ? sanitizeForLog(result) : null,
  };
}

function recordRestore(state, summary) {
  state.lastRestore = {
    archive: summary.archive,
    restoredAt: new Date().toISOString(),
    dryRun: Boolean(summary.dryRun),
    target: summary.target || null,
    mongoDatabase: summary.mongoDatabase || null,
    mongoDocuments: summary.mongo?.documentsInserted ?? null,
    filesCopied: summary.files?.fileCount ?? null,
    filesBytes: summary.files?.bytes ?? null,
  };
}

function recordPrune(state, summary) {
  state.lastPrune = {
    prunedAt: new Date().toISOString(),
    dryRun: Boolean(summary.dryRun),
    deleted: summary.deleted || [],
    kept: summary.kept || [],
    errors: summary.errors || [],
  };
  for (const name of summary.deleted || []) {
    delete state.backups[name];
  }
}

function inspectState(state) {
  const backups = Object.values(state.backups || {});
  return {
    version: state.version,
    initializedAt: state.initializedAt,
    updatedAt: state.updatedAt,
    destination: state.destination,
    engine: state.engine,
    archivesTracked: backups.length,
    bytesTracked: backups.reduce((sum, item) => sum + (item.sizeBytes || 0), 0),
    lastBackup: state.lastBackup,
    lastVerify: state.lastVerify,
    lastRestore: state.lastRestore,
    lastPrune: state.lastPrune,
    recentJobs: (state.jobs || []).slice(0, 10),
  };
}

module.exports = {
  STATE_VERSION,
  statePath,
  defaultState,
  readState,
  writeState,
  beginJob,
  finishJob,
  recordBackup,
  recordVerify,
  recordRestore,
  recordPrune,
  inspectState,
};

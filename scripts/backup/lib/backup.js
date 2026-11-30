'use strict';

const crypto = require('crypto');
const fs = require('fs/promises');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');
const run = promisify(execFile);

const { encryptFile, decryptFile } = require('./crypto');
const { dumpMongo, restoreMongo } = require('./mongo');

const REPO = path.resolve(__dirname, '../..');
const STATE_FILE = '.lockbyte-backup-state.json';
const LOCK_FILE = '.lock';

function settings() {
  const destination = path.resolve(process.env.BACKUP_DESTINATION || path.join(REPO, 'backups'));
  const storageRoot = path.resolve(process.env.STORAGE_ROOT || path.join(REPO, 'server/storage'));
  if (destination.startsWith(`${storageRoot}${path.sep}`)) {
    throw new Error('Backup destination must not be inside the storage root');
  }
  return {
    destination,
    storageRoot,
    mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/lockbyte',
    dbName: process.env.MONGODB_DB_NAME || 'lockbyte',
    passphrase: readPassphrase(),
    retentionDaily: Number(process.env.BACKUP_RETENTION_DAILY || 7),
    retentionWeekly: Number(process.env.BACKUP_RETENTION_WEEKLY || 4),
  };
}

function readPassphrase() {
  if (process.env.LOCKBYTE_BACKUP_PASSPHRASE) return process.env.LOCKBYTE_BACKUP_PASSPHRASE;
  if (process.env.LOCKBYTE_BACKUP_PASSPHRASE_FILE) {
    return require('fs').readFileSync(process.env.LOCKBYTE_BACKUP_PASSPHRASE_FILE, 'utf8').trim();
  }
  throw new Error('Set LOCKBYTE_BACKUP_PASSPHRASE or LOCKBYTE_BACKUP_PASSPHRASE_FILE');
}

function statePath(destination) {
  return path.join(destination, STATE_FILE);
}

async function readState(destination) {
  try {
    return JSON.parse(await fs.readFile(statePath(destination), 'utf8'));
  } catch {
    return { version: 1, jobs: [], restores: [] };
  }
}

async function writeState(destination, state) {
  await fs.mkdir(destination, { recursive: true });
  const file = statePath(destination);
  await fs.writeFile(file, JSON.stringify(state, null, 2), { mode: 0o600 });
}

async function withLock(destination, work) {
  await fs.mkdir(destination, { recursive: true });
  const lock = path.join(destination, LOCK_FILE);
  try {
    const raw = await fs.readFile(lock, 'utf8');
    const pid = Number(raw.trim());
    if (pid && (pid === process.pid || process.kill(pid, 0) === true)) {
      throw new Error(`Another backup is running (PID ${pid})`);
    }
  } catch (error) {
    if (error.code === 'ESRCH' || error.code === 'ENOENT') {
      // stale lock or no lock file
    } else throw error;
  }
  await fs.writeFile(lock, String(process.pid), { mode: 0o600 });
  try {
    return await work();
  } finally {
    await fs.unlink(lock).catch(() => {});
  }
}

async function sha256File(file) {
  const hash = crypto.createHash('sha256');
  for await (const chunk of require('fs').createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

async function copyDir(source, target) {
  try {
    await fs.access(source);
  } catch {
    return 0;
  }
  await fs.cp(source, target, { recursive: true, dereference: false });
  let count = 0;
  let bytes = 0;
  const walk = async (dir) => {
    for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) await walk(full);
      else if (entry.isFile()) { count += 1; bytes += (await fs.stat(full)).size; }
    }
  };
  await walk(target);
  return { count, bytes };
}

async function buildStaging(settingsObj, staging) {
  await fs.mkdir(path.join(staging, 'storage'), { recursive: true });
  await fs.mkdir(path.join(staging, 'config'), { recursive: true });
  const files = await copyDir(path.join(settingsObj.storageRoot, 'files'), path.join(staging, 'storage/files'));
  const quarantine = await copyDir(path.join(settingsObj.storageRoot, 'quarantine'), path.join(staging, 'storage/quarantine'));
  // temp/ is intentionally excluded: it holds disposable upload buffers.

  const includeNames = ['.env.example', 'docker-compose.yml'];
  if (String(process.env.BACKUP_INCLUDE_SECRETS || '').toLowerCase() === 'true') includeNames.push('.env');
  for (const name of includeNames) {
    const source = path.join(REPO, name);
    if (await fs.access(source).then(() => true, () => false)) {
      await fs.copyFile(source, path.join(staging, 'config', name));
    }
  }
  for (const name of ['clamav']) {
    const source = path.join(REPO, 'deploy', name);
    if (await fs.access(source).then(() => true, () => false)) {
      await fs.cp(source, path.join(staging, 'config', name), { recursive: true });
    }
  }

  let collections = {};
  if (String(process.env.BACKUP_SKIP_DB || '').toLowerCase() !== 'true') {
    collections = await dumpMongo({
      uri: settingsObj.mongoUri,
      dbName: settingsObj.dbName,
      outputDir: staging,
    });
  } else {
    await fs.mkdir(path.join(staging, 'mongo'), { recursive: true });
  }

  return { collections, fileCount: (files?.count || 0) + (quarantine?.count || 0), fileBytes: (files?.bytes || 0) + (quarantine?.bytes || 0) };
}

function timestampName() {
  return `${new Date().toISOString().replace(/[:.]/g, '-')}.lbbackup`;
}

async function backup({ manual = false } = {}) {
  const cfg = settings();
  return withLock(cfg.destination, async () => {
    const state = await readState(cfg.destination);
    const name = timestampName();
    const archivePath = path.join(cfg.destination, name);
    const staging = await fs.mkdtemp(path.join(os.tmpdir(), 'lockbyte-backup-'));
    const tarDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lockbyte-tar-'));
    const tarPath = path.join(tarDir, 'payload.tar.gz');
    const job = {
      id: crypto.randomUUID(), name, createdAt: new Date().toISOString(), type: manual ? 'manual' : 'scheduled',
      status: 'RUNNING', verified: false, sizeBytes: 0, sha256: null, error: null,
    };
    try {
      const summary = await buildStaging(cfg, staging);
      const manifest = {
        tool: 'lockbyte-backup',
        version: 1,
        createdAt: job.createdAt,
        hostname: os.hostname(),
        app: 'Lockbyte',
        mongo: { database: cfg.dbName, collections: summary.collections },
        files: { count: summary.fileCount, bytes: summary.fileBytes },
        configIncluded: ['config/'],
        note: 'Encrypted file storage only .env.example and deployment config are included by default.',
      };
      await fs.writeFile(path.join(staging, 'manifest.json'), JSON.stringify(manifest, null, 2), { mode: 0o600 });
      await run('tar', ['-czf', tarPath, '-C', staging, '.'], { maxBuffer: 16 * 1024 * 1024 });
      await encryptFile(tarPath, archivePath, cfg.passphrase);
      job.sizeBytes = (await fs.stat(archivePath)).size;

      const verified = await verifyFile(archivePath, cfg.passphrase);
      if (!verified.ok) throw new Error(`Verification failed: ${verified.error}`);
      job.sha256 = verified.sha256;
      job.manifest = verified.manifest;
      job.verified = true;
      job.status = 'SUCCESS';
      job.completedAt = new Date().toISOString();
    } catch (error) {
      job.status = 'FAILED';
      job.error = error.message;
      job.completedAt = new Date().toISOString();
      await fs.unlink(archivePath).catch(() => {});
    } finally {
      await fs.rm(staging, { recursive: true, force: true }).catch(() => {});
      await fs.rm(tarDir, { recursive: true, force: true }).catch(() => {});
    }
    state.jobs.push(job);
    await writeState(cfg.destination, state);
    if (job.status === 'FAILED') throw new Error(job.error);
    return job;
  });
}

async function safeEntries(tarPath) {
  const { stdout } = await run('tar', ['-tzf', tarPath], { maxBuffer: 32 * 1024 * 1024 });
  const entries = stdout.split('\n').filter(Boolean);
  for (const entry of entries) {
    const normalized = entry.replace(/^\.\//, '');
    if (normalized.startsWith('/') || /^[a-zA-Z]:/.test(normalized) || normalized.split('/').includes('..')) {
      throw new Error(`Unsafe path in backup archive: ${entry.slice(0, 160)}`);
    }
  }
  return entries;
}

async function verifyFile(archivePath, passphrase) {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'lockbyte-verify-'));
  const tarPath = path.join(temp, 'payload.tar.gz');
  try {
    await decryptFile(archivePath, tarPath, passphrase);
    const entries = await safeEntries(tarPath);
    await run('tar', ['-xzf', tarPath, '-C', temp]);
    const manifest = JSON.parse(await fs.readFile(path.join(temp, 'manifest.json'), 'utf8'));
    if (!entries.some((e) => e.replace(/^\.\//, '') === 'manifest.json')) throw new Error('manifest.json missing');
    if (!entries.some((e) => e.replace(/^\.\//, '').startsWith('mongo/'))) throw new Error('Mongo dump missing');
    return { ok: true, sha256: await sha256File(tarPath), manifest, entries: entries.length, sizeBytes: (await fs.stat(archivePath)).size };
  } catch (error) {
    return { ok: false, error: error.message };
  } finally {
    await fs.rm(temp, { recursive: true, force: true }).catch(() => {});
  }
}

async function verify(name) {
  const cfg = settings();
  const archivePath = path.join(cfg.destination, path.basename(name));
  const result = await verifyFile(archivePath, cfg.passphrase);
  const state = await readState(cfg.destination);
  const job = state.jobs.find((j) => j.name === path.basename(name));
  if (result.ok && job && job.sha256 && job.sha256 !== result.sha256) {
    result.ok = false;
    result.error = 'Archive hash does not match the recorded job';
  }
  return result;
}

async function list() {
  const cfg = settings();
  const state = await readState(cfg.destination);
  return state.jobs.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

async function restore({ name, target, dryRun = false, drop = false, force = false, restoreMongoData = true }) {
  const cfg = settings();
  const archivePath = path.join(cfg.destination, path.basename(name));
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'lockbyte-restore-'));
  const tarPath = path.join(temp, 'payload.tar.gz');
  const record = { id: crypto.randomUUID(), name, target: target || null, dryRun, startedAt: new Date().toISOString(), status: 'RUNNING' };
  try {
    const verified = await verifyFile(archivePath, cfg.passphrase);
    if (!verified.ok) throw new Error(verified.error);
    // verifyFile works in its own temp directory; decrypt again into ours.
    await decryptFile(archivePath, tarPath, cfg.passphrase);
    await run('tar', ['-xzf', tarPath, '-C', temp], { maxBuffer: 32 * 1024 * 1024 });
    const extracted = path.join(temp, 'storage');
    const summary = { manifest: verified.manifest, mongo: null, files: null };
    if (!dryRun) {
      if (restoreMongoData) {
        summary.mongo = await restoreMongo({
          uri: process.env.RESTORE_MONGODB_URI || cfg.mongoUri,
          dbName: cfg.dbName,
          inputDir: temp,
          drop,
        });
      }
      const destination = target ? path.resolve(target) : cfg.storageRoot;
      if (destination === cfg.storageRoot && !force) {
        throw new Error('Refusing to overwrite live storage; use --force or --target <dir>');
      }
      if (force && destination === cfg.storageRoot) {
        for (const area of ['files', 'quarantine']) {
          const live = path.join(destination, area);
          if (await fs.access(live).then(() => true, () => false)) {
            await fs.rename(live, `${live}.pre-restore-${Date.now()}`);
          }
        }
      }
      await fs.mkdir(destination, { recursive: true });
      summary.files = await copyDir(extracted, destination);
    }
    record.status = dryRun ? 'DRY_RUN' : 'SUCCESS';
    record.summary = summary;
    const state = await readState(cfg.destination);
    state.restores.push(record);
    await writeState(cfg.destination, state);
    return record;
  } catch (error) {
    record.status = 'FAILED';
    record.error = error.message;
    const state = await readState(cfg.destination);
    state.restores.push(record);
    await writeState(cfg.destination, state);
    throw error;
  } finally {
    await fs.rm(temp, { recursive: true, force: true }).catch(() => {});
  }
}

async function prune() {
  const cfg = settings();
  const state = await readState(cfg.destination);
  const jobs = state.jobs.filter((job) => job.status === 'SUCCESS');
  const dailyKeep = jobs.slice(-cfg.retentionDaily).map((job) => job.name);
  const weeklyCandidates = jobs.filter((job) => new Date(job.createdAt).getUTCDay() === 0).slice(-cfg.retentionWeekly).map((job) => job.name);
  const keep = new Set([...dailyKeep, ...weeklyCandidates]);
  const removed = [];
  for (const job of state.jobs) {
    if (keep.has(job.name)) continue;
    // Only remove files this tool created with a valid name.
    if (!/^\d{4}-\d{2}-\d{2}T[\d-]+\.lbbackup$/.test(job.name)) continue;
    // eslint-disable-next-line no-await-in-loop
    await fs.unlink(path.join(cfg.destination, job.name)).catch(() => {});
    removed.push(job.name);
  }
  state.jobs = state.jobs.filter((job) => !removed.includes(job.name));
  await writeState(cfg.destination, state);
  return { kept: [...keep], removed };
}

async function status() {
  const cfg = settings();
  const state = await readState(cfg.destination);
  const success = state.jobs.filter((job) => job.status === 'SUCCESS');
  const failed = state.jobs.filter((job) => job.status === 'FAILED');
  return {
    destination: cfg.destination,
    lastSuccess: success.at(-1) || null,
    lastFailure: failed.at(-1) || null,
    totalBackups: state.jobs.length,
    failedBackups: failed.length,
    restores: state.restores.length,
    nextScheduled: 'Daily (configure with a cron or systemd timer)',
    retention: { daily: cfg.retentionDaily, weekly: cfg.retentionWeekly },
  };
}

module.exports = { settings, backup, verify, list, restore, prune, status, verifyFile, readState, withLock, safeEntries };

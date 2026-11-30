'use strict';

const crypto = require('crypto');
const fsp = require('fs/promises');
const os = require('os');
const path = require('path');
const { LOCK_FILE, TOOL_NAME, TOOL_VERSION } = require('./constants');
const { LockError, BackupError } = require('./errors');
const { ensurePrivateDir, sleep } = require('./util');

function lockPath(destination) {
  return path.join(destination, LOCK_FILE);
}

function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
}

async function readLockInfo(destination) {
  const file = lockPath(destination);
  try {
    const raw = await fsp.readFile(file, 'utf8');
    const stat = await fsp.stat(file);
    let info = null;
    try {
      info = JSON.parse(raw);
    } catch {
      info = null;
    }
    return { raw, stat, info };
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw new BackupError(`Unable to inspect lock file: ${error.message}`, { code: 'LOCK', cause: error });
  }
}

function lockAgeMs(lockInfo) {
  return Math.max(0, Date.now() - lockInfo.stat.mtimeMs);
}

function lockLooksStale(lockInfo, staleMs) {
  if (!lockInfo) return true;
  const age = lockAgeMs(lockInfo);
  if (age > staleMs) return true;
  const info = lockInfo.info;
  if (!info || typeof info !== 'object') return false;
  if (info.hostname === os.hostname() && Number.isInteger(info.pid)) {
    return !isPidAlive(info.pid);
  }
  return false;
}

function describeHolder(lockInfo) {
  if (!lockInfo?.info) return { hostname: null, pid: null, startedAt: null, ageMs: lockInfo ? lockAgeMs(lockInfo) : null };
  return {
    hostname: lockInfo.info.hostname || null,
    pid: lockInfo.info.pid || null,
    startedAt: lockInfo.info.startedAt || null,
    command: lockInfo.info.command || null,
    ageMs: lockAgeMs(lockInfo),
  };
}

async function acquireLock(destination, { staleMs = 6 * 60 * 60 * 1000, command = 'backup' } = {}) {
  await ensurePrivateDir(destination);
  const file = lockPath(destination);
  const token = crypto.randomBytes(16).toString('hex');
  const payload = {
    tool: TOOL_NAME,
    version: TOOL_VERSION,
    pid: process.pid,
    hostname: os.hostname(),
    startedAt: new Date().toISOString(),
    command,
    token,
  };

  for (let attempt = 0; attempt < 3; attempt += 1) {
    let handle = null;
    try {
      handle = await fsp.open(file, 'wx', 0o600);
      await handle.writeFile(`${JSON.stringify(payload)}\n`);
      await handle.sync();
      await handle.close();
      handle = null;
      let released = false;
      return {
        path: file,
        token,
        info: payload,
        async release() {
          if (released) return;
          released = true;
          try {
            const current = await readLockInfo(destination);
            if (!current) return;
            if (current.info && current.info.token !== token) return;
            if (!current.info && current.raw.trim() !== JSON.stringify(payload)) return;
            await fsp.unlink(file);
          } catch {
            /* best effort release */
          }
        },
      };
    } catch (error) {
      try {
        await handle?.close();
      } catch {
        /* ignore */
      }
      if (error.code !== 'EEXIST') {
        throw new BackupError(`Unable to create lock file ${file}: ${error.message}`, { code: 'LOCK', cause: error });
      }
      const existing = await readLockInfo(destination);
      if (!existing) {
        await sleep(25);
        continue;
      }
      if (!lockLooksStale(existing, staleMs)) {
        const holder = describeHolder(existing);
        throw new LockError(
          `Another backup job is already running (pid=${holder.pid || 'unknown'}, host=${holder.hostname || 'unknown'}, ` +
            `started=${holder.startedAt || 'unknown'}). If this is wrong, remove ${file}.`,
          { holder }
        );
      }
      // Re-read immediately before deleting so we do not remove a lock that
      // was just replaced by another process.
      const current = await readLockInfo(destination);
      if (!current) continue;
      if (current.raw !== existing.raw || current.stat.ino !== existing.stat.ino) continue;
      try {
        await fsp.unlink(file);
      } catch (unlinkError) {
        if (unlinkError.code !== 'ENOENT') throw unlinkError;
      }
      await sleep(25);
    }
  }
  throw new LockError(`Unable to acquire backup lock after several attempts: ${file}`);
}

async function inspectLock(destination, { staleMs = 6 * 60 * 60 * 1000 } = {}) {
  const info = await readLockInfo(destination);
  if (!info) return { locked: false, stale: false, holder: null, path: lockPath(destination) };
  const stale = lockLooksStale(info, staleMs);
  return { locked: !stale, stale, holder: describeHolder(info), path: lockPath(destination) };
}

module.exports = { lockPath, acquireLock, inspectLock, readLockInfo, isPidAlive };

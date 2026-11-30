'use strict';

const crypto = require('crypto');
const fs = require('fs');
const fsp = require('fs/promises');
const os = require('os');
const path = require('path');
const readline = require('readline');
const { spawn } = require('child_process');
const { BackupError } = require('./errors');

const SECRET_KEY_RE = /pass(?:phrase|word)|secret|token|authorization|cookie|master[_-]?key|private[_-]?key|api[_-]?key/i;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function sha256Hex(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

async function hashFile(filePath) {
  const hash = crypto.createHash('sha256');
  let bytes = 0;
  const stream = fs.createReadStream(filePath, { highWaterMark: 1024 * 1024 });
  for await (const chunk of stream) {
    hash.update(chunk);
    bytes += chunk.length;
  }
  return { sha256: hash.digest('hex'), bytes };
}

function formatBytes(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n < 0) return String(bytes);
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];
  let value = n;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value >= 10 || unit === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[unit]}`;
}

function formatDuration(ms) {
  const n = Number(ms);
  if (!Number.isFinite(n) || n < 0) return String(ms);
  if (n < 1000) return `${Math.round(n)}ms`;
  const seconds = n / 1000;
  if (seconds < 60) return `${seconds.toFixed(1)}s`;
  const minutes = Math.floor(seconds / 60);
  return `${minutes}m ${Math.round(seconds % 60)}s`;
}

function expandHome(value) {
  if (typeof value !== 'string') return value;
  if (value === '~') return os.homedir();
  if (value.startsWith('~/')) return path.join(os.homedir(), value.slice(2));
  return value;
}

function boolValue(value, fallback = false) {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value === 'boolean') return value;
  return ['true', '1', 'yes', 'on'].includes(String(value).trim().toLowerCase());
}

function positiveInt(value, fallback, { min = 0, max = Number.MAX_SAFE_INTEGER, name = 'value' } = {}) {
  if (value === undefined || value === null || value === '') return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new BackupError(`${name} must be an integer between ${min} and ${max}`, { code: 'CONFIG' });
  }
  return n;
}

function isInside(parent, child) {
  const rel = path.relative(path.resolve(parent), path.resolve(child));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

/** True only for strict descendants (not the directory itself). */
function isStrictlyInside(parent, child) {
  const rel = path.relative(path.resolve(parent), path.resolve(child));
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

/**
 * Validate a path that will be written under a root. Rejects absolute paths,
 * traversal, NUL bytes, backslashes and control characters.
 */
function assertSafeRelativePath(relativePath) {
  if (typeof relativePath !== 'string' || relativePath.length === 0) {
    throw new BackupError('Archive contains an empty or invalid path', { code: 'PATH_TRAVERSAL' });
  }
  if (relativePath.includes('\0') || relativePath.includes('\\')) {
    throw new BackupError(`Archive path contains a forbidden character: ${JSON.stringify(relativePath)}`, {
      code: 'PATH_TRAVERSAL',
    });
  }
  // Reject control characters, including embedded newlines that can be used
  // to confuse tar listing output.
  if (/[\x00-\x1f\x7f]/.test(relativePath)) {
    throw new BackupError('Archive path contains control characters', { code: 'PATH_TRAVERSAL' });
  }
  if (path.isAbsolute(relativePath) || /^[A-Za-z]:/.test(relativePath)) {
    throw new BackupError(`Archive path is absolute: ${relativePath}`, { code: 'PATH_TRAVERSAL' });
  }
  const parts = relativePath.split('/');
  for (const part of parts) {
    if (part === '..') {
      throw new BackupError(`Archive path contains traversal: ${relativePath}`, { code: 'PATH_TRAVERSAL' });
    }
  }
}

function normalizeTarName(name) {
  let value = name;
  while (value.startsWith('./')) value = value.slice(2);
  if (value === '.') value = '';
  value = value.replace(/\/+$/, '');
  return value;
}

function parseEnvFile(contents) {
  const result = {};
  const lines = String(contents).split(/\r?\n/);
  for (const rawLine of lines) {
    let line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    if (line.startsWith('export ')) line = line.slice(7).trim();
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
      if (rawLine.includes('"')) {
        value = value.replace(/\\n/g, '\n').replace(/\\r/g, '\r').replace(/\\"/g, '"');
      }
    } else {
      const hash = value.indexOf(' #');
      if (hash !== -1) value = value.slice(0, hash).trim();
    }
    result[key] = value;
  }
  return result;
}

async function readEnvFileIfExists(filePath) {
  try {
    const contents = await fsp.readFile(filePath, 'utf8');
    return parseEnvFile(contents);
  } catch (error) {
    if (error.code === 'ENOENT') return {};
    throw error;
  }
}

async function ensureDir(dirPath, mode = 0o700) {
  await fsp.mkdir(dirPath, { recursive: true, mode });
  try {
    const stat = await fsp.stat(dirPath);
    if (!stat.isDirectory()) throw new BackupError(`${dirPath} is not a directory`, { code: 'FILESYSTEM' });
    // Only tighten permissions on directories we create; do not widen or
    // unexpectedly modify an existing shared directory.
    if ((stat.mode & 0o077) !== 0) {
      await fsp.chmod(dirPath, mode);
    }
  } catch (error) {
    if (error instanceof BackupError) throw error;
    throw new BackupError(`Unable to secure directory ${dirPath}: ${error.message}`, { code: 'FILESYSTEM', cause: error });
  }
}

async function ensurePrivateDir(dirPath) {
  await ensureDir(dirPath, 0o700);
}

async function createTempDir(parent, prefix = 'lockbyte-backup-') {
  if (parent) await ensurePrivateDir(parent);
  const dir = await fsp.mkdtemp(path.join(parent || os.tmpdir(), prefix));
  await fsp.chmod(dir, 0o700);
  return dir;
}

async function atomicWriteFile(filePath, data, mode = 0o600) {
  const dir = path.dirname(filePath);
  await ensureDir(dir, 0o700);
  const tmp = path.join(dir, `.${path.basename(filePath)}.tmp-${process.pid}-${crypto.randomBytes(6).toString('hex')}`);
  const handle = await fsp.open(tmp, 'wx', mode);
  try {
    await handle.writeFile(data);
    await handle.sync();
  } finally {
    await handle.close();
  }
  await fsp.rename(tmp, filePath);
  try {
    await fsp.chmod(filePath, mode);
  } catch {
    /* chmod is best effort on unusual filesystems */
  }
  // Best-effort directory fsync so the rename is durable.
  try {
    const dirHandle = await fsp.open(dir, 'r');
    try {
      await dirHandle.sync();
    } finally {
      await dirHandle.close();
    }
  } catch {
    /* not supported everywhere */
  }
}

async function atomicWriteJson(filePath, value, mode = 0o600) {
  await atomicWriteFile(filePath, `${JSON.stringify(value, null, 2)}\n`, mode);
}

async function readJsonFile(filePath) {
  const raw = await fsp.readFile(filePath, 'utf8');
  try {
    return JSON.parse(raw);
  } catch (error) {
    throw new BackupError(`Unable to parse JSON file ${filePath}: ${error.message}`, { code: 'INVALID_JSON', cause: error });
  }
}

async function statMode(filePath) {
  const stat = await fsp.stat(filePath);
  return stat.mode & 0o777;
}

async function assertPrivateFile(filePath, label = 'file') {
  const stat = await fsp.stat(filePath);
  if (!stat.isFile()) throw new BackupError(`${label} is not a regular file: ${filePath}`, { code: 'FILESYSTEM' });
  const mode = stat.mode & 0o777;
  if ((mode & 0o077) !== 0) {
    throw new BackupError(
      `${label} must have mode 0600 (found ${mode.toString(8).padStart(3, '0')}): ${filePath}\n` +
        `Fix it with: chmod 600 ${JSON.stringify(filePath)}`,
      { code: 'PERMISSIONS' }
    );
  }
  return stat;
}

/**
 * Walk a tree without following symlinks. By default symlinks and special
 * files cause an error (fail closed for storage roots).
 */
async function walkTree(root, { rejectSymlinks = true, includeDirs = false } = {}) {
  const out = [];
  async function visit(dir, relDir) {
    let entries;
    try {
      entries = await fsp.readdir(dir, { withFileTypes: true });
    } catch (error) {
      if (error.code === 'ENOENT') return;
      throw error;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const rel = relDir ? `${relDir}/${entry.name}` : entry.name;
      const abs = path.join(dir, entry.name);
      if (entry.isSymbolicLink()) {
        if (rejectSymlinks) {
          throw new BackupError(`Refusing to process symbolic link: ${abs}`, { code: 'SYMLINK' });
        }
        out.push({ path: abs, relative: rel, type: 'symlink', size: 0 });
        continue;
      }
      if (entry.isDirectory()) {
        if (includeDirs) out.push({ path: abs, relative: rel, type: 'dir', size: 0 });
        await visit(abs, rel);
        continue;
      }
      if (entry.isFile()) {
        const stat = await fsp.lstat(abs);
        out.push({ path: abs, relative: rel, type: 'file', size: stat.size, mode: stat.mode & 0o777 });
        continue;
      }
      if (rejectSymlinks) {
        throw new BackupError(`Refusing to process special file: ${abs}`, { code: 'SPECIAL_FILE' });
      }
      out.push({ path: abs, relative: rel, type: 'special', size: 0 });
    }
  }
  await visit(root, '');
  return out;
}

async function countTree(root) {
  let files = 0;
  let bytes = 0;
  const entries = await walkTree(root, { rejectSymlinks: true });
  for (const entry of entries) {
    if (entry.type === 'file') {
      files += 1;
      bytes += entry.size;
    }
  }
  return { files, bytes };
}

async function *readLines(filePath) {
  const stream = fs.createReadStream(filePath, { encoding: 'utf8' });
  const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });
  try {
    for await (const line of rl) yield line;
  } finally {
    rl.close();
    stream.destroy();
  }
}

/** Best-effort secure deletion. SSD/CoW filesystems cannot guarantee it. */
async function secureDeleteFile(filePath) {
  try {
    const stat = await fsp.lstat(filePath);
    if (!stat.isFile()) return;
    if (stat.size > 0) {
      const handle = await fsp.open(filePath, 'r+');
      try {
        const chunk = Buffer.alloc(Math.min(1024 * 1024, stat.size));
        let remaining = stat.size;
        let position = 0;
        while (remaining > 0) {
          const len = Math.min(chunk.length, remaining);
          await handle.write(chunk.subarray(0, len), 0, len, position);
          position += len;
          remaining -= len;
        }
        await handle.sync();
      } finally {
        await handle.close();
      }
    }
    await fsp.unlink(filePath);
  } catch (error) {
    if (error.code !== 'ENOENT') {
      try {
        await fsp.unlink(filePath);
      } catch {
        /* best effort */
      }
    }
  }
}

async function secureRemoveTree(root) {
  let entries;
  try {
    entries = await fsp.readdir(root, { withFileTypes: true });
  } catch (error) {
    if (error.code === 'ENOENT') return;
    throw error;
  }
  for (const entry of entries) {
    const abs = path.join(root, entry.name);
    if (entry.isDirectory() && !entry.isSymbolicLink()) {
      // eslint-disable-next-line no-await-in-loop
      await secureRemoveTree(abs);
    } else {
      // eslint-disable-next-line no-await-in-loop
      await secureDeleteFile(abs);
    }
  }
  try {
    await fsp.rmdir(root);
  } catch {
    /* best effort */
  }
}

async function freeBytes(targetPath) {
  try {
    const stat = await fsp.statfs(targetPath);
    return Number(stat.bavail) * Number(stat.bsize);
  } catch (error) {
    const result = await runCommand('df', ['-Pk', targetPath], { timeoutMs: 10000 });
    if (result.code !== 0) {
      throw new BackupError(`Unable to determine free disk space for ${targetPath}`, { code: 'DISK', cause: error });
    }
    const lines = result.stdout.trim().split(/\r?\n/);
    const fields = lines[lines.length - 1].trim().split(/\s+/);
    const kb = Number(fields[3]);
    if (!Number.isFinite(kb)) throw new BackupError('Unable to parse df output', { code: 'DISK' });
    return kb * 1024;
  }
}

async function assertFreeSpace(targetPath, requiredBytes, { label = 'operation' } = {}) {
  const free = await freeBytes(targetPath);
  if (free < requiredBytes) {
    throw new BackupError(
      `Not enough free space for ${label} at ${targetPath}: need ${formatBytes(requiredBytes)}, ` +
        `available ${formatBytes(free)}`,
      { code: 'DISK_FULL', details: { requiredBytes, freeBytes: free } }
    );
  }
  return free;
}

function redactMongoUri(uri) {
  if (typeof uri !== 'string') return uri;
  let out = uri.replace(/(mongodb(?:\+srv)?:\/\/)([^@/\s]+)@/gi, (_match, prefix) => `${prefix}[REDACTED]@`);
  out = out.replace(/([?&](?:password|passphrase|secret|token|authMechanismProperties)=)[^&\s]*/gi, '$1[REDACTED]');
  return out;
}

function redactText(value) {
  if (typeof value !== 'string') return value;
  let out = redactMongoUri(value);
  out = out.replace(/\b(LOCKBYTE_BACKUP_PASSPHRASE|RESTIC_PASSWORD|FILE_ENCRYPTION_MASTER_KEY)\s*=\s*[^\s]+/g, '$1=[REDACTED]');
  out = out.replace(/\b(passphrase|password|secret|token)\s*[:=]\s*("[^"]*"|'[^']*'|\S+)/gi, '$1=[REDACTED]');
  return out;
}

/** Recursively redact secret-bearing keys and mongo URIs for logs/state. */
function sanitizeForLog(value, depth = 0) {
  if (value == null) return value;
  if (depth > 8) return '[TRUNCATED]';
  if (typeof value === 'string') {
    const redacted = redactText(value);
    return redacted.length > 2000 ? `${redacted.slice(0, 2000)}…` : redacted;
  }
  if (typeof value !== 'object') return value;
  if (value instanceof Error) {
    return { name: value.name, message: redactText(value.message), code: value.code };
  }
  if (Array.isArray(value)) return value.map((item) => sanitizeForLog(item, depth + 1));
  const out = {};
  for (const [key, item] of Object.entries(value)) {
    if (SECRET_KEY_RE.test(key)) {
      out[key] = '[REDACTED]';
    } else {
      out[key] = sanitizeForLog(item, depth + 1);
    }
  }
  return out;
}

function timestampForArchive(date = new Date()) {
  const iso = date.toISOString(); // YYYY-MM-DDTHH:mm:ss.sssZ
  return `${iso.slice(0, 4)}${iso.slice(5, 7)}${iso.slice(8, 10)}T${iso.slice(11, 13)}${iso.slice(14, 16)}${iso.slice(17, 19)}Z`;
}

function archiveFileName(date = new Date(), { manual = false } = {}) {
  return `${timestampForArchive(date)}${manual ? '-manual' : ''}.lbbackup`;
}

function parseArchiveName(name) {
  if (typeof name !== 'string') return null;
  const match = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z(-manual)?\.lbbackup$/.exec(name);
  if (!match) return null;
  const date = new Date(
    Date.UTC(
      Number(match[1]),
      Number(match[2]) - 1,
      Number(match[3]),
      Number(match[4]),
      Number(match[5]),
      Number(match[6])
    )
  );
  if (Number.isNaN(date.getTime())) return null;
  // Reject impossible dates that JS silently rolls over (e.g. month 13).
  const canonical = timestampForArchive(date);
  if (canonical !== `${match[1]}${match[2]}${match[3]}T${match[4]}${match[5]}${match[6]}Z`) return null;
  return {
    name,
    timestamp: `${match[1]}${match[2]}${match[3]}T${match[4]}${match[5]}${match[6]}Z`,
    date,
    manual: Boolean(match[7]),
    baseName: name.slice(0, -'.lbbackup'.length),
  };
}

function isoWeekKey(date) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/**
 * Spawn a command without a shell. Captures bounded stdout/stderr.
 * @returns {Promise<{code:number, stdout:string, stderr:string}>}
 */
function runCommand(command, args = [], { cwd, env, input, timeoutMs = 0, maxOutput = 64 * 1024 * 1024 } = {}) {
  return new Promise((resolve, reject) => {
    let child;
    try {
      child = spawn(command, args, {
        cwd,
        env: env ? { ...process.env, ...env } : process.env,
        stdio: ['pipe', 'pipe', 'pipe'],
      });
    } catch (error) {
      reject(new BackupError(`Unable to run ${command}: ${error.message}`, { code: 'COMMAND', cause: error }));
      return;
    }
    let stdout = '';
    let stderr = '';
    let stdoutBytes = 0;
    let stderrBytes = 0;
    let timedOut = false;
    const timer = timeoutMs
      ? setTimeout(() => {
          timedOut = true;
          child.kill('SIGKILL');
        }, timeoutMs)
      : null;

    child.stdout.on('data', (chunk) => {
      stdoutBytes += chunk.length;
      if (stdoutBytes <= maxOutput) stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk) => {
      stderrBytes += chunk.length;
      if (stderrBytes <= maxOutput) stderr += chunk.toString('utf8');
    });
    child.on('error', (error) => {
      if (timer) clearTimeout(timer);
      reject(new BackupError(`Unable to run ${command}: ${error.message}`, { code: 'COMMAND', cause: error }));
    });
    child.on('close', (code) => {
      if (timer) clearTimeout(timer);
      if (timedOut) {
        reject(new BackupError(`${command} timed out after ${timeoutMs}ms`, { code: 'COMMAND_TIMEOUT' }));
        return;
      }
      resolve({ code: code == null ? 1 : code, stdout, stderr });
    });
    if (input !== undefined) {
      child.stdin.end(input);
    } else {
      child.stdin.end();
    }
  });
}

/** Spawn a command and stream stdout into a file with mode 0600. */
async function runToFile(command, args, outputPath, { cwd, env, timeoutMs = 0 } = {}) {
  await ensureDir(path.dirname(outputPath), 0o700);
  return new Promise((resolve, reject) => {
    const out = fs.createWriteStream(outputPath, { mode: 0o600 });
    const child = spawn(command, args, {
      cwd,
      env: env ? { ...process.env, ...env } : process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stderr = '';
    let settled = false;
    const timer = timeoutMs
      ? setTimeout(() => {
          child.kill('SIGKILL');
        }, timeoutMs)
      : null;
    const fail = (error) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      out.destroy();
      reject(error);
    };
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
      if (stderr.length > 64 * 1024) stderr = stderr.slice(-64 * 1024);
    });
    child.on('error', (error) => fail(new BackupError(`Unable to run ${command}: ${error.message}`, { code: 'COMMAND', cause: error })));
    child.stdout.pipe(out);
    child.on('close', (code) => {
      if (settled) return;
      out.end(() => {
        settled = true;
        if (timer) clearTimeout(timer);
        if (code !== 0) {
          reject(new BackupError(`${command} exited with code ${code}${stderr ? `: ${redactText(stderr.trim())}` : ''}`, { code: 'COMMAND' }));
        } else {
          resolve();
        }
      });
    });
    out.on('error', (error) => fail(new BackupError(`Unable to write ${outputPath}: ${error.message}`, { code: 'FILESYSTEM', cause: error })));
  });
}

function safeErrorMessage(error) {
  if (!error) return 'Unknown error';
  return redactText(error.message || String(error));
}

function parseJsonSafe(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

module.exports = {
  sleep,
  sha256Hex,
  hashFile,
  formatBytes,
  formatDuration,
  expandHome,
  boolValue,
  positiveInt,
  isInside,
  isStrictlyInside,
  assertSafeRelativePath,
  normalizeTarName,
  parseEnvFile,
  readEnvFileIfExists,
  ensureDir,
  ensurePrivateDir,
  createTempDir,
  atomicWriteFile,
  atomicWriteJson,
  readJsonFile,
  statMode,
  assertPrivateFile,
  walkTree,
  countTree,
  readLines,
  secureDeleteFile,
  secureRemoveTree,
  freeBytes,
  assertFreeSpace,
  redactMongoUri,
  redactText,
  sanitizeForLog,
  timestampForArchive,
  archiveFileName,
  parseArchiveName,
  isoWeekKey,
  runCommand,
  runToFile,
  safeErrorMessage,
  parseJsonSafe,
};

'use strict';

const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const zlib = require('zlib');
const { pipeline } = require('stream/promises');
const { BackupError, IntegrityError } = require('./errors');
const {
  assertSafeRelativePath,
  ensurePrivateDir,
  normalizeTarName,
  runCommand,
  secureDeleteFile,
  walkTree,
} = require('./util');

const TAR_TIMEOUT_MS = 4 * 60 * 60 * 1000;

const TAR_COMMON = ['--numeric-owner', '--format=gnu'];

function tarEntryType(char) {
  switch (char) {
    case '-':
      return 'file';
    case 'd':
      return 'dir';
    case 'l':
      return 'symlink';
    case 'h':
      return 'hardlink';
    case 'c':
      return 'char-device';
    case 'b':
      return 'block-device';
    case 'p':
      return 'fifo';
    case 's':
      return 'socket';
    default:
      return 'unknown';
  }
}

/**
 * Create a tar.gz from a staging directory plus the live storage root.
 * The storage root is appended to the tar so files are never copied or
 * hard-linked (and therefore never modified by secure cleanup).
 */
async function createTarGz({ stagingDir, storageRoot, outputPath, logger }) {
  await ensurePrivateDir(path.dirname(outputPath));
  const tarPath = path.join(path.dirname(outputPath), `.${path.basename(outputPath)}.${process.pid}.tar`);
  try {
    await fsp.rm(tarPath, { force: true });

    let result = await runCommand('tar', ['-cf', tarPath, ...TAR_COMMON, '-C', stagingDir, '.'], {
      timeoutMs: TAR_TIMEOUT_MS,
    });
    if (result.code !== 0) {
      throw new BackupError(`tar failed while archiving staging data: ${result.stderr.trim()}`, { code: 'TAR' });
    }

    let storageStat = null;
    try {
      storageStat = await fsp.lstat(storageRoot);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    if (storageStat) {
      if (storageStat.isSymbolicLink() || !storageStat.isDirectory()) {
        throw new BackupError(`Storage root must be a real directory (not a symlink): ${storageRoot}`, { code: 'STORAGE' });
      }
      // Transform ./foo -> storage/foo while keeping the live tree in place.
      result = await runCommand(
        'tar',
        ['-rf', tarPath, ...TAR_COMMON, '-C', storageRoot, '--transform=s#^\\.#storage#', '.'],
        { timeoutMs: TAR_TIMEOUT_MS }
      );
      if (result.code !== 0) {
        throw new BackupError(`tar failed while archiving the storage root: ${result.stderr.trim()}`, { code: 'TAR' });
      }
    }

    const tarStat = await fsp.stat(tarPath);
    const hash = require('crypto').createHash('sha256');
    await pipeline(
      fs.createReadStream(tarPath),
      zlib.createGzip({ level: 9 }),
      fs.createWriteStream(outputPath, { flags: 'wx', mode: 0o600 })
    );
    await fsp.chmod(outputPath, 0o600);
    // Re-hash the uncompressed tar for a cheap consistency check while the
    // stream is still on disk (before secure deletion).
    const stream = fs.createReadStream(tarPath);
    for await (const chunk of stream) hash.update(chunk);
    const tarSha = hash.digest('hex');
    const outStat = await fsp.stat(outputPath);
    logger?.debug?.('Created tar.gz payload', {
      tarBytes: tarStat.size,
      gzipBytes: outStat.size,
      tarSha256: tarSha,
    });
    return { outputPath, tarBytes: tarStat.size, bytes: outStat.size, tarSha256: tarSha };
  } catch (error) {
    await fsp.rm(outputPath, { force: true });
    throw error;
  } finally {
    // The uncompressed tar contains config/Mongo data; remove it securely.
    await secureDeleteFile(tarPath);
  }
}

function parseTarListing(stdout) {
  const entries = [];
  const seenFiles = new Set();
  const lines = stdout.split(/\r?\n/);
  for (const line of lines) {
    if (!line) continue;
    const match = /^([-dlhcbps])([rwxsStT-]{9})\s+\S+\s+(\d+)\s+\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:\s+[+-]\d{4})?\s+(.*)$/.exec(
      line
    );
    if (!match) {
      throw new IntegrityError(`Unable to parse tar listing line safely: ${JSON.stringify(line.slice(0, 200))}`, {
        code: 'TAR_LISTING',
      });
    }
    const type = tarEntryType(match[1]);
    if (type !== 'file' && type !== 'dir') {
      throw new IntegrityError(`Archive contains a forbidden entry type (${type}); symlinks, hardlinks and special files are rejected`, {
        code: 'UNSAFE_ARCHIVE',
      });
    }
    const size = Number(match[3]);
    if (!Number.isSafeInteger(size) || size < 0) throw new IntegrityError('Archive contains an invalid entry size');
    const rawName = match[4];
    const name = normalizeTarName(rawName);
    if (!name) {
      if (type !== 'dir') throw new IntegrityError('Archive contains a non-directory entry with an empty name');
      continue;
    }
    assertSafeRelativePath(name);
    if (type === 'file') {
      if (seenFiles.has(name)) throw new IntegrityError(`Archive contains duplicate file entry: ${name}`, { code: 'UNSAFE_ARCHIVE' });
      seenFiles.add(name);
    }
    entries.push({ name, rawName, type, size });
    if (entries.length > 2_000_000) throw new IntegrityError('Archive contains too many entries', { code: 'UNSAFE_ARCHIVE' });
  }
  return entries;
}

async function listTarEntries(tarGzPath) {
  const result = await runCommand(
    'tar',
    ['-tvzf', tarGzPath, '--numeric-owner', '--full-time', '--quoting-style=literal'],
    { timeoutMs: TAR_TIMEOUT_MS, maxOutput: 512 * 1024 * 1024 }
  );
  if (result.code !== 0) {
    throw new IntegrityError(`Unable to list backup payload: ${result.stderr.trim()}`, { code: 'TAR' });
  }
  return parseTarListing(result.stdout);
}

/**
 * Extract into a fresh temporary directory after validating every entry.
 * Defense in depth: reject non-file/dir entries and unsafe names before tar
 * runs, then walk the result and reject symlinks/escapes.
 */
async function extractTarSafely({ tarGzPath, destination, logger }) {
  await ensurePrivateDir(destination);
  const existing = await fsp.readdir(destination);
  if (existing.length) throw new BackupError('Extraction destination is not empty', { code: 'EXTRACT' });

  const entries = await listTarEntries(tarGzPath);
  const listedFiles = new Map();
  for (const entry of entries) {
    if (entry.type === 'file') listedFiles.set(entry.name, entry.size);
  }

  const result = await runCommand(
    'tar',
    [
      '-xzf',
      tarGzPath,
      '-C',
      destination,
      '--no-same-owner',
      '--no-same-permissions',
      '--no-overwrite-dir',
      '--no-acls',
      '--no-selinux',
      '--no-xattrs',
      '--delay-directory-restore',
    ],
    { timeoutMs: TAR_TIMEOUT_MS }
  );
  if (result.code !== 0) {
    throw new IntegrityError(`Unable to extract backup payload: ${result.stderr.trim()}`, { code: 'TAR_EXTRACT' });
  }

  const walked = await walkTree(destination, { rejectSymlinks: true });
  const extractedFiles = new Map();
  for (const entry of walked) {
    if (entry.type !== 'file') continue;
    extractedFiles.set(entry.relative, entry.size);
    // Restored files may contain secrets (config .env) or encrypted file
    // material. Make them owner-only regardless of the source mode.
    // eslint-disable-next-line no-await-in-loop
    await fsp.chmod(path.join(destination, entry.relative), 0o600);
  }
  const extractedDirs = walked.filter((entry) => entry.type === 'dir');
  for (const dir of extractedDirs) {
    // eslint-disable-next-line no-await-in-loop
    await fsp.chmod(path.join(destination, dir.relative), 0o700);
  }

  if (extractedFiles.size !== listedFiles.size) {
    throw new IntegrityError(
      `Extracted file count (${extractedFiles.size}) does not match tar listing (${listedFiles.size})`,
      { code: 'EXTRACT' }
    );
  }
  for (const [name, size] of listedFiles) {
    if (!extractedFiles.has(name)) throw new IntegrityError(`Archive entry was not extracted: ${name}`, { code: 'EXTRACT' });
    if (extractedFiles.get(name) !== size) {
      throw new IntegrityError(`Extracted size mismatch for ${name}: expected ${size}, got ${extractedFiles.get(name)}`, {
        code: 'EXTRACT',
      });
    }
  }

  const realDest = await fsp.realpath(destination);
  for (const entry of walked) {
    const real = await fsp.realpath(path.join(destination, entry.relative));
    if (real !== realDest && !real.startsWith(`${realDest}${path.sep}`)) {
      throw new IntegrityError(`Extracted path escaped the destination: ${entry.relative}`, { code: 'PATH_TRAVERSAL' });
    }
  }

  let bytes = 0;
  for (const size of extractedFiles.values()) bytes += size;
  logger?.debug?.('Extracted and validated tar payload', { files: extractedFiles.size, bytes });
  return { entries, files: [...extractedFiles.keys()], fileCount: extractedFiles.size, bytes };
}

module.exports = { createTarGz, listTarEntries, parseTarListing, extractTarSafely };

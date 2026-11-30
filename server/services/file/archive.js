'use strict';

const fs = require('fs/promises');
const { execFile } = require('child_process');
const { promisify } = require('util');
const path = require('path');
const config = require('../../config');
const ApiError = require('../../utils/ApiError');

const execFileAsync = promisify(execFile);

const ARCHIVE_EXTENSIONS = new Set(['zip', '7z', 'tar', 'gz', 'tgz', 'bz2', 'xz', 'jar', 'apk']);
const NESTED_EXTENSIONS = new Set([...ARCHIVE_EXTENSIONS, 'rar', 'iso', 'dmg']);

function bad(message, details) {
  return ApiError.badRequest(message, details);
}

function isUnsafePath(name) {
  if (!name) return true;
  if (name.startsWith('/') || name.startsWith('\\')) return true;
  if (/^[a-zA-Z]:[\\/]/.test(name)) return true;
  return name.split(/[\\/]+/).some((part) => part === '..');
}

function archiveExtension(name) {
  return path.extname(name).replace(/^\./, '').toLowerCase();
}

/**
 * Parse the ZIP central directory without extracting anything. This is enough
 * to enforce entry-count, expanded-size, compression-ratio, encryption,
 * symlink, path-traversal and nested-archive limits.
 */
async function inspectZip(filePath, size) {
  const handle = await fs.open(filePath, 'r');
  try {
    const tailLength = Math.min(size, 65_557);
    const tail = Buffer.alloc(tailLength);
    await handle.read(tail, 0, tailLength, size - tailLength);

    let eocd = -1;
    for (let i = tail.length - 22; i >= 0; i -= 1) {
      if (tail.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw bad('ZIP archive is malformed (no end-of-central-directory record)');

    let entries = tail.readUInt16LE(eocd + 10);
    let cdSize = tail.readUInt32LE(eocd + 12);
    let cdOffset = tail.readUInt32LE(eocd + 16);

    // ZIP64 support: locate the ZIP64 EOCD record via the locator.
    if (entries === 0xffff || cdOffset === 0xffffffff || cdSize === 0xffffffff) {
      const locatorOffset = size - tailLength + eocd - 20;
      if (locatorOffset >= 0) {
        const locator = Buffer.alloc(20);
        await handle.read(locator, 0, 20, locatorOffset);
        if (locator.readUInt32LE(0) === 0x07064b50) {
          const z64Offset = Number(locator.readBigUInt64LE(8));
          const z64 = Buffer.alloc(56);
          await handle.read(z64, 0, 56, z64Offset);
          if (z64.readUInt32LE(0) === 0x06064b50) {
            entries = Number(z64.readBigUInt64LE(32));
            cdSize = Number(z64.readBigUInt64LE(40));
            cdOffset = Number(z64.readBigUInt64LE(48));
          }
        }
      }
    }

    if (entries > config.archive.maxEntries) {
      throw bad(`Archive contains too many entries (limit ${config.archive.maxEntries})`);
    }
    if (cdOffset + cdSize > size) throw bad('ZIP archive central directory is out of bounds');

    const cd = Buffer.alloc(cdSize);
    await handle.read(cd, 0, cdSize, cdOffset);

    let offset = 0;
    let totalUncompressed = 0;
    let encrypted = false;
    let symlinks = 0;
    const nested = [];
    const seen = [];

    for (let i = 0; i < entries; i += 1) {
      if (offset + 46 > cd.length || cd.readUInt32LE(offset) !== 0x02014b50) {
        throw bad('ZIP archive central directory is malformed');
      }
      const flags = cd.readUInt16LE(offset + 8);
      const compressedSize = cd.readUInt32LE(offset + 20);
      const uncompressedSize = cd.readUInt32LE(offset + 24);
      const nameLength = cd.readUInt16LE(offset + 28);
      const extraLength = cd.readUInt16LE(offset + 30);
      const commentLength = cd.readUInt16LE(offset + 32);
      const externalAttributes = cd.readUInt32LE(offset + 38);
      const name = cd.subarray(offset + 46, offset + 46 + nameLength).toString('utf8');

      if (flags & 0x1) encrypted = true;
      const mode = externalAttributes >>> 16;
      if ((mode & 0o170000) === 0o120000) symlinks += 1;
      if (isUnsafePath(name)) throw bad('Archive contains an unsafe path', { entry: name.slice(0, 120) });
      if (uncompressedSize > config.archive.maxExpandedBytes) {
        throw bad(`Archive entry exceeds the expanded-size limit (${Math.round(config.archive.maxExpandedBytes / 1024 / 1024)}MB)`);
      }
      totalUncompressed += uncompressedSize;
      if (totalUncompressed > config.archive.maxExpandedBytes) {
        throw bad(`Archive expands beyond the ${Math.round(config.archive.maxExpandedBytes / 1024 / 1024)}MB limit`);
      }
      const ext = archiveExtension(name);
      if (NESTED_EXTENSIONS.has(ext)) nested.push(name);
      seen.push({ name: name.slice(0, 160), size: uncompressedSize, compressedSize });
      offset += 46 + nameLength + extraLength + commentLength;
    }

    if (encrypted && !config.archive.allowEncrypted) {
      throw bad('Password-protected ZIP archives are not accepted because their contents cannot be inspected');
    }
    if (nested.length && config.archive.maxDepth <= 1) {
      throw bad('Nested archives are not accepted under the current archive policy', { nested: nested.slice(0, 5) });
    }
    if (symlinks > 0) throw bad('Archive contains symbolic links, which are not allowed');
    const ratio = size > 0 ? totalUncompressed / size : 0;
    if (ratio > config.archive.maxCompressionRatio) {
      throw bad(`Archive compression ratio ${ratio.toFixed(1)}:1 exceeds the ${config.archive.maxCompressionRatio}:1 limit`);
    }

    return {
      inspected: true,
      format: 'zip',
      entries: seen.length,
      expandedBytes: totalUncompressed,
      ratio: Number(ratio.toFixed(2)),
      encrypted,
      nestedArchives: nested.slice(0, 20),
      sample: seen.slice(0, 20),
    };
  } finally {
    await handle.close();
  }
}

/** Inspect non-ZIP archives with 7z when available. */
async function inspectWith7z(filePath, size) {
  let stdout;
  try {
    ({ stdout } = await execFileAsync('7z', ['l', '-slt', '-p-', '--', filePath], {
      timeout: config.archive.inspectionTimeoutMs,
      maxBuffer: 8 * 1024 * 1024,
      windowsHide: true,
    }));
  } catch (error) {
    if (error.code === 'ENOENT') {
      if (config.archive.requireInspection) {
        throw bad('Archive inspection tool (7z) is not available on this server; this archive cannot be accepted safely');
      }
      return { inspected: false, format: path.extname(filePath).slice(1), reason: '7z unavailable' };
    }
    throw bad('Archive could not be inspected', { reason: String(error.message).slice(0, 200) });
  }

  const lines = stdout.split(/\r?\n/);
  let inEntries = false;
  let entries = 0;
  let expandedBytes = 0;
  let encrypted = false;
  let symlinks = 0;
  let current = {};
  const nested = [];
  const sample = [];

  const flush = () => {
    if (!current.Path) return;
    const isFolder = current.Folder === '+';
    if (!isFolder) {
      entries += 1;
      const entrySize = Number(current.Size || 0);
      expandedBytes += Number.isFinite(entrySize) ? entrySize : 0;
      if (current.Encrypted === '+') encrypted = true;
      if (current['Symbolic Link'] === '+' || String(current.Attributes || '').startsWith('l')) symlinks += 1;
      if (isUnsafePath(current.Path)) throw bad('Archive contains an unsafe path', { entry: String(current.Path).slice(0, 120) });
      const ext = archiveExtension(current.Path);
      if (NESTED_EXTENSIONS.has(ext)) nested.push(current.Path);
      if (sample.length < 20) sample.push({ name: String(current.Path).slice(0, 160), size: entrySize });
    }
    current = {};
  };

  for (const line of lines) {
    if (line.startsWith('----------')) { inEntries = true; continue; }
    if (!inEntries) continue;
    if (!line.trim()) { flush(); continue; }
    const idx = line.indexOf(' = ');
    if (idx < 0) continue;
    const key = line.slice(0, idx).trim();
    const value = line.slice(idx + 3);
    if (key === 'Path' && current.Path) flush();
    current[key] = value;
  }
  flush();

  if (entries > config.archive.maxEntries) throw bad(`Archive contains too many entries (limit ${config.archive.maxEntries})`);
  if (expandedBytes > config.archive.maxExpandedBytes) {
    throw bad(`Archive expands beyond the ${Math.round(config.archive.maxExpandedBytes / 1024 / 1024)}MB limit`);
  }
  if (encrypted && !config.archive.allowEncrypted) {
    throw bad('Password-protected archives are not accepted because their contents cannot be inspected');
  }
  if (nested.length && config.archive.maxDepth <= 1) {
    throw bad('Nested archives are not accepted under the current archive policy', { nested: nested.slice(0, 5) });
  }
  if (symlinks > 0) throw bad('Archive contains symbolic links, which are not allowed');
  const ratio = size > 0 ? expandedBytes / size : 0;
  if (ratio > config.archive.maxCompressionRatio) {
    throw bad(`Archive compression ratio ${ratio.toFixed(1)}:1 exceeds the ${config.archive.maxCompressionRatio}:1 limit`);
  }

  return {
    inspected: true,
    format: path.extname(filePath).slice(1) || 'archive',
    entries,
    expandedBytes,
    ratio: Number(ratio.toFixed(2)),
    encrypted,
    nestedArchives: nested.slice(0, 20),
    sample,
  };
}

async function inspectArchive(filePath, extension, size) {
  if (extension === 'zip' || extension === 'jar' || extension === 'apk') return inspectZip(filePath, size);
  if (ARCHIVE_EXTENSIONS.has(extension)) return inspectWith7z(filePath, size);
  return null;
}

module.exports = { inspectArchive, inspectZip, isUnsafePath, ARCHIVE_EXTENSIONS };

'use strict';

const crypto = require('crypto');
const fs = require('fs/promises');
const { createReadStream } = require('fs');
const path = require('path');
const config = require('../../config');
const fileTypes = require('../../config/file-types');
const ApiError = require('../../utils/ApiError');
const { inspectArchive } = require('./archive');

const GENERIC_MIME = new Set(['', 'application/octet-stream', 'binary/octet-stream']);
const TEXT_MIME = /^(text\/|application\/(json|xml|x-yaml|yaml|rtf)$)/i;

function sanitizeFilename(filename) {
  if (typeof filename !== 'string') throw ApiError.badRequest('Invalid filename');
  // Strip any path components sent by the browser (path traversal defence).
  let name = filename.split(/[\\/]/).pop() || '';
  name = name.replace(/[\u0000-\u001f\u007f]/g, '');
  // Preserve the explicitly supported .env.example dotfile; strip other
  // leading dots so hidden files cannot be smuggled in.
  if (name.toLowerCase() !== '.env.example') name = name.replace(/^\.+/, '');
  name = name.replace(/[<>:"|?*]/g, '_');
  name = name.slice(0, 180).trim();
  if (!name || name === '.' || name === '..') throw ApiError.badRequest('Invalid filename');
  return name;
}

function getExtension(filename) {
  const ext = fileTypes.extensionOf(filename);
  if (!ext) throw ApiError.badRequest('File extension is missing');
  const meta = fileTypes.metaFor(ext);
  if (!meta) {
    throw ApiError.badRequest(`File type .${ext} is not allowed`, {
      allowed: config.storage.allowedExtensions.slice(0, 80),
    });
  }
  if (config.storage.deniedExtensions.includes(ext)) {
    throw ApiError.badRequest(`File type .${ext} is blocked by policy`);
  }
  if (!config.storage.allowedExtensions.includes(ext)) {
    throw ApiError.badRequest(`File type .${ext} is disabled by policy`, {
      category: meta.category,
    });
  }
  if (!fileTypes.categoryIsEnabled(meta.category, config.storage.categories)) {
    throw ApiError.badRequest(`The ${meta.category} file category is disabled by policy`);
  }
  if (meta.highRisk && !config.storage.highRiskEnabled) {
    throw ApiError.badRequest('High-risk executable/disk-image uploads are disabled by policy');
  }
  return ext;
}

function isProbablyUtf8(buffer) {
  const sample = buffer.subarray(0, Math.min(buffer.length, 8192));
  const text = sample.toString('utf8');
  // Detect replacement characters produced by invalid UTF-8 sequences.
  if (text.includes('\ufffd')) return false;
  // Reject binary-looking content with many control characters.
  const controls = text.match(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g);
  return !controls || controls.length < text.length * 0.01;
}

async function hashFile(filePath, buffer) {
  const hash = crypto.createHash('sha256');
  if (buffer) {
    hash.update(buffer);
    return { sha256: hash.digest('hex'), size: buffer.length };
  }
  let size = 0;
  for await (const chunk of createReadStream(filePath)) {
    size += chunk.length;
    hash.update(chunk);
  }
  return { sha256: hash.digest('hex'), size };
}

async function readHeader(filePath, buffer, bytes = 8192) {
  if (buffer) return buffer.subarray(0, Math.min(buffer.length, bytes));
  const handle = await fs.open(filePath, 'r');
  try {
    const header = Buffer.alloc(bytes);
    const { bytesRead } = await handle.read(header, 0, bytes, 0);
    return header.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}

/**
 * Validate extension, declared MIME, magic bytes, text content, archive
 * metadata and size. Returns metadata only; it does not scan or store.
 */
async function validateFile({ filePath, buffer, mimetype, originalname, size }, ownerId) {
  if (!filePath && !Buffer.isBuffer(buffer)) throw ApiError.badRequest('File is empty');
  if (buffer && buffer.length === 0) throw ApiError.badRequest('File is empty');
  const stat = filePath ? await fs.stat(filePath) : null;
  const actualSize = stat ? stat.size : buffer.length;
  if (actualSize === 0) throw ApiError.badRequest('File is empty');
  if (actualSize > config.storage.maxFileSizeBytes) {
    throw ApiError.badRequest(`File exceeds the ${Math.round(config.storage.maxFileSizeBytes / 1024 / 1024)}MB limit`);
  }
  if (typeof originalname !== 'string' || originalname.length > 500) throw ApiError.badRequest('Invalid filename');

  const safeName = sanitizeFilename(originalname);
  const extension = getExtension(safeName);
  const meta = fileTypes.metaFor(extension);
  const declaredMime = typeof mimetype === 'string' ? mimetype.split(';')[0].trim().toLowerCase() : '';
  const header = await readHeader(filePath, buffer);

  // Never trust the browser Content-Type, but reject an obviously wrong one.
  if (declaredMime && !GENERIC_MIME.has(declaredMime)) {
    const accepted = meta.declared.includes(declaredMime)
      || (meta.text && TEXT_MIME.test(declaredMime))
      || meta.magic.includes(declaredMime);
    if (!accepted) throw ApiError.badRequest('Declared MIME type does not match the file extension');
  }

  // file-type v22 is ESM-only; load it dynamically from this CommonJS service.
  const { fileTypeFromBuffer, fileTypeFromFile } = await import('file-type');
  const detected = filePath ? await fileTypeFromFile(filePath) : await fileTypeFromBuffer(buffer);
  const detectedMime = detected?.mime ? detected.mime.split(';')[0].trim().toLowerCase() : '';

  let signatureVerified = false;
  if (meta.text) {
    if (detectedMime && !meta.magic.includes(detectedMime) && !TEXT_MIME.test(detectedMime)) {
      throw ApiError.badRequest('Detected file type does not match the extension');
    }
    if (!isProbablyUtf8(header)) throw ApiError.badRequest('File content does not look like plain text');
    // For text formats there is no magic signature; passing the UTF-8/control
    // character check is the equivalent content verification.
    signatureVerified = true;
  } else if (detectedMime) {
    if (!meta.magic.includes(detectedMime)) {
      throw ApiError.badRequest(`Detected file type (${detectedMime}) does not match the extension`);
    }
    signatureVerified = true;
  } else if (meta.customMagic && fileTypes.CUSTOM_MAGIC[meta.customMagic]?.(header)) {
    signatureVerified = true;
  } else if (extension === 'bin') {
    // Arbitrary binaries have no portable signature. This is only reachable
    // when the high-risk category is explicitly enabled; the file is marked
    // as unverified and can never be previewed.
    signatureVerified = false;
  } else {
    throw ApiError.badRequest('Unable to determine file type from its signature');
  }

  // Inspect archive metadata (ZIP central directory or 7z listing) before
  // accepting the file. This also covers OOXML/ODF containers.
  const archiveExtensions = new Set(['zip', '7z', 'tar', 'gz', 'tgz', 'bz2', 'xz', 'jar', 'apk']);
  const zipContainers = new Set(['docx', 'xlsx', 'pptx', 'odt', 'ods', 'odp']);
  let archive = null;
  if (filePath && (archiveExtensions.has(extension) || zipContainers.has(extension))) {
    archive = await inspectArchive(filePath, extension, actualSize);
  }

  const { sha256, size: hashedSize } = await hashFile(filePath, buffer);
  if (hashedSize !== actualSize) throw ApiError.badRequest('File size changed during validation');

  const riskLevel = meta.highRisk ? 'high' : (meta.active || meta.category === 'archives') ? 'medium' : 'low';
  const previewPolicy = meta.highRisk || meta.active ? 'none' : meta.preview;
  const warning = meta.highRisk
    ? 'This is a high-risk file type. It will never be executed or previewed by Lockbyte. Download only if you trust the sender.'
    : meta.warning;

  return {
    originalName: safeName,
    extension,
    category: meta.category,
    label: meta.label,
    mimeType: detectedMime || (meta.magic[0] || 'text/plain'),
    declaredMime: declaredMime || null,
    signatureVerified,
    size: actualSize,
    sha256,
    ownerId,
    riskLevel,
    activeContent: meta.active,
    previewPolicy,
    warning,
    archive,
  };
}

module.exports = { sanitizeFilename, getExtension, validateFile, isProbablyUtf8 };

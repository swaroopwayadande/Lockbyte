'use strict';

const path = require('path');
const config = require('../../config');
const ApiError = require('../../utils/ApiError');

// Expected magic signatures. Extension, browser MIME and magic bytes must agree.
const MIME_BY_EXTENSION = {
  txt: ['text/plain', 'application/octet-stream'],
  csv: ['text/csv', 'application/octet-stream', 'text/plain'],
  json: ['application/json', 'text/plain', 'application/octet-stream'],
  pdf: ['application/pdf'],
  png: ['image/png'],
  jpg: ['image/jpeg'],
  jpeg: ['image/jpeg'],
  gif: ['image/gif'],
  webp: ['image/webp'],
  zip: ['application/zip', 'application/x-zip-compressed'],
  doc: ['application/msword'],
  docx: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  xls: ['application/vnd.ms-excel'],
  xlsx: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
  ppt: ['application/vnd.ms-powerpoint'],
  pptx: ['application/vnd.openxmlformats-officedocument.presentationml.presentation'],
};

// Extensions whose content is plain text (file-type returns null for these).
const TEXT_EXTENSIONS = new Set(['txt', 'csv', 'json']);

function sanitizeFilename(filename) {
  if (typeof filename !== 'string') throw ApiError.badRequest('Invalid filename');
  // Strip any path components sent by the browser (path traversal defence).
  let name = filename.split(/[\\/]/).pop() || '';
  name = name.replace(/[\u0000-\u001f\u007f]/g, '');
  name = name.replace(/^\.+/, '');
  name = name.replace(/[<>:"|?*]/g, '_');
  name = name.slice(0, 180).trim();
  if (!name || name === '.' || name === '..') throw ApiError.badRequest('Invalid filename');
  return name;
}

function getExtension(filename) {
  const ext = path.extname(filename).replace(/^\./, '').toLowerCase();
  if (!ext) throw ApiError.badRequest('File extension is missing');
  if (!config.storage.allowedExtensions.includes(ext)) {
    throw ApiError.badRequest(`File type .${ext} is not allowed`, { allowed: config.storage.allowedExtensions });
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

async function validateFile({ buffer, mimetype, originalname }, ownerId) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) throw ApiError.badRequest('File is empty');
  if (buffer.length > config.storage.maxFileSizeBytes) {
    throw ApiError.badRequest(`File exceeds the ${Math.round(config.storage.maxFileSizeBytes / 1024 / 1024)}MB limit`);
  }
  if (typeof originalname !== 'string' || originalname.length > 500) {
    throw ApiError.badRequest('Invalid filename');
  }

  const safeName = sanitizeFilename(originalname);
  const extension = getExtension(safeName);
  const declaredMime = typeof mimetype === 'string' ? mimetype.split(';')[0].trim().toLowerCase() : '';
  const allowedMimes = MIME_BY_EXTENSION[extension] || [];
  if (declaredMime && !allowedMimes.includes(declaredMime)) {
    throw ApiError.badRequest('Declared MIME type does not match the file extension');
  }

  // file-type v22 is ESM-only; load it dynamically from this CommonJS service.
  const { fileTypeFromBuffer } = await import('file-type');
  const detected = await fileTypeFromBuffer(buffer);
  if (TEXT_EXTENSIONS.has(extension)) {
    if (detected && !MIME_BY_EXTENSION[extension].includes(detected.mime)) {
      throw ApiError.badRequest('Detected file type does not match the extension');
    }
    if (!isProbablyUtf8(buffer)) throw ApiError.badRequest('File content does not look like plain text');
  } else if (!detected) {
    throw ApiError.badRequest('Unable to determine file type from its signature');
  } else if (!allowedMimes.includes(detected.mime)) {
    throw ApiError.badRequest(`Detected file type (${detected.mime}) does not match the extension`);
  }

  return {
    originalName: safeName,
    extension,
    mimeType: detected ? detected.mime : declaredMime || 'text/plain',
    size: buffer.length,
    sha256: require('crypto').createHash('sha256').update(buffer).digest('hex'),
    ownerId,
  };
}

module.exports = { sanitizeFilename, getExtension, validateFile, MIME_BY_EXTENSION };

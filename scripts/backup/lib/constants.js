'use strict';

const path = require('path');

const TOOL_NAME = 'lockbyte-backup';
const TOOL_VERSION = '1.0.0';
const FORMAT_NAME = 'lockbyte-backup';
const FORMAT_VERSION = 1;

// On-disk archive marker. Followed by a 1-byte format version and a
// 4-byte big-endian header length.
const MAGIC = Buffer.from('LBBACKUP', 'ascii');

const CHUNK_SIZE = 1024 * 1024; // 1 MiB plaintext per AES-256-GCM frame
const SALT_BYTES = 16;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const KEY_BYTES = 32;
const MAX_HEADER_BYTES = 16 * 1024 * 1024;

const SCRYPT = Object.freeze({
  N: 32768,
  r: 8,
  p: 1,
  keyLength: KEY_BYTES,
  maxmem: 128 * 1024 * 1024,
});

const ARCHIVE_SUFFIX = '.lbbackup';
const MANIFEST_SUFFIX = '.lbbackup.manifest.json';
const ARCHIVE_RE = /^(\d{8}T\d{6}Z)(-manual)?\.lbbackup$/;
const STATE_FILE = '.lockbyte-backup-state.json';
const LOCK_FILE = '.lockbyte-backup.lock';
const LOG_DIR = 'logs';
const RESTIC_REPO_DIR = 'restic-repo';

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const SERVER_DIR = path.join(REPO_ROOT, 'server');
const BACKUP_DIR = path.join(REPO_ROOT, 'scripts', 'backup');
const DEFAULT_CONFIG_FILES = [
  '.env.example',
  'package.json',
  'server/package.json',
  'client/package.json',
  'docker-compose.yml',
  'client/nginx.conf',
  'client/vite.config.js',
  'server/vitest.config.js',
];

const EXIT = Object.freeze({
  OK: 0,
  ERROR: 1,
  USAGE: 2,
  LOCKED: 3,
  RECOVERY_UNAVAILABLE: 4,
});

module.exports = {
  TOOL_NAME,
  TOOL_VERSION,
  FORMAT_NAME,
  FORMAT_VERSION,
  MAGIC,
  CHUNK_SIZE,
  SALT_BYTES,
  IV_BYTES,
  TAG_BYTES,
  KEY_BYTES,
  MAX_HEADER_BYTES,
  SCRYPT,
  ARCHIVE_SUFFIX,
  MANIFEST_SUFFIX,
  ARCHIVE_RE,
  STATE_FILE,
  LOCK_FILE,
  LOG_DIR,
  RESTIC_REPO_DIR,
  REPO_ROOT,
  SERVER_DIR,
  BACKUP_DIR,
  DEFAULT_CONFIG_FILES,
  EXIT,
};

'use strict';

const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const isProduction = process.env.NODE_ENV === 'production';
const isTest = process.env.NODE_ENV === 'test';

function int(name, fallback) {
  const value = Number.parseInt(process.env[name] ?? '', 10);
  return Number.isFinite(value) ? value : fallback;
}

function bool(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  return ['true', '1', 'yes', 'on'].includes(String(raw).toLowerCase());
}

function csv(name, fallback = []) {
  const raw = process.env[name];
  if (!raw) return fallback;
  return raw.split(',').map((s) => s.trim()).filter(Boolean);
}

const config = {
  env: process.env.NODE_ENV || 'development',
  isProduction,
  isTest,
  port: int('PORT', 5000),
  apiPrefix: process.env.API_PREFIX || '/api',
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  allowedOrigins: csv('ALLOWED_ORIGINS', ['http://localhost:5173', 'http://127.0.0.1:5173']),

  mongo: {
    uri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/lockbyte',
    testUri: process.env.MONGODB_TEST_URI || '',
  },
  redis: {
    url: process.env.REDIS_URL || 'redis://127.0.0.1:6379',
    enabled: bool('REDIS_ENABLED', false),
  },

  auth: {
    accessSecret: process.env.JWT_ACCESS_SECRET || '',
    accessTtl: process.env.JWT_ACCESS_TTL || '15m',
    refreshTtl: process.env.JWT_REFRESH_TTL || '30d',
    issuer: process.env.JWT_ISSUER || 'lockbyte',
    audience: process.env.JWT_AUDIENCE || 'lockbyte-api',
    cookieSecure: bool('COOKIE_SECURE', isProduction),
    cookieSameSite: process.env.COOKIE_SAMESITE || 'strict',
    cookieDomain: process.env.COOKIE_DOMAIN || undefined,
    sessionCookieName: process.env.SESSION_COOKIE_NAME || 'lockbyte_session',
    refreshCookieName: process.env.REFRESH_COOKIE_NAME || 'lockbyte_refresh',
    csrfCookieName: process.env.CSRF_COOKIE_NAME || 'lockbyte_csrf',
  },

  encryption: {
    masterKey: process.env.FILE_ENCRYPTION_MASTER_KEY || '',
    currentVersion: process.env.FILE_ENCRYPTION_CURRENT_VERSION || 'v1',
    previousKeys: (() => {
      try {
        return JSON.parse(process.env.FILE_ENCRYPTION_PREVIOUS_KEYS || '{}');
      } catch {
        return {};
      }
    })(),
  },

  storage: {
    root: path.resolve(process.cwd(), process.env.STORAGE_ROOT || './storage'),
    maxFileSizeBytes: int('MAX_FILE_SIZE_MB', 50) * 1024 * 1024,
    maxFilesPerUpload: int('MAX_FILES_PER_UPLOAD', 10),
    allowedExtensions: csv(
      'ALLOWED_FILE_EXTENSIONS',
      ['txt', 'pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'csv', 'json', 'zip']
    ).map((e) => e.replace(/^\./, '').toLowerCase()),
  },

  malware: {
    enabled: bool('MALWARE_SCANNING_ENABLED', isProduction),
    host: process.env.CLAMAV_HOST || '127.0.0.1',
    port: int('CLAMAV_PORT', 3310),
    timeoutMs: int('CLAMAV_TIMEOUT_MS', 15000),
  },

  rateLimit: {
    windowMs: int('RATE_LIMIT_WINDOW_MS', 900000),
    max: isTest ? 100000 : int('RATE_LIMIT_MAX', 100),
    loginMax: isTest ? 100000 : int('LOGIN_RATE_LIMIT_MAX', 10),
  },

  detection: {
    failedLogin: {
      count: int('DETECT_FAILED_LOGIN_COUNT', 5),
      windowMs: int('DETECT_FAILED_LOGIN_WINDOW_MS', 300000),
    },
    download: {
      count: int('DETECT_DOWNLOAD_COUNT', 20),
      windowMs: int('DETECT_DOWNLOAD_WINDOW_MS', 600000),
    },
    unauthorized: {
      count: int('DETECT_UNAUTHORIZED_COUNT', 5),
      windowMs: int('DETECT_UNAUTHORIZED_WINDOW_MS', 300000),
    },
    mfaFailure: {
      count: int('DETECT_MFA_FAILURE_COUNT', 5),
      windowMs: int('DETECT_MFA_FAILURE_WINDOW_MS', 300000),
    },
    delete: {
      count: int('DETECT_DELETE_COUNT', 10),
      windowMs: int('DETECT_DELETE_WINDOW_MS', 300000),
    },
  },

  socket: {
    corsOrigin: process.env.SOCKET_CORS_ORIGIN || process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  },
};

module.exports = config;

'use strict';

const { rateLimit } = require('express-rate-limit');
const config = require('../config');
const { clientIp } = require('../utils/http');
const { sharedStore } = require('../services/cache/rateLimitStore');

const GLOBAL_WINDOW = config.rateLimit.windowMs;
const AUTH_WINDOW = 15 * 60 * 1000;

const globalStore = sharedStore(GLOBAL_WINDOW);
const authStore = sharedStore(AUTH_WINDOW);

const baseOptions = {
  standardHeaders: 'draft-7',
  legacyHeaders: false,
};

const globalLimiter = rateLimit({
  ...baseOptions,
  windowMs: GLOBAL_WINDOW,
  limit: config.rateLimit.max,
  ...(globalStore ? { store: globalStore } : {}),
  message: { error: 'Too many requests, please try again later' },
});

const authLimiter = rateLimit({
  ...baseOptions,
  windowMs: AUTH_WINDOW,
  limit: config.rateLimit.loginMax,
  ...(authStore ? { store: authStore } : {}),
  keyGenerator: (req) => `${clientIp(req)}:${String(req.body?.email || '').toLowerCase()}`,
  skipSuccessfulRequests: true,
  message: { error: 'Too many authentication attempts. Account temporarily locked.' },
});

const refreshLimiter = rateLimit({
  ...baseOptions,
  windowMs: AUTH_WINDOW,
  limit: 60,
  ...(authStore ? { store: authStore } : {}),
  keyGenerator: (req) => clientIp(req),
});

const mfaLimiter = rateLimit({
  ...baseOptions,
  windowMs: AUTH_WINDOW,
  limit: 20,
  ...(authStore ? { store: authStore } : {}),
  keyGenerator: (req) => `${clientIp(req)}:${req.user?._id || req.body?.email || ''}`,
});

const linkLimiter = rateLimit({
  ...baseOptions,
  windowMs: AUTH_WINDOW,
  limit: 60,
  ...(authStore ? { store: authStore } : {}),
  keyGenerator: (req) => clientIp(req),
});

module.exports = { globalLimiter, authLimiter, refreshLimiter, mfaLimiter, linkLimiter };

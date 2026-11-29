'use strict';

const crypto = require('crypto');
const config = require('../config');
const ApiError = require('../utils/ApiError');
const { randomToken } = require('../services/crypto');

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Issue a non-HttpOnly CSRF token cookie. The value is not a credential. */
function issueCsrf(req, res, next) {
  let token = req.cookies?.[config.auth.csrfCookieName];
  if (!token) {
    token = randomToken(24);
    res.cookie(config.auth.csrfCookieName, token, {
      httpOnly: false,
      secure: config.auth.cookieSecure,
      sameSite: config.auth.cookieSameSite,
      domain: config.auth.cookieDomain,
      path: '/',
      maxAge: 24 * 60 * 60 * 1000,
    });
  }
  req.csrfToken = token;
  next();
}

/** Double-submit cookie check for all state-changing requests. */
function requireCsrf(req, _res, next) {
  if (SAFE_METHODS.has(req.method)) return next();
  const cookie = req.cookies?.[config.auth.csrfCookieName];
  const header = req.headers['x-csrf-token'];
  if (!cookie || typeof header !== 'string') return next(ApiError.forbidden('CSRF token missing'));
  const a = Buffer.from(cookie);
  const b = Buffer.from(header);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return next(ApiError.forbidden('CSRF token mismatch'));
  }
  next();
}

module.exports = { issueCsrf, requireCsrf };

'use strict';

const config = require('../../config');
const tokens = require('./tokens');

function setSession(res, accessToken, refreshToken) {
  const accessMs = tokens.msFromTtl(config.auth.accessTtl);
  const refreshMs = tokens.msFromTtl(config.auth.refreshTtl);
  res.cookie(config.auth.sessionCookieName, accessToken, tokens.cookieOptions(accessMs, { path: '/' }));
  res.cookie(config.auth.refreshCookieName, refreshToken, tokens.cookieOptions(refreshMs, { path: '/api/auth' }));
}

function clearSession(res) {
  const opts = { httpOnly: true, secure: config.auth.cookieSecure, sameSite: config.auth.cookieSameSite, domain: config.auth.cookieDomain };
  res.clearCookie(config.auth.sessionCookieName, { ...opts, path: '/' });
  res.clearCookie(config.auth.refreshCookieName, { ...opts, path: '/api/auth' });
}

module.exports = { setSession, clearSession };

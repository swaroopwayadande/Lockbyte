'use strict';

/*
 * Minimal structured logger. Deliberately avoids logging request bodies,
 * tokens, encryption keys or file contents.
 */

const REDACT_KEYS = /password|secret|token|authorization|cookie|key|recovery/i;

function sanitize(value, depth = 0) {
  if (depth > 4 || value == null) return value;
  if (Array.isArray(value)) return value.map((v) => sanitize(v, depth + 1));
  if (typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (REDACT_KEYS.test(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = sanitize(v, depth + 1);
      }
    }
    return out;
  }
  if (typeof value === 'string' && value.length > 300) return `${value.slice(0, 300)}…`;
  return value;
}

function emit(level, message, meta) {
  const entry = {
    ts: new Date().toISOString(),
    level,
    message,
  };
  if (meta && Object.keys(meta).length) entry.meta = sanitize(meta);
  const line = JSON.stringify(entry);
  if (level === 'error') process.stderr.write(`${line}\n`);
  else if (process.env.NODE_ENV !== 'test') process.stdout.write(`${line}\n`);
}

module.exports = {
  info: (message, meta) => emit('info', message, meta),
  warn: (message, meta) => emit('warn', message, meta),
  error: (message, meta) => emit('error', message, meta),
  debug: (message, meta) => {
    if (process.env.NODE_ENV === 'development') emit('debug', message, meta);
  },
};

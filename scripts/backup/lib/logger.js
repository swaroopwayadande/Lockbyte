'use strict';

const fs = require('fs');
const path = require('path');
const { ensureDir, sanitizeForLog, safeErrorMessage } = require('./util');
const { LOG_DIR } = require('./constants');

/**
 * Small synchronous logger. Console output goes to stderr so `--json`
 * stdout stays machine-readable. Every line is redacted and mirrored to a
 * mode-0600 file under <destination>/logs/.
 */
class Logger {
  constructor({ destination, command = 'backup', verbose = false, silent = false, logFile } = {}) {
    this.command = command;
    this.verbose = verbose;
    this.silent = silent;
    this.logFile = null;
    if (destination || logFile) {
      const dir = path.join(destination, LOG_DIR);
      ensureDirSync(dir);
      const day = new Date().toISOString().slice(0, 10);
      this.logFile = logFile || path.join(dir, `backup-${day}.log`);
      ensureFileSync(this.logFile, 0o600);
    }
  }

  _write(level, message, meta) {
    const entry = {
      ts: new Date().toISOString(),
      level,
      command: this.command,
      message: String(message),
    };
    if (meta !== undefined && meta !== null && !(typeof meta === 'object' && Object.keys(meta).length === 0)) {
      entry.meta = sanitizeForLog(meta);
    }
    const line = JSON.stringify(entry);
    if (this.logFile) {
      try {
        fs.appendFileSync(this.logFile, `${line}\n`, { mode: 0o600 });
      } catch {
        /* logging must never crash the job */
      }
    }
    if (this.silent) return;
    if (level === 'debug' && !this.verbose) return;
    const prefix = level === 'error' ? 'error' : level === 'warn' ? 'warning' : level;
    const metaText = entry.meta ? ` ${JSON.stringify(entry.meta)}` : '';
    process.stderr.write(`[${prefix}] ${entry.message}${metaText}\n`);
  }

  info(message, meta) {
    this._write('info', message, meta);
  }

  warn(message, meta) {
    this._write('warn', message, meta);
  }

  error(message, meta) {
    this._write('error', message, meta);
  }

  debug(message, meta) {
    this._write('debug', message, meta);
  }

  child(meta) {
    const parent = this;
    return {
      info: (message, extra) => parent.info(message, { ...meta, ...extra }),
      warn: (message, extra) => parent.warn(message, { ...meta, ...extra }),
      error: (message, extra) => parent.error(message, { ...meta, ...extra }),
      debug: (message, extra) => parent.debug(message, { ...meta, ...extra }),
    };
  }
}

function ensureDirSync(dir) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  try {
    const stat = fs.statSync(dir);
    if ((stat.mode & 0o077) !== 0) fs.chmodSync(dir, 0o700);
  } catch {
    /* best effort */
  }
}

function ensureFileSync(file, mode) {
  try {
    const fd = fs.openSync(file, 'a', mode);
    fs.closeSync(fd);
    fs.chmodSync(file, mode);
  } catch {
    /* best effort */
  }
}

function logError(logger, error, context) {
  logger.error(safeErrorMessage(error), { ...context, code: error?.code, stack: error instanceof Error ? error.stack : undefined });
}

module.exports = { Logger, logError };

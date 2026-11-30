'use strict';

/**
 * Errors with a stable machine-readable code and optional safe details.
 * Messages are treated as safe for logs, but callers should still run them
 * through redactText() before persisting them in state or logs.
 */
class BackupError extends Error {
  constructor(message, { code = 'BACKUP_ERROR', exitCode = 1, cause, details } = {}) {
    super(message, cause ? { cause } : undefined);
    this.name = 'BackupError';
    this.code = code;
    this.exitCode = exitCode;
    this.details = details;
  }
}

class UsageError extends BackupError {
  constructor(message) {
    super(message, { code: 'USAGE', exitCode: 2 });
    this.name = 'UsageError';
  }
}

class LockError extends BackupError {
  constructor(message, details) {
    super(message, { code: 'LOCKED', exitCode: 3, details });
    this.name = 'LockError';
  }
}

class IntegrityError extends BackupError {
  constructor(message, details) {
    super(message, { code: 'INTEGRITY', exitCode: 1, details });
    this.name = 'IntegrityError';
  }
}

class PassphraseError extends BackupError {
  constructor(message) {
    super(message, { code: 'PASSPHRASE', exitCode: 1 });
    this.name = 'PassphraseError';
  }
}

module.exports = { BackupError, UsageError, LockError, IntegrityError, PassphraseError };

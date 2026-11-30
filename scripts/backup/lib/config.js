'use strict';

const fs = require('fs');
const fsp = require('fs/promises');
const os = require('os');
const path = require('path');
const {
  REPO_ROOT,
  SERVER_DIR,
  BACKUP_DIR,
  DEFAULT_CONFIG_FILES,
  RESTIC_REPO_DIR,
} = require('./constants');
const { BackupError, PassphraseError } = require('./errors');
const {
  boolValue,
  positiveInt,
  expandHome,
  readEnvFileIfExists,
  assertPrivateFile,
  isInside,
  redactMongoUri,
} = require('./util');

function firstNonEmpty(...values) {
  for (const value of values) {
    if (value !== undefined && value !== null && String(value) !== '') return value;
  }
  return undefined;
}

function resolveFrom(base, value) {
  const expanded = expandHome(String(value));
  return path.isAbsolute(expanded) ? path.normalize(expanded) : path.resolve(base, expanded);
}

function parseMongoDbName(uri) {
  if (typeof uri !== 'string' || !/^mongodb(?:\+srv)?:\/\//i.test(uri)) return null;
  try {
    const withoutScheme = uri.replace(/^mongodb(?:\+srv)?:\/\//i, '');
    const authorityAndPath = withoutScheme.split('?')[0];
    const slash = authorityAndPath.indexOf('/');
    if (slash === -1) return null;
    const db = authorityAndPath.slice(slash + 1);
    if (!db) return null;
    return decodeURIComponent(db);
  } catch {
    return null;
  }
}

function csv(value) {
  if (!value) return [];
  return String(value)
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function loadAppVersion(repoRoot) {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8'));
    return typeof pkg.version === 'string' ? pkg.version : 'unknown';
  } catch {
    return 'unknown';
  }
}

/**
 * Load configuration from (highest precedence first):
 *   1. CLI options
 *   2. process environment
 *   3. scripts/backup/backup.env (or BACKUP_ENV_FILE)
 *   4. repository .env (for STORAGE_ROOT / MONGODB_URI only)
 *
 * Relative paths in backup.env resolve from the repository root. CLI
 * relative paths resolve from the current working directory.
 */
async function loadConfig({ cli = {}, env = process.env, repoRoot = REPO_ROOT, cwd = process.cwd(), loadFiles = true } = {}) {
  const backupEnvFile = expandHome(env.BACKUP_ENV_FILE || path.join(BACKUP_DIR, 'backup.env'));
  const appEnvFile = path.join(repoRoot, '.env');
  const backupEnv = loadFiles ? await readEnvFileIfExists(backupEnvFile) : {};
  const appEnv = loadFiles ? await readEnvFileIfExists(appEnvFile) : {};

  const fileValue = (...keys) => firstNonEmpty(...keys.map((key) => backupEnv[key]), ...keys.map((key) => appEnv[key]));
  const value = (key) => firstNonEmpty(env[key], backupEnv[key], appEnv[key]);
  const cliValue = (key) => firstNonEmpty(cli[key]);

  const storageRaw = cliValue('storageRoot') || value('BACKUP_STORAGE_ROOT') || value('STORAGE_ROOT') || './storage';
  let storageRoot;
  if (cli.storageRoot) {
    storageRoot = resolveFrom(cwd, storageRaw);
  } else if (value('BACKUP_STORAGE_ROOT')) {
    storageRoot = resolveFrom(repoRoot, storageRaw);
  } else if (path.isAbsolute(String(storageRaw))) {
    storageRoot = path.normalize(String(storageRaw));
  } else if (fs.existsSync(path.resolve(SERVER_DIR, String(storageRaw)))) {
    // The app is normally started with cwd=server, so STORAGE_ROOT=./storage
    // means server/storage.
    storageRoot = path.resolve(SERVER_DIR, String(storageRaw));
  } else {
    storageRoot = path.resolve(repoRoot, String(storageRaw));
  }

  const destinationRaw = cliValue('destination') || value('BACKUP_DESTINATION') || path.join(repoRoot, 'backups');
  const destination = cli.destination ? resolveFrom(cwd, destinationRaw) : resolveFrom(repoRoot, destinationRaw);

  const passphraseFileRaw =
    cliValue('passphraseFile') ||
    value('BACKUP_PASSPHRASE_FILE') ||
    path.join(os.homedir(), '.config', 'lockbyte', 'backup.passphrase');
  const passphraseFile = cli.passphraseFile
    ? resolveFrom(cwd, passphraseFileRaw)
    : resolveFrom(repoRoot, expandHome(passphraseFileRaw));

  const mongoUri =
    cliValue('mongoUri') ||
    value('BACKUP_MONGO_URI') ||
    value('MONGODB_URI') ||
    'mongodb://127.0.0.1:27017/lockbyte';
  const mongoDatabase =
    cliValue('mongoDb') || value('BACKUP_MONGO_DB') || parseMongoDbName(mongoUri) || null;

  const configFilesRaw = csv(value('BACKUP_CONFIG_FILES'));
  const configFiles = configFilesRaw.length ? configFilesRaw : DEFAULT_CONFIG_FILES.slice();

  const includeSecretsEnv = boolValue(value('BACKUP_INCLUDE_SECRETS'), false);
  const includeSecretsRequested = Boolean(cli.includeSecrets);
  const includeSecrets = includeSecretsEnv && includeSecretsRequested;

  const engine = String(cliValue('engine') || value('BACKUP_ENGINE') || 'native').toLowerCase();
  if (!['native', 'restic', 'auto'].includes(engine)) {
    throw new BackupError(`BACKUP_ENGINE must be native, restic or auto (got ${engine})`, { code: 'CONFIG' });
  }

  const daily = positiveInt(
    cliValue('keepDaily') ?? value('BACKUP_KEEP_DAILY'),
    7,
    { min: 0, max: 3650, name: 'BACKUP_KEEP_DAILY' }
  );
  const weekly = positiveInt(
    cliValue('keepWeekly') ?? value('BACKUP_KEEP_WEEKLY'),
    4,
    { min: 0, max: 520, name: 'BACKUP_KEEP_WEEKLY' }
  );

  const resticRepoRaw =
    cliValue('resticRepo') || value('BACKUP_RESTIC_REPO') || path.join(destination, RESTIC_REPO_DIR);
  const resticRepo = cli.resticRepo ? resolveFrom(cwd, resticRepoRaw) : resolveFrom(repoRoot, resticRepoRaw);

  const tempDirRaw = value('BACKUP_TEMP_DIR');
  const tempDir = tempDirRaw ? resolveFrom(repoRoot, tempDirRaw) : null;

  const config = {
    repoRoot,
    serverDir: SERVER_DIR,
    cwd,
    backupDir: BACKUP_DIR,
    backupEnvFile,
    appEnvFile,
    destination,
    storageRoot,
    mongoUri,
    mongoDatabase,
    configFiles,
    includeSecrets,
    includeSecretsEnv,
    includeSecretsRequested,
    engine,
    resticRepo,
    resticBinary: cliValue('resticBinary') || value('BACKUP_RESTIC_BINARY') || 'restic',
    resticPassword: firstNonEmpty(env.RESTIC_PASSWORD),
    resticPasswordFile: firstNonEmpty(env.RESTIC_PASSWORD_FILE),
    passphraseFile,
    envPassphrase: firstNonEmpty(env.LOCKBYTE_BACKUP_PASSPHRASE),
    envPassphrasePresent: Boolean(firstNonEmpty(env.LOCKBYTE_BACKUP_PASSPHRASE)),
    retention: { daily, weekly },
    lockStaleMs: positiveInt(value('BACKUP_LOCK_STALE_MS'), 6 * 60 * 60 * 1000, {
      min: 60 * 1000,
      max: 30 * 24 * 60 * 60 * 1000,
      name: 'BACKUP_LOCK_STALE_MS',
    }),
    minFreeBytes:
      positiveInt(value('BACKUP_MIN_FREE_MB'), 64, { min: 0, max: 1024 * 1024, name: 'BACKUP_MIN_FREE_MB' }) *
      1024 *
      1024,
    tempDir,
    toolVersion: require('./constants').TOOL_VERSION,
    appVersion: loadAppVersion(repoRoot),
    hostname: os.hostname(),
    platform: `${process.platform}-${process.arch}`,
    verbose: Boolean(cli.verbose),
    dryRun: Boolean(cli.dryRun),
    manual: Boolean(cli.manual),
    json: Boolean(cli.json),
    force: Boolean(cli.force),
    drop: Boolean(cli.drop),
    mongoOnly: Boolean(cli.mongoOnly),
    filesOnly: Boolean(cli.filesOnly),
    target: cli.target ? resolveFrom(cwd, cli.target) : null,
    archive: cli.archive || null,
    env,
  };
  config.redactedMongoUri = redactMongoUri(config.mongoUri);

  validateConfigPaths(config);
  return config;
}

function validateConfigPaths(config) {
  if (isInside(config.storageRoot, config.destination)) {
    throw new BackupError(
      `Backup destination must not be inside the storage root (destination=${config.destination}, storage=${config.storageRoot})`,
      { code: 'UNSAFE_DESTINATION' }
    );
  }
  if (isInside(config.destination, config.passphraseFile)) {
    throw new BackupError(
      'The backup passphrase file must be stored separately from the backup destination. ' +
        'Set BACKUP_PASSPHRASE_FILE (or --passphrase-file) to a path outside the destination.',
      { code: 'KEY_SEPARATION' }
    );
  }
  if (isInside(config.storageRoot, config.passphraseFile)) {
    throw new BackupError(
      'The backup passphrase file must not be inside the storage root; it would be included in backups. ' +
        'Move it outside the storage root.',
      { code: 'KEY_SEPARATION' }
    );
  }
  for (const file of config.configFiles) {
    if (path.isAbsolute(file) || file.split(/[\\/]/).includes('..')) {
      throw new BackupError(`Config file entries must be repository-relative and must not contain '..': ${file}`, {
        code: 'CONFIG',
      });
    }
  }
}

async function readPassphrase(config) {
  if (config.envPassphrase) {
    return { value: config.envPassphrase, source: 'environment variable LOCKBYTE_BACKUP_PASSPHRASE' };
  }
  try {
    await assertPrivateFile(config.passphraseFile, 'Backup passphrase file');
  } catch (error) {
    if (error.code === 'ENOENT') {
      throw new PassphraseError(
        `No backup passphrase available. Set LOCKBYTE_BACKUP_PASSPHRASE or run "init" to create ${config.passphraseFile}.`
      );
    }
    throw new PassphraseError(error.message);
  }
  const raw = await fsp.readFile(config.passphraseFile, 'utf8');
  let value = raw;
  if (value.endsWith('\r\n')) value = value.slice(0, -2);
  else if (value.endsWith('\n')) value = value.slice(0, -1);
  if (!value) throw new PassphraseError('Backup passphrase file is empty');
  if (value.includes('\0')) throw new PassphraseError('Backup passphrase contains a NUL byte');
  return { value, source: `file ${config.passphraseFile}` };
}

async function readResticPassword(config) {
  if (config.resticPassword) return { value: config.resticPassword, source: 'RESTIC_PASSWORD' };
  if (config.resticPasswordFile) {
    await assertPrivateFile(config.resticPasswordFile, 'RESTIC_PASSWORD_FILE');
    const raw = await fsp.readFile(config.resticPasswordFile, 'utf8');
    const value = raw.replace(/\r?\n$/, '');
    if (!value) throw new PassphraseError('RESTIC_PASSWORD_FILE is empty');
    return { value, source: 'RESTIC_PASSWORD_FILE' };
  }
  throw new PassphraseError('RESTIC_PASSWORD (or RESTIC_PASSWORD_FILE) is required when BACKUP_ENGINE=restic');
}

function summarizeConfig(config) {
  return {
    destination: config.destination,
    storageRoot: config.storageRoot,
    mongoUri: config.redactedMongoUri,
    mongoDatabase: config.mongoDatabase,
    engine: config.engine,
    retention: config.retention,
    includeSecrets: config.includeSecrets,
    passphraseFile: config.envPassphrasePresent ? null : config.passphraseFile,
    passphraseSource: config.envPassphrasePresent ? 'environment' : 'file',
    configFiles: config.configFiles,
    toolVersion: config.toolVersion,
    appVersion: config.appVersion,
  };
}

module.exports = {
  loadConfig,
  readPassphrase,
  readResticPassword,
  summarizeConfig,
  parseMongoDbName,
  validateConfigPaths,
};

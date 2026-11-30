'use strict';

const http = require('http');
const config = require('./config');
const logger = require('./config/logger');
const app = require('./app');
const database = require('./config/database');
const cache = require('./services/cache');
const storage = require('./services/storage');
const rescan = require('./services/malware/rescan');
const monitor = require('./services/monitor');
const backup = require('./services/backup');
const sockets = require('./sockets');

async function bootstrap() {
  if (config.isProduction && !config.encryption.masterKey) {
    throw new Error('FILE_ENCRYPTION_MASTER_KEY is required in production');
  }
  if (config.isProduction && !config.auth.accessSecret) {
    throw new Error('JWT_ACCESS_SECRET is required in production');
  }
  await database.connect();
  await cache.connect();
  await storage.ensureDirectories();
  rescan.startScheduler();
  monitor.startPoller();
  backup.startScheduler();

  const server = http.createServer(app);
  sockets.init(server);
  server.listen(config.port, () => {
    logger.info('Lockbyte API listening', {
      port: config.port,
      env: config.env,
      malwareScanning: config.malware.enabled,
      cacheFallback: cache.usingFallback(),
    });
  });
}

bootstrap().catch((error) => {
  logger.error('Failed to start Lockbyte API', { reason: error.message });
  process.exit(1);
});

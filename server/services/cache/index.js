'use strict';

const config = require('../../config');
const logger = require('../../config/logger');

/**
 * Small Redis wrapper with a clearly-labelled in-process fallback for local
 * development and tests. Production refuses to use the fallback.
 */
const memory = new Map();
let client = null;
let available = false;

function usingFallback() {
  return !available;
}

async function connect() {
  if (!config.redis.enabled) {
    if (config.isProduction) throw new Error('REDIS_ENABLED must be true in production');
    logger.warn('Redis disabled - using in-process development fallback (not for production)');
    return;
  }
  try {
    const { createClient } = require('redis');
    client = createClient({ url: config.redis.url });
    client.on('error', (error) => logger.warn('Redis client error', { reason: error.message }));
    await client.connect();
    available = true;
    logger.info('Redis connected');
  } catch (error) {
    if (config.isProduction) throw error;
    logger.warn('Redis unavailable - using in-process development fallback', { reason: error.message });
    available = false;
  }
}

async function disconnect() {
  if (client && available) await client.quit();
  client = null;
  available = false;
  memory.clear();
}

async function increment(key, ttlMs) {
  if (available) {
    const count = await client.incr(key);
    if (count === 1) await client.pExpire(key, ttlMs);
    return count;
  }
  const now = Date.now();
  const entry = memory.get(key);
  if (!entry || entry.expiresAt <= now) {
    memory.set(key, { value: 1, expiresAt: now + ttlMs });
    return 1;
  }
  entry.value += 1;
  return entry.value;
}

async function get(key) {
  if (available) return client.get(key);
  const entry = memory.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    memory.delete(key);
    return null;
  }
  return String(entry.value);
}

async function set(key, value, ttlMs) {
  if (available) return client.set(key, value, { PX: ttlMs });
  memory.set(key, { value: String(value), expiresAt: Date.now() + ttlMs });
}

async function decrement(key) {
  if (available) return client.decr(key);
  const entry = memory.get(key);
  if (entry) entry.value = Math.max(0, entry.value - 1);
}

async function del(key) {
  if (available) return client.del(key);
  memory.delete(key);
}

module.exports = { connect, disconnect, increment, decrement, get, set, del, usingFallback };

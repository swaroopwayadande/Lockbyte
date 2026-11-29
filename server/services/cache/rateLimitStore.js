'use strict';

const cache = require('./index');
const config = require('../../config');

/**
 * express-rate-limit store backed by the shared Redis cache. Used only when
 * REDIS_ENABLED=true; otherwise express-rate-limit's process-local store is
 * used and the dev fallback is reported by /health.
 */
class SharedRateLimitStore {
  constructor(windowMs) {
    this.windowMs = windowMs;
    this.prefix = 'lockbyte:ratelimit:';
  }

  async increment(key) {
    const total = await cache.increment(`${this.prefix}${key}`, this.windowMs);
    return { total, resetTime: new Date(Date.now() + this.windowMs) };
  }

  async decrement(key) {
    await cache.decrement(`${this.prefix}${key}`);
  }

  async resetKey(key) {
    await cache.del(`${this.prefix}${key}`);
  }

  async resetAll() {
    // Deliberately not implemented: a global flush would erase unrelated
    // lockbyte keys. Individual keys are reset through resetKey.
  }
}

function sharedStore(windowMs) {
  return config.redis.enabled ? new SharedRateLimitStore(windowMs) : undefined;
}

module.exports = { SharedRateLimitStore, sharedStore };

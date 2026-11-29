'use strict';

import { describe, it, expect, afterEach } from 'vitest';
import config from '../config';
import cache from '../services/cache';
import { SharedRateLimitStore } from '../services/cache/rateLimitStore';

describe('Shared rate-limit store', () => {
  afterEach(() => { config.redis.enabled = false; });

  it('counts, decrements and resets through the cache abstraction', async () => {
    config.redis.enabled = true;
    const store = new SharedRateLimitStore(60000);
    const key = `test-${Date.now()}`;
    await cache.del(`${store.prefix}${key}`);
    const first = await store.increment(key);
    const second = await store.increment(key);
    expect(first.total).toBe(1);
    expect(second.total).toBe(2);
    expect(second.resetTime).toBeInstanceOf(Date);
    await store.decrement(key);
    expect((await store.increment(key)).total).toBe(2);
    await store.resetKey(key);
    expect((await store.increment(key)).total).toBe(1);
  });
});

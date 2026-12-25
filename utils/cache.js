import axios from 'axios';
import { logger } from './logger.js';

const memoryStore = new Map();
const MAX_MEMORY_ENTRIES = 500;

const isRedisRestConfigured = () =>
  Boolean(process.env.REDIS_REST_URL && process.env.REDIS_REST_TOKEN);

export const getCacheBackendName = () => (isRedisRestConfigured() ? 'redis-rest' : 'memory');

const redisCommand = async (commandParts) => {
  const baseUrl = process.env.REDIS_REST_URL.replace(/\/+$/, '');
  const token = process.env.REDIS_REST_TOKEN;
  const { data } = await axios.post(baseUrl, commandParts, {
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    timeout: 2000,
  });
  return data?.result;
};

const pruneMemoryStore = () => {
  const now = Date.now();
  for (const [k, entry] of memoryStore.entries()) {
    if (entry.expiresAt <= now) {
      memoryStore.delete(k);
    }
  }
  if (memoryStore.size > MAX_MEMORY_ENTRIES) {
    const oldestKey = memoryStore.keys().next().value;
    if (oldestKey !== undefined) memoryStore.delete(oldestKey);
  }
};

export const cacheGet = async (key) => {
  if (!key) return null;
  if (isRedisRestConfigured()) {
    try {
      const raw = await redisCommand(['GET', key]);
      return raw ? JSON.parse(raw) : null;
    } catch (err) {
      logger.warn({ err: err.message, key }, 'Redis REST GET failed; falling back to memory');
    }
  }

  const entry = memoryStore.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    memoryStore.delete(key);
    return null;
  }
  return entry.value;
};

export const cacheSet = async (key, value, ttlSeconds = 60) => {
  if (!key) return;
  const serialized = JSON.stringify(value);
  if (isRedisRestConfigured()) {
    try {
      await redisCommand(['SET', key, serialized, 'EX', String(Math.max(1, Math.round(ttlSeconds)))]);
      return;
    } catch (err) {
      logger.warn({ err: err.message, key }, 'Redis REST SET failed; storing in memory');
    }
  }

  pruneMemoryStore();
  memoryStore.set(key, {
    value,
    expiresAt: Date.now() + Math.max(1, ttlSeconds) * 1000,
  });
};

export const cacheDelete = async (key) => {
  if (!key) return;
  memoryStore.delete(key);
  if (isRedisRestConfigured()) {
    try {
      await redisCommand(['DEL', key]);
    } catch (err) {
      logger.warn({ err: err.message, key }, 'Redis REST DEL failed');
    }
  }
};

export const cacheClearMemory = () => {
  memoryStore.clear();
};

/**
 * Returns an express-rate-limit Store backed by Redis REST when REDIS_REST_URL
 * & REDIS_REST_TOKEN are set, or undefined (letting express-rate-limit use its default MemoryStore).
 */
export const createDistributedRateLimitStore = (prefix = 'rl:', windowMs = 15 * 60 * 1000) => {
  if (!isRedisRestConfigured()) return undefined;
  const ttlSec = Math.max(1, Math.ceil(windowMs / 1000));

  return {
    async increment(key) {
      const namespaced = `${prefix}${key}`;
      try {
        const count = Number(await redisCommand(['INCR', namespaced])) || 1;
        if (count === 1) {
          await redisCommand(['EXPIRE', namespaced, String(ttlSec)]);
        }
        return {
          totalHits: count,
          resetTime: new Date(Date.now() + windowMs),
        };
      } catch (err) {
        logger.warn({ err: err.message }, 'Redis rate-limit increment failed; allowing request');
        return {
          totalHits: 1,
          resetTime: new Date(Date.now() + windowMs),
        };
      }
    },
    async decrement(key) {
      try {
        await redisCommand(['DECR', `${prefix}${key}`]);
      } catch {
        // Best-effort decrement
      }
    },
    async resetKey(key) {
      try {
        await redisCommand(['DEL', `${prefix}${key}`]);
      } catch {
        // Best-effort reset
      }
    },
  };
};

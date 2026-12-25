import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import axios from 'axios';

import { app } from '../../app.js';
import { env } from '../../config/env.js';
import Category from '../../models/categories.js';
import Order from '../../models/Order.js';
import Product from '../../models/Product.js';
import AuditLog from '../../models/AuditLog.js';
import { captureException, parseSentryDsn } from '../../utils/errorTracker.js';
import { cacheClearMemory, cacheGet, cacheSet, createDistributedRateLimitStore } from '../../utils/cache.js';
import { releaseExpiredReservations } from '../../utils/reservationSweeper.js';

const signToken = (payload) => jwt.sign(payload, env.JWT_SECRET, { expiresIn: '1h' });

describe('Stage 6: Enterprise Reliability, Caching, Ops Metrics & E2E Journey', () => {
  const savedEnv = {};
  const envKeys = ['SENTRY_DSN', 'ALERT_WEBHOOK_URL', 'REDIS_REST_URL', 'REDIS_REST_TOKEN'];

  afterEach(() => {
    vi.restoreAllMocks();
    cacheClearMemory();
    for (const key of envKeys) {
      if (savedEnv[key] === undefined) delete process.env[key];
      else process.env[key] = savedEnv[key];
      delete savedEnv[key];
    }
  });

  const setEnv = (overrides) => {
    for (const [k, v] of Object.entries(overrides)) {
      if (!(k in savedEnv)) savedEnv[k] = process.env[k];
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  };

  it('parses Sentry DSNs and dispatches errors to Sentry + Alert Webhook when configured', async () => {
    const parsed = parseSentryDsn('https://abc123@o456.ingest.sentry.io/7890');
    expect(parsed).toEqual({
      publicKey: 'abc123',
      projectId: '7890',
      storeUrl: 'https://o456.ingest.sentry.io/api/7890/store/',
    });
    expect(parseSentryDsn('not-a-valid-dsn')).toBeNull();

    setEnv({
      SENTRY_DSN: 'https://abc123@o456.ingest.sentry.io/7890',
      ALERT_WEBHOOK_URL: 'https://hooks.example.com/alerts',
    });
    const postSpy = vi.spyOn(axios, 'post').mockResolvedValue({ data: { ok: true } });

    const results = await captureException(new Error('Database timeout'), {
      requestId: 'req-999',
      path: '/api/orders',
      method: 'POST',
      statusCode: 500,
    });

    expect(results).toHaveLength(2);
    expect(results.every((r) => r.delivered)).toBe(true);
    expect(postSpy).toHaveBeenCalledTimes(2);
    expect(postSpy.mock.calls[0][0]).toBe('https://o456.ingest.sentry.io/api/7890/store/');
    expect(postSpy.mock.calls[1][0]).toBe('https://hooks.example.com/alerts');
  });

  it('caches GET /api/categories in memory and invalidates on admin category write', async () => {
    const sortMock = vi.fn().mockResolvedValue([{ _id: 'c1', name: 'Car Audio', subcategories: [] }]);
    const findSpy = vi.spyOn(Category, 'find').mockReturnValue({ sort: sortMock });

    const first = await request(app).get('/api/categories');
    expect(first.status).toBe(200);
    expect(first.headers['x-cache']).toBe('MISS');
    expect(findSpy).toHaveBeenCalledTimes(1);

    const second = await request(app).get('/api/categories');
    expect(second.status).toBe(200);
    expect(second.headers['x-cache']).toBe('HIT');
    expect(findSpy).toHaveBeenCalledTimes(1);

    // Creating a new category invalidates the cache
    vi.spyOn(Category, 'findOne').mockResolvedValue(null);
    vi.spyOn(Category.prototype, 'save').mockResolvedValue();
    const adminToken = signToken({ id: new mongoose.Types.ObjectId().toString(), role: 'admin' });
    const createRes = await request(app)
      .post('/api/categories')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Home Audio' });
    expect(createRes.status).toBe(201);

    const third = await request(app).get('/api/categories');
    expect(third.headers['x-cache']).toBe('MISS');
    expect(findSpy).toHaveBeenCalledTimes(2);
  });

  it('uses Redis REST backend for cache and distributed rate-limit store when configured', async () => {
    setEnv({
      REDIS_REST_URL: 'https://redis.upstash.io',
      REDIS_REST_TOKEN: 'secret-token',
    });

    const postSpy = vi
      .spyOn(axios, 'post')
      .mockResolvedValueOnce({ data: { result: 'OK' } })
      .mockResolvedValueOnce({ data: { result: JSON.stringify({ ok: true }) } })
      .mockResolvedValueOnce({ data: { result: 1 } })
      .mockResolvedValueOnce({ data: { result: 1 } });

    await cacheSet('k1', { ok: true }, 30);
    const val = await cacheGet('k1');
    expect(val).toEqual({ ok: true });

    const store = createDistributedRateLimitStore('rl:test:', 60000);
    expect(store).toBeDefined();
    const hit = await store.increment('127.0.0.1');
    expect(hit.totalHits).toBe(1);
    expect(postSpy).toHaveBeenCalledTimes(4);
  });

  it('releases expired unpaid M-Pesa reservations and restores product inventory', async () => {
    const productId = new mongoose.Types.ObjectId();
    const saveMock = vi.fn().mockResolvedValue();
    const expiredOrder = {
      orderId: 'ORD-EXPIRED-1',
      items: [{ productId, name: 'Pioneer Stereo', quantity: 2 }],
      stockReserved: true,
      orderStatus: 'payment_requested',
      paymentStatus: 'payment_requested',
      save: saveMock,
    };

    vi.spyOn(Order, 'find').mockResolvedValue([expiredOrder]);
    const updateOneSpy = vi.spyOn(Product, 'updateOne').mockResolvedValue({ modifiedCount: 1 });

    const result = await releaseExpiredReservations(new Date());
    expect(result.releasedCount).toBe(1);
    expect(result.orderIds).toEqual(['ORD-EXPIRED-1']);
    expect(expiredOrder.stockReserved).toBe(false);
    expect(expiredOrder.orderStatus).toBe('cancelled');
    expect(expiredOrder.paymentStatus).toBe('failed');
    expect(updateOneSpy).toHaveBeenCalledTimes(1);
    expect(saveMock).toHaveBeenCalledTimes(1);
  });

  it('exposes admin-only /api/ops/metrics, /api/ops/sweep-reservations, and public /api/ops/client-error', async () => {
    vi.spyOn(AuditLog.prototype, 'save').mockResolvedValue();
    const userToken = signToken({ id: new mongoose.Types.ObjectId().toString(), role: 'user' });
    const adminToken = signToken({ id: new mongoose.Types.ObjectId().toString(), role: 'admin' });

    // Public client error intake
    const clientErrRes = await request(app)
      .post('/api/ops/client-error')
      .send({ message: 'TypeError: Cannot read properties of undefined', route: '/shop' });
    expect(clientErrRes.status).toBe(202);
    expect(clientErrRes.body.received).toBe(true);

    // Non-admin blocked from ops metrics
    const denied = await request(app)
      .get('/api/ops/metrics')
      .set('Authorization', `Bearer ${userToken}`);
    expect(denied.status).toBe(403);

    // Admin gets telemetry payload
    const metricsRes = await request(app)
      .get('/api/ops/metrics')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(metricsRes.status).toBe(200);
    expect(metricsRes.body.requests.total).toBeGreaterThan(0);
    expect(metricsRes.body.dependencies.cacheBackend).toBe('memory');

    // Admin manual reservation sweep
    vi.spyOn(Order, 'find').mockResolvedValue([]);
    const sweepRes = await request(app)
      .post('/api/ops/sweep-reservations')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(sweepRes.status).toBe(200);
    expect(sweepRes.body.releasedCount).toBe(0);
  });
});

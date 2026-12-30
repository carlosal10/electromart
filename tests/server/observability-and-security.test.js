import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';

import { app } from '../../app.js';

describe('observability and security hardening', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('serves /health liveness probe with x-request-id header', async () => {
    const response = await request(app).get('/health').set('x-request-id', 'req-test-123');

    expect(response.status).toBe(200);
    expect(response.body.status).toBe('ok');
    expect(typeof response.body.uptimeSeconds).toBe('number');
    expect(response.headers['x-request-id']).toBe('req-test-123');
  });

  it('returns 503 on /ready when database is disconnected and 200 when connected', async () => {
    vi.spyOn(mongoose.connection, 'readyState', 'get').mockReturnValue(0);
    const downRes = await request(app).get('/ready');
    expect(downRes.status).toBe(503);
    expect(downRes.body.status).toBe('not_ready');

    vi.spyOn(mongoose.connection, 'readyState', 'get').mockReturnValue(1);
    const upRes = await request(app).get('/ready');
    expect(upRes.status).toBe(200);
    expect(upRes.body.status).toBe('ready');
  });

  it('returns clean JSON 404 for unknown /api routes', async () => {
    const response = await request(app).get('/api/does-not-exist');
    expect(response.status).toBe(404);
    expect(response.body.error).toBe('API route not found');
  });

  it('returns 400 on malformed JSON payloads', async () => {
    const response = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"broken":');

    expect(response.status).toBe(400);
    expect(response.body.error).toBe('Invalid JSON payload');
    expect(response.body.requestId).toBeTruthy();
  });

  it('rejects oversized JSON payloads with 413', async () => {
    const huge = 'x'.repeat(120 * 1024);
    const response = await request(app)
      .post('/api/auth/login')
      .send({ emailOrPhone: huge, password: 'test' });

    expect(response.status).toBe(413);
    expect(response.body.error).toBe('Request payload too large');
  });

  it('allows same-origin requests with Origin header (Vite module/CSS assets) while blocking untrusted origins', async () => {
    const sameOriginRes = await request(app)
      .get('/health')
      .set('Host', 'electromart-fpy6.onrender.com')
      .set('Origin', 'https://electromart-fpy6.onrender.com');
    expect(sameOriginRes.status).toBe(200);
    expect(sameOriginRes.headers['content-security-policy']).toContain('https://res.cloudinary.com');
    expect(sameOriginRes.headers['content-security-policy']).toContain('https://api.cloudinary.com');

    const evilOriginRes = await request(app)
      .get('/health')
      .set('Host', 'electromart-fpy6.onrender.com')
      .set('Origin', 'https://evil-attacker.example.com');
    expect(evilOriginRes.status).toBe(403);
  });
});

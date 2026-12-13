import { afterEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { v2 as cloudinary } from 'cloudinary';

import { app } from '../../app.js';
import { env } from '../../config/env.js';

const signToken = (payload) => jwt.sign(payload, env.JWT_SECRET, { expiresIn: '1h' });

describe('signed Cloudinary uploads API', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('rejects unauthenticated and non-admin requests', async () => {
    const anonRes = await request(app).post('/api/uploads/signature').send({});
    expect(anonRes.status).toBe(401);

    const userToken = signToken({ id: new mongoose.Types.ObjectId().toString(), role: 'user' });
    const userRes = await request(app)
      .post('/api/uploads/signature')
      .set('Authorization', `Bearer ${userToken}`)
      .send({});
    expect(userRes.status).toBe(403);
  });

  it('validates folder, MIME type, and file size', async () => {
    process.env.CLOUDINARY_CLOUD_NAME = 'test-cloud';
    process.env.CLOUDINARY_API_KEY = 'test-key';
    process.env.CLOUDINARY_API_SECRET = 'top-secret';

    const adminToken = signToken({ id: new mongoose.Types.ObjectId().toString(), role: 'admin' });

    const badFolder = await request(app)
      .post('/api/uploads/signature')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ folder: '../evil' });
    expect(badFolder.status).toBe(400);

    const badMime = await request(app)
      .post('/api/uploads/signature')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ folder: 'electromart/products', contentType: 'application/pdf' });
    expect(badMime.status).toBe(400);

    const badSize = await request(app)
      .post('/api/uploads/signature')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ folder: 'electromart/products', contentType: 'image/png', fileSize: 10 * 1024 * 1024 });
    expect(badSize.status).toBe(400);
  });

  it('issues a valid Cloudinary signature without exposing the API secret', async () => {
    process.env.CLOUDINARY_CLOUD_NAME = 'test-cloud';
    process.env.CLOUDINARY_API_KEY = 'test-key';
    process.env.CLOUDINARY_API_SECRET = 'top-secret';

    const adminToken = signToken({ id: new mongoose.Types.ObjectId().toString(), role: 'admin' });
    const res = await request(app)
      .post('/api/uploads/signature')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        folder: 'electromart/banners',
        contentType: 'image/webp',
        fileSize: 250000,
      });

    expect(res.status).toBe(200);
    expect(res.body.cloudName).toBe('test-cloud');
    expect(res.body.apiKey).toBe('test-key');
    expect(res.body.folder).toBe('electromart/banners');
    expect(res.body.uploadUrl).toBe('https://api.cloudinary.com/v1_1/test-cloud/image/upload');
    expect(JSON.stringify(res.body)).not.toContain('top-secret');

    const expectedSig = cloudinary.utils.api_sign_request(
      {
        allowed_formats: res.body.allowedFormats,
        folder: res.body.folder,
        timestamp: res.body.timestamp,
      },
      'top-secret'
    );
    expect(res.body.signature).toBe(expectedSig);
  });
});

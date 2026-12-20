import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcrypt';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';

import { app } from '../../app.js';
import { env } from '../../config/env.js';
import User from '../../models/User.js';

const signToken = (payload) => jwt.sign(payload, env.JWT_SECRET, { expiresIn: '1h' });

describe('auth lifecycle: logout revocation, password reset, and change password', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('increments tokenVersion on logout and rejects revoked tokens on /api/auth/me', async () => {
    const userId = new mongoose.Types.ObjectId().toString();
    const updateSpy = vi.spyOn(User, 'findByIdAndUpdate').mockResolvedValue({});
    const token = signToken({ id: userId, role: 'user', tokenVersion: 0 });

    const logoutRes = await request(app)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${token}`);
    expect(logoutRes.status).toBe(200);
    expect(updateSpy).toHaveBeenCalledWith(userId, { $inc: { tokenVersion: 1 } });

    vi.spyOn(User, 'findById').mockReturnValue({
      select: vi.fn().mockResolvedValue({
        _id: userId,
        name: 'Shopper',
        email: 'shopper@example.com',
        role: 'user',
        tokenVersion: 1,
      }),
    });

    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`);
    expect(meRes.status).toBe(401);
    expect(meRes.body.error).toContain('revoked');
  });

  it('issues hashed reset token on /forgot-password and resets password + increments tokenVersion', async () => {
    const userMock = {
      _id: new mongoose.Types.ObjectId(),
      email: 'alice@example.com',
      password: 'old-hash',
      tokenVersion: 0,
      save: vi.fn().mockResolvedValue(),
    };

    vi.spyOn(User, 'findOne').mockResolvedValueOnce(userMock);
    const forgotRes = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'alice@example.com' });

    expect(forgotRes.status).toBe(200);
    expect(forgotRes.body.resetToken).toBeTruthy();
    const expectedHash = crypto
      .createHash('sha256')
      .update(forgotRes.body.resetToken)
      .digest('hex');
    expect(userMock.resetPasswordTokenHash).toBe(expectedHash);

    vi.spyOn(User, 'findOne').mockResolvedValueOnce(userMock);
    const resetRes = await request(app)
      .post('/api/auth/reset-password')
      .send({ token: forgotRes.body.resetToken, newPassword: 'newStrongPassword123' });

    expect(resetRes.status).toBe(200);
    expect(userMock.tokenVersion).toBe(1);
    expect(userMock.resetPasswordTokenHash).toBeUndefined();
    expect(await bcrypt.compare('newStrongPassword123', userMock.password)).toBe(true);
  });

  it('changes password for authenticated user and returns a fresh JWT', async () => {
    const userId = new mongoose.Types.ObjectId();
    const oldHash = await bcrypt.hash('oldpass123', 4);
    const userMock = {
      _id: userId,
      email: 'bob@example.com',
      role: 'user',
      password: oldHash,
      tokenVersion: 2,
      save: vi.fn().mockResolvedValue(),
    };
    vi.spyOn(User, 'findById').mockResolvedValue(userMock);

    const token = signToken({ id: userId.toString(), role: 'user', tokenVersion: 2 });
    const res = await request(app)
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${token}`)
      .send({ currentPassword: 'oldpass123', newPassword: 'brandNewPass456' });

    expect(res.status).toBe(200);
    expect(res.body.token).toBeTruthy();
    const decoded = jwt.verify(res.body.token, env.JWT_SECRET);
    expect(decoded.tokenVersion).toBe(3);
  });
});

import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';

import { app } from '../../app.js';
import { env } from '../../config/env.js';
import Order from '../../models/Order.js';
import RmaClaim from '../../models/RmaClaim.js';
import AuditLog from '../../models/AuditLog.js';

const signToken = (payload) => jwt.sign(payload, env.JWT_SECRET, { expiresIn: '1h' });

describe('self-service returns and warranty claims (/api/rma)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('creates a warranty claim for an eligible customer order and prevents duplicates', async () => {
    const userId = new mongoose.Types.ObjectId().toString();
    const orderDocId = new mongoose.Types.ObjectId();

    vi.spyOn(Order, 'findOne').mockResolvedValue({
      _id: orderDocId,
      orderId: 'ORD-WARRANTY-1',
      user: userId,
      orderStatus: 'paid',
    });
    vi.spyOn(RmaClaim, 'findOne').mockResolvedValueOnce(null);
    const saveSpy = vi.spyOn(RmaClaim.prototype, 'save').mockResolvedValue();

    const token = signToken({ id: userId, role: 'user' });
    const createRes = await request(app)
      .post('/api/rma')
      .set('Authorization', `Bearer ${token}`)
      .send({
        orderId: 'ORD-WARRANTY-1',
        productName: 'Pioneer DMH-Z6350BT',
        claimType: 'warranty',
        reason: 'Touchscreen intermittently freezes',
      });

    expect(createRes.status).toBe(201);
    expect(saveSpy).toHaveBeenCalledTimes(1);
    expect(createRes.body.claim.claimNumber).toMatch(/^RMA-/);
    expect(createRes.body.claim.status).toBe('submitted');

    // Second open claim for same order + item should return 409
    vi.spyOn(RmaClaim, 'findOne').mockResolvedValueOnce({ claimNumber: 'RMA-EXISTING' });
    const dupRes = await request(app)
      .post('/api/rma')
      .set('Authorization', `Bearer ${token}`)
      .send({
        orderId: 'ORD-WARRANTY-1',
        productName: 'Pioneer DMH-Z6350BT',
        claimType: 'warranty',
        reason: 'Duplicate claim',
      });
    expect(dupRes.status).toBe(409);
  });

  it('rejects claims on cancelled orders', async () => {
    const userId = new mongoose.Types.ObjectId().toString();
    vi.spyOn(Order, 'findOne').mockResolvedValue({
      _id: new mongoose.Types.ObjectId(),
      orderId: 'ORD-CANCELLED',
      user: userId,
      orderStatus: 'cancelled',
    });

    const token = signToken({ id: userId, role: 'user' });
    const res = await request(app)
      .post('/api/rma')
      .set('Authorization', `Bearer ${token}`)
      .send({
        orderId: 'ORD-CANCELLED',
        productName: 'TV',
        claimType: 'return',
        reason: 'Changed mind',
      });

    expect(res.status).toBe(400);
  });

  it('restricts admin RMA listing/updates to admin role and resolves claims', async () => {
    vi.spyOn(AuditLog.prototype, 'save').mockResolvedValue();
    const userToken = signToken({ id: new mongoose.Types.ObjectId().toString(), role: 'user' });
    const denied = await request(app)
      .get('/api/rma')
      .set('Authorization', `Bearer ${userToken}`);
    expect(denied.status).toBe(403);

    const claimId = new mongoose.Types.ObjectId().toString();
    const adminToken = signToken({ id: new mongoose.Types.ObjectId().toString(), role: 'admin' });
    vi.spyOn(RmaClaim, 'findByIdAndUpdate').mockReturnValue({
      populate: vi.fn().mockResolvedValue({
        _id: claimId,
        claimNumber: 'RMA-20261220-AB12',
        status: 'approved',
        adminNotes: 'Replacement unit ready for pickup',
      }),
    });

    const okRes = await request(app)
      .patch(`/api/rma/${claimId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'approved', adminNotes: 'Replacement unit ready for pickup' });

    expect(okRes.status).toBe(200);
    expect(okRes.body.claim.status).toBe('approved');
  });
});

import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';

import { app } from '../../app.js';
import { env } from '../../config/env.js';
import User from '../../models/User.js';
import Product from '../../models/Product.js';
import Order from '../../models/Order.js';
import AuditLog from '../../models/AuditLog.js';

const signToken = (payload) => jwt.sign(payload, env.JWT_SECRET, { expiresIn: '1h' });

describe('admin API routes', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('rejects non-admin users from /api/admin/overview', async () => {
    const token = signToken({ id: new mongoose.Types.ObjectId().toString(), role: 'user' });
    const response = await request(app)
      .get('/api/admin/overview')
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(403);
  });

  it('returns metrics and recent orders for admins on /api/admin/overview', async () => {
    vi.spyOn(AuditLog.prototype, 'save').mockResolvedValue();
    vi.spyOn(User, 'countDocuments').mockResolvedValue(12);
    vi.spyOn(Product, 'countDocuments')
      .mockResolvedValueOnce(40)
      .mockResolvedValueOnce(3);
    vi.spyOn(Order, 'countDocuments')
      .mockResolvedValueOnce(25)
      .mockResolvedValueOnce(4);
    vi.spyOn(Order, 'aggregate').mockResolvedValue([{ _id: null, total: 145000 }]);
    const limitMock = vi.fn().mockResolvedValue([{ _id: 'o1', orderId: 'ORD-100', totalCost: 15000 }]);
    vi.spyOn(Order, 'find').mockReturnValue({ sort: vi.fn().mockReturnValue({ limit: limitMock }) });

    const adminToken = signToken({ id: new mongoose.Types.ObjectId().toString(), role: 'admin' });
    const response = await request(app)
      .get('/api/admin/overview')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(response.status).toBe(200);
    expect(response.body.metrics).toEqual({
      totalUsers: 12,
      totalProducts: 40,
      outOfStockProducts: 3,
      totalOrders: 25,
      pendingOrders: 4,
      totalRevenue: 145000,
    });
    expect(response.body.recentOrders).toHaveLength(1);
  });

  it('updates order status and rejects invalid statuses', async () => {
    vi.spyOn(AuditLog.prototype, 'save').mockResolvedValue();
    const orderId = new mongoose.Types.ObjectId().toString();
    const adminToken = signToken({ id: new mongoose.Types.ObjectId().toString(), role: 'admin' });

    const badRes = await request(app)
      .patch(`/api/admin/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ orderStatus: 'shipped-to-mars' });
    expect(badRes.status).toBe(400);

    vi.spyOn(Order, 'findByIdAndUpdate').mockResolvedValue({
      _id: orderId,
      orderId: 'ORD-200',
      orderStatus: 'fulfilled',
    });

    const okRes = await request(app)
      .patch(`/api/admin/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ orderStatus: 'fulfilled' });

    expect(okRes.status).toBe(200);
    expect(okRes.body.order.orderStatus).toBe('fulfilled');
  });

  it('prevents admins from demoting themselves and allows promoting other users', async () => {
    vi.spyOn(AuditLog.prototype, 'save').mockResolvedValue();
    const adminId = new mongoose.Types.ObjectId().toString();
    const otherUserId = new mongoose.Types.ObjectId().toString();
    const adminToken = signToken({ id: adminId, role: 'admin' });

    const selfDemote = await request(app)
      .patch(`/api/admin/users/${adminId}/role`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ role: 'user' });
    expect(selfDemote.status).toBe(400);

    vi.spyOn(User, 'findByIdAndUpdate').mockReturnValue({
      select: vi.fn().mockResolvedValue({
        _id: otherUserId,
        name: 'Jane Doe',
        email: 'jane@example.com',
        role: 'admin',
      }),
    });

    const promoteRes = await request(app)
      .patch(`/api/admin/users/${otherUserId}/role`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ role: 'admin' });

    expect(promoteRes.status).toBe(200);
    expect(promoteRes.body.user.role).toBe('admin');
  });
});

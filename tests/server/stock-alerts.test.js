import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';

import { app } from '../../app.js';
import { env } from '../../config/env.js';
import Product from '../../models/Product.js';
import StockAlert from '../../models/StockAlert.js';
import { dispatchBackInStockAlerts } from '../../routes/stockAlerts.js';

const signToken = (payload) => jwt.sign(payload, env.JWT_SECRET, { expiresIn: '1h' });

describe('Back-in-Stock Alerts API & Restock Dispatch (Slice 5B)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('subscribes a customer to an out-of-stock product and avoids duplicate active alerts', async () => {
    const productId = new mongoose.Types.ObjectId();

    vi.spyOn(Product, 'findById').mockResolvedValue({
      _id: productId,
      name: 'Sony XAV-AX3200',
      price: 38500,
      inStock: false,
      stock: 0,
    });
    vi.spyOn(StockAlert, 'findOne').mockResolvedValueOnce(null);
    const saveSpy = vi.spyOn(StockAlert.prototype, 'save').mockResolvedValue();

    const createRes = await request(app).post('/api/stock-alerts').send({
      productId: productId.toString(),
      email: 'Buyer@Example.com',
      phone: '0712345678',
    });

    expect(createRes.status).toBe(201);
    expect(saveSpy).toHaveBeenCalledTimes(1);
    expect(createRes.body.alert.email).toBe('buyer@example.com');

    // Duplicate subscription returns 200 idempotently
    vi.spyOn(StockAlert, 'findOne').mockResolvedValueOnce({
      _id: new mongoose.Types.ObjectId(),
      email: 'buyer@example.com',
      notified: false,
    });
    const dupRes = await request(app).post('/api/stock-alerts').send({
      productId: productId.toString(),
      email: 'buyer@example.com',
    });
    expect(dupRes.status).toBe(200);
  });

  it('rejects alerts for in-stock products or missing contact details', async () => {
    const productId = new mongoose.Types.ObjectId();

    const missingContact = await request(app).post('/api/stock-alerts').send({
      productId: productId.toString(),
    });
    expect(missingContact.status).toBe(400);

    vi.spyOn(Product, 'findById').mockResolvedValue({
      _id: productId,
      name: 'In Stock TV',
      inStock: true,
      stock: 10,
    });
    const alreadyInStock = await request(app).post('/api/stock-alerts').send({
      productId: productId.toString(),
      email: 'buyer@example.com',
    });
    expect(alreadyInStock.status).toBe(400);
  });

  it('restricts GET /api/stock-alerts to admin users', async () => {
    const userToken = signToken({ id: new mongoose.Types.ObjectId().toString(), role: 'user' });
    const denied = await request(app)
      .get('/api/stock-alerts')
      .set('Authorization', `Bearer ${userToken}`);
    expect(denied.status).toBe(403);

    const adminToken = signToken({ id: new mongoose.Types.ObjectId().toString(), role: 'admin' });
    vi.spyOn(StockAlert, 'find').mockReturnValue({
      sort: vi.fn().mockReturnValue({
        limit: vi.fn().mockResolvedValue([{ productName: 'Sony Stereo', email: 'a@b.com', notified: false }]),
      }),
    });

    const ok = await request(app)
      .get('/api/stock-alerts')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(ok.status).toBe(200);
    expect(ok.body.alerts).toHaveLength(1);
  });

  it('marks pending stock alerts as notified when a product is restocked', async () => {
    const productId = new mongoose.Types.ObjectId();
    const alertId = new mongoose.Types.ObjectId();

    vi.spyOn(StockAlert, 'find').mockResolvedValue([
      { _id: alertId, product: productId, email: 'buyer@example.com', phone: '0712345678', notified: false },
    ]);
    const updateManySpy = vi.spyOn(StockAlert, 'updateMany').mockResolvedValue({ modifiedCount: 1 });

    const count = await dispatchBackInStockAlerts({
      _id: productId,
      name: 'Sony XAV-AX3200',
      price: 38500,
      inStock: true,
      stock: 5,
    });

    expect(count).toBe(1);
    expect(updateManySpy).toHaveBeenCalledWith(
      { _id: { $in: [alertId] } },
      expect.objectContaining({ $set: expect.objectContaining({ notified: true }) })
    );
  });
});

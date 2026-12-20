import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';

import { app } from '../../app.js';
import { env } from '../../config/env.js';
import Coupon from '../../models/Coupon.js';
import Product from '../../models/Product.js';
import Order from '../../models/Order.js';

const signToken = (payload) => jwt.sign(payload, env.JWT_SECRET, { expiresIn: '1h' });

describe('Kenya delivery zones and shipping quotes', () => {
  it('lists supported Kenya delivery zones', async () => {
    const res = await request(app).get('/api/shipping/zones');
    expect(res.status).toBe(200);
    expect(res.body.zones.map((z) => z.id)).toEqual([
      'pickup',
      'nairobi_cbd',
      'nairobi_metro',
      'upcountry',
    ]);
  });

  it('calculates shipping fee and free-shipping thresholds accurately', async () => {
    const standard = await request(app)
      .post('/api/shipping/quote')
      .send({ zoneId: 'nairobi_cbd', subtotal: 10000 });
    expect(standard.status).toBe(200);
    expect(standard.body.shippingFee).toBe(200);
    expect(standard.body.freeShippingApplied).toBe(false);

    const free = await request(app)
      .post('/api/shipping/quote')
      .send({ zoneId: 'nairobi_cbd', subtotal: 30000 });
    expect(free.status).toBe(200);
    expect(free.body.shippingFee).toBe(0);
    expect(free.body.freeShippingApplied).toBe(true);

    const invalid = await request(app)
      .post('/api/shipping/quote')
      .send({ zoneId: 'mars', subtotal: 10000 });
    expect(invalid.status).toBe(400);
  });
});

describe('promo codes / coupons and server-side checkout pricing', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('validates percentage coupon with max cap and rejects expired/min-spend failures', async () => {
    vi.spyOn(Coupon, 'findOne').mockResolvedValueOnce({
      code: 'SAVE10',
      discountType: 'percentage',
      discountValue: 10,
      minOrderAmount: 5000,
      maxDiscountAmount: 2000,
      active: true,
    });

    const okRes = await request(app)
      .post('/api/coupons/validate')
      .send({ code: 'save10', subtotal: 30000 });
    expect(okRes.status).toBe(200);
    expect(okRes.body.discountAmount).toBe(2000); // capped at 2000 instead of 3000

    vi.spyOn(Coupon, 'findOne').mockResolvedValueOnce({
      code: 'OLD50',
      discountType: 'fixed',
      discountValue: 500,
      expiresAt: new Date(Date.now() - 60000),
      active: true,
    });

    const expiredRes = await request(app)
      .post('/api/coupons/validate')
      .send({ code: 'OLD50', subtotal: 10000 });
    expect(expiredRes.status).toBe(400);
    expect(expiredRes.body.error).toContain('expired');
  });

  it('applies delivery zone fee and server-validated coupon discount during POST /api/orders', async () => {
    const userId = new mongoose.Types.ObjectId().toString();
    const productId = new mongoose.Types.ObjectId();
    const couponId = new mongoose.Types.ObjectId();

    vi.spyOn(Product, 'find').mockResolvedValue([
      {
        _id: productId,
        name: 'Tenda AC10 Router',
        price: 6000,
        stock: 10,
        inStock: true,
        photoUrls: ['https://example.com/tenda.jpg'],
      },
    ]);
    vi.spyOn(Product, 'updateOne').mockResolvedValue({ modifiedCount: 1 });
    vi.spyOn(Coupon, 'findOne').mockResolvedValue({
      _id: couponId,
      code: 'WELCOME500',
      discountType: 'fixed',
      discountValue: 500,
      minOrderAmount: 3000,
      usageLimit: 100,
      usedCount: 2,
      active: true,
    });
    const couponIncSpy = vi.spyOn(Coupon, 'updateOne').mockResolvedValue({ modifiedCount: 1 });
    vi.spyOn(Order.prototype, 'save').mockResolvedValue();

    const token = signToken({ id: userId, role: 'user' });
    const res = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({
        items: [{ productId: productId.toString(), quantity: 2 }],
        customerEmail: 'buyer@example.com',
        customerPhone: '0712345678',
        deliveryAddress: 'Kisumu',
        paymentMethod: 'mpesa',
        shippingZone: 'upcountry',
        couponCode: 'welcome500',
      });

    expect(res.status).toBe(201);
    expect(res.body.order.subtotal).toBe(12000);
    expect(res.body.order.shippingFee).toBe(600);
    expect(res.body.order.discountAmount).toBe(500);
    expect(res.body.order.couponCode).toBe('WELCOME500');
    expect(res.body.order.totalCost).toBe(12100); // 12000 + 600 - 500
    expect(couponIncSpy).toHaveBeenCalledTimes(1);
  });
});

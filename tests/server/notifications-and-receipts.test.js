import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import axios from 'axios';

import { app } from '../../app.js';
import { env } from '../../config/env.js';
import Order from '../../models/Order.js';
import Product from '../../models/Product.js';
import { notifyPaymentConfirmed } from '../../utils/notifications.js';

const signToken = (payload) => jwt.sign(payload, env.JWT_SECRET, { expiresIn: '1h' });

describe('transactional notifications & order receipts (Slice 4B)', () => {
  const savedEnv = {};
  const envKeys = [
    'RESEND_API_KEY',
    'NOTIFICATION_FROM_EMAIL',
    'AT_ENV',
    'AT_USERNAME',
    'AT_API_KEY',
    'WHATSAPP_TOKEN',
    'WHATSAPP_PHONE_NUMBER_ID',
  ];

  afterEach(() => {
    vi.restoreAllMocks();
    for (const key of envKeys) {
      if (savedEnv[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = savedEnv[key];
      }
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

  it('degrades gracefully without throwing when notification providers are unconfigured', async () => {
    setEnv({
      RESEND_API_KEY: undefined,
      AT_API_KEY: undefined,
      AT_USERNAME: undefined,
      WHATSAPP_TOKEN: undefined,
      WHATSAPP_PHONE_NUMBER_ID: undefined,
    });
    const postSpy = vi.spyOn(axios, 'post');

    const results = await notifyPaymentConfirmed({
      orderId: 'ORD-SILENT-1',
      totalCost: 15000,
      customerEmail: 'buyer@example.com',
      customerPhone: '0712345678',
      mpesaReceiptNumber: 'ABC123XYZ',
    });

    expect(postSpy).not.toHaveBeenCalled();
    expect(results).toHaveLength(3);
    expect(results.every((r) => r.delivered === false)).toBe(true);
  });

  it('dispatches Resend email, Africa\'s Talking SMS, and WhatsApp when configured', async () => {
    setEnv({
      RESEND_API_KEY: 're_test_123',
      NOTIFICATION_FROM_EMAIL: 'Electromart <orders@electromart.co.ke>',
      AT_ENV: 'sandbox',
      AT_USERNAME: 'sandbox',
      AT_API_KEY: 'at_test_key',
      WHATSAPP_TOKEN: 'wa_test_token',
      WHATSAPP_PHONE_NUMBER_ID: '10987654321',
    });

    const postSpy = vi.spyOn(axios, 'post').mockResolvedValue({ data: { ok: true } });

    const results = await notifyPaymentConfirmed({
      orderId: 'ORD-LIVE-1',
      totalCost: 29500,
      customerEmail: 'buyer@example.com',
      customerPhone: '0712345678',
      mpesaReceiptNumber: 'QWE987654',
    });

    expect(results.every((r) => r.delivered === true)).toBe(true);
    expect(postSpy).toHaveBeenCalledTimes(3);

    const urls = postSpy.mock.calls.map(([url]) => url);
    expect(urls).toContain('https://api.resend.com/emails');
    expect(urls).toContain('https://api.sandbox.africastalking.com/version1/messaging');
    expect(urls).toContain('https://graph.facebook.com/v20.0/10987654321/messages');

    // Verify Kenyan phone normalization for SMS (+254...) and WhatsApp (254...)
    const smsCall = postSpy.mock.calls.find(([u]) => u.includes('africastalking'));
    expect(smsCall[1]).toContain(encodeURIComponent('+254712345678'));
    const waCall = postSpy.mock.calls.find(([u]) => u.includes('graph.facebook.com'));
    expect(waCall[1].to).toBe('254712345678');
  });

  it('enforces auth and ownership on GET /api/orders/:orderId while allowing owner and admin', async () => {
    const unauthRes = await request(app).get('/api/orders/ORD-777');
    expect(unauthRes.status).toBe(401);

    const ownerId = new mongoose.Types.ObjectId().toString();
    const otherId = new mongoose.Types.ObjectId().toString();
    const adminId = new mongoose.Types.ObjectId().toString();

    const sampleOrder = {
      orderId: 'ORD-777',
      user: ownerId,
      totalCost: 42000,
      mpesaReceiptNumber: 'QWE987654',
      items: [{ name: 'Pioneer Stereo', sku: 'PIO-6350', price: 42000, quantity: 1, warrantyMonths: 24 }],
    };

    const findOneSpy = vi.spyOn(Order, 'findOne').mockImplementation(async (filter) => {
      if (filter.orderId !== 'ORD-777') return null;
      if (filter.user && filter.user !== ownerId) return null;
      return sampleOrder;
    });

    const ownerRes = await request(app)
      .get('/api/orders/ORD-777')
      .set('Authorization', `Bearer ${signToken({ id: ownerId, role: 'user' })}`);
    expect(ownerRes.status).toBe(200);
    expect(ownerRes.body.order.orderId).toBe('ORD-777');

    const otherRes = await request(app)
      .get('/api/orders/ORD-777')
      .set('Authorization', `Bearer ${signToken({ id: otherId, role: 'user' })}`);
    expect(otherRes.status).toBe(404);

    const adminRes = await request(app)
      .get('/api/orders/ORD-777')
      .set('Authorization', `Bearer ${signToken({ id: adminId, role: 'admin' })}`);
    expect(adminRes.status).toBe(200);
    expect(adminRes.body.order.mpesaReceiptNumber).toBe('QWE987654');
    expect(findOneSpy).toHaveBeenLastCalledWith({ orderId: 'ORD-777' });
  });

  it('snapshots product sku and warrantyMonths onto order items during POST /api/orders', async () => {
    const userId = new mongoose.Types.ObjectId().toString();
    const productId = new mongoose.Types.ObjectId();

    vi.spyOn(Product, 'find').mockResolvedValue([
      {
        _id: productId,
        sku: 'PIO-DMH-Z6350BT',
        name: 'Pioneer DMH-Z6350BT',
        price: 45000,
        stock: 5,
        inStock: true,
        warrantyMonths: 24,
        photoUrls: ['https://cdn.example.com/pioneer.jpg'],
      },
    ]);
    vi.spyOn(Product, 'updateOne').mockResolvedValue({ modifiedCount: 1 });
    vi.spyOn(Order.prototype, 'save').mockResolvedValue();

    const res = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${signToken({ id: userId, role: 'user' })}`)
      .send({
        orderId: 'ORD-SNAP-1',
        items: [{ productId: productId.toString(), quantity: 1 }],
        customerEmail: 'customer@example.com',
        customerPhone: '0712345678',
        deliveryAddress: 'Westlands, Nairobi',
        paymentMethod: 'cod',
      });

    expect(res.status).toBe(201);
    expect(res.body.order.items[0].sku).toBe('PIO-DMH-Z6350BT');
    expect(res.body.order.items[0].warrantyMonths).toBe(24);
  });
});

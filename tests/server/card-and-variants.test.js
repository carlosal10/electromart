import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import axios from 'axios';

import { app } from '../../app.js';
import { env } from '../../config/env.js';
import Product from '../../models/Product.js';
import Order from '../../models/Order.js';
import PaymentTransaction from '../../models/PaymentTransaction.js';

const signToken = (payload) => jwt.sign(payload, env.JWT_SECRET, { expiresIn: '1h' });

describe('Paystack KES Card Payments & Product Variant Pricing (Phase 2C)', () => {
  const savedPaystackKey = process.env.PAYSTACK_SECRET_KEY;

  afterEach(() => {
    vi.restoreAllMocks();
    if (savedPaystackKey === undefined) delete process.env.PAYSTACK_SECRET_KEY;
    else process.env.PAYSTACK_SECRET_KEY = savedPaystackKey;
  });

  it('initializes and verifies a Paystack KES card payment and validates HMAC-SHA512 webhooks', async () => {
    process.env.PAYSTACK_SECRET_KEY = 'sk_test_electromart_secret';
    const userId = new mongoose.Types.ObjectId().toString();
    const orderDoc = {
      _id: new mongoose.Types.ObjectId(),
      orderId: 'ORD-CARD-1',
      user: userId,
      customerEmail: 'buyer@electromart.co.ke',
      totalCost: 25000,
      paymentMethod: 'card',
      paymentStatus: 'pending',
      orderStatus: 'pending',
      stockReserved: true,
      items: [],
      save: vi.fn().mockResolvedValue(),
    };

    const configRes = await request(app).get('/api/payments/card/config');
    expect(configRes.status).toBe(200);
    expect(configRes.body).toEqual({ configured: true, provider: 'paystack', currency: 'KES' });

    vi.spyOn(Order, 'findOne').mockResolvedValue(orderDoc);
    vi.spyOn(PaymentTransaction.prototype, 'save').mockResolvedValue();
    vi.spyOn(PaymentTransaction, 'findOneAndUpdate').mockResolvedValue({});
    const postSpy = vi.spyOn(axios, 'post').mockResolvedValue({
      data: {
        status: true,
        data: { authorization_url: 'https://checkout.paystack.com/test123' },
      },
    });

    const token = signToken({ id: userId, role: 'user' });
    const initRes = await request(app)
      .post('/api/payments/card/initialize')
      .set('Authorization', `Bearer ${token}`)
      .send({ orderId: 'ORD-CARD-1', callbackUrl: 'https://electromart.co.ke/cart?payment=card' });

    expect(initRes.status).toBe(200);
    expect(initRes.body.success).toBe(true);
    expect(initRes.body.authorizationUrl).toBe('https://checkout.paystack.com/test123');
    // Amount sent to Paystack must be in KES subunits (25000 * 100 = 2500000)
    expect(postSpy.mock.calls[0][1].amount).toBe(2500000);
    expect(postSpy.mock.calls[0][1].currency).toBe('KES');

    // Invalid webhook signature is rejected with 403
    const badWebhook = await request(app)
      .post('/api/payments/card/webhook')
      .set('x-paystack-signature', 'bad-signature')
      .send({ event: 'charge.success', data: { reference: initRes.body.reference, amount: 2500000 } });
    expect(badWebhook.status).toBe(403);

    // Valid HMAC-SHA512 webhook settles the order idempotently
    const webhookBody = {
      event: 'charge.success',
      data: {
        reference: initRes.body.reference,
        amount: 2500000,
        gateway_response: 'Approved',
      },
    };
    const validSig = crypto
      .createHmac('sha512', 'sk_test_electromart_secret')
      .update(JSON.stringify(webhookBody))
      .digest('hex');

    const okWebhook = await request(app)
      .post('/api/payments/card/webhook')
      .set('x-paystack-signature', validSig)
      .send(webhookBody);

    expect(okWebhook.status).toBe(200);
    expect(orderDoc.paymentStatus).toBe('paid');
    expect(orderDoc.orderStatus).toBe('paid');
    expect(orderDoc.mpesaReceiptNumber).toBe(initRes.body.reference);
  });

  it('prices orders using the authoritative Product variant price & SKU and rejects invalid variants', async () => {
    const userId = new mongoose.Types.ObjectId().toString();
    const productId = new mongoose.Types.ObjectId();

    vi.spyOn(Product, 'find').mockResolvedValue([
      {
        _id: productId,
        sku: 'SAM-S25-128',
        name: 'Samsung Galaxy S25',
        price: 115000,
        stock: 10,
        inStock: true,
        warrantyMonths: 24,
        photoUrls: ['https://cdn.example.com/s25.jpg'],
        variants: [
          { label: '128GB / Black', sku: 'SAM-S25-128', price: 115000, stock: 6 },
          { label: '256GB / Titanium', sku: 'SAM-S25-256', price: 132000, stock: 4 },
        ],
      },
    ]);
    vi.spyOn(Product, 'updateOne').mockResolvedValue({ modifiedCount: 1 });
    vi.spyOn(Order.prototype, 'save').mockResolvedValue();

    const token = signToken({ id: userId, role: 'user' });
    const res = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({
        orderId: 'ORD-VAR-1',
        items: [{ productId: productId.toString(), quantity: 1, variantLabel: '256GB / Titanium' }],
        customerEmail: 'buyer@example.com',
        customerPhone: '0712345678',
        deliveryAddress: 'Nairobi',
        paymentMethod: 'card',
      });

    expect(res.status).toBe(201);
    expect(res.body.order.totalCost).toBe(132000);
    expect(res.body.order.items[0].sku).toBe('SAM-S25-256');
    expect(res.body.order.items[0].variantLabel).toBe('256GB / Titanium');

    const badVariantRes = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({
        items: [{ productId: productId.toString(), quantity: 1, variantLabel: '1TB / Gold' }],
        customerEmail: 'buyer@example.com',
        customerPhone: '0712345678',
        deliveryAddress: 'Nairobi',
        paymentMethod: 'cod',
      });
    expect(badVariantRes.status).toBe(400);
  });
});

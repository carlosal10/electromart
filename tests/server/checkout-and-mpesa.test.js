import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import axios from 'axios';

import { app } from '../../app.js';
import { env } from '../../config/env.js';
import Product from '../../models/Product.js';
import Order from '../../models/Order.js';

const signToken = (payload) => jwt.sign(payload, env.JWT_SECRET, { expiresIn: '1h' });

describe('order pricing and stock validation', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('recalculates totalCost from database product prices and sets mpesa orders to pending', async () => {
    const userId = new mongoose.Types.ObjectId().toString();
    const productId = new mongoose.Types.ObjectId();

    vi.spyOn(Product, 'find').mockResolvedValue([
      {
        _id: productId,
        name: 'Pioneer Radio',
        price: 15000,
        stock: 5,
        inStock: true,
        photoUrls: ['https://example.com/radio.jpg'],
      },
    ]);
    const saveSpy = vi.spyOn(Order.prototype, 'save').mockResolvedValue();

    const token = signToken({ id: userId, role: 'user' });
    const response = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({
        orderId: 'ORD-SERVER-PRICE',
        items: [{ productId: productId.toString(), price: 1, quantity: 2 }],
        totalItems: 2,
        totalCost: 2, // Attempted client-side price tampering
        customerEmail: 'buyer@example.com',
        customerPhone: '0712345678',
        deliveryAddress: 'Nairobi CBD',
        paymentMethod: 'mpesa',
      });

    expect(response.status).toBe(201);
    expect(saveSpy).toHaveBeenCalledTimes(1);
    expect(response.body.order.totalCost).toBe(30000);
    expect(response.body.order.totalItems).toBe(2);
    expect(response.body.order.paymentStatus).toBe('pending');
    expect(response.body.order.orderStatus).toBe('pending');
  });

  it('rejects orders exceeding available stock', async () => {
    const userId = new mongoose.Types.ObjectId().toString();
    const productId = new mongoose.Types.ObjectId();

    vi.spyOn(Product, 'find').mockResolvedValue([
      {
        _id: productId,
        name: 'Limited Speaker',
        price: 8000,
        stock: 1,
        inStock: true,
        photoUrls: [],
      },
    ]);

    const token = signToken({ id: userId, role: 'user' });
    const response = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({
        items: [{ productId: productId.toString(), quantity: 3 }],
        customerEmail: 'buyer@example.com',
        customerPhone: '0712345678',
        deliveryAddress: 'Westlands',
        paymentMethod: 'cod',
      });

    expect(response.status).toBe(400);
    expect(response.body.error).toContain('Insufficient stock');
  });
});

describe('M-Pesa STK Push and idempotent callbacks', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    vi.restoreAllMocks();
    process.env = { ...originalEnv };
  });

  it('initiates STK push using the server order total and records CheckoutRequestID', async () => {
    process.env.MPESA_SHORTCODE = '174379';
    process.env.MPESA_PASSKEY = 'test-passkey';
    process.env.MPESA_CONSUMER_KEY = 'test-key';
    process.env.MPESA_CONSUMER_SECRET = 'test-secret';
    process.env.MPESA_CALLBACK_URL = 'https://example.com/api/payments/callback';

    const userId = new mongoose.Types.ObjectId().toString();
    const orderMock = {
      orderId: 'ORD-MPESA-1',
      user: userId,
      totalCost: 22500,
      paymentStatus: 'pending',
      orderStatus: 'pending',
      save: vi.fn().mockResolvedValue(),
    };
    vi.spyOn(Order, 'findOne').mockResolvedValue(orderMock);
    vi.spyOn(axios, 'get').mockResolvedValue({ data: { access_token: 'mock-access-token' } });
    const postSpy = vi.spyOn(axios, 'post').mockResolvedValue({
      data: { ResponseCode: '0', CheckoutRequestID: 'ws_CO_123456' },
    });

    const token = signToken({ id: userId, role: 'user' });
    const response = await request(app)
      .post('/api/payments/stkpush')
      .set('Authorization', `Bearer ${token}`)
      .send({
        orderId: 'ORD-MPESA-1',
        phone: '0712345678',
        amount: 1, // Must be ignored in favor of order.totalCost
      });

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.checkoutRequestId).toBe('ws_CO_123456');

    const sentPayload = postSpy.mock.calls[0][1];
    expect(sentPayload.Amount).toBe(22500);
    expect(sentPayload.PhoneNumber).toBe('254712345678');
    expect(orderMock.paymentStatus).toBe('payment_requested');
    expect(orderMock.mpesaCheckoutRequestId).toBe('ws_CO_123456');
    expect(orderMock.save).toHaveBeenCalledTimes(1);
  });

  it('marks order paid, decrements stock on ResultCode 0, and stays idempotent on retries', async () => {
    const productId = new mongoose.Types.ObjectId();
    const orderMock = {
      orderId: 'ORD-MPESA-2',
      totalCost: 12000,
      paymentStatus: 'payment_requested',
      orderStatus: 'payment_requested',
      mpesaCheckoutRequestId: 'ws_CO_999',
      items: [{ productId, quantity: 2 }],
      save: vi.fn().mockResolvedValue(),
    };

    vi.spyOn(Order, 'findOne').mockResolvedValue(orderMock);
    const updateProductSpy = vi.spyOn(Product, 'updateOne').mockResolvedValue({ modifiedCount: 1 });

    const callbackBody = {
      Body: {
        stkCallback: {
          CheckoutRequestID: 'ws_CO_999',
          ResultCode: 0,
          ResultDesc: 'The service request is processed successfully.',
          CallbackMetadata: {
            Item: [
              { Name: 'Amount', Value: 12000 },
              { Name: 'MpesaReceiptNumber', Value: 'QWE123RTY4' },
            ],
          },
        },
      },
    };

    const firstRes = await request(app).post('/api/payments/callback').send(callbackBody);
    expect(firstRes.status).toBe(200);
    expect(firstRes.body.status).toBe('paid');
    expect(orderMock.paymentStatus).toBe('paid');
    expect(orderMock.orderStatus).toBe('paid');
    expect(orderMock.mpesaReceiptNumber).toBe('QWE123RTY4');
    expect(updateProductSpy).toHaveBeenCalledWith(
      { _id: productId, stock: { $gte: 2 } },
      { $inc: { stock: -2 } }
    );

    // Second identical callback must be a no-op
    updateProductSpy.mockClear();
    const retryRes = await request(app).post('/api/payments/callback').send(callbackBody);
    expect(retryRes.status).toBe(200);
    expect(retryRes.body.status).toBe('already_processed');
    expect(updateProductSpy).not.toHaveBeenCalled();
  });

  it('marks order failed on non-zero Daraja ResultCode', async () => {
    const orderMock = {
      orderId: 'ORD-MPESA-3',
      totalCost: 5000,
      paymentStatus: 'payment_requested',
      orderStatus: 'payment_requested',
      mpesaCheckoutRequestId: 'ws_CO_FAIL',
      save: vi.fn().mockResolvedValue(),
    };
    vi.spyOn(Order, 'findOne').mockResolvedValue(orderMock);

    const res = await request(app)
      .post('/api/payments/callback')
      .send({
        Body: {
          stkCallback: {
            CheckoutRequestID: 'ws_CO_FAIL',
            ResultCode: 1032,
            ResultDesc: 'Request cancelled by user',
          },
        },
      });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('failed');
    expect(orderMock.paymentStatus).toBe('failed');
    expect(orderMock.orderStatus).toBe('failed');
  });
});

import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import axios from 'axios';

import { app } from '../../app.js';
import { env } from '../../config/env.js';
import Product from '../../models/Product.js';
import Order from '../../models/Order.js';
import PaymentTransaction from '../../models/PaymentTransaction.js';

const signToken = (payload) => jwt.sign(payload, env.JWT_SECRET, { expiresIn: '1h' });

describe('order pricing, atomic stock reservation, and cancellation', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('recalculates totalCost from DB prices, atomically reserves stock, and sets mpesa orders to pending', async () => {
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
    const updateProductSpy = vi.spyOn(Product, 'updateOne').mockResolvedValue({ modifiedCount: 1 });
    const saveSpy = vi.spyOn(Order.prototype, 'save').mockResolvedValue();

    const token = signToken({ id: userId, role: 'user' });
    const response = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({
        orderId: 'ORD-SERVER-PRICE',
        items: [{ productId: productId.toString(), price: 1, quantity: 2 }],
        totalItems: 2,
        totalCost: 2,
        customerEmail: 'buyer@example.com',
        customerPhone: '0712345678',
        deliveryAddress: 'Nairobi CBD',
        paymentMethod: 'mpesa',
      });

    expect(response.status).toBe(201);
    expect(saveSpy).toHaveBeenCalledTimes(1);
    expect(updateProductSpy).toHaveBeenCalledWith(
      { _id: productId, inStock: true, stock: { $gte: 2 } },
      { $inc: { stock: -2 } }
    );
    expect(response.body.order.totalCost).toBe(30000);
    expect(response.body.order.totalItems).toBe(2);
    expect(response.body.order.paymentStatus).toBe('pending');
    expect(response.body.order.stockReserved).toBe(true);
  });

  it('returns 409 Conflict when concurrent checkout exhausts atomic stock guard', async () => {
    const userId = new mongoose.Types.ObjectId().toString();
    const productId = new mongoose.Types.ObjectId();

    vi.spyOn(Product, 'find').mockResolvedValue([
      {
        _id: productId,
        name: 'Last Unit TV',
        price: 18500,
        stock: 1,
        inStock: true,
        photoUrls: [],
      },
    ]);
    vi.spyOn(Product, 'updateOne').mockResolvedValue({ modifiedCount: 0 });

    const token = signToken({ id: userId, role: 'user' });
    const response = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({
        items: [{ productId: productId.toString(), quantity: 1 }],
        customerEmail: 'buyer@example.com',
        customerPhone: '0712345678',
        deliveryAddress: 'Westlands',
        paymentMethod: 'mpesa',
      });

    expect(response.status).toBe(409);
    expect(response.body.error).toContain('Insufficient stock');
  });

  it('allows customer to cancel an unpaid order and restores reserved stock', async () => {
    const userId = new mongoose.Types.ObjectId().toString();
    const productId = new mongoose.Types.ObjectId();
    const orderMock = {
      orderId: 'ORD-CANCEL-1',
      user: userId,
      orderStatus: 'pending',
      paymentStatus: 'pending',
      stockReserved: true,
      items: [{ productId, quantity: 2 }],
      save: vi.fn().mockResolvedValue(),
    };

    vi.spyOn(Order, 'findOne').mockResolvedValue(orderMock);
    const updateProductSpy = vi.spyOn(Product, 'updateOne').mockResolvedValue({ modifiedCount: 1 });

    const token = signToken({ id: userId, role: 'user' });
    const res = await request(app)
      .post('/api/orders/ORD-CANCEL-1/cancel')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(orderMock.orderStatus).toBe('cancelled');
    expect(orderMock.stockReserved).toBe(false);
    expect(updateProductSpy).toHaveBeenCalledWith(
      { _id: productId },
      { $inc: { stock: 2 }, $set: { inStock: true } }
    );
  });
});

describe('M-Pesa STK Push, live query reconciliation, and idempotent callbacks', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    vi.restoreAllMocks();
    process.env = { ...originalEnv };
  });

  it('initiates STK push using server order total, logs PaymentTransaction, and appends callback secret', async () => {
    process.env.MPESA_SHORTCODE = '174379';
    process.env.MPESA_PASSKEY = 'test-passkey';
    process.env.MPESA_CONSUMER_KEY = 'test-key';
    process.env.MPESA_CONSUMER_SECRET = 'test-secret';
    process.env.MPESA_CALLBACK_URL = 'https://example.com/api/payments/callback';
    process.env.MPESA_CALLBACK_SECRET = 'cb-secret-42';

    const userId = new mongoose.Types.ObjectId().toString();
    const orderMock = {
      _id: new mongoose.Types.ObjectId(),
      orderId: 'ORD-MPESA-1',
      user: userId,
      totalCost: 22500,
      paymentStatus: 'pending',
      orderStatus: 'pending',
      stockReserved: true,
      save: vi.fn().mockResolvedValue(),
    };
    vi.spyOn(Order, 'findOne').mockResolvedValue(orderMock);
    vi.spyOn(PaymentTransaction.prototype, 'save').mockResolvedValue();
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
        amount: 1,
      });

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.checkoutRequestId).toBe('ws_CO_123456');

    const sentPayload = postSpy.mock.calls[0][1];
    expect(sentPayload.Amount).toBe(22500);
    expect(sentPayload.PhoneNumber).toBe('254712345678');
    expect(sentPayload.CallBackURL).toBe('https://example.com/api/payments/callback?token=cb-secret-42');
    expect(orderMock.paymentStatus).toBe('payment_requested');
    expect(orderMock.mpesaCheckoutRequestId).toBe('ws_CO_123456');
  });

  it('rejects callbacks with invalid secret when MPESA_CALLBACK_SECRET is configured', async () => {
    process.env.MPESA_CALLBACK_SECRET = 'expected-secret';
    const res = await request(app)
      .post('/api/payments/callback?token=wrong')
      .send({ Body: { stkCallback: { CheckoutRequestID: 'ws_1', ResultCode: 0 } } });
    expect(res.status).toBe(403);
  });

  it('marks order paid without double-decrementing reserved stock and stays idempotent on retries', async () => {
    const productId = new mongoose.Types.ObjectId();
    const orderMock = {
      orderId: 'ORD-MPESA-2',
      totalCost: 12000,
      paymentStatus: 'payment_requested',
      orderStatus: 'payment_requested',
      mpesaCheckoutRequestId: 'ws_CO_999',
      stockReserved: true,
      items: [{ productId, quantity: 2 }],
      save: vi.fn().mockResolvedValue(),
    };

    vi.spyOn(Order, 'findOne').mockResolvedValue(orderMock);
    vi.spyOn(PaymentTransaction, 'findOneAndUpdate').mockResolvedValue({});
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
    expect(orderMock.mpesaReceiptNumber).toBe('QWE123RTY4');
    // Stock was already reserved at order creation — must not double-decrement
    expect(updateProductSpy).not.toHaveBeenCalled();

    const retryRes = await request(app).post('/api/payments/callback').send(callbackBody);
    expect(retryRes.status).toBe(200);
    expect(retryRes.body.status).toBe('already_processed');
  });

  it('releases reserved stock on failed Daraja callback', async () => {
    const productId = new mongoose.Types.ObjectId();
    const orderMock = {
      orderId: 'ORD-MPESA-3',
      totalCost: 5000,
      paymentStatus: 'payment_requested',
      orderStatus: 'payment_requested',
      mpesaCheckoutRequestId: 'ws_CO_FAIL',
      stockReserved: true,
      items: [{ productId, quantity: 1 }],
      save: vi.fn().mockResolvedValue(),
    };
    vi.spyOn(Order, 'findOne').mockResolvedValue(orderMock);
    vi.spyOn(PaymentTransaction, 'findOneAndUpdate').mockResolvedValue({});
    const restoreSpy = vi.spyOn(Product, 'updateOne').mockResolvedValue({ modifiedCount: 1 });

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
    expect(orderMock.stockReserved).toBe(false);
    expect(restoreSpy).toHaveBeenCalledWith(
      { _id: productId },
      { $inc: { stock: 1 }, $set: { inStock: true } }
    );
  });

  it('reconciles payment status via Daraja STK Query endpoint', async () => {
    process.env.MPESA_SHORTCODE = '174379';
    process.env.MPESA_PASSKEY = 'test-passkey';
    process.env.MPESA_CONSUMER_KEY = 'test-key';
    process.env.MPESA_CONSUMER_SECRET = 'test-secret';

    const userId = new mongoose.Types.ObjectId().toString();
    const orderMock = {
      orderId: 'ORD-QUERY-1',
      user: userId,
      totalCost: 9000,
      paymentMethod: 'mpesa',
      paymentStatus: 'payment_requested',
      orderStatus: 'payment_requested',
      mpesaCheckoutRequestId: 'ws_CO_QUERY',
      stockReserved: true,
      items: [],
      save: vi.fn().mockResolvedValue(),
    };
    vi.spyOn(Order, 'findOne').mockResolvedValue(orderMock);
    vi.spyOn(PaymentTransaction, 'findOneAndUpdate').mockResolvedValue({});
    vi.spyOn(axios, 'get').mockResolvedValue({ data: { access_token: 'mock-token' } });
    vi.spyOn(axios, 'post').mockResolvedValue({
      data: { ResultCode: '0', ResultDesc: 'The service request is processed successfully.' },
    });

    const token = signToken({ id: userId, role: 'user' });
    const res = await request(app)
      .post('/api/payments/query/ORD-QUERY-1')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.paymentStatus).toBe('paid');
    expect(res.body.orderStatus).toBe('paid');
  });
});

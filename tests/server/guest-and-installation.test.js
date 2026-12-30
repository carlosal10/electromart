import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';

import { app } from '../../app.js';
import Product from '../../models/Product.js';
import Order from '../../models/Order.js';

describe('Guest Checkout, Installation Add-on Pricing, and Order Tracking (Phase 2B)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('calculates server-authoritative installationTotal and issues a scoped guestToken on POST /api/orders/guest', async () => {
    const productId = new mongoose.Types.ObjectId();

    vi.spyOn(Product, 'find').mockResolvedValue([
      {
        _id: productId,
        sku: 'PIO-6350',
        name: 'Pioneer DMH-Z6350BT',
        price: 40000,
        installationFee: 2500,
        stock: 5,
        inStock: true,
        warrantyMonths: 24,
        photoUrls: ['https://res.cloudinary.com/demo/image/upload/v1/pioneer.jpg'],
      },
    ]);
    vi.spyOn(Product, 'updateOne').mockResolvedValue({ modifiedCount: 1 });
    vi.spyOn(Order.prototype, 'save').mockResolvedValue();

    const createRes = await request(app)
      .post('/api/orders/guest')
      .send({
        orderId: 'ORD-GUEST-100',
        items: [
          {
            productId: productId.toString(),
            quantity: 2,
            includeInstallation: true,
            installationFee: 1, // ignored: server uses catalog fee (2500 * 2 = 5000)
          },
        ],
        customerEmail: 'guest@electromart.co.ke',
        customerPhone: '0712345678',
        deliveryAddress: 'Westlands, Nairobi',
        paymentMethod: 'cod',
        shippingZone: 'pickup',
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.guestToken).toBeTruthy();
    expect(createRes.body.order.isGuest).toBe(true);
    expect(createRes.body.order.subtotal).toBe(80000);
    expect(createRes.body.order.installationTotal).toBe(5000);
    expect(createRes.body.order.totalCost).toBe(85000);
    expect(createRes.body.order.items[0].includeInstallation).toBe(true);
    expect(createRes.body.order.items[0].installationFee).toBe(2500);

    // Scoped guestToken can read its own order receipt, but NOT another order
    const guestToken = createRes.body.guestToken;
    vi.spyOn(Order, 'findOne').mockResolvedValue({
      orderId: 'ORD-GUEST-100',
      isGuest: true,
      totalCost: 85000,
      installationTotal: 5000,
      paymentStatus: 'cod',
      orderStatus: 'pending',
    });

    const ownReceipt = await request(app)
      .get('/api/orders/ORD-GUEST-100')
      .set('Authorization', `Bearer ${guestToken}`);
    expect(ownReceipt.status).toBe(200);
    expect(ownReceipt.body.order.installationTotal).toBe(5000);

    const otherReceipt = await request(app)
      .get('/api/orders/ORD-OTHER-999')
      .set('Authorization', `Bearer ${guestToken}`);
    expect(otherReceipt.status).toBe(404);
  });

  it('tracks an order via POST /api/orders/track using matching email or normalized Kenyan phone', async () => {
    vi.spyOn(Order, 'findOne').mockResolvedValue({
      orderId: 'ORD-TRACK-55',
      date: new Date('2026-12-30T10:00:00Z'),
      orderStatus: 'paid',
      paymentMethod: 'mpesa',
      paymentStatus: 'paid',
      mpesaReceiptNumber: 'XYZ789123',
      customerEmail: 'buyer@electromart.co.ke',
      customerPhone: '0712345678',
      shippingZone: 'nairobi_cbd',
      subtotal: 40000,
      installationTotal: 2500,
      shippingFee: 0,
      discountAmount: 0,
      totalCost: 42500,
      totalItems: 1,
      items: [
        {
          name: 'Pioneer DMH-Z6350BT',
          sku: 'PIO-6350',
          quantity: 1,
          price: 40000,
          includeInstallation: true,
          installationFee: 2500,
          warrantyMonths: 24,
        },
      ],
    });

    // Match by +254 normalized phone format
    const phoneRes = await request(app)
      .post('/api/orders/track')
      .send({ orderId: 'ORD-TRACK-55', contact: '+254 712 345 678' });
    expect(phoneRes.status).toBe(200);
    expect(phoneRes.body.order.mpesaReceiptNumber).toBe('XYZ789123');
    expect(phoneRes.body.order.installationTotal).toBe(2500);

    // Mismatched contact returns 404 (never leaks order info)
    const wrongRes = await request(app)
      .post('/api/orders/track')
      .send({ orderId: 'ORD-TRACK-55', contact: 'stranger@example.com' });
    expect(wrongRes.status).toBe(404);
  });
});

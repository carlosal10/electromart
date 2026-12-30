import express from 'express';
import crypto from 'crypto';
import axios from 'axios';

import Order from '../models/Order.js';
import PaymentTransaction from '../models/PaymentTransaction.js';
import { requireAuth } from '../middleware/auth.js';
import { InsufficientStockError, reserveStock, restoreStock } from '../utils/inventory.js';
import { notifyPaymentConfirmed, notifyPaymentFailed } from '../utils/notifications.js';
import { logger } from '../utils/logger.js';

const router = express.Router();

const PAYSTACK_BASE_URL = 'https://api.paystack.co';

const getPaystackKey = () => (process.env.PAYSTACK_SECRET_KEY || '').trim();

const buildOrderOwnershipFilter = (orderId, user) => {
  if (user?.role === 'guest') {
    return user.guestOrderId === orderId ? { orderId, isGuest: true } : null;
  }
  if (user?.role === 'admin') {
    return { orderId };
  }
  return { orderId, user: user.id };
};

export const verifyPaystackSignature = (rawPayload, signature, secret) => {
  if (!signature || !secret) return false;
  const expected = crypto.createHmac('sha512', secret).update(rawPayload).digest('hex');
  const sigBuf = Buffer.from(String(signature));
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
};

const settleCardOrder = async (order, { status, reference, paidSubunits, gatewayResponse }) => {
  if (order.paymentStatus === 'paid') {
    return 'already_processed';
  }

  if (status === 'success') {
    const expectedSubunits = Math.round(Number(order.totalCost) * 100);
    if (paidSubunits !== undefined && Number(paidSubunits) < expectedSubunits) {
      order.paymentStatus = 'failed';
      order.orderStatus = 'failed';
      order.mpesaResultDesc = 'Card payment amount is less than order total';
      if (order.stockReserved) {
        await restoreStock(order.items);
        order.stockReserved = false;
      }
      await order.save();
      return 'amount_mismatch';
    }

    if (!order.stockReserved) {
      await reserveStock(order.items || []).catch(() => undefined);
      order.stockReserved = true;
    }

    order.paymentStatus = 'paid';
    order.orderStatus = 'paid';
    order.mpesaReceiptNumber = String(reference || order.mpesaCheckoutRequestId || '');
    order.mpesaResultDesc = gatewayResponse || 'Card payment confirmed';
    order.paidAt = new Date();
    await order.save();

    await PaymentTransaction.findOneAndUpdate(
      { checkoutRequestId: reference },
      { $set: { status: 'paid', receiptNumber: reference, resultDesc: order.mpesaResultDesc } }
    ).catch(() => undefined);

    notifyPaymentConfirmed(order).catch(() => undefined);
    return 'paid';
  }

  if (status === 'failed' || status === 'abandoned') {
    if (order.stockReserved) {
      await restoreStock(order.items);
      order.stockReserved = false;
    }
    order.paymentStatus = 'failed';
    order.orderStatus = 'failed';
    order.mpesaResultDesc = gatewayResponse || 'Card payment failed or abandoned';
    await order.save();

    await PaymentTransaction.findOneAndUpdate(
      { checkoutRequestId: reference },
      { $set: { status: 'failed', resultDesc: order.mpesaResultDesc } }
    ).catch(() => undefined);

    notifyPaymentFailed(order).catch(() => undefined);
    return 'failed';
  }

  return 'pending';
};

// GET /api/payments/card/config - tells UI whether live Paystack card checkout is enabled
router.get('/config', (_req, res) => {
  res.json({
    configured: Boolean(getPaystackKey()),
    provider: 'paystack',
    currency: 'KES',
  });
});

// POST /api/payments/card/initialize - creates a Paystack KES checkout session for a verified order
router.post('/initialize', requireAuth, async (req, res) => {
  const secretKey = getPaystackKey();
  if (!secretKey) {
    return res.status(503).json({
      success: false,
      error: 'Card payment gateway is not configured yet. Please pay via M-Pesa or Cash on Delivery.',
    });
  }

  const orderId = String(req.body?.orderId || '').trim();
  const callbackUrl = String(req.body?.callbackUrl || '').trim();
  if (!orderId) {
    return res.status(400).json({ success: false, error: 'orderId is required.' });
  }

  try {
    const filter = buildOrderOwnershipFilter(orderId, req.user);
    const order = filter ? await Order.findOne(filter) : null;
    if (!order) {
      return res.status(404).json({ success: false, error: 'Order not found.' });
    }
    if (order.paymentStatus === 'paid' || order.orderStatus === 'paid' || order.orderStatus === 'fulfilled') {
      return res.status(409).json({ success: false, error: 'Order has already been paid.' });
    }
    if (order.orderStatus === 'cancelled') {
      return res.status(400).json({ success: false, error: 'Cannot pay for a cancelled order.' });
    }

    const amountSubunits = Math.round(Number(order.totalCost) * 100);
    if (!Number.isFinite(amountSubunits) || amountSubunits < 100) {
      return res.status(400).json({ success: false, error: 'Invalid order total for card payment.' });
    }

    if (!order.stockReserved && Array.isArray(order.items) && order.items.length > 0) {
      await reserveStock(order.items);
      order.stockReserved = true;
    }

    const reference = `EM-CARD-${order.orderId}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const payload = {
      email: order.customerEmail,
      amount: amountSubunits,
      currency: 'KES',
      reference,
      ...(callbackUrl ? { callback_url: callbackUrl } : {}),
      metadata: {
        orderId: order.orderId,
      },
    };

    const { data } = await axios.post(`${PAYSTACK_BASE_URL}/transaction/initialize`, payload, {
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/json',
      },
      timeout: 8000,
    });

    if (!data?.status || !data?.data?.authorization_url) {
      return res.status(502).json({
        success: false,
        error: data?.message || 'Could not initialize card payment session.',
      });
    }

    order.paymentMethod = 'card';
    order.paymentStatus = 'payment_requested';
    order.orderStatus = 'payment_requested';
    order.mpesaCheckoutRequestId = reference;
    await order.save();

    if (order._id) {
      const tx = new PaymentTransaction({
        order: order._id,
        orderId: order.orderId,
        ...(req.user.id ? { user: req.user.id } : {}),
        provider: 'card',
        amount: Math.round(Number(order.totalCost)),
        checkoutRequestId: reference,
        status: 'initiated',
      });
      await tx.save().catch(() => undefined);
    }

    return res.json({
      success: true,
      reference,
      authorizationUrl: data.data.authorization_url,
    });
  } catch (err) {
    if (err instanceof InsufficientStockError) {
      return res.status(409).json({ success: false, error: err.message });
    }
    logger.error({ err: err.response?.data || err.message, orderId }, 'Paystack initialization failed');
    return res.status(500).json({ success: false, error: 'Failed to start card checkout.' });
  }
});

// GET /api/payments/card/verify/:reference - verifies Paystack payment on return
router.get('/verify/:reference', requireAuth, async (req, res) => {
  const secretKey = getPaystackKey();
  if (!secretKey) {
    return res.status(503).json({ error: 'Card payment gateway is not configured.' });
  }

  const reference = String(req.params.reference || '').trim();
  if (!reference) {
    return res.status(400).json({ error: 'Payment reference is required.' });
  }

  try {
    const order = await Order.findOne({ mpesaCheckoutRequestId: reference });
    if (!order) {
      return res.status(404).json({ error: 'Order not found for this payment reference.' });
    }

    // Verify requester owns the order (registered user, scoped guest, or admin)
    const allowed =
      req.user.role === 'admin' ||
      (req.user.role === 'guest' && req.user.guestOrderId === order.orderId) ||
      (order.user && String(order.user) === String(req.user.id));
    if (!allowed) {
      return res.status(404).json({ error: 'Order not found.' });
    }

    if (order.paymentStatus === 'paid') {
      return res.json({
        orderId: order.orderId,
        paymentStatus: order.paymentStatus,
        orderStatus: order.orderStatus,
        mpesaReceiptNumber: order.mpesaReceiptNumber,
        totalCost: order.totalCost,
      });
    }

    const { data } = await axios.get(
      `${PAYSTACK_BASE_URL}/transaction/verify/${encodeURIComponent(reference)}`,
      {
        headers: { Authorization: `Bearer ${secretKey}` },
        timeout: 8000,
      }
    );

    const txData = data?.data || {};
    await settleCardOrder(order, {
      status: txData.status,
      reference,
      paidSubunits: txData.amount,
      gatewayResponse: txData.gateway_response,
    });

    return res.json({
      orderId: order.orderId,
      paymentStatus: order.paymentStatus,
      orderStatus: order.orderStatus,
      mpesaReceiptNumber: order.mpesaReceiptNumber || null,
      mpesaResultDesc: order.mpesaResultDesc || null,
      totalCost: order.totalCost,
    });
  } catch (err) {
    logger.error({ err: err.response?.data || err.message, reference }, 'Paystack verification failed');
    return res.status(502).json({ error: 'Could not verify card payment right now.' });
  }
});

// POST /api/payments/card/webhook - HMAC-SHA512 verified Paystack webhook handler
router.post('/webhook', async (req, res) => {
  const secretKey = getPaystackKey();
  const signature = req.headers['x-paystack-signature'];
  const rawBody = JSON.stringify(req.body || {});

  if (!verifyPaystackSignature(rawBody, signature, secretKey)) {
    return res.status(403).json({ error: 'Invalid webhook signature.' });
  }

  try {
    const event = req.body?.event;
    const txData = req.body?.data || {};
    const reference = txData.reference;
    if (event === 'charge.success' && reference) {
      const order = await Order.findOne({ mpesaCheckoutRequestId: reference });
      if (order) {
        await settleCardOrder(order, {
          status: 'success',
          reference,
          paidSubunits: txData.amount,
          gatewayResponse: txData.gateway_response || 'Paystack webhook confirmed',
        });
      }
    }
    return res.status(200).json({ received: true });
  } catch (err) {
    logger.error({ err }, 'Paystack webhook error');
    return res.status(500).json({ error: 'Webhook processing failed.' });
  }
});

export default router;

import express from 'express';
import axios from 'axios';

import Order from '../models/Order.js';
import PaymentTransaction from '../models/PaymentTransaction.js';
import { requireAuth } from '../middleware/auth.js';
import { InsufficientStockError, reserveStock, restoreStock } from '../utils/inventory.js';
import { notifyPaymentConfirmed, notifyPaymentFailed } from '../utils/notifications.js';
import { logger } from '../utils/logger.js';

const router = express.Router();

const getMpesaConfig = () => {
  const isProd = (process.env.MPESA_ENV || 'sandbox').toLowerCase() === 'production';
  return {
    baseUrl: isProd ? 'https://api.safaricom.co.ke' : 'https://sandbox.safaricom.co.ke',
    shortCode: process.env.MPESA_SHORTCODE || process.env.BUSINESS_SHORT_CODE || '',
    passKey: process.env.MPESA_PASSKEY || process.env.PASS_KEY || '',
    consumerKey: process.env.MPESA_CONSUMER_KEY || process.env.CONSUMER_KEY || '',
    consumerSecret: process.env.MPESA_CONSUMER_SECRET || process.env.CONSUMER_SECRET || '',
    callbackUrl: process.env.MPESA_CALLBACK_URL || process.env.CALLBACK_URL || '',
    callbackSecret: process.env.MPESA_CALLBACK_SECRET || '',
  };
};

export const normalizeKenyanPhone = (rawPhone) => {
  const digits = String(rawPhone || '').replace(/[\s\-+]/g, '');
  if (/^0[17]\d{8}$/.test(digits)) return `254${digits.slice(1)}`;
  if (/^254[17]\d{8}$/.test(digits)) return digits;
  return null;
};

const getTimestamp = () => {
  const now = new Date();
  return now.toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
};

const getPassword = (shortCode, passKey, timestamp) =>
  Buffer.from(`${shortCode}${passKey}${timestamp}`).toString('base64');

const getAccessToken = async (config) => {
  const auth = Buffer.from(`${config.consumerKey}:${config.consumerSecret}`).toString('base64');
  const { data } = await axios.get(
    `${config.baseUrl}/oauth/v1/generate?grant_type=client_credentials`,
    { headers: { Authorization: `Basic ${auth}` } }
  );
  return data.access_token;
};

const buildOrderStatusResponse = (order) => ({
  orderId: order.orderId,
  paymentStatus: order.paymentStatus,
  orderStatus: order.orderStatus,
  totalCost: order.totalCost,
  mpesaCheckoutRequestId: order.mpesaCheckoutRequestId || null,
  mpesaReceiptNumber: order.mpesaReceiptNumber || null,
  mpesaResultDesc: order.mpesaResultDesc || null,
  canRetry:
    order.paymentMethod === 'mpesa' &&
    ['pending', 'failed'].includes(order.orderStatus) &&
    order.paymentStatus !== 'paid',
});

const applyPaymentOutcome = async (
  order,
  { resultCode, resultDesc, receipt, paidAmount, checkoutRequestId }
) => {
  // Idempotency guard: never process a paid order twice or double-mutate stock
  if (order.paymentStatus === 'paid') {
    return 'already_processed';
  }

  const numericCode = Number(resultCode);

  if (numericCode === 0) {
    if (
      paidAmount !== undefined &&
      Math.round(Number(paidAmount)) < Math.round(Number(order.totalCost))
    ) {
      order.paymentStatus = 'failed';
      order.orderStatus = 'failed';
      order.mpesaResultDesc = 'Paid amount is less than order total';
      if (order.stockReserved) {
        await restoreStock(order.items);
        order.stockReserved = false;
      }
      await order.save();
      await PaymentTransaction.findOneAndUpdate(
        { checkoutRequestId },
        { $set: { status: 'failed', resultCode: numericCode, resultDesc: order.mpesaResultDesc } }
      ).catch(() => undefined);
      logger.warn({ orderId: order.orderId, checkoutRequestId }, 'Underpayment detected in Daraja callback');
      return 'amount_mismatch';
    }

    // Reserve/decrement stock if it was not already reserved at order creation
    if (!order.stockReserved) {
      await reserveStock(order.items || []).catch((err) => {
        logger.warn({ err, orderId: order.orderId }, 'Stock decrement warning on paid callback');
      });
      order.stockReserved = true;
    }

    order.paymentStatus = 'paid';
    order.orderStatus = 'paid';
    if (receipt) order.mpesaReceiptNumber = String(receipt);
    order.mpesaResultDesc = resultDesc ? String(resultDesc) : 'Payment confirmed';
    order.paidAt = new Date();
    await order.save();

    await PaymentTransaction.findOneAndUpdate(
      { checkoutRequestId },
      {
        $set: {
          status: 'paid',
          resultCode: 0,
          resultDesc: order.mpesaResultDesc,
          receiptNumber: order.mpesaReceiptNumber,
        },
      }
    ).catch(() => undefined);

    logger.info({ orderId: order.orderId, checkoutRequestId }, 'M-Pesa payment confirmed');
    notifyPaymentConfirmed(order).catch(() => undefined);
    return 'paid';
  }

  // Payment failed or cancelled by user: release reserved stock so other buyers aren't blocked
  if (order.stockReserved) {
    await restoreStock(order.items);
    order.stockReserved = false;
  }

  order.paymentStatus = 'failed';
  order.orderStatus = 'failed';
  order.mpesaResultDesc = resultDesc ? String(resultDesc) : 'Payment failed or cancelled';
  await order.save();

  await PaymentTransaction.findOneAndUpdate(
    { checkoutRequestId },
    {
      $set: {
        status: 'failed',
        resultCode: numericCode,
        resultDesc: order.mpesaResultDesc,
      },
    }
  ).catch(() => undefined);

  logger.info({ orderId: order.orderId, checkoutRequestId, resultCode: numericCode }, 'M-Pesa payment failed');
  notifyPaymentFailed(order).catch(() => undefined);
  return 'failed';
};

const buildOrderOwnershipFilter = (orderId, user) => {
  if (user?.role === 'guest') {
    return user.guestOrderId === orderId ? { orderId, isGuest: true } : null;
  }
  return { orderId, user: user.id };
};

// POST /api/payments/stkpush - initiate or retry STK Push using server-owned order total
router.post('/stkpush', requireAuth, async (req, res) => {
  const rawPhone = req.body?.phone || req.body?.phoneNumber;
  const orderId = String(req.body?.orderId || req.body?.accountReference || '').trim();

  if (!rawPhone || !orderId) {
    return res.status(400).json({ error: 'Phone number and orderId are required.' });
  }

  const msisdn = normalizeKenyanPhone(rawPhone);
  if (!msisdn) {
    return res.status(400).json({
      error: 'Enter a valid Kenyan M-Pesa phone number (e.g. 07XXXXXXXX or 2547XXXXXXXX).',
    });
  }

  const config = getMpesaConfig();
  if (!config.shortCode || !config.passKey || !config.consumerKey || !config.consumerSecret || !config.callbackUrl) {
    return res.status(503).json({ error: 'M-Pesa payment gateway is not configured.' });
  }

  try {
    const orderFilter = buildOrderOwnershipFilter(orderId, req.user);
    const order = orderFilter ? await Order.findOne(orderFilter) : null;
    if (!order) {
      return res.status(404).json({ error: 'Order not found.' });
    }
    if (order.paymentStatus === 'paid' || order.orderStatus === 'paid' || order.orderStatus === 'fulfilled') {
      return res.status(409).json({ error: 'Order has already been paid.' });
    }
    if (order.orderStatus === 'cancelled') {
      return res.status(400).json({ error: 'Cannot pay for a cancelled order.' });
    }

    const amount = Math.round(Number(order.totalCost));
    if (!Number.isFinite(amount) || amount < 1) {
      return res.status(400).json({ error: 'Invalid order total for payment.' });
    }

    // If retrying a previously failed order whose stock was released, re-reserve stock first
    let newlyReserved = false;
    if (!order.stockReserved && Array.isArray(order.items) && order.items.length > 0) {
      await reserveStock(order.items);
      order.stockReserved = true;
      newlyReserved = true;
    }

    try {
      const token = await getAccessToken(config);
      const timestamp = getTimestamp();
      const password = getPassword(config.shortCode, config.passKey, timestamp);
      const callbackUrl = config.callbackSecret
        ? `${config.callbackUrl}${config.callbackUrl.includes('?') ? '&' : '?'}token=${encodeURIComponent(config.callbackSecret)}`
        : config.callbackUrl;

      const payload = {
        BusinessShortCode: config.shortCode,
        Password: password,
        Timestamp: timestamp,
        TransactionType: 'CustomerPayBillOnline',
        Amount: amount,
        PartyA: msisdn,
        PartyB: config.shortCode,
        PhoneNumber: msisdn,
        CallBackURL: callbackUrl,
        AccountReference: order.orderId,
        TransactionDesc: 'Electromart Order Payment',
      };

      const { data } = await axios.post(
        `${config.baseUrl}/mpesa/stkpush/v1/processrequest`,
        payload,
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (data?.ResponseCode && data.ResponseCode !== '0') {
        if (newlyReserved) {
          await restoreStock(order.items);
          order.stockReserved = false;
        }
        return res.status(502).json({
          success: false,
          error: data.ResponseDescription || 'Failed to initiate M-Pesa STK push.',
        });
      }

      order.paymentStatus = 'payment_requested';
      order.orderStatus = 'payment_requested';
      order.mpesaResultDesc = undefined;
      if (data?.CheckoutRequestID) {
        order.mpesaCheckoutRequestId = data.CheckoutRequestID;
      }
      await order.save();

      if (order._id) {
        const tx = new PaymentTransaction({
          order: order._id,
          orderId: order.orderId,
          ...(req.user.id ? { user: req.user.id } : {}),
          provider: 'mpesa',
          phone: msisdn,
          amount,
          checkoutRequestId: data?.CheckoutRequestID,
          merchantRequestId: data?.MerchantRequestID,
          status: 'initiated',
        });
        await tx.save().catch(() => undefined);
      }

      return res.json({
        success: true,
        checkoutRequestId: data?.CheckoutRequestID || null,
        data,
      });
    } catch (innerErr) {
      if (newlyReserved) {
        await restoreStock(order.items).catch(() => undefined);
      }
      throw innerErr;
    }
  } catch (err) {
    if (err instanceof InsufficientStockError) {
      return res.status(409).json({ success: false, error: err.message });
    }
    logger.error({ err: err.response?.data || err.message, orderId }, 'M-Pesa STK Push error');
    return res.status(500).json({
      success: false,
      error: 'Failed to initiate M-Pesa payment prompt.',
    });
  }
});

// GET /api/payments/status/:orderId - live payment status polling for checkout UX
router.get('/status/:orderId', requireAuth, async (req, res) => {
  try {
    const orderFilter = buildOrderOwnershipFilter(req.params.orderId, req.user);
    const order = orderFilter ? await Order.findOne(orderFilter) : null;
    if (!order) {
      return res.status(404).json({ error: 'Order not found.' });
    }
    res.set('Cache-Control', 'no-store');
    return res.json(buildOrderStatusResponse(order));
  } catch (err) {
    logger.error({ err }, 'Failed to fetch payment status');
    return res.status(500).json({ error: 'Failed to check payment status.' });
  }
});

// POST /api/payments/query/:orderId - Daraja STK Query fallback if callback is delayed/dropped
router.post('/query/:orderId', requireAuth, async (req, res) => {
  const config = getMpesaConfig();
  if (!config.shortCode || !config.passKey || !config.consumerKey || !config.consumerSecret) {
    return res.status(503).json({ error: 'M-Pesa payment gateway is not configured.' });
  }

  try {
    const orderFilter = buildOrderOwnershipFilter(req.params.orderId, req.user);
    const order = orderFilter ? await Order.findOne(orderFilter) : null;
    if (!order) {
      return res.status(404).json({ error: 'Order not found.' });
    }

    if (order.paymentStatus === 'paid' || order.orderStatus === 'cancelled') {
      return res.json(buildOrderStatusResponse(order));
    }

    if (!order.mpesaCheckoutRequestId) {
      return res.status(400).json({ error: 'No M-Pesa payment request exists for this order.' });
    }

    const token = await getAccessToken(config);
    const timestamp = getTimestamp();
    const password = getPassword(config.shortCode, config.passKey, timestamp);

    const { data } = await axios.post(
      `${config.baseUrl}/mpesa/stkpushquery/v1/query`,
      {
        BusinessShortCode: config.shortCode,
        Password: password,
        Timestamp: timestamp,
        CheckoutRequestID: order.mpesaCheckoutRequestId,
      },
      { headers: { Authorization: `Bearer ${token}` } }
    );

    // Daraja returns ResultCode only once the prompt has completed (0 = paid, non-zero = failed/cancelled)
    if (data?.ResultCode !== undefined && data?.ResultCode !== null && data?.ResultCode !== '') {
      await applyPaymentOutcome(order, {
        resultCode: data.ResultCode,
        resultDesc: data.ResultDesc,
        checkoutRequestId: order.mpesaCheckoutRequestId,
      });
    }

    res.set('Cache-Control', 'no-store');
    return res.json(buildOrderStatusResponse(order));
  } catch (err) {
    logger.error({ err: err.response?.data || err.message }, 'Daraja STK query error');
    return res.status(502).json({ error: 'Could not verify payment status with M-Pesa right now.' });
  }
});

// POST /api/payments/callback - idempotent Safaricom Daraja callback handler
router.post('/callback', async (req, res) => {
  const config = getMpesaConfig();
  if (config.callbackSecret) {
    const provided = req.query?.token || req.headers['x-callback-secret'];
    if (provided !== config.callbackSecret) {
      logger.warn('Rejected Daraja callback with invalid secret token');
      return res.status(403).json({ error: 'Forbidden' });
    }
  }

  const stkCallback = req.body?.Body?.stkCallback;
  const checkoutRequestId = stkCallback?.CheckoutRequestID;
  const resultCode = stkCallback?.ResultCode;
  const resultDesc = stkCallback?.ResultDesc;

  if (!checkoutRequestId || resultCode === undefined) {
    return res.status(400).json({ error: 'Invalid Daraja callback payload' });
  }

  try {
    const order = await Order.findOne({ mpesaCheckoutRequestId: checkoutRequestId });
    if (!order) {
      logger.warn({ checkoutRequestId, resultCode }, 'Daraja callback received for unknown CheckoutRequestID');
      return res.json({ status: 'ignored' });
    }

    const metadataItems = stkCallback?.CallbackMetadata?.Item || [];
    const readMeta = (name) => metadataItems.find((item) => item?.Name === name)?.Value;
    const receipt = readMeta('MpesaReceiptNumber');
    const paidAmount = readMeta('Amount');

    const status = await applyPaymentOutcome(order, {
      resultCode,
      resultDesc,
      receipt,
      paidAmount,
      checkoutRequestId,
    });

    return res.json({ status });
  } catch (err) {
    logger.error({ err, checkoutRequestId }, 'Error processing Daraja callback');
    return res.status(500).json({ error: 'Callback processing failed' });
  }
});

export default router;

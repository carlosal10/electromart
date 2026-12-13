import express from 'express';
import axios from 'axios';

import Order from '../models/Order.js';
import Product from '../models/Product.js';
import { requireAuth } from '../middleware/auth.js';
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

// POST /api/payments/stkpush - initiate STK Push using server-owned order total
router.post('/stkpush', requireAuth, async (req, res) => {
  const rawPhone = req.body?.phone || req.body?.phoneNumber;
  const orderId = String(req.body?.orderId || req.body?.accountReference || '').trim();

  if (!rawPhone || !orderId) {
    return res.status(400).json({ error: 'Phone number and orderId are required.' });
  }

  const msisdn = normalizeKenyanPhone(rawPhone);
  if (!msisdn) {
    return res.status(400).json({ error: 'Enter a valid Kenyan M-Pesa phone number (e.g. 07XXXXXXXX or 2547XXXXXXXX).' });
  }

  const config = getMpesaConfig();
  if (!config.shortCode || !config.passKey || !config.consumerKey || !config.consumerSecret || !config.callbackUrl) {
    return res.status(503).json({ error: 'M-Pesa payment gateway is not configured.' });
  }

  try {
    const order = await Order.findOne({ orderId, user: req.user.id });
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

    const token = await getAccessToken(config);
    const timestamp = getTimestamp();
    const password = getPassword(config.shortCode, config.passKey, timestamp);

    const payload = {
      BusinessShortCode: config.shortCode,
      Password: password,
      Timestamp: timestamp,
      TransactionType: 'CustomerPayBillOnline',
      Amount: amount,
      PartyA: msisdn,
      PartyB: config.shortCode,
      PhoneNumber: msisdn,
      CallBackURL: config.callbackUrl,
      AccountReference: order.orderId,
      TransactionDesc: 'Electromart Order Payment',
    };

    const { data } = await axios.post(
      `${config.baseUrl}/mpesa/stkpush/v1/processrequest`,
      payload,
      { headers: { Authorization: `Bearer ${token}` } }
    );

    if (data?.ResponseCode && data.ResponseCode !== '0') {
      return res.status(502).json({
        success: false,
        error: data.ResponseDescription || 'Failed to initiate M-Pesa STK push.',
      });
    }

    order.paymentStatus = 'payment_requested';
    order.orderStatus = 'payment_requested';
    if (data?.CheckoutRequestID) {
      order.mpesaCheckoutRequestId = data.CheckoutRequestID;
    }
    await order.save();

    return res.json({
      success: true,
      checkoutRequestId: data?.CheckoutRequestID || null,
      data,
    });
  } catch (err) {
    logger.error({ err: err.response?.data || err.message, orderId }, 'M-Pesa STK Push error');
    return res.status(500).json({
      success: false,
      error: 'Failed to initiate M-Pesa payment prompt.',
    });
  }
});

// POST /api/payments/callback - idempotent Safaricom Daraja callback handler
router.post('/callback', async (req, res) => {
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

    // Idempotency guard: never process a paid order twice or double-decrement stock
    if (order.paymentStatus === 'paid') {
      return res.json({ status: 'already_processed' });
    }

    if (Number(resultCode) === 0) {
      const metadataItems = stkCallback?.CallbackMetadata?.Item || [];
      const readMeta = (name) => metadataItems.find((item) => item?.Name === name)?.Value;
      const receipt = readMeta('MpesaReceiptNumber');
      const paidAmount = readMeta('Amount');

      if (paidAmount !== undefined && Math.round(Number(paidAmount)) < Math.round(Number(order.totalCost))) {
        order.paymentStatus = 'failed';
        order.orderStatus = 'failed';
        order.mpesaResultDesc = 'Paid amount is less than order total';
        await order.save();
        logger.warn({ orderId: order.orderId, checkoutRequestId }, 'Underpayment detected in Daraja callback');
        return res.json({ status: 'amount_mismatch' });
      }

      order.paymentStatus = 'paid';
      order.orderStatus = 'paid';
      order.mpesaReceiptNumber = receipt ? String(receipt) : undefined;
      order.mpesaResultDesc = resultDesc ? String(resultDesc) : 'Payment confirmed';
      order.paidAt = new Date();
      await order.save();

      // Reduce product stock atomically without going negative
      for (const item of order.items || []) {
        if (item.productId && item.quantity > 0) {
          await Product.updateOne(
            { _id: item.productId, stock: { $gte: item.quantity } },
            { $inc: { stock: -item.quantity } }
          );
          await Product.updateOne(
            { _id: item.productId, stock: { $lte: 0 } },
            { $set: { inStock: false } }
          );
        }
      }

      logger.info({ orderId: order.orderId, checkoutRequestId }, 'M-Pesa payment confirmed');
      return res.json({ status: 'paid' });
    }

    order.paymentStatus = 'failed';
    order.orderStatus = 'failed';
    order.mpesaResultDesc = resultDesc ? String(resultDesc) : 'Payment failed or cancelled';
    await order.save();

    logger.info({ orderId: order.orderId, checkoutRequestId, resultCode }, 'M-Pesa payment failed');
    return res.json({ status: 'failed' });
  } catch (err) {
    logger.error({ err, checkoutRequestId }, 'Error processing Daraja callback');
    return res.status(500).json({ error: 'Callback processing failed' });
  }
});

export default router;

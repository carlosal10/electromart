import express from 'express';
import mongoose from 'mongoose';

import Product from '../models/Product.js';
import StockAlert from '../models/StockAlert.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { notifyBackInStock } from '../utils/notifications.js';
import { logger } from '../utils/logger.js';

const router = express.Router();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^[+\d][\d\s-]{7,16}$/;

/**
 * Dispatches notifications to all pending Back-in-Stock subscribers for a restocked product.
 */
export const dispatchBackInStockAlerts = async (product) => {
  if (!product?._id) return 0;
  try {
    const pending = await StockAlert.find({ product: product._id, notified: false });
    if (!Array.isArray(pending) || pending.length === 0) return 0;

    await Promise.all(
      pending.map((alert) =>
        notifyBackInStock({ email: alert.email, phone: alert.phone, product }).catch(() => undefined)
      )
    );

    const ids = pending.map((a) => a._id).filter(Boolean);
    if (ids.length > 0) {
      await StockAlert.updateMany(
        { _id: { $in: ids } },
        { $set: { notified: true, notifiedAt: new Date() } }
      );
    }
    return pending.length;
  } catch (err) {
    logger.warn({ err: err.message, productId: product._id }, 'Failed to dispatch back-in-stock alerts');
    return 0;
  }
};

// POST /api/stock-alerts - Subscribe for back-in-stock notification
router.post('/', async (req, res) => {
  const { productId, email, phone } = req.body || {};

  if (!productId || !mongoose.isValidObjectId(productId)) {
    return res.status(400).json({ error: 'Valid productId is required.' });
  }

  const cleanEmail = email ? String(email).trim().toLowerCase() : '';
  const cleanPhone = phone ? String(phone).trim() : '';

  if (!cleanEmail && !cleanPhone) {
    return res.status(400).json({ error: 'Please provide an email address or phone number.' });
  }
  if (cleanEmail && !EMAIL_RE.test(cleanEmail)) {
    return res.status(400).json({ error: 'Please provide a valid email address.' });
  }
  if (cleanPhone && !PHONE_RE.test(cleanPhone)) {
    return res.status(400).json({ error: 'Please provide a valid phone number.' });
  }

  try {
    const product = await Product.findById(productId);
    if (!product) {
      return res.status(404).json({ error: 'Product not found.' });
    }

    const currentlyInStock =
      product.inStock !== false && (typeof product.stock !== 'number' || product.stock > 0);
    if (currentlyInStock) {
      return res.status(400).json({ error: 'This product is currently in stock and ready to order.' });
    }

    const dedupeFilter = { product: product._id, notified: false };
    if (cleanEmail) dedupeFilter.email = cleanEmail;
    else dedupeFilter.phone = cleanPhone;

    const existing = await StockAlert.findOne(dedupeFilter);
    if (existing) {
      return res.status(200).json({
        message: 'You are already subscribed for back-in-stock alerts on this product.',
        alert: existing,
      });
    }

    const alert = new StockAlert({
      product: product._id,
      productName: product.name,
      ...(cleanEmail ? { email: cleanEmail } : {}),
      ...(cleanPhone ? { phone: cleanPhone } : {}),
    });
    await alert.save();

    return res.status(201).json({
      message: 'We will notify you as soon as this item is back in stock.',
      alert,
    });
  } catch (err) {
    logger.error({ err }, 'Failed to subscribe to back-in-stock alert');
    return res.status(500).json({ error: 'Failed to save back-in-stock alert.' });
  }
});

// GET /api/stock-alerts - Admin view of pending back-in-stock demand
router.get('/', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const includeNotified = req.query.includeNotified === 'true';
    const filter = includeNotified ? {} : { notified: false };
    const alerts = await StockAlert.find(filter).sort({ createdAt: -1 }).limit(200);
    return res.json({ alerts });
  } catch (err) {
    logger.error({ err }, 'Failed to fetch stock alerts');
    return res.status(500).json({ error: 'Failed to fetch stock alerts.' });
  }
});

export default router;

import express from 'express';
import crypto from 'crypto';
import mongoose from 'mongoose';

import Order from '../models/Order.js';
import Product from '../models/Product.js';
import Coupon from '../models/Coupon.js';
import { requireAuth } from '../middleware/auth.js';
import { InsufficientStockError, reserveStock, restoreStock } from '../utils/inventory.js';
import { calculateShippingQuote } from '../utils/shipping.js';
import { evaluateCoupon } from '../utils/coupons.js';
import { notifyOrderCreated } from '../utils/notifications.js';
import { logger } from '../utils/logger.js';

const router = express.Router();

const ALLOWED_PAYMENT_METHODS = ['mpesa', 'cod'];
const RESERVATION_TTL_MS = 15 * 60 * 1000;

const generateOrderId = () => `ORD-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

// POST /api/orders - Place new order with server-authoritative pricing & atomic stock reservation
router.post('/', requireAuth, async (req, res) => {
  const {
    orderId,
    items,
    customerEmail,
    customerPhone,
    deliveryAddress,
    paymentMethod,
    shippingZone,
    couponCode,
  } = req.body || {};

  const normalizedMethod = String(paymentMethod || '').trim().toLowerCase();
  if (
    !Array.isArray(items) ||
    items.length === 0 ||
    !customerEmail?.trim() ||
    !customerPhone?.trim() ||
    !deliveryAddress?.trim() ||
    !ALLOWED_PAYMENT_METHODS.includes(normalizedMethod)
  ) {
    return res.status(400).json({
      error: 'Valid items, contact details, delivery address, and payment method (mpesa or cod) are required.',
    });
  }

  // Normalize and aggregate requested product quantities by productId
  const quantityByProductId = new Map();
  for (const item of items) {
    const rawId = item?.productId || item?._id;
    const qty = Number(item?.quantity);
    if (!rawId || !mongoose.isValidObjectId(rawId) || !Number.isInteger(qty) || qty < 1) {
      return res.status(400).json({ error: 'Each item must have a valid productId and positive integer quantity.' });
    }
    const idStr = String(rawId);
    quantityByProductId.set(idStr, (quantityByProductId.get(idStr) || 0) + qty);
  }

  let reservedItems = [];
  let incrementedCouponId = null;
  try {
    const requestedIds = Array.from(quantityByProductId.keys());
    const dbProducts = await Product.find({ _id: { $in: requestedIds } });
    const productsById = new Map(dbProducts.map((p) => [p._id.toString(), p]));

    const verifiedItems = [];
    let totalItems = 0;
    let subtotal = 0;

    for (const [productId, quantity] of quantityByProductId.entries()) {
      const product = productsById.get(productId);
      if (!product) {
        return res.status(404).json({ error: `Product not found: ${productId}` });
      }
      if (!product.inStock || (typeof product.stock === 'number' && product.stock < quantity)) {
        return res.status(400).json({
          error: `Insufficient stock for ${product.name}`,
        });
      }

      const unitPrice = Number(product.price);
      if (Number.isNaN(unitPrice) || unitPrice < 0) {
        return res.status(400).json({ error: `Invalid catalog price for ${product.name}` });
      }

      verifiedItems.push({
        productId: product._id,
        sku: product.sku || undefined,
        name: product.name,
        price: unitPrice,
        quantity,
        warrantyMonths: typeof product.warrantyMonths === 'number' ? product.warrantyMonths : 12,
        photoUrl: product.photoUrls?.[0] || '',
      });

      totalItems += quantity;
      subtotal += unitPrice * quantity;
    }

    // Delivery fee calculation (defaults to pickup Ksh 0 when omitted for backward compatibility)
    const resolvedZoneId = shippingZone ? String(shippingZone).trim().toLowerCase() : 'pickup';
    const shippingQuote = calculateShippingQuote(resolvedZoneId, subtotal);
    if (!shippingQuote) {
      return res.status(400).json({ error: 'Invalid delivery zone selected.' });
    }
    const shippingFee = shippingQuote.shippingFee;

    // Optional server-validated promo code discount
    let appliedCouponCode;
    let discountAmount = 0;
    const rawCoupon = String(couponCode || '').trim().toUpperCase();
    if (rawCoupon) {
      const coupon = await Coupon.findOne({ code: rawCoupon });
      if (!coupon) {
        return res.status(400).json({ error: 'Invalid promo code.' });
      }
      const evaluation = evaluateCoupon(coupon, subtotal);
      if (!evaluation.valid) {
        return res.status(400).json({ error: evaluation.reason });
      }
      const usageFilter = { _id: coupon._id, active: true };
      if (typeof coupon.usageLimit === 'number') {
        usageFilter.usedCount = { $lt: coupon.usageLimit };
      }
      const incRes = await Coupon.updateOne(usageFilter, { $inc: { usedCount: 1 } });
      if (!incRes || incRes.modifiedCount !== 1) {
        return res.status(409).json({ error: 'Promo code usage limit has been reached.' });
      }
      incrementedCouponId = coupon._id;
      appliedCouponCode = coupon.code;
      discountAmount = evaluation.discountAmount;
    }

    const totalCost = Math.max(1, subtotal + shippingFee - discountAmount);

    // Atomically reserve stock before creating the order to prevent concurrent overselling
    await reserveStock(verifiedItems);
    reservedItems = verifiedItems;

    const resolvedOrderId =
      typeof orderId === 'string' && orderId.trim() ? orderId.trim() : generateOrderId();

    const newOrder = new Order({
      orderId: resolvedOrderId,
      user: req.user.id,
      items: verifiedItems,
      totalItems,
      subtotal,
      shippingZone: shippingQuote.zoneId,
      shippingFee,
      couponCode: appliedCouponCode,
      discountAmount,
      totalCost,
      customerEmail: customerEmail.trim(),
      customerPhone: customerPhone.trim(),
      deliveryAddress: deliveryAddress.trim(),
      paymentMethod: normalizedMethod,
      paymentStatus: normalizedMethod === 'cod' ? 'cod' : 'pending',
      orderStatus: 'pending',
      stockReserved: true,
      reservationExpiresAt: normalizedMethod === 'mpesa' ? new Date(Date.now() + RESERVATION_TTL_MS) : undefined,
      date: new Date(),
    });

    await newOrder.save();
    notifyOrderCreated(newOrder).catch(() => undefined);

    return res.status(201).json({ message: 'Order saved successfully', order: newOrder });
  } catch (err) {
    if (reservedItems.length > 0) {
      await restoreStock(reservedItems).catch((restoreErr) => {
        logger.error({ err: restoreErr }, 'Failed to rollback reserved stock after order error');
      });
    }
    if (incrementedCouponId) {
      await Coupon.updateOne({ _id: incrementedCouponId }, { $inc: { usedCount: -1 } }).catch(() => undefined);
    }
    if (err instanceof InsufficientStockError) {
      return res.status(409).json({ error: err.message });
    }
    logger.error({ err }, 'Order creation error');
    return res.status(500).json({ error: 'Failed to save order' });
  }
});

// POST /api/orders/:orderId/cancel - customer cancels unpaid/pending order and restores reserved stock
router.post('/:orderId/cancel', requireAuth, async (req, res) => {
  try {
    const order = await Order.findOne({ orderId: req.params.orderId, user: req.user.id });
    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }
    if (order.orderStatus === 'paid' || order.orderStatus === 'fulfilled' || order.paymentStatus === 'paid') {
      return res.status(400).json({ error: 'Paid or fulfilled orders cannot be cancelled directly.' });
    }
    if (order.orderStatus === 'cancelled') {
      return res.json({ message: 'Order already cancelled', order });
    }

    if (order.stockReserved) {
      await restoreStock(order.items);
      order.stockReserved = false;
    }
    order.orderStatus = 'cancelled';
    if (order.paymentStatus !== 'cod') {
      order.paymentStatus = 'failed';
    }
    await order.save();

    return res.json({ message: 'Order cancelled', order });
  } catch (err) {
    logger.error({ err }, 'Order cancellation error');
    return res.status(500).json({ error: 'Failed to cancel order' });
  }
});

// GET orders for logged-in user
router.get('/', requireAuth, async (req, res) => {
  try {
    const orders = await Order.find({ user: req.user.id }).sort({ date: -1 });
    return res.json(orders);
  } catch (err) {
    return res.status(500).json({ error: 'Could not fetch orders' });
  }
});

router.get('/my-orders', requireAuth, async (req, res) => {
  try {
    const orders = await Order.find({ user: req.user.id }).sort({ date: -1 });
    return res.json(orders);
  } catch (err) {
    return res.status(500).json({ error: 'Could not fetch orders' });
  }
});

// GET /api/orders/:orderId - fetch single order receipt (owner or admin)
router.get('/:orderId', requireAuth, async (req, res) => {
  try {
    const filter =
      req.user.role === 'admin'
        ? { orderId: req.params.orderId }
        : { orderId: req.params.orderId, user: req.user.id };

    const order = await Order.findOne(filter);
    if (!order) return res.status(404).json({ error: 'Order not found' });
    return res.json({ order });
  } catch (err) {
    return res.status(500).json({ error: 'Could not fetch order receipt' });
  }
});

export default router;

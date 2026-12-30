import express from 'express';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { rateLimit } from 'express-rate-limit';

import Order from '../models/Order.js';
import Product from '../models/Product.js';
import Coupon from '../models/Coupon.js';
import { env } from '../config/env.js';
import { requireAuth } from '../middleware/auth.js';
import { InsufficientStockError, reserveStock, restoreStock } from '../utils/inventory.js';
import { calculateShippingQuote } from '../utils/shipping.js';
import { evaluateCoupon } from '../utils/coupons.js';
import { notifyOrderCreated } from '../utils/notifications.js';
import { logger } from '../utils/logger.js';

const router = express.Router();

const ALLOWED_PAYMENT_METHODS = ['mpesa', 'cod', 'card'];
const RESERVATION_TTL_MS = 15 * 60 * 1000;

const generateOrderId = () => `ORD-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

const normalizePhoneTail = (raw) => {
  const digits = String(raw || '').replace(/\D/g, '');
  return digits.length >= 9 ? digits.slice(-9) : digits;
};

const guestOrderLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
});

const trackOrderLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
});

const createVerifiedOrder = async (req, res, { isGuest = false } = {}) => {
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
      error: 'Valid items, contact details, delivery address, and payment method (mpesa, card, or cod) are required.',
    });
  }

  // Normalize and aggregate requested product quantities, variant, and installation add-on choices
  const requestedLines = new Map();
  const productIdsSet = new Set();
  for (const item of items) {
    const rawId = item?.productId || item?._id;
    const qty = Number(item?.quantity);
    if (!rawId || !mongoose.isValidObjectId(rawId) || !Number.isInteger(qty) || qty < 1) {
      return res.status(400).json({ error: 'Each item must have a valid productId and positive integer quantity.' });
    }
    const idStr = String(rawId);
    const variantLabel = item?.variantLabel ? String(item.variantLabel).trim() : '';
    const lineKey = `${idStr}::${variantLabel}`;
    productIdsSet.add(idStr);
    const prev = requestedLines.get(lineKey) || {
      productId: idStr,
      variantLabel,
      quantity: 0,
      includeInstallation: false,
    };
    requestedLines.set(lineKey, {
      ...prev,
      quantity: prev.quantity + qty,
      includeInstallation: prev.includeInstallation || Boolean(item?.includeInstallation),
    });
  }

  let reservedItems = [];
  let incrementedCouponId = null;
  try {
    const requestedIds = Array.from(productIdsSet);
    const dbProducts = await Product.find({ _id: { $in: requestedIds } });
    const productsById = new Map(dbProducts.map((p) => [p._id.toString(), p]));

    const verifiedItems = [];
    let totalItems = 0;
    let subtotal = 0;
    let installationTotal = 0;

    for (const { productId, variantLabel, quantity, includeInstallation } of requestedLines.values()) {
      const product = productsById.get(productId);
      if (!product) {
        return res.status(404).json({ error: `Product not found: ${productId}` });
      }

      let matchedVariant = null;
      if (variantLabel && Array.isArray(product.variants) && product.variants.length > 0) {
        matchedVariant = product.variants.find(
          (v) => v.label && v.label.toLowerCase() === variantLabel.toLowerCase()
        );
        if (!matchedVariant) {
          return res.status(400).json({
            error: `Selected variant "${variantLabel}" is not available for ${product.name}`,
          });
        }
        if (typeof matchedVariant.stock === 'number' && matchedVariant.stock < quantity) {
          return res.status(400).json({
            error: `Insufficient stock for ${product.name} (${matchedVariant.label})`,
          });
        }
      }

      if (!product.inStock || (typeof product.stock === 'number' && product.stock < quantity)) {
        return res.status(400).json({
          error: `Insufficient stock for ${product.name}`,
        });
      }

      const unitPrice = Number(matchedVariant ? matchedVariant.price : product.price);
      if (Number.isNaN(unitPrice) || unitPrice < 0) {
        return res.status(400).json({ error: `Invalid catalog price for ${product.name}` });
      }

      const catalogInstallFee = Math.max(0, Number(product.installationFee || 0));
      const applyInstallation = Boolean(includeInstallation && catalogInstallFee > 0);
      const itemInstallFee = applyInstallation ? catalogInstallFee : 0;

      verifiedItems.push({
        productId: product._id,
        sku: matchedVariant?.sku || product.sku || undefined,
        variantLabel: matchedVariant?.label || undefined,
        name: matchedVariant ? `${product.name} (${matchedVariant.label})` : product.name,
        price: unitPrice,
        quantity,
        includeInstallation: applyInstallation,
        installationFee: itemInstallFee,
        warrantyMonths: typeof product.warrantyMonths === 'number' ? product.warrantyMonths : 12,
        photoUrl: product.photoUrls?.[0] || '',
      });

      totalItems += quantity;
      subtotal += unitPrice * quantity;
      installationTotal += itemInstallFee * quantity;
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

    const totalCost = Math.max(1, subtotal + installationTotal + shippingFee - discountAmount);

    // Atomically reserve stock before creating the order to prevent concurrent overselling
    await reserveStock(verifiedItems);
    reservedItems = verifiedItems;

    const resolvedOrderId =
      typeof orderId === 'string' && orderId.trim() ? orderId.trim() : generateOrderId();

    const newOrder = new Order({
      orderId: resolvedOrderId,
      ...(isGuest ? { isGuest: true } : { user: req.user.id, isGuest: false }),
      items: verifiedItems,
      totalItems,
      subtotal,
      installationTotal,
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
      reservationExpiresAt:
        normalizedMethod === 'mpesa' || normalizedMethod === 'card'
          ? new Date(Date.now() + RESERVATION_TTL_MS)
          : undefined,
      date: new Date(),
    });

    await newOrder.save();
    notifyOrderCreated(newOrder).catch(() => undefined);

    if (isGuest) {
      const guestToken = jwt.sign(
        { role: 'guest', guestOrderId: newOrder.orderId },
        env.JWT_SECRET,
        { expiresIn: '2h' }
      );
      return res.status(201).json({
        message: 'Guest order saved successfully',
        order: newOrder,
        guestToken,
      });
    }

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
};

// POST /api/orders - Authenticated order placement
router.post('/', requireAuth, (req, res) => createVerifiedOrder(req, res, { isGuest: false }));

// POST /api/orders/guest - Guest checkout (returns order-scoped 2h guestToken for M-Pesa & receipt)
router.post('/guest', guestOrderLimiter, (req, res) => createVerifiedOrder(req, res, { isGuest: true }));

// POST /api/orders/track - Public self-service order lookup by Order ID + matching email or phone
router.post('/track', trackOrderLimiter, async (req, res) => {
  const rawOrderId = String(req.body?.orderId || '').trim();
  const rawContact = String(req.body?.contact || '').trim();

  if (!rawOrderId || !rawContact) {
    return res.status(400).json({ error: 'Order ID and matching email or phone number are required.' });
  }

  try {
    const order = await Order.findOne({ orderId: rawOrderId });
    if (!order) {
      return res.status(404).json({ error: 'No matching order found. Check your Order ID and contact details.' });
    }

    const emailMatch =
      Boolean(order.customerEmail) &&
      order.customerEmail.trim().toLowerCase() === rawContact.toLowerCase();
    const inputTail = normalizePhoneTail(rawContact);
    const orderTail = normalizePhoneTail(order.customerPhone);
    const phoneMatch = Boolean(inputTail && inputTail.length >= 9 && inputTail === orderTail);

    if (!emailMatch && !phoneMatch) {
      return res.status(404).json({ error: 'No matching order found. Check your Order ID and contact details.' });
    }

    return res.json({
      order: {
        orderId: order.orderId,
        date: order.date || order.createdAt,
        orderStatus: order.orderStatus,
        paymentMethod: order.paymentMethod,
        paymentStatus: order.paymentStatus,
        mpesaReceiptNumber: order.mpesaReceiptNumber || null,
        shippingZone: order.shippingZone || 'pickup',
        subtotal: order.subtotal ?? order.totalCost,
        installationTotal: order.installationTotal ?? 0,
        shippingFee: order.shippingFee ?? 0,
        discountAmount: order.discountAmount ?? 0,
        couponCode: order.couponCode || null,
        totalCost: order.totalCost,
        totalItems: order.totalItems,
        items: (order.items || []).map((item) => ({
          name: item.name,
          sku: item.sku || null,
          quantity: item.quantity,
          price: item.price,
          includeInstallation: Boolean(item.includeInstallation),
          installationFee: item.installationFee || 0,
          warrantyMonths: item.warrantyMonths ?? 12,
        })),
      },
    });
  } catch (err) {
    logger.error({ err }, 'Order tracking lookup failed');
    return res.status(500).json({ error: 'Could not look up order status.' });
  }
});

// POST /api/orders/:orderId/cancel - customer cancels unpaid/pending order and restores reserved stock
router.post('/:orderId/cancel', requireAuth, async (req, res) => {
  try {
    const filter =
      req.user.role === 'guest'
        ? req.user.guestOrderId === req.params.orderId
          ? { orderId: req.params.orderId, isGuest: true }
          : null
        : { orderId: req.params.orderId, user: req.user.id };

    if (!filter) return res.status(404).json({ error: 'Order not found' });

    const order = await Order.findOne(filter);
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

// GET /api/orders/:orderId - fetch single order receipt (owner, scoped guest, or admin)
router.get('/:orderId', requireAuth, async (req, res) => {
  try {
    let filter;
    if (req.user.role === 'admin') {
      filter = { orderId: req.params.orderId };
    } else if (req.user.role === 'guest') {
      if (req.user.guestOrderId !== req.params.orderId) {
        return res.status(404).json({ error: 'Order not found' });
      }
      filter = { orderId: req.params.orderId, isGuest: true };
    } else {
      filter = { orderId: req.params.orderId, user: req.user.id };
    }

    const order = await Order.findOne(filter);
    if (!order) return res.status(404).json({ error: 'Order not found' });
    return res.json({ order });
  } catch (err) {
    return res.status(500).json({ error: 'Could not fetch order receipt' });
  }
});

export default router;

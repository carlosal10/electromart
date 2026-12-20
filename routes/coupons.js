import express from 'express';
import mongoose from 'mongoose';

import Coupon from '../models/Coupon.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { evaluateCoupon } from '../utils/coupons.js';

const router = express.Router();

// POST /api/coupons/validate - public/customer promo code preview
router.post('/validate', async (req, res) => {
  const rawCode = String(req.body?.code || '').trim().toUpperCase();
  const subtotal = Number(req.body?.subtotal || 0);

  if (!rawCode) {
    return res.status(400).json({ error: 'Promo code is required.' });
  }

  try {
    const coupon = await Coupon.findOne({ code: rawCode });
    if (!coupon) {
      return res.status(404).json({ error: 'Promo code not found.' });
    }

    const result = evaluateCoupon(coupon, subtotal);
    if (!result.valid) {
      return res.status(400).json({ error: result.reason });
    }

    return res.json(result);
  } catch (err) {
    return res.status(500).json({ error: 'Failed to validate promo code.' });
  }
});

// Admin CRUD for managing promo codes
router.get('/', requireAuth, requireRole('admin'), async (_req, res) => {
  try {
    const coupons = await Coupon.find().sort({ createdAt: -1 });
    return res.json({ coupons });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to fetch coupons.' });
  }
});

router.post('/', requireAuth, requireRole('admin'), async (req, res) => {
  const {
    code,
    discountType,
    discountValue,
    minOrderAmount = 0,
    maxDiscountAmount,
    usageLimit,
    expiresAt,
  } = req.body || {};

  const normalizedCode = String(code || '').trim().toUpperCase();
  const numericVal = Number(discountValue);

  if (
    !normalizedCode ||
    !['percentage', 'fixed'].includes(discountType) ||
    !Number.isFinite(numericVal) ||
    numericVal <= 0 ||
    (discountType === 'percentage' && numericVal > 90)
  ) {
    return res.status(400).json({
      error: 'Valid code, discountType (percentage/fixed), and positive discountValue are required.',
    });
  }

  try {
    const existing = await Coupon.findOne({ code: normalizedCode });
    if (existing) {
      return res.status(409).json({ error: 'Promo code already exists.' });
    }

    const coupon = new Coupon({
      code: normalizedCode,
      discountType,
      discountValue: numericVal,
      minOrderAmount: Math.max(0, Number(minOrderAmount) || 0),
      maxDiscountAmount: maxDiscountAmount ? Number(maxDiscountAmount) : undefined,
      usageLimit: usageLimit ? Number(usageLimit) : undefined,
      expiresAt: expiresAt ? new Date(expiresAt) : undefined,
      active: true,
    });

    await coupon.save();
    return res.status(201).json({ message: 'Promo code created', coupon });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to create promo code.' });
  }
});

router.patch('/:id/toggle', requireAuth, requireRole('admin'), async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ error: 'Invalid coupon ID.' });
  }
  try {
    const coupon = await Coupon.findById(req.params.id);
    if (!coupon) return res.status(404).json({ error: 'Promo code not found.' });
    coupon.active = !coupon.active;
    await coupon.save();
    return res.json({ message: 'Promo code updated', coupon });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to update promo code.' });
  }
});

router.delete('/:id', requireAuth, requireRole('admin'), async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ error: 'Invalid coupon ID.' });
  }
  try {
    const deleted = await Coupon.findByIdAndDelete(req.params.id);
    if (!deleted) return res.status(404).json({ error: 'Promo code not found.' });
    return res.json({ message: 'Promo code deleted' });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to delete promo code.' });
  }
});

export default router;

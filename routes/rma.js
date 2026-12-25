import express from 'express';
import crypto from 'crypto';
import mongoose from 'mongoose';

import RmaClaim, { RMA_CLAIM_TYPES, RMA_STATUSES } from '../models/RmaClaim.js';
import Order from '../models/Order.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { auditLog } from '../middleware/audit.js';
import { notifyRmaStatusUpdated } from '../utils/notifications.js';
import { logger } from '../utils/logger.js';

const router = express.Router();

const generateClaimNumber = () => {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  return `RMA-${datePart}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
};

// POST /api/rma - customer submits a return, DOA replacement, or warranty claim
router.post('/', requireAuth, async (req, res) => {
  const { orderId, productId, productName, claimType, reason, evidenceUrls } = req.body || {};

  if (
    !orderId?.trim() ||
    !productName?.trim() ||
    !RMA_CLAIM_TYPES.includes(claimType) ||
    !reason?.trim()
  ) {
    return res.status(400).json({
      error: 'orderId, productName, valid claimType (doa_replacement, warranty, return), and reason are required.',
    });
  }

  try {
    const order = await Order.findOne({ orderId: orderId.trim(), user: req.user.id });
    if (!order) {
      return res.status(404).json({ error: 'Order not found for your account.' });
    }

    if (['cancelled', 'failed'].includes(order.orderStatus)) {
      return res.status(400).json({
        error: 'Cancelled or failed orders are not eligible for return or warranty claims.',
      });
    }

    const openDuplicate = await RmaClaim.findOne({
      orderId: order.orderId,
      user: req.user.id,
      productName: productName.trim(),
      status: { $in: ['submitted', 'under_review', 'approved'] },
    });
    if (openDuplicate) {
      return res.status(409).json({
        error: `An active claim (${openDuplicate.claimNumber}) already exists for this item.`,
      });
    }

    const claim = new RmaClaim({
      claimNumber: generateClaimNumber(),
      order: order._id,
      orderId: order.orderId,
      user: req.user.id,
      productId: productId && mongoose.isValidObjectId(productId) ? productId : undefined,
      productName: productName.trim(),
      claimType,
      reason: reason.trim().slice(0, 1000),
      evidenceUrls: Array.isArray(evidenceUrls)
        ? evidenceUrls.map((u) => String(u).trim()).filter(Boolean).slice(0, 5)
        : [],
      status: 'submitted',
    });

    await claim.save();
    return res.status(201).json({ message: 'Claim submitted successfully', claim });
  } catch (err) {
    logger.error({ err }, 'Failed to submit RMA claim');
    return res.status(500).json({ error: 'Failed to submit claim.' });
  }
});

// GET /api/rma/my-claims - customer lists their own claims
router.get('/my-claims', requireAuth, async (req, res) => {
  try {
    const claims = await RmaClaim.find({ user: req.user.id }).sort({ createdAt: -1 });
    return res.json({ claims });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to load your claims.' });
  }
});

// GET /api/rma - admin lists all claims with optional status filter
router.get('/', requireAuth, requireRole('admin'), auditLog(), async (req, res) => {
  try {
    const filter = {};
    if (req.query.status && RMA_STATUSES.includes(String(req.query.status))) {
      filter.status = String(req.query.status);
    }

    const claims = await RmaClaim.find(filter)
      .populate('user', 'name email phone')
      .sort({ createdAt: -1 });
    return res.json({ claims });
  } catch (err) {
    logger.error({ err }, 'Failed to list admin RMA claims');
    return res.status(500).json({ error: 'Failed to load claims.' });
  }
});

// PATCH /api/rma/:id - admin updates claim status and resolution notes
router.patch('/:id', requireAuth, requireRole('admin'), auditLog(), async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ error: 'Invalid claim ID.' });
  }

  const { status, adminNotes } = req.body || {};
  const updates = {};

  if (status !== undefined) {
    if (!RMA_STATUSES.includes(status)) {
      return res.status(400).json({ error: 'Invalid claim status.' });
    }
    updates.status = status;
    if (status === 'resolved') {
      updates.resolvedAt = new Date();
    }
  }

  if (adminNotes !== undefined) {
    updates.adminNotes = String(adminNotes).trim().slice(0, 1000);
  }

  if (Object.keys(updates).length === 0) {
    return res.status(400).json({ error: 'Provide status or adminNotes to update.' });
  }

  try {
    const claim = await RmaClaim.findByIdAndUpdate(
      req.params.id,
      { $set: updates },
      { new: true, runValidators: true }
    ).populate('user', 'name email phone');

    if (!claim) return res.status(404).json({ error: 'Claim not found.' });
    notifyRmaStatusUpdated(claim).catch(() => undefined);
    return res.json({ message: 'Claim updated', claim });
  } catch (err) {
    logger.error({ err }, 'Failed to update RMA claim');
    return res.status(500).json({ error: 'Failed to update claim.' });
  }
});

export default router;

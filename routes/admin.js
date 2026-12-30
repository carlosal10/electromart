import express from 'express';
import mongoose from 'mongoose';

import User from '../models/User.js';
import Product from '../models/Product.js';
import Order, { ORDER_STATUSES, PAYMENT_STATUSES } from '../models/Order.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { auditLog } from '../middleware/audit.js';
import { restoreStock } from '../utils/inventory.js';
import { notifyOrderStatusUpdated } from '../utils/notifications.js';
import { seedStarterCatalog } from '../utils/starterCatalog.js';
import { logger } from '../utils/logger.js';

const router = express.Router();

// Every /api/admin route requires an authenticated admin user.
router.use(requireAuth, requireRole('admin'), auditLog());

// GET /api/admin/overview - summary metrics and recent orders
router.get('/overview', async (_req, res) => {
  try {
    const [
      totalUsers,
      totalProducts,
      outOfStockProducts,
      totalOrders,
      pendingOrders,
      revenueAgg,
      recentOrders,
    ] = await Promise.all([
      User.countDocuments(),
      Product.countDocuments(),
      Product.countDocuments({ $or: [{ inStock: false }, { stock: { $lte: 0 } }] }),
      Order.countDocuments(),
      Order.countDocuments({
        $or: [{ orderStatus: 'pending' }, { orderStatus: 'payment_requested' }],
      }),
      Order.aggregate([
        { $match: { orderStatus: { $nin: ['cancelled', 'failed'] } } },
        { $group: { _id: null, total: { $sum: { $ifNull: ['$totalCost', 0] } } } },
      ]),
      Order.find().sort({ date: -1, createdAt: -1 }).limit(5),
    ]);

    const totalRevenue = revenueAgg?.[0]?.total || 0;

    return res.json({
      metrics: {
        totalUsers,
        totalProducts,
        outOfStockProducts,
        totalOrders,
        pendingOrders,
        totalRevenue,
      },
      recentOrders,
    });
  } catch (err) {
    logger.error({ err }, 'Failed to fetch admin overview');
    return res.status(500).json({ error: 'Failed to load admin overview' });
  }
});

// GET /api/admin/orders - list orders with optional status filter
router.get('/orders', async (req, res) => {
  try {
    const { status, limit } = req.query;
    const filter = {};
    if (status && ORDER_STATUSES.includes(String(status))) {
      filter.orderStatus = String(status);
    }

    const parsedLimit = parseInt(limit || '50', 10);
    const limitNum = Number.isNaN(parsedLimit) ? 50 : Math.min(Math.max(parsedLimit, 1), 200);

    const orders = await Order.find(filter)
      .sort({ date: -1, createdAt: -1 })
      .limit(limitNum);

    return res.json({ orders });
  } catch (err) {
    logger.error({ err }, 'Failed to fetch admin orders');
    return res.status(500).json({ error: 'Failed to fetch orders' });
  }
});

// PATCH /api/admin/orders/:id/status - update order / payment status
router.patch('/orders/:id/status', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ error: 'Invalid order ID' });
  }

  const { orderStatus, paymentStatus } = req.body || {};
  const updates = {};

  if (orderStatus !== undefined) {
    if (!ORDER_STATUSES.includes(orderStatus)) {
      return res.status(400).json({ error: 'Invalid order status' });
    }
    updates.orderStatus = orderStatus;
  }

  if (paymentStatus !== undefined) {
    if (!PAYMENT_STATUSES.includes(paymentStatus)) {
      return res.status(400).json({ error: 'Invalid payment status' });
    }
    updates.paymentStatus = paymentStatus;
  }

  if (Object.keys(updates).length === 0) {
    return res.status(400).json({ error: 'Provide orderStatus or paymentStatus to update' });
  }

  try {
    const order = await Order.findByIdAndUpdate(
      req.params.id,
      { $set: updates },
      { new: true, runValidators: true }
    );
    if (!order) return res.status(404).json({ error: 'Order not found' });

    if (['cancelled', 'failed'].includes(updates.orderStatus) && order.stockReserved) {
      await restoreStock(order.items);
      order.stockReserved = false;
      await order.save();
    }

    notifyOrderStatusUpdated(order).catch(() => undefined);
    return res.json({ message: 'Order updated', order });
  } catch (err) {
    logger.error({ err }, 'Failed to update order status');
    return res.status(500).json({ error: 'Failed to update order status' });
  }
});

// GET /api/admin/users - list registered users without password hashes
router.get('/users', async (_req, res) => {
  try {
    const users = await User.find()
      .select('name email phone role address createdAt')
      .sort({ createdAt: -1 });
    return res.json({ users });
  } catch (err) {
    logger.error({ err }, 'Failed to fetch admin users');
    return res.status(500).json({ error: 'Failed to fetch users' });
  }
});

// PATCH /api/admin/users/:id/role - promote or demote user role
router.patch('/users/:id/role', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ error: 'Invalid user ID' });
  }

  const { role } = req.body || {};
  if (!['user', 'admin'].includes(role)) {
    return res.status(400).json({ error: "Role must be 'user' or 'admin'" });
  }

  if (req.params.id === String(req.user.id) && role !== 'admin') {
    return res.status(400).json({ error: 'You cannot demote your own admin account' });
  }

  try {
    const user = await User.findByIdAndUpdate(
      req.params.id,
      { $set: { role } },
      { new: true, runValidators: true }
    ).select('name email phone role address createdAt');

    if (!user) return res.status(404).json({ error: 'User not found' });
    return res.json({ message: 'User role updated', user });
  } catch (err) {
    logger.error({ err }, 'Failed to update user role');
    return res.status(500).json({ error: 'Failed to update user role' });
  }
});

// POST /api/admin/seed-starter-catalog - idempotently seed starter categories, banners & sample products
router.post('/seed-starter-catalog', async (req, res) => {
  try {
    const includeProducts = req.body?.includeProducts !== false;
    const includeBanners = req.body?.includeBanners !== false;
    const summary = await seedStarterCatalog({ includeProducts, includeBanners });
    return res.json({
      message: 'Starter catalog loaded successfully',
      summary,
    });
  } catch (err) {
    logger.error({ err }, 'Failed to seed starter catalog');
    return res.status(500).json({ error: 'Failed to load starter catalog' });
  }
});

export default router;

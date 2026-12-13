import express from 'express';
import Order from '../models/Order.js';
import { requireAuth } from '../middleware/auth.js';

const router = express.Router();

// POST /api/orders - Place new order
router.post('/', requireAuth, async (req, res) => {
  const {
    orderId,
    items,
    totalItems,
    totalCost,
    customerEmail,
    customerPhone,
    deliveryAddress,
    paymentMethod,
  } = req.body;

  // Basic validation
  if (
    !orderId ||
    !items?.length ||
    !totalItems ||
    !totalCost ||
    !customerEmail?.trim() ||
    !customerPhone?.trim() ||
    !deliveryAddress?.trim() ||
    !paymentMethod?.trim()
  ) {
    return res.status(400).json({ error: 'All fields are required.' });
  }

  try {
    const newOrder = new Order({
      orderId,
      user: req.user.id,
      items,
      totalItems,
      totalCost,
      customerEmail,
      customerPhone,
      deliveryAddress,
      paymentMethod,
      paymentStatus: paymentMethod === 'cod' ? 'cod' : 'pending',
      date: new Date(),
    });

    await newOrder.save();
    res.status(201).json({ message: 'Order saved successfully', order: newOrder });
  } catch (err) {
    console.error('Order creation error:', err);
    res.status(500).json({ error: 'Failed to save order' });
  }
});

// GET orders for logged-in user
router.get('/', requireAuth, async (req, res) => {
  try {
    const orders = await Order.find({ user: req.user.id }).sort({ date: -1 });
    res.json(orders);
  } catch (err) {
    res.status(500).json({ error: 'Could not fetch orders' });
  }
});

router.get('/my-orders', requireAuth, async (req, res) => {
  try {
    const orders = await Order.find({ user: req.user.id }).sort({ date: -1 });
    res.json(orders);
  } catch (err) {
    res.status(500).json({ error: 'Could not fetch orders' });
  }
});

export default router;

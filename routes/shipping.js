import express from 'express';
import { DELIVERY_ZONES, calculateShippingQuote } from '../utils/shipping.js';

const router = express.Router();

// GET /api/shipping/zones - list supported Kenya delivery zones
router.get('/zones', (_req, res) => {
  return res.json({ zones: DELIVERY_ZONES });
});

// POST /api/shipping/quote - calculate delivery fee and ETA for a zone + subtotal
router.post('/quote', (req, res) => {
  const { zoneId, subtotal = 0 } = req.body || {};
  const quote = calculateShippingQuote(zoneId, subtotal);
  if (!quote) {
    return res.status(400).json({ error: 'Invalid delivery zone selected.' });
  }
  return res.json(quote);
});

export default router;

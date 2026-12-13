import express from 'express';
import Hero from '../models/Banner.js';
import Product from '../models/Product.js';

const router = express.Router();

// Only fetch banners with type: 'seasonal'
const getSeasonalShowcaseData = async (offset = 0) => {
  const banners = await Hero.find({ type: 'seasonal' })
    .sort({ createdAt: -1 })
    .limit(3);

  const query = {
    $or: [
      { seasonalOffer: true },
      { isSeasonal: true },
      { bestChoice: true },
    ],
  };

  const products = await Product.find(query)
    .sort({ createdAt: -1 })
    .skip(offset)
    .limit(2);

  const responseProducts = products.map((p, idx) => ({
    ...p.toObject(),
    position: idx === 0 ? 'top' : 'bottom',
  }));

  return { banners, products: responseProducts };
};

router.get('/left', async (_req, res) => {
  try {
    const data = await getSeasonalShowcaseData(0);
    return res.json(data);
  } catch (err) {
    return res.status(500).json({ error: 'Failed to fetch seasonal showcase left' });
  }
});

router.get('/right', async (_req, res) => {
  try {
    const data = await getSeasonalShowcaseData(2);
    return res.json(data);
  } catch (err) {
    return res.status(500).json({ error: 'Failed to fetch seasonal showcase right' });
  }
});

export default router;

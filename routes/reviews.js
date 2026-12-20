import express from 'express';
import mongoose from 'mongoose';
import Review from '../models/Review.js';
import Product from '../models/Product.js';
import Order from '../models/Order.js';
import { requireAuth } from '../middleware/auth.js';

const router = express.Router();

const recalculateProductRatings = async (productId) => {
  const objectId = new mongoose.Types.ObjectId(productId);
  const stats = await Review.aggregate([
    { $match: { product: objectId } },
    {
      $group: {
        _id: '$product',
        avgRating: { $avg: '$rating' },
        count: { $sum: 1 },
      },
    },
  ]);

  const ratingAverage = stats?.[0]?.avgRating ? Math.round(stats[0].avgRating * 10) / 10 : 0;
  const reviewsCount = stats?.[0]?.count || 0;

  await Product.findByIdAndUpdate(productId, {
    $set: { ratingAverage, reviewsCount },
  });

  return { ratingAverage, reviewsCount };
};

// GET /api/reviews/:productId - fetch all reviews for a product
router.get('/:productId', async (req, res) => {
  const { productId } = req.params;
  if (!mongoose.isValidObjectId(productId)) {
    return res.status(400).json({ error: 'Invalid product ID' });
  }

  try {
    const reviews = await Review.find({ product: productId })
      .populate('user', 'name')
      .sort({ createdAt: -1 });
    return res.json(reviews);
  } catch (err) {
    return res.status(500).json({ error: 'Failed to fetch reviews' });
  }
});

// POST /api/reviews/:productId - add a review to a product (requires auth)
router.post('/:productId', requireAuth, async (req, res) => {
  const { productId } = req.params;
  if (!mongoose.isValidObjectId(productId)) {
    return res.status(400).json({ error: 'Invalid product ID' });
  }

  const numericRating = Number(req.body?.rating);
  if (!Number.isInteger(numericRating) || numericRating < 1 || numericRating > 5) {
    return res.status(400).json({ error: 'Rating must be an integer between 1 and 5' });
  }

  const comment = req.body?.comment ? String(req.body.comment).trim().slice(0, 1000) : '';

  try {
    const hasPurchased = await Order.exists({
      user: req.user.id,
      'items.productId': productId,
      $or: [{ paymentStatus: 'paid' }, { orderStatus: { $in: ['paid', 'fulfilled'] } }],
    });

    const review = new Review({
      user: req.user.id,
      product: productId,
      rating: numericRating,
      comment,
      verifiedPurchase: Boolean(hasPurchased),
    });
    await review.save();

    const ratingSummary = await recalculateProductRatings(productId);
    return res.status(201).json({ message: 'Review added', review, ratingSummary });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to add review' });
  }
});

export default router;

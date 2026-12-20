import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';

import { app } from '../../app.js';
import { env } from '../../config/env.js';
import Review from '../../models/Review.js';
import Product from '../../models/Product.js';
import Order from '../../models/Order.js';

const signToken = (payload) => jwt.sign(payload, env.JWT_SECRET, { expiresIn: '1h' });

describe('product reviews API', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('rejects invalid product ObjectIds with 400', async () => {
    const res = await request(app).get('/api/reviews/invalid-id');
    expect(res.status).toBe(400);
  });

  it('fetches product reviews sorted newest first', async () => {
    const productId = new mongoose.Types.ObjectId().toString();
    const sortMock = vi.fn().mockResolvedValue([
      { _id: 'r1', rating: 5, comment: 'Great TV', verifiedPurchase: true, user: { name: 'Amina' } },
    ]);
    const populateMock = vi.fn().mockReturnValue({ sort: sortMock });
    vi.spyOn(Review, 'find').mockReturnValue({ populate: populateMock });

    const res = await request(app).get(`/api/reviews/${productId}`);
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].comment).toBe('Great TV');
    expect(res.body[0].verifiedPurchase).toBe(true);
  });

  it('validates rating bounds, marks verified purchases, and updates product rating summary', async () => {
    const productId = new mongoose.Types.ObjectId().toString();
    const userId = new mongoose.Types.ObjectId().toString();
    const token = signToken({ id: userId, role: 'user' });

    const badRes = await request(app)
      .post(`/api/reviews/${productId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ rating: 9, comment: 'Out of range' });
    expect(badRes.status).toBe(400);

    vi.spyOn(Order, 'exists').mockResolvedValue({ _id: new mongoose.Types.ObjectId() });
    const saveSpy = vi.spyOn(Review.prototype, 'save').mockResolvedValue();
    vi.spyOn(Review, 'aggregate').mockResolvedValue([{ _id: productId, avgRating: 4.666, count: 3 }]);
    const updateProductSpy = vi.spyOn(Product, 'findByIdAndUpdate').mockResolvedValue({});

    const okRes = await request(app)
      .post(`/api/reviews/${productId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ rating: 5, comment: '  Solid sound quality  ' });

    expect(okRes.status).toBe(201);
    expect(saveSpy).toHaveBeenCalledTimes(1);
    expect(okRes.body.review.rating).toBe(5);
    expect(okRes.body.review.comment).toBe('Solid sound quality');
    expect(okRes.body.review.verifiedPurchase).toBe(true);
    expect(okRes.body.ratingSummary).toEqual({ ratingAverage: 4.7, reviewsCount: 3 });
    expect(updateProductSpy).toHaveBeenCalledWith(productId, {
      $set: { ratingAverage: 4.7, reviewsCount: 3 },
    });
  });
});

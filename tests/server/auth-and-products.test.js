import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';

import { app } from '../../app.js';
import { env } from '../../config/env.js';
import User from '../../models/User.js';
import Product from '../../models/Product.js';

const signToken = (payload) => jwt.sign(payload, env.JWT_SECRET, { expiresIn: '1h' });

describe('auth and admin role enforcement', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('includes role and email in JWT on login', async () => {
    const userId = new mongoose.Types.ObjectId();
    const passwordHash = await bcrypt.hash('secret123', 4);
    vi.spyOn(User, 'findOne').mockResolvedValue({
      _id: userId,
      name: 'Admin User',
      email: 'admin@electromart.test',
      phone: '0712345678',
      password: passwordHash,
      role: 'admin',
    });

    const response = await request(app)
      .post('/api/auth/login')
      .send({ emailOrPhone: 'admin@electromart.test', password: 'secret123' });

    expect(response.status).toBe(200);
    expect(response.body.token).toBeTruthy();
    expect(response.body.user.role).toBe('admin');

    const decoded = jwt.verify(response.body.token, env.JWT_SECRET);
    expect(decoded.id).toBe(userId.toString());
    expect(decoded.role).toBe('admin');
    expect(decoded.email).toBe('admin@electromart.test');
  });

  it('rejects unauthenticated access to /api/auth/me', async () => {
    const response = await request(app).get('/api/auth/me');
    expect(response.status).toBe(401);
  });

  it('returns user role from /api/auth/me for valid token', async () => {
    const userId = new mongoose.Types.ObjectId();
    vi.spyOn(User, 'findById').mockReturnValue({
      select: vi.fn().mockResolvedValue({
        _id: userId,
        name: 'Shopper',
        email: 'shopper@electromart.test',
        role: 'user',
      }),
    });

    const token = signToken({ id: userId.toString(), role: 'user', email: 'shopper@electromart.test' });
    const response = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      id: userId.toString(),
      name: 'Shopper',
      email: 'shopper@electromart.test',
      role: 'user',
    });
  });

  it('denies non-admin users from creating products', async () => {
    const userToken = signToken({ id: new mongoose.Types.ObjectId().toString(), role: 'user' });
    const response = await request(app)
      .post('/api/products')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ name: 'TV' });

    expect(response.status).toBe(403);
  });

  it('allows admin users to create products including zero stock and offer flags', async () => {
    const saveSpy = vi.spyOn(Product.prototype, 'save').mockResolvedValue();
    const adminToken = signToken({ id: new mongoose.Types.ObjectId().toString(), role: 'admin' });

    const response = await request(app)
      .post('/api/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Vision 32" TV',
        price: 18500,
        stock: 0,
        features: 'HD Ready',
        description: 'Compact smart TV',
        mainCategory: 'TVs',
        subcategory: 'LED',
        brand: 'Vision',
        photoUrls: ['https://example.com/tv.jpg'],
        sku: 'VIS-32-HD',
        condition: 'new',
        warrantyMonths: 24,
        installationFee: 1500,
        whatsInTheBox: ['TV Unit', 'Remote', 'Wall Bracket'],
        specs: { 'Screen Size': '32 inch', Resolution: 'HD Ready' },
        seasonalOffer: true,
        bestChoice: true,
      });

    expect(response.status).toBe(201);
    expect(saveSpy).toHaveBeenCalledTimes(1);
    expect(response.body.product.stock).toBe(0);
    expect(response.body.product.sku).toBe('VIS-32-HD');
    expect(response.body.product.warrantyMonths).toBe(24);
    expect(response.body.product.installationFee).toBe(1500);
    expect(response.body.product.whatsInTheBox).toEqual(['TV Unit', 'Remote', 'Wall Bracket']);
    expect(response.body.product.specs).toEqual({ 'Screen Size': '32 inch', Resolution: 'HD Ready' });
    expect(response.body.product.seasonalOffer).toBe(true);
    expect(response.body.product.isSeasonal).toBe(true);
    expect(response.body.product.bestChoice).toBe(true);
  });
});

describe('product catalog endpoints', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('escapes regex metacharacters in search and returns paginated shape', async () => {
    const countSpy = vi.spyOn(Product, 'countDocuments').mockResolvedValue(1);
    const limitMock = vi.fn().mockResolvedValue([{ _id: 'p1', name: 'TV (4K) [Pro]' }]);
    const skipMock = vi.fn().mockReturnValue({ limit: limitMock });
    const sortMock = vi.fn().mockReturnValue({ skip: skipMock });
    const findSpy = vi.spyOn(Product, 'find').mockReturnValue({ sort: sortMock });

    const response = await request(app).get('/api/products?search=TV+(4K)[Pro]&seasonal=true');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      products: [{ _id: 'p1', name: 'TV (4K) [Pro]' }],
      page: 1,
      totalPages: 1,
      total: 1,
    });
    const escaped = { $regex: 'TV \\(4K\\)\\[Pro\\]', $options: 'i' };
    expect(countSpy).toHaveBeenCalledWith({
      $and: [
        { $or: [{ seasonalOffer: true }, { isSeasonal: true }] },
        {
          $or: [
            { name: escaped },
            { brand: escaped },
            { mainCategory: escaped },
            { subcategory: escaped },
            { description: escaped },
          ],
        },
      ],
    });
    expect(findSpy).toHaveBeenCalledTimes(1);
  });

  it('supports brand, price range, inStock, and price_asc sort filters', async () => {
    const countSpy = vi.spyOn(Product, 'countDocuments').mockResolvedValue(0);
    const limitMock = vi.fn().mockResolvedValue([]);
    const skipMock = vi.fn().mockReturnValue({ limit: limitMock });
    const sortMock = vi.fn().mockReturnValue({ skip: skipMock });
    vi.spyOn(Product, 'find').mockReturnValue({ sort: sortMock });

    const response = await request(app).get(
      '/api/products?category=Audio&brand=Pioneer&minPrice=5000&maxPrice=25000&inStock=true&sort=price_asc'
    );

    expect(response.status).toBe(200);
    expect(countSpy).toHaveBeenCalledWith({
      mainCategory: { $regex: '^Audio$', $options: 'i' },
      brand: { $regex: '^Pioneer$', $options: 'i' },
      inStock: true,
      price: { $gte: 5000, $lte: 25000 },
    });
    expect(sortMock).toHaveBeenCalledWith({ price: 1 });
  });

  it('supports partial product updates for admins without crashing', async () => {
    const productId = new mongoose.Types.ObjectId().toString();
    const updateSpy = vi.spyOn(Product, 'findByIdAndUpdate').mockResolvedValue({
      _id: productId,
      name: 'Existing TV',
      price: 21000,
    });
    const adminToken = signToken({ id: new mongoose.Types.ObjectId().toString(), role: 'admin' });

    const response = await request(app)
      .put(`/api/products/${productId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ price: 21000 });

    expect(response.status).toBe(200);
    expect(updateSpy).toHaveBeenCalledWith(
      productId,
      { $set: { price: 21000 } },
      { new: true, runValidators: true }
    );
  });

  it('returns 400 on invalid product ObjectId', async () => {
    const response = await request(app).get('/api/products/not-a-valid-id');
    expect(response.status).toBe(400);
  });
});

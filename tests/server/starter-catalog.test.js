import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';

import { app } from '../../app.js';
import { env } from '../../config/env.js';
import Category from '../../models/categories.js';
import Product from '../../models/Product.js';
import Banner from '../../models/Banner.js';
import AuditLog from '../../models/AuditLog.js';
import { STARTER_BANNERS, STARTER_CATEGORIES, STARTER_PRODUCTS } from '../../utils/starterCatalog.js';

const signToken = (payload) => jwt.sign(payload, env.JWT_SECRET, { expiresIn: '1h' });

describe('Starter Categories & Sample Catalog Seeder (/api/admin/seed-starter-catalog)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('rejects non-admin users with 403 and idempotently seeds starter categories, banners, and products for admins', async () => {
    vi.spyOn(AuditLog.prototype, 'save').mockResolvedValue();

    const userToken = signToken({ id: new mongoose.Types.ObjectId().toString(), role: 'user' });
    const denied = await request(app)
      .post('/api/admin/seed-starter-catalog')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ includeProducts: true, includeBanners: true });
    expect(denied.status).toBe(403);

    vi.spyOn(Category, 'findOne').mockResolvedValue(null);
    vi.spyOn(Category.prototype, 'save').mockResolvedValue();
    vi.spyOn(Banner, 'findOne').mockResolvedValue(null);
    vi.spyOn(Banner.prototype, 'save').mockResolvedValue();
    vi.spyOn(Product, 'findOne').mockResolvedValue(null);
    vi.spyOn(Product.prototype, 'save').mockResolvedValue();

    const adminToken = signToken({ id: new mongoose.Types.ObjectId().toString(), role: 'admin' });
    const okRes = await request(app)
      .post('/api/admin/seed-starter-catalog')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ includeProducts: true, includeBanners: true });

    expect(okRes.status).toBe(200);
    expect(okRes.body.summary).toEqual({
      categoriesCreated: STARTER_CATEGORIES.length,
      categoriesUpdated: 0,
      productsCreated: STARTER_PRODUCTS.length,
      bannersCreated: STARTER_BANNERS.length,
    });
  });
});

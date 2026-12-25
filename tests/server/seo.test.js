import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import fs from 'fs';
import os from 'os';
import path from 'path';

import { app, createApp } from '../../app.js';
import Product from '../../models/Product.js';
import { buildProductJsonLd, injectProductSeoIntoHtml } from '../../routes/seo.js';

describe('SEO routes, sitemap.xml, and OpenGraph/JSON-LD injection (Slice 5A)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('serves /robots.txt with admin/api disallows and sitemap pointer', async () => {
    const res = await request(app).get('/robots.txt');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/plain/);
    expect(res.text).toContain('Disallow: /admin');
    expect(res.text).toContain('Disallow: /api/');
    expect(res.text).toContain('Sitemap:');
    expect(res.text).toContain('/sitemap.xml');
  });

  it('generates /sitemap.xml including static pages and live product URLs', async () => {
    const prodId = new mongoose.Types.ObjectId();
    vi.spyOn(Product, 'find').mockReturnValue({
      select: vi.fn().mockReturnValue({
        lean: vi.fn().mockResolvedValue([
          { _id: prodId, updatedAt: new Date('2026-12-20T00:00:00Z') },
        ]),
      }),
    });

    const res = await request(app).get('/sitemap.xml');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/application\/xml/);
    expect(res.text).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(res.text).toContain('/shop</loc>');
    expect(res.text).toContain(`/product/${prodId}</loc>`);
    expect(res.text).toContain('<lastmod>2026-12-20</lastmod>');
  });

  it('injects escaped OpenGraph tags and valid Schema.org Product JSON-LD into HTML', () => {
    const prodId = new mongoose.Types.ObjectId();
    const product = {
      _id: prodId,
      name: 'Sony XAV-AX3200 <Car Stereo>',
      brand: 'Sony',
      sku: 'SON-AX3200',
      price: 38500,
      inStock: true,
      stock: 4,
      condition: 'new',
      ratingAverage: 4.8,
      reviewsCount: 12,
      description: '6.95" WebLink & Apple CarPlay receiver.',
      photoUrls: ['https://res.cloudinary.com/demo/image/upload/v1/sony.jpg'],
    };

    const jsonLd = buildProductJsonLd(product, 'https://electromart.co.ke');
    expect(jsonLd['@type']).toBe('Product');
    expect(jsonLd.offers.priceCurrency).toBe('KES');
    expect(jsonLd.offers.price).toBe(38500);
    expect(jsonLd.offers.availability).toBe('https://schema.org/InStock');
    expect(jsonLd.aggregateRating).toEqual({
      '@type': 'AggregateRating',
      ratingValue: 4.8,
      reviewCount: 12,
    });

    const baseHtml = '<!doctype html><html><head><title>Electromart</title></head><body></body></html>';
    const injected = injectProductSeoIntoHtml(baseHtml, product, 'https://electromart.co.ke');
    expect(injected).toContain('&lt;Car Stereo&gt;');
    expect(injected).toContain('property="og:type" content="product"');
    expect(injected).toContain('property="product:price:currency" content="KES"');
    expect(injected).toContain('<script type="application/ld+json">');
    expect(injected).toContain('"sku":"SON-AX3200"');
  });

  it('serves dynamic product OG tags on GET /product/:id when SPA build is present', async () => {
    const prodId = new mongoose.Types.ObjectId();
    vi.spyOn(Product, 'findById').mockReturnValue({
      lean: vi.fn().mockResolvedValue({
        _id: prodId,
        name: 'Pioneer DMH-Z6350BT',
        brand: 'Pioneer',
        sku: 'PIO-6350',
        price: 45000,
        inStock: true,
        photoUrls: ['https://res.cloudinary.com/demo/image/upload/v1/pioneer.jpg'],
      }),
    });

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'electromart-seo-'));
    try {
      fs.writeFileSync(
        path.join(tmpDir, 'index.html'),
        '<!doctype html><html><head><title>Electromart</title></head><body><div id="root"></div></body></html>'
      );
      const seoApp = createApp({ staticDir: tmpDir });
      const res = await request(seoApp).get(`/product/${prodId}`);
      expect(res.status).toBe(200);
      expect(res.text).toContain('Pioneer DMH-Z6350BT');
      expect(res.text).toContain('property="og:image"');
      expect(res.text).toContain('application/ld+json');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

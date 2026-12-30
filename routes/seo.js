import express from 'express';
import mongoose from 'mongoose';
import Product from '../models/Product.js';
import { logger } from '../utils/logger.js';

const router = express.Router();

const STATIC_PUBLIC_PATHS = [
  { path: '/', priority: '1.0', changefreq: 'daily' },
  { path: '/shop', priority: '0.9', changefreq: 'daily' },
  { path: '/products/popular', priority: '0.8', changefreq: 'daily' },
  { path: '/compare', priority: '0.7', changefreq: 'weekly' },
  { path: '/track-order', priority: '0.7', changefreq: 'monthly' },
  { path: '/about', priority: '0.5', changefreq: 'monthly' },
  { path: '/shipping', priority: '0.6', changefreq: 'monthly' },
  { path: '/faq', priority: '0.6', changefreq: 'monthly' },
  { path: '/privacy-policy', priority: '0.3', changefreq: 'yearly' },
  { path: '/terms', priority: '0.3', changefreq: 'yearly' },
];

export const escapeHtml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

export const escapeXml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

export const resolveBaseUrl = (req) => {
  if (process.env.PUBLIC_SITE_URL) {
    return process.env.PUBLIC_SITE_URL.replace(/\/+$/, '');
  }
  const proto = req.headers['x-forwarded-proto']?.split(',')[0]?.trim() || req.protocol || 'https';
  const host = req.get('host') || 'electromart.co.ke';
  return `${proto}://${host}`;
};

export const buildProductJsonLd = (product, baseUrl) => {
  const productUrl = `${baseUrl}/product/${product._id}`;
  const images = Array.isArray(product.photoUrls) ? product.photoUrls.filter(Boolean) : [];
  const inStock = product.inStock !== false && (typeof product.stock !== 'number' || product.stock > 0);

  const schema = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    description: product.description || product.features || `${product.name} available at Electromart Kenya.`,
    ...(product.sku ? { sku: product.sku } : {}),
    ...(images.length > 0 ? { image: images } : {}),
    brand: {
      '@type': 'Brand',
      name: product.brand || 'Electromart',
    },
    offers: {
      '@type': 'Offer',
      url: productUrl,
      priceCurrency: 'KES',
      price: Number(product.price || 0),
      availability: inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      itemCondition:
        product.condition === 'refurbished'
          ? 'https://schema.org/RefurbishedCondition'
          : 'https://schema.org/NewCondition',
    },
  };

  if (Number(product.reviewsCount) > 0 && Number(product.ratingAverage) > 0) {
    schema.aggregateRating = {
      '@type': 'AggregateRating',
      ratingValue: Number(product.ratingAverage),
      reviewCount: Number(product.reviewsCount),
    };
  }

  return schema;
};

export const injectProductSeoIntoHtml = (html, product, baseUrl) => {
  if (!html || !product) return html;

  const formattedPrice = `Ksh ${Number(product.price || 0).toLocaleString('en-KE')}`;
  const title = `${product.name} — ${formattedPrice} | Electromart Kenya`;
  const rawDescription =
    product.description ||
    product.features ||
    `Buy ${product.name} in Kenya at ${formattedPrice} with M-Pesa checkout and official Electromart warranty.`;
  const description = String(rawDescription).slice(0, 180);
  const image = (Array.isArray(product.photoUrls) && product.photoUrls[0]) || `${baseUrl}/logo512.png`;
  const productUrl = `${baseUrl}/product/${product._id}`;
  const jsonLd = JSON.stringify(buildProductJsonLd(product, baseUrl)).replace(/</g, '\\u003c');

  const metaTags = [
    `<meta name="description" content="${escapeHtml(description)}" />`,
    `<meta property="og:type" content="product" />`,
    `<meta property="og:site_name" content="Electromart Kenya" />`,
    `<meta property="og:title" content="${escapeHtml(title)}" />`,
    `<meta property="og:description" content="${escapeHtml(description)}" />`,
    `<meta property="og:image" content="${escapeHtml(image)}" />`,
    `<meta property="og:url" content="${escapeHtml(productUrl)}" />`,
    `<meta property="product:price:amount" content="${escapeHtml(product.price ?? 0)}" />`,
    `<meta property="product:price:currency" content="KES" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeHtml(title)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(description)}" />`,
    `<meta name="twitter:image" content="${escapeHtml(image)}" />`,
    `<link rel="canonical" href="${escapeHtml(productUrl)}" />`,
    `<script type="application/ld+json">${jsonLd}</script>`,
  ].join('\n    ');

  let updated = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(title)}</title>`);
  updated = updated.replace(/<\/head>/i, `    ${metaTags}\n  </head>`);
  return updated;
};

router.get('/robots.txt', (req, res) => {
  const baseUrl = resolveBaseUrl(req);
  const content = [
    'User-agent: *',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /api/',
    'Disallow: /receipt/',
    `Sitemap: ${baseUrl}/sitemap.xml`,
    '',
  ].join('\n');

  res.type('text/plain').send(content);
});

router.get('/sitemap.xml', async (req, res) => {
  const baseUrl = resolveBaseUrl(req);
  let products = [];

  try {
    if (mongoose.connection.readyState === 1 || typeof Product.find === 'function') {
      const query = Product.find({});
      if (query && typeof query.select === 'function') {
        products = await query.select('_id updatedAt createdAt').lean();
      } else {
        products = await query;
      }
      if (!Array.isArray(products)) products = [];
    }
  } catch (err) {
    logger.warn({ err: err.message }, 'Failed to load products for sitemap; serving static URLs');
    products = [];
  }

  const staticEntries = STATIC_PUBLIC_PATHS.map(
    ({ path: routePath, priority, changefreq }) =>
      `  <url>\n    <loc>${escapeXml(`${baseUrl}${routePath}`)}</loc>\n    <changefreq>${changefreq}</changefreq>\n    <priority>${priority}</priority>\n  </url>`
  );

  const productEntries = products
    .filter((p) => p && p._id)
    .map((p) => {
      const lastmod = p.updatedAt || p.createdAt;
      const lastmodTag = lastmod
        ? `\n    <lastmod>${escapeXml(new Date(lastmod).toISOString().split('T')[0])}</lastmod>`
        : '';
      return `  <url>\n    <loc>${escapeXml(`${baseUrl}/product/${p._id}`)}</loc>${lastmodTag}\n    <changefreq>weekly</changefreq>\n    <priority>0.8</priority>\n  </url>`;
    });

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...staticEntries,
    ...productEntries,
    '</urlset>',
  ].join('\n');

  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.type('application/xml').send(xml);
});

export default router;

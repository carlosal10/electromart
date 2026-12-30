import express from 'express';
import crypto from 'crypto';
import path from 'path';
import fs from 'fs';
import cors from 'cors';
import helmet from 'helmet';
import mongoose from 'mongoose';
import { rateLimit } from 'express-rate-limit';

import mpesaRoutes from './routes/mpesa.js';
import cardPaymentRoutes from './routes/cardPayments.js';
import categoryRoutes from './routes/Category.js';
import productRoutes from './routes/products.js';
import ordersRoutes from './routes/orders.js';
import authRoutes from './routes/auth.js';
import heroRoutes from './routes/hero.js';
import showcaseRoutes from './routes/showcase.js';
import wishlistRoutes from './routes/wishlist.js';
import reviewRoutes from './routes/reviews.js';
import profileRoutes from './routes/profile.js';
import adminRoutes from './routes/admin.js';
import uploadRoutes from './routes/uploads.js';
import shippingRoutes from './routes/shipping.js';
import couponRoutes from './routes/coupons.js';
import rmaRoutes from './routes/rma.js';
import stockAlertRoutes from './routes/stockAlerts.js';
import opsRoutes, { recordRequestMetric } from './routes/ops.js';
import seoRoutes, { injectProductSeoIntoHtml, resolveBaseUrl } from './routes/seo.js';
import Product from './models/Product.js';

import { env } from './config/env.js';
import { logger } from './utils/logger.js';
import { createDistributedRateLimitStore } from './utils/cache.js';
import { captureException } from './utils/errorTracker.js';

const fallbackOrigins = [
  'https://electromart-server-4b6n.onrender.com',
  'https://ecommerce-2sgt.onrender.com',
  'https://electromart-2vwj.onrender.com',
];

const parseAllowedOrigins = () => {
  try {
    const parsed = JSON.parse(env.CORS_ORIGINS);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed;
    }
    logger.warn('CORS_ORIGINS env is not an array or is empty. Using fallback origins.');
    return fallbackOrigins;
  } catch (error) {
    logger.warn({ error }, 'Failed to parse CORS_ORIGINS env. Using fallback origins.');
    return fallbackOrigins;
  }
};

const allowedOrigins = parseAllowedOrigins();

export const createApp = (options = {}) => {
  const app = express();

  // Respect X-Forwarded-For behind reverse proxies (e.g. Render) so rate limiting uses client IP
  app.set('trust proxy', 1);

  // Apply common security headers with SPA + Cloudinary compatible CSP
  const extraOrigins = [
    process.env.RENDER_EXTERNAL_URL,
    process.env.PUBLIC_SITE_URL,
  ]
    .filter(Boolean)
    .map((u) => String(u).replace(/\/+$/, ''));
  const effectiveAllowedOrigins = Array.from(new Set([...allowedOrigins, ...extraOrigins]));

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'data:', 'https://fonts.gstatic.com'],
          imgSrc: ["'self'", 'data:', 'blob:', 'https://res.cloudinary.com', 'https:'],
          connectSrc: [
            "'self'",
            'https://api.cloudinary.com',
            'https://res.cloudinary.com',
            ...effectiveAllowedOrigins,
          ],
          objectSrc: ["'none'"],
          upgradeInsecureRequests: env.NODE_ENV === 'production' ? [] : null,
        },
      },
    })
  );

  // Attach a correlation request ID and emit safe structured request logs
  app.use((req, res, next) => {
    const incomingId = req.headers['x-request-id'];
    const requestId =
      typeof incomingId === 'string' && /^[a-zA-Z0-9._-]{1,64}$/.test(incomingId.trim())
        ? incomingId.trim()
        : crypto.randomUUID();
    req.requestId = requestId;
    res.setHeader('x-request-id', requestId);

    const start = Date.now();
    res.on('finish', () => {
      const durationMs = Date.now() - start;
      recordRequestMetric(res.statusCode, durationMs);
      if (env.NODE_ENV !== 'test') {
        logger.info(
          {
            requestId,
            method: req.method,
            path: req.path,
            statusCode: res.statusCode,
            durationMs,
          },
          'HTTP request'
        );
      }
    });
    next();
  });

  // Global API rate limit + stricter auth endpoint rate limit (Redis REST backed when configured)
  const apiWindowMs = 15 * 60 * 1000;
  const apiStore = createDistributedRateLimitStore('rl:api:', apiWindowMs);
  const authStore = createDistributedRateLimitStore('rl:auth:', apiWindowMs);

  const apiLimiter = rateLimit({
    windowMs: apiWindowMs,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
    ...(apiStore ? { store: apiStore } : {}),
  });

  const authLimiter = rateLimit({
    windowMs: apiWindowMs, // 15 minutes
    max: 20, // limit each IP to 20 requests per window
    standardHeaders: true,
    legacyHeaders: false,
    ...(authStore ? { store: authStore } : {}),
  });

  app.use('/api', apiLimiter);
  app.use('/api/auth', authLimiter);

  const isSameOriginRequest = (req, origin) => {
    if (!origin) return true;
    const host = req.get('host');
    if (!host) return false;
    try {
      return new URL(origin).host.toLowerCase() === host.toLowerCase();
    } catch {
      return false;
    }
  };

  app.use(
    cors((req, callback) => {
      const origin = req.header('Origin');
      if (!origin || isSameOriginRequest(req, origin) || effectiveAllowedOrigins.includes(origin)) {
        return callback(null, { origin: true, credentials: true });
      }
      logger.warn({ origin }, 'CORS blocked');
      const err = new Error('CORS not allowed for this origin');
      err.status = 403;
      return callback(err);
    })
  );

  // Enforce strict body size limits to guard against oversized payloads
  app.use(express.json({ limit: '100kb' }));
  app.use(express.urlencoded({ extended: false, limit: '100kb' }));

  // Liveness and readiness probes
  app.get('/health', (_req, res) => {
    res.status(200).json({
      status: 'ok',
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/ready', (_req, res) => {
    const dbConnected = mongoose.connection.readyState === 1;
    if (!dbConnected) {
      return res.status(503).json({
        status: 'not_ready',
        db: 'disconnected',
      });
    }
    return res.status(200).json({
      status: 'ready',
      db: 'connected',
    });
  });

  app.get('/test', (_req, res) => {
    res.send('Server is working');
  });

  app.use('/api/products', productRoutes);
  app.use('/api/categories', categoryRoutes);
  app.use('/api/orders', ordersRoutes);
  app.use('/api/auth', authRoutes);
  app.use('/api/payments/card', cardPaymentRoutes);
  app.use('/api/payments', mpesaRoutes);
  app.use('/api/hero', heroRoutes);
  app.use('/api/showcase', showcaseRoutes);
  app.use('/api/profile', profileRoutes);
  app.use('/api/wishlist', wishlistRoutes);
  app.use('/api/reviews', reviewRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/uploads', uploadRoutes);
  app.use('/api/shipping', shippingRoutes);
  app.use('/api/coupons', couponRoutes);
  app.use('/api/rma', rmaRoutes);
  app.use('/api/stock-alerts', stockAlertRoutes);
  app.use('/api/ops', opsRoutes);
  app.use(seoRoutes);

  // Return clean JSON 404 for unknown API paths
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API route not found' });
  });

  // Serve legacy local product images when referenced by older catalog records
  const uploadsDir = path.join(process.cwd(), 'uploads');
  if (fs.existsSync(uploadsDir)) {
    app.use('/uploads', express.static(uploadsDir));
  }

  // Serve frontend static assets when a build is present.
  // We prefer a top-level `build/` directory, fallback to `client/build/`.
  const possibleBuildDirs = [
    path.join(process.cwd(), 'build'),
    path.join(process.cwd(), 'client', 'build'),
  ];
  const staticDir =
    options.staticDir || possibleBuildDirs.find((d) => fs.existsSync(d));
  if (staticDir) {
    app.use(express.static(staticDir));

    // Inject dynamic OpenGraph & JSON-LD Product structured data for rich WhatsApp/social/Google previews
    app.get('/product/:id', async (req, res) => {
      const indexPath = path.join(staticDir, 'index.html');
      try {
        if (mongoose.isValidObjectId(req.params.id)) {
          const query = Product.findById(req.params.id);
          const product = query && typeof query.lean === 'function' ? await query.lean() : await query;
          if (product && fs.existsSync(indexPath)) {
            const rawHtml = fs.readFileSync(indexPath, 'utf8');
            const injected = injectProductSeoIntoHtml(rawHtml, product, resolveBaseUrl(req));
            res.setHeader('Cache-Control', 'public, max-age=300');
            return res.type('html').send(injected);
          }
        }
      } catch (err) {
        logger.warn({ err: err.message, productId: req.params.id }, 'SEO product injection failed; serving default SPA shell');
      }
      return res.sendFile(indexPath);
    });

    // SPA fallback: serve index.html for non-API routes so client-side routing works
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) return next();
      res.sendFile(path.join(staticDir, 'index.html'));
    });
  }

  // Centralized error handler (never leak internal stack traces)
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, _next) => {
    if (err?.type === 'entity.too.large') {
      return res.status(413).json({ error: 'Request payload too large', requestId: req.requestId });
    }
    if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
      return res.status(400).json({ error: 'Invalid JSON payload', requestId: req.requestId });
    }
    const status = err?.status || err?.statusCode || 500;
    if (status >= 500) {
      logger.error({ err, requestId: req.requestId }, 'Unhandled server error');
      captureException(err, {
        requestId: req.requestId,
        path: req.path,
        method: req.method,
        statusCode: status,
        source: 'express',
      }).catch(() => undefined);
    }
    return res.status(status).json({
      error: status >= 500 ? 'Internal server error' : err.message || 'Request failed',
      requestId: req.requestId,
    });
  });

  return app;
};

export const app = createApp();

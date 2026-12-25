import express from 'express';
import mongoose from 'mongoose';
import { rateLimit } from 'express-rate-limit';

import { requireAuth, requireRole } from '../middleware/auth.js';
import { auditLog } from '../middleware/audit.js';
import { captureException, isErrorTrackerConfigured } from '../utils/errorTracker.js';
import { getCacheBackendName } from '../utils/cache.js';
import { releaseExpiredReservations } from '../utils/reservationSweeper.js';
import { logger } from '../utils/logger.js';

const router = express.Router();

const metricsState = {
  startedAt: new Date().toISOString(),
  totalRequests: 0,
  totalLatencyMs: 0,
  statusBuckets: { '2xx': 0, '3xx': 0, '4xx': 0, '5xx': 0 },
};

export const recordRequestMetric = (statusCode, durationMs) => {
  metricsState.totalRequests += 1;
  metricsState.totalLatencyMs += Math.max(0, Number(durationMs || 0));
  if (statusCode >= 500) metricsState.statusBuckets['5xx'] += 1;
  else if (statusCode >= 400) metricsState.statusBuckets['4xx'] += 1;
  else if (statusCode >= 300) metricsState.statusBuckets['3xx'] += 1;
  else metricsState.statusBuckets['2xx'] += 1;
};

const clientErrorLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
});

// POST /api/ops/client-error - Receives anonymized React ErrorBoundary crash reports
router.post('/client-error', clientErrorLimiter, async (req, res) => {
  const { message, stack, route } = req.body || {};
  const cleanMessage = String(message || '').trim().slice(0, 300);
  if (!cleanMessage) {
    return res.status(400).json({ error: 'Error message is required.' });
  }

  const clientErr = new Error(cleanMessage);
  clientErr.name = 'ClientRenderError';
  if (stack) clientErr.stack = String(stack).slice(0, 2000);

  logger.error(
    { requestId: req.requestId, route: String(route || '').slice(0, 200), message: cleanMessage },
    'Client-side UI error reported'
  );

  await captureException(clientErr, {
    requestId: req.requestId,
    source: 'client',
    path: String(route || '').slice(0, 200),
    statusCode: 500,
  }).catch(() => undefined);

  return res.status(202).json({ received: true });
});

// GET /api/ops/metrics - Admin runtime & reliability telemetry
router.get('/metrics', requireAuth, requireRole('admin'), (_req, res) => {
  const mem = process.memoryUsage();
  const avgLatencyMs =
    metricsState.totalRequests > 0
      ? Number((metricsState.totalLatencyMs / metricsState.totalRequests).toFixed(2))
      : 0;

  return res.json({
    uptimeSeconds: Math.round(process.uptime()),
    startedAt: metricsState.startedAt,
    requests: {
      total: metricsState.totalRequests,
      avgLatencyMs,
      statusBuckets: { ...metricsState.statusBuckets },
    },
    memoryMb: {
      rss: Math.round(mem.rss / 1024 / 1024),
      heapUsed: Math.round(mem.heapUsed / 1024 / 1024),
      heapTotal: Math.round(mem.heapTotal / 1024 / 1024),
    },
    dependencies: {
      mongodbReadyState: mongoose.connection.readyState,
      cacheBackend: getCacheBackendName(),
      errorTrackerConfigured: isErrorTrackerConfigured(),
    },
  });
});

// POST /api/ops/sweep-reservations - Admin/cron trigger to release expired unpaid M-Pesa stock holds
router.post('/sweep-reservations', requireAuth, requireRole('admin'), auditLog(), async (_req, res) => {
  try {
    const result = await releaseExpiredReservations();
    return res.json({ message: 'Reservation sweep completed', ...result });
  } catch (err) {
    logger.error({ err }, 'Manual reservation sweep failed');
    return res.status(500).json({ error: 'Reservation sweep failed' });
  }
});

export default router;

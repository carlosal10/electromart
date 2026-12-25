import mongoose from 'mongoose';

import { app } from './app.js';
import { env } from './config/env.js';
import { logger } from './utils/logger.js';
import { captureException } from './utils/errorTracker.js';
import { releaseExpiredReservations } from './utils/reservationSweeper.js';

let httpServer = null;
let sweeperTimer = null;
let shuttingDown = false;

export const gracefulShutdown = async (signal) => {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'Graceful shutdown initiated');

  if (sweeperTimer) {
    clearInterval(sweeperTimer);
    sweeperTimer = null;
  }

  const forceExitTimer = setTimeout(() => {
    logger.error('Graceful shutdown timed out; forcing exit');
    process.exit(1);
  }, 10000);
  forceExitTimer.unref();

  try {
    if (httpServer) {
      await new Promise((resolve) => httpServer.close(resolve));
      httpServer = null;
    }
    if (mongoose.connection.readyState !== 0) {
      await mongoose.connection.close(false);
    }
    clearTimeout(forceExitTimer);
    logger.info('Graceful shutdown completed');
    process.exit(0);
  } catch (err) {
    logger.error({ err }, 'Error during graceful shutdown');
    process.exit(1);
  }
};

export const startServer = async () => {
  try {
    await mongoose.connect(env.MONGO_URI);
    logger.info('Connected to MongoDB Atlas');

    httpServer = app.listen(env.PORT, () => {
      logger.info({ port: env.PORT }, 'Server running');
    });

    const sweepIntervalMs = Number(process.env.RESERVATION_SWEEP_INTERVAL_MS || 5 * 60 * 1000);
    if (sweepIntervalMs > 0) {
      sweeperTimer = setInterval(() => {
        releaseExpiredReservations().catch((err) => {
          logger.warn({ err: err.message }, 'Scheduled reservation sweep failed');
        });
      }, sweepIntervalMs);
      sweeperTimer.unref();
    }

    process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
    process.on('SIGINT', () => gracefulShutdown('SIGINT'));
    process.on('unhandledRejection', (reason) => {
      logger.error({ err: reason }, 'Unhandled promise rejection');
      captureException(reason, { source: 'unhandledRejection' }).catch(() => undefined);
    });
    process.on('uncaughtException', (err) => {
      logger.fatal({ err }, 'Uncaught exception');
      captureException(err, { source: 'uncaughtException' })
        .catch(() => undefined)
        .finally(() => gracefulShutdown('uncaughtException'));
    });

    return httpServer;
  } catch (error) {
    logger.error({ error }, 'MongoDB connection error');
    await captureException(error, { source: 'startup' }).catch(() => undefined);
    if (env.NODE_ENV !== 'test') {
      process.exit(1);
    }
    return null;
  }
};

if (env.NODE_ENV !== 'test') {
  startServer();
}

import axios from 'axios';
import crypto from 'crypto';
import { logger } from './logger.js';

export const parseSentryDsn = (dsn) => {
  if (!dsn || typeof dsn !== 'string') return null;
  try {
    const parsed = new URL(dsn.trim());
    const publicKey = parsed.username;
    const pathParts = parsed.pathname.replace(/^\/+|\/+$/g, '').split('/');
    const projectId = pathParts.pop();
    if (!publicKey || !projectId) return null;
    const basePath = pathParts.length > 0 ? `/${pathParts.join('/')}` : '';
    const storeUrl = `${parsed.protocol}//${parsed.host}${basePath}/api/${projectId}/store/`;
    return { publicKey, projectId, storeUrl };
  } catch {
    return null;
  }
};

export const isErrorTrackerConfigured = () =>
  Boolean(parseSentryDsn(process.env.SENTRY_DSN) || process.env.ALERT_WEBHOOK_URL);

/**
 * Reports unhandled server or client errors to Sentry (if SENTRY_DSN is set)
 * and/or an incident webhook (if ALERT_WEBHOOK_URL is set). Never throws.
 */
export const captureException = async (error, context = {}) => {
  const errObj = error instanceof Error ? error : new Error(String(error || 'Unknown error'));
  const eventId = crypto.randomBytes(16).toString('hex');
  const environment = process.env.SENTRY_ENVIRONMENT || process.env.NODE_ENV || 'development';
  const release = process.env.SENTRY_RELEASE || 'electromart@1.0.0';

  const sentry = parseSentryDsn(process.env.SENTRY_DSN);
  const webhookUrl = process.env.ALERT_WEBHOOK_URL;

  const dispatches = [];

  if (sentry) {
    const payload = {
      event_id: eventId,
      timestamp: Math.floor(Date.now() / 1000),
      platform: 'node',
      level: context.level || 'error',
      environment,
      release,
      message: errObj.message,
      exception: {
        values: [
          {
            type: errObj.name || 'Error',
            value: errObj.message,
          },
        ],
      },
      tags: {
        requestId: context.requestId || 'none',
        source: context.source || 'server',
      },
      extra: {
        path: context.path,
        method: context.method,
        statusCode: context.statusCode,
        stack: errObj.stack,
      },
    };

    dispatches.push(
      axios
        .post(sentry.storeUrl, payload, {
          headers: {
            'Content-Type': 'application/json',
            'X-Sentry-Auth': `Sentry sentry_version=7, sentry_client=electromart/1.0, sentry_key=${sentry.publicKey}`,
          },
          timeout: 3000,
        })
        .then(() => ({ target: 'sentry', delivered: true, eventId }))
        .catch((sendErr) => {
          logger.warn({ err: sendErr.message }, 'Sentry dispatch failed');
          return { target: 'sentry', delivered: false, eventId };
        })
    );
  }

  if (webhookUrl) {
    dispatches.push(
      axios
        .post(
          webhookUrl,
          {
            text: `[Electromart ${environment.toUpperCase()}] ${errObj.name}: ${errObj.message} (req: ${context.requestId || 'n/a'}, path: ${context.path || 'n/a'})`,
          },
          { timeout: 3000 }
        )
        .then(() => ({ target: 'webhook', delivered: true, eventId }))
        .catch((sendErr) => {
          logger.warn({ err: sendErr.message }, 'Alert webhook dispatch failed');
          return { target: 'webhook', delivered: false, eventId };
        })
    );
  }

  if (dispatches.length === 0) {
    return [{ target: 'log', delivered: false, eventId }];
  }

  return Promise.all(dispatches);
};

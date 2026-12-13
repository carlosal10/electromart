import AuditLog from '../models/AuditLog.js';

const redactPayload = (body) => {
  if (!body || typeof body !== 'object') return undefined;
  const copy = { ...body };
  for (const key of ['password', 'token', 'jwt', 'passkey', 'secret']) {
    if (key in copy) copy[key] = '[REDACTED]';
  }
  return copy;
};

export const auditLog = () => (req, res, next) => {
  const start = Date.now();
  const end = res.end;
  res.end = function (...args) {
    try {
      const durationMs = Date.now() - start;
      const actor = req.user || req.auth || {};
      const entry = new AuditLog({
        userId: actor.id || null,
        role: actor.role || null,
        method: req.method,
        path: req.originalUrl,
        statusCode: res.statusCode,
        durationMs,
        ip: req.headers['x-forwarded-for'] || req.socket?.remoteAddress,
        userAgent: req.headers['user-agent'],
        payload: req.method !== 'GET' ? redactPayload(req.body) : undefined,
      });
      entry.save().catch(() => undefined);
    } catch (error) {
      void error;
    }
    return end.apply(this, args);
  };
  next();
};

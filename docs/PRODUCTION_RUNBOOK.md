# Electromart Kenya — Production Deployment & Operations Runbook

## 1. Pre-Deployment Verification Checklist
Before promoting any commit to production:
1. Run full local/CI verification:
   ```bash
   npm run verify
   npm run audit:client
   ```
2. Confirm GitHub Actions workflows (`CI` and `Deploy React App to GitHub Pages`) are green on `main`.
3. Confirm all required environment variables from [`.env.example`](../.env.example) are configured in your hosting dashboard (Render / Fly.io / Railway / Docker):
   - **Core:** `NODE_ENV=production`, `PORT`, `PUBLIC_SITE_URL`, `MONGO_URI`, `JWT_SECRET` (≥ 32 random chars), `CORS_ORIGINS` (strict JSON array of production origins).
   - **Media:** `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` (signed uploads only — no unsigned presets).
   - **M-Pesa Daraja:** `MPESA_ENV=production`, `MPESA_SHORTCODE`, `MPESA_PASSKEY`, `MPESA_CONSUMER_KEY`, `MPESA_CONSUMER_SECRET`, `MPESA_CALLBACK_URL`, `MPESA_CALLBACK_SECRET`.
   - **Notifications (optional):** `RESEND_API_KEY`, `NOTIFICATION_FROM_EMAIL`, `AT_ENV=production`, `AT_USERNAME`, `AT_API_KEY`, `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`.
   - **Observability & Scale (optional):** `SENTRY_DSN`, `SENTRY_ENVIRONMENT=production`, `ALERT_WEBHOOK_URL`, `REDIS_REST_URL`, `REDIS_REST_TOKEN`, `RESERVATION_SWEEP_INTERVAL_MS=300000`.

## 2. Database & First Admin Setup
1. Provision a MongoDB Atlas M10+ cluster (or M0/M2 for staging) with daily automated snapshots and IP allowlist / VPC peering.
2. Create the initial admin account via `/signup`, then promote via CLI:
   ```bash
   node scripts/promote-admin.js admin@electromart.co.ke
   ```
3. Verify schema indexes (`Product`, `Order`, `PaymentTransaction`, `Review`, `Coupon`, `RmaClaim`, `StockAlert`, `AuditLog`) are created on startup.

## 3. M-Pesa Daraja Sandbox → Production Cutover
1. Switch `MPESA_ENV=production` and load live Safaricom Consumer Key, Consumer Secret, Business Shortcode, and Lipa Na M-Pesa Online Passkey.
2. Append your shared secret to the callback URL configured with Safaricom or pass it via query string (`https://api.yourdomain.com/api/payments/callback?secret=<MPESA_CALLBACK_SECRET>`).
3. Perform a KES 1 live STK Push smoke test:
   - Confirm order status transitions `pending → payment_requested → paid`.
   - Confirm `mpesaReceiptNumber` is saved and appears on `/receipt/:orderId`.
   - Confirm duplicate Safaricom callbacks return `200` idempotently without double-processing.
   - Test `POST /api/payments/query/:orderId` manual reconciliation if a callback is delayed.

## 4. Health Probes, Telemetry & Scheduled Jobs
- **Liveness probe:** `GET /health` → `200 { status: "ok", uptimeSeconds, timestamp }`
- **Readiness probe:** `GET /ready` → `200 { status: "ready", db: "connected" }` (`503` if MongoDB is disconnected)
- **Runtime Metrics (Admin):** `GET /api/ops/metrics` → returns request counts, status buckets (`2xx/3xx/4xx/5xx`), average latency, RSS/heap memory, MongoDB state, cache backend (`redis-rest` vs `memory`), and error tracker status.
- **Abandoned Reservation Sweeper:** Runs automatically every 5 minutes (`RESERVATION_SWEEP_INTERVAL_MS`) inside `server.js`, and can also be triggered on demand or via external cron via `POST /api/ops/sweep-reservations` (Admin JWT).
- **Graceful Shutdown:** Sending `SIGTERM` or `SIGINT` stops new HTTP traffic, drains in-flight requests, closes MongoDB cleanly, and exits within 10 seconds.

## 5. Incident Response Playbooks

### P1: M-Pesa Payments Stuck in `payment_requested`
1. Check `GET /api/ops/metrics` and Pino logs for Daraja token/callback errors (`x-request-id` correlation).
2. Verify `MPESA_CALLBACK_URL` is reachable over HTTPS and `MPESA_CALLBACK_SECRET` matches.
3. Have customer click **Check Payment Status** (calls `POST /api/payments/query/:orderId`) or run admin reconciliation from `/admin/orders`.
4. If abandoned reservations are locking stock, trigger `POST /api/ops/sweep-reservations`.

### P1: Elevated 5xx Errors or Frontend Render Crash
1. Inspect Sentry (`SENTRY_DSN`) or `ALERT_WEBHOOK_URL` alerts for `requestId` and stack trace.
2. Frontend render errors are caught by `ErrorBoundary` and reported to `POST /api/ops/client-error`.
3. Roll back to the previous verified commit on `main` if a deployment regression is confirmed.

### P2: Admin Account Compromise or Token Revocation
1. Demote compromised user via `/admin/users` (`PATCH /api/admin/users/:id/role`) or rotate `JWT_SECRET` for global session invalidation.
2. Trigger user logout (`POST /api/auth/logout`) or password reset (`POST /api/auth/reset-password`) to bump `tokenVersion` and immediately invalidate active JWTs.
3. Inspect `AuditLog` collection for every mutating admin action (`method`, `path`, `actor`, `statusCode`, redacted body).

# Production Deployment, Monitoring & Rollback Runbook (Release 7)

## 1. Environment Configuration & Secret Hygiene

Keep all secrets strictly server-side (`server/index.ts`). **Never** prefix signing secrets or billing keys with `VITE_`:

| Variable                 | Required      | Default                 | Purpose                                                                              |
| ------------------------ | ------------- | ----------------------- | ------------------------------------------------------------------------------------ |
| `PORT`                   | No            | `4175`                  | HTTP API listening port                                                              |
| `API_TOKEN_SECRET`       | Yes (Prod)    | Ephemeral dev key       | HMAC-SHA256 bearer session token key (32+ random bytes)                              |
| `BILLING_WEBHOOK_SECRET` | Yes (Billing) | Disabled                | HMAC-SHA256 webhook verification secret (`X-Billing-Signature` / `Stripe-Signature`) |
| `PUBLIC_APP_URL`         | Yes (Prod)    | `http://localhost:5173` | Storefront widget iframe host origin                                                 |
| `CORS_ALLOWED_ORIGIN`    | Yes (Prod)    | `*`                     | Merchant Dashboard SPA origin                                                        |
| `OBJECT_STORAGE_DIR`     | No            | `.local-object-storage` | Disk/object storage root for GLBs & studio photos                                    |
| `USAGE_RETENTION_DAYS`   | No            | `30`                    | Maximum retention window for `usage_events`                                          |

## 2. Database Migrations (Ordered)

Apply schema migrations sequentially before rolling out backend releases:

1. `server/migrations/0001_release3_schema.sql` — Multi-tenant core tables + Row Level Security.
2. `server/migrations/0002_release4_integrations.sql` — Storefront `integrations` + expanded `usage_events`.
3. `server/migrations/0003_release5_ai_generation.sql` — `product_photos`, `asset_generation_jobs`, and AI provenance columns.
4. `server/migrations/0004_release7_production.sql` — `subscriptions`, `billing_webhook_events`, `error_events`, and retention index.

Always capture a verified `pg_dump --format=custom` snapshot before running any production migration (see [database.md](database.md)).

## 3. Staged Rollout & Health Checks

1. Run pre-release quality gates (`npm run format:check && npm run lint && npm run typecheck && npm run assets:audit && npm test && npm run build`).
2. Deploy backend canary instance and probe `GET /api/health`:
   - Expected HTTP `200` with `{ "ok": true, "status": "healthy" }`.
3. Verify authenticated operational telemetry via `GET /api/ops/metrics` (latency, error count, entitlement counters).
4. Roll out static CDN build (`dist/`) and `public/ar-widget.js` with immutable cache headers on hashed `/assets/*` bundles and short TTL (`max-age=60`) on `ar-widget.js`.

## 4. Rollback Procedures

- **Widget Rollback:** Re-point storefront CDN alias (`ar-widget.js`) to the previous versioned release (`ar-widget.v1.js`). Storefront markup `<div id="jewelry-ar-widget">` remains unchanged.
- **Asset Rollback:** In **Merchant Portal** or via `POST /api/products/:id/map-asset`, switch `activeAssetId` back to an earlier approved `AssetRecord` version immediately without re-uploading GLBs.
- **Backend Rollback:** Route traffic back to the prior container tag. All schema migrations (`0001`–`0004`) are additive and backward-compatible across N-1 minor versions.

## 5. Security, Rate Limits & Retention

- Sliding-window rate limiting enforces per-IP caps (`auth: 30/min`, `aiGeneration: 15/min`, `publicApi: 180/min`, `generalApi: 240/min`) and returns `429 RATE_LIMIT_EXCEEDED` with `Retry-After`.
- Usage event retention cleanup (`POST /api/privacy/purge-expired` or scheduled worker calling `purgeExpiredUsageEvents(retentionDays)`) purges stale telemetry beyond `USAGE_RETENTION_DAYS`.
- Merchant account erasure (`DELETE /api/merchant/account`) deletes database tenant records and purges all stored `.glb` models and studio photos from object storage.

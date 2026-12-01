# Database Migrations, Security & Backup Procedures (Release 3)

## 1. Schema Overview

The multi-tenant SaaS schema lives in [0001_release3_schema.sql](../server/migrations/0001_release3_schema.sql) and implements:

- `merchants`: Top-level tenant organizations (`plan_id`, `status`).
- `merchant_users`: Salted `scrypt` credential accounts scoped to a `merchant_id` (`owner`, `editor`, `viewer`).
- `products`: Product catalog entries per merchant (`draft`, `processing`, `published`, `archived`) with an `active_asset_id`.
- `assets`: Versioned `.glb` binaries stored by scoped `storage_key` (`<= 15 MB`) and validated metadata `JSONB`.
- `usage_events`: Privacy-safe interaction metering (`tryon_open`, `camera_start`, `snapshot_saved`, `viewer_3d_open`) — never video frames or biometrics.
- `audit_logs`: Immutable record of account registration, login, product status transitions, asset uploads, and mappings.

## 2. Tenant Isolation & Row Level Security (RLS)

All tables enable PostgreSQL Row Level Security. Authenticated API transactions must bind the verified session tenant before running queries:

```sql
BEGIN;
SET LOCAL app.current_merchant_id = '<authenticated-merchant-uuid>';
-- Subsequent SELECT/INSERT/UPDATE/DELETE statements are restricted to this tenant
COMMIT;
```

- Never trust `merchantId`, `planId`, or `role` supplied by request bodies or query parameters; always derive tenant context from the server-verified token.
- Public shopper try-on endpoints may only read `products` where `status = 'published'` and their mapped `approved` asset.

## 3. Running Migrations

Set `DATABASE_URL` in server-side environment variables only (never prefix with `VITE_` and never commit `.env` secrets):

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f server/migrations/0001_release3_schema.sql
```

Always test new schema migrations against a staging snapshot before applying to production, and never run destructive `DROP` or `TRUNCATE` statements without an explicit verified backup.

## 4. Backup & Restore Procedures

- **Automated daily snapshot (custom binary dump):**

```bash
pg_dump "$DATABASE_URL" --format=custom --no-owner --no-privileges -f "backup_$(date +%Y%m%d).dump"
```

- **Point-in-time / full restore into a clean target database:**

```bash
pg_restore --clean --if-exists --no-owner --no-privileges --dbname="$TARGET_DATABASE_URL" backup_YYYYMMDD.dump
```

- Keep object storage (`.glb` binaries) versioned and lifecycle-protected separately so database restores match historical `storage_key` versions cleanly.

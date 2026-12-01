-- Release 3: Multi-Tenant Merchant Dashboard & SaaS Backend Schema (PostgreSQL 15+)
-- Enforces strict tenant isolation via Row Level Security (RLS).

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS merchants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 120),
  owner_user_id UUID NOT NULL,
  plan_id TEXT NOT NULL DEFAULT 'free' CHECK (plan_id IN ('free', 'starter', 'growth', 'scale')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS merchant_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id UUID NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'owner' CHECK (role IN ('owner', 'editor', 'viewer')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id UUID NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 160),
  sku TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('ring', 'earring', 'bracelet', 'necklace', 'watch', 'watch-set')),
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'processing', 'published', 'archived')),
  active_asset_id UUID NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (merchant_id, sku)
);

CREATE TABLE IF NOT EXISTS assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id UUID NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  storage_key TEXT NOT NULL,
  byte_length INTEGER NOT NULL CHECK (byte_length > 0 AND byte_length <= 15728640),
  format TEXT NOT NULL DEFAULT 'glb' CHECK (format IN ('glb')),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'approved' CHECK (status IN ('draft', 'processing', 'approved', 'archived')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (product_id, version)
);

CREATE TABLE IF NOT EXISTS usage_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id UUID NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL CHECK (event_type IN ('tryon_open', 'camera_start', 'snapshot_saved', 'viewer_3d_open')),
  session_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id UUID NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
  actor_user_id UUID NOT NULL,
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_products_merchant_status ON products(merchant_id, status);
CREATE INDEX IF NOT EXISTS idx_assets_merchant_product ON assets(merchant_id, product_id);
CREATE INDEX IF NOT EXISTS idx_usage_events_merchant_created ON usage_events(merchant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_merchant_created ON audit_logs(merchant_id, created_at DESC);

-- Enable strict Row Level Security on every multi-tenant table
ALTER TABLE merchants ENABLE ROW LEVEL SECURITY;
ALTER TABLE merchant_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE usage_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

-- Session variable set by API middleware per authenticated transaction: SET LOCAL app.current_merchant_id = '<uuid>';
CREATE POLICY tenant_isolation_merchants ON merchants
  USING (id = NULLIF(current_setting('app.current_merchant_id', true), '')::uuid);

CREATE POLICY tenant_isolation_merchant_users ON merchant_users
  USING (merchant_id = NULLIF(current_setting('app.current_merchant_id', true), '')::uuid);

CREATE POLICY tenant_isolation_products ON products
  USING (merchant_id = NULLIF(current_setting('app.current_merchant_id', true), '')::uuid);

CREATE POLICY tenant_isolation_assets ON assets
  USING (merchant_id = NULLIF(current_setting('app.current_merchant_id', true), '')::uuid);

CREATE POLICY tenant_isolation_usage_events ON usage_events
  USING (merchant_id = NULLIF(current_setting('app.current_merchant_id', true), '')::uuid);

CREATE POLICY tenant_isolation_audit_logs ON audit_logs
  USING (merchant_id = NULLIF(current_setting('app.current_merchant_id', true), '')::uuid);

-- Public read-only access ONLY exposes published products (never drafts, archived items, or private PII)
CREATE POLICY public_read_published_products ON products
  FOR SELECT
  USING (status = 'published');

-- Release 4: Embeddable Storefront Widget & Commerce Integrations (PostgreSQL 15+)
-- Adds storefront integration origins with RLS tenant isolation and expands metered widget events.

CREATE TABLE IF NOT EXISTS integrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id UUID NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
  platform TEXT NOT NULL CHECK (platform IN ('shopify', 'woocommerce', 'custom_html')),
  allowed_origin TEXT NOT NULL CHECK (allowed_origin ~ '^https?://[a-zA-Z0-9.-]+(:[0-9]+)?$'),
  label TEXT NOT NULL DEFAULT '',
  display_mode TEXT NOT NULL DEFAULT 'modal' CHECK (display_mode IN ('modal', 'inline')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (merchant_id, allowed_origin)
);

CREATE INDEX IF NOT EXISTS idx_integrations_merchant_status
  ON integrations(merchant_id, status);

ALTER TABLE integrations ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation_integrations ON integrations
  USING (merchant_id = NULLIF(current_setting('app.current_merchant_id', true), '')::uuid);

ALTER TABLE usage_events
  DROP CONSTRAINT IF EXISTS usage_events_event_type_check;

ALTER TABLE usage_events
  ADD CONSTRAINT usage_events_event_type_check
  CHECK (
    event_type IN (
      'tryon_open',
      'widget_open',
      'camera_start',
      'tryon_session',
      'snapshot_saved',
      'viewer_3d_open'
    )
  );

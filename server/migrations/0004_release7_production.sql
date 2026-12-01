-- Release 7: Production Hardening, Subscriptions, Entitlements, Monitoring & Retention (PostgreSQL 15+)

CREATE TABLE IF NOT EXISTS subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id UUID NOT NULL UNIQUE REFERENCES merchants(id) ON DELETE CASCADE,
  plan_id TEXT NOT NULL CHECK (plan_id IN ('free', 'starter', 'growth', 'scale')),
  billing_status TEXT NOT NULL DEFAULT 'active' CHECK (billing_status IN ('active', 'past_due', 'canceled', 'trialing')),
  external_customer_id TEXT NULL,
  external_subscription_id TEXT NULL,
  current_period_end TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '30 days'),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS billing_webhook_events (
  event_id TEXT PRIMARY KEY,
  provider TEXT NOT NULL DEFAULT 'hmac_webhook',
  event_type TEXT NOT NULL,
  merchant_id UUID NULL REFERENCES merchants(id) ON DELETE SET NULL,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS error_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id UUID NULL REFERENCES merchants(id) ON DELETE SET NULL,
  route TEXT NOT NULL,
  status_code INTEGER NOT NULL,
  error_code TEXT NOT NULL,
  message TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_usage_events_created_retention
  ON usage_events(created_at);

CREATE INDEX IF NOT EXISTS idx_error_events_created
  ON error_events(created_at DESC);

ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation_subscriptions ON subscriptions
  USING (merchant_id = NULLIF(current_setting('app.current_merchant_id', true), '')::uuid);

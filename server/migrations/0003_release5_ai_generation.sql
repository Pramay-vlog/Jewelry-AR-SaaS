-- Release 5: AI-Assisted 3D Asset Generation & Human Review Pipeline (PostgreSQL 15+)
-- Tracks uploaded reference photos, quality/angle checks, generation queue jobs, costs, and draft-to-approved provenance.

CREATE TABLE IF NOT EXISTS product_photos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id UUID NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  filename TEXT NOT NULL,
  mime_type TEXT NOT NULL CHECK (mime_type IN ('image/png', 'image/jpeg', 'image/webp')),
  storage_key TEXT NOT NULL,
  byte_length INTEGER NOT NULL CHECK (byte_length > 0 AND byte_length <= 15728640),
  width_px INTEGER NOT NULL CHECK (width_px >= 64),
  height_px INTEGER NOT NULL CHECK (height_px >= 64),
  angle_tag TEXT NOT NULL CHECK (angle_tag IN ('front', 'side', 'back', 'top', 'detail')),
  quality_score INTEGER NOT NULL CHECK (quality_score BETWEEN 0 AND 100),
  warnings JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS asset_generation_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id UUID NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (provider IN ('local_draft', 'tripo_api', 'meshy_api', 'external_webhook')),
  status TEXT NOT NULL CHECK (status IN ('queued', 'processing', 'awaiting_review', 'approved', 'rejected', 'failed')),
  source_photo_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  estimated_cost_cents INTEGER NOT NULL DEFAULT 0 CHECK (estimated_cost_cents >= 0),
  actual_cost_cents INTEGER NOT NULL DEFAULT 0 CHECK (actual_cost_cents >= 0),
  cleanup_applied BOOLEAN NOT NULL DEFAULT false,
  result_asset_id UUID NULL REFERENCES assets(id) ON DELETE SET NULL,
  review_notes TEXT NOT NULL DEFAULT '',
  error_message TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE assets
  ADD COLUMN IF NOT EXISTS source_type TEXT NOT NULL DEFAULT 'manual_upload'
    CHECK (source_type IN ('manual_upload', 'ai_generated')),
  ADD COLUMN IF NOT EXISTS provider TEXT NULL,
  ADD COLUMN IF NOT EXISTS generation_cost_cents INTEGER NOT NULL DEFAULT 0
    CHECK (generation_cost_cents >= 0),
  ADD COLUMN IF NOT EXISTS source_photo_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS generation_job_id UUID NULL REFERENCES asset_generation_jobs(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_product_photos_merchant_product
  ON product_photos(merchant_id, product_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_generation_jobs_merchant_product
  ON asset_generation_jobs(merchant_id, product_id, created_at DESC);

ALTER TABLE product_photos ENABLE ROW LEVEL SECURITY;
ALTER TABLE asset_generation_jobs ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation_product_photos ON product_photos
  USING (merchant_id = NULLIF(current_setting('app.current_merchant_id', true), '')::uuid);

CREATE POLICY tenant_isolation_generation_jobs ON asset_generation_jobs
  USING (merchant_id = NULLIF(current_setting('app.current_merchant_id', true), '')::uuid);

import type { GenerationProviderId } from './aiAssetWorker.ts';
import type { PlanEntitlements } from './entitlements.ts';
import type { PhotoAngleTag, ProductPhotoMimeType } from './photoInspector.ts';

export type MerchantRole = 'owner' | 'editor' | 'viewer';

export type MerchantPlanId = 'free' | 'starter' | 'growth' | 'scale';

export type ProductStatus = 'draft' | 'processing' | 'published' | 'archived';

export type AssetStatus = 'draft' | 'processing' | 'approved' | 'archived';

export type GenerationJobStatus =
  'queued' | 'processing' | 'awaiting_review' | 'approved' | 'rejected' | 'failed';

export type ProductCategory = 'ring' | 'earring' | 'bracelet' | 'necklace' | 'watch' | 'watch-set';

export type IntegrationPlatform = 'shopify' | 'woocommerce' | 'custom_html';

export type IntegrationStatus = 'active' | 'disabled';

export type WidgetDisplayMode = 'modal' | 'inline';

export type UsageEventType =
  | 'tryon_open'
  | 'widget_open'
  | 'camera_start'
  | 'tryon_session'
  | 'snapshot_saved'
  | 'viewer_3d_open';

export interface MerchantRecord {
  id: string;
  name: string;
  ownerUserId: string;
  planId: MerchantPlanId;
  status: 'active' | 'suspended';
  createdAt: string;
}

export interface MerchantUserRecord {
  id: string;
  merchantId: string;
  email: string;
  passwordHash: string;
  role: MerchantRole;
  createdAt: string;
}

export interface ProductRecord {
  id: string;
  merchantId: string;
  name: string;
  sku: string;
  category: ProductCategory;
  description: string;
  status: ProductStatus;
  activeAssetId: string | null;
  tryOnUrl: string;
  createdAt: string;
  updatedAt: string;
}

export interface AssetRecord {
  id: string;
  merchantId: string;
  productId: string;
  filename: string;
  storageKey: string;
  byteLength: number;
  format: 'glb';
  version: number;
  status: AssetStatus;
  sourceType?: 'manual_upload' | 'ai_generated';
  provider?: GenerationProviderId;
  generationCostCents?: number;
  sourcePhotoIds?: string[];
  generationJobId?: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface ProductPhotoRecord {
  id: string;
  merchantId: string;
  productId: string;
  filename: string;
  mimeType: ProductPhotoMimeType;
  storageKey: string;
  byteLength: number;
  width: number;
  height: number;
  angleTag: PhotoAngleTag;
  qualityScore: number;
  warnings: string[];
  createdAt: string;
}

export interface AssetGenerationJobRecord {
  id: string;
  merchantId: string;
  productId: string;
  provider: GenerationProviderId;
  status: GenerationJobStatus;
  sourcePhotoIds: string[];
  estimatedCostCents: number;
  actualCostCents: number;
  cleanupApplied: boolean;
  blenderCleanupCommand: string | null;
  warnings: string[];
  resultAssetId: string | null;
  reviewNotes: string;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface UsageEventRecord {
  id: string;
  merchantId: string;
  productId: string;
  eventType: UsageEventType;
  sessionId: string;
  createdAt: string;
}

export interface IntegrationRecord {
  id: string;
  merchantId: string;
  platform: IntegrationPlatform;
  allowedOrigin: string;
  label: string;
  displayMode: WidgetDisplayMode;
  status: IntegrationStatus;
  createdAt: string;
  updatedAt: string;
}

export type BillingStatus = 'active' | 'past_due' | 'canceled' | 'trialing';

export interface SubscriptionRecord {
  merchantId: string;
  planId: MerchantPlanId;
  billingStatus: BillingStatus;
  updatedAt: string;
}

export interface MerchantEntitlementSummary {
  merchantId: string;
  plan: PlanEntitlements;
  billingStatus: BillingStatus;
  usage: {
    productsUsed: number;
    aiJobsThisMonth: number;
    integrationsUsed: number;
    widgetEventsThisMonth: number;
  };
  retentionDays: number;
}

export interface AuditLogRecord {
  id: string;
  merchantId: string;
  actorUserId: string;
  action: string;
  resourceType:
    | 'merchant'
    | 'product'
    | 'asset'
    | 'integration'
    | 'photo'
    | 'generation_job'
    | 'billing'
    | 'privacy'
    | 'session';
  resourceId: string;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface ApiSession {
  userId: string;
  merchantId: string;
  email: string;
  role: MerchantRole;
  issuedAtSec: number;
  expiresAtSec: number;
}

export interface AuthSuccessPayload {
  token: string;
  merchant: MerchantRecord;
  user: {
    id: string;
    email: string;
    role: MerchantRole;
    merchantId: string;
  };
}

export interface PublicProductConfig {
  productId: string;
  name: string;
  sku: string;
  category: ProductCategory;
  description: string;
  asset: {
    id: string;
    version: number;
    downloadUrl: string;
    metadata: Record<string, unknown>;
  };
}

export interface ProductUsageSummary {
  productId: string;
  productName: string;
  tryonOpens: number;
  widgetOpens: number;
  cameraStarts: number;
  tryonSessions: number;
  snapshotsSaved: number;
  viewer3DOpens: number;
}

export interface MerchantAnalyticsSummary {
  merchantId: string;
  totalEvents: number;
  totalTryonOpens: number;
  totalWidgetOpens: number;
  totalCameraStarts: number;
  totalTryonSessions: number;
  totalSnapshotsSaved: number;
  totalViewer3DOpens: number;
  totalGenerationJobs: number;
  totalGenerationCostCents: number;
  byProduct: ProductUsageSummary[];
}

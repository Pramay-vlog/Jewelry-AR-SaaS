import type { JewelryCategory } from '../assets';
import { validateGlbBinaryHeader } from '../assets';

export type MerchantProductStatus = 'draft' | 'processing' | 'published' | 'archived';

export interface MerchantProfile {
  id: string;
  name: string;
  planId: string;
  status: 'active' | 'suspended';
}

export interface MerchantUserProfile {
  id: string;
  email: string;
  role: 'owner' | 'editor' | 'viewer';
  merchantId: string;
}

export interface MerchantAuthSession {
  token: string;
  merchant: MerchantProfile;
  user: MerchantUserProfile;
}

export interface MerchantProduct {
  id: string;
  merchantId: string;
  name: string;
  sku: string;
  category: JewelryCategory;
  description: string;
  status: MerchantProductStatus;
  activeAssetId: string | null;
  tryOnUrl: string;
  updatedAt: string;
}

export interface MerchantAsset {
  id: string;
  productId: string;
  filename: string;
  byteLength: number;
  version: number;
  status: 'draft' | 'processing' | 'approved' | 'archived';
}

export type IntegrationPlatform = 'shopify' | 'woocommerce' | 'custom_html';

export type IntegrationStatus = 'active' | 'disabled';

export type WidgetDisplayMode = 'modal' | 'inline';

export type PublicUsageEventType =
  | 'tryon_open'
  | 'widget_open'
  | 'camera_start'
  | 'tryon_session'
  | 'snapshot_saved'
  | 'viewer_3d_open';

export interface MerchantIntegration {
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

export interface PublicProductConfig {
  productId: string;
  name: string;
  sku: string;
  category: JewelryCategory;
  description: string;
  asset: {
    id: string;
    version: number;
    downloadUrl: string;
    metadata: Record<string, unknown>;
  };
}

export type PhotoAngleTag = 'front' | 'side' | 'back' | 'top' | 'detail';

export type GenerationProviderId = 'local_draft' | 'tripo_api' | 'meshy_api' | 'external_webhook';

export type GenerationJobStatus =
  'queued' | 'processing' | 'awaiting_review' | 'approved' | 'rejected' | 'failed';

export interface AiProviderQuote {
  provider: GenerationProviderId;
  displayName: string;
  estimatedCostCents: number;
  requiresExternalKey: boolean;
  configured: boolean;
}

export interface ProductPhotoItem {
  id: string;
  productId: string;
  filename: string;
  mimeType: string;
  byteLength: number;
  width: number;
  height: number;
  angleTag: PhotoAngleTag;
  qualityScore: number;
  warnings: string[];
  createdAt: string;
}

export interface MultiAngleCoverageReport {
  sufficientForDraft: boolean;
  uniqueAngles: PhotoAngleTag[];
  missingRecommendedAngles: PhotoAngleTag[];
  warnings: string[];
}

export interface AssetGenerationJobItem {
  id: string;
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

export interface MerchantAnalytics {
  totalEvents: number;
  totalTryonOpens: number;
  totalWidgetOpens: number;
  totalCameraStarts: number;
  totalTryonSessions: number;
  totalSnapshotsSaved: number;
  totalViewer3DOpens: number;
  totalGenerationJobs: number;
  totalGenerationCostCents: number;
}

export interface MerchantPlanEntitlements {
  planId: 'free' | 'starter' | 'growth' | 'scale';
  displayName: string;
  monthlyPriceUsd: number;
  maxProducts: number;
  maxAiJobsPerMonth: number;
  maxIntegrations: number;
  maxMonthlyWidgetEvents: number;
  customBranding: boolean;
  apiAccess: boolean;
}

export interface MerchantEntitlementSummary {
  merchantId: string;
  plan: MerchantPlanEntitlements;
  billingStatus: 'active' | 'past_due' | 'canceled' | 'trialing';
  usage: {
    productsUsed: number;
    aiJobsThisMonth: number;
    integrationsUsed: number;
    widgetEventsThisMonth: number;
  };
  retentionDays: number;
}

export interface MerchantAuditEntry {
  id: string;
  action: string;
  resourceType: string;
  resourceId: string;
  createdAt: string;
}

export interface MerchantApiClient {
  register: (input: {
    email: string;
    password: string;
    businessName: string;
  }) => Promise<MerchantAuthSession>;
  login: (input: { email: string; password: string }) => Promise<MerchantAuthSession>;
  listProducts: (token: string) => Promise<MerchantProduct[]>;
  createProduct: (
    token: string,
    input: { name: string; sku: string; category: JewelryCategory; description?: string },
  ) => Promise<MerchantProduct>;
  updateProductStatus: (
    token: string,
    productId: string,
    status: MerchantProductStatus,
  ) => Promise<MerchantProduct>;
  uploadProductGlb: (token: string, productId: string, file: File) => Promise<MerchantAsset>;
  listAiProviders: (token: string) => Promise<AiProviderQuote[]>;
  listProductPhotos: (
    token: string,
    productId: string,
  ) => Promise<{ photos: ProductPhotoItem[]; angleCoverage: MultiAngleCoverageReport }>;
  uploadProductPhoto: (
    token: string,
    productId: string,
    file: File,
    angleTag: PhotoAngleTag,
  ) => Promise<ProductPhotoItem>;
  listGenerationJobs: (
    token: string,
    productId: string,
  ) => Promise<{ jobs: AssetGenerationJobItem[]; angleCoverage: MultiAngleCoverageReport }>;
  enqueueGenerationJob: (
    token: string,
    productId: string,
    options?: {
      provider?: GenerationProviderId;
      photoIds?: string[];
      applyBlenderCleanup?: boolean;
    },
  ) => Promise<AssetGenerationJobItem>;
  approveGenerationJob: (
    token: string,
    jobId: string,
    options?: { mapToProduct?: boolean; reviewNotes?: string },
  ) => Promise<{ job: AssetGenerationJobItem; asset: MerchantAsset; product: MerchantProduct }>;
  rejectGenerationJob: (
    token: string,
    jobId: string,
    options?: { reviewNotes?: string },
  ) => Promise<{ job: AssetGenerationJobItem; asset: MerchantAsset | null }>;
  listIntegrations: (token: string) => Promise<MerchantIntegration[]>;
  createIntegration: (
    token: string,
    input: {
      platform: IntegrationPlatform;
      allowedOrigin: string;
      label?: string;
      displayMode?: WidgetDisplayMode;
    },
  ) => Promise<MerchantIntegration>;
  updateIntegration: (
    token: string,
    integrationId: string,
    patch: { label?: string; displayMode?: WidgetDisplayMode; status?: IntegrationStatus },
  ) => Promise<MerchantIntegration>;
  deleteIntegration: (token: string, integrationId: string) => Promise<void>;
  getAnalytics: (token: string) => Promise<MerchantAnalytics>;
  getEntitlements: (token: string) => Promise<MerchantEntitlementSummary>;
  deleteMerchantAccount: (
    token: string,
    confirmBusinessName: string,
  ) => Promise<{ deletedMerchantId: string; deletedObjects: number }>;
  listAuditLogs: (token: string) => Promise<MerchantAuditEntry[]>;
}

async function parseApiJson<T>(res: Response): Promise<T> {
  const data = (await res.json()) as { message?: string } & T;
  if (!res.ok) {
    throw new Error(data.message ?? `Request failed with HTTP ${String(res.status)}`);
  }
  return data;
}

function readFileBuffer(file: File): Promise<ArrayBuffer> {
  if (typeof file.arrayBuffer === 'function') {
    return file.arrayBuffer();
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to read GLB binary file.'));
      }
    };
    reader.onerror = () => {
      reject(new Error('Failed to read GLB binary file.'));
    };
    reader.readAsArrayBuffer(file);
  });
}

export function resolveDefaultSaasApiUrl(): string {
  const envUrl = import.meta.env.VITE_SAAS_API_URL as string | undefined;
  return envUrl?.trim() || 'http://localhost:4175';
}

export function createHttpMerchantClient(
  baseUrl: string = resolveDefaultSaasApiUrl(),
): MerchantApiClient {
  const root = baseUrl.replace(/\/+$/, '');

  return {
    async register(input) {
      const res = await fetch(`${root}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      return await parseApiJson<MerchantAuthSession>(res);
    },

    async login(input) {
      const res = await fetch(`${root}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      return await parseApiJson<MerchantAuthSession>(res);
    },

    async listProducts(token) {
      const res = await fetch(`${root}/api/products`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await parseApiJson<{ products: MerchantProduct[] }>(res);
      return data.products;
    },

    async createProduct(token, input) {
      const res = await fetch(`${root}/api/products`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(input),
      });
      const data = await parseApiJson<{ product: MerchantProduct }>(res);
      return data.product;
    },

    async updateProductStatus(token, productId, status) {
      const res = await fetch(`${root}/api/products/${encodeURIComponent(productId)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ status }),
      });
      const data = await parseApiJson<{ product: MerchantProduct }>(res);
      return data.product;
    },

    async uploadProductGlb(token, productId, file) {
      const buffer = await readFileBuffer(file);
      const header = validateGlbBinaryHeader(buffer);
      if (!header.valid) {
        throw new Error(header.errors[0] ?? 'Invalid GLB binary.');
      }
      const res = await fetch(`${root}/api/products/${encodeURIComponent(productId)}/assets`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'model/gltf-binary',
          'X-Asset-Filename': file.name,
        },
        body: buffer,
      });
      const data = await parseApiJson<{ asset: MerchantAsset }>(res);
      return data.asset;
    },

    async listAiProviders(token) {
      const res = await fetch(`${root}/api/ai-providers`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await parseApiJson<{ providers: AiProviderQuote[] }>(res);
      return data.providers;
    },

    async listProductPhotos(token, productId) {
      const res = await fetch(`${root}/api/products/${encodeURIComponent(productId)}/photos`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      return await parseApiJson<{
        photos: ProductPhotoItem[];
        angleCoverage: MultiAngleCoverageReport;
      }>(res);
    },

    async uploadProductPhoto(token, productId, file, angleTag) {
      const buffer = await readFileBuffer(file);
      const res = await fetch(`${root}/api/products/${encodeURIComponent(productId)}/photos`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': file.type || 'image/png',
          'X-Photo-Filename': file.name,
          'X-Photo-Angle': angleTag,
        },
        body: buffer,
      });
      const data = await parseApiJson<{ photo: ProductPhotoItem }>(res);
      return data.photo;
    },

    async listGenerationJobs(token, productId) {
      const res = await fetch(
        `${root}/api/products/${encodeURIComponent(productId)}/generation-jobs`,
        {
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      return await parseApiJson<{
        jobs: AssetGenerationJobItem[];
        angleCoverage: MultiAngleCoverageReport;
      }>(res);
    },

    async enqueueGenerationJob(token, productId, options = {}) {
      const res = await fetch(`${root}/api/products/${encodeURIComponent(productId)}/generate-3d`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(options),
      });
      const data = await parseApiJson<{ job: AssetGenerationJobItem }>(res);
      return data.job;
    },

    async approveGenerationJob(token, jobId, options = {}) {
      const res = await fetch(`${root}/api/generation-jobs/${encodeURIComponent(jobId)}/approve`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(options),
      });
      return await parseApiJson<{
        job: AssetGenerationJobItem;
        asset: MerchantAsset;
        product: MerchantProduct;
      }>(res);
    },

    async rejectGenerationJob(token, jobId, options = {}) {
      const res = await fetch(`${root}/api/generation-jobs/${encodeURIComponent(jobId)}/reject`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(options),
      });
      return await parseApiJson<{ job: AssetGenerationJobItem; asset: MerchantAsset | null }>(res);
    },

    async listIntegrations(token) {
      const res = await fetch(`${root}/api/integrations`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await parseApiJson<{ integrations: MerchantIntegration[] }>(res);
      return data.integrations;
    },

    async createIntegration(token, input) {
      const res = await fetch(`${root}/api/integrations`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(input),
      });
      const data = await parseApiJson<{ integration: MerchantIntegration }>(res);
      return data.integration;
    },

    async updateIntegration(token, integrationId, patch) {
      const res = await fetch(`${root}/api/integrations/${encodeURIComponent(integrationId)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(patch),
      });
      const data = await parseApiJson<{ integration: MerchantIntegration }>(res);
      return data.integration;
    },

    async deleteIntegration(token, integrationId) {
      const res = await fetch(`${root}/api/integrations/${encodeURIComponent(integrationId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      await parseApiJson<{ deleted: boolean }>(res);
    },

    async getAnalytics(token) {
      const res = await fetch(`${root}/api/analytics`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await parseApiJson<{ analytics: MerchantAnalytics }>(res);
      return data.analytics;
    },

    async getEntitlements(token) {
      const res = await fetch(`${root}/api/entitlements`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await parseApiJson<{ entitlements: MerchantEntitlementSummary }>(res);
      return data.entitlements;
    },

    async deleteMerchantAccount(token, confirmBusinessName) {
      const res = await fetch(`${root}/api/merchant/account`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ confirmBusinessName }),
      });
      return await parseApiJson<{ deletedMerchantId: string; deletedObjects: number }>(res);
    },

    async listAuditLogs(token) {
      const res = await fetch(`${root}/api/audit-logs`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await parseApiJson<{ logs: MerchantAuditEntry[] }>(res);
      return data.logs;
    },
  };
}

/**
 * In-browser sandbox adapter used when offline / running without `npm run api:dev`.
 * Mirrors server validation rules without holding any server signing secret.
 */
export function createSandboxMerchantClient(): MerchantApiClient {
  let activeMerchant: MerchantProfile | null = null;
  let activeEmail = '';
  const products: MerchantProduct[] = [];
  const photos: ProductPhotoItem[] = [];
  const jobs: AssetGenerationJobItem[] = [];
  const draftAssets = new Map<string, MerchantAsset>();
  const integrations: MerchantIntegration[] = [];
  const logs: MerchantAuditEntry[] = [];

  const computeCoverage = (productId: string): MultiAngleCoverageReport => {
    const productPhotos = photos.filter((p) => p.productId === productId);
    const uniqueAngles = Array.from(new Set(productPhotos.map((p) => p.angleTag)));
    const coreAngles: PhotoAngleTag[] = ['front', 'side', 'back'];
    const missingRecommendedAngles = coreAngles.filter((angle) => !uniqueAngles.includes(angle));
    const warnings =
      uniqueAngles.length <= 1
        ? [
            'Single-view photo cannot reveal hidden back geometry, prong construction, or exact millimeter depth; generated model must be reviewed as a draft.',
          ]
        : [];
    return {
      sufficientForDraft: uniqueAngles.length >= 1,
      uniqueAngles,
      missingRecommendedAngles,
      warnings,
    };
  };

  const pushAudit = (action: string, resourceType: string, resourceId: string) => {
    logs.unshift({
      id: `audit-${String(logs.length + 1)}`,
      action,
      resourceType,
      resourceId,
      createdAt: new Date().toISOString(),
    });
  };

  return {
    register(input): Promise<MerchantAuthSession> {
      if (
        !input.email.includes('@') ||
        input.password.length < 8 ||
        input.businessName.trim().length < 2
      ) {
        return Promise.reject(
          new Error('Enter a valid email, business name (2+ chars), and password (8+ chars).'),
        );
      }
      const id = `merchant-sandbox-${String(Date.now())}`;
      activeEmail = input.email.trim().toLowerCase();
      activeMerchant = { id, name: input.businessName.trim(), planId: 'free', status: 'active' };
      pushAudit('merchant.registered', 'merchant', id);
      return Promise.resolve({
        token: 'sandbox-session',
        merchant: activeMerchant,
        user: { id: 'user-owner', email: activeEmail, role: 'owner', merchantId: id },
      });
    },

    login(input): Promise<MerchantAuthSession> {
      if (!activeMerchant || input.email.trim().toLowerCase() !== activeEmail) {
        return Promise.reject(new Error('No sandbox merchant registered yet with this email.'));
      }
      pushAudit('merchant.login', 'session', 'user-owner');
      return Promise.resolve({
        token: 'sandbox-session',
        merchant: activeMerchant,
        user: {
          id: 'user-owner',
          email: activeEmail,
          role: 'owner',
          merchantId: activeMerchant.id,
        },
      });
    },

    listProducts(): Promise<MerchantProduct[]> {
      return Promise.resolve([...products]);
    },

    createProduct(_token, input): Promise<MerchantProduct> {
      if (!activeMerchant) {
        return Promise.reject(new Error('Sign in required.'));
      }
      const id = `prod-${String(products.length + 1)}`;
      const created: MerchantProduct = {
        id,
        merchantId: activeMerchant.id,
        name: input.name.trim(),
        sku: input.sku.trim(),
        category: input.category,
        description: (input.description ?? '').trim(),
        status: 'draft',
        activeAssetId: null,
        tryOnUrl: `/?category=${encodeURIComponent(input.category)}&productId=${encodeURIComponent(id)}&mode=vto`,
        updatedAt: new Date().toISOString(),
      };
      products.push(created);
      pushAudit('product.created', 'product', id);
      return Promise.resolve(created);
    },

    updateProductStatus(_token, productId, status): Promise<MerchantProduct> {
      const idx = products.findIndex((p) => p.id === productId);
      const current = products[idx];
      if (idx < 0 || !current) {
        return Promise.reject(new Error('Product not found.'));
      }
      if (status === 'published' && !current.activeAssetId) {
        return Promise.reject(
          new Error('Upload and map an approved GLB asset before publishing a product.'),
        );
      }
      const next: MerchantProduct = {
        ...current,
        status,
        updatedAt: new Date().toISOString(),
      };
      products[idx] = next;
      pushAudit(`product.${status}`, 'product', productId);
      return Promise.resolve(next);
    },

    async uploadProductGlb(_token, productId, file): Promise<MerchantAsset> {
      const idx = products.findIndex((p) => p.id === productId);
      const current = products[idx];
      if (idx < 0 || !current) {
        throw new Error('Product not found.');
      }
      if (!file.name.toLowerCase().endsWith('.glb')) {
        throw new Error('Only .glb binary glTF assets are accepted.');
      }
      const buf = await readFileBuffer(file);
      const header = validateGlbBinaryHeader(buf);
      if (!header.valid) {
        throw new Error(header.errors[0] ?? 'Invalid GLB binary.');
      }
      const assetId = `asset-${String(Date.now())}`;
      products[idx] = {
        ...current,
        activeAssetId: assetId,
        updatedAt: new Date().toISOString(),
      };
      pushAudit('asset.uploaded', 'asset', assetId);
      return {
        id: assetId,
        productId,
        filename: file.name,
        byteLength: buf.byteLength,
        version: 1,
        status: 'approved',
      };
    },

    listAiProviders(): Promise<AiProviderQuote[]> {
      return Promise.resolve([
        {
          provider: 'local_draft',
          displayName: 'Local Parametric Draft Generator (Free)',
          estimatedCostCents: 0,
          requiresExternalKey: false,
          configured: true,
        },
        {
          provider: 'tripo_api',
          displayName: 'External Image-to-3D Adapter (Tripo API)',
          estimatedCostCents: 35,
          requiresExternalKey: true,
          configured: false,
        },
      ]);
    },

    listProductPhotos(
      _token,
      productId,
    ): Promise<{
      photos: ProductPhotoItem[];
      angleCoverage: MultiAngleCoverageReport;
    }> {
      return Promise.resolve({
        photos: photos.filter((p) => p.productId === productId),
        angleCoverage: computeCoverage(productId),
      });
    },

    async uploadProductPhoto(_token, productId, file, angleTag): Promise<ProductPhotoItem> {
      const idx = products.findIndex((p) => p.id === productId);
      if (idx < 0) {
        throw new Error('Product not found.');
      }
      const buf = await readFileBuffer(file);
      const bytes = new Uint8Array(buf);
      const isPng =
        bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
      const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8;
      const isWebp =
        bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46;

      if (!isPng && !isJpeg && !isWebp) {
        throw new Error('Upload a valid PNG, JPEG, or WebP studio photo.');
      }

      const photo: ProductPhotoItem = {
        id: `photo-${String(photos.length + 1)}`,
        productId,
        filename: file.name,
        mimeType: file.type || (isPng ? 'image/png' : isJpeg ? 'image/jpeg' : 'image/webp'),
        byteLength: bytes.byteLength,
        width: 1024,
        height: 1024,
        angleTag,
        qualityScore: 100,
        warnings: [],
        createdAt: new Date().toISOString(),
      };
      photos.unshift(photo);
      pushAudit('photo.uploaded', 'photo', photo.id);
      return photo;
    },

    listGenerationJobs(
      _token,
      productId,
    ): Promise<{
      jobs: AssetGenerationJobItem[];
      angleCoverage: MultiAngleCoverageReport;
    }> {
      return Promise.resolve({
        jobs: jobs.filter((j) => j.productId === productId),
        angleCoverage: computeCoverage(productId),
      });
    },

    enqueueGenerationJob(_token, productId, options = {}): Promise<AssetGenerationJobItem> {
      const product = products.find((p) => p.id === productId);
      if (!product) {
        return Promise.reject(new Error('Product not found.'));
      }
      const productPhotos = photos.filter((p) => p.productId === productId);
      if (productPhotos.length === 0) {
        return Promise.reject(
          new Error('Upload at least one validated product photo before starting 3D generation.'),
        );
      }
      const provider: GenerationProviderId = options.provider ?? 'local_draft';
      if (provider !== 'local_draft') {
        return Promise.reject(
          new Error(
            'External provider keys are not configured; select Local Parametric Draft Generator (Free).',
          ),
        );
      }

      const assetId = `asset-ai-${String(jobs.length + 1)}`;
      draftAssets.set(assetId, {
        id: assetId,
        productId,
        filename: `${product.sku.toLowerCase()}-draft.glb`,
        byteLength: 512,
        version: draftAssets.size + 1,
        status: 'draft',
      });

      const coverage = computeCoverage(productId);
      const now = new Date().toISOString();
      const job: AssetGenerationJobItem = {
        id: `job-${String(jobs.length + 1)}`,
        productId,
        provider,
        status: 'awaiting_review',
        sourcePhotoIds: productPhotos.map((p) => p.id),
        estimatedCostCents: 0,
        actualCostCents: 0,
        cleanupApplied: options.applyBlenderCleanup ?? true,
        blenderCleanupCommand:
          options.applyBlenderCleanup === false
            ? null
            : `blender --background --python blender/scripts/cleanup_ai_glb.py -- --input drafts/${productId}.glb --output cleaned/${productId}.glb --category ${product.category} --recenter --draco`,
        warnings: coverage.warnings,
        resultAssetId: assetId,
        reviewNotes: '',
        errorMessage: null,
        createdAt: now,
        updatedAt: now,
      };
      jobs.unshift(job);
      pushAudit('generation.awaiting_review', 'generation_job', job.id);
      return Promise.resolve(job);
    },

    approveGenerationJob(
      _token,
      jobId,
      options = {},
    ): Promise<{
      job: AssetGenerationJobItem;
      asset: MerchantAsset;
      product: MerchantProduct;
    }> {
      const jobIdx = jobs.findIndex((j) => j.id === jobId);
      const currentJob = jobs[jobIdx];
      if (jobIdx < 0 || !currentJob || !currentJob.resultAssetId) {
        return Promise.reject(new Error('Generation job not found.'));
      }
      const draft = draftAssets.get(currentJob.resultAssetId);
      const prodIdx = products.findIndex((p) => p.id === currentJob.productId);
      const prod = products[prodIdx];
      if (!draft || prodIdx < 0 || !prod) {
        return Promise.reject(new Error('Generated draft asset not found.'));
      }
      const approvedAsset: MerchantAsset = { ...draft, status: 'approved' };
      draftAssets.set(approvedAsset.id, approvedAsset);

      const shouldMap = options.mapToProduct ?? true;
      const nextProduct: MerchantProduct = shouldMap
        ? { ...prod, activeAssetId: approvedAsset.id, updatedAt: new Date().toISOString() }
        : prod;
      if (shouldMap) {
        products[prodIdx] = nextProduct;
      }

      const nextJob: AssetGenerationJobItem = {
        ...currentJob,
        status: 'approved',
        reviewNotes: options.reviewNotes?.trim() || 'Approved by merchant review.',
        updatedAt: new Date().toISOString(),
      };
      jobs[jobIdx] = nextJob;
      pushAudit('generation.approved', 'generation_job', jobId);
      return Promise.resolve({ job: nextJob, asset: approvedAsset, product: nextProduct });
    },

    rejectGenerationJob(
      _token,
      jobId,
      options = {},
    ): Promise<{
      job: AssetGenerationJobItem;
      asset: MerchantAsset | null;
    }> {
      const jobIdx = jobs.findIndex((j) => j.id === jobId);
      const currentJob = jobs[jobIdx];
      if (jobIdx < 0 || !currentJob) {
        return Promise.reject(new Error('Generation job not found.'));
      }
      const draft = currentJob.resultAssetId
        ? draftAssets.get(currentJob.resultAssetId)
        : undefined;
      const archived = draft ? { ...draft, status: 'archived' as const } : null;
      if (archived) {
        draftAssets.set(archived.id, archived);
      }
      const nextJob: AssetGenerationJobItem = {
        ...currentJob,
        status: 'rejected',
        reviewNotes: options.reviewNotes?.trim() || 'Rejected during review.',
        updatedAt: new Date().toISOString(),
      };
      jobs[jobIdx] = nextJob;
      pushAudit('generation.rejected', 'generation_job', jobId);
      return Promise.resolve({ job: nextJob, asset: archived });
    },

    listIntegrations(): Promise<MerchantIntegration[]> {
      return Promise.resolve([...integrations]);
    },

    createIntegration(_token, input): Promise<MerchantIntegration> {
      if (!activeMerchant) {
        return Promise.reject(new Error('Sign in required.'));
      }
      let normalized: string;
      try {
        const parsed = new URL(input.allowedOrigin.trim());
        if (
          (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') ||
          parsed.pathname !== '/' ||
          parsed.search ||
          parsed.hash
        ) {
          throw new Error('Invalid origin');
        }
        normalized = parsed.origin;
      } catch {
        return Promise.reject(
          new Error('Allowed origin must be a bare origin like https://store.example.com.'),
        );
      }

      if (integrations.some((entry) => entry.allowedOrigin === normalized)) {
        return Promise.reject(new Error(`Origin ${normalized} is already configured.`));
      }

      const now = new Date().toISOString();
      const created: MerchantIntegration = {
        id: `int-${String(integrations.length + 1)}`,
        merchantId: activeMerchant.id,
        platform: input.platform,
        allowedOrigin: normalized,
        label: input.label?.trim() || `${input.platform.toUpperCase()} (${normalized})`,
        displayMode: input.displayMode ?? 'modal',
        status: 'active',
        createdAt: now,
        updatedAt: now,
      };
      integrations.unshift(created);
      pushAudit('integration.created', 'integration', created.id);
      return Promise.resolve(created);
    },

    updateIntegration(_token, integrationId, patch): Promise<MerchantIntegration> {
      const idx = integrations.findIndex((entry) => entry.id === integrationId);
      const current = integrations[idx];
      if (idx < 0 || !current) {
        return Promise.reject(new Error('Integration not found.'));
      }
      const next: MerchantIntegration = {
        ...current,
        label: patch.label !== undefined ? patch.label.trim() : current.label,
        displayMode: patch.displayMode ?? current.displayMode,
        status: patch.status ?? current.status,
        updatedAt: new Date().toISOString(),
      };
      integrations[idx] = next;
      pushAudit('integration.updated', 'integration', integrationId);
      return Promise.resolve(next);
    },

    deleteIntegration(_token, integrationId): Promise<void> {
      const idx = integrations.findIndex((entry) => entry.id === integrationId);
      if (idx < 0) {
        return Promise.reject(new Error('Integration not found.'));
      }
      integrations.splice(idx, 1);
      pushAudit('integration.deleted', 'integration', integrationId);
      return Promise.resolve();
    },

    getAnalytics(): Promise<MerchantAnalytics> {
      return Promise.resolve({
        totalEvents: logs.length,
        totalTryonOpens: 0,
        totalWidgetOpens: 0,
        totalCameraStarts: 0,
        totalTryonSessions: 0,
        totalSnapshotsSaved: 0,
        totalViewer3DOpens: 0,
        totalGenerationJobs: jobs.length,
        totalGenerationCostCents: jobs.reduce((acc, j) => acc + j.actualCostCents, 0),
      });
    },

    getEntitlements(): Promise<MerchantEntitlementSummary> {
      if (!activeMerchant) {
        return Promise.reject(new Error('Sign in required.'));
      }
      return Promise.resolve({
        merchantId: activeMerchant.id,
        plan: {
          planId: 'free',
          displayName: 'Free',
          monthlyPriceUsd: 0,
          maxProducts: 5,
          maxAiJobsPerMonth: 3,
          maxIntegrations: 2,
          maxMonthlyWidgetEvents: 1000,
          customBranding: false,
          apiAccess: false,
        },
        billingStatus: 'active',
        usage: {
          productsUsed: products.filter((p) => p.status !== 'archived').length,
          aiJobsThisMonth: jobs.length,
          integrationsUsed: integrations.length,
          widgetEventsThisMonth: 0,
        },
        retentionDays: 30,
      });
    },

    deleteMerchantAccount(
      _token,
      confirmBusinessName,
    ): Promise<{
      deletedMerchantId: string;
      deletedObjects: number;
    }> {
      if (!activeMerchant) {
        return Promise.reject(new Error('Sign in required.'));
      }
      if (confirmBusinessName.trim() !== activeMerchant.name) {
        return Promise.reject(new Error('Business name confirmation does not match.'));
      }
      const deletedMerchantId = activeMerchant.id;
      const deletedObjects = photos.length + draftAssets.size;
      activeMerchant = null;
      activeEmail = '';
      products.length = 0;
      photos.length = 0;
      jobs.length = 0;
      draftAssets.clear();
      integrations.length = 0;
      logs.length = 0;
      return Promise.resolve({ deletedMerchantId, deletedObjects });
    },

    listAuditLogs(): Promise<MerchantAuditEntry[]> {
      return Promise.resolve([...logs]);
    },
  };
}

export async function fetchPublicProductConfig(
  apiUrl: string,
  productId: string,
  embedOrigin?: string | null,
): Promise<PublicProductConfig> {
  const root = apiUrl.replace(/\/+$/, '');
  const url = new URL(`${root}/api/public/products/${encodeURIComponent(productId)}`);
  if (embedOrigin?.trim()) {
    url.searchParams.set('embedOrigin', embedOrigin.trim());
  }
  const res = await fetch(url.toString());
  const data = await parseApiJson<{ product: PublicProductConfig }>(res);
  return data.product;
}

export async function recordPublicUsageEvent(
  apiUrl: string,
  input: {
    productId: string;
    eventType: PublicUsageEventType;
    sessionId: string;
    embedOrigin?: string | null;
  },
): Promise<void> {
  const root = apiUrl.replace(/\/+$/, '');
  const res = await fetch(`${root}/api/public/usage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  await parseApiJson<{ recorded: boolean }>(res);
}

export function resolvePublicAssetDownloadUrl(
  apiUrl: string,
  downloadPath: string,
  embedOrigin?: string | null,
): string {
  const root = apiUrl.replace(/\/+$/, '');
  const url = new URL(
    downloadPath.startsWith('http://') || downloadPath.startsWith('https://')
      ? downloadPath
      : `${root}${downloadPath.startsWith('/') ? '' : '/'}${downloadPath}`,
  );
  if (embedOrigin?.trim()) {
    url.searchParams.set('embedOrigin', embedOrigin.trim());
  }
  return url.toString();
}

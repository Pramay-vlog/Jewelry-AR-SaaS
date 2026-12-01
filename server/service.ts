import crypto from 'node:crypto';
import {
  createImageTo3DProviderRegistry,
  type GenerationProviderId,
  type ProviderQuote,
} from './aiAssetWorker.ts';
import { hashPassword, issueAuthToken, verifyPassword } from './auth.ts';
import {
  getPlanEntitlements,
  isValidPlanId,
  verifyBillingWebhookSignature,
} from './entitlements.ts';
import {
  evaluateAngleCoverage,
  inspectProductPhoto,
  type MultiAngleCoverageReport,
  type PhotoAngleTag,
} from './photoInspector.ts';
import type { ObjectStorageAdapter } from './storage.ts';
import type {
  ApiSession,
  AssetGenerationJobRecord,
  AssetRecord,
  AuditLogRecord,
  AuthSuccessPayload,
  BillingStatus,
  IntegrationPlatform,
  IntegrationRecord,
  IntegrationStatus,
  MerchantAnalyticsSummary,
  MerchantEntitlementSummary,
  MerchantPlanId,
  MerchantRecord,
  MerchantUserRecord,
  ProductCategory,
  ProductPhotoRecord,
  ProductRecord,
  ProductStatus,
  ProductUsageSummary,
  PublicProductConfig,
  SubscriptionRecord,
  UsageEventRecord,
  UsageEventType,
  WidgetDisplayMode,
} from './types.ts';

const GLB_MAGIC = 0x46546c67;
const GLB_HEADER_BYTES = 12;
const MAX_GLB_BYTES = 15 * 1024 * 1024;

const VALID_CATEGORIES = new Set<ProductCategory>([
  'ring',
  'earring',
  'bracelet',
  'necklace',
  'watch',
  'watch-set',
]);

const VALID_STATUSES = new Set<ProductStatus>(['draft', 'processing', 'published', 'archived']);
const VALID_PLATFORMS = new Set<IntegrationPlatform>(['shopify', 'woocommerce', 'custom_html']);
const VALID_DISPLAY_MODES = new Set<WidgetDisplayMode>(['modal', 'inline']);
const VALID_INTEGRATION_STATUSES = new Set<IntegrationStatus>(['active', 'disabled']);
const VALID_ANGLE_TAGS = new Set<PhotoAngleTag>(['front', 'side', 'back', 'top', 'detail']);
const VALID_PROVIDERS = new Set<GenerationProviderId>([
  'local_draft',
  'tripo_api',
  'meshy_api',
  'external_webhook',
]);
const VALID_EVENTS = new Set<UsageEventType>([
  'tryon_open',
  'widget_open',
  'camera_start',
  'tryon_session',
  'snapshot_saved',
  'viewer_3d_open',
]);

function normalizeOriginUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new ApiHttpError(400, 'INVALID_ORIGIN', 'Allowed origin is required.');
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new ApiHttpError(
      400,
      'INVALID_ORIGIN',
      'Allowed origin must be a valid URL such as https://store.example.com.',
    );
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new ApiHttpError(
      400,
      'INVALID_ORIGIN',
      'Allowed origin must use http:// or https:// protocol.',
    );
  }
  if (parsed.username || parsed.password) {
    throw new ApiHttpError(400, 'INVALID_ORIGIN', 'Allowed origin must not include credentials.');
  }
  if (parsed.pathname !== '/' || parsed.search || parsed.hash) {
    throw new ApiHttpError(
      400,
      'INVALID_ORIGIN',
      'Allowed origin must be a bare origin without paths or query strings.',
    );
  }
  return parsed.origin;
}

export class ApiHttpError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.name = 'ApiHttpError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export interface CreateSaasServiceOptions {
  storage: ObjectStorageAdapter;
  tokenSecret: string;
  publicBaseUrl?: string;
  billingWebhookSecret?: string;
  retentionDays?: number;
}

export interface CreateProductInput {
  name: string;
  sku: string;
  category: ProductCategory;
  description?: string;
}

export interface UpdateProductInput {
  name?: string;
  sku?: string;
  category?: ProductCategory;
  description?: string;
  status?: ProductStatus;
}

export interface UploadAssetInput {
  productId: string;
  filename: string;
  contentType?: string;
  bytes: Uint8Array;
  metadata?: Record<string, unknown>;
}

function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

function sanitizeFilename(raw: string): string {
  const base = raw.split(/[/\\]/).pop() ?? 'model.glb';
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, '_');
  return cleaned.toLowerCase().endsWith('.glb') ? cleaned : `${cleaned}.glb`;
}

function validateUploadedGlb(
  filename: string,
  contentType: string | undefined,
  bytes: Uint8Array,
): void {
  if (!filename.toLowerCase().endsWith('.glb')) {
    throw new ApiHttpError(400, 'INVALID_FILE_TYPE', 'Only .glb binary glTF assets are accepted.');
  }

  if (
    contentType &&
    contentType !== 'model/gltf-binary' &&
    contentType !== 'application/octet-stream'
  ) {
    throw new ApiHttpError(400, 'INVALID_CONTENT_TYPE', `Unsupported Content-Type: ${contentType}`);
  }

  if (bytes.byteLength < GLB_HEADER_BYTES) {
    throw new ApiHttpError(400, 'INVALID_GLB', 'Uploaded GLB is too small to contain a header.');
  }

  if (bytes.byteLength > MAX_GLB_BYTES) {
    throw new ApiHttpError(413, 'PAYLOAD_TOO_LARGE', 'GLB exceeds maximum allowed size of 15 MB.');
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magic = view.getUint32(0, true);
  const version = view.getUint32(4, true);
  const declaredLen = view.getUint32(8, true);

  if (magic !== GLB_MAGIC || version !== 2 || declaredLen !== bytes.byteLength) {
    throw new ApiHttpError(
      400,
      'INVALID_GLB_HEADER',
      'Uploaded binary failed GLB v2 header and byte-length verification.',
    );
  }
}

export interface CreateIntegrationInput {
  platform: IntegrationPlatform;
  allowedOrigin: string;
  label?: string;
  displayMode?: WidgetDisplayMode;
}

export interface UpdateIntegrationInput {
  label?: string;
  displayMode?: WidgetDisplayMode;
  status?: IntegrationStatus;
}

export interface PublicOriginContext {
  requestOrigin?: string | null;
  embedOrigin?: string | null;
  widgetHostOrigin?: string | null;
}

export interface UploadProductPhotoInput {
  productId: string;
  filename: string;
  contentType?: string;
  angleTag?: PhotoAngleTag;
  bytes: Uint8Array;
}

export interface EnqueueGenerationJobInput {
  productId: string;
  provider?: GenerationProviderId;
  photoIds?: string[];
  applyBlenderCleanup?: boolean;
}

export interface SaasService {
  registerMerchant: (input: {
    email: string;
    password: string;
    businessName: string;
  }) => AuthSuccessPayload;
  loginMerchant: (input: { email: string; password: string }) => AuthSuccessPayload;
  getMerchantProfile: (session: ApiSession) => MerchantRecord;
  listProducts: (session: ApiSession) => ProductRecord[];
  getProduct: (session: ApiSession, productId: string) => ProductRecord;
  createProduct: (session: ApiSession, input: CreateProductInput) => ProductRecord;
  updateProduct: (
    session: ApiSession,
    productId: string,
    patch: UpdateProductInput,
  ) => ProductRecord;
  deleteProduct: (session: ApiSession, productId: string) => Promise<void>;
  listProductAssets: (session: ApiSession, productId: string) => AssetRecord[];
  uploadAsset: (session: ApiSession, input: UploadAssetInput) => Promise<AssetRecord>;
  mapProductAsset: (session: ApiSession, productId: string, assetId: string) => ProductRecord;
  listAiProviders: () => ProviderQuote[];
  listProductPhotos: (
    session: ApiSession,
    productId: string,
  ) => { photos: ProductPhotoRecord[]; angleCoverage: MultiAngleCoverageReport };
  uploadProductPhoto: (
    session: ApiSession,
    input: UploadProductPhotoInput,
  ) => Promise<ProductPhotoRecord>;
  listGenerationJobs: (
    session: ApiSession,
    productId: string,
  ) => { jobs: AssetGenerationJobRecord[]; angleCoverage: MultiAngleCoverageReport };
  enqueueGenerationJob: (
    session: ApiSession,
    input: EnqueueGenerationJobInput,
  ) => AssetGenerationJobRecord;
  approveGenerationJob: (
    session: ApiSession,
    jobId: string,
    options?: { mapToProduct?: boolean; reviewNotes?: string },
  ) => { job: AssetGenerationJobRecord; asset: AssetRecord; product: ProductRecord };
  rejectGenerationJob: (
    session: ApiSession,
    jobId: string,
    options?: { reviewNotes?: string },
  ) => { job: AssetGenerationJobRecord; asset: AssetRecord | null };
  listIntegrations: (session: ApiSession) => IntegrationRecord[];
  createIntegration: (session: ApiSession, input: CreateIntegrationInput) => IntegrationRecord;
  updateIntegration: (
    session: ApiSession,
    integrationId: string,
    patch: UpdateIntegrationInput,
  ) => IntegrationRecord;
  deleteIntegration: (session: ApiSession, integrationId: string) => void;
  getAssetDownload: (
    assetId: string,
    session: ApiSession | null,
    originContext?: PublicOriginContext,
  ) => Promise<{ asset: AssetRecord; bytes: Uint8Array; corsOrigin: string }>;
  getPublicProductConfig: (
    productId: string,
    originContext?: PublicOriginContext,
  ) => { config: PublicProductConfig; corsOrigin: string };
  recordUsageEvent: (
    input: {
      productId: string;
      eventType: UsageEventType;
      sessionId: string;
    },
    originContext?: PublicOriginContext,
  ) => { event: UsageEventRecord; corsOrigin: string };
  getMerchantAnalytics: (session: ApiSession) => MerchantAnalyticsSummary;
  getMerchantEntitlements: (session: ApiSession) => MerchantEntitlementSummary;
  processBillingWebhook: (
    rawBody: string,
    signatureHeader: string | undefined,
  ) => {
    processed: boolean;
    duplicate: boolean;
    merchantId?: string;
    planId?: MerchantPlanId;
    billingStatus?: BillingStatus;
  };
  purgeExpiredUsageEvents: (maxAgeDays?: number, nowMs?: number) => { purgedCount: number };
  deleteMerchantAccount: (
    session: ApiSession,
    confirmBusinessName: string,
  ) => Promise<{ deletedMerchantId: string; deletedObjects: number }>;
  listAuditLogs: (session: ApiSession) => AuditLogRecord[];
}

export function createSaasService({
  storage,
  tokenSecret,
  publicBaseUrl = '',
  billingWebhookSecret = '',
  retentionDays = 30,
}: CreateSaasServiceOptions): SaasService {
  const merchants = new Map<string, MerchantRecord>();
  const usersByEmail = new Map<string, MerchantUserRecord>();
  const subscriptions = new Map<string, SubscriptionRecord>();
  const processedWebhookEvents = new Set<string>();
  const products = new Map<string, ProductRecord>();
  const assets = new Map<string, AssetRecord>();
  const photos = new Map<string, ProductPhotoRecord>();
  const generationJobs = new Map<string, AssetGenerationJobRecord>();
  const integrations = new Map<string, IntegrationRecord>();
  const usageEvents: UsageEventRecord[] = [];
  const auditLogs: AuditLogRecord[] = [];
  const providerRegistry = createImageTo3DProviderRegistry(process.env);

  const appendAudit = (
    merchantId: string,
    actorUserId: string,
    action: string,
    resourceType: AuditLogRecord['resourceType'],
    resourceId: string,
    details: Record<string, unknown> = {},
  ) => {
    auditLogs.unshift({
      id: crypto.randomUUID(),
      merchantId,
      actorUserId,
      action,
      resourceType,
      resourceId,
      details,
      createdAt: new Date().toISOString(),
    });
  };

  const requireOwnedProduct = (session: ApiSession, productId: string): ProductRecord => {
    const product = products.get(productId);
    if (!product) {
      throw new ApiHttpError(404, 'PRODUCT_NOT_FOUND', 'Product not found.');
    }
    if (product.merchantId !== session.merchantId) {
      throw new ApiHttpError(
        403,
        'FORBIDDEN_TENANT_ACCESS',
        'Access denied: product belongs to another merchant.',
      );
    }
    return product;
  };

  const requireOwnedAsset = (session: ApiSession, assetId: string): AssetRecord => {
    const asset = assets.get(assetId);
    if (!asset) {
      throw new ApiHttpError(404, 'ASSET_NOT_FOUND', 'Asset not found.');
    }
    if (asset.merchantId !== session.merchantId) {
      throw new ApiHttpError(
        403,
        'FORBIDDEN_TENANT_ACCESS',
        'Access denied: asset belongs to another merchant.',
      );
    }
    return asset;
  };

  const requireOwnedIntegration = (
    session: ApiSession,
    integrationId: string,
  ): IntegrationRecord => {
    const integration = integrations.get(integrationId);
    if (!integration) {
      throw new ApiHttpError(404, 'INTEGRATION_NOT_FOUND', 'Integration not found.');
    }
    if (integration.merchantId !== session.merchantId) {
      throw new ApiHttpError(
        403,
        'FORBIDDEN_TENANT_ACCESS',
        'Access denied: integration belongs to another merchant.',
      );
    }
    return integration;
  };

  const requireOwnedGenerationJob = (
    session: ApiSession,
    jobId: string,
  ): AssetGenerationJobRecord => {
    const job = generationJobs.get(jobId);
    if (!job) {
      throw new ApiHttpError(404, 'GENERATION_JOB_NOT_FOUND', 'Generation job not found.');
    }
    if (job.merchantId !== session.merchantId) {
      throw new ApiHttpError(
        403,
        'FORBIDDEN_TENANT_ACCESS',
        'Access denied: generation job belongs to another merchant.',
      );
    }
    return job;
  };

  const processGenerationJob = async (
    jobId: string,
    actorUserId: string,
    applyBlenderCleanup: boolean,
    selectedPhotos: ProductPhotoRecord[],
    angleCoverage: MultiAngleCoverageReport,
  ): Promise<void> => {
    const current = generationJobs.get(jobId);
    if (!current) {
      return;
    }
    const product = products.get(current.productId);
    if (!product) {
      generationJobs.set(jobId, {
        ...current,
        status: 'failed',
        errorMessage: 'Product no longer exists.',
        updatedAt: new Date().toISOString(),
      });
      return;
    }

    generationJobs.set(jobId, {
      ...current,
      status: 'processing',
      updatedAt: new Date().toISOString(),
    });

    try {
      const provider = providerRegistry.getProvider(current.provider);
      const output = await provider.generateDraftGlb({
        jobId: current.id,
        productId: product.id,
        productName: product.name,
        category: product.category,
        provider: current.provider,
        applyBlenderCleanup,
        sourcePhotos: selectedPhotos.map((p) => ({
          id: p.id,
          angleTag: p.angleTag,
          width: p.width,
          height: p.height,
          mimeType: p.mimeType,
          qualityScore: p.qualityScore,
        })),
        angleCoverage,
      });

      const filename = `${product.sku.toLowerCase().replace(/[^a-z0-9._-]/g, '-') || 'ai-draft'}-draft.glb`;
      validateUploadedGlb(filename, 'model/gltf-binary', output.glbBytes);

      const existingVersions = Array.from(assets.values())
        .filter((a) => a.productId === product.id)
        .map((a) => a.version);
      const nextVersion = existingVersions.length > 0 ? Math.max(...existingVersions) + 1 : 1;
      const assetId = crypto.randomUUID();
      const storageKey = `merchants/${current.merchantId}/${product.id}/v${String(nextVersion)}/${filename}`;

      await storage.putObject(storageKey, output.glbBytes);

      const draftAsset: AssetRecord = {
        id: assetId,
        merchantId: current.merchantId,
        productId: product.id,
        filename,
        storageKey,
        byteLength: output.glbBytes.byteLength,
        format: 'glb',
        version: nextVersion,
        status: 'draft',
        sourceType: 'ai_generated',
        provider: current.provider,
        generationCostCents: output.actualCostCents,
        sourcePhotoIds: current.sourcePhotoIds,
        generationJobId: current.id,
        metadata: output.metadata,
        createdAt: new Date().toISOString(),
      };
      assets.set(assetId, draftAsset);

      // Generated models remain strictly in 'draft' and NEVER auto-assign to activeAssetId or auto-publish.
      generationJobs.set(jobId, {
        ...current,
        status: 'awaiting_review',
        actualCostCents: output.actualCostCents,
        blenderCleanupCommand: output.blenderCleanupCommand,
        warnings: output.warnings,
        resultAssetId: assetId,
        errorMessage: null,
        updatedAt: new Date().toISOString(),
      });

      appendAudit(
        current.merchantId,
        actorUserId,
        'generation.awaiting_review',
        'generation_job',
        current.id,
        {
          productId: product.id,
          provider: current.provider,
          resultAssetId: assetId,
          costCents: output.actualCostCents,
        },
      );
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : '3D generation worker failed.';
      generationJobs.set(jobId, {
        ...current,
        status: 'failed',
        errorMessage,
        updatedAt: new Date().toISOString(),
      });
      appendAudit(current.merchantId, actorUserId, 'generation.failed', 'generation_job', jobId, {
        productId: product.id,
        provider: current.provider,
        errorMessage,
      });
    }
  };

  const resolvePublicCorsOrigin = (
    merchantId: string,
    originContext?: PublicOriginContext,
  ): string => {
    const activeOrigins = Array.from(integrations.values())
      .filter((entry) => entry.merchantId === merchantId && entry.status === 'active')
      .map((entry) => entry.allowedOrigin);

    const requestOrigin = originContext?.requestOrigin?.trim() || null;
    const embedOrigin = originContext?.embedOrigin?.trim() || null;
    const widgetHostOrigin = originContext?.widgetHostOrigin?.trim() || null;

    if (activeOrigins.length === 0) {
      return requestOrigin ?? '*';
    }

    if (embedOrigin) {
      const normalizedEmbed = normalizeOriginUrl(embedOrigin);
      if (!activeOrigins.includes(normalizedEmbed)) {
        throw new ApiHttpError(
          403,
          'ORIGIN_NOT_ALLOWED',
          `Storefront origin ${normalizedEmbed} is not authorized for this product.`,
        );
      }
    }

    if (requestOrigin) {
      const normalizedReq = normalizeOriginUrl(requestOrigin);
      const isAllowedStore = activeOrigins.includes(normalizedReq);
      const isWidgetHost = widgetHostOrigin ? normalizedReq === widgetHostOrigin : false;
      if (!isAllowedStore && !isWidgetHost) {
        throw new ApiHttpError(
          403,
          'ORIGIN_NOT_ALLOWED',
          `Origin ${normalizedReq} is not listed in active storefront integrations.`,
        );
      }
      return normalizedReq;
    }

    return activeOrigins[0] ?? '*';
  };

  const buildTryOnUrl = (productId: string, category: ProductCategory): string => {
    const prefix = publicBaseUrl.replace(/\/+$/, '');
    return `${prefix}/?category=${encodeURIComponent(category)}&productId=${encodeURIComponent(productId)}&mode=vto`;
  };

  return {
    registerMerchant({ email, password, businessName }): AuthSuccessPayload {
      const normalizedEmail = normalizeEmail(email);
      const trimmedName = businessName.trim();
      if (!normalizedEmail || !normalizedEmail.includes('@')) {
        throw new ApiHttpError(400, 'INVALID_EMAIL', 'Please enter a valid work email address.');
      }
      if (password.length < 8) {
        throw new ApiHttpError(
          400,
          'WEAK_PASSWORD',
          'Password must be at least 8 characters long.',
        );
      }
      if (trimmedName.length < 2) {
        throw new ApiHttpError(
          400,
          'INVALID_BUSINESS_NAME',
          'Business name must be at least 2 characters.',
        );
      }
      if (usersByEmail.has(normalizedEmail)) {
        throw new ApiHttpError(409, 'EMAIL_EXISTS', 'An account with this email already exists.');
      }

      const now = new Date().toISOString();
      const merchantId = crypto.randomUUID();
      const userId = crypto.randomUUID();

      const merchant: MerchantRecord = {
        id: merchantId,
        name: trimmedName,
        ownerUserId: userId,
        planId: 'free',
        status: 'active',
        createdAt: now,
      };
      const user: MerchantUserRecord = {
        id: userId,
        merchantId,
        email: normalizedEmail,
        passwordHash: hashPassword(password),
        role: 'owner',
        createdAt: now,
      };

      merchants.set(merchantId, merchant);
      usersByEmail.set(normalizedEmail, user);
      subscriptions.set(merchantId, {
        merchantId,
        planId: 'free',
        billingStatus: 'active',
        updatedAt: now,
      });

      appendAudit(merchantId, userId, 'merchant.registered', 'merchant', merchantId, {
        businessName: trimmedName,
      });

      const token = issueAuthToken(
        { userId, merchantId, email: normalizedEmail, role: user.role },
        tokenSecret,
      );

      return {
        token,
        merchant,
        user: {
          id: user.id,
          email: user.email,
          role: user.role,
          merchantId: user.merchantId,
        },
      };
    },

    loginMerchant({ email, password }): AuthSuccessPayload {
      const normalizedEmail = normalizeEmail(email);
      const user = usersByEmail.get(normalizedEmail);
      if (!user || !verifyPassword(password, user.passwordHash)) {
        throw new ApiHttpError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
      }

      const merchant = merchants.get(user.merchantId);
      if (!merchant || merchant.status !== 'active') {
        throw new ApiHttpError(403, 'MERCHANT_INACTIVE', 'Merchant account is not active.');
      }

      appendAudit(merchant.id, user.id, 'merchant.login', 'session', user.id);

      const token = issueAuthToken(
        { userId: user.id, merchantId: merchant.id, email: user.email, role: user.role },
        tokenSecret,
      );

      return {
        token,
        merchant,
        user: {
          id: user.id,
          email: user.email,
          role: user.role,
          merchantId: user.merchantId,
        },
      };
    },

    getMerchantProfile(session): MerchantRecord {
      const merchant = merchants.get(session.merchantId);
      if (!merchant) {
        throw new ApiHttpError(404, 'MERCHANT_NOT_FOUND', 'Merchant account not found.');
      }
      return merchant;
    },

    listProducts(session): ProductRecord[] {
      return Array.from(products.values()).filter((p) => p.merchantId === session.merchantId);
    },

    getProduct(session, productId): ProductRecord {
      return requireOwnedProduct(session, productId);
    },

    createProduct(session, input): ProductRecord {
      const merchant = merchants.get(session.merchantId);
      if (!merchant || merchant.status !== 'active') {
        throw new ApiHttpError(401, 'ACCOUNT_UNAVAILABLE', 'Merchant account is unavailable.');
      }
      const sub = subscriptions.get(session.merchantId);
      if (sub?.billingStatus === 'canceled') {
        throw new ApiHttpError(
          402,
          'SUBSCRIPTION_INACTIVE',
          'Subscription is canceled. Reactivate billing to create products.',
        );
      }
      const entitlements = getPlanEntitlements(merchant.planId);
      const activeProductCount = Array.from(products.values()).filter(
        (p) => p.merchantId === session.merchantId && p.status !== 'archived',
      ).length;
      if (activeProductCount >= entitlements.maxProducts) {
        throw new ApiHttpError(
          402,
          'PLAN_LIMIT_EXCEEDED',
          `${entitlements.displayName} plan limit reached (${String(entitlements.maxProducts)} active products). Upgrade your plan to add more.`,
        );
      }
      const name = input.name.trim();
      const sku = input.sku.trim();
      if (!name) {
        throw new ApiHttpError(400, 'INVALID_PRODUCT_NAME', 'Product name is required.');
      }
      if (!sku) {
        throw new ApiHttpError(400, 'INVALID_SKU', 'Product SKU is required.');
      }
      if (!VALID_CATEGORIES.has(input.category)) {
        throw new ApiHttpError(400, 'INVALID_CATEGORY', `Unsupported category: ${input.category}`);
      }

      const duplicateSku = Array.from(products.values()).some(
        (p) => p.merchantId === session.merchantId && p.sku.toLowerCase() === sku.toLowerCase(),
      );
      if (duplicateSku) {
        throw new ApiHttpError(409, 'DUPLICATE_SKU', `SKU '${sku}' already exists for merchant.`);
      }

      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      const record: ProductRecord = {
        id,
        merchantId: session.merchantId,
        name,
        sku,
        category: input.category,
        description: (input.description ?? '').trim(),
        status: 'draft',
        activeAssetId: null,
        tryOnUrl: buildTryOnUrl(id, input.category),
        createdAt: now,
        updatedAt: now,
      };
      products.set(id, record);
      appendAudit(session.merchantId, session.userId, 'product.created', 'product', id, {
        name,
        sku,
        category: input.category,
      });

      return record;
    },

    updateProduct(session, productId, patch): ProductRecord {
      const existing = requireOwnedProduct(session, productId);
      const nextCategory = patch.category ?? existing.category;
      if (!VALID_CATEGORIES.has(nextCategory)) {
        throw new ApiHttpError(400, 'INVALID_CATEGORY', `Unsupported category: ${nextCategory}`);
      }

      const nextStatus = patch.status ?? existing.status;
      if (!VALID_STATUSES.has(nextStatus)) {
        throw new ApiHttpError(400, 'INVALID_STATUS', `Unsupported status: ${nextStatus}`);
      }

      if (nextStatus === 'published') {
        if (!existing.activeAssetId) {
          throw new ApiHttpError(
            400,
            'ASSET_REQUIRED_TO_PUBLISH',
            'Upload and map an approved GLB asset before publishing a product.',
          );
        }
        const activeAsset = assets.get(existing.activeAssetId);
        if (!activeAsset || activeAsset.status !== 'approved') {
          throw new ApiHttpError(
            400,
            'ASSET_NOT_APPROVED',
            'Only reviewed and approved GLB assets can be published.',
          );
        }
      }

      const nextName = patch.name !== undefined ? patch.name.trim() : existing.name;
      const nextSku = patch.sku !== undefined ? patch.sku.trim() : existing.sku;
      if (!nextName || !nextSku) {
        throw new ApiHttpError(400, 'INVALID_PRODUCT_FIELDS', 'Name and SKU cannot be empty.');
      }

      const updated: ProductRecord = {
        ...existing,
        name: nextName,
        sku: nextSku,
        category: nextCategory,
        description:
          patch.description !== undefined ? patch.description.trim() : existing.description,
        status: nextStatus,
        tryOnUrl: buildTryOnUrl(existing.id, nextCategory),
        updatedAt: new Date().toISOString(),
      };
      products.set(existing.id, updated);

      const action =
        existing.status !== updated.status ? `product.${updated.status}` : 'product.updated';
      appendAudit(session.merchantId, session.userId, action, 'product', existing.id, {
        status: updated.status,
      });

      return updated;
    },

    async deleteProduct(session, productId): Promise<void> {
      const existing = requireOwnedProduct(session, productId);
      products.delete(existing.id);

      for (const [assetId, asset] of assets.entries()) {
        if (asset.productId === existing.id && asset.merchantId === session.merchantId) {
          assets.delete(assetId);
          await storage.deleteObject(asset.storageKey);
        }
      }

      appendAudit(session.merchantId, session.userId, 'product.deleted', 'product', existing.id, {
        sku: existing.sku,
      });
    },

    listProductAssets(session, productId): AssetRecord[] {
      requireOwnedProduct(session, productId);
      return Array.from(assets.values())
        .filter((a) => a.merchantId === session.merchantId && a.productId === productId)
        .sort((a, b) => b.version - a.version);
    },

    async uploadAsset(session, input): Promise<AssetRecord> {
      const product = requireOwnedProduct(session, input.productId);
      validateUploadedGlb(input.filename, input.contentType, input.bytes);

      const existingVersions = Array.from(assets.values())
        .filter((a) => a.productId === product.id)
        .map((a) => a.version);
      const nextVersion = existingVersions.length > 0 ? Math.max(...existingVersions) + 1 : 1;

      const assetId = crypto.randomUUID();
      const safeFilename = sanitizeFilename(input.filename);
      const storageKey = `merchants/${session.merchantId}/${product.id}/v${String(nextVersion)}/${safeFilename}`;

      await storage.putObject(storageKey, input.bytes);

      const record: AssetRecord = {
        id: assetId,
        merchantId: session.merchantId,
        productId: product.id,
        filename: safeFilename,
        storageKey,
        byteLength: input.bytes.byteLength,
        format: 'glb',
        version: nextVersion,
        status: 'approved',
        sourceType: 'manual_upload',
        generationCostCents: 0,
        metadata: input.metadata ?? {},
        createdAt: new Date().toISOString(),
      };
      assets.set(assetId, record);

      products.set(product.id, {
        ...product,
        activeAssetId: assetId,
        updatedAt: new Date().toISOString(),
      });

      appendAudit(session.merchantId, session.userId, 'asset.uploaded', 'asset', assetId, {
        productId: product.id,
        version: nextVersion,
        byteLength: input.bytes.byteLength,
      });

      return record;
    },

    mapProductAsset(session, productId, assetId): ProductRecord {
      const product = requireOwnedProduct(session, productId);
      const asset = requireOwnedAsset(session, assetId);
      if (asset.productId !== product.id) {
        throw new ApiHttpError(
          400,
          'ASSET_PRODUCT_MISMATCH',
          'Asset does not belong to the specified product.',
        );
      }
      if (asset.status !== 'approved') {
        throw new ApiHttpError(
          400,
          'ASSET_NOT_APPROVED',
          'Draft or archived assets must be approved before mapping to a product.',
        );
      }

      const updated: ProductRecord = {
        ...product,
        activeAssetId: asset.id,
        updatedAt: new Date().toISOString(),
      };
      products.set(product.id, updated);

      appendAudit(
        session.merchantId,
        session.userId,
        'product.asset_mapped',
        'product',
        product.id,
        {
          assetId: asset.id,
          version: asset.version,
        },
      );

      return updated;
    },

    listAiProviders(): ProviderQuote[] {
      return providerRegistry.listProviderQuotes();
    },

    listProductPhotos(
      session,
      productId,
    ): { photos: ProductPhotoRecord[]; angleCoverage: MultiAngleCoverageReport } {
      requireOwnedProduct(session, productId);
      const list = Array.from(photos.values())
        .filter((p) => p.merchantId === session.merchantId && p.productId === productId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return {
        photos: list,
        angleCoverage: evaluateAngleCoverage(list.map((p) => p.angleTag)),
      };
    },

    async uploadProductPhoto(session, input): Promise<ProductPhotoRecord> {
      const product = requireOwnedProduct(session, input.productId);
      const angleTag: PhotoAngleTag = input.angleTag ?? 'front';
      if (!VALID_ANGLE_TAGS.has(angleTag)) {
        throw new ApiHttpError(400, 'INVALID_ANGLE_TAG', `Unsupported angle tag: ${angleTag}`);
      }

      const inspection = inspectProductPhoto(input.filename, input.bytes, input.contentType);
      if (!inspection.valid || !inspection.mimeType) {
        throw new ApiHttpError(
          400,
          'INVALID_PRODUCT_PHOTO',
          inspection.errors[0] ?? 'Uploaded photo failed quality verification.',
        );
      }

      const photoId = crypto.randomUUID();
      const base = input.filename.split(/[/\\]/).pop() ?? 'photo.png';
      const safeName = base.replace(/[^a-zA-Z0-9._-]/g, '_');
      const storageKey = `merchants/${session.merchantId}/${product.id}/photos/${photoId}-${safeName}`;
      await storage.putObject(storageKey, input.bytes);

      const record: ProductPhotoRecord = {
        id: photoId,
        merchantId: session.merchantId,
        productId: product.id,
        filename: safeName,
        mimeType: inspection.mimeType,
        storageKey,
        byteLength: input.bytes.byteLength,
        width: inspection.width,
        height: inspection.height,
        angleTag,
        qualityScore: inspection.qualityScore,
        warnings: inspection.warnings,
        createdAt: new Date().toISOString(),
      };
      photos.set(photoId, record);

      appendAudit(session.merchantId, session.userId, 'photo.uploaded', 'photo', photoId, {
        productId: product.id,
        angleTag,
        width: inspection.width,
        height: inspection.height,
        qualityScore: inspection.qualityScore,
      });

      return record;
    },

    listGenerationJobs(
      session,
      productId,
    ): { jobs: AssetGenerationJobRecord[]; angleCoverage: MultiAngleCoverageReport } {
      requireOwnedProduct(session, productId);
      const productPhotos = Array.from(photos.values()).filter(
        (p) => p.merchantId === session.merchantId && p.productId === productId,
      );
      const jobList = Array.from(generationJobs.values())
        .filter((j) => j.merchantId === session.merchantId && j.productId === productId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return {
        jobs: jobList,
        angleCoverage: evaluateAngleCoverage(productPhotos.map((p) => p.angleTag)),
      };
    },

    enqueueGenerationJob(session, input): AssetGenerationJobRecord {
      const merchant = merchants.get(session.merchantId);
      if (!merchant || merchant.status !== 'active') {
        throw new ApiHttpError(401, 'ACCOUNT_UNAVAILABLE', 'Merchant account is unavailable.');
      }
      const entitlements = getPlanEntitlements(merchant.planId);
      const jobsForMerchant = Array.from(generationJobs.values()).filter(
        (j) => j.merchantId === session.merchantId,
      ).length;
      if (jobsForMerchant >= entitlements.maxAiJobsPerMonth) {
        throw new ApiHttpError(
          402,
          'PLAN_LIMIT_EXCEEDED',
          `${entitlements.displayName} plan AI generation limit reached (${String(entitlements.maxAiJobsPerMonth)} jobs).`,
        );
      }

      const product = requireOwnedProduct(session, input.productId);
      const providerId: GenerationProviderId = input.provider ?? 'local_draft';
      if (!VALID_PROVIDERS.has(providerId)) {
        throw new ApiHttpError(
          400,
          'INVALID_PROVIDER',
          `Unsupported 3D generation provider: ${providerId}`,
        );
      }

      const productPhotos = Array.from(photos.values()).filter(
        (p) => p.merchantId === session.merchantId && p.productId === product.id,
      );
      const selectedPhotos =
        input.photoIds && input.photoIds.length > 0
          ? productPhotos.filter((p) => input.photoIds?.includes(p.id))
          : productPhotos;

      if (selectedPhotos.length === 0) {
        throw new ApiHttpError(
          400,
          'PHOTO_REQUIRED_FOR_GENERATION',
          'Upload at least one validated product photo before starting 3D draft generation.',
        );
      }

      const providerQuote = providerRegistry.getProvider(providerId).getQuote();
      if (providerQuote.requiresExternalKey && !providerQuote.configured) {
        throw new ApiHttpError(
          400,
          'PROVIDER_NOT_CONFIGURED',
          `${providerQuote.displayName} is not configured on this server.`,
        );
      }

      const angleCoverage = evaluateAngleCoverage(selectedPhotos.map((p) => p.angleTag));
      const now = new Date().toISOString();
      const applyBlenderCleanup = input.applyBlenderCleanup ?? true;

      const job: AssetGenerationJobRecord = {
        id: crypto.randomUUID(),
        merchantId: session.merchantId,
        productId: product.id,
        provider: providerId,
        status: 'queued',
        sourcePhotoIds: selectedPhotos.map((p) => p.id),
        estimatedCostCents: providerQuote.estimatedCostCents,
        actualCostCents: 0,
        cleanupApplied: applyBlenderCleanup,
        blenderCleanupCommand: null,
        warnings: [...angleCoverage.warnings],
        resultAssetId: null,
        reviewNotes: '',
        errorMessage: null,
        createdAt: now,
        updatedAt: now,
      };
      generationJobs.set(job.id, job);

      appendAudit(
        session.merchantId,
        session.userId,
        'generation.queued',
        'generation_job',
        job.id,
        {
          productId: product.id,
          provider: providerId,
          estimatedCostCents: providerQuote.estimatedCostCents,
          sourcePhotoCount: selectedPhotos.length,
        },
      );

      void processGenerationJob(
        job.id,
        session.userId,
        applyBlenderCleanup,
        selectedPhotos,
        angleCoverage,
      );

      return job;
    },

    approveGenerationJob(
      session,
      jobId,
      options = {},
    ): { job: AssetGenerationJobRecord; asset: AssetRecord; product: ProductRecord } {
      const existing = requireOwnedGenerationJob(session, jobId);
      if (existing.status !== 'awaiting_review' || !existing.resultAssetId) {
        throw new ApiHttpError(
          400,
          'JOB_NOT_READY_FOR_REVIEW',
          'Only completed draft jobs awaiting review can be approved.',
        );
      }

      const draftAsset = assets.get(existing.resultAssetId);
      if (!draftAsset) {
        throw new ApiHttpError(404, 'ASSET_NOT_FOUND', 'Generated draft asset could not be found.');
      }

      const approvedAsset: AssetRecord = {
        ...draftAsset,
        status: 'approved',
        metadata: {
          ...draftAsset.metadata,
          approvedByUserId: session.userId,
          approvedAt: new Date().toISOString(),
        },
      };
      assets.set(approvedAsset.id, approvedAsset);

      const product = requireOwnedProduct(session, existing.productId);
      const shouldMap = options.mapToProduct ?? true;
      const updatedProduct: ProductRecord = shouldMap
        ? {
            ...product,
            activeAssetId: approvedAsset.id,
            updatedAt: new Date().toISOString(),
          }
        : product;
      if (shouldMap) {
        products.set(product.id, updatedProduct);
      }

      const updatedJob: AssetGenerationJobRecord = {
        ...existing,
        status: 'approved',
        reviewNotes: options.reviewNotes?.trim() || 'Approved by merchant review.',
        updatedAt: new Date().toISOString(),
      };
      generationJobs.set(updatedJob.id, updatedJob);

      appendAudit(
        session.merchantId,
        session.userId,
        'generation.approved',
        'generation_job',
        updatedJob.id,
        {
          productId: product.id,
          assetId: approvedAsset.id,
          mappedToProduct: shouldMap,
          costCents: updatedJob.actualCostCents,
        },
      );

      return { job: updatedJob, asset: approvedAsset, product: updatedProduct };
    },

    rejectGenerationJob(
      session,
      jobId,
      options = {},
    ): { job: AssetGenerationJobRecord; asset: AssetRecord | null } {
      const existing = requireOwnedGenerationJob(session, jobId);
      if (existing.status !== 'awaiting_review' && existing.status !== 'approved') {
        throw new ApiHttpError(
          400,
          'JOB_NOT_REJECTABLE',
          'Only generated jobs awaiting review or previously approved can be rejected.',
        );
      }

      let archivedAsset: AssetRecord | null = null;
      if (existing.resultAssetId) {
        const currentAsset = assets.get(existing.resultAssetId);
        if (currentAsset) {
          archivedAsset = {
            ...currentAsset,
            status: 'archived',
          };
          assets.set(archivedAsset.id, archivedAsset);

          const product = products.get(existing.productId);
          if (product?.activeAssetId === archivedAsset.id) {
            products.set(product.id, {
              ...product,
              activeAssetId: null,
              status: product.status === 'published' ? 'draft' : product.status,
              updatedAt: new Date().toISOString(),
            });
          }
        }
      }

      const updatedJob: AssetGenerationJobRecord = {
        ...existing,
        status: 'rejected',
        reviewNotes: options.reviewNotes?.trim() || 'Rejected during merchant review.',
        updatedAt: new Date().toISOString(),
      };
      generationJobs.set(updatedJob.id, updatedJob);

      appendAudit(
        session.merchantId,
        session.userId,
        'generation.rejected',
        'generation_job',
        updatedJob.id,
        {
          productId: existing.productId,
          resultAssetId: existing.resultAssetId,
          reviewNotes: updatedJob.reviewNotes,
        },
      );

      return { job: updatedJob, asset: archivedAsset };
    },

    listIntegrations(session): IntegrationRecord[] {
      return Array.from(integrations.values())
        .filter((entry) => entry.merchantId === session.merchantId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },

    createIntegration(session, input): IntegrationRecord {
      const merchant = merchants.get(session.merchantId);
      if (!merchant || merchant.status !== 'active') {
        throw new ApiHttpError(401, 'ACCOUNT_UNAVAILABLE', 'Merchant account is unavailable.');
      }
      const entitlements = getPlanEntitlements(merchant.planId);
      const integrationsCount = Array.from(integrations.values()).filter(
        (entry) => entry.merchantId === session.merchantId,
      ).length;
      if (integrationsCount >= entitlements.maxIntegrations) {
        throw new ApiHttpError(
          402,
          'PLAN_LIMIT_EXCEEDED',
          `${entitlements.displayName} plan allows up to ${String(entitlements.maxIntegrations)} storefront origin(s).`,
        );
      }

      if (!VALID_PLATFORMS.has(input.platform)) {
        throw new ApiHttpError(
          400,
          'INVALID_PLATFORM',
          `Unsupported integration platform: ${input.platform}`,
        );
      }
      const allowedOrigin = normalizeOriginUrl(input.allowedOrigin);
      const displayMode = input.displayMode ?? 'modal';
      if (!VALID_DISPLAY_MODES.has(displayMode)) {
        throw new ApiHttpError(
          400,
          'INVALID_DISPLAY_MODE',
          `Unsupported display mode: ${displayMode}`,
        );
      }

      const duplicate = Array.from(integrations.values()).some(
        (entry) => entry.merchantId === session.merchantId && entry.allowedOrigin === allowedOrigin,
      );
      if (duplicate) {
        throw new ApiHttpError(
          409,
          'DUPLICATE_ORIGIN',
          `Origin ${allowedOrigin} is already configured for your account.`,
        );
      }

      const now = new Date().toISOString();
      const record: IntegrationRecord = {
        id: crypto.randomUUID(),
        merchantId: session.merchantId,
        platform: input.platform,
        allowedOrigin,
        label: input.label?.trim() || `${input.platform.toUpperCase()} (${allowedOrigin})`,
        displayMode,
        status: 'active',
        createdAt: now,
        updatedAt: now,
      };
      integrations.set(record.id, record);

      appendAudit(
        session.merchantId,
        session.userId,
        'integration.created',
        'integration',
        record.id,
        {
          platform: record.platform,
          allowedOrigin: record.allowedOrigin,
          displayMode: record.displayMode,
        },
      );

      return record;
    },

    updateIntegration(session, integrationId, patch): IntegrationRecord {
      const existing = requireOwnedIntegration(session, integrationId);
      if (patch.displayMode !== undefined && !VALID_DISPLAY_MODES.has(patch.displayMode)) {
        throw new ApiHttpError(
          400,
          'INVALID_DISPLAY_MODE',
          `Unsupported display mode: ${patch.displayMode}`,
        );
      }
      if (patch.status !== undefined && !VALID_INTEGRATION_STATUSES.has(patch.status)) {
        throw new ApiHttpError(
          400,
          'INVALID_INTEGRATION_STATUS',
          `Unsupported integration status: ${patch.status}`,
        );
      }

      const updated: IntegrationRecord = {
        ...existing,
        label: patch.label !== undefined ? patch.label.trim() : existing.label,
        displayMode: patch.displayMode ?? existing.displayMode,
        status: patch.status ?? existing.status,
        updatedAt: new Date().toISOString(),
      };
      integrations.set(updated.id, updated);

      appendAudit(
        session.merchantId,
        session.userId,
        'integration.updated',
        'integration',
        updated.id,
        {
          displayMode: updated.displayMode,
          status: updated.status,
        },
      );

      return updated;
    },

    deleteIntegration(session, integrationId): void {
      const existing = requireOwnedIntegration(session, integrationId);
      integrations.delete(existing.id);

      appendAudit(
        session.merchantId,
        session.userId,
        'integration.deleted',
        'integration',
        existing.id,
        {
          allowedOrigin: existing.allowedOrigin,
          platform: existing.platform,
        },
      );
    },

    async getAssetDownload(
      assetId,
      session,
      originContext,
    ): Promise<{ asset: AssetRecord; bytes: Uint8Array; corsOrigin: string }> {
      const asset = assets.get(assetId);
      if (!asset) {
        throw new ApiHttpError(404, 'ASSET_NOT_FOUND', 'Asset not found.');
      }

      const product = products.get(asset.productId);
      const isPublishedActive =
        product?.status === 'published' && product.activeAssetId === asset.id;

      let corsOrigin = originContext?.requestOrigin?.trim() || '*';

      if (!isPublishedActive) {
        if (!session) {
          throw new ApiHttpError(
            401,
            'UNAUTHORIZED',
            'Authentication required for private assets.',
          );
        }
        if (asset.merchantId !== session.merchantId) {
          throw new ApiHttpError(
            403,
            'FORBIDDEN_TENANT_ACCESS',
            'Asset belongs to another tenant.',
          );
        }
      } else if (!session) {
        corsOrigin = resolvePublicCorsOrigin(asset.merchantId, originContext);
      }

      const bytes = await storage.getObject(asset.storageKey);
      if (!bytes) {
        throw new ApiHttpError(404, 'OBJECT_MISSING', 'Stored asset binary is unavailable.');
      }
      return { asset, bytes, corsOrigin };
    },

    getPublicProductConfig(
      productId,
      originContext,
    ): { config: PublicProductConfig; corsOrigin: string } {
      const product = products.get(productId);
      if (!product || product.status !== 'published' || !product.activeAssetId) {
        throw new ApiHttpError(
          404,
          'PUBLISHED_PRODUCT_NOT_FOUND',
          'Published try-on product not found.',
        );
      }

      const asset = assets.get(product.activeAssetId);
      if (!asset || asset.status !== 'approved') {
        throw new ApiHttpError(404, 'PUBLISHED_ASSET_NOT_FOUND', 'Approved GLB asset unavailable.');
      }

      const corsOrigin = resolvePublicCorsOrigin(product.merchantId, originContext);

      return {
        config: {
          productId: product.id,
          name: product.name,
          sku: product.sku,
          category: product.category,
          description: product.description,
          asset: {
            id: asset.id,
            version: asset.version,
            downloadUrl: `/api/assets/${encodeURIComponent(asset.id)}/download`,
            metadata: asset.metadata,
          },
        },
        corsOrigin,
      };
    },

    recordUsageEvent(
      { productId, eventType, sessionId },
      originContext,
    ): { event: UsageEventRecord; corsOrigin: string } {
      if (!VALID_EVENTS.has(eventType)) {
        throw new ApiHttpError(400, 'INVALID_EVENT_TYPE', `Unsupported usage event: ${eventType}`);
      }
      const product = products.get(productId);
      if (!product || product.status !== 'published') {
        throw new ApiHttpError(404, 'PUBLISHED_PRODUCT_NOT_FOUND', 'Published product not found.');
      }
      const merchant = merchants.get(product.merchantId);
      const entitlements = getPlanEntitlements(merchant?.planId ?? 'free');
      const merchantEvents = usageEvents.filter(
        (ev) => ev.merchantId === product.merchantId,
      ).length;
      if (merchantEvents >= entitlements.maxMonthlyWidgetEvents) {
        throw new ApiHttpError(
          402,
          'PLAN_LIMIT_EXCEEDED',
          `${entitlements.displayName} plan monthly widget event allowance (${String(entitlements.maxMonthlyWidgetEvents)}) exceeded.`,
        );
      }
      const corsOrigin = resolvePublicCorsOrigin(product.merchantId, originContext);
      const trimmedSession = sessionId.trim();
      if (!trimmedSession) {
        throw new ApiHttpError(400, 'INVALID_SESSION_ID', 'sessionId is required.');
      }

      const event: UsageEventRecord = {
        id: crypto.randomUUID(),
        merchantId: product.merchantId,
        productId: product.id,
        eventType,
        sessionId: trimmedSession,
        createdAt: new Date().toISOString(),
      };
      usageEvents.push(event);
      return { event, corsOrigin };
    },

    getMerchantAnalytics(session): MerchantAnalyticsSummary {
      const merchantProducts = Array.from(products.values()).filter(
        (p) => p.merchantId === session.merchantId,
      );
      const summaryMap = new Map<string, ProductUsageSummary>();
      for (const product of merchantProducts) {
        summaryMap.set(product.id, {
          productId: product.id,
          productName: product.name,
          tryonOpens: 0,
          widgetOpens: 0,
          cameraStarts: 0,
          tryonSessions: 0,
          snapshotsSaved: 0,
          viewer3DOpens: 0,
        });
      }

      let totalEvents = 0;
      let totalTryonOpens = 0;
      let totalWidgetOpens = 0;
      let totalCameraStarts = 0;
      let totalTryonSessions = 0;
      let totalSnapshotsSaved = 0;
      let totalViewer3DOpens = 0;

      for (const ev of usageEvents) {
        if (ev.merchantId !== session.merchantId) {
          continue;
        }
        totalEvents += 1;
        const entry = summaryMap.get(ev.productId);
        switch (ev.eventType) {
          case 'tryon_open':
            totalTryonOpens += 1;
            if (entry) entry.tryonOpens += 1;
            break;
          case 'widget_open':
            totalWidgetOpens += 1;
            if (entry) entry.widgetOpens += 1;
            break;
          case 'camera_start':
            totalCameraStarts += 1;
            if (entry) entry.cameraStarts += 1;
            break;
          case 'tryon_session':
            totalTryonSessions += 1;
            if (entry) entry.tryonSessions += 1;
            break;
          case 'snapshot_saved':
            totalSnapshotsSaved += 1;
            if (entry) entry.snapshotsSaved += 1;
            break;
          case 'viewer_3d_open':
            totalViewer3DOpens += 1;
            if (entry) entry.viewer3DOpens += 1;
            break;
        }
      }

      let totalGenerationJobs = 0;
      let totalGenerationCostCents = 0;
      for (const job of generationJobs.values()) {
        if (job.merchantId !== session.merchantId) {
          continue;
        }
        totalGenerationJobs += 1;
        totalGenerationCostCents += job.actualCostCents;
      }

      return {
        merchantId: session.merchantId,
        totalEvents,
        totalTryonOpens,
        totalWidgetOpens,
        totalCameraStarts,
        totalTryonSessions,
        totalSnapshotsSaved,
        totalViewer3DOpens,
        totalGenerationJobs,
        totalGenerationCostCents,
        byProduct: Array.from(summaryMap.values()),
      };
    },

    getMerchantEntitlements(session): MerchantEntitlementSummary {
      const merchant = merchants.get(session.merchantId);
      if (!merchant) {
        throw new ApiHttpError(404, 'MERCHANT_NOT_FOUND', 'Merchant account not found.');
      }
      const sub = subscriptions.get(session.merchantId);
      const plan = getPlanEntitlements(merchant.planId);
      const productsUsed = Array.from(products.values()).filter(
        (p) => p.merchantId === session.merchantId && p.status !== 'archived',
      ).length;
      const aiJobsThisMonth = Array.from(generationJobs.values()).filter(
        (j) => j.merchantId === session.merchantId,
      ).length;
      const integrationsUsed = Array.from(integrations.values()).filter(
        (i) => i.merchantId === session.merchantId,
      ).length;
      const widgetEventsThisMonth = usageEvents.filter(
        (e) => e.merchantId === session.merchantId,
      ).length;

      return {
        merchantId: session.merchantId,
        plan,
        billingStatus: sub?.billingStatus ?? 'active',
        usage: {
          productsUsed,
          aiJobsThisMonth,
          integrationsUsed,
          widgetEventsThisMonth,
        },
        retentionDays,
      };
    },

    processBillingWebhook(
      rawBody,
      signatureHeader,
    ): {
      processed: boolean;
      duplicate: boolean;
      merchantId?: string;
      planId?: MerchantPlanId;
      billingStatus?: BillingStatus;
    } {
      if (!billingWebhookSecret) {
        throw new ApiHttpError(
          503,
          'BILLING_WEBHOOK_NOT_CONFIGURED',
          'Billing webhook verification secret is not configured on this server.',
        );
      }

      if (!verifyBillingWebhookSignature(rawBody, signatureHeader, billingWebhookSecret)) {
        throw new ApiHttpError(
          401,
          'INVALID_WEBHOOK_SIGNATURE',
          'Invalid or expired billing webhook signature.',
        );
      }

      let parsed: Record<string, unknown>;
      try {
        const rawParsed: unknown = JSON.parse(rawBody);
        if (!rawParsed || typeof rawParsed !== 'object' || Array.isArray(rawParsed)) {
          throw new Error('Webhook payload must be a JSON object.');
        }
        parsed = rawParsed as Record<string, unknown>;
      } catch {
        throw new ApiHttpError(400, 'INVALID_WEBHOOK_JSON', 'Malformed webhook JSON payload.');
      }

      const eventId = typeof parsed.eventId === 'string' ? parsed.eventId.trim() : '';
      const eventType = typeof parsed.eventType === 'string' ? parsed.eventType.trim() : '';
      const merchantId = typeof parsed.merchantId === 'string' ? parsed.merchantId.trim() : '';
      const rawPlanId = typeof parsed.planId === 'string' ? parsed.planId.trim() : '';
      const rawStatus =
        typeof parsed.billingStatus === 'string' ? parsed.billingStatus.trim() : 'active';

      if (!eventId || !eventType || !merchantId || !isValidPlanId(rawPlanId)) {
        throw new ApiHttpError(
          400,
          'INVALID_WEBHOOK_FIELDS',
          'Webhook requires valid eventId, eventType, merchantId, and planId.',
        );
      }

      const billingStatus: BillingStatus =
        rawStatus === 'past_due' || rawStatus === 'canceled' || rawStatus === 'trialing'
          ? rawStatus
          : 'active';

      if (processedWebhookEvents.has(eventId)) {
        return {
          processed: true,
          duplicate: true,
          merchantId,
          planId: rawPlanId,
          billingStatus,
        };
      }

      const merchant = merchants.get(merchantId);
      if (!merchant) {
        throw new ApiHttpError(404, 'MERCHANT_NOT_FOUND', 'Target merchant for webhook not found.');
      }

      processedWebhookEvents.add(eventId);
      const now = new Date().toISOString();
      merchants.set(merchantId, {
        ...merchant,
        planId: rawPlanId,
      });
      subscriptions.set(merchantId, {
        merchantId,
        planId: rawPlanId,
        billingStatus,
        updatedAt: now,
      });

      appendAudit(
        merchantId,
        merchant.ownerUserId,
        'billing.webhook_processed',
        'billing',
        eventId,
        {
          eventType,
          planId: rawPlanId,
          billingStatus,
        },
      );

      return {
        processed: true,
        duplicate: false,
        merchantId,
        planId: rawPlanId,
        billingStatus,
      };
    },

    purgeExpiredUsageEvents(
      maxAgeDays = retentionDays,
      nowMs = Date.now(),
    ): { purgedCount: number } {
      const cutoffMs = nowMs - Math.max(1, maxAgeDays) * 24 * 60 * 60 * 1000;
      let purgedCount = 0;
      for (let i = usageEvents.length - 1; i >= 0; i -= 1) {
        const entry = usageEvents[i];
        if (!entry) {
          continue;
        }
        const ts = Date.parse(entry.createdAt);
        if (Number.isFinite(ts) && ts < cutoffMs) {
          usageEvents.splice(i, 1);
          purgedCount += 1;
        }
      }
      return { purgedCount };
    },

    async deleteMerchantAccount(
      session,
      confirmBusinessName,
    ): Promise<{ deletedMerchantId: string; deletedObjects: number }> {
      const merchant = merchants.get(session.merchantId);
      if (!merchant) {
        throw new ApiHttpError(404, 'MERCHANT_NOT_FOUND', 'Merchant account not found.');
      }
      if (session.role !== 'owner') {
        throw new ApiHttpError(
          403,
          'FORBIDDEN_ROLE',
          'Only account owners may delete merchant data.',
        );
      }
      if (confirmBusinessName.trim() !== merchant.name) {
        throw new ApiHttpError(
          400,
          'CONFIRMATION_MISMATCH',
          'Business name confirmation does not match.',
        );
      }

      let deletedObjects = 0;
      for (const [assetId, asset] of assets.entries()) {
        if (asset.merchantId === merchant.id) {
          await storage.deleteObject(asset.storageKey);
          assets.delete(assetId);
          deletedObjects += 1;
        }
      }
      for (const [photoId, photo] of photos.entries()) {
        if (photo.merchantId === merchant.id) {
          await storage.deleteObject(photo.storageKey);
          photos.delete(photoId);
          deletedObjects += 1;
        }
      }

      for (const [productId, product] of products.entries()) {
        if (product.merchantId === merchant.id) {
          products.delete(productId);
        }
      }
      for (const [jobId, job] of generationJobs.entries()) {
        if (job.merchantId === merchant.id) {
          generationJobs.delete(jobId);
        }
      }
      for (const [integrationId, integration] of integrations.entries()) {
        if (integration.merchantId === merchant.id) {
          integrations.delete(integrationId);
        }
      }
      for (let i = usageEvents.length - 1; i >= 0; i -= 1) {
        if (usageEvents[i]?.merchantId === merchant.id) {
          usageEvents.splice(i, 1);
        }
      }
      for (let i = auditLogs.length - 1; i >= 0; i -= 1) {
        if (auditLogs[i]?.merchantId === merchant.id) {
          auditLogs.splice(i, 1);
        }
      }
      for (const [emailKey, user] of usersByEmail.entries()) {
        if (user.merchantId === merchant.id) {
          usersByEmail.delete(emailKey);
        }
      }

      subscriptions.delete(merchant.id);
      merchants.delete(merchant.id);

      return { deletedMerchantId: merchant.id, deletedObjects };
    },

    listAuditLogs(session): AuditLogRecord[] {
      return auditLogs.filter((log) => log.merchantId === session.merchantId);
    },
  };
}

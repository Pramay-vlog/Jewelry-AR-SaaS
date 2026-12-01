import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import type { GenerationProviderId } from './aiAssetWorker.ts';
import { verifyAuthToken } from './auth.ts';
import { type ApiMonitor, createApiMonitor } from './monitoring.ts';
import type { PhotoAngleTag } from './photoInspector.ts';
import {
  createSlidingWindowRateLimiter,
  DEFAULT_RATE_LIMITS,
  type RateLimiter,
  type RateLimitRule,
} from './rateLimiter.ts';
import { ApiHttpError, type SaasService } from './service.ts';
import type {
  ApiSession,
  IntegrationPlatform,
  IntegrationStatus,
  ProductCategory,
  ProductStatus,
  UsageEventType,
  WidgetDisplayMode,
} from './types.ts';

const MAX_JSON_BODY_BYTES = 1024 * 1024;
const MAX_UPLOAD_BODY_BYTES = 16 * 1024 * 1024;

export interface ApiServerOptions {
  tokenSecret: string;
  allowedOrigin?: string;
  widgetOrigin?: string;
  rateLimiter?: RateLimiter;
  monitor?: ApiMonitor;
  rateLimitOverrides?: Partial<{
    auth: RateLimitRule;
    aiGeneration: RateLimitRule;
    publicApi: RateLimitRule;
    generalApi: RateLimitRule;
  }>;
}

function writeJson(
  res: ServerResponse,
  statusCode: number,
  body: unknown,
  allowedOrigin: string,
): void {
  const payload = JSON.stringify(body);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    Vary: 'Origin',
    'Access-Control-Allow-Origin': allowedOrigin,
    'Access-Control-Allow-Headers':
      'Content-Type, Authorization, X-Asset-Filename, X-Photo-Filename, X-Photo-Angle, X-Storefront-Origin',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
  });
  res.end(payload);
}

function extractRequestOrigin(req: IncomingMessage): string | null {
  const originHeader = req.headers.origin;
  if (typeof originHeader === 'string' && originHeader.trim()) {
    return originHeader.trim();
  }
  const refererHeader = req.headers.referer;
  if (typeof refererHeader === 'string' && refererHeader.trim()) {
    try {
      return new URL(refererHeader.trim()).origin;
    } catch {
      return null;
    }
  }
  return null;
}

function extractEmbedOrigin(req: IncomingMessage, url: URL): string | null {
  const queryOrigin = url.searchParams.get('embedOrigin');
  if (queryOrigin?.trim()) {
    return queryOrigin.trim();
  }
  const headerOrigin = req.headers['x-storefront-origin'];
  if (typeof headerOrigin === 'string' && headerOrigin.trim()) {
    return headerOrigin.trim();
  }
  return null;
}

async function readRequestBytes(req: IncomingMessage, maxBytes: number): Promise<Uint8Array> {
  const chunks: Buffer[] = [];
  let total = 0;

  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array);
    total += buf.byteLength;
    if (total > maxBytes) {
      throw new ApiHttpError(
        413,
        'PAYLOAD_TOO_LARGE',
        `Request body exceeds ${String(maxBytes)} bytes.`,
      );
    }
    chunks.push(buf);
  }

  return new Uint8Array(Buffer.concat(chunks, total));
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const bytes = await readRequestBytes(req, MAX_JSON_BODY_BYTES);
  if (bytes.byteLength === 0) {
    return {};
  }
  try {
    const parsed: unknown = JSON.parse(Buffer.from(bytes).toString('utf8'));
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      throw new ApiHttpError(400, 'INVALID_JSON', 'Request body must be a JSON object.');
    }
    return parsed as Record<string, unknown>;
  } catch (err) {
    if (err instanceof ApiHttpError) {
      throw err;
    }
    throw new ApiHttpError(400, 'INVALID_JSON', 'Malformed JSON request body.');
  }
}

function readBearerToken(req: IncomingMessage): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return null;
  }
  const token = header.slice('Bearer '.length).trim();
  return token.length > 0 ? token : null;
}

function requireSession(req: IncomingMessage, tokenSecret: string): ApiSession {
  const token = readBearerToken(req);
  if (!token) {
    throw new ApiHttpError(401, 'UNAUTHORIZED', 'Missing Bearer authentication token.');
  }
  const session = verifyAuthToken(token, tokenSecret);
  if (!session) {
    throw new ApiHttpError(401, 'INVALID_TOKEN', 'Authentication token is invalid or expired.');
  }
  return session;
}

function asString(value: unknown, fieldName: string): string {
  if (typeof value !== 'string') {
    throw new ApiHttpError(400, 'INVALID_FIELD', `${fieldName} must be a string.`);
  }
  return value;
}

export function createApiRequestListener(
  service: SaasService,
  options: ApiServerOptions,
): (req: IncomingMessage, res: ServerResponse) => Promise<void> {
  const allowedOrigin = options.allowedOrigin ?? '*';
  const rateLimiter = options.rateLimiter ?? createSlidingWindowRateLimiter();
  const monitor = options.monitor ?? createApiMonitor();
  const rateRules = {
    auth: options.rateLimitOverrides?.auth ?? DEFAULT_RATE_LIMITS.auth,
    aiGeneration: options.rateLimitOverrides?.aiGeneration ?? DEFAULT_RATE_LIMITS.aiGeneration,
    publicApi: options.rateLimitOverrides?.publicApi ?? DEFAULT_RATE_LIMITS.publicApi,
    generalApi: options.rateLimitOverrides?.generalApi ?? DEFAULT_RATE_LIMITS.generalApi,
  };

  const enforceRateLimit = (
    req: IncomingMessage,
    res: ServerResponse,
    tier: keyof typeof rateRules,
  ) => {
    const clientIp = req.socket.remoteAddress ?? 'local';
    const decision = rateLimiter.consume(`${tier}:${clientIp}`, rateRules[tier]);
    if (!decision.allowed) {
      res.setHeader('Retry-After', String(decision.retryAfterSeconds));
      throw new ApiHttpError(
        429,
        'RATE_LIMIT_EXCEEDED',
        `Rate limit exceeded for ${tier}. Retry after ${String(decision.retryAfterSeconds)}s.`,
      );
    }
  };

  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const method = (req.method ?? 'GET').toUpperCase();
    const url = new URL(req.url ?? '/', 'http://localhost');
    const pathname = url.pathname;

    if (method === 'OPTIONS') {
      res.writeHead(204, {
        Vary: 'Origin',
        'Access-Control-Allow-Origin': allowedOrigin,
        'Access-Control-Allow-Headers':
          'Content-Type, Authorization, X-Asset-Filename, X-Photo-Filename, X-Photo-Angle, X-Storefront-Origin, Stripe-Signature, X-Billing-Signature',
        'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
      });
      res.end();
      return;
    }

    monitor.recordRequest();

    try {
      if (method === 'GET' && pathname === '/api/health') {
        const summary = monitor.getSummary();
        writeJson(
          res,
          200,
          {
            ok: true,
            service: 'jewelry-ar-saas-api',
            status: 'healthy',
            uptimeSeconds: summary.uptimeSeconds,
            totalRequests: summary.totalRequests,
            totalErrors: summary.totalErrors,
          },
          allowedOrigin,
        );
        return;
      }

      if (pathname.startsWith('/api/auth/')) {
        enforceRateLimit(req, res, 'auth');
      } else if (pathname.startsWith('/api/public/')) {
        enforceRateLimit(req, res, 'publicApi');
      } else if (pathname.endsWith('/generate-3d')) {
        enforceRateLimit(req, res, 'aiGeneration');
      } else {
        enforceRateLimit(req, res, 'generalApi');
      }

      if (method === 'POST' && pathname === '/api/auth/register') {
        const body = await readJsonBody(req);
        const result = service.registerMerchant({
          email: asString(body.email, 'email'),
          password: asString(body.password, 'password'),
          businessName: asString(body.businessName, 'businessName'),
        });
        writeJson(res, 201, result, allowedOrigin);
        return;
      }

      if (method === 'POST' && pathname === '/api/auth/login') {
        const body = await readJsonBody(req);
        const result = service.loginMerchant({
          email: asString(body.email, 'email'),
          password: asString(body.password, 'password'),
        });
        writeJson(res, 200, result, allowedOrigin);
        return;
      }

      if (method === 'GET' && pathname === '/api/auth/me') {
        const session = requireSession(req, options.tokenSecret);
        const merchant = service.getMerchantProfile(session);
        writeJson(res, 200, { session, merchant }, allowedOrigin);
        return;
      }

      if (method === 'GET' && pathname === '/api/products') {
        const session = requireSession(req, options.tokenSecret);
        writeJson(res, 200, { products: service.listProducts(session) }, allowedOrigin);
        return;
      }

      if (method === 'POST' && pathname === '/api/products') {
        const session = requireSession(req, options.tokenSecret);
        const body = await readJsonBody(req);
        const product = service.createProduct(session, {
          name: asString(body.name, 'name'),
          sku: asString(body.sku, 'sku'),
          category: asString(body.category, 'category') as ProductCategory,
          description: typeof body.description === 'string' ? body.description : undefined,
        });
        writeJson(res, 201, { product }, allowedOrigin);
        return;
      }

      const productMatch = /^\/api\/products\/([^/]+)$/.exec(pathname);
      if (productMatch?.[1]) {
        const productId = decodeURIComponent(productMatch[1]);
        const session = requireSession(req, options.tokenSecret);

        if (method === 'GET') {
          writeJson(res, 200, { product: service.getProduct(session, productId) }, allowedOrigin);
          return;
        }
        if (method === 'PATCH') {
          const body = await readJsonBody(req);
          const product = service.updateProduct(session, productId, {
            name: typeof body.name === 'string' ? body.name : undefined,
            sku: typeof body.sku === 'string' ? body.sku : undefined,
            category:
              typeof body.category === 'string' ? (body.category as ProductCategory) : undefined,
            description: typeof body.description === 'string' ? body.description : undefined,
            status: typeof body.status === 'string' ? (body.status as ProductStatus) : undefined,
          });
          writeJson(res, 200, { product }, allowedOrigin);
          return;
        }
        if (method === 'DELETE') {
          await service.deleteProduct(session, productId);
          writeJson(res, 200, { deleted: true }, allowedOrigin);
          return;
        }
      }

      const assetsMatch = /^\/api\/products\/([^/]+)\/assets$/.exec(pathname);
      if (assetsMatch?.[1]) {
        const productId = decodeURIComponent(assetsMatch[1]);
        const session = requireSession(req, options.tokenSecret);

        if (method === 'GET') {
          writeJson(
            res,
            200,
            { assets: service.listProductAssets(session, productId) },
            allowedOrigin,
          );
          return;
        }

        if (method === 'POST') {
          const rawFilename = req.headers['x-asset-filename'];
          const filename =
            typeof rawFilename === 'string' && rawFilename.trim()
              ? rawFilename.trim()
              : 'model.glb';
          const contentType = req.headers['content-type'];
          const bytes = await readRequestBytes(req, MAX_UPLOAD_BODY_BYTES);
          const asset = await service.uploadAsset(session, {
            productId,
            filename,
            contentType: typeof contentType === 'string' ? contentType : undefined,
            bytes,
          });
          writeJson(res, 201, { asset }, allowedOrigin);
          return;
        }
      }

      const mapMatch = /^\/api\/products\/([^/]+)\/map-asset$/.exec(pathname);
      if (method === 'POST' && mapMatch?.[1]) {
        const productId = decodeURIComponent(mapMatch[1]);
        const session = requireSession(req, options.tokenSecret);
        const body = await readJsonBody(req);
        const product = service.mapProductAsset(
          session,
          productId,
          asString(body.assetId, 'assetId'),
        );
        writeJson(res, 200, { product }, allowedOrigin);
        return;
      }

      if (method === 'GET' && pathname === '/api/ai-providers') {
        requireSession(req, options.tokenSecret);
        writeJson(res, 200, { providers: service.listAiProviders() }, allowedOrigin);
        return;
      }

      const photosMatch = /^\/api\/products\/([^/]+)\/photos$/.exec(pathname);
      if (photosMatch?.[1]) {
        const productId = decodeURIComponent(photosMatch[1]);
        const session = requireSession(req, options.tokenSecret);

        if (method === 'GET') {
          const result = service.listProductPhotos(session, productId);
          writeJson(res, 200, result, allowedOrigin);
          return;
        }

        if (method === 'POST') {
          const rawFilename = req.headers['x-photo-filename'];
          const filename =
            typeof rawFilename === 'string' && rawFilename.trim()
              ? rawFilename.trim()
              : 'photo.png';
          const rawAngle = req.headers['x-photo-angle'];
          const angleTag =
            typeof rawAngle === 'string' && rawAngle.trim()
              ? (rawAngle.trim() as PhotoAngleTag)
              : 'front';
          const contentType = req.headers['content-type'];
          const bytes = await readRequestBytes(req, MAX_UPLOAD_BODY_BYTES);
          const photo = await service.uploadProductPhoto(session, {
            productId,
            filename,
            contentType: typeof contentType === 'string' ? contentType : undefined,
            angleTag,
            bytes,
          });
          writeJson(res, 201, { photo }, allowedOrigin);
          return;
        }
      }

      const jobsListMatch = /^\/api\/products\/([^/]+)\/generation-jobs$/.exec(pathname);
      if (method === 'GET' && jobsListMatch?.[1]) {
        const productId = decodeURIComponent(jobsListMatch[1]);
        const session = requireSession(req, options.tokenSecret);
        const result = service.listGenerationJobs(session, productId);
        writeJson(res, 200, result, allowedOrigin);
        return;
      }

      const generateMatch = /^\/api\/products\/([^/]+)\/generate-3d$/.exec(pathname);
      if (method === 'POST' && generateMatch?.[1]) {
        const productId = decodeURIComponent(generateMatch[1]);
        const session = requireSession(req, options.tokenSecret);
        const body = await readJsonBody(req);
        const job = service.enqueueGenerationJob(session, {
          productId,
          provider:
            typeof body.provider === 'string' ? (body.provider as GenerationProviderId) : undefined,
          photoIds: Array.isArray(body.photoIds)
            ? body.photoIds.filter((item): item is string => typeof item === 'string')
            : undefined,
          applyBlenderCleanup:
            typeof body.applyBlenderCleanup === 'boolean' ? body.applyBlenderCleanup : undefined,
        });
        writeJson(res, 202, { job }, allowedOrigin);
        return;
      }

      const approveJobMatch = /^\/api\/generation-jobs\/([^/]+)\/approve$/.exec(pathname);
      if (method === 'POST' && approveJobMatch?.[1]) {
        const jobId = decodeURIComponent(approveJobMatch[1]);
        const session = requireSession(req, options.tokenSecret);
        const body = await readJsonBody(req);
        const outcome = service.approveGenerationJob(session, jobId, {
          mapToProduct: typeof body.mapToProduct === 'boolean' ? body.mapToProduct : true,
          reviewNotes: typeof body.reviewNotes === 'string' ? body.reviewNotes : undefined,
        });
        writeJson(res, 200, outcome, allowedOrigin);
        return;
      }

      const rejectJobMatch = /^\/api\/generation-jobs\/([^/]+)\/reject$/.exec(pathname);
      if (method === 'POST' && rejectJobMatch?.[1]) {
        const jobId = decodeURIComponent(rejectJobMatch[1]);
        const session = requireSession(req, options.tokenSecret);
        const body = await readJsonBody(req);
        const outcome = service.rejectGenerationJob(session, jobId, {
          reviewNotes: typeof body.reviewNotes === 'string' ? body.reviewNotes : undefined,
        });
        writeJson(res, 200, outcome, allowedOrigin);
        return;
      }

      const downloadMatch = /^\/api\/assets\/([^/]+)\/download$/.exec(pathname);
      if (method === 'GET' && downloadMatch?.[1]) {
        const assetId = decodeURIComponent(downloadMatch[1]);
        const token = readBearerToken(req);
        const session = token ? verifyAuthToken(token, options.tokenSecret) : null;
        const { asset, bytes, corsOrigin } = await service.getAssetDownload(assetId, session, {
          requestOrigin: extractRequestOrigin(req),
          embedOrigin: extractEmbedOrigin(req, url),
          widgetHostOrigin: options.widgetOrigin ?? null,
        });
        res.writeHead(200, {
          'Content-Type': 'model/gltf-binary',
          'Content-Length': String(bytes.byteLength),
          'Cache-Control': 'private, max-age=60',
          'X-Asset-Filename': asset.filename,
          Vary: 'Origin',
          'Access-Control-Allow-Origin': corsOrigin,
        });
        res.end(Buffer.from(bytes));
        return;
      }

      if (method === 'GET' && pathname === '/api/integrations') {
        const session = requireSession(req, options.tokenSecret);
        writeJson(res, 200, { integrations: service.listIntegrations(session) }, allowedOrigin);
        return;
      }

      if (method === 'POST' && pathname === '/api/integrations') {
        const session = requireSession(req, options.tokenSecret);
        const body = await readJsonBody(req);
        const integration = service.createIntegration(session, {
          platform: asString(body.platform, 'platform') as IntegrationPlatform,
          allowedOrigin: asString(body.allowedOrigin, 'allowedOrigin'),
          label: typeof body.label === 'string' ? body.label : undefined,
          displayMode:
            typeof body.displayMode === 'string'
              ? (body.displayMode as WidgetDisplayMode)
              : undefined,
        });
        writeJson(res, 201, { integration }, allowedOrigin);
        return;
      }

      const integrationMatch = /^\/api\/integrations\/([^/]+)$/.exec(pathname);
      if (integrationMatch?.[1]) {
        const integrationId = decodeURIComponent(integrationMatch[1]);
        const session = requireSession(req, options.tokenSecret);

        if (method === 'PATCH') {
          const body = await readJsonBody(req);
          const integration = service.updateIntegration(session, integrationId, {
            label: typeof body.label === 'string' ? body.label : undefined,
            displayMode:
              typeof body.displayMode === 'string'
                ? (body.displayMode as WidgetDisplayMode)
                : undefined,
            status:
              typeof body.status === 'string' ? (body.status as IntegrationStatus) : undefined,
          });
          writeJson(res, 200, { integration }, allowedOrigin);
          return;
        }

        if (method === 'DELETE') {
          service.deleteIntegration(session, integrationId);
          writeJson(res, 200, { deleted: true }, allowedOrigin);
          return;
        }
      }

      if (method === 'GET' && pathname === '/api/analytics') {
        const session = requireSession(req, options.tokenSecret);
        writeJson(res, 200, { analytics: service.getMerchantAnalytics(session) }, allowedOrigin);
        return;
      }

      if (method === 'GET' && pathname === '/api/audit-logs') {
        const session = requireSession(req, options.tokenSecret);
        writeJson(res, 200, { logs: service.listAuditLogs(session) }, allowedOrigin);
        return;
      }

      if (method === 'GET' && pathname === '/api/entitlements') {
        const session = requireSession(req, options.tokenSecret);
        writeJson(
          res,
          200,
          { entitlements: service.getMerchantEntitlements(session) },
          allowedOrigin,
        );
        return;
      }

      if (method === 'GET' && pathname === '/api/ops/metrics') {
        const session = requireSession(req, options.tokenSecret);
        writeJson(
          res,
          200,
          {
            monitor: monitor.getSummary(),
            entitlements: service.getMerchantEntitlements(session),
          },
          allowedOrigin,
        );
        return;
      }

      if (method === 'POST' && pathname === '/api/billing/webhook') {
        const rawBytes = await readRequestBytes(req, MAX_JSON_BODY_BYTES);
        const rawBody = new TextDecoder().decode(rawBytes);
        const sigHeaderRaw = req.headers['x-billing-signature'] ?? req.headers['stripe-signature'];
        const sigHeader = typeof sigHeaderRaw === 'string' ? sigHeaderRaw : undefined;
        const result = service.processBillingWebhook(rawBody, sigHeader);
        writeJson(res, 200, result, allowedOrigin);
        return;
      }

      if (method === 'POST' && pathname === '/api/privacy/purge-expired') {
        requireSession(req, options.tokenSecret);
        const body = await readJsonBody(req);
        const maxAgeDays = typeof body.retentionDays === 'number' ? body.retentionDays : undefined;
        const result = service.purgeExpiredUsageEvents(maxAgeDays);
        writeJson(res, 200, result, allowedOrigin);
        return;
      }

      if (method === 'DELETE' && pathname === '/api/merchant/account') {
        const session = requireSession(req, options.tokenSecret);
        const body = await readJsonBody(req);
        const result = await service.deleteMerchantAccount(
          session,
          asString(body.confirmBusinessName, 'confirmBusinessName'),
        );
        writeJson(res, 200, result, allowedOrigin);
        return;
      }

      const publicMatch = /^\/api\/public\/products\/([^/]+)$/.exec(pathname);
      if (method === 'GET' && publicMatch?.[1]) {
        const productId = decodeURIComponent(publicMatch[1]);
        const { config, corsOrigin } = service.getPublicProductConfig(productId, {
          requestOrigin: extractRequestOrigin(req),
          embedOrigin: extractEmbedOrigin(req, url),
          widgetHostOrigin: options.widgetOrigin ?? null,
        });
        writeJson(res, 200, { product: config }, corsOrigin);
        return;
      }

      if (method === 'POST' && pathname === '/api/public/usage') {
        const body = await readJsonBody(req);
        const { event, corsOrigin } = service.recordUsageEvent(
          {
            productId: asString(body.productId, 'productId'),
            eventType: asString(body.eventType, 'eventType') as UsageEventType,
            sessionId: asString(body.sessionId, 'sessionId'),
          },
          {
            requestOrigin: extractRequestOrigin(req),
            embedOrigin:
              typeof body.embedOrigin === 'string'
                ? body.embedOrigin
                : extractEmbedOrigin(req, url),
            widgetHostOrigin: options.widgetOrigin ?? null,
          },
        );
        writeJson(res, 201, { recorded: true, eventId: event.id }, corsOrigin);
        return;
      }

      writeJson(res, 404, { error: 'NOT_FOUND', message: 'Route not found.' }, allowedOrigin);
    } catch (err: unknown) {
      if (err instanceof ApiHttpError) {
        monitor.recordError({
          route: pathname,
          method,
          statusCode: err.statusCode,
          errorCode: err.code,
          message: err.message,
        });
        const errorCors =
          err.code === 'ORIGIN_NOT_ALLOWED' ? (options.widgetOrigin ?? 'null') : allowedOrigin;
        writeJson(res, err.statusCode, { error: err.code, message: err.message }, errorCors);
        return;
      }
      monitor.recordError({
        route: pathname,
        method,
        statusCode: 500,
        errorCode: 'INTERNAL_ERROR',
        message: err instanceof Error ? err.message : 'Unexpected server error.',
      });
      writeJson(
        res,
        500,
        { error: 'INTERNAL_ERROR', message: 'Unexpected server error.' },
        allowedOrigin,
      );
    }
  };
}

export function createSaasHttpServer(service: SaasService, options: ApiServerOptions): http.Server {
  const listener = createApiRequestListener(service, options);
  return http.createServer((req, res) => {
    void listener(req, res);
  });
}

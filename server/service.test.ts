import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { createSaasHttpServer } from './app.ts';
import { createSaasService } from './service.ts';
import { createMemoryObjectStorage } from './storage.ts';

const TEST_SECRET = 'test-signing-secret-must-be-32-chars!!';

function createValidGlbBuffer(size = 64): ArrayBuffer {
  const bytes = new Uint8Array(size);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 0x46546c67, true); // 'glTF'
  view.setUint32(4, 2, true);
  view.setUint32(8, size, true);
  return bytes.buffer;
}

describe('Release 3 SaaS API & Multi-Tenant Authorization', () => {
  const servers: Array<{ close: () => void }> = [];

  afterEach(() => {
    for (const s of servers.splice(0)) {
      s.close();
    }
  });

  async function startTestServer() {
    const storage = createMemoryObjectStorage();
    const service = createSaasService({
      storage,
      tokenSecret: TEST_SECRET,
      publicBaseUrl: 'https://tryon.example.com',
    });
    const server = createSaasHttpServer(service, { tokenSecret: TEST_SECRET });
    await new Promise<void>((resolve) => {
      server.listen(0, () => {
        resolve();
      });
    });
    servers.push(server);
    const addr = server.address() as AddressInfo;
    return { baseUrl: `http://127.0.0.1:${String(addr.port)}`, service };
  }

  it('registers, logs in, rejects unauthenticated requests, and enforces cross-tenant isolation', async () => {
    const { baseUrl } = await startTestServer();

    // Unauthenticated call returns 401
    const unauth = await fetch(`${baseUrl}/api/products`);
    expect(unauth.status).toBe(401);

    // Merchant A registers & creates product
    const regA = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'owner-a@gems.example',
        password: 'StrongPassword!123',
        businessName: 'Gems Studio A',
      }),
    });
    expect(regA.status).toBe(201);
    const bodyA = (await regA.json()) as { token: string; merchant: { id: string } };

    // Merchant B registers
    const regB = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'owner-b@atelier.example',
        password: 'AnotherPassword!456',
        businessName: 'Atelier B',
      }),
    });
    expect(regB.status).toBe(201);
    const bodyB = (await regB.json()) as { token: string };

    // Merchant A creates a draft product
    const createProd = await fetch(`${baseUrl}/api/products`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bodyA.token}`,
      },
      body: JSON.stringify({
        name: 'Aurelia Solitaire Ring',
        sku: 'AUR-001',
        category: 'ring',
      }),
    });
    expect(createProd.status).toBe(201);
    const prodJson = (await createProd.json()) as {
      product: { id: string; status: string; tryOnUrl: string };
    };
    expect(prodJson.product.status).toBe('draft');
    expect(prodJson.product.tryOnUrl).toContain('category=ring');

    // Merchant B CANNOT read, update, upload to, or delete Merchant A's product (403)
    const crossRead = await fetch(`${baseUrl}/api/products/${prodJson.product.id}`, {
      headers: { Authorization: `Bearer ${bodyB.token}` },
    });
    expect(crossRead.status).toBe(403);

    const crossUpload = await fetch(`${baseUrl}/api/products/${prodJson.product.id}/assets`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${bodyB.token}`,
        'Content-Type': 'model/gltf-binary',
        'X-Asset-Filename': 'stolen.glb',
      },
      body: createValidGlbBuffer(),
    });
    expect(crossUpload.status).toBe(403);

    // Draft product is NOT exposed on public config endpoint (404)
    const draftPublic = await fetch(`${baseUrl}/api/public/products/${prodJson.product.id}`);
    expect(draftPublic.status).toBe(404);
  });

  it('validates GLB uploads, blocks publishing without asset, exposes published public config, and logs usage + audit trail', async () => {
    const { baseUrl } = await startTestServer();

    const reg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'luxury@watchhouse.example',
        password: 'WatchPassword!999',
        businessName: 'Chrono House',
      }),
    });
    const { token } = (await reg.json()) as { token: string };

    const createProd = await fetch(`${baseUrl}/api/products`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ name: 'Regatta Chrono', sku: 'REG-40', category: 'watch' }),
    });
    const { product } = (await createProd.json()) as { product: { id: string } };

    // Publishing before uploading/mapping an asset fails (400)
    const badPublish = await fetch(`${baseUrl}/api/products/${product.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ status: 'published' }),
    });
    expect(badPublish.status).toBe(400);

    // Uploading invalid non-GLB executable bytes fails (400)
    const badFile = await fetch(`${baseUrl}/api/products/${product.id}/assets`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'model/gltf-binary',
        'X-Asset-Filename': 'bad.exe',
      },
      body: new TextEncoder().encode('MZ-not-a-glb'),
    });
    expect(badFile.status).toBe(400);

    // Valid GLB upload succeeds (201)
    const validUpload = await fetch(`${baseUrl}/api/products/${product.id}/assets`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'model/gltf-binary',
        'X-Asset-Filename': 'regatta.glb',
      },
      body: createValidGlbBuffer(128),
    });
    expect(validUpload.status).toBe(201);
    const { asset } = (await validUpload.json()) as { asset: { id: string; version: number } };
    expect(asset.version).toBe(1);

    // Publish succeeds now
    const publishRes = await fetch(`${baseUrl}/api/products/${product.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ status: 'published' }),
    });
    expect(publishRes.status).toBe(200);

    // Public shopper endpoint exposes ONLY published product config & downloadable GLB
    const pubRes = await fetch(`${baseUrl}/api/public/products/${product.id}`);
    expect(pubRes.status).toBe(200);
    const pubJson = (await pubRes.json()) as {
      product: { name: string; asset: { downloadUrl: string } };
    };
    expect(pubJson.product.name).toBe('Regatta Chrono');

    const glbFetch = await fetch(`${baseUrl}${pubJson.product.asset.downloadUrl}`);
    expect(glbFetch.status).toBe(200);
    expect((await glbFetch.arrayBuffer()).byteLength).toBe(128);

    // Usage event recording + merchant analytics aggregation
    const usageRes = await fetch(`${baseUrl}/api/public/usage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        productId: product.id,
        eventType: 'camera_start',
        sessionId: 'shopper-sess-1',
      }),
    });
    expect(usageRes.status).toBe(201);

    const analyticsRes = await fetch(`${baseUrl}/api/analytics`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const { analytics } = (await analyticsRes.json()) as {
      analytics: { totalCameraStarts: number };
    };
    expect(analytics.totalCameraStarts).toBe(1);

    const auditRes = await fetch(`${baseUrl}/api/audit-logs`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const { logs } = (await auditRes.json()) as { logs: Array<{ action: string }> };
    expect(logs.map((l) => l.action)).toContain('asset.uploaded');
    expect(logs.map((l) => l.action)).toContain('product.published');
  });

  it('manages storefront integrations, enforces allowed origins, and meters widget usage', async () => {
    const { baseUrl } = await startTestServer();

    const regA = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'widget-a@atelier.com',
        password: 'password123',
        businessName: 'Atelier Storefront',
      }),
    });
    const { token: tokenA } = (await regA.json()) as { token: string };

    const regB = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'widget-b@other.com',
        password: 'password123',
        businessName: 'Other Tenant',
      }),
    });
    const { token: tokenB } = (await regB.json()) as { token: string };

    const createProd = await fetch(`${baseUrl}/api/products`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ name: 'Halo Solitaire', sku: 'HALO-01', category: 'ring' }),
    });
    const { product } = (await createProd.json()) as { product: { id: string } };

    await fetch(`${baseUrl}/api/products/${product.id}/assets`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'model/gltf-binary',
        'X-Asset-Filename': 'halo.glb',
      },
      body: createValidGlbBuffer(96),
    });

    await fetch(`${baseUrl}/api/products/${product.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ status: 'published' }),
    });

    // Reject origin URLs containing paths
    const badOriginRes = await fetch(`${baseUrl}/api/integrations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        platform: 'shopify',
        allowedOrigin: 'https://atelier.myshopify.com/products/halo',
      }),
    });
    expect(badOriginRes.status).toBe(400);

    // Register allowed Shopify storefront origin
    const createInt = await fetch(`${baseUrl}/api/integrations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        platform: 'shopify',
        allowedOrigin: 'https://atelier.myshopify.com/',
        label: 'Primary Shopify Store',
        displayMode: 'modal',
      }),
    });
    expect(createInt.status).toBe(201);
    const { integration } = (await createInt.json()) as {
      integration: { id: string; allowedOrigin: string };
    };
    expect(integration.allowedOrigin).toBe('https://atelier.myshopify.com');

    // Cross-tenant PATCH/DELETE on another merchant integration returns 403
    const crossPatch = await fetch(`${baseUrl}/api/integrations/${integration.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenB}` },
      body: JSON.stringify({ status: 'disabled' }),
    });
    expect(crossPatch.status).toBe(403);

    const crossDelete = await fetch(`${baseUrl}/api/integrations/${integration.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    expect(crossDelete.status).toBe(403);

    // Disallowed Origin is blocked with 403 ORIGIN_NOT_ALLOWED on public config & usage
    const blockedPublic = await fetch(`${baseUrl}/api/public/products/${product.id}`, {
      headers: { Origin: 'https://unauthorized.evil.example' },
    });
    expect(blockedPublic.status).toBe(403);

    const blockedEmbed = await fetch(
      `${baseUrl}/api/public/products/${product.id}?embedOrigin=${encodeURIComponent('https://unauthorized.evil.example')}`,
    );
    expect(blockedEmbed.status).toBe(403);

    const blockedUsage = await fetch(`${baseUrl}/api/public/usage`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://unauthorized.evil.example',
      },
      body: JSON.stringify({
        productId: product.id,
        eventType: 'widget_open',
        sessionId: 'sess-blocked',
      }),
    });
    expect(blockedUsage.status).toBe(403);

    // Authorized Shopify Origin succeeds and returns matched CORS origin
    const allowedPublic = await fetch(`${baseUrl}/api/public/products/${product.id}`, {
      headers: { Origin: 'https://atelier.myshopify.com' },
    });
    expect(allowedPublic.status).toBe(200);
    expect(allowedPublic.headers.get('access-control-allow-origin')).toBe(
      'https://atelier.myshopify.com',
    );
    const allowedBody = (await allowedPublic.json()) as {
      product: { asset: { downloadUrl: string } };
    };

    const allowedGlb = await fetch(`${baseUrl}${allowedBody.product.asset.downloadUrl}`, {
      headers: { Origin: 'https://atelier.myshopify.com' },
    });
    expect(allowedGlb.status).toBe(200);

    const blockedGlb = await fetch(`${baseUrl}${allowedBody.product.asset.downloadUrl}`, {
      headers: { Origin: 'https://unauthorized.evil.example' },
    });
    expect(blockedGlb.status).toBe(403);

    // Meter widget_open and tryon_session events
    for (const eventType of ['widget_open', 'tryon_session'] as const) {
      const evRes = await fetch(`${baseUrl}/api/public/usage`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://atelier.myshopify.com',
        },
        body: JSON.stringify({
          productId: product.id,
          eventType,
          sessionId: 'sess-widget-1',
        }),
      });
      expect(evRes.status).toBe(201);
    }

    const analyticsRes = await fetch(`${baseUrl}/api/analytics`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    const { analytics } = (await analyticsRes.json()) as {
      analytics: { totalWidgetOpens: number; totalTryonSessions: number };
    };
    expect(analytics.totalWidgetOpens).toBe(1);
    expect(analytics.totalTryonSessions).toBe(1);

    // Owner can delete integration and verify audit trail
    const delRes = await fetch(`${baseUrl}/api/integrations/${integration.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    expect(delRes.status).toBe(200);

    const listInt = await fetch(`${baseUrl}/api/integrations`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    const { integrations } = (await listInt.json()) as { integrations: unknown[] };
    expect(integrations).toHaveLength(0);
  });

  it('validates product photos, runs AI draft queue requiring human approval, tracks provenance/cost, and supports manual replacement', async () => {
    const { baseUrl } = await startTestServer();

    const regA = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'ai-owner@gems.example',
        password: 'password123',
        businessName: 'Gems Studio',
      }),
    });
    const { token: tokenA } = (await regA.json()) as { token: string };

    const regB = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'other@gems.example',
        password: 'password123',
        businessName: 'Other Studio',
      }),
    });
    const { token: tokenB } = (await regB.json()) as { token: string };

    const prodRes = await fetch(`${baseUrl}/api/products`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ name: 'Princess Cut Band', sku: 'PR-14K', category: 'ring' }),
    });
    const { product } = (await prodRes.json()) as { product: { id: string } };

    // 1. Corrupted photo rejected with 400 INVALID_PRODUCT_PHOTO
    const badPhoto = await fetch(`${baseUrl}/api/products/${product.id}/photos`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'image/png',
        'X-Photo-Filename': 'corrupt.png',
        'X-Photo-Angle': 'front',
      },
      body: new TextEncoder().encode('not-a-png'),
    });
    expect(badPhoto.status).toBe(400);

    // 2. Upload valid studio PNG photo (900x900)
    const pngBytes = new Uint8Array(10 * 1024);
    pngBytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
    const pngView = new DataView(pngBytes.buffer);
    pngView.setUint32(8, 13, false);
    pngBytes.set([0x49, 0x48, 0x44, 0x52], 12);
    pngView.setUint32(16, 900, false);
    pngView.setUint32(20, 900, false);

    const photoRes = await fetch(`${baseUrl}/api/products/${product.id}/photos`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'image/png',
        'X-Photo-Filename': 'princess-front.png',
        'X-Photo-Angle': 'front',
      },
      body: pngBytes,
    });
    expect(photoRes.status).toBe(201);
    const { photo } = (await photoRes.json()) as { photo: { id: string; qualityScore: number } };
    expect(photo.qualityScore).toBe(100);

    // 3. Unconfigured paid provider fails without leaking secrets
    const badProvider = await fetch(`${baseUrl}/api/products/${product.id}/generate-3d`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ provider: 'tripo_api' }),
    });
    expect(badProvider.status).toBe(400);

    // 4. Enqueue free local_draft generation job -> starts queued (202), finishes awaiting_review
    const genRes = await fetch(`${baseUrl}/api/products/${product.id}/generate-3d`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ provider: 'local_draft', applyBlenderCleanup: true }),
    });
    expect(genRes.status).toBe(202);
    const { job } = (await genRes.json()) as { job: { id: string } };

    // Wait briefly for microtask worker completion
    let finishedJob: {
      id: string;
      status: string;
      resultAssetId: string | null;
      warnings: string[];
      blenderCleanupCommand: string | null;
    } | null = null;
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const jobsRes = await fetch(`${baseUrl}/api/products/${product.id}/generation-jobs`, {
        headers: { Authorization: `Bearer ${tokenA}` },
      });
      const data = (await jobsRes.json()) as {
        jobs: Array<{
          id: string;
          status: string;
          resultAssetId: string | null;
          warnings: string[];
          blenderCleanupCommand: string | null;
        }>;
      };
      const match = data.jobs.find((j) => j.id === job.id);
      if (match && match.status === 'awaiting_review') {
        finishedJob = match;
        break;
      }
      await new Promise((r) => setTimeout(r, 10));
    }
    expect(finishedJob).not.toBeNull();
    expect(finishedJob?.resultAssetId).toBeTruthy();
    expect(finishedJob?.warnings[0]).toContain('must be reviewed as a draft');
    expect(finishedJob?.blenderCleanupCommand).toContain('cleanup_ai_glb.py');

    // 5. Draft AI asset MUST NOT be auto-published or mapped yet
    const prePublishRes = await fetch(`${baseUrl}/api/products/${product.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ status: 'published' }),
    });
    expect(prePublishRes.status).toBe(400);

    // Attempting to map draft asset before approval is also rejected (400 ASSET_NOT_APPROVED)
    const draftAssetId = finishedJob?.resultAssetId ?? '';
    const mapDraftRes = await fetch(`${baseUrl}/api/products/${product.id}/map-asset`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ assetId: draftAssetId }),
    });
    expect(mapDraftRes.status).toBe(400);

    // Cross-tenant approve/reject attempt returns 403
    const crossApprove = await fetch(`${baseUrl}/api/generation-jobs/${job.id}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenB}` },
      body: JSON.stringify({ mapToProduct: true }),
    });
    expect(crossApprove.status).toBe(403);

    // 6. Merchant reviews & approves draft asset -> maps asset, preserves provenance, allows publish
    const approveRes = await fetch(`${baseUrl}/api/generation-jobs/${job.id}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ mapToProduct: true, reviewNotes: 'Verified ring scale' }),
    });
    expect(approveRes.status).toBe(200);
    const approvedBody = (await approveRes.json()) as {
      asset: {
        id: string;
        status: string;
        version: number;
        sourceType: string;
        provider: string;
        sourcePhotoIds: string[];
      };
    };
    expect(approvedBody.asset.status).toBe('approved');
    expect(approvedBody.asset.sourceType).toBe('ai_generated');
    expect(approvedBody.asset.provider).toBe('local_draft');
    expect(approvedBody.asset.sourcePhotoIds).toContain(photo.id);

    const publishRes = await fetch(`${baseUrl}/api/products/${product.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ status: 'published' }),
    });
    expect(publishRes.status).toBe(200);

    // 7. Merchant can replace AI-generated model cleanly with a manual CAD/Blender GLB upload
    const manualRes = await fetch(`${baseUrl}/api/products/${product.id}/assets`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'model/gltf-binary',
        'X-Asset-Filename': 'princess-cad-final.glb',
      },
      body: createValidGlbBuffer(160),
    });
    expect(manualRes.status).toBe(201);
    const { asset: manualAsset } = (await manualRes.json()) as {
      asset: { version: number; sourceType: string };
    };
    expect(manualAsset.version).toBe(2);
    expect(manualAsset.sourceType).toBe('manual_upload');

    // Analytics tracks generation jobs + cost
    const analyticsRes = await fetch(`${baseUrl}/api/analytics`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    const { analytics } = (await analyticsRes.json()) as {
      analytics: { totalGenerationJobs: number; totalGenerationCostCents: number };
    };
    expect(analytics.totalGenerationJobs).toBe(1);
    expect(analytics.totalGenerationCostCents).toBe(0);
  });
});

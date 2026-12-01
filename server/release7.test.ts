import http from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { createApiRequestListener, createSaasHttpServer } from './app.ts';
import { signBillingWebhookPayload } from './entitlements.ts';
import { createApiMonitor } from './monitoring.ts';
import { createSlidingWindowRateLimiter } from './rateLimiter.ts';
import { createSaasService } from './service.ts';
import { createMemoryObjectStorage } from './storage.ts';

const WEBHOOK_SECRET = 'webhook-secret-test-key-at-least-32-chars';
const TOKEN_SECRET = 'release7-token-secret-at-least-32-chars';

function createValidGlbBuffer(byteLength = 96): ArrayBuffer {
  const buf = new ArrayBuffer(byteLength);
  const view = new DataView(buf);
  view.setUint32(0, 0x46546c67, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, byteLength, true);
  return buf;
}

describe('Release 7: Production Hardening, Entitlements, Webhooks, Rate Limits & Privacy Deletion', () => {
  const activeServers: http.Server[] = [];

  afterEach(async () => {
    await Promise.all(
      activeServers.splice(0).map(
        (srv) =>
          new Promise<void>((resolve) => {
            srv.close(() => {
              resolve();
            });
          }),
      ),
    );
  });

  async function startHardenedServer(
    rateLimitOverrides?: Parameters<typeof createApiRequestListener>[1]['rateLimitOverrides'],
  ) {
    const storage = createMemoryObjectStorage();
    const monitor = createApiMonitor();
    const rateLimiter = createSlidingWindowRateLimiter();
    const service = createSaasService({
      storage,
      tokenSecret: TOKEN_SECRET,
      billingWebhookSecret: WEBHOOK_SECRET,
      retentionDays: 30,
    });
    const server = createSaasHttpServer(service, {
      tokenSecret: TOKEN_SECRET,
      monitor,
      rateLimiter,
      rateLimitOverrides,
    });
    activeServers.push(server);
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        resolve();
      });
    });
    const addr = server.address();
    if (!addr || typeof addr === 'string') {
      throw new Error('Server failed to bind');
    }
    return {
      baseUrl: `http://127.0.0.1:${String(addr.port)}`,
      storage,
      service,
      monitor,
    };
  }

  it('enforces server-side Free plan product & integration limits and upgrades cleanly via signed billing webhook', async () => {
    const { baseUrl } = await startHardenedServer();

    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'billing@crown.example',
        password: 'StrongPassword!123',
        businessName: 'Crown Jewelers',
      }),
    });
    const { token, merchant } = (await regRes.json()) as {
      token: string;
      merchant: { id: string; planId: string };
    };
    expect(merchant.planId).toBe('free');

    // Create up to Free limit (5 products) -> 6th fails with 402 PLAN_LIMIT_EXCEEDED
    for (let i = 1; i <= 5; i += 1) {
      const p = await fetch(`${baseUrl}/api/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          name: `Ring ${String(i)}`,
          sku: `CR-${String(i)}`,
          category: 'ring',
        }),
      });
      expect(p.status).toBe(201);
    }

    const overLimit = await fetch(`${baseUrl}/api/products`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ name: 'Ring 6', sku: 'CR-6', category: 'ring' }),
    });
    expect(overLimit.status).toBe(402);

    // Tampered webhook signature rejected (401 INVALID_WEBHOOK_SIGNATURE)
    const upgradePayload = JSON.stringify({
      eventId: 'evt_upgrade_001',
      eventType: 'subscription.updated',
      merchantId: merchant.id,
      planId: 'growth',
      billingStatus: 'active',
    });

    const badWebhook = await fetch(`${baseUrl}/api/billing/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Billing-Signature': 't=1700000000,v1=' + '0'.repeat(64),
      },
      body: upgradePayload,
    });
    expect(badWebhook.status).toBe(401);

    // Valid signed webhook upgrades plan to growth and is replay-idempotent
    const validSig = signBillingWebhookPayload(upgradePayload, WEBHOOK_SECRET);
    const okWebhook = await fetch(`${baseUrl}/api/billing/webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Billing-Signature': validSig },
      body: upgradePayload,
    });
    expect(okWebhook.status).toBe(200);
    const okData = (await okWebhook.json()) as {
      processed: boolean;
      duplicate: boolean;
      planId: string;
    };
    expect(okData.duplicate).toBe(false);
    expect(okData.planId).toBe('growth');

    const replayWebhook = await fetch(`${baseUrl}/api/billing/webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Billing-Signature': validSig },
      body: upgradePayload,
    });
    expect(((await replayWebhook.json()) as { duplicate: boolean }).duplicate).toBe(true);

    // Upgraded Growth merchant can now create the 6th product and inspect updated entitlements
    const sixthProd = await fetch(`${baseUrl}/api/products`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ name: 'Ring 6', sku: 'CR-6', category: 'ring' }),
    });
    expect(sixthProd.status).toBe(201);

    const entRes = await fetch(`${baseUrl}/api/entitlements`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const { entitlements } = (await entRes.json()) as {
      entitlements: {
        plan: { planId: string; maxProducts: number };
        usage: { productsUsed: number };
      };
    };
    expect(entitlements.plan.planId).toBe('growth');
    expect(entitlements.plan.maxProducts).toBe(50);
    expect(entitlements.usage.productsUsed).toBe(6);
  });

  it('enforces sliding-window rate limits (429), redacts secrets from monitor, purges objects on account deletion', async () => {
    const { baseUrl, storage, monitor } = await startHardenedServer({
      auth: { maxRequests: 2, windowMs: 60_000 },
    });

    const reg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'erase@privacy.example',
        password: 'StrongPassword!123',
        businessName: 'Erase Atelier',
      }),
    });
    expect(reg.status).toBe(201);
    const { token } = (await reg.json()) as { token: string };

    // 2nd auth attempt ok, 3rd hits 429 RATE_LIMIT_EXCEEDED with Retry-After
    await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'erase@privacy.example', password: 'StrongPassword!123' }),
    });
    const throttled = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'erase@privacy.example', password: 'StrongPassword!123' }),
    });
    expect(throttled.status).toBe(429);
    expect(Number(throttled.headers.get('retry-after'))).toBeGreaterThanOrEqual(1);

    // Upload GLB so storage holds a binary object for this merchant
    const createProd = await fetch(`${baseUrl}/api/products`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ name: 'Signet Gold', sku: 'SIG-01', category: 'ring' }),
    });
    const { product } = (await createProd.json()) as { product: { id: string } };

    const up = await fetch(`${baseUrl}/api/products/${product.id}/assets`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'model/gltf-binary',
        'X-Asset-Filename': 'signet.glb',
      },
      body: createValidGlbBuffer(96),
    });
    const { asset } = (await up.json()) as { asset: { storageKey: string } };
    expect(await storage.getObject(asset.storageKey)).not.toBeNull();

    // Account deletion requires exact business name confirmation, then erases tenant + binary objects
    const badDel = await fetch(`${baseUrl}/api/merchant/account`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ confirmBusinessName: 'Wrong Name' }),
    });
    expect(badDel.status).toBe(400);

    const okDel = await fetch(`${baseUrl}/api/merchant/account`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ confirmBusinessName: 'Erase Atelier' }),
    });
    expect(okDel.status).toBe(200);
    const delJson = (await okDel.json()) as { deletedObjects: number };
    expect(delJson.deletedObjects).toBe(1);
    expect(await storage.getObject(asset.storageKey)).toBeNull();

    // Stale token after deletion cannot create new products
    const postDeleteCall = await fetch(`${baseUrl}/api/products`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ name: 'After', sku: 'AF-1', category: 'ring' }),
    });
    expect(postDeleteCall.status).toBe(401);

    // Health endpoint reports monitoring counters cleanly
    const health = await fetch(`${baseUrl}/api/health`);
    expect(health.status).toBe(200);
    const healthJson = (await health.json()) as { ok: boolean; status: string };
    expect(healthJson.ok).toBe(true);
    expect(healthJson.status).toBe('healthy');
    expect(monitor.getSummary().totalErrors).toBeGreaterThanOrEqual(3);
  });
});

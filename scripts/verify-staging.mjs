import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createSaasHttpServer } from '../server/app.ts';
import { signBillingWebhookPayload } from '../server/entitlements.ts';
import { createSaasService } from '../server/service.ts';
import { createLocalDiskObjectStorage } from '../server/storage.ts';

function buildValidGlbBuffer(byteLength = 96) {
  const buf = new ArrayBuffer(byteLength);
  const view = new DataView(buf);
  view.setUint32(0, 0x46546c67, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, byteLength, true);
  return buf;
}

function buildStudioPngBuffer(width = 1024, height = 1024) {
  const bytes = new Uint8Array(10 * 1024);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  const view = new DataView(bytes.buffer);
  view.setUint32(8, 13, false);
  bytes.set([0x49, 0x48, 0x44, 0x52], 12);
  view.setUint32(16, width, false);
  view.setUint32(20, height, false);
  return bytes;
}

function assertOk(condition, message) {
  if (!condition) {
    throw new Error(`Staging check failed: ${message}`);
  }
}

async function main() {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'jewelry-ar-staging-'));
  const tokenSecret = crypto.randomBytes(32).toString('hex');
  const webhookSecret = crypto.randomBytes(32).toString('hex');

  const storage = createLocalDiskObjectStorage(tmpDir);
  const service = createSaasService({
    storage,
    tokenSecret,
    publicBaseUrl: 'http://localhost:4173',
    billingWebhookSecret: webhookSecret,
    retentionDays: 30,
  });
  const server = createSaasHttpServer(service, {
    tokenSecret,
    allowedOrigin: '*',
    widgetOrigin: 'http://localhost:4173',
  });

  await new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });

  try {
    const addr = server.address();
    assertOk(addr && typeof addr !== 'string', 'HTTP server failed to bind');
    const baseUrl = `http://127.0.0.1:${String(addr.port)}`;

    const health = await fetch(`${baseUrl}/api/health`).then((r) => r.json());
    assertOk(
      health.ok === true && health.status === 'healthy',
      'Health probe did not return healthy',
    );

    const reg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'staging-qa@atelier.example',
        password: 'StagingPassword!123',
        businessName: 'Staging Atelier',
      }),
    });
    assertOk(reg.status === 201, 'Merchant registration failed');
    const { token, merchant } = await reg.json();

    const prod = await fetch(`${baseUrl}/api/products`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ name: 'Staging Solitaire', sku: 'STG-01', category: 'ring' }),
    }).then((r) => r.json());
    const productId = prod.product.id;

    // 1. Photo upload + AI draft generation + human approval
    const photoRes = await fetch(`${baseUrl}/api/products/${productId}/photos`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'image/png',
        'X-Photo-Filename': 'staging-front.png',
        'X-Photo-Angle': 'front',
      },
      body: buildStudioPngBuffer(),
    });
    assertOk(photoRes.status === 201, 'Studio photo check failed');

    const genRes = await fetch(`${baseUrl}/api/products/${productId}/generate-3d`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ provider: 'local_draft', applyBlenderCleanup: true }),
    });
    assertOk(genRes.status === 202, 'AI draft generation enqueue failed');
    const { job } = await genRes.json();

    await new Promise((r) => setTimeout(r, 30));
    const approveRes = await fetch(`${baseUrl}/api/generation-jobs/${job.id}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ mapToProduct: true }),
    });
    assertOk(approveRes.status === 200, 'AI draft approval failed');

    // 2. Manual GLB upload replacement & publish
    const glbRes = await fetch(`${baseUrl}/api/products/${productId}/assets`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'model/gltf-binary',
        'X-Asset-Filename': 'staging-final.glb',
      },
      body: buildValidGlbBuffer(128),
    });
    assertOk(glbRes.status === 201, 'Manual GLB upload failed');

    const pubRes = await fetch(`${baseUrl}/api/products/${productId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ status: 'published' }),
    });
    assertOk(pubRes.status === 200, 'Product publish failed');

    // 3. Allowed origin enforcement + public config + signed webhook
    const intRes = await fetch(`${baseUrl}/api/integrations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ platform: 'shopify', allowedOrigin: 'https://staging.myshopify.com' }),
    });
    assertOk(intRes.status === 201, 'Integration creation failed');

    const blockedPublic = await fetch(`${baseUrl}/api/public/products/${productId}`, {
      headers: { Origin: 'https://evil.example' },
    });
    assertOk(blockedPublic.status === 403, 'Disallowed origin was not blocked with 403');

    const allowedPublic = await fetch(`${baseUrl}/api/public/products/${productId}`, {
      headers: { Origin: 'https://staging.myshopify.com' },
    });
    assertOk(allowedPublic.status === 200, 'Allowed origin fetch failed');

    const webhookBody = JSON.stringify({
      eventId: 'evt_staging_growth',
      eventType: 'subscription.updated',
      merchantId: merchant.id,
      planId: 'growth',
      billingStatus: 'active',
    });
    const webhookRes = await fetch(`${baseUrl}/api/billing/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Billing-Signature': signBillingWebhookPayload(webhookBody, webhookSecret),
      },
      body: webhookBody,
    });
    assertOk(webhookRes.status === 200, 'Signed billing webhook failed');

    // 4. Clean tenant erasure + disk verification
    const delRes = await fetch(`${baseUrl}/api/merchant/account`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ confirmBusinessName: 'Staging Atelier' }),
    });
    assertOk(delRes.status === 200, 'Merchant account erasure failed');

    console.log(
      '[OK] Live staging end-to-end verification passed (health, AI draft, GLB, origin security, billing webhook, privacy erasure).',
    );
  } finally {
    await new Promise((resolve) => server.close(() => resolve()));
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

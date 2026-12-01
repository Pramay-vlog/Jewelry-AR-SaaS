import { describe, expect, it } from 'vitest';
import { createApiRequestListener } from '../server/app.ts';
import { createSaasService } from '../server/service.ts';
import { createMemoryObjectStorage } from '../server/storage.ts';
import http from 'node:http';

function createValidGlbBytes(): Uint8Array {
  const buf = new ArrayBuffer(64);
  const view = new DataView(buf);
  view.setUint32(0, 0x46546c67, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, 64, true);
  return new Uint8Array(buf);
}

describe('Release 7 Load & Concurrency Smoke Test', () => {
  it('handles 50 concurrent storefront public config requests within low latency budget', async () => {
    const tokenSecret = 'load-test-secret-at-least-32-chars-long';
    const service = createSaasService({
      storage: createMemoryObjectStorage(),
      tokenSecret,
    });
    const reg = service.registerMerchant({
      email: 'load@studio.example',
      password: 'Password123!',
      businessName: 'Load Studio',
    });
    const session = {
      userId: reg.user.id,
      merchantId: reg.merchant.id,
      email: reg.user.email,
      role: reg.user.role,
      issuedAtSec: Math.floor(Date.now() / 1000),
      expiresAtSec: Math.floor(Date.now() / 1000) + 3600,
    };
    const product = service.createProduct(session, {
      name: 'Load Band',
      sku: 'LD-1',
      category: 'ring',
    });
    await service.uploadAsset(session, {
      productId: product.id,
      filename: 'load.glb',
      contentType: 'model/gltf-binary',
      bytes: createValidGlbBytes(),
    });
    service.updateProduct(session, product.id, { status: 'published' });

    const listener = createApiRequestListener(service, { tokenSecret });
    const server = http.createServer((req, res) => {
      void listener(req, res);
    });
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        resolve();
      });
    });

    try {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        throw new Error('Bind failed');
      }
      const baseUrl = `http://127.0.0.1:${String(addr.port)}`;

      const startMs = performance.now();
      const responses = await Promise.all(
        Array.from({ length: 50 }, () => fetch(`${baseUrl}/api/public/products/${product.id}`)),
      );
      const elapsedMs = performance.now() - startMs;

      for (const res of responses) {
        expect(res.status).toBe(200);
      }
      expect(elapsedMs).toBeLessThan(2000);
    } finally {
      await new Promise<void>((resolve) => {
        server.close(() => {
          resolve();
        });
      });
    }
  });
});

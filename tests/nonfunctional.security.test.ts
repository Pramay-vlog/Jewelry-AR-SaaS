import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { GLB_MAGIC, parseRingAssetMetadata, validateGlbBinaryHeader } from '../src/assets';
import { buildVideoConstraints } from '../src/camera';

describe('Security & Privacy Checks', () => {
  it('rejects unsafe URL schemes and prototype-polluting metadata payloads', () => {
    const xssScheme = parseRingAssetMetadata({
      assetId: 'xss-01',
      name: 'Bad Asset',
      category: 'ring',
      format: 'glb',
      version: 1,
      units: 'meters',
      targetFinger: 'ring',
      anchorOffset: { x: 0, y: 0, z: 0 },
      scale: 1,
      materialPreset: 'yellow-gold',
      modelUrl: 'javascript:alert(1)',
      status: 'draft',
    });
    expect(xssScheme.ok).toBe(false);

    const protocolRelative = parseRingAssetMetadata({
      assetId: 'ssrf-01',
      name: 'Protocol Relative',
      category: 'ring',
      format: 'glb',
      version: 1,
      units: 'meters',
      targetFinger: 'ring',
      anchorOffset: { x: 0, y: 0, z: 0 },
      scale: 1,
      materialPreset: 'yellow-gold',
      modelUrl: '//evil.example/payload.glb',
      status: 'draft',
    });
    expect(protocolRelative.ok).toBe(false);
  });

  it('rejects spoofed/corrupted binary uploads masquerading as GLB', () => {
    // Executable 'MZ' header
    const exeHeader = new ArrayBuffer(64);
    new DataView(exeHeader).setUint16(0, 0x5a4d, true);
    expect(validateGlbBinaryHeader(exeHeader).valid).toBe(false);

    // Forged length mismatch
    const forged = new ArrayBuffer(64);
    const view = new DataView(forged);
    view.setUint32(0, GLB_MAGIC, true);
    view.setUint32(4, 2, true);
    view.setUint32(8, 0xffffffff, true);
    expect(validateGlbBinaryHeader(forged).valid).toBe(false);
  });

  it('never requests audio capture in camera constraints', () => {
    const constraints = buildVideoConstraints({ facingMode: 'environment' });
    expect(constraints.audio).toBe(false);
  });

  it('contains no hardcoded API keys or secret tokens in frontend source files', () => {
    const srcRoot = path.resolve(process.cwd(), 'src');
    const secretPatterns = [
      /sk_live_[A-Za-z0-9]{10,}/,
      /AIza[0-9A-Za-z_-]{20,}/,
      /service_role/i,
      /-----BEGIN (?:RSA |EC )?PRIVATE KEY-----/,
    ];

    const stack = [srcRoot];
    while (stack.length > 0) {
      const dir = stack.pop();
      if (!dir) {
        continue;
      }
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          stack.push(fullPath);
        } else if (/\.(ts|tsx)$/.test(entry.name) && !/\.test\.(ts|tsx)$/.test(entry.name)) {
          const content = fs.readFileSync(fullPath, 'utf-8');
          for (const pattern of secretPatterns) {
            expect(content).not.toMatch(pattern);
          }
        }
      }
    }
  });
});

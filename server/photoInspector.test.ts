import { describe, expect, it } from 'vitest';
import { evaluateAngleCoverage, inspectProductPhoto } from './photoInspector.ts';

function buildMinimalPng(width: number, height: number, totalLength = 12 * 1024): Uint8Array {
  const bytes = new Uint8Array(Math.max(32, totalLength));
  // PNG signature
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  // IHDR chunk length (13) + type 'IHDR'
  const view = new DataView(bytes.buffer);
  view.setUint32(8, 13, false);
  bytes.set([0x49, 0x48, 0x44, 0x52], 12);
  view.setUint32(16, width, false);
  view.setUint32(20, height, false);
  return bytes;
}

function buildMinimalJpeg(width: number, height: number, totalLength = 10 * 1024): Uint8Array {
  const bytes = new Uint8Array(Math.max(32, totalLength));
  // SOI marker
  bytes[0] = 0xff;
  bytes[1] = 0xd8;
  // SOF0 marker + segment length + precision + height + width
  bytes[2] = 0xff;
  bytes[3] = 0xc0;
  const view = new DataView(bytes.buffer);
  view.setUint16(4, 11, false);
  bytes[6] = 8;
  view.setUint16(7, height, false);
  view.setUint16(9, width, false);
  return bytes;
}

describe('photoInspector', () => {
  it('accepts high-resolution studio PNG and warns when below 800px', () => {
    const crisp = inspectProductPhoto('ring-front.png', buildMinimalPng(1024, 1024), 'image/png');
    expect(crisp.valid).toBe(true);
    expect(crisp.mimeType).toBe('image/png');
    expect(crisp.width).toBe(1024);
    expect(crisp.height).toBe(1024);
    expect(crisp.qualityScore).toBe(100);
    expect(crisp.warnings).toHaveLength(0);

    const smallish = inspectProductPhoto('ring-side.png', buildMinimalPng(512, 512), 'image/png');
    expect(smallish.valid).toBe(true);
    expect(smallish.qualityScore).toBeLessThan(100);
    expect(smallish.warnings.some((w) => w.includes('recommended 800px'))).toBe(true);
  });

  it('rejects low-resolution JPEG and corrupted binaries', () => {
    const tiny = inspectProductPhoto('tiny.jpg', buildMinimalJpeg(128, 128), 'image/jpeg');
    expect(tiny.valid).toBe(false);
    expect(tiny.errors[0]).toContain('256px minimum');

    const bad = inspectProductPhoto('fake.png', new TextEncoder().encode('not-an-image'));
    expect(bad.valid).toBe(false);
    expect(bad.errors[0]).toContain('Unsupported or corrupted');
  });

  it('evaluates multi-angle coverage and emits draft caution on single view', () => {
    const single = evaluateAngleCoverage(['front']);
    expect(single.sufficientForDraft).toBe(true);
    expect(single.missingRecommendedAngles).toEqual(['side', 'back']);
    expect(single.warnings[0]).toContain('must be reviewed as a draft');

    const full = evaluateAngleCoverage(['front', 'side', 'back']);
    expect(full.missingRecommendedAngles).toHaveLength(0);
    expect(full.warnings).toHaveLength(0);
  });
});

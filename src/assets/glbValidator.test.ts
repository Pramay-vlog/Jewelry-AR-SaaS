import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  GLB_JSON_CHUNK_TYPE,
  GLB_MAGIC,
  MAX_GLB_BYTES,
  parseGlbJsonExtensions,
  validateGlbBinaryHeader,
  validateParsedRingScene,
} from './glbValidator';

function createGlbWithJsonChunk(payload: Record<string, unknown>): ArrayBuffer {
  const jsonText = JSON.stringify(payload);
  const rawBytes = new TextEncoder().encode(jsonText);
  const paddedLen = Math.ceil(rawBytes.length / 4) * 4;
  const totalLength = 12 + 8 + paddedLen;

  const buffer = new ArrayBuffer(totalLength);
  const view = new DataView(buffer);
  view.setUint32(0, GLB_MAGIC, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, totalLength, true);
  view.setUint32(12, paddedLen, true);
  view.setUint32(16, GLB_JSON_CHUNK_TYPE, true);

  const bytes = new Uint8Array(buffer);
  bytes.set(rawBytes, 20);
  for (let i = rawBytes.length; i < paddedLen; i += 1) {
    bytes[20 + i] = 0x20;
  }
  return buffer;
}

function createGlbHeaderBuffer(
  totalLength: number,
  magic = GLB_MAGIC,
  version = 2,
  declaredLength = totalLength,
): ArrayBuffer {
  const buffer = new ArrayBuffer(totalLength);
  if (totalLength >= 12) {
    const view = new DataView(buffer);
    view.setUint32(0, magic, true);
    view.setUint32(4, version, true);
    view.setUint32(8, declaredLength, true);
  }
  return buffer;
}

describe('validateGlbBinaryHeader', () => {
  it('accepts a valid GLB v2 header matching file size', () => {
    const result = validateGlbBinaryHeader(createGlbHeaderBuffer(256));
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it('rejects invalid magic bytes, version, and mismatched lengths', () => {
    const badMagic = validateGlbBinaryHeader(createGlbHeaderBuffer(64, 0x12345678, 2, 64));
    expect(badMagic.valid).toBe(false);

    const badVersion = validateGlbBinaryHeader(createGlbHeaderBuffer(64, GLB_MAGIC, 1, 64));
    expect(badVersion.valid).toBe(false);

    const badLength = validateGlbBinaryHeader(createGlbHeaderBuffer(64, GLB_MAGIC, 2, 128));
    expect(badLength.valid).toBe(false);
  });

  it('rejects files exceeding MAX_GLB_BYTES', () => {
    const oversized = createGlbHeaderBuffer(MAX_GLB_BYTES + 4);
    const result = validateGlbBinaryHeader(oversized);
    expect(result.valid).toBe(false);
    expect(result.errors.some((err) => /exceeds maximum size/i.test(err))).toBe(true);
  });
});

describe('validateParsedRingScene', () => {
  it('collects mesh, triangle, material, and bounding box stats for valid ring scenes', () => {
    const group = new THREE.Group();
    const geom = new THREE.TorusGeometry(0.4, 0.06, 12, 24);
    const mat = new THREE.MeshStandardMaterial();
    group.add(new THREE.Mesh(geom, mat));

    const report = validateParsedRingScene(group, 4096);

    expect(report.valid).toBe(true);
    expect(report.stats.meshCount).toBe(1);
    expect(report.stats.materialCount).toBe(1);
    expect(report.stats.triangleCount).toBeGreaterThan(100);
    expect(report.warnings).toHaveLength(0);
  });

  it('flags empty scenes and warns on off-center models', () => {
    const empty = new THREE.Group();
    const emptyReport = validateParsedRingScene(empty, 512);
    expect(emptyReport.valid).toBe(false);
    expect(emptyReport.errors).toContain('GLB scene contains no renderable meshes.');

    const offCenterGroup = new THREE.Group();
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial());
    mesh.position.set(2, 0, 0);
    offCenterGroup.add(mesh);

    const offCenterReport = validateParsedRingScene(offCenterGroup, 512);
    expect(offCenterReport.valid).toBe(true);
    expect(offCenterReport.warnings.some((w) => /offset from origin/i.test(w))).toBe(true);
  });
});

describe('parseGlbJsonExtensions', () => {
  it('detects Draco, KTX2/Basis, and PBR materials from the glTF JSON chunk', () => {
    const buffer = createGlbWithJsonChunk({
      asset: { version: '2.0' },
      extensionsUsed: ['KHR_draco_mesh_compression', 'KHR_texture_basisu'],
      materials: [{ name: 'GoldBand', pbrMetallicRoughness: { metallicFactor: 0.94 } }],
    });

    const ext = parseGlbJsonExtensions(buffer);
    expect(ext.usesDraco).toBe(true);
    expect(ext.usesKtx2).toBe(true);
    expect(ext.pbrMaterialCount).toBe(1);
    expect(ext.extensionsUsed).toEqual(['KHR_draco_mesh_compression', 'KHR_texture_basisu']);
  });

  it('returns empty metadata gracefully for header-only or invalid buffers', () => {
    const ext = parseGlbJsonExtensions(createGlbHeaderBuffer(64));
    expect(ext.usesDraco).toBe(false);
    expect(ext.usesKtx2).toBe(false);
    expect(ext.extensionsUsed).toEqual([]);
  });
});

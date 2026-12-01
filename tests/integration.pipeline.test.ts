import fs from 'node:fs';
import path from 'node:path';
import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { describe, expect, it } from 'vitest';
import {
  parseJewelryAssetMetadata,
  toRingAssetSpec,
  validateGlbBinaryHeader,
  validateParsedRingScene,
} from '../src/assets';
import {
  applyMetalPresetToRing,
  computeRingTransformFromAnchor,
  disposeObject3D,
  parseRingAssetBuffer,
} from '../src/rendering';
import { computeFingerAnchor, EXPECTED_LANDMARK_COUNT, RingAnchorSmoother } from '../src/tracking';

function createHandLandmarks(): NormalizedLandmark[] {
  const landmarks: NormalizedLandmark[] = Array.from({ length: EXPECTED_LANDMARK_COUNT }, () => ({
    x: 0.5,
    y: 0.5,
    z: 0,
    visibility: 1,
  }));

  landmarks[0] = { x: 0.5, y: 0.85, z: 0, visibility: 1 };
  landmarks[5] = { x: 0.4, y: 0.6, z: 0, visibility: 1 };
  landmarks[13] = { x: 0.52, y: 0.57, z: 0, visibility: 1 };
  landmarks[14] = { x: 0.52, y: 0.43, z: -0.02, visibility: 1 };
  landmarks[17] = { x: 0.61, y: 0.62, z: 0, visibility: 1 };
  return landmarks;
}

describe('Integration: Asset -> Tracking -> Rendering pipeline', () => {
  it('loads and validates all 10 suite GLB + metadata assets, applies presets, and computes ring transforms', async () => {
    const catalogPath = path.resolve(process.cwd(), 'public/assets/catalog.json');
    const catalogJson = JSON.parse(fs.readFileSync(catalogPath, 'utf-8')) as {
      manifests: string[];
    };
    expect(catalogJson.manifests.length).toBeGreaterThanOrEqual(10);

    for (const manifestRel of catalogJson.manifests) {
      const metaPath = path.resolve(process.cwd(), 'public', manifestRel.replace(/^\//, ''));
      const rawMeta: unknown = JSON.parse(fs.readFileSync(metaPath, 'utf-8'));
      const parsedMeta = parseJewelryAssetMetadata(rawMeta);
      expect(parsedMeta.ok).toBe(true);
      if (!parsedMeta.ok) {
        continue;
      }

      const glbPath = path.resolve(
        process.cwd(),
        'public',
        parsedMeta.value.modelUrl.replace(/^\//, ''),
      );
      const assetSpec = toRingAssetSpec(parsedMeta.value);
      const fileBuf = fs.readFileSync(glbPath);
      const arrayBuffer = fileBuf.buffer.slice(
        fileBuf.byteOffset,
        fileBuf.byteOffset + fileBuf.byteLength,
      );

      const headerReport = validateGlbBinaryHeader(arrayBuffer);
      expect(headerReport.valid).toBe(true);

      const { root, rawScene } = await parseRingAssetBuffer(arrayBuffer);
      const sceneReport = validateParsedRingScene(rawScene, arrayBuffer.byteLength);
      expect(sceneReport.valid).toBe(true);
      expect(sceneReport.stats.meshCount).toBeGreaterThanOrEqual(2);

      const updatedMetals = applyMetalPresetToRing(root, parsedMeta.value.materialPreset);
      expect(updatedMetals).toBeGreaterThan(0);

      const rawAnchor = computeFingerAnchor(createHandLandmarks(), {
        finger: parsedMeta.value.targetFinger,
        handedness: 'Right',
      });
      expect(rawAnchor).not.toBeNull();
      if (rawAnchor) {
        const smoother = new RingAnchorSmoother();
        const smoothedAnchor = smoother.smooth(rawAnchor, 16);
        const transform = computeRingTransformFromAnchor(
          smoothedAnchor,
          {
            videoWidth: 1280,
            videoHeight: 720,
            canvasWidth: 800,
            canvasHeight: 600,
            mirrored: false,
          },
          {
            scaleMultiplier: assetSpec.scaleMultiplier,
            axialOffsetRatio: assetSpec.axialOffsetRatio,
            anchorOffset: parsedMeta.value.anchorOffset,
            fitScale: 1,
          },
        );

        expect(transform).not.toBeNull();
        expect(transform?.uniformScale).toBeGreaterThan(20);
        expect(Number.isFinite(transform?.position.x)).toBe(true);
        expect(Number.isFinite(transform?.position.y)).toBe(true);
      }

      disposeObject3D(root);
      disposeObject3D(rawScene);
    }
  });
});

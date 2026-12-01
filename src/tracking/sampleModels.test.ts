import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { computePlacementTransform } from '../rendering';
import { buildSampleModelDetection, SAMPLE_STUDIO_MODELS } from './sampleModels';
import { extractJewelryFrame } from './useJewelryTracking';

describe('SAMPLE_STUDIO_MODELS', () => {
  it('provides valid camera-facing anchors across all built-in studio models and categories', () => {
    const viewport = {
      videoWidth: 800,
      videoHeight: 600,
      canvasWidth: 800,
      canvasHeight: 600,
      mirrored: false,
    };

    for (const model of SAMPLE_STUDIO_MODELS) {
      const detection = buildSampleModelDetection(model, model.trackerKind);
      for (const category of model.categories) {
        const frame = extractJewelryFrame(detection, 1000, {
          category,
          targetFinger: 'ring',
          multiFingerMode: category === 'ring',
          activeFingers: ['ring', 'index'],
          braceletStackCount: 3,
          companionAssets: [
            {
              id: 'tennis-bangle-01',
              name: 'Diamond Tennis Bangle',
              modelUrl: '/assets/bracelets/tennis-bangle.glb',
              materialPreset: 'white-gold',
              scale: 1,
              axialOffset: -0.28,
            },
          ],
          unmirroredVideo: true,
          videoAspectRatio: model.height / model.width,
        });

        expect(frame).not.toBeNull();
        expect(frame?.anchors.length).toBeGreaterThanOrEqual(1);
        const firstAnchor = frame?.anchors[0];
        expect(firstAnchor?.visible).toBe(true);
        if (firstAnchor) {
          const transform = computePlacementTransform(firstAnchor, viewport);
          expect(transform).not.toBeNull();
          if (transform) {
            const localZ = new THREE.Vector3(0, 0, 1).applyQuaternion(
              new THREE.Quaternion(...transform.quaternion),
            );
            expect(localZ.z).toBeGreaterThan(0.5);
          }
        }
      }
    }
  });
});

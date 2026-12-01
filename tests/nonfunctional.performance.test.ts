import fs from 'node:fs';
import path from 'node:path';
import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { describe, expect, it } from 'vitest';
import { computeRingTransformFromAnchor } from '../src/rendering';
import { computeFingerAnchor, EXPECTED_LANDMARK_COUNT, RingAnchorSmoother } from '../src/tracking';

describe('Performance & Stress: Real-time frame pipeline', () => {
  it('processes 10,000 consecutive anchor + smoothing + placement frames well under 1 ms/frame', () => {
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

    const smoother = new RingAnchorSmoother();
    const viewport = {
      videoWidth: 1280,
      videoHeight: 720,
      canvasWidth: 390,
      canvasHeight: 520,
      mirrored: false,
    };

    const startMs = performance.now();
    for (let frameIdx = 0; frameIdx < 10_000; frameIdx += 1) {
      const jitter = Math.sin(frameIdx * 0.1) * 0.004;
      landmarks[14] = { x: 0.52 + jitter, y: 0.43, z: -0.02, visibility: 1 };
      const anchor = computeFingerAnchor(landmarks, { finger: 'ring', handedness: 'Right' });
      if (!anchor) {
        throw new Error('Expected anchor during stress loop');
      }
      const smoothed = smoother.smooth(anchor, frameIdx * 16.67);
      const transform = computeRingTransformFromAnchor(smoothed, viewport, { fitScale: 1.0 });
      if (!transform || !Number.isFinite(transform.position.x)) {
        throw new Error('Invalid transform produced during stress test');
      }
    }
    const elapsedMs = performance.now() - startMs;
    const avgPerFrameMs = elapsedMs / 10_000;

    // 30 FPS mobile budget is 33.3 ms total (including MediaPipe + WebGL); JS transform math must stay < 1 ms/frame.
    expect(avgPerFrameMs).toBeLessThan(1.0);
  });

  it('keeps the built-in sample GLB asset well below mobile payload budget (< 500 KB)', () => {
    const glbPath = path.resolve(process.cwd(), 'public/assets/rings/solitaire-gold.glb');
    const stats = fs.statSync(glbPath);
    expect(stats.size).toBeGreaterThan(1024);
    expect(stats.size).toBeLessThan(500 * 1024);
  });
});

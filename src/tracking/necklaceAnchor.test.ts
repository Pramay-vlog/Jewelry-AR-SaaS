import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { describe, expect, it } from 'vitest';
import {
  computeNecklaceAnchors,
  MIN_POSE_LANDMARKS,
  POSE_LEFT_SHOULDER_INDEX,
  POSE_MOUTH_LEFT_INDEX,
  POSE_MOUTH_RIGHT_INDEX,
  POSE_RIGHT_SHOULDER_INDEX,
} from './necklaceAnchor';

function createPoseLandmarks(shoulderVisibility = 0.95): NormalizedLandmark[] {
  const landmarks: NormalizedLandmark[] = Array.from({ length: MIN_POSE_LANDMARKS }, () => ({
    x: 0.5,
    y: 0.5,
    z: 0,
    visibility: 1,
  }));

  landmarks[POSE_MOUTH_LEFT_INDEX] = { x: 0.53, y: 0.34, z: 0, visibility: 0.99 };
  landmarks[POSE_MOUTH_RIGHT_INDEX] = { x: 0.47, y: 0.34, z: 0, visibility: 0.99 };
  landmarks[POSE_LEFT_SHOULDER_INDEX] = {
    x: 0.68,
    y: 0.58,
    z: 0,
    visibility: shoulderVisibility,
  };
  landmarks[POSE_RIGHT_SHOULDER_INDEX] = {
    x: 0.32,
    y: 0.58,
    z: 0,
    visibility: shoulderVisibility,
  };
  return landmarks;
}

describe('computeNecklaceAnchors', () => {
  it('computes a collarbone anchor between visible shoulders and lower face', () => {
    const anchors = computeNecklaceAnchors(createPoseLandmarks(0.95));
    expect(anchors).toHaveLength(1);

    const collar = anchors[0];
    expect(collar?.slotId).toBe('primary');
    expect(collar?.visible).toBe(true);
    expect(collar?.position.x).toBeCloseTo(0.5, 4);
    expect(collar?.position.y).toBeLessThan(0.58);
    expect(collar?.position.y).toBeGreaterThan(0.5);
    expect(collar?.scaleReference).toBeCloseTo(0.36, 4);
  });

  it('returns empty array when shoulders are out of frame / low visibility', () => {
    expect(computeNecklaceAnchors(createPoseLandmarks(0.1))).toHaveLength(0);
  });
});

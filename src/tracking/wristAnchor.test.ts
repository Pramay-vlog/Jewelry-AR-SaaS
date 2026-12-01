import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { describe, expect, it } from 'vitest';
import { EXPECTED_LANDMARK_COUNT } from './fingerAnchor';
import {
  buildBraceletStackSlots,
  computeWristPlacementAnchors,
  WRIST_TO_PALM_SCALE_FACTOR,
} from './wristAnchor';

function createHandLandmarks(): NormalizedLandmark[] {
  const landmarks: NormalizedLandmark[] = Array.from({ length: EXPECTED_LANDMARK_COUNT }, () => ({
    x: 0.5,
    y: 0.5,
    z: 0,
    visibility: 1,
  }));

  landmarks[0] = { x: 0.5, y: 0.78, z: 0, visibility: 1 };
  landmarks[5] = { x: 0.4, y: 0.56, z: 0, visibility: 1 };
  landmarks[9] = { x: 0.5, y: 0.54, z: 0, visibility: 1 };
  landmarks[17] = { x: 0.6, y: 0.58, z: 0, visibility: 1 };
  return landmarks;
}

describe('wristAnchor', () => {
  it('places the wrist anchor slightly proximal to WRIST (0) toward the forearm', () => {
    const landmarks = createHandLandmarks();
    const anchors = computeWristPlacementAnchors(landmarks, 'Right');

    expect(anchors).toHaveLength(1);
    const wrist = anchors[0];
    expect(wrist).toBeDefined();
    if (!wrist) {
      return;
    }

    // Hand points upward (-y), so proximal shift moves downward (+y > 0.78)
    expect(wrist.position.y).toBeGreaterThan(0.78);
    expect(wrist.scaleFactor).toBeCloseTo(WRIST_TO_PALM_SCALE_FACTOR, 4);
    expect(wrist.visible).toBe(true);
  });

  it('builds stacked bracelet slots spaced proximally along the forearm', () => {
    const slots = buildBraceletStackSlots(3, 0.25);
    expect(slots).toHaveLength(3);
    expect(slots[0]?.slotId).toBe('primary');
    expect(slots[0]?.axialOffset).toBe(0);
    expect(slots[1]?.axialOffset).toBeCloseTo(-0.25, 5);
    expect(slots[2]?.axialOffset).toBeCloseTo(-0.5, 5);

    const anchors = computeWristPlacementAnchors(createHandLandmarks(), 'Right', {
      slotOffsets: slots,
    });
    expect(anchors).toHaveLength(3);
    expect(anchors[1]?.position.y).toBeGreaterThan(anchors[0]?.position.y ?? 0);
    expect(anchors[2]?.position.y).toBeGreaterThan(anchors[1]?.position.y ?? 0);
  });
});

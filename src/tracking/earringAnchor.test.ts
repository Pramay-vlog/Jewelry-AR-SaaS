import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { describe, expect, it } from 'vitest';
import {
  computeEarringAnchors,
  FACE_CHIN_INDEX,
  FACE_FOREHEAD_INDEX,
  FACE_LEFT_JAW_INDEX,
  FACE_LEFT_TRAGUS_INDEX,
  FACE_NOSE_TIP_INDEX,
  FACE_RIGHT_JAW_INDEX,
  FACE_RIGHT_TRAGUS_INDEX,
  MIN_FACE_LANDMARKS,
} from './earringAnchor';

function createFaceLandmarks(noseX = 0.5): NormalizedLandmark[] {
  const landmarks: NormalizedLandmark[] = Array.from({ length: MIN_FACE_LANDMARKS }, () => ({
    x: 0.5,
    y: 0.5,
    z: 0,
    visibility: 1,
  }));

  landmarks[FACE_NOSE_TIP_INDEX] = { x: noseX, y: 0.52, z: -0.08, visibility: 1 };
  landmarks[FACE_FOREHEAD_INDEX] = { x: 0.5, y: 0.25, z: 0, visibility: 1 };
  landmarks[FACE_CHIN_INDEX] = { x: 0.5, y: 0.78, z: 0, visibility: 1 };
  landmarks[FACE_RIGHT_TRAGUS_INDEX] = { x: 0.34, y: 0.5, z: 0.05, visibility: 1 };
  landmarks[FACE_RIGHT_JAW_INDEX] = { x: 0.36, y: 0.62, z: 0.04, visibility: 1 };
  landmarks[FACE_LEFT_TRAGUS_INDEX] = { x: 0.66, y: 0.5, z: 0.05, visibility: 1 };
  landmarks[FACE_LEFT_JAW_INDEX] = { x: 0.64, y: 0.62, z: 0.04, visibility: 1 };

  return landmarks;
}

describe('computeEarringAnchors', () => {
  it('returns both left and right earlobe anchors visible when facing forward', () => {
    const anchors = computeEarringAnchors(createFaceLandmarks(0.5));
    expect(anchors).toHaveLength(2);

    const left = anchors.find((a) => a.slotId === 'left-ear');
    const right = anchors.find((a) => a.slotId === 'right-ear');
    expect(left?.visible).toBe(true);
    expect(right?.visible).toBe(true);
    expect(left?.position.x).toBeGreaterThan(0.6);
    expect(right?.position.x).toBeLessThan(0.4);
  });

  it('hides the far-side ear anchor when head turns sharply in profile', () => {
    // Nose shifted far right -> subject turned toward left ear, occluding left ear
    const anchorsTurnedLeft = computeEarringAnchors(createFaceLandmarks(0.64));
    const leftTurned = anchorsTurnedLeft.find((a) => a.slotId === 'left-ear');
    const rightTurned = anchorsTurnedLeft.find((a) => a.slotId === 'right-ear');

    expect(leftTurned?.visible).toBe(false);
    expect(rightTurned?.visible).toBe(true);
  });

  it('returns empty array for incomplete face landmark sets', () => {
    expect(computeEarringAnchors(createFaceLandmarks().slice(0, 100))).toHaveLength(0);
  });
});

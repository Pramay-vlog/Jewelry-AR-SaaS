import type { HandLandmarkerResult, NormalizedLandmark } from '@mediapipe/tasks-vision';
import { describe, expect, it } from 'vitest';
import {
  computeFingerAnchor,
  computeMultiFingerAnchors,
  DEFAULT_RING_ANCHOR_RATIO,
  dotProduct,
  EXPECTED_LANDMARK_COUNT,
  extractPrimaryHandFrame,
  resolveAnatomicalHandedness,
} from './fingerAnchor';

function createSampleHandLandmarks(): NormalizedLandmark[] {
  const landmarks: NormalizedLandmark[] = Array.from({ length: EXPECTED_LANDMARK_COUNT }, () => ({
    x: 0.5,
    y: 0.6,
    z: 0,
    visibility: 1,
  }));

  // Wrist, Index MCP, Pinky MCP form a clear palm triangle
  landmarks[0] = { x: 0.5, y: 0.85, z: 0, visibility: 1 };
  landmarks[5] = { x: 0.4, y: 0.6, z: 0, visibility: 1 };
  landmarks[6] = { x: 0.39, y: 0.48, z: -0.01, visibility: 1 };
  landmarks[9] = { x: 0.47, y: 0.58, z: 0, visibility: 1 };
  landmarks[10] = { x: 0.47, y: 0.44, z: -0.01, visibility: 1 };
  landmarks[13] = { x: 0.54, y: 0.6, z: 0, visibility: 1 };
  landmarks[14] = { x: 0.54, y: 0.46, z: -0.02, visibility: 1 };
  landmarks[17] = { x: 0.61, y: 0.64, z: 0, visibility: 1 };
  landmarks[18] = { x: 0.62, y: 0.53, z: -0.01, visibility: 1 };

  return landmarks;
}

describe('computeFingerAnchor', () => {
  it('computes a ring-finger anchor at the default proximal ratio with an orthonormal basis', () => {
    const landmarks = createSampleHandLandmarks();
    const anchor = computeFingerAnchor(landmarks, { finger: 'ring', handedness: 'Right' });

    expect(anchor).not.toBeNull();
    if (!anchor) {
      return;
    }

    expect(anchor.finger).toBe('ring');
    expect(anchor.handedness).toBe('Right');
    expect(anchor.position.x).toBeCloseTo(0.54, 5);
    expect(anchor.position.y).toBeCloseTo(0.6 + (0.46 - 0.6) * DEFAULT_RING_ANCHOR_RATIO, 5);
    expect(anchor.position.z).toBeCloseTo(-0.02 * DEFAULT_RING_ANCHOR_RATIO, 5);

    const { axis, normal, side } = anchor.basis;
    expect(Math.hypot(axis.x, axis.y, axis.z)).toBeCloseTo(1, 5);
    expect(Math.hypot(normal.x, normal.y, normal.z)).toBeCloseTo(1, 5);
    expect(Math.hypot(side.x, side.y, side.z)).toBeCloseTo(1, 5);

    expect(dotProduct(axis, normal)).toBeCloseTo(0, 5);
    expect(dotProduct(axis, side)).toBeCloseTo(0, 5);
    expect(dotProduct(normal, side)).toBeCloseTo(0, 5);
    expect(anchor.palmWidth).toBeGreaterThan(0.15);
  });

  it('supports switching target finger to index, middle, and pinky', () => {
    const landmarks = createSampleHandLandmarks();

    const indexAnchor = computeFingerAnchor(landmarks, { finger: 'index' });
    const middleAnchor = computeFingerAnchor(landmarks, { finger: 'middle' });
    const pinkyAnchor = computeFingerAnchor(landmarks, { finger: 'pinky' });

    expect(indexAnchor?.mcp.x).toBeCloseTo(0.4, 5);
    expect(middleAnchor?.mcp.x).toBeCloseTo(0.47, 5);
    expect(pinkyAnchor?.mcp.x).toBeCloseTo(0.61, 5);
  });

  it('computes deduplicated multi-finger anchors across index, middle, ring, and pinky', () => {
    const landmarks = createSampleHandLandmarks();
    const anchors = computeMultiFingerAnchors(landmarks, ['ring', 'index', 'ring', 'pinky'], {
      handedness: 'Right',
    });

    expect(anchors.map((a) => a.finger)).toEqual(['ring', 'index', 'pinky']);
    expect(anchors[0]?.position.x).toBeCloseTo(0.54, 4);
    expect(anchors[1]?.position.x).toBeLessThan(anchors[0]?.position.x ?? 1);
    expect(anchors[2]?.position.x).toBeGreaterThan(anchors[0]?.position.x ?? 0);
  });

  it('preserves isotropic palmWidth and angle when hand rotates on a 16:9 camera', () => {
    const aspect = 720 / 1280;

    // 160px vertical hand (knuckles span 160px horizontally)
    const vertical = createSampleHandLandmarks();
    vertical[5] = { x: 0.4, y: 0.5, z: 0, visibility: 1 };
    vertical[17] = { x: 0.4 + 160 / 1280, y: 0.5, z: 0, visibility: 1 };
    vertical[13] = { x: 0.46, y: 0.5, z: 0, visibility: 1 };
    vertical[14] = { x: 0.46, y: 0.5 - 100 / 720, z: 0, visibility: 1 };

    // Same hand rotated 90 degrees horizontal (knuckles span 160px vertically)
    const horizontal = createSampleHandLandmarks();
    horizontal[0] = { x: 0.3, y: 0.5, z: 0, visibility: 1 };
    horizontal[5] = { x: 0.45, y: 0.5, z: 0, visibility: 1 };
    horizontal[17] = { x: 0.45, y: 0.5 + 160 / 720, z: 0, visibility: 1 };
    horizontal[13] = { x: 0.45, y: 0.58, z: 0, visibility: 1 };
    horizontal[14] = { x: 0.45 + 100 / 1280, y: 0.58, z: 0, visibility: 1 };

    const anchorV = computeFingerAnchor(vertical, {
      finger: 'ring',
      handedness: 'Right',
      videoAspectRatio: aspect,
    });
    const anchorH = computeFingerAnchor(horizontal, {
      finger: 'ring',
      handedness: 'Right',
      videoAspectRatio: aspect,
    });

    expect(anchorV?.palmWidth).toBeCloseTo(160 / 1280, 4);
    expect(anchorH?.palmWidth).toBeCloseTo(160 / 1280, 4);
    expect(anchorV?.proximalLength).toBeCloseTo(100 / 1280, 4);
    expect(anchorH?.proximalLength).toBeCloseTo(100 / 1280, 4);
  });

  it('returns null when landmark array has fewer than 21 points', () => {
    const incomplete = createSampleHandLandmarks().slice(0, 15);
    expect(computeFingerAnchor(incomplete)).toBeNull();
  });

  it('returns null when MCP and PIP overlap completely', () => {
    const landmarks = createSampleHandLandmarks();
    const ringMcp = landmarks[13];
    if (!ringMcp) {
      throw new Error('Expected landmark 13');
    }
    landmarks[14] = { ...ringMcp };
    expect(computeFingerAnchor(landmarks, { finger: 'ring' })).toBeNull();
  });
});

describe('extractPrimaryHandFrame', () => {
  it('extracts handedness, landmarks, and ring anchor from HandLandmarkerResult', () => {
    const landmarks = createSampleHandLandmarks();
    const result = {
      landmarks: [landmarks],
      worldLandmarks: [[]],
      handedness: [[{ categoryName: 'Left', displayName: 'Left', score: 0.96, index: 0 }]],
      handednesses: [],
    } as unknown as HandLandmarkerResult;

    const frame = extractPrimaryHandFrame(result, 1234, 'ring');

    expect(frame).not.toBeNull();
    expect(frame?.handedness).toBe('Left');
    expect(frame?.handednessScore).toBeCloseTo(0.96, 5);
    expect(frame?.timestampMs).toBe(1234);
    expect(frame?.anchor?.finger).toBe('ring');
  });

  it('returns null when no hand is present in the result', () => {
    const emptyResult = {
      landmarks: [],
      worldLandmarks: [],
      handedness: [],
      handednesses: [],
    } as unknown as HandLandmarkerResult;

    expect(extractPrimaryHandFrame(emptyResult, 500, 'ring')).toBeNull();
  });

  it('preserves MediaPipe subject handedness on un-mirrored video and swaps pre-mirrored frames', () => {
    expect(resolveAnatomicalHandedness('Left', true)).toBe('Left');
    expect(resolveAnatomicalHandedness('Right', true)).toBe('Right');
    expect(resolveAnatomicalHandedness('Unknown', true)).toBe('Unknown');
    expect(resolveAnatomicalHandedness('Left', false)).toBe('Right');
    expect(resolveAnatomicalHandedness('Right', false)).toBe('Left');

    // Physical right hand back facing camera (index=0.4, pinky=0.6) gets MediaPipe subject label 'Right'
    const landmarks = createSampleHandLandmarks();
    const result = {
      landmarks: [landmarks],
      worldLandmarks: [[]],
      handedness: [[{ categoryName: 'Right', displayName: 'Right', score: 0.98, index: 0 }]],
      handednesses: [],
    } as unknown as HandLandmarkerResult;

    const frame = extractPrimaryHandFrame(result, 1234, 'ring', { unmirroredVideo: true });
    expect(frame?.handedness).toBe('Right');
    // Physical dorsal normal points into +z in MediaPipe (which placement flips toward +Z camera)
    expect(frame?.anchor?.basis.normal.z).toBeGreaterThan(0.9);
  });
});

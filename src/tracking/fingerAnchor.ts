import type { HandLandmarkerResult, NormalizedLandmark } from '@mediapipe/tasks-vision';
import type {
  AnchorBasis,
  FingerId,
  FingerLandmarkPair,
  Handedness,
  HandTrackingFrame,
  RingAnchor,
  Vector3Like,
} from './types';

export const WRIST_LANDMARK_INDEX = 0;
export const INDEX_MCP_LANDMARK_INDEX = 5;
export const PINKY_MCP_LANDMARK_INDEX = 17;
export const EXPECTED_LANDMARK_COUNT = 21;
export const DEFAULT_RING_ANCHOR_RATIO = 0.38;

export const FINGER_LANDMARK_PAIRS: Record<FingerId, FingerLandmarkPair> = {
  index: { mcpIndex: 5, pipIndex: 6, label: 'Index finger' },
  middle: { mcpIndex: 9, pipIndex: 10, label: 'Middle finger' },
  ring: { mcpIndex: 13, pipIndex: 14, label: 'Ring finger' },
  pinky: { mcpIndex: 17, pipIndex: 18, label: 'Pinky finger' },
};

/** Anatomical proximal width ratios relative to the ring finger. */
export const FINGER_RELATIVE_WIDTH_SCALE: Record<FingerId, number> = {
  index: 1.04,
  middle: 1.08,
  ring: 1.0,
  pinky: 0.84,
};

export const HAND_SKELETON_CONNECTIONS: ReadonlyArray<readonly [number, number]> = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 4],
  [0, 5],
  [5, 6],
  [6, 7],
  [7, 8],
  [5, 9],
  [9, 10],
  [10, 11],
  [11, 12],
  [9, 13],
  [13, 14],
  [14, 15],
  [15, 16],
  [13, 17],
  [0, 17],
  [17, 18],
  [18, 19],
  [19, 20],
];

const EPSILON = 1e-6;

function isFiniteVector(v: Vector3Like | undefined): v is Vector3Like {
  return v !== undefined && Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);
}

function subtract(a: Vector3Like, b: Vector3Like): Vector3Like {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function add(a: Vector3Like, b: Vector3Like): Vector3Like {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

function scale(v: Vector3Like, factor: number): Vector3Like {
  return { x: v.x * factor, y: v.y * factor, z: v.z * factor };
}

function dot(a: Vector3Like, b: Vector3Like): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function cross(a: Vector3Like, b: Vector3Like): Vector3Like {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function magnitude(v: Vector3Like): number {
  return Math.hypot(v.x, v.y, v.z);
}

function normalize(v: Vector3Like): Vector3Like | null {
  const len = magnitude(v);
  if (len < EPSILON) {
    return null;
  }
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

export function applyAspectRatio(v: Vector3Like, videoAspectRatio = 1): Vector3Like {
  if (videoAspectRatio === 1 || !Number.isFinite(videoAspectRatio) || videoAspectRatio <= 0) {
    return v;
  }
  return { x: v.x, y: v.y * videoAspectRatio, z: v.z };
}

export function buildOrthonormalBasis(
  axis: Vector3Like,
  rawNormal: Vector3Like | null,
): AnchorBasis {
  const fallbackReference: Vector3Like =
    Math.abs(axis.z) < 0.9 ? { x: 0, y: 0, z: 1 } : { x: 1, y: 0, z: 0 };

  const candidateNormal = rawNormal ?? fallbackReference;
  let side = normalize(cross(candidateNormal, axis));
  if (!side) {
    side = normalize(cross(fallbackReference, axis)) ?? { x: 1, y: 0, z: 0 };
  }
  const normal = normalize(cross(axis, side)) ?? fallbackReference;

  return { axis, normal, side };
}

export function computePalmNormal(
  wrist: Vector3Like,
  indexMcp: Vector3Like,
  pinkyMcp: Vector3Like,
  handedness: Handedness,
): Vector3Like | null {
  const toIndex = subtract(indexMcp, wrist);
  const toPinky = subtract(pinkyMcp, wrist);
  const palmCross = cross(toIndex, toPinky);
  let directedPalmCross = palmCross;
  if (handedness === 'Left') {
    directedPalmCross = scale(palmCross, -1);
  } else if (handedness === 'Unknown' && palmCross.z < 0) {
    // Without confident handedness, default to dorsal camera-facing normal (+z away from camera lens).
    directedPalmCross = scale(palmCross, -1);
  }
  return normalize(directedPalmCross);
}

export function normalizeHandedness(categoryName: string | undefined): Handedness {
  if (categoryName === 'Left' || categoryName === 'Right') {
    return categoryName;
  }
  return 'Unknown';
}

/**
 * `@mediapipe/tasks-vision` HandLandmarker predicts true subject anatomical Left/Right
 * handedness when given un-mirrored optical frames (`rawVideoIsUnmirrored = true`),
 * and inverts Left <-> Right when passed a horizontally pre-mirrored frame (`false`).
 */
export function resolveAnatomicalHandedness(
  categoryName: string | undefined,
  rawVideoIsUnmirrored = true,
): Handedness {
  const raw = normalizeHandedness(categoryName);
  if (rawVideoIsUnmirrored || raw === 'Unknown') {
    return raw;
  }
  return raw === 'Left' ? 'Right' : 'Left';
}

export interface ComputeFingerAnchorOptions {
  finger?: FingerId;
  handedness?: Handedness;
  anchorRatio?: number;
  /** Ratio videoHeight / videoWidth so non-square cameras preserve true angles & scale. */
  videoAspectRatio?: number;
}

export function computeFingerAnchor(
  landmarks: readonly NormalizedLandmark[],
  options: ComputeFingerAnchorOptions = {},
): RingAnchor | null {
  if (landmarks.length < EXPECTED_LANDMARK_COUNT) {
    return null;
  }

  const finger = options.finger ?? 'ring';
  const handedness = options.handedness ?? 'Unknown';
  const ratio = Math.min(1, Math.max(0, options.anchorRatio ?? DEFAULT_RING_ANCHOR_RATIO));
  const aspect =
    options.videoAspectRatio &&
    Number.isFinite(options.videoAspectRatio) &&
    options.videoAspectRatio > 0
      ? options.videoAspectRatio
      : 1;
  const pair = FINGER_LANDMARK_PAIRS[finger];

  const wrist = landmarks[WRIST_LANDMARK_INDEX];
  const indexMcp = landmarks[INDEX_MCP_LANDMARK_INDEX];
  const pinkyMcp = landmarks[PINKY_MCP_LANDMARK_INDEX];
  const mcp = landmarks[pair.mcpIndex];
  const pip = landmarks[pair.pipIndex];

  if (
    !isFiniteVector(wrist) ||
    !isFiniteVector(indexMcp) ||
    !isFiniteVector(pinkyMcp) ||
    !isFiniteVector(mcp) ||
    !isFiniteVector(pip)
  ) {
    return null;
  }

  const wristIso = applyAspectRatio(wrist, aspect);
  const indexIso = applyAspectRatio(indexMcp, aspect);
  const pinkyIso = applyAspectRatio(pinkyMcp, aspect);
  const mcpIso = applyAspectRatio(mcp, aspect);
  const pipIso = applyAspectRatio(pip, aspect);

  const shaftIso = subtract(pipIso, mcpIso);
  const proximalLength = magnitude(shaftIso);
  const axis = normalize(shaftIso);
  if (!axis) {
    return null;
  }

  const rawNormal = computePalmNormal(wristIso, indexIso, pinkyIso, handedness);
  const basis = buildOrthonormalBasis(axis, rawNormal);

  // Interpolate anchor center in raw normalized [0..1] coordinates for cover canvas projection.
  const position = add(mcp, scale(subtract(pip, mcp), ratio));
  const palmWidth = magnitude(subtract(pinkyIso, indexIso));

  return {
    finger,
    handedness,
    position,
    mcp: { x: mcp.x, y: mcp.y, z: mcp.z },
    pip: { x: pip.x, y: pip.y, z: pip.z },
    basis,
    proximalLength,
    palmWidth,
  };
}

export function computeMultiFingerAnchors(
  landmarks: readonly NormalizedLandmark[],
  fingers: readonly FingerId[],
  options: Omit<ComputeFingerAnchorOptions, 'finger'> = {},
): RingAnchor[] {
  const uniqueFingers: FingerId[] = [];
  for (const finger of fingers) {
    if (!uniqueFingers.includes(finger)) {
      uniqueFingers.push(finger);
    }
  }

  const anchors: RingAnchor[] = [];
  for (const finger of uniqueFingers) {
    const anchor = computeFingerAnchor(landmarks, { ...options, finger });
    if (anchor) {
      anchors.push(anchor);
    }
  }
  return anchors;
}

export interface ExtractPrimaryHandOptions {
  unmirroredVideo?: boolean;
  videoAspectRatio?: number;
}

export function extractPrimaryHandFrame(
  result: HandLandmarkerResult,
  timestampMs: number,
  targetFinger: FingerId,
  options: ExtractPrimaryHandOptions = {},
): HandTrackingFrame | null {
  const landmarks = result.landmarks[0];
  if (!landmarks || landmarks.length < EXPECTED_LANDMARK_COUNT) {
    return null;
  }

  const worldLandmarks = result.worldLandmarks[0] ?? [];
  const handednessCategory = result.handedness[0]?.[0];
  const handedness = resolveAnatomicalHandedness(
    handednessCategory?.categoryName,
    options.unmirroredVideo ?? true,
  );
  const handednessScore = handednessCategory?.score ?? 0;

  const anchor = computeFingerAnchor(landmarks, {
    finger: targetFinger,
    handedness,
    videoAspectRatio: options.videoAspectRatio,
  });

  return {
    timestampMs,
    landmarks,
    worldLandmarks,
    handedness,
    handednessScore,
    anchor,
  };
}

export function dotProduct(a: Vector3Like, b: Vector3Like): number {
  return dot(a, b);
}

import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { applyAspectRatio, buildOrthonormalBasis } from './fingerAnchor';
import type { PlacementAnchor, Vector3Like } from './types';

// Canonical MediaPipe Pose (33 landmarks) indices
export const POSE_MOUTH_LEFT_INDEX = 9;
export const POSE_MOUTH_RIGHT_INDEX = 10;
export const POSE_LEFT_SHOULDER_INDEX = 11;
export const POSE_RIGHT_SHOULDER_INDEX = 12;
export const MIN_POSE_LANDMARKS = 13;
export const MIN_SHOULDER_VISIBILITY = 0.35;
export const NECKLACE_SHOULDER_SCALE_FACTOR = 0.52;

function isFinitePt(v: Vector3Like | undefined): v is Vector3Like {
  return v !== undefined && Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);
}

function normalizeVec(v: Vector3Like): Vector3Like | null {
  const len = Math.hypot(v.x, v.y, v.z);
  if (len < 1e-6) {
    return null;
  }
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

function crossVec(a: Vector3Like, b: Vector3Like): Vector3Like {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

export function computeNecklaceAnchors(
  landmarks: readonly NormalizedLandmark[],
  options: { videoAspectRatio?: number } = {},
): PlacementAnchor[] {
  if (landmarks.length < MIN_POSE_LANDMARKS) {
    return [];
  }

  const aspect =
    options.videoAspectRatio &&
    Number.isFinite(options.videoAspectRatio) &&
    options.videoAspectRatio > 0
      ? options.videoAspectRatio
      : 1;

  const leftShoulder = landmarks[POSE_LEFT_SHOULDER_INDEX];
  const rightShoulder = landmarks[POSE_RIGHT_SHOULDER_INDEX];
  const mouthLeft = landmarks[POSE_MOUTH_LEFT_INDEX];
  const mouthRight = landmarks[POSE_MOUTH_RIGHT_INDEX];

  if (
    !isFinitePt(leftShoulder) ||
    !isFinitePt(rightShoulder) ||
    !isFinitePt(mouthLeft) ||
    !isFinitePt(mouthRight)
  ) {
    return [];
  }

  const leftVis = leftShoulder.visibility;
  const rightVis = rightShoulder.visibility;
  if (
    (Number.isFinite(leftVis) && leftVis < MIN_SHOULDER_VISIBILITY) ||
    (Number.isFinite(rightVis) && rightVis < MIN_SHOULDER_VISIBILITY)
  ) {
    return [];
  }

  const leftShoulderIso = applyAspectRatio(leftShoulder, aspect);
  const rightShoulderIso = applyAspectRatio(rightShoulder, aspect);
  const mouthLeftIso = applyAspectRatio(mouthLeft, aspect);
  const mouthRightIso = applyAspectRatio(mouthRight, aspect);

  const shoulderVec: Vector3Like = {
    x: leftShoulderIso.x - rightShoulderIso.x,
    y: leftShoulderIso.y - rightShoulderIso.y,
    z: leftShoulderIso.z - rightShoulderIso.z,
  };
  const shoulderWidth = Math.hypot(shoulderVec.x, shoulderVec.y, shoulderVec.z);
  if (shoulderWidth < 1e-4) {
    return [];
  }

  const shoulderMid: Vector3Like = {
    x: (leftShoulder.x + rightShoulder.x) * 0.5,
    y: (leftShoulder.y + rightShoulder.y) * 0.5,
    z: (leftShoulder.z + rightShoulder.z) * 0.5,
  };

  const mouthMid: Vector3Like = {
    x: (mouthLeft.x + mouthRight.x) * 0.5,
    y: (mouthLeft.y + mouthRight.y) * 0.5,
    z: (mouthLeft.z + mouthRight.z) * 0.5,
  };

  // Collarbone/suprasternum sits slightly above shoulder midpoint toward the lower face.
  const collarBase: Vector3Like = {
    x: shoulderMid.x + (mouthMid.x - shoulderMid.x) * 0.14,
    y: shoulderMid.y + (mouthMid.y - shoulderMid.y) * 0.14,
    z: shoulderMid.z + (mouthMid.z - shoulderMid.z) * 0.14,
  };

  const shoulderMidIso = {
    x: (leftShoulderIso.x + rightShoulderIso.x) * 0.5,
    y: (leftShoulderIso.y + rightShoulderIso.y) * 0.5,
    z: (leftShoulderIso.z + rightShoulderIso.z) * 0.5,
  };
  const mouthMidIso = {
    x: (mouthLeftIso.x + mouthRightIso.x) * 0.5,
    y: (mouthLeftIso.y + mouthRightIso.y) * 0.5,
    z: (mouthLeftIso.z + mouthRightIso.z) * 0.5,
  };

  const spineUp = normalizeVec({
    x: mouthMidIso.x - shoulderMidIso.x,
    y: mouthMidIso.y - shoulderMidIso.y,
    z: mouthMidIso.z - shoulderMidIso.z,
  });
  const shoulderAxis = normalizeVec(shoulderVec);

  if (!spineUp || !shoulderAxis) {
    return [];
  }

  const rawNormal = normalizeVec(crossVec(spineUp, shoulderAxis));
  const basis = buildOrthonormalBasis(spineUp, rawNormal);

  return [
    {
      slotId: 'primary',
      visible: true,
      position: collarBase,
      basis,
      scaleReference: shoulderWidth,
      scaleFactor: NECKLACE_SHOULDER_SCALE_FACTOR,
      occlusionProfile: 'necklace',
      label: 'Collarbone',
    },
  ];
}

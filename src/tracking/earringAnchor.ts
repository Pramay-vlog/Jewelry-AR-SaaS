import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { applyAspectRatio, buildOrthonormalBasis } from './fingerAnchor';
import type { PlacementAnchor, Vector3Like } from './types';

// Canonical MediaPipe Face Mesh (468+ points) landmark indices
export const FACE_NOSE_TIP_INDEX = 1;
export const FACE_FOREHEAD_INDEX = 10;
export const FACE_CHIN_INDEX = 152;
export const FACE_RIGHT_TRAGUS_INDEX = 234;
export const FACE_RIGHT_JAW_INDEX = 177;
export const FACE_LEFT_TRAGUS_INDEX = 454;
export const FACE_LEFT_JAW_INDEX = 401;
export const MIN_FACE_LANDMARKS = 468;
export const EARRING_FACE_SCALE_FACTOR = 0.24;
export const YAW_OCCLUSION_THRESHOLD = 0.48;

function isFinitePt(v: Vector3Like | undefined): v is Vector3Like {
  return v !== undefined && Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);
}

function crossVec(a: Vector3Like, b: Vector3Like): Vector3Like {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function normalizeVec(v: Vector3Like): Vector3Like | null {
  const len = Math.hypot(v.x, v.y, v.z);
  if (len < 1e-6) {
    return null;
  }
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

export function computeEarringAnchors(
  landmarks: readonly NormalizedLandmark[],
  options: { videoAspectRatio?: number } = {},
): PlacementAnchor[] {
  if (landmarks.length < MIN_FACE_LANDMARKS) {
    return [];
  }

  const aspect =
    options.videoAspectRatio &&
    Number.isFinite(options.videoAspectRatio) &&
    options.videoAspectRatio > 0
      ? options.videoAspectRatio
      : 1;

  const nose = landmarks[FACE_NOSE_TIP_INDEX];
  const forehead = landmarks[FACE_FOREHEAD_INDEX];
  const chin = landmarks[FACE_CHIN_INDEX];
  const rightTragus = landmarks[FACE_RIGHT_TRAGUS_INDEX];
  const rightJaw = landmarks[FACE_RIGHT_JAW_INDEX];
  const leftTragus = landmarks[FACE_LEFT_TRAGUS_INDEX];
  const leftJaw = landmarks[FACE_LEFT_JAW_INDEX];

  if (
    !isFinitePt(nose) ||
    !isFinitePt(forehead) ||
    !isFinitePt(chin) ||
    !isFinitePt(rightTragus) ||
    !isFinitePt(rightJaw) ||
    !isFinitePt(leftTragus) ||
    !isFinitePt(leftJaw)
  ) {
    return [];
  }

  const foreheadIso = applyAspectRatio(forehead, aspect);
  const chinIso = applyAspectRatio(chin, aspect);
  const leftTragusIso = applyAspectRatio(leftTragus, aspect);
  const rightTragusIso = applyAspectRatio(rightTragus, aspect);

  const faceWidth = Math.hypot(
    leftTragusIso.x - rightTragusIso.x,
    leftTragusIso.y - rightTragusIso.y,
    leftTragusIso.z - rightTragusIso.z,
  );
  if (faceWidth < 1e-4) {
    return [];
  }

  const headUp = normalizeVec({
    x: foreheadIso.x - chinIso.x,
    y: foreheadIso.y - chinIso.y,
    z: foreheadIso.z - chinIso.z,
  });
  const headLeftToRight = normalizeVec({
    x: leftTragusIso.x - rightTragusIso.x,
    y: leftTragusIso.y - rightTragusIso.y,
    z: leftTragusIso.z - rightTragusIso.z,
  });

  if (!headUp || !headLeftToRight) {
    return [];
  }

  // Matches RingAnchor convention: cross(axis, side) points away from camera (+z in MediaPipe).
  const rawNormal = normalizeVec(crossVec(headUp, headLeftToRight));
  const basis = buildOrthonormalBasis(headUp, rawNormal);

  // Estimate yaw asymmetry to hide occluded far-side ear on strong profile turns.
  const horizontalSpan = Math.max(Math.abs(leftTragus.x - rightTragus.x), 1e-4);
  const noseOffsetRatio =
    ((nose.x - Math.min(rightTragus.x, leftTragus.x)) / horizontalSpan - 0.5) * 2;

  const rightVisible = noseOffsetRatio > -YAW_OCCLUSION_THRESHOLD;
  const leftVisible = noseOffsetRatio < YAW_OCCLUSION_THRESHOLD;

  const rightEarlobe: Vector3Like = {
    x: rightTragus.x * 0.72 + rightJaw.x * 0.28,
    y: rightTragus.y * 0.52 + rightJaw.y * 0.48,
    z: rightTragus.z,
  };

  const leftEarlobe: Vector3Like = {
    x: leftTragus.x * 0.72 + leftJaw.x * 0.28,
    y: leftTragus.y * 0.52 + leftJaw.y * 0.48,
    z: leftTragus.z,
  };

  return [
    {
      slotId: 'left-ear',
      visible: leftVisible,
      position: leftEarlobe,
      basis,
      scaleReference: faceWidth,
      scaleFactor: EARRING_FACE_SCALE_FACTOR,
      occlusionProfile: 'earring',
      label: 'Left ear',
    },
    {
      slotId: 'right-ear',
      visible: rightVisible,
      position: rightEarlobe,
      basis,
      scaleReference: faceWidth,
      scaleFactor: EARRING_FACE_SCALE_FACTOR,
      occlusionProfile: 'earring',
      label: 'Right ear',
    },
  ];
}

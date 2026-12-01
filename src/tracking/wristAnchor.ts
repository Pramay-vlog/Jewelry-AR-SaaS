import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import {
  applyAspectRatio,
  buildOrthonormalBasis,
  computePalmNormal,
  EXPECTED_LANDMARK_COUNT,
  INDEX_MCP_LANDMARK_INDEX,
  PINKY_MCP_LANDMARK_INDEX,
  WRIST_LANDMARK_INDEX,
} from './fingerAnchor';
import type { Handedness, PlacementAnchor, Vector3Like } from './types';

export const MIDDLE_MCP_LANDMARK_INDEX = 9;
export const WRIST_TO_PALM_SCALE_FACTOR = 0.86;
export const DEFAULT_BRACELET_STACK_SPACING = 0.26;

function isFinitePt(v: Vector3Like | undefined): v is Vector3Like {
  return v !== undefined && Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);
}

function getBaseWristFrame(
  landmarks: readonly NormalizedLandmark[],
  handedness: Handedness,
  videoAspectRatio = 1,
): {
  wristCenter: Vector3Like;
  axis: Vector3Like;
  basis: ReturnType<typeof buildOrthonormalBasis>;
  palmWidth: number;
  aspect: number;
} | null {
  if (landmarks.length < EXPECTED_LANDMARK_COUNT) {
    return null;
  }

  const aspect = Number.isFinite(videoAspectRatio) && videoAspectRatio > 0 ? videoAspectRatio : 1;
  const wrist = landmarks[WRIST_LANDMARK_INDEX];
  const indexMcp = landmarks[INDEX_MCP_LANDMARK_INDEX];
  const middleMcp = landmarks[MIDDLE_MCP_LANDMARK_INDEX];
  const pinkyMcp = landmarks[PINKY_MCP_LANDMARK_INDEX];

  if (
    !isFinitePt(wrist) ||
    !isFinitePt(indexMcp) ||
    !isFinitePt(middleMcp) ||
    !isFinitePt(pinkyMcp)
  ) {
    return null;
  }

  const wristIso = applyAspectRatio(wrist, aspect);
  const indexIso = applyAspectRatio(indexMcp, aspect);
  const middleIso = applyAspectRatio(middleMcp, aspect);
  const pinkyIso = applyAspectRatio(pinkyMcp, aspect);

  const dx = middleIso.x - wristIso.x;
  const dy = middleIso.y - wristIso.y;
  const dz = middleIso.z - wristIso.z;
  const palmLength = Math.hypot(dx, dy, dz);
  if (palmLength < 1e-6) {
    return null;
  }

  const axis: Vector3Like = {
    x: dx / palmLength,
    y: dy / palmLength,
    z: dz / palmLength,
  };

  // Shift slightly proximally from WRIST (0) onto the wrist/forearm band zone in isotropic space.
  const proximalShift = palmLength * 0.18;
  const wristCenter: Vector3Like = {
    x: wrist.x - axis.x * proximalShift,
    y: wrist.y - (axis.y * proximalShift) / aspect,
    z: wrist.z - axis.z * proximalShift,
  };

  const palmWidth = Math.hypot(
    pinkyIso.x - indexIso.x,
    pinkyIso.y - indexIso.y,
    pinkyIso.z - indexIso.z,
  );
  if (palmWidth < 1e-6) {
    return null;
  }

  const rawNormal = computePalmNormal(wristIso, indexIso, pinkyIso, handedness);
  const basis = buildOrthonormalBasis(axis, rawNormal);

  return { wristCenter, axis, basis, palmWidth, aspect };
}

export function computeWristPlacementAnchors(
  landmarks: readonly NormalizedLandmark[],
  handedness: Handedness,
  options: {
    slotOffsets?: ReadonlyArray<{ slotId: string; axialOffset: number; scaleMultiplier?: number }>;
    scaleFactor?: number;
    videoAspectRatio?: number;
  } = {},
): PlacementAnchor[] {
  const frame = getBaseWristFrame(landmarks, handedness, options.videoAspectRatio);
  if (!frame) {
    return [];
  }

  const scaleFactor = options.scaleFactor ?? WRIST_TO_PALM_SCALE_FACTOR;
  const slots = options.slotOffsets ?? [{ slotId: 'primary', axialOffset: 0, scaleMultiplier: 1 }];

  return slots.map((slot) => {
    // Shift along the wrist shaft proportional to wrist breadth in isotropic space, converting y back.
    const worldStep = slot.axialOffset * frame.palmWidth * scaleFactor;
    return {
      slotId: slot.slotId,
      visible: true,
      position: {
        x: frame.wristCenter.x + frame.axis.x * worldStep,
        y: frame.wristCenter.y + (frame.axis.y * worldStep) / frame.aspect,
        z: frame.wristCenter.z + frame.axis.z * worldStep,
      },
      basis: frame.basis,
      scaleReference: frame.palmWidth,
      scaleFactor: scaleFactor * (slot.scaleMultiplier ?? 1),
      occlusionProfile: 'wrist',
    };
  });
}

export function buildBraceletStackSlots(
  stackCount: number,
  spacing = DEFAULT_BRACELET_STACK_SPACING,
): Array<{ slotId: string; axialOffset: number; scaleMultiplier: number }> {
  const clamped = Math.max(1, Math.min(3, Math.round(stackCount)));
  return Array.from({ length: clamped }, (_, index) => ({
    slotId: index === 0 ? 'primary' : `companion-${String(index - 1)}`,
    axialOffset: index === 0 ? 0 : -index * spacing,
    scaleMultiplier: Math.max(0.88, 1 - index * 0.02),
  }));
}

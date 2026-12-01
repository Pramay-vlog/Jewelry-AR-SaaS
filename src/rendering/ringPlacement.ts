import * as THREE from 'three';
import {
  type AnchorBasis,
  type PlacementAnchor,
  projectNormalizedPointToCoverCanvas,
  type RingAnchor,
  type Vector3Like,
} from '../tracking';
import type { ComputedRingTransform, RingPlacementConfig, ViewportMetrics } from './types';

const DEFAULT_PALM_TO_RING_RATIO = 0.255;
const MIN_ITEM_DIAMETER_PX = 16;
const MAX_ITEM_DIAMETER_PX = 520;
const MIN_RING_DIAMETER_PX = 18;
const MAX_RING_DIAMETER_PX = 240;

function toThreeSceneVector(v: Vector3Like, mirrored: boolean): THREE.Vector3 {
  return new THREE.Vector3(mirrored ? -v.x : v.x, -v.y, -v.z);
}

function computeTransformFromBasis(
  positionNorm: Vector3Like,
  basis: AnchorBasis,
  scaleReference: number,
  scaleFactor: number,
  viewport: ViewportMetrics,
  config: Partial<RingPlacementConfig> = {},
  bounds: { minPx: number; maxPx: number } = {
    minPx: MIN_ITEM_DIAMETER_PX,
    maxPx: MAX_ITEM_DIAMETER_PX,
  },
): ComputedRingTransform | null {
  const { videoWidth, videoHeight, canvasWidth, canvasHeight, mirrored } = viewport;
  if (videoWidth <= 0 || videoHeight <= 0 || canvasWidth <= 0 || canvasHeight <= 0) {
    return null;
  }

  const scaleMultiplier = config.scaleMultiplier ?? 1;
  const fitScale = config.fitScale ?? 1;
  const axialOffsetRatio = config.axialOffsetRatio ?? 0;
  const offsetVec = config.anchorOffset;

  const projected = projectNormalizedPointToCoverCanvas(positionNorm.x, positionNorm.y, {
    videoWidth,
    videoHeight,
    canvasWidth,
    canvasHeight,
    mirrored,
  });

  const coverScale = Math.max(canvasWidth / videoWidth, canvasHeight / videoHeight);
  const renderedVideoWidth = videoWidth * coverScale;
  const rawDiameterPx =
    scaleReference * renderedVideoWidth * scaleFactor * scaleMultiplier * fitScale;
  const uniformScale = Math.min(bounds.maxPx, Math.max(bounds.minPx, rawDiameterPx));

  // Local +Y aligns with the anatomical axis (finger shaft, wrist shaft, head up, or spine up).
  const yAxis = toThreeSceneVector(basis.axis, mirrored);
  if (yAxis.lengthSq() < 1e-8) {
    return null;
  }
  yAxis.normalize();

  // basis.normal points away from the dorsal/front surface in MediaPipe space;
  // negating after scene transform aligns local +Z toward the camera / front face.
  const zAxis = toThreeSceneVector(basis.normal, mirrored).negate();
  zAxis.addScaledVector(yAxis, -zAxis.dot(yAxis));
  if (zAxis.lengthSq() < 1e-8) {
    zAxis.set(0, 0, 1);
    zAxis.addScaledVector(yAxis, -zAxis.dot(yAxis));
  }
  zAxis.normalize();

  // Right-handed basis: X = Y x Z
  const xAxis = new THREE.Vector3().crossVectors(yAxis, zAxis).normalize();

  const basisMatrix = new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis);
  const quaternion = new THREE.Quaternion().setFromRotationMatrix(basisMatrix);

  const offsetX = (offsetVec?.x ?? 0) * uniformScale;
  const offsetY = (offsetVec ? offsetVec.y : axialOffsetRatio) * uniformScale;
  const offsetZ = (offsetVec?.z ?? 0) * uniformScale;

  const sceneX =
    projected.x - canvasWidth * 0.5 + xAxis.x * offsetX + yAxis.x * offsetY + zAxis.x * offsetZ;
  const sceneY =
    canvasHeight * 0.5 - projected.y + xAxis.y * offsetX + yAxis.y * offsetY + zAxis.y * offsetZ;
  const sceneZ = xAxis.z * offsetX + yAxis.z * offsetY + zAxis.z * offsetZ;

  return {
    position: {
      x: sceneX,
      y: sceneY,
      z: sceneZ,
    },
    quaternion: [quaternion.x, quaternion.y, quaternion.z, quaternion.w],
    uniformScale,
  };
}

/**
 * Computes Three.js scene transform for any category PlacementAnchor (ring, earring,
 * bracelet, necklace, watch, or watch-set piece).
 */
export function computePlacementTransform(
  anchor: PlacementAnchor,
  viewport: ViewportMetrics,
  config: Partial<RingPlacementConfig> = {},
): ComputedRingTransform | null {
  if (!anchor.visible) {
    return null;
  }
  return computeTransformFromBasis(
    anchor.position,
    anchor.basis,
    anchor.scaleReference,
    anchor.scaleFactor,
    viewport,
    config,
  );
}

/**
 * Computes Three.js scene transform (position, orientation quaternion, uniform pixel scale)
 * for a unit-diameter ring model whose finger hole runs along local +Y and crown faces local +Z.
 */
export function computeRingTransformFromAnchor(
  anchor: RingAnchor,
  viewport: ViewportMetrics,
  config: Partial<RingPlacementConfig> = {},
): ComputedRingTransform | null {
  return computeTransformFromBasis(
    anchor.position,
    anchor.basis,
    anchor.palmWidth,
    DEFAULT_PALM_TO_RING_RATIO,
    viewport,
    config,
    { minPx: MIN_RING_DIAMETER_PX, maxPx: MAX_RING_DIAMETER_PX },
  );
}

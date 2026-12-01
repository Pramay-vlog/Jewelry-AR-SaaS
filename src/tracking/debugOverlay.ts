import type { CameraFacingMode } from '../camera';
import { FINGER_LANDMARK_PAIRS, HAND_SKELETON_CONNECTIONS } from './fingerAnchor';
import {
  POSE_LEFT_SHOULDER_INDEX,
  POSE_MOUTH_LEFT_INDEX,
  POSE_MOUTH_RIGHT_INDEX,
  POSE_RIGHT_SHOULDER_INDEX,
} from './necklaceAnchor';
import type { HandTrackingFrame, JewelryTrackingFrame } from './types';

export interface CoverProjectionParams {
  videoWidth: number;
  videoHeight: number;
  canvasWidth: number;
  canvasHeight: number;
  mirrored: boolean;
}

export interface ProjectedPoint {
  x: number;
  y: number;
}

/**
 * Projects normalized MediaPipe landmark coordinates ([0..1] in source video space)
 * into canvas pixel coordinates matching CSS `object-fit: cover` and optional horizontal mirror.
 */
export function projectNormalizedPointToCoverCanvas(
  normX: number,
  normY: number,
  params: CoverProjectionParams,
): ProjectedPoint {
  const { videoWidth, videoHeight, canvasWidth, canvasHeight, mirrored } = params;

  if (videoWidth <= 0 || videoHeight <= 0 || canvasWidth <= 0 || canvasHeight <= 0) {
    return { x: 0, y: 0 };
  }

  const scale = Math.max(canvasWidth / videoWidth, canvasHeight / videoHeight);
  const renderedWidth = videoWidth * scale;
  const renderedHeight = videoHeight * scale;
  const offsetX = (canvasWidth - renderedWidth) * 0.5;
  const offsetY = (canvasHeight - renderedHeight) * 0.5;

  const effectiveX = mirrored ? 1 - normX : normX;

  return {
    x: effectiveX * renderedWidth + offsetX,
    y: normY * renderedHeight + offsetY,
  };
}

export function drawHandDebugOverlay(
  canvas: HTMLCanvasElement,
  video: HTMLVideoElement,
  frame: HandTrackingFrame | null,
  facingMode: CameraFacingMode,
): void {
  const context = canvas.getContext('2d');
  if (!context) {
    return;
  }

  const displayWidth = canvas.clientWidth;
  const displayHeight = canvas.clientHeight;
  if (displayWidth <= 0 || displayHeight <= 0) {
    return;
  }

  const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
  const targetWidth = Math.round(displayWidth * dpr);
  const targetHeight = Math.round(displayHeight * dpr);

  if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
    canvas.width = targetWidth;
    canvas.height = targetHeight;
  }

  context.setTransform(dpr, 0, 0, dpr, 0, 0);
  context.clearRect(0, 0, displayWidth, displayHeight);

  if (!frame) {
    return;
  }

  const projection: CoverProjectionParams = {
    videoWidth: video.videoWidth || displayWidth,
    videoHeight: video.videoHeight || displayHeight,
    canvasWidth: displayWidth,
    canvasHeight: displayHeight,
    mirrored: facingMode === 'user',
  };

  const points = frame.landmarks.map((landmark) =>
    projectNormalizedPointToCoverCanvas(landmark.x, landmark.y, projection),
  );

  // Skeleton connections
  context.lineWidth = 2;
  context.strokeStyle = 'rgba(255, 255, 255, 0.72)';
  context.beginPath();
  for (const [startIdx, endIdx] of HAND_SKELETON_CONNECTIONS) {
    const start = points[startIdx];
    const end = points[endIdx];
    if (!start || !end) {
      continue;
    }
    context.moveTo(start.x, start.y);
    context.lineTo(end.x, end.y);
  }
  context.stroke();

  // Highlight selected finger joints (MCP -> PIP)
  const targetFinger = frame.anchor?.finger ?? 'ring';
  const targetPair = FINGER_LANDMARK_PAIRS[targetFinger];
  const mcpPoint = points[targetPair.mcpIndex];
  const pipPoint = points[targetPair.pipIndex];

  if (mcpPoint && pipPoint) {
    context.lineWidth = 4;
    context.strokeStyle = '#e0b86b';
    context.beginPath();
    context.moveTo(mcpPoint.x, mcpPoint.y);
    context.lineTo(pipPoint.x, pipPoint.y);
    context.stroke();
  }

  // Landmark dots
  for (let index = 0; index < points.length; index += 1) {
    const point = points[index];
    if (!point) {
      continue;
    }
    const isTargetJoint = index === targetPair.mcpIndex || index === targetPair.pipIndex;
    context.beginPath();
    context.arc(point.x, point.y, isTargetJoint ? 5 : 3.25, 0, Math.PI * 2);
    context.fillStyle = isTargetJoint ? '#f6d58e' : '#38bdf8';
    context.fill();
  }

  // Computed ring anchor crosshair + normal indicator
  if (frame.anchor) {
    const anchorPt = projectNormalizedPointToCoverCanvas(
      frame.anchor.position.x,
      frame.anchor.position.y,
      projection,
    );

    const sideSign = projection.mirrored ? -1 : 1;
    const bandHalfSpanPx = Math.max(10, frame.anchor.palmWidth * displayWidth * 0.11);
    const sideX = frame.anchor.basis.side.x * sideSign;
    const sideY = frame.anchor.basis.side.y;
    const sideLen = Math.hypot(sideX, sideY) || 1;
    const ux = (sideX / sideLen) * bandHalfSpanPx;
    const uy = (sideY / sideLen) * bandHalfSpanPx;

    context.lineWidth = 3;
    context.strokeStyle = '#4ade80';
    context.beginPath();
    context.moveTo(anchorPt.x - ux, anchorPt.y - uy);
    context.lineTo(anchorPt.x + ux, anchorPt.y + uy);
    context.stroke();

    context.beginPath();
    context.arc(anchorPt.x, anchorPt.y, 6.5, 0, Math.PI * 2);
    context.fillStyle = '#4ade80';
    context.fill();
    context.lineWidth = 2;
    context.strokeStyle = '#090b0e';
    context.stroke();
  }
}

function resolveMediaDimensions(
  media: HTMLVideoElement | HTMLImageElement,
  fallbackWidth: number,
  fallbackHeight: number,
): { width: number; height: number } {
  if (typeof HTMLImageElement !== 'undefined' && media instanceof HTMLImageElement) {
    return {
      width: media.naturalWidth || media.width || fallbackWidth,
      height: media.naturalHeight || media.height || fallbackHeight,
    };
  }
  const vid = media as HTMLVideoElement;
  return {
    width: vid.videoWidth || fallbackWidth,
    height: vid.videoHeight || fallbackHeight,
  };
}

export function drawJewelryDebugOverlay(
  canvas: HTMLCanvasElement,
  media: HTMLVideoElement | HTMLImageElement,
  frame: JewelryTrackingFrame | null,
  facingMode: CameraFacingMode,
  mirrored = facingMode === 'user',
): void {
  const context = canvas.getContext('2d');
  if (!context) {
    return;
  }

  const displayWidth = canvas.clientWidth;
  const displayHeight = canvas.clientHeight;
  if (displayWidth <= 0 || displayHeight <= 0) {
    return;
  }

  const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
  const targetWidth = Math.round(displayWidth * dpr);
  const targetHeight = Math.round(displayHeight * dpr);

  if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
    canvas.width = targetWidth;
    canvas.height = targetHeight;
  }

  context.setTransform(dpr, 0, 0, dpr, 0, 0);
  context.clearRect(0, 0, displayWidth, displayHeight);

  if (!frame) {
    return;
  }

  const dims = resolveMediaDimensions(media, displayWidth, displayHeight);
  const projection: CoverProjectionParams = {
    videoWidth: dims.width,
    videoHeight: dims.height,
    canvasWidth: displayWidth,
    canvasHeight: displayHeight,
    mirrored,
  };

  if (frame.trackerKind === 'hand') {
    const points = frame.landmarks.map((lm) =>
      projectNormalizedPointToCoverCanvas(lm.x, lm.y, projection),
    );
    context.lineWidth = 2;
    context.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    context.beginPath();
    for (const [startIdx, endIdx] of HAND_SKELETON_CONNECTIONS) {
      const start = points[startIdx];
      const end = points[endIdx];
      if (start && end) {
        context.moveTo(start.x, start.y);
        context.lineTo(end.x, end.y);
      }
    }
    context.stroke();

    for (const pt of points) {
      context.beginPath();
      context.arc(pt.x, pt.y, 3, 0, Math.PI * 2);
      context.fillStyle = '#38bdf8';
      context.fill();
    }
  } else if (frame.trackerKind === 'pose') {
    const keyIndices = [
      POSE_MOUTH_LEFT_INDEX,
      POSE_MOUTH_RIGHT_INDEX,
      POSE_LEFT_SHOULDER_INDEX,
      POSE_RIGHT_SHOULDER_INDEX,
    ];
    const leftShoulder = frame.landmarks[POSE_LEFT_SHOULDER_INDEX];
    const rightShoulder = frame.landmarks[POSE_RIGHT_SHOULDER_INDEX];
    if (leftShoulder && rightShoulder) {
      const p1 = projectNormalizedPointToCoverCanvas(leftShoulder.x, leftShoulder.y, projection);
      const p2 = projectNormalizedPointToCoverCanvas(rightShoulder.x, rightShoulder.y, projection);
      context.lineWidth = 3;
      context.strokeStyle = '#e0b86b';
      context.beginPath();
      context.moveTo(p1.x, p1.y);
      context.lineTo(p2.x, p2.y);
      context.stroke();
    }

    for (const idx of keyIndices) {
      const lm = frame.landmarks[idx];
      if (!lm) {
        continue;
      }
      const pt = projectNormalizedPointToCoverCanvas(lm.x, lm.y, projection);
      context.beginPath();
      context.arc(pt.x, pt.y, 5, 0, Math.PI * 2);
      context.fillStyle = '#38bdf8';
      context.fill();
    }
  }

  for (const anchor of frame.anchors) {
    if (!anchor.visible) {
      continue;
    }
    const pt = projectNormalizedPointToCoverCanvas(
      anchor.position.x,
      anchor.position.y,
      projection,
    );
    context.beginPath();
    context.arc(pt.x, pt.y, 7, 0, Math.PI * 2);
    context.fillStyle = '#4ade80';
    context.fill();
    context.lineWidth = 2;
    context.strokeStyle = '#090b0e';
    context.stroke();
  }
}

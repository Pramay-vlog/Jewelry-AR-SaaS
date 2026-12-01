import type { Landmark, NormalizedLandmark } from '@mediapipe/tasks-vision';

export type FingerId = 'index' | 'middle' | 'ring' | 'pinky';

export type Handedness = 'Left' | 'Right' | 'Unknown';

export type TrackerKind = 'hand' | 'face' | 'pose';

export type OcclusionProfile = 'ring' | 'wrist' | 'necklace' | 'earring' | 'none';

export type TrackingStatus = 'idle' | 'initializing' | 'ready' | 'tracking' | 'lost' | 'error';

export interface Vector3Like {
  x: number;
  y: number;
  z: number;
}

export interface FingerLandmarkPair {
  mcpIndex: number;
  pipIndex: number;
  label: string;
}

export interface AnchorBasis {
  /** Unit vector pointing along local +Y in Three.js after scene projection. */
  axis: Vector3Like;
  /** Unit vector pointing away from dorsal/front surface in MediaPipe space. */
  normal: Vector3Like;
  /** Unit vector orthogonal to axis and normal. */
  side: Vector3Like;
}

export interface RingAnchor {
  finger: FingerId;
  handedness: Handedness;
  /** Normalized image coordinates ([0..1] for x, y; relative depth for z). */
  position: Vector3Like;
  /** Normalized MCP joint coordinate. */
  mcp: Vector3Like;
  /** Normalized PIP joint coordinate. */
  pip: Vector3Like;
  /** Orthonormal frame for orienting a 3D ring around the finger shaft. */
  basis: AnchorBasis;
  /** Distance between MCP and PIP in normalized landmark space. */
  proximalLength: number;
  /** Distance between index MCP (5) and pinky MCP (17) as a hand-scale proxy. */
  palmWidth: number;
}

export interface PlacementAnchor {
  slotId: string;
  visible: boolean;
  position: Vector3Like;
  basis: AnchorBasis;
  /** Normalized reference span (palmWidth, faceWidth, or shoulderWidth). */
  scaleReference: number;
  /** Category-specific multiplier applied to scaleReference in screen pixels. */
  scaleFactor: number;
  occlusionProfile?: OcclusionProfile;
  label?: string;
}

export interface HandTrackingFrame {
  timestampMs: number;
  landmarks: NormalizedLandmark[];
  worldLandmarks: Landmark[];
  handedness: Handedness;
  handednessScore: number;
  anchor: RingAnchor | null;
}

export interface JewelryTrackingFrame {
  timestampMs: number;
  trackerKind: TrackerKind;
  handedness: Handedness;
  landmarks: NormalizedLandmark[];
  anchors: PlacementAnchor[];
  ringAnchor: RingAnchor | null;
}

export interface TrackingErrorInfo {
  title: string;
  message: string;
}

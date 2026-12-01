export {
  drawHandDebugOverlay,
  drawJewelryDebugOverlay,
  projectNormalizedPointToCoverCanvas,
} from './debugOverlay';
export type { CoverProjectionParams, ProjectedPoint } from './debugOverlay';
export {
  computeEarringAnchors,
  EARRING_FACE_SCALE_FACTOR,
  FACE_CHIN_INDEX,
  FACE_FOREHEAD_INDEX,
  FACE_LEFT_JAW_INDEX,
  FACE_LEFT_TRAGUS_INDEX,
  FACE_NOSE_TIP_INDEX,
  FACE_RIGHT_JAW_INDEX,
  FACE_RIGHT_TRAGUS_INDEX,
  MIN_FACE_LANDMARKS,
  YAW_OCCLUSION_THRESHOLD,
} from './earringAnchor';
export {
  applyAspectRatio,
  buildOrthonormalBasis,
  computeFingerAnchor,
  computeMultiFingerAnchors,
  computePalmNormal,
  DEFAULT_RING_ANCHOR_RATIO,
  dotProduct,
  EXPECTED_LANDMARK_COUNT,
  extractPrimaryHandFrame,
  FINGER_LANDMARK_PAIRS,
  FINGER_RELATIVE_WIDTH_SCALE,
  HAND_SKELETON_CONNECTIONS,
  INDEX_MCP_LANDMARK_INDEX,
  normalizeHandedness,
  PINKY_MCP_LANDMARK_INDEX,
  resolveAnatomicalHandedness,
  WRIST_LANDMARK_INDEX,
} from './fingerAnchor';
export type { ComputeFingerAnchorOptions, ExtractPrimaryHandOptions } from './fingerAnchor';
export {
  createHandLandmarkerHandle,
  DEFAULT_HAND_LANDMARKER_MODEL_PATH,
  DEFAULT_MEDIAPIPE_WASM_PATH,
} from './handLandmarkerService';
export type { HandLandmarkerConfig, HandLandmarkerHandle } from './handLandmarkerService';
export {
  createMultiTrackerHandle,
  DEFAULT_FACE_LANDMARKER_MODEL_PATH,
  DEFAULT_POSE_LANDMARKER_MODEL_PATH,
} from './multiTrackerService';
export type { MultiTrackerHandle, TrackerDetectionResult } from './multiTrackerService';
export {
  computeNecklaceAnchors,
  MIN_POSE_LANDMARKS,
  MIN_SHOULDER_VISIBILITY,
  NECKLACE_SHOULDER_SCALE_FACTOR,
  POSE_LEFT_SHOULDER_INDEX,
  POSE_MOUTH_LEFT_INDEX,
  POSE_MOUTH_RIGHT_INDEX,
  POSE_RIGHT_SHOULDER_INDEX,
} from './necklaceAnchor';
export {
  DEFAULT_ONE_EURO_CONFIG,
  DEFAULT_TRACKING_GRACE_MS,
  MultiAnchorSmoother,
  OneEuroScalarFilter,
  RingAnchorSmoother,
} from './oneEuroFilter';
export type { OneEuroFilterConfig } from './oneEuroFilter';
export {
  computeBraceletFitMultiplier,
  computeRingFitMultiplier,
  computeWatchCaseFitMultiplier,
  DEFAULT_RING_DIAMETER_MM,
  DEFAULT_WATCH_CASE_MM,
  DEFAULT_WRIST_WIDTH_MM,
  estimateWristCircumferenceMm,
  findClosestRingSize,
  RING_SIZE_CHART,
  STANDARD_CREDIT_CARD_WIDTH_MM,
  WATCH_CASE_SIZES_MM,
} from './sizing';
export type { RingSizeEntry, WatchCaseSizeMm } from './sizing';
export {
  buildSampleModelDetection,
  getSampleModelsForCategory,
  SAMPLE_STUDIO_MODELS,
} from './sampleModels';
export type { SampleStudioModel, TryOnInputMode } from './sampleModels';
export type {
  AnchorBasis,
  FingerId,
  FingerLandmarkPair,
  Handedness,
  HandTrackingFrame,
  JewelryTrackingFrame,
  OcclusionProfile,
  PlacementAnchor,
  RingAnchor,
  TrackerKind,
  TrackingErrorInfo,
  TrackingStatus,
  Vector3Like,
} from './types';
export { useHandTracking } from './useHandTracking';
export type { UseHandTrackingOptions, UseHandTrackingResult } from './useHandTracking';
export {
  extractJewelryFrame,
  getTrackerKindForCategory,
  RING_TO_PALM_SCALE_FACTOR,
  useJewelryTracking,
} from './useJewelryTracking';
export type {
  ExtractFrameConfig,
  UseJewelryTrackingOptions,
  UseJewelryTrackingResult,
} from './useJewelryTracking';
export {
  buildBraceletStackSlots,
  computeWristPlacementAnchors,
  DEFAULT_BRACELET_STACK_SPACING,
  MIDDLE_MCP_LANDMARK_INDEX,
  WRIST_TO_PALM_SCALE_FACTOR,
} from './wristAnchor';

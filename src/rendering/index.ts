export { createFallbackViewerController, VIEWER_POI_PRESETS } from './fallbackScene';
export type { FallbackViewerController, ViewerPoiId, ViewerPoiPreset } from './fallbackScene';
export { createDepthOccluderMesh, OCCLUDER_NODE_NAME, syncGroupDepthOccluder } from './occlusion';
export {
  applyMetalPresetToRing,
  enhanceJewelryMaterials,
  LIGHTING_PRESETS,
  METAL_PRESETS,
} from './presets';
export type { LightingPreset, LightingPresetId, MetalPreset, MetalPresetId } from './presets';
export {
  createFallbackRingGroup,
  DEFAULT_DRACO_DECODER_PATH,
  DEFAULT_KTX2_TRANSCODER_PATH,
  disposeObject3D,
  loadRingAsset,
  normalizeRingRoot,
  parseRingAssetBuffer,
  SAMPLE_RING_ASSET,
} from './ringLoader';
export type { LoadedRingAssetDetails, LoadRingAssetOptions } from './ringLoader';
export { computePlacementTransform, computeRingTransformFromAnchor } from './ringPlacement';
export { createRingSceneController } from './ringScene';
export type { RingSceneController } from './ringScene';
export type {
  ComputedRingTransform,
  RendererStatus,
  RendererSupportResult,
  RingAssetSpec,
  RingModelStatus,
  RingPlacementConfig,
  ViewportMetrics,
} from './types';
export { useJewelryRenderer, useRingRenderer } from './useRingRenderer';
export type {
  JewelrySlotAsset,
  UseJewelryRendererOptions,
  UseRingRendererOptions,
  UseRingRendererResult,
} from './useRingRenderer';
export { updateWatchHands } from './watchAnimation';
export { checkWebGLSupport } from './webglSupport';

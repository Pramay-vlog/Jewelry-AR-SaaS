export interface RingAssetSpec {
  id: string;
  name: string;
  metalLabel: string;
  modelUrl: string;
  scaleMultiplier: number;
  axialOffsetRatio: number;
}

export type RingModelStatus = 'idle' | 'loading' | 'ready' | 'fallback' | 'error';

export type RendererStatus = 'idle' | 'ready' | 'unsupported' | 'error';

export interface RendererSupportResult {
  supported: boolean;
  reason: string | null;
}

export interface ViewportMetrics {
  videoWidth: number;
  videoHeight: number;
  canvasWidth: number;
  canvasHeight: number;
  mirrored: boolean;
}

export interface RingPlacementConfig {
  scaleMultiplier: number;
  fitScale: number;
  axialOffsetRatio: number;
  anchorOffset?: { x: number; y: number; z: number };
}

export interface ComputedRingTransform {
  position: { x: number; y: number; z: number };
  quaternion: [number, number, number, number];
  uniformScale: number;
}

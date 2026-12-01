import type { MetalPresetId } from '../rendering';
import type { FingerId } from '../tracking';

export type JewelryCategory = 'ring' | 'earring' | 'bracelet' | 'necklace' | 'watch' | 'watch-set';

export type AssetStatus = 'draft' | 'approved' | 'archived';

export interface RingDimensionsMm {
  innerDiameterMm?: number;
  bandWidthMm?: number;
}

export interface RingAnchorOffset {
  x: number;
  y: number;
  z: number;
}

export interface RingAssetCompression {
  draco?: boolean;
  ktx2?: boolean;
}

export interface CompanionAssetSpec {
  id: string;
  name: string;
  modelUrl: string;
  axialOffset: number;
  scale: number;
  materialPreset: MetalPresetId;
}

export interface JewelryAssetMetadata {
  assetId: string;
  name: string;
  category: JewelryCategory;
  format: 'glb';
  version: number;
  units: 'meters';
  targetFinger: FingerId;
  anchorOffset: RingAnchorOffset;
  scale: number;
  materialPreset: MetalPresetId;
  modelUrl: string;
  status: AssetStatus;
  dimensionsMm?: RingDimensionsMm;
  compression?: RingAssetCompression;
  companionAssets?: CompanionAssetSpec[];
}

export type RingAssetMetadata = JewelryAssetMetadata;

export interface MetadataParseResult {
  ok: true;
  value: JewelryAssetMetadata;
}

export interface MetadataParseError {
  ok: false;
  errors: string[];
}

export type MetadataValidationOutcome = MetadataParseResult | MetadataParseError;

export interface GlbValidationStats {
  byteLength: number;
  meshCount: number;
  triangleCount: number;
  materialCount: number;
  textureCount: number;
  maxTextureDimension: number;
  boundingBox: { x: number; y: number; z: number };
  centerOffset: { x: number; y: number; z: number };
  extensionsUsed?: string[];
  usesDraco?: boolean;
  usesKtx2?: boolean;
}

export interface GlbValidationReport {
  valid: boolean;
  errors: string[];
  warnings: string[];
  stats: GlbValidationStats;
}

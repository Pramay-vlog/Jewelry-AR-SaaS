export {
  DEFAULT_CATALOG_URL,
  DEFAULT_JEWELRY_CATALOG,
  DEFAULT_RING_CATALOG,
  DEFAULT_SUITE_CATALOG_URL,
  getCatalogByCategory,
  loadRingCatalog,
} from './catalog';
export {
  GLB_HEADER_BYTES,
  GLB_JSON_CHUNK_TYPE,
  GLB_MAGIC,
  MAX_GLB_BYTES,
  MAX_TEXTURE_DIMENSION,
  MAX_TRIANGLES,
  parseGlbJsonExtensions,
  validateGlbBinaryHeader,
  validateParsedRingScene,
  WARN_GLB_BYTES,
  WARN_TEXTURE_DIMENSION,
  WARN_TRIANGLES,
} from './glbValidator';
export type { GlbExtensionReport, HeaderValidationResult } from './glbValidator';
export { parseJewelryAssetMetadata, parseRingAssetMetadata, toRingAssetSpec } from './metadata';
export type { ParseAssetMetadataOptions } from './metadata';
export type {
  AssetStatus,
  CompanionAssetSpec,
  GlbValidationReport,
  GlbValidationStats,
  JewelryAssetMetadata,
  JewelryCategory,
  MetadataParseError,
  MetadataParseResult,
  MetadataValidationOutcome,
  RingAnchorOffset,
  RingAssetCompression,
  RingAssetMetadata,
  RingDimensionsMm,
} from './types';

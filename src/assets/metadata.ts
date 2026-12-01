import type { MetalPresetId, RingAssetSpec } from '../rendering';
import type { FingerId } from '../tracking';
import type {
  CompanionAssetSpec,
  JewelryAssetMetadata,
  JewelryCategory,
  MetadataValidationOutcome,
} from './types';

const VALID_CATEGORIES = new Set<JewelryCategory>([
  'ring',
  'earring',
  'bracelet',
  'necklace',
  'watch',
  'watch-set',
]);
const VALID_FINGERS = new Set<FingerId>(['index', 'middle', 'ring', 'pinky']);
const VALID_METALS = new Set<MetalPresetId>(['yellow-gold', 'white-gold', 'rose-gold', 'platinum']);
const VALID_STATUSES = new Set(['draft', 'approved', 'archived']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isSafeAssetUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (trimmed.startsWith('/')) {
    return !trimmed.startsWith('//');
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export interface ParseAssetMetadataOptions {
  allowedCategories?: ReadonlySet<JewelryCategory>;
}

export function parseJewelryAssetMetadata(
  input: unknown,
  options: ParseAssetMetadataOptions = {},
): MetadataValidationOutcome {
  if (!isRecord(input)) {
    return { ok: false, errors: ['Metadata must be a JSON object.'] };
  }

  const errors: string[] = [];
  const allowedCategories = options.allowedCategories ?? VALID_CATEGORIES;

  if (typeof input.assetId !== 'string' || input.assetId.trim().length === 0) {
    errors.push('assetId must be a non-empty string.');
  }
  if (typeof input.name !== 'string' || input.name.trim().length === 0) {
    errors.push('name must be a non-empty string.');
  }
  if (
    typeof input.category !== 'string' ||
    !allowedCategories.has(input.category as JewelryCategory)
  ) {
    const allowedList = [...allowedCategories].join(', ');
    errors.push(`category must be one of: ${allowedList}.`);
  }
  if (input.format !== 'glb') {
    errors.push('format must be "glb".');
  }
  if (!isFiniteNumber(input.version) || !Number.isInteger(input.version) || input.version < 1) {
    errors.push('version must be a positive integer (>= 1).');
  }
  if (input.units !== 'meters') {
    errors.push('units must be "meters".');
  }
  const fingerValue = input.targetFinger ?? 'ring';
  if (typeof fingerValue !== 'string' || !VALID_FINGERS.has(fingerValue as FingerId)) {
    errors.push('targetFinger must be one of: index, middle, ring, pinky.');
  }
  if (
    typeof input.materialPreset !== 'string' ||
    !VALID_METALS.has(input.materialPreset as MetalPresetId)
  ) {
    errors.push('materialPreset must be one of: yellow-gold, white-gold, rose-gold, platinum.');
  }
  if (!isFiniteNumber(input.scale) || input.scale <= 0 || input.scale > 10) {
    errors.push('scale must be a positive number in (0, 10].');
  }
  if (typeof input.modelUrl !== 'string' || !isSafeAssetUrl(input.modelUrl)) {
    errors.push('modelUrl must be a root-relative path (/...) or an http(s) URL.');
  }
  if (typeof input.status !== 'string' || !VALID_STATUSES.has(input.status)) {
    errors.push('status must be one of: draft, approved, archived.');
  }

  if (!isRecord(input.anchorOffset)) {
    errors.push('anchorOffset must be an object with x, y, z numbers.');
  } else if (
    !isFiniteNumber(input.anchorOffset.x) ||
    !isFiniteNumber(input.anchorOffset.y) ||
    !isFiniteNumber(input.anchorOffset.z)
  ) {
    errors.push('anchorOffset.x, anchorOffset.y, and anchorOffset.z must be finite numbers.');
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  const anchorOffset = input.anchorOffset as Record<string, number>;
  const metadata: JewelryAssetMetadata = {
    assetId: (input.assetId as string).trim(),
    name: (input.name as string).trim(),
    category: input.category as JewelryCategory,
    format: 'glb',
    version: input.version as number,
    units: 'meters',
    targetFinger: fingerValue as FingerId,
    anchorOffset: {
      x: anchorOffset.x ?? 0,
      y: anchorOffset.y ?? 0,
      z: anchorOffset.z ?? 0,
    },
    scale: input.scale as number,
    materialPreset: input.materialPreset as MetalPresetId,
    modelUrl: (input.modelUrl as string).trim(),
    status: input.status as JewelryAssetMetadata['status'],
  };

  if (isRecord(input.dimensionsMm)) {
    const dims: NonNullable<JewelryAssetMetadata['dimensionsMm']> = {};
    if (isFiniteNumber(input.dimensionsMm.innerDiameterMm)) {
      dims.innerDiameterMm = input.dimensionsMm.innerDiameterMm;
    }
    if (isFiniteNumber(input.dimensionsMm.bandWidthMm)) {
      dims.bandWidthMm = input.dimensionsMm.bandWidthMm;
    }
    metadata.dimensionsMm = dims;
  }

  if (isRecord(input.compression)) {
    metadata.compression = {
      draco: Boolean(input.compression.draco),
      ktx2: Boolean(input.compression.ktx2),
    };
  }

  if (Array.isArray(input.companionAssets)) {
    const companions: CompanionAssetSpec[] = [];
    for (const item of input.companionAssets) {
      if (
        isRecord(item) &&
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        typeof item.modelUrl === 'string' &&
        isSafeAssetUrl(item.modelUrl) &&
        isFiniteNumber(item.axialOffset) &&
        isFiniteNumber(item.scale) &&
        typeof item.materialPreset === 'string' &&
        VALID_METALS.has(item.materialPreset as MetalPresetId)
      ) {
        companions.push({
          id: item.id,
          name: item.name,
          modelUrl: item.modelUrl.trim(),
          axialOffset: item.axialOffset,
          scale: item.scale,
          materialPreset: item.materialPreset as MetalPresetId,
        });
      }
    }
    if (companions.length > 0) {
      metadata.companionAssets = companions;
    }
  }

  return { ok: true, value: metadata };
}

const RING_ONLY_CATEGORIES = new Set<JewelryCategory>(['ring']);

/**
 * Validates ring-only metadata (preserving strict Release 2 ring validation behavior).
 */
export function parseRingAssetMetadata(input: unknown): MetadataValidationOutcome {
  return parseJewelryAssetMetadata(input, { allowedCategories: RING_ONLY_CATEGORIES });
}

export function toRingAssetSpec(metadata: JewelryAssetMetadata): RingAssetSpec {
  return {
    id: metadata.assetId,
    name: metadata.name,
    metalLabel: metadata.materialPreset,
    modelUrl: metadata.modelUrl,
    scaleMultiplier: metadata.scale,
    axialOffsetRatio: metadata.anchorOffset.y,
  };
}

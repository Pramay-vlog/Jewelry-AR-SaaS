import { describe, expect, it } from 'vitest';
import { parseRingAssetMetadata, toRingAssetSpec } from './metadata';

const VALID_METADATA = {
  assetId: 'solitaire-gold-01',
  name: 'Classic Solitaire Band',
  category: 'ring',
  format: 'glb',
  version: 1,
  units: 'meters',
  targetFinger: 'ring',
  anchorOffset: { x: 0, y: 0.02, z: 0 },
  scale: 1.05,
  materialPreset: 'yellow-gold',
  modelUrl: '/assets/rings/solitaire-gold.glb',
  status: 'approved',
  dimensionsMm: { innerDiameterMm: 17.3, bandWidthMm: 2.4 },
  compression: { draco: true, ktx2: false },
};

describe('parseRingAssetMetadata', () => {
  it('parses valid ring asset metadata and converts to RingAssetSpec', () => {
    const outcome = parseRingAssetMetadata(VALID_METADATA);

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) {
      return;
    }

    expect(outcome.value.assetId).toBe('solitaire-gold-01');
    expect(outcome.value.compression).toEqual({ draco: true, ktx2: false });

    const spec = toRingAssetSpec(outcome.value);
    expect(spec).toEqual({
      id: 'solitaire-gold-01',
      name: 'Classic Solitaire Band',
      metalLabel: 'yellow-gold',
      modelUrl: '/assets/rings/solitaire-gold.glb',
      scaleMultiplier: 1.05,
      axialOffsetRatio: 0.02,
    });
  });

  it('rejects non-object inputs and invalid fields with clear error messages', () => {
    expect(parseRingAssetMetadata('not-an-object').ok).toBe(false);

    const invalid = parseRingAssetMetadata({
      ...VALID_METADATA,
      category: 'necklace',
      version: 0,
      targetFinger: 'thumb',
      materialPreset: 'brass',
      scale: -1,
    });

    expect(invalid.ok).toBe(false);
    if (invalid.ok) {
      return;
    }

    expect(invalid.errors.length).toBeGreaterThanOrEqual(5);
  });
});

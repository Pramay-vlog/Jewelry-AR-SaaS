import { parseJewelryAssetMetadata } from './metadata';
import type { JewelryAssetMetadata, JewelryCategory, RingAssetMetadata } from './types';

export const DEFAULT_CATALOG_URL = '/assets/rings/catalog.json';
export const DEFAULT_SUITE_CATALOG_URL = '/assets/catalog.json';

export const DEFAULT_RING_CATALOG: readonly RingAssetMetadata[] = [
  {
    assetId: 'solitaire-gold-01',
    name: 'Classic Solitaire Band',
    category: 'ring',
    format: 'glb',
    version: 1,
    units: 'meters',
    targetFinger: 'ring',
    anchorOffset: { x: 0, y: 0, z: 0 },
    scale: 1,
    materialPreset: 'yellow-gold',
    modelUrl: '/assets/rings/solitaire-gold.glb',
    status: 'approved',
    dimensionsMm: { innerDiameterMm: 17.3, bandWidthMm: 2.4 },
    compression: { draco: false, ktx2: false },
  },
  {
    assetId: 'eternity-pave-01',
    name: 'Eternity Pavé Band',
    category: 'ring',
    format: 'glb',
    version: 1,
    units: 'meters',
    targetFinger: 'ring',
    anchorOffset: { x: 0, y: 0.04, z: 0 },
    scale: 0.96,
    materialPreset: 'white-gold',
    modelUrl: '/assets/rings/eternity-pave.glb',
    status: 'approved',
    dimensionsMm: { innerDiameterMm: 17.0, bandWidthMm: 2.1 },
    compression: { draco: false, ktx2: false },
  },
  {
    assetId: 'halo-rose-01',
    name: 'Halo Cushion Ring',
    category: 'ring',
    format: 'glb',
    version: 1,
    units: 'meters',
    targetFinger: 'ring',
    anchorOffset: { x: 0, y: -0.02, z: 0 },
    scale: 1.06,
    materialPreset: 'rose-gold',
    modelUrl: '/assets/rings/halo-rose.glb',
    status: 'approved',
    dimensionsMm: { innerDiameterMm: 17.5, bandWidthMm: 2.2 },
    compression: { draco: false, ktx2: false },
  },
];

export const DEFAULT_JEWELRY_CATALOG: readonly JewelryAssetMetadata[] = [
  ...DEFAULT_RING_CATALOG,
  {
    assetId: 'pearl-drop-earring-01',
    name: 'Pearl Drop Earrings',
    category: 'earring',
    format: 'glb',
    version: 1,
    units: 'meters',
    targetFinger: 'ring',
    anchorOffset: { x: 0, y: -0.18, z: 0 },
    scale: 1.0,
    materialPreset: 'yellow-gold',
    modelUrl: '/assets/earrings/pearl-drop.glb',
    status: 'approved',
  },
  {
    assetId: 'diamond-hoop-earring-01',
    name: 'Pavé Diamond Hoops',
    category: 'earring',
    format: 'glb',
    version: 1,
    units: 'meters',
    targetFinger: 'ring',
    anchorOffset: { x: 0, y: -0.12, z: 0 },
    scale: 0.95,
    materialPreset: 'white-gold',
    modelUrl: '/assets/earrings/diamond-hoop.glb',
    status: 'approved',
  },
  {
    assetId: 'tennis-bangle-stack-01',
    name: 'Tennis Pavé Stack',
    category: 'bracelet',
    format: 'glb',
    version: 1,
    units: 'meters',
    targetFinger: 'ring',
    anchorOffset: { x: 0, y: 0, z: 0 },
    scale: 1.0,
    materialPreset: 'white-gold',
    modelUrl: '/assets/bracelets/tennis-bangle.glb',
    status: 'approved',
    companionAssets: [
      {
        id: 'stack-cuff-1',
        name: 'Sculpted Beaded Cuff',
        modelUrl: '/assets/bracelets/chain-cuff.glb',
        axialOffset: -0.26,
        scale: 0.98,
        materialPreset: 'yellow-gold',
      },
      {
        id: 'stack-tennis-2',
        name: 'Rose Pavé Bangle',
        modelUrl: '/assets/bracelets/tennis-bangle.glb',
        axialOffset: -0.52,
        scale: 0.96,
        materialPreset: 'rose-gold',
      },
    ],
  },
  {
    assetId: 'chain-cuff-stack-01',
    name: 'Sculpted Cuff Trio',
    category: 'bracelet',
    format: 'glb',
    version: 1,
    units: 'meters',
    targetFinger: 'ring',
    anchorOffset: { x: 0, y: 0, z: 0 },
    scale: 1.0,
    materialPreset: 'yellow-gold',
    modelUrl: '/assets/bracelets/chain-cuff.glb',
    status: 'approved',
    companionAssets: [
      {
        id: 'stack-cuff-2',
        name: 'Pavé Accent Bangle',
        modelUrl: '/assets/bracelets/tennis-bangle.glb',
        axialOffset: -0.26,
        scale: 0.98,
        materialPreset: 'yellow-gold',
      },
      {
        id: 'stack-cuff-3',
        name: 'Platinum Cuff',
        modelUrl: '/assets/bracelets/chain-cuff.glb',
        axialOffset: -0.52,
        scale: 0.96,
        materialPreset: 'platinum',
      },
    ],
  },
  {
    assetId: 'pendant-necklace-01',
    name: 'Solitaire Pendant Necklace',
    category: 'necklace',
    format: 'glb',
    version: 1,
    units: 'meters',
    targetFinger: 'ring',
    anchorOffset: { x: 0, y: -0.06, z: 0 },
    scale: 1.0,
    materialPreset: 'yellow-gold',
    modelUrl: '/assets/necklaces/pendant-chain.glb',
    status: 'approved',
  },
  {
    assetId: 'classic-chronograph-01',
    name: 'Classic Chronograph Watch',
    category: 'watch',
    format: 'glb',
    version: 1,
    units: 'meters',
    targetFinger: 'ring',
    anchorOffset: { x: 0, y: 0, z: 0 },
    scale: 1.0,
    materialPreset: 'platinum',
    modelUrl: '/assets/watches/classic-chronograph.glb',
    status: 'approved',
  },
  {
    assetId: 'royal-watch-set-01',
    name: 'Chronograph & Bracelet Set',
    category: 'watch-set',
    format: 'glb',
    version: 1,
    units: 'meters',
    targetFinger: 'ring',
    anchorOffset: { x: 0, y: 0, z: 0 },
    scale: 1.0,
    materialPreset: 'yellow-gold',
    modelUrl: '/assets/watches/classic-chronograph.glb',
    status: 'approved',
    companionAssets: [
      {
        id: 'set-bangle-proximal',
        name: 'Companion Tennis Bangle',
        modelUrl: '/assets/bracelets/tennis-bangle.glb',
        axialOffset: -0.36,
        scale: 0.94,
        materialPreset: 'yellow-gold',
      },
      {
        id: 'set-cuff-proximal',
        name: 'Companion Beaded Cuff',
        modelUrl: '/assets/bracelets/chain-cuff.glb',
        axialOffset: -0.64,
        scale: 0.92,
        materialPreset: 'rose-gold',
      },
    ],
  },
];

export function getCatalogByCategory(
  catalog: readonly JewelryAssetMetadata[],
  category: JewelryCategory,
): JewelryAssetMetadata[] {
  return catalog.filter((item) => item.category === category);
}

export async function loadRingCatalog(
  catalogUrl: string = DEFAULT_CATALOG_URL,
): Promise<RingAssetMetadata[]> {
  const catalogResponse = await fetch(catalogUrl);
  if (!catalogResponse.ok) {
    throw new Error(`Failed to fetch catalog (${String(catalogResponse.status)}).`);
  }

  const catalogJson: unknown = await catalogResponse.json();
  if (
    typeof catalogJson !== 'object' ||
    catalogJson === null ||
    !Array.isArray((catalogJson as { manifests?: unknown }).manifests)
  ) {
    throw new Error('Catalog JSON must contain a manifests array.');
  }

  const manifestUrls = (catalogJson as { manifests: unknown[] }).manifests.filter(
    (item): item is string => typeof item === 'string' && item.trim().length > 0,
  );

  const loaded: RingAssetMetadata[] = [];
  for (const url of manifestUrls) {
    const res = await fetch(url);
    if (!res.ok) {
      continue;
    }
    const rawMeta: unknown = await res.json();
    const parsed = parseJewelryAssetMetadata(rawMeta);
    if (parsed.ok && parsed.value.status === 'approved') {
      loaded.push(parsed.value);
    }
  }

  return loaded.length > 0 ? loaded : [...DEFAULT_RING_CATALOG];
}

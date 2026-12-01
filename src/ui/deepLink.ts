import { getCatalogByCategory, type JewelryAssetMetadata, type JewelryCategory } from '../assets';
import type { MetalPresetId } from '../rendering';
import type { TryOnInputMode } from '../tracking';

export type DeepLinkMode = 'vto' | '3d' | 'model' | 'sizer';

export interface ParsedTryOnDeepLink {
  category: JewelryCategory;
  assetId: string;
  metalPreset?: MetalPresetId;
  inputMode: TryOnInputMode;
  show3DPreview: boolean;
  sizerOpen: boolean;
}

const VALID_CATEGORIES = new Set<JewelryCategory>([
  'ring',
  'earring',
  'bracelet',
  'necklace',
  'watch',
  'watch-set',
]);

const VALID_METALS = new Set<MetalPresetId>(['yellow-gold', 'white-gold', 'rose-gold', 'platinum']);

export function parseTryOnQueryParams(
  search: string,
  catalog: readonly JewelryAssetMetadata[],
): ParsedTryOnDeepLink {
  const params = new URLSearchParams(search);

  const rawCategory = params.get('category') as JewelryCategory | null;
  const rawModel = params.get('model');
  const rawMode = params.get('mode') as DeepLinkMode | null;
  const rawMetal = params.get('metal') as MetalPresetId | null;

  // Allow ?model=<id> alone to resolve its matching category safely from whitelist catalog
  const matchedById = rawModel ? catalog.find((item) => item.assetId === rawModel) : undefined;

  let category: JewelryCategory = 'ring';
  if (rawCategory && VALID_CATEGORIES.has(rawCategory)) {
    category = rawCategory;
  } else if (matchedById) {
    category = matchedById.category;
  }

  const categoryItems = getCatalogByCategory(catalog, category);
  const chosenItem =
    (matchedById && matchedById.category === category ? matchedById : undefined) ??
    categoryItems[0] ??
    catalog[0];

  if (!chosenItem) {
    throw new Error('Jewelry catalog cannot be empty.');
  }

  const metalPreset = rawMetal && VALID_METALS.has(rawMetal) ? rawMetal : undefined;

  return {
    category,
    assetId: chosenItem.assetId,
    metalPreset,
    inputMode: rawMode === 'model' ? 'model' : 'camera',
    show3DPreview: rawMode === '3d',
    sizerOpen: rawMode === 'sizer',
  };
}

export function buildTryOnShareUrl(
  baseUrl: string,
  options: {
    category: JewelryCategory;
    assetId: string;
    mode: DeepLinkMode;
    metalPreset?: MetalPresetId;
  },
): string {
  const url = new URL(baseUrl);
  url.hash = '';
  url.searchParams.set('category', options.category);
  url.searchParams.set('model', options.assetId);
  url.searchParams.set('mode', options.mode);
  if (options.metalPreset) {
    url.searchParams.set('metal', options.metalPreset);
  }
  return url.toString();
}

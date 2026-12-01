import { resolveDefaultSaasApiUrl, resolvePublicAssetDownloadUrl } from '../api';
import type { PublicProductConfig } from '../api';
import { DEFAULT_JEWELRY_CATALOG, type JewelryAssetMetadata } from '../assets';

export interface WidgetEmbedParams {
  isWidgetEmbed: boolean;
  productId: string | null;
  apiUrl: string;
  embedOrigin: string | null;
  widgetVersion: string | null;
}

export function parseWidgetEmbedParams(search: string): WidgetEmbedParams {
  const params = new URLSearchParams(search);
  const embedMode = params.get('embed');
  const productId = params.get('productId')?.trim() || null;
  const apiUrlParam = params.get('apiUrl')?.trim();
  const embedOrigin = params.get('embedOrigin')?.trim() || null;
  const widgetVersion = params.get('widgetVersion')?.trim() || null;

  return {
    isWidgetEmbed: embedMode === 'widget',
    productId,
    apiUrl: apiUrlParam || resolveDefaultSaasApiUrl(),
    embedOrigin,
    widgetVersion,
  };
}

export function toPublishedJewelryAssetMetadata(
  product: PublicProductConfig,
  apiUrl: string,
  embedOrigin?: string | null,
): JewelryAssetMetadata {
  const categoryTemplate =
    DEFAULT_JEWELRY_CATALOG.find((item) => item.category === product.category) ??
    DEFAULT_JEWELRY_CATALOG[0];

  return {
    assetId: product.asset.id,
    name: product.name,
    category: product.category,
    format: 'glb',
    version: product.asset.version,
    units: 'meters',
    targetFinger: categoryTemplate?.targetFinger ?? 'ring',
    anchorOffset: categoryTemplate?.anchorOffset ?? { x: 0, y: 0.45, z: 0 },
    scale: categoryTemplate?.scale ?? 1,
    materialPreset: categoryTemplate?.materialPreset ?? 'yellow-gold',
    modelUrl: resolvePublicAssetDownloadUrl(apiUrl, product.asset.downloadUrl, embedOrigin),
    status: 'approved',
  };
}

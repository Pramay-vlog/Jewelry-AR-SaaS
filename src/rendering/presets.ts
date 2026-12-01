import * as THREE from 'three';

export type MetalPresetId = 'yellow-gold' | 'white-gold' | 'rose-gold' | 'platinum';

export type LightingPresetId = 'studio' | 'warm-daylight' | 'cool-gallery';

export interface MetalPreset {
  id: MetalPresetId;
  label: string;
  colorHex: string;
  metalness: number;
  roughness: number;
  swatchGradient: string;
}

export interface LightingPreset {
  id: LightingPresetId;
  label: string;
  exposure: number;
  keyColorHex: string;
  keyIntensity: number;
  fillColorHex: string;
  fillIntensity: number;
  ambientIntensity: number;
}

export const METAL_PRESETS: Record<MetalPresetId, MetalPreset> = {
  'yellow-gold': {
    id: 'yellow-gold',
    label: '18k Yellow Gold',
    colorHex: '#e4be6a',
    metalness: 0.94,
    roughness: 0.18,
    swatchGradient: 'radial-gradient(circle at 35% 35%, #fff2c6, #d4a64a 65%, #7e5b18)',
  },
  'white-gold': {
    id: 'white-gold',
    label: '18k White Gold',
    colorHex: '#e8eaee',
    metalness: 0.95,
    roughness: 0.14,
    swatchGradient: 'radial-gradient(circle at 35% 35%, #ffffff, #d1d5de 65%, #7c8290)',
  },
  'rose-gold': {
    id: 'rose-gold',
    label: '18k Rose Gold',
    colorHex: '#e3a895',
    metalness: 0.93,
    roughness: 0.18,
    swatchGradient: 'radial-gradient(circle at 35% 35%, #ffe6dc, #d99580 65%, #8a4f3f)',
  },
  platinum: {
    id: 'platinum',
    label: 'Platinum 950',
    colorHex: '#d9dde3',
    metalness: 0.96,
    roughness: 0.12,
    swatchGradient: 'radial-gradient(circle at 35% 35%, #f8fafc, #b9c1cc 65%, #656e7a)',
  },
};

export const LIGHTING_PRESETS: Record<LightingPresetId, LightingPreset> = {
  studio: {
    id: 'studio',
    label: 'Studio Neutral',
    exposure: 1.1,
    keyColorHex: '#ffffff',
    keyIntensity: 1.35,
    fillColorHex: '#fff4dc',
    fillIntensity: 0.65,
    ambientIntensity: 0.45,
  },
  'warm-daylight': {
    id: 'warm-daylight',
    label: 'Warm Daylight',
    exposure: 1.2,
    keyColorHex: '#fff1d6',
    keyIntensity: 1.5,
    fillColorHex: '#ffdcb8',
    fillIntensity: 0.75,
    ambientIntensity: 0.55,
  },
  'cool-gallery': {
    id: 'cool-gallery',
    label: 'Cool Gallery',
    exposure: 1.05,
    keyColorHex: '#eef5ff',
    keyIntensity: 1.4,
    fillColorHex: '#dbeafe',
    fillIntensity: 0.6,
    ambientIntensity: 0.4,
  },
};

function isGemstoneMaterial(meshName: string, material: THREE.MeshStandardMaterial): boolean {
  if (/gem|diamond|stone/i.test(meshName) || /gem|diamond|stone/i.test(material.name)) {
    return true;
  }
  return material.transparent || material.metalness < 0.5;
}

function applyToMaterial(meshName: string, material: unknown, preset: MetalPreset): boolean {
  if (!(material instanceof THREE.MeshStandardMaterial)) {
    return false;
  }
  if (isGemstoneMaterial(meshName, material)) {
    return false;
  }

  material.color.set(preset.colorHex);
  material.metalness = preset.metalness;
  material.roughness = preset.roughness;
  material.envMapIntensity = 1.45;
  material.needsUpdate = true;
  return true;
}

function upgradeGemMaterial(meshName: string, material: unknown): THREE.Material | null {
  if (!(material instanceof THREE.MeshStandardMaterial)) {
    return null;
  }
  if (!isGemstoneMaterial(meshName, material)) {
    return null;
  }

  const label = `${meshName} ${material.name}`;
  const isWatchDial = /dial/i.test(label);
  const isPearl = /pearl/i.test(label);

  const physical =
    material instanceof THREE.MeshPhysicalMaterial
      ? material
      : new THREE.MeshPhysicalMaterial({
          name: material.name,
          color: material.color.clone(),
          metalness: material.metalness,
          roughness: material.roughness,
        });

  if (isWatchDial) {
    physical.clearcoat = 0.75;
    physical.clearcoatRoughness = 0.06;
    physical.envMapIntensity = 1.4;
  } else if (isPearl) {
    physical.clearcoat = 0.9;
    physical.clearcoatRoughness = 0.09;
    physical.iridescence = 0.45;
    physical.iridescenceIOR = 1.45;
    physical.sheen = 0.35;
    physical.envMapIntensity = 1.6;
  } else {
    // Keep AR diamonds opaque/high-dispersion over transparent video so facets sparkle brightly.
    physical.ior = 2.417;
    physical.dispersion = 3.5;
    physical.clearcoat = 1.0;
    physical.clearcoatRoughness = 0.03;
    physical.specularIntensity = 1.0;
    physical.iridescence = 0.28;
    physical.iridescenceIOR = 1.85;
    physical.roughness = 0.03;
    physical.metalness = 0.08;
    physical.transmission = 0;
    physical.transparent = false;
    physical.opacity = 1;
    physical.envMapIntensity = 2.2;
    physical.flatShading = true;
  }

  physical.needsUpdate = true;
  if (physical !== material) {
    material.dispose();
  }
  return physical;
}

/**
 * Enhances gemstone, pearl, and sapphire dial materials to physical optics for crisp AR brilliance.
 */
export function enhanceJewelryMaterials(root: THREE.Object3D): number {
  let enhancedCount = 0;

  root.traverse((child) => {
    if (!(child instanceof THREE.Mesh) || child.userData.isOccluder === true) {
      return;
    }

    const material: unknown = child.material;
    if (Array.isArray(material)) {
      const nextMaterials = material.map((item) => {
        const upgraded = upgradeGemMaterial(child.name, item);
        if (upgraded) {
          enhancedCount += 1;
          return upgraded;
        }
        return item as THREE.Material;
      });
      child.material = nextMaterials;
    } else {
      const upgraded = upgradeGemMaterial(child.name, material);
      if (upgraded) {
        child.material = upgraded;
        enhancedCount += 1;
      }
    }
  });

  return enhancedCount;
}

export function applyMetalPresetToRing(root: THREE.Object3D, presetId: MetalPresetId): number {
  const preset = METAL_PRESETS[presetId];
  let updatedCount = 0;

  root.traverse((child) => {
    if (child instanceof THREE.Mesh && child.userData.isOccluder !== true) {
      const material: unknown = child.material;
      if (Array.isArray(material)) {
        for (const item of material) {
          if (applyToMaterial(child.name, item, preset)) {
            updatedCount += 1;
          }
        }
      } else if (applyToMaterial(child.name, material, preset)) {
        updatedCount += 1;
      }
    }
  });

  return updatedCount;
}

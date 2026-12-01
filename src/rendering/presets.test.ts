import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { applyMetalPresetToRing, enhanceJewelryMaterials, METAL_PRESETS } from './presets';

describe('applyMetalPresetToRing', () => {
  it('updates metal meshes while preserving gemstone materials', () => {
    const group = new THREE.Group();

    const bandMat = new THREE.MeshStandardMaterial({
      name: 'BandMetal',
      color: '#e4be6a',
      metalness: 0.94,
      roughness: 0.18,
    });
    const bandMesh = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.05), bandMat);
    bandMesh.name = 'RingBand';

    const gemMat = new THREE.MeshPhysicalMaterial({
      name: 'FacetedDiamond',
      color: '#f4f9ff',
      metalness: 0.05,
      roughness: 0.04,
      transparent: true,
      opacity: 0.95,
    });
    const gemMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.1), gemMat);
    gemMesh.name = 'GemCrown';

    group.add(bandMesh, gemMesh);

    const updated = applyMetalPresetToRing(group, 'rose-gold');

    expect(updated).toBe(1);
    expect(bandMat.color.getHexString()).toBe(
      new THREE.Color(METAL_PRESETS['rose-gold'].colorHex).getHexString(),
    );
    expect(bandMat.roughness).toBeCloseTo(METAL_PRESETS['rose-gold'].roughness, 5);

    // Gemstone must remain untouched
    expect(gemMat.color.getHexString()).toBe(new THREE.Color('#f4f9ff').getHexString());
    expect(gemMat.metalness).toBeCloseTo(0.05, 5);
  });

  it('upgrades faceted diamonds, pearls, and dials via enhanceJewelryMaterials', () => {
    const group = new THREE.Group();

    const bandMesh = new THREE.Mesh(
      new THREE.TorusGeometry(0.4, 0.05),
      new THREE.MeshStandardMaterial({ color: '#e4be6a', metalness: 0.94, roughness: 0.18 }),
    );
    bandMesh.name = 'RingBand';

    const diamondMesh = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.1),
      new THREE.MeshStandardMaterial({ name: 'FacetedDiamond', metalness: 0.05, roughness: 0.04 }),
    );
    diamondMesh.name = 'GemCrown';

    const pearlMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.1),
      new THREE.MeshStandardMaterial({ name: 'GemPearl', metalness: 0.05, roughness: 0.15 }),
    );
    pearlMesh.name = 'GemPearlDrop';

    const dialMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.2, 0.01),
      new THREE.MeshStandardMaterial({ name: 'GemWatchDial', color: '#132238', metalness: 0.25 }),
    );
    dialMesh.name = 'GemWatchDial';

    group.add(bandMesh, diamondMesh, pearlMesh, dialMesh);

    const enhanced = enhanceJewelryMaterials(group);
    expect(enhanced).toBe(3);

    expect(diamondMesh.material).toBeInstanceOf(THREE.MeshPhysicalMaterial);
    if (diamondMesh.material instanceof THREE.MeshPhysicalMaterial) {
      expect(diamondMesh.material.ior).toBeCloseTo(2.417, 3);
      expect(diamondMesh.material.dispersion).toBeCloseTo(3.5, 2);
      expect(diamondMesh.material.transparent).toBe(false);
    }

    expect(pearlMesh.material).toBeInstanceOf(THREE.MeshPhysicalMaterial);
    if (pearlMesh.material instanceof THREE.MeshPhysicalMaterial) {
      expect(pearlMesh.material.iridescence).toBeCloseTo(0.45, 2);
    }

    expect(dialMesh.material).toBeInstanceOf(THREE.MeshPhysicalMaterial);
    if (dialMesh.material instanceof THREE.MeshPhysicalMaterial) {
      expect(dialMesh.material.clearcoat).toBeCloseTo(0.75, 2);
      expect(dialMesh.material.color.getHexString()).toBe(
        new THREE.Color('#132238').getHexString(),
      );
    }
  });
});

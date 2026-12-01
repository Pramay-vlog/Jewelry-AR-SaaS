import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createDepthOccluderMesh, OCCLUDER_NODE_NAME, syncGroupDepthOccluder } from './occlusion';
import { applyMetalPresetToRing } from './presets';

describe('anatomical depth occlusion proxies', () => {
  it('creates depth-only meshes that do not write color pixels', () => {
    for (const profile of ['ring', 'wrist', 'necklace', 'earring'] as const) {
      const mesh = createDepthOccluderMesh(profile);
      expect(mesh).not.toBeNull();
      expect(mesh?.name).toBe(OCCLUDER_NODE_NAME);
      expect(mesh?.renderOrder).toBe(-1);
      expect(mesh?.userData.isOccluder).toBe(true);
      const material = mesh?.material as THREE.MeshBasicMaterial;
      expect(material.colorWrite).toBe(false);
      expect(material.depthWrite).toBe(true);
    }
    expect(createDepthOccluderMesh('none')).toBeNull();
  });

  it('syncs visibility and replaces profiles cleanly while ignored by metal presets', () => {
    const group = new THREE.Group();
    const metalMesh = new THREE.Mesh(
      new THREE.TorusGeometry(0.4, 0.05),
      new THREE.MeshStandardMaterial({ color: '#e4be6a', metalness: 0.94, roughness: 0.18 }),
    );
    group.add(metalMesh);

    syncGroupDepthOccluder(group, 'ring', true);
    const occluder = group.getObjectByName(OCCLUDER_NODE_NAME);
    expect(occluder).toBeDefined();
    expect(occluder?.visible).toBe(true);

    // Metal preset updates only the jewelry mesh, never the phantom depth mask
    expect(applyMetalPresetToRing(group, 'platinum')).toBe(1);

    syncGroupDepthOccluder(group, 'ring', false);
    expect(occluder?.visible).toBe(false);

    syncGroupDepthOccluder(group, 'wrist', true);
    const replaced = group.getObjectByName(OCCLUDER_NODE_NAME);
    expect(replaced?.userData.occlusionProfile).toBe('wrist');
    expect(replaced?.visible).toBe(true);
  });
});

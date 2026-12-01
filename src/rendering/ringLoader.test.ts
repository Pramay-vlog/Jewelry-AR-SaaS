import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { createFallbackRingGroup, disposeObject3D, normalizeRingRoot } from './ringLoader';

describe('ringLoader', () => {
  it('normalizes an imported ring mesh to unit horizontal span', () => {
    const geometry = new THREE.BoxGeometry(10, 4, 12);
    const material = new THREE.MeshStandardMaterial();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(20, -5, 0);

    const normalized = normalizeRingRoot(mesh);
    const box = new THREE.Box3().setFromObject(normalized);
    const size = new THREE.Vector3();
    box.getSize(size);

    expect(size.x).toBeCloseTo(1, 4);
  });

  it('creates a procedural fallback ring and disposes all geometries and materials', () => {
    const group = createFallbackRingGroup();
    const disposeSpies: Array<ReturnType<typeof vi.spyOn>> = [];

    group.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        const geometry: unknown = child.geometry;
        if (geometry instanceof THREE.BufferGeometry) {
          disposeSpies.push(vi.spyOn(geometry, 'dispose'));
        }
        const material: unknown = child.material;
        if (material instanceof THREE.Material) {
          disposeSpies.push(vi.spyOn(material, 'dispose'));
        }
      }
    });

    expect(disposeSpies.length).toBeGreaterThanOrEqual(4);

    disposeObject3D(group);

    for (const spy of disposeSpies) {
      expect(spy).toHaveBeenCalledTimes(1);
    }
  });
});

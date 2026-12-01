import * as THREE from 'three';
import type { OcclusionProfile } from '../tracking';

export const OCCLUDER_NODE_NAME = 'AnatomicalDepthOccluder';

interface OccluderGeometryConfig {
  radiusTop: number;
  radiusBottom: number;
  height: number;
  scale: [number, number, number];
  offset: [number, number, number];
  rotationX: number;
}

const OCCLUDER_CONFIGS: Record<Exclude<OcclusionProfile, 'none'>, OccluderGeometryConfig> = {
  ring: {
    // Sits cleanly inside the ring hole (band inner radius ~0.36) to occlude the rear half of the band.
    radiusTop: 0.33,
    radiusBottom: 0.35,
    height: 1.65,
    scale: [1, 1, 0.94],
    offset: [0, 0, -0.02],
    rotationX: 0,
  },
  wrist: {
    // Elliptical forearm cylinder inside the bracelet/watch strap loop to clip rear links/strap.
    radiusTop: 0.4,
    radiusBottom: 0.42,
    height: 2.2,
    scale: [1.0, 1.0, 0.78],
    offset: [0, 0, -0.03],
    rotationX: 0,
  },
  necklace: {
    // Positioned behind the front pendant & drape (z <= -0.05) so upper back chain hides behind the neck.
    radiusTop: 0.18,
    radiusBottom: 0.24,
    height: 1.05,
    scale: [1.05, 1.0, 0.85],
    offset: [0, 0.08, -0.22],
    rotationX: -0.08,
  },
  earring: {
    // Subtle cheek/jaw depth plane behind the lobe plane so rear hook wire tucks behind ear silhouette.
    radiusTop: 0.36,
    radiusBottom: 0.34,
    height: 0.68,
    scale: [1.0, 1.0, 0.5],
    offset: [0, -0.04, -0.25],
    rotationX: 0,
  },
};

export function createDepthOccluderMesh(profile: OcclusionProfile): THREE.Mesh | null {
  if (profile === 'none') {
    return null;
  }

  const cfg = OCCLUDER_CONFIGS[profile];
  const geometry = new THREE.CylinderGeometry(cfg.radiusTop, cfg.radiusBottom, cfg.height, 24);
  const material = new THREE.MeshBasicMaterial({
    colorWrite: false,
    depthWrite: true,
    depthTest: true,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = OCCLUDER_NODE_NAME;
  mesh.userData.isOccluder = true;
  mesh.renderOrder = -1;
  mesh.scale.set(cfg.scale[0], cfg.scale[1], cfg.scale[2]);
  mesh.position.set(cfg.offset[0], cfg.offset[1], cfg.offset[2]);
  mesh.rotation.x = cfg.rotationX;

  return mesh;
}

export function syncGroupDepthOccluder(
  group: THREE.Group,
  profile: OcclusionProfile,
  enabled: boolean,
): void {
  const existing = group.getObjectByName(OCCLUDER_NODE_NAME);
  const currentProfile = existing?.userData.occlusionProfile as OcclusionProfile | undefined;

  if (!enabled || profile === 'none') {
    if (existing) {
      existing.visible = false;
    }
    return;
  }

  if (existing && currentProfile === profile) {
    existing.visible = true;
    return;
  }

  if (existing && existing instanceof THREE.Mesh) {
    group.remove(existing);
    const geometry: unknown = existing.geometry;
    if (geometry instanceof THREE.BufferGeometry) {
      geometry.dispose();
    }
    const material: unknown = existing.material;
    if (material instanceof THREE.Material) {
      material.dispose();
    }
  }

  const occluder = createDepthOccluderMesh(profile);
  if (occluder) {
    occluder.userData.occlusionProfile = profile;
    group.add(occluder);
  }
}

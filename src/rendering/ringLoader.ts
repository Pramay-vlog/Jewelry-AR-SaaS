import * as THREE from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import type { RingAssetSpec } from './types';

export const DEFAULT_DRACO_DECODER_PATH =
  'https://cdn.jsdelivr.net/npm/three@0.187.0/examples/jsm/libs/draco/gltf/';

export const DEFAULT_KTX2_TRANSCODER_PATH =
  'https://cdn.jsdelivr.net/npm/three@0.187.0/examples/jsm/libs/basis/';

export const SAMPLE_RING_ASSET: RingAssetSpec = {
  id: 'solitaire-gold-01',
  name: 'Classic Solitaire Band',
  metalLabel: '18k Yellow Gold (GLB)',
  modelUrl: '/assets/rings/solitaire-gold.glb',
  scaleMultiplier: 1.0,
  axialOffsetRatio: 0,
};

export interface LoadRingAssetOptions {
  renderer?: THREE.WebGLRenderer;
  dracoDecoderPath?: string;
  ktx2TranscoderPath?: string;
}

export interface LoadedRingAssetDetails {
  root: THREE.Group;
  rawScene: THREE.Group;
}

function resolveDecoderPaths(options: LoadRingAssetOptions): {
  dracoDecoderPath: string;
  ktx2TranscoderPath: string;
} {
  const envDraco = import.meta.env.VITE_DRACO_DECODER_PATH as string | undefined;
  const envKtx2 = import.meta.env.VITE_KTX2_TRANSCODER_PATH as string | undefined;

  return {
    dracoDecoderPath: options.dracoDecoderPath ?? (envDraco?.trim() || DEFAULT_DRACO_DECODER_PATH),
    ktx2TranscoderPath:
      options.ktx2TranscoderPath ?? (envKtx2?.trim() || DEFAULT_KTX2_TRANSCODER_PATH),
  };
}

function createConfiguredGltfLoader(options: LoadRingAssetOptions = {}): {
  loader: GLTFLoader;
  disposeLoaders: () => void;
} {
  const { dracoDecoderPath, ktx2TranscoderPath } = resolveDecoderPaths(options);

  const loader = new GLTFLoader();
  const dracoLoader = new DRACOLoader();
  dracoLoader.setDecoderPath(dracoDecoderPath);
  loader.setDRACOLoader(dracoLoader);

  let ktx2Loader: KTX2Loader | null = null;
  if (options.renderer) {
    ktx2Loader = new KTX2Loader();
    ktx2Loader.setTranscoderPath(ktx2TranscoderPath);
    ktx2Loader.detectSupport(options.renderer);
    loader.setKTX2Loader(ktx2Loader);
  }

  return {
    loader,
    disposeLoaders() {
      dracoLoader.dispose();
      ktx2Loader?.dispose();
    },
  };
}

/**
 * Wraps and normalizes an imported ring group so its band lies centered at the origin
 * with unit horizontal (X/Z) diameter (~1.0 scene unit).
 */
export function normalizeRingRoot(source: THREE.Object3D): THREE.Group {
  const wrapper = new THREE.Group();
  wrapper.name = 'NormalizedRingRoot';

  const box = new THREE.Box3().setFromObject(source);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  // Measure horizontal band span (X) so tall gemstones on +Z don't shrink the ring band.
  const referenceSpan = size.x > 1e-5 ? size.x : Math.max(size.x, size.y, size.z, 1);
  const scaleFactor = 1 / referenceSpan;

  source.position.set(-center.x * scaleFactor, -center.y * scaleFactor, 0);
  source.scale.setScalar(scaleFactor);
  wrapper.add(source);

  return wrapper;
}

export function createFallbackRingGroup(): THREE.Group {
  const rawGroup = new THREE.Group();
  rawGroup.name = 'FallbackRingModel';

  const goldMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#e4be6a'),
    metalness: 0.92,
    roughness: 0.2,
  });

  const gemMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#f4f9ff'),
    metalness: 0.1,
    roughness: 0.05,
  });

  const bandGeom = new THREE.TorusGeometry(0.43, 0.068, 24, 56);
  bandGeom.rotateX(Math.PI / 2);
  const band = new THREE.Mesh(bandGeom, goldMaterial);
  rawGroup.add(band);

  const gemGeom = new THREE.OctahedronGeometry(0.11, 0);
  const gem = new THREE.Mesh(gemGeom, gemMaterial);
  gem.position.set(0, 0, 0.52);
  rawGroup.add(gem);

  return normalizeRingRoot(rawGroup);
}

export async function loadRingAsset(
  modelUrl: string,
  options: LoadRingAssetOptions = {},
): Promise<THREE.Group> {
  const { loader, disposeLoaders } = createConfiguredGltfLoader(options);
  try {
    const gltf = await loader.loadAsync(modelUrl);
    return normalizeRingRoot(gltf.scene);
  } finally {
    disposeLoaders();
  }
}

export async function parseRingAssetBuffer(
  buffer: ArrayBuffer,
  options: LoadRingAssetOptions = {},
): Promise<LoadedRingAssetDetails> {
  const { loader, disposeLoaders } = createConfiguredGltfLoader(options);
  const safeBuffer = buffer instanceof ArrayBuffer ? buffer : new Uint8Array(buffer).slice().buffer;
  try {
    const gltf: GLTF = await loader.parseAsync(safeBuffer, '');
    const rawScene = gltf.scene.clone(true);
    const root = normalizeRingRoot(gltf.scene);
    return { root, rawScene };
  } finally {
    disposeLoaders();
  }
}

function disposeMaterial(material: unknown): void {
  if (!(material instanceof THREE.Material)) {
    return;
  }
  for (const value of Object.values(material)) {
    if (value instanceof THREE.Texture) {
      value.dispose();
    }
  }
  material.dispose();
}

export function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      const geometry: unknown = child.geometry;
      if (geometry instanceof THREE.BufferGeometry) {
        geometry.dispose();
      }
      const material: unknown = child.material;
      if (Array.isArray(material)) {
        for (const item of material) {
          disposeMaterial(item);
        }
      } else {
        disposeMaterial(material);
      }
    }
  });
}

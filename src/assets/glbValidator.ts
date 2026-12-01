import * as THREE from 'three';
import type { GlbValidationReport, JewelryCategory } from './types';

export const GLB_MAGIC = 0x46546c67; // 'glTF' in little-endian
export const GLB_JSON_CHUNK_TYPE = 0x4e4f534a; // 'JSON' in little-endian
export const GLB_HEADER_BYTES = 12;
export const MAX_GLB_BYTES = 15 * 1024 * 1024;
export const WARN_GLB_BYTES = 5 * 1024 * 1024;
export const MAX_TRIANGLES = 150_000;
export const WARN_TRIANGLES = 60_000;
export const MAX_TEXTURE_DIMENSION = 4096;
export const WARN_TEXTURE_DIMENSION = 2048;

export interface HeaderValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

export interface GlbExtensionReport {
  extensionsUsed: string[];
  usesDraco: boolean;
  usesKtx2: boolean;
  pbrMaterialCount: number;
}

export function parseGlbJsonExtensions(buffer: ArrayBuffer): GlbExtensionReport {
  const empty: GlbExtensionReport = {
    extensionsUsed: [],
    usesDraco: false,
    usesKtx2: false,
    pbrMaterialCount: 0,
  };

  if (buffer.byteLength < GLB_HEADER_BYTES + 8) {
    return empty;
  }

  const view = new DataView(buffer);
  if (view.getUint32(0, true) !== GLB_MAGIC) {
    return empty;
  }

  const chunkLength = view.getUint32(GLB_HEADER_BYTES, true);
  const chunkType = view.getUint32(GLB_HEADER_BYTES + 4, true);
  const jsonStart = GLB_HEADER_BYTES + 8;

  if (
    chunkType !== GLB_JSON_CHUNK_TYPE ||
    chunkLength === 0 ||
    jsonStart + chunkLength > buffer.byteLength
  ) {
    return empty;
  }

  try {
    const jsonBytes = new Uint8Array(buffer, jsonStart, chunkLength);
    const parsed = JSON.parse(new TextDecoder().decode(jsonBytes)) as Record<string, unknown>;
    const rawUsed: unknown[] = Array.isArray(parsed.extensionsUsed) ? parsed.extensionsUsed : [];
    const rawRequired: unknown[] = Array.isArray(parsed.extensionsRequired)
      ? parsed.extensionsRequired
      : [];

    const extSet = new Set<string>();
    for (const entry of rawUsed) {
      if (typeof entry === 'string' && entry.length > 0) {
        extSet.add(entry);
      }
    }
    for (const entry of rawRequired) {
      if (typeof entry === 'string' && entry.length > 0) {
        extSet.add(entry);
      }
    }

    const materials = Array.isArray(parsed.materials) ? parsed.materials : [];
    let pbrMaterialCount = 0;
    for (const mat of materials) {
      if (typeof mat === 'object' && mat !== null && 'pbrMetallicRoughness' in mat) {
        pbrMaterialCount += 1;
      }
    }

    const extensionsUsed = Array.from(extSet);
    return {
      extensionsUsed,
      usesDraco: extSet.has('KHR_draco_mesh_compression'),
      usesKtx2: extSet.has('KHR_texture_basisu'),
      pbrMaterialCount,
    };
  } catch {
    return empty;
  }
}

export function validateGlbBinaryHeader(buffer: ArrayBuffer): HeaderValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (buffer.byteLength < GLB_HEADER_BYTES) {
    errors.push(`File is too small (${String(buffer.byteLength)} bytes) to be a valid GLB.`);
    return { valid: false, errors, warnings };
  }

  if (buffer.byteLength > MAX_GLB_BYTES) {
    errors.push(
      `File exceeds maximum size of ${String(Math.round(MAX_GLB_BYTES / (1024 * 1024)))} MB.`,
    );
  } else if (buffer.byteLength > WARN_GLB_BYTES) {
    warnings.push(
      `File is ${(buffer.byteLength / (1024 * 1024)).toFixed(2)} MB; consider Draco/KTX2 compression for mobile connections.`,
    );
  }

  const view = new DataView(buffer);
  const magic = view.getUint32(0, true);
  const version = view.getUint32(4, true);
  const declaredLength = view.getUint32(8, true);

  if (magic !== GLB_MAGIC) {
    errors.push('Invalid GLB header magic bytes (expected binary glTF).');
  }
  if (version !== 2) {
    errors.push(`Unsupported glTF binary version ${String(version)} (expected version 2).`);
  }
  if (declaredLength !== buffer.byteLength) {
    errors.push(
      `GLB header length (${String(declaredLength)}) does not match file size (${String(buffer.byteLength)}).`,
    );
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}

function getTextureMaxDimension(texture: unknown): number {
  if (!(texture instanceof THREE.Texture)) {
    return 0;
  }
  const image: unknown = texture.image;
  if (typeof image === 'object' && image !== null) {
    const imgRecord = image as { width?: unknown; height?: unknown };
    const w = typeof imgRecord.width === 'number' ? imgRecord.width : 0;
    const h = typeof imgRecord.height === 'number' ? imgRecord.height : 0;
    return Math.max(w, h);
  }
  return 0;
}

export function validateParsedRingScene(
  scene: THREE.Object3D,
  byteLength: number,
  category: JewelryCategory = 'ring',
): GlbValidationReport {
  const errors: string[] = [];
  const warnings: string[] = [];

  let meshCount = 0;
  let triangleCount = 0;
  const materialIds = new Set<string>();
  const textureIds = new Set<string>();
  let maxTextureDimension = 0;

  scene.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      meshCount += 1;
      const geometry: unknown = child.geometry;
      if (geometry instanceof THREE.BufferGeometry) {
        const indexAttr: unknown = geometry.index;
        if (indexAttr instanceof THREE.BufferAttribute) {
          triangleCount += Math.floor(indexAttr.count / 3);
        } else {
          const positionAttr: unknown = geometry.getAttribute('position');
          if (
            positionAttr instanceof THREE.BufferAttribute ||
            positionAttr instanceof THREE.InterleavedBufferAttribute
          ) {
            triangleCount += Math.floor(positionAttr.count / 3);
          }
        }
      }

      const matProp: unknown = child.material;
      const matList: unknown[] = Array.isArray(matProp) ? matProp : [matProp];
      for (const item of matList) {
        if (item instanceof THREE.Material) {
          materialIds.add(item.uuid);
          for (const val of Object.values(item)) {
            if (val instanceof THREE.Texture && !textureIds.has(val.uuid)) {
              textureIds.add(val.uuid);
              maxTextureDimension = Math.max(maxTextureDimension, getTextureMaxDimension(val));
            }
          }
        }
      }
    }
  });

  const box = new THREE.Box3().setFromObject(scene);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  if (!box.isEmpty()) {
    box.getSize(size);
    box.getCenter(center);
  }

  if (meshCount === 0) {
    errors.push('GLB scene contains no renderable meshes.');
  }
  if (materialIds.size === 0) {
    warnings.push('No materials found; default shading will be applied.');
  }
  if (triangleCount > MAX_TRIANGLES) {
    errors.push(
      `Triangle count (${String(triangleCount)}) exceeds maximum budget (${String(MAX_TRIANGLES)}).`,
    );
  } else if (triangleCount > WARN_TRIANGLES) {
    warnings.push(
      `High triangle count (${String(triangleCount)}); test frame times on mid-range mobile devices.`,
    );
  }

  if (maxTextureDimension > MAX_TEXTURE_DIMENSION) {
    errors.push(
      `Texture dimension (${String(maxTextureDimension)}px) exceeds maximum (${String(MAX_TEXTURE_DIMENSION)}px).`,
    );
  } else if (maxTextureDimension > WARN_TEXTURE_DIMENSION) {
    warnings.push(
      `Large texture detected (${String(maxTextureDimension)}px); consider resizing to <= 2048px or using KTX2.`,
    );
  }

  if (size.x <= 1e-6 || size.y <= 1e-6 || size.z <= 1e-6) {
    errors.push('Model bounding box is degenerate (zero width, height, or depth).');
  } else {
    const verticalWeight = category === 'earring' || category === 'necklace' ? 0.25 : 1.0;
    const offsetDistance = Math.hypot(center.x, center.y * verticalWeight);
    if (offsetDistance > size.x * 0.35) {
      warnings.push(
        'Ring band center is offset from origin; re-center in Blender or configure anchorOffset.',
      );
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    stats: {
      byteLength,
      meshCount,
      triangleCount,
      materialCount: materialIds.size,
      textureCount: textureIds.size,
      maxTextureDimension,
      boundingBox: { x: size.x, y: size.y, z: size.z },
      centerOffset: { x: center.x, y: center.y, z: center.z },
    },
  };
}

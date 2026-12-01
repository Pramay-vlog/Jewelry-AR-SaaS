import fs from 'node:fs';
import path from 'node:path';

const GLB_MAGIC = 0x46546c67;
const GLB_JSON_CHUNK = 0x4e4f534a;
const MAX_GLB_BYTES = 15 * 1024 * 1024;
const WARN_GLB_BYTES = 5 * 1024 * 1024;

const PUBLIC_ROOT = path.resolve('public');
const CATALOG_PATHS = [
  path.join(PUBLIC_ROOT, 'assets', 'catalog.json'),
  path.join(PUBLIC_ROOT, 'assets', 'rings', 'catalog.json'),
];

function collectMetaFiles(dir) {
  const found = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      found.push(...collectMetaFiles(full));
    } else if (entry.name.endsWith('.meta.json')) {
      found.push(full);
    }
  }
  return found;
}

function inspectGlbFile(filePath) {
  const buf = fs.readFileSync(filePath);
  if (buf.byteLength < 20) {
    throw new Error(`GLB too small (${buf.byteLength} B): ${filePath}`);
  }
  if (buf.byteLength > MAX_GLB_BYTES) {
    throw new Error(`GLB exceeds 15 MB limit (${buf.byteLength} B): ${filePath}`);
  }
  const magic = buf.readUInt32LE(0);
  const version = buf.readUInt32LE(4);
  const declaredLen = buf.readUInt32LE(8);
  if (magic !== GLB_MAGIC || version !== 2 || declaredLen !== buf.byteLength) {
    throw new Error(`Invalid GLB header in ${filePath}`);
  }
  const chunkLen = buf.readUInt32LE(12);
  const chunkType = buf.readUInt32LE(16);
  if (chunkType !== GLB_JSON_CHUNK || 20 + chunkLen > buf.byteLength) {
    throw new Error(`Invalid glTF JSON chunk in ${filePath}`);
  }
  const gltf = JSON.parse(buf.subarray(20, 20 + chunkLen).toString('utf8'));
  const extensions = new Set([...(gltf.extensionsUsed ?? []), ...(gltf.extensionsRequired ?? [])]);
  const meshes = Array.isArray(gltf.meshes) ? gltf.meshes.length : 0;
  const materials = Array.isArray(gltf.materials) ? gltf.materials.length : 0;
  if (meshes === 0 || materials === 0) {
    throw new Error(`Expected >= 1 mesh and >= 1 material in ${filePath}`);
  }
  return {
    byteLength: buf.byteLength,
    meshes,
    materials,
    usesDraco: extensions.has('KHR_draco_mesh_compression'),
    usesKtx2: extensions.has('KHR_texture_basisu'),
  };
}

let errors = 0;
let checkedManifests = 0;
const warnings = [];

for (const catalogPath of CATALOG_PATHS) {
  if (!fs.existsSync(catalogPath)) {
    console.error(`[FAIL] Missing catalog: ${catalogPath}`);
    errors += 1;
    continue;
  }
  const catalogJson = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
  const manifestUrls = Array.isArray(catalogJson.manifests) ? catalogJson.manifests : [];
  if (manifestUrls.length === 0) {
    console.error(`[FAIL] Empty or invalid manifests array: ${catalogPath}`);
    errors += 1;
    continue;
  }

  const seenIds = new Set();
  for (const manifestUrl of manifestUrls) {
    const metaDiskPath = path.join(PUBLIC_ROOT, String(manifestUrl).replace(/^\//, ''));
    if (!fs.existsSync(metaDiskPath)) {
      console.error(`[FAIL] Missing manifest referenced in ${catalogPath}: ${manifestUrl}`);
      errors += 1;
      continue;
    }
    const item = JSON.parse(fs.readFileSync(metaDiskPath, 'utf8'));
    if (!item.assetId || seenIds.has(item.assetId)) {
      console.error(`[FAIL] Invalid or duplicate assetId in ${metaDiskPath}: ${item.assetId}`);
      errors += 1;
    }
    seenIds.add(item.assetId);

    const glbDiskPath = path.join(PUBLIC_ROOT, String(item.modelUrl).replace(/^\//, ''));
    if (!fs.existsSync(glbDiskPath)) {
      console.error(`[FAIL] Missing GLB referenced by ${item.assetId}: ${glbDiskPath}`);
      errors += 1;
      continue;
    }

    const stats = inspectGlbFile(glbDiskPath);
    checkedManifests += 1;
    if (stats.byteLength > WARN_GLB_BYTES) {
      warnings.push(
        `${item.assetId} (${(stats.byteLength / 1024).toFixed(1)} KB) > 5 MB mobile target`,
      );
    }
    if (item.compression) {
      if (Boolean(item.compression.draco) !== stats.usesDraco) {
        console.error(
          `[FAIL] ${item.assetId} compression.draco=${String(item.compression.draco)} mismatches GLB`,
        );
        errors += 1;
      }
      if (Boolean(item.compression.ktx2) !== stats.usesKtx2) {
        console.error(
          `[FAIL] ${item.assetId} compression.ktx2=${String(item.compression.ktx2)} mismatches GLB`,
        );
        errors += 1;
      }
    }

    for (const companion of item.companionAssets ?? []) {
      const compPath = path.join(PUBLIC_ROOT, String(companion.modelUrl).replace(/^\//, ''));
      if (!fs.existsSync(compPath)) {
        console.error(`[FAIL] Companion asset missing for ${item.assetId}: ${companion.modelUrl}`);
        errors += 1;
      } else {
        inspectGlbFile(compPath);
      }
    }
  }
}

for (const metaPath of collectMetaFiles(path.join(PUBLIC_ROOT, 'assets'))) {
  const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
  const glbPath = path.join(PUBLIC_ROOT, String(meta.modelUrl).replace(/^\//, ''));
  if (!fs.existsSync(glbPath)) {
    console.error(`[FAIL] Manifest ${metaPath} references missing GLB ${meta.modelUrl}`);
    errors += 1;
  }
}

for (const w of warnings) {
  console.warn(`[WARN] ${w}`);
}

if (errors > 0) {
  process.exit(1);
}

console.log(
  `[OK] Audited ${String(checkedManifests)} catalog manifests & GLB binaries across public/assets/.`,
);

# Ring Asset Pipeline & Blender Export Conventions

This document defines the repeatable pipeline for preparing ring 3D assets for Release 2.

## 1. Blender Scene & Coordinate Conventions

- **Units:** Meters (`1.0` Blender unit = `1.0` meter), with the exported model centered around `(0, 0, 0)` at the ring band's inner center.
- **Axes:**
  - **Local `+Y`:** Finger hole axis (points from MCP knuckle toward PIP joint).
  - **Local `+Z`:** Dorsal / crown direction (faces the back of the hand; primary stone/solitaire faces `+Z`).
  - **Local `+X`:** Across the width of the finger.
- **Scale Normalization:** The runtime normalizes imported GLBs by horizontal band span (`size.x = 1.0`) and multiplies by `scale` from asset metadata, so consistent centering around `(0, 0, 0)` is critical.

## 2. PBR Material Conventions

Use glTF PBR (`Principled BSDF` in Blender -> `MeshStandardMaterial` / `MeshPhysicalMaterial` in Three.js):

| Material        | Color Hex | Metalness | Roughness | Notes                                                                                                   |
| --------------- | --------- | --------- | --------- | ------------------------------------------------------------------------------------------------------- |
| 18k Yellow Gold | `#e4be6a` | `0.94`    | `0.18`    | Polished gold band                                                                                      |
| 18k White Gold  | `#e8eaee` | `0.95`    | `0.14`    | Rhodium-plated bright finish                                                                            |
| 18k Rose Gold   | `#e3a895` | `0.93`    | `0.18`    | Copper-warm tint                                                                                        |
| Platinum 950    | `#d9dde3` | `0.96`    | `0.12`    | High reflectivity, low roughness                                                                        |
| Faceted Diamond | `#f4f9ff` | `0.05`    | `0.04`    | Use sharp facet geometry + `KHR_materials_transmission` (`ior: 2.417`); avoid real-time caustics claims |

Name gemstone meshes/materials with `Gem`, `Diamond`, or `Stone` (or keep `metalness < 0.5`) so runtime metal preset switching preserves gemstone shading.

## 3. Export & Compression Pipeline

1. **Cleanup in Blender:** Apply transforms (`Ctrl+A -> All Transforms`), verify face normals point outward, remove unused cameras/lights/empty helpers.
2. **Headless Export & Metadata Generation:** Run the repository Blender script ([export_ring_glb.py](../blender/scripts/export_ring_glb.py)) to export the binary `.glb` and matching `.meta.json` manifest:

```bash
blender --background ring_source.blend --python blender/scripts/export_ring_glb.py -- \
  --output public/assets/rings/solitaire-gold.glb \
  --asset-id solitaire-gold-01 \
  --name "Classic Solitaire Band" \
  --material-preset yellow-gold
```

Pass `--draco` to enable Draco geometry compression during Blender export.

3. **Texture Compression (KTX2/Basis):** For textured models, convert color/normal/roughness maps to KTX2 UASTC/ETC1S (`gltf-transform uastc` / `etc1s`) and verify visual quality on mid-range phones.
   - `ringLoader.ts` configures both `DRACOLoader` and `KTX2Loader` automatically (configurable via `VITE_DRACO_DECODER_PATH` and `VITE_KTX2_TRANSCODER_PATH`).
4. **Catalog Registration:** Register approved `.meta.json` manifests in [catalog.json](../public/assets/catalog.json) (and [rings/catalog.json](../public/assets/rings/catalog.json) for ring-only legacy consumers) so both Try-On and Asset QA load new pieces cleanly without code changes.
5. **CLI Asset Audit:** Run `npm run assets:audit` before committing or releasing to verify every GLB binary header, glTF JSON chunk, payload budget, and `compression.draco` / `compression.ktx2` manifest parity across `public/assets/`.
6. **Browser Visual QA:** Open the **Asset QA** tab in the app, select the piece from the catalog or drop a local `.glb` file into **Inspect local GLB**, verify validation passes (including `Draco` / `KTX2` / `Extensions` telemetry), and inspect under all metal and lighting presets.

Pass `--category {ring,earring,bracelet,necklace,watch,watch-set}` and `--recenter` in `export_ring_glb.py` when exporting non-ring jewelry categories.

## 4. Asset Validation Budgets

Enforced by [glbValidator.ts](../src/assets/glbValidator.ts):

- **Max file size:** `15 MB` hard limit (`5 MB` warning threshold for mobile delivery).
- **Triangles:** `150,000` hard limit (`60,000` warning threshold).
- **Texture dimensions:** `4096 px` hard limit (`2048 px` warning threshold).
- **Required metadata:** Validated via `parseRingAssetMetadata()` against [solitaire-gold.meta.json](../public/assets/rings/solitaire-gold.meta.json).

---

## 5. AI-Assisted Draft Generation & Cleanup (Release 5)

Single-photo image-to-3D outputs are always treated as **draft** assets (`status = 'draft'`) and cannot be auto-published without human review and approval:

1. **Photo Quality & Angle Checks:** Upload studio reference photos (`front`, `side`, `back`, `top`, `detail`) in the Merchant Portal (`POST /api/products/:id/photos`). The backend verifies magic bytes (`PNG`/`JPEG`/`WebP`), enforces `>= 256px` minimum resolution (recommending `>= 800px`), scores aspect ratio/payload sharpness, and warns when fewer than `front` + `side` + `back` views are provided.
2. **Draft Generation Queue & Cost Tracking:** `POST /api/products/:id/generate-3d` queues an asynchronous generation job with a selected provider (`local_draft` free parametric builder by default, or server-configured `tripo_api` / `meshy_api` / `external_webhook` adapters) and records estimated/actual generation cost cents and `sourcePhotoIds` provenance.
3. **Blender Cleanup Automation:** Run the generated draft through headless Blender cleanup before final approval when decimation/recentering is needed:

```bash
blender --background --python blender/scripts/cleanup_ai_glb.py -- \
  --input drafts/ring-draft.glb \
  --output cleaned/ring-clean.glb \
  --category ring \
  --recenter \
  --draco
```

4. **Human Review & Manual Override:** Approve (`POST /api/generation-jobs/:id/approve`) to promote `draft` → `approved` before publishing, reject (`POST /api/generation-jobs/:id/reject`) to archive the draft, or upload a manual CAD/Blender `.glb` at any time to replace the AI draft with a new version.

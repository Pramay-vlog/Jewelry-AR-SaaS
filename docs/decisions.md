# Architecture Decision Records

## ADR-001: Initial Repository Structure (Simple Vite App with Module Folders)

- **Status:** Accepted
- **Date:** 2026-12-01
- **Context:** The long-term target architecture in `PROJECT_PLAN.md` envisions separate apps (`demo`, `dashboard`, `widget-demo`), shared packages (`ar-core`, `ring-tracking`, `rendering`, `widget`), and backend services. However, Release 1 focuses exclusively on proving the browser-based ring try-on engine (Days 1–10).
- **Decision:** Start with a single React + TypeScript + Vite application at the repository root with strict module boundaries (`src/camera/`, `src/tracking/`, `src/rendering/`, `src/ui/`). Avoid premature monorepo tooling overhead while keeping imports unidirectional so modules can be extracted into workspace packages in Release 3+.
- **Consequences:** Faster setup, simpler Vite/Vitest/ESLint configuration, and clean refactoring path into packages once Release 1 exit criteria are met.

## ADR-002: Privacy-First Camera Lifecycle & On-Device Processing

- **Status:** Accepted
- **Date:** 2026-12-01
- **Context:** Shopper camera feeds are sensitive data. Mobile browsers also enforce strict user-gesture and HTTPS rules for `getUserMedia`.
- **Decision:**
  - Never call `navigator.mediaDevices.getUserMedia` on page load; require explicit user interaction (e.g., clicking "Start Camera").
  - Process video frames strictly in-browser; zero frame upload or recording infrastructure in Release 1.
  - Default to `facingMode: { ideal: 'environment' }` on mobile/rear-camera-capable devices when starting ring try-on, with a user-accessible camera switch / device selector and automatic fallback to any available camera if constraints are overconstrained.
  - Guarantee deterministic cleanup of all `MediaStreamTrack` instances and `<video>` `srcObject` references on stop, tab hide/unmount, or stream error.
- **Consequences:** Lower latency, zero video bandwidth/storage cost, and strong privacy posture.

## ADR-003: TypeScript Strictness, Linting, and Test Stack

- **Status:** Accepted
- **Date:** 2026-12-01
- **Context:** Computer-vision transforms and camera state machines benefit from strict static typing and fast unit/DOM tests.
- **Decision:** Enable TypeScript `strict: true`, `noUncheckedIndexedAccess: true`, `noImplicitOverride: true`, ESLint flat config with `typescript-eslint` and React hooks/refresh rules, Prettier for formatting, and Vitest + Testing Library (`jsdom`) for tests.
- **Consequences:** Catches nullability/index edge cases early and keeps tests fast without requiring a headless browser for unit/UI logic.

## ADR-004: MediaPipe Hand Landmarker Runtime & Ring Anchor Convention

- **Status:** Accepted
- **Date:** 2026-12-01
- **Context:** Release 1 Days 3–4 require on-device hand landmark detection and ring-finger anchor estimation without transmitting video frames to any server.
- **Decision:**
  - Use `@mediapipe/tasks-vision` (`1.2.3`) `HandLandmarker` in `VIDEO` running mode on the main thread for the MVP (`numHands: 1`), initializing with `delegate: 'GPU'` and falling back to `'CPU'` if GPU initialization fails.
  - Default WASM assets to the version-pinned jsDelivr package path (`https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/wasm`) and the official MediaPipe float16 `hand_landmarker.task` model, with optional `VITE_MEDIAPIPE_WASM_PATH` and `VITE_HAND_LANDMARKER_MODEL_PATH` environment overrides for self-hosting/offline testing.
  - Compute the ring anchor along the target finger's proximal phalanx (`MCP -> PIP` at ratio `0.38`, defaulting to ring finger landmarks `13` and `14`), paired with a palm-plane orthonormal basis derived from wrist (`0`), index MCP (`5`), and pinky MCP (`17`).
  - Map normalized `[0..1]` landmark coordinates through an `object-fit: cover` projection (and horizontal mirror for `facingMode === 'user'`) so debug overlays and future 3D placement align on both portrait mobile and landscape desktop viewports.
- **Consequences:** Keeps 15 MB+ WASM/model binaries out of Git while enabling deterministic local overrides, accurate cover-cropped alignment, and clean separation between tracking math and Three.js rendering.

## ADR-005: Three.js Ring Renderer & Coordinate Convention

- **Status:** Accepted
- **Date:** 2026-12-01
- **Context:** Release 1 Days 5–6 require loading a 3D GLB ring asset and aligning its position, orientation, and scale to the tracked finger landmarks on top of the live camera feed.
- **Decision:**
  - Use `three` (`0.187.0`) with a transparent `WebGLRenderer` (`alpha: true`, ACES Filmic tone mapping) layered directly over the `<video>` element and below the optional 2D debug landmark canvas.
  - Use a pixel-aligned `OrthographicCamera` synchronized to the container CSS dimensions so `object-fit: cover` landmark projections map 1:1 to Three.js scene coordinates without perspective mismatch against unknown webcam focal lengths.
  - Standardize ring GLB local space so the finger hole is centered at `(0, 0, 0)` along local `+Y` and the crown/gemstone faces local `+Z` (dorsal side of the hand), normalized to unit outer diameter during load.
  - Include a local binary sample asset (`public/assets/rings/solitaire-gold.glb`) plus an automatic procedural Three.js fallback ring if GLB loading fails, and feature-detect WebGL with clear fallback status when WebGL is unavailable.
- **Consequences:** Ensures deterministic 2D-to-3D alignment across portrait mobile and landscape desktop viewports, graceful degradation on WebGL-restricted contexts, and clean disposal of GPU resources on camera stop or unmount.

## ADR-006: Temporal Smoothing, Occlusion Hold & Metal/Lighting Presets

- **Status:** Accepted
- **Date:** 2026-12-01
- **Context:** Release 1 Days 7–8 require reducing landmark jitter without noticeable lag, recovering gracefully from brief tracking dropouts, and supporting realistic metal and lighting presets.
- **Decision:**
  - Apply an adaptive **One Euro Filter** (`minCutoff = 1.6 Hz`, `beta = 0.35`, `dCutoff = 1.0 Hz`) in `src/tracking/oneEuroFilter.ts` to the `RingAnchor` position, basis vectors, proximal length, and palm width, re-orthonormalizing the basis after filtering and resetting the filter on finger/handedness change or tracking loss.
  - Hold the last valid hand frame for a `220 ms` grace window on transient landmark drops before transitioning to `lost` and hiding the 3D ring.
  - Provide runtime PBR metal presets (`yellow-gold`, `white-gold`, `rose-gold`, `platinum`) and lighting presets (`studio`, `warm-daylight`, `cool-gallery`) applied in-place to non-gemstone meshes without reloading the GLB or recreating the `WebGLRenderer`.
  - Split `three` and `@mediapipe/tasks-vision` into separate Vite manual chunks to keep the initial application bundle small.
- **Consequences:** Smooths stationary jitter while remaining responsive during hand rotation/motion, avoids flicker on 1–3 dropped frames, and prepares material/lighting controls for Release 2.

## ADR-007: Multi-Category Jewelry Tracking & Slot-Based 3D Placement

- **Status:** Accepted
- **Date:** 2026-12-01
- **Context:** Following the initial ring prototype, the application was expanded to support five additional try-on categories: **Earrings** (`earring`), **Bracelets Stacking** (`bracelet`), **Necklaces** (`necklace`), **Watches** (`watch`), and **Jewelry Watch & Watch Set** (`watch-set`).
- **Decision:**
  - Extend `src/tracking/multiTrackerService.ts` around `@mediapipe/tasks-vision` (`1.2.3`) with category-appropriate on-device landmarkers initialized on demand with GPU->CPU fallback:
    - `HandLandmarker` (`hand`) for rings, stacked bracelets (`1–3` proximal wrist slots), watches, and watch sets (`watch` primary + `0–2` stacked companion bracelet slots).
    - `FaceLandmarker` (`face`) for dual left/right ear anchors (`ear-left`, `ear-right`) with head-yaw visibility gating.
    - `PoseLandmarker` (`pose`, `pose_landmarker_lite.task`) for collarbone/suprasternum necklace anchors calibrated against shoulder width with landmark visibility gating.
  - Smooth multiple independent `PlacementAnchor` slots concurrently using `MultiAnchorSmoother` (`OneEuroFilter`) and retain the `220 ms` occlusion grace hold before hiding anchors.
  - Upgrade `createRingSceneController` (`src/rendering/ringScene.ts`) and `useJewelryRenderer` (`src/rendering/useRingRenderer.ts`) to manage dynamic multi-slot GLB objects (`setSlotObject`, `retainOnlySlots`, `setSlotMetalPreset`, `updateAnchors`), while keeping `computeRingTransformFromAnchor` bounds clamped to `[18, 240]` px and general multi-category placement clamped to `[16, 520]` px.
  - Define a unified suite manifest at `public/assets/catalog.json` covering all 10 built-in assets and category metadata under `public/assets/{rings,earrings,bracelets,necklaces,watches}/`.
- **Consequences:** Unifies ring, ear, wrist, and neck AR pipelines behind a consistent anchor/slot contract while preserving strict `camera/`, `tracking/`, `rendering/`, `assets/`, and `ui/` module boundaries and full on-device privacy.

## ADR-008: Phase 1 Realism Upgrade — Depth Occlusion, Multi-Finger Ring Stacking, Optical Gem Shaders & Animated Watch Hands

- **Status:** Accepted
- **Date:** 2026-12-01
- **Context:** Benchmarking against live WANNA / Perfect Corp jewelry VTO patterns highlighted four visual-realism priorities before onboarding/calibration widgets: anatomical band wrap occlusion, simultaneous multi-finger ring try-on, diamond/pearl optical reflection quality over transparent video, and live watch dial motion.
- **Decision:**
  - Add depth-only phantom occluders (`src/rendering/occlusion.ts`, `colorWrite: false, depthWrite: true, renderOrder: -1`) tailored per `OcclusionProfile` (`ring`, `wrist`, `necklace`, `earring`) with a live `Depth Occlusion` toggle (`setOcclusionEnabled`).
  - Support simultaneous multi-finger ring tracking (`computeMultiFingerAnchors` + anatomical relative scale ratios `FINGER_RELATIVE_WIDTH_SCALE`) and `Single Finger` / `Multi-Finger` UI toggles in `src/ui/TryOnStage.tsx`.
  - Upgrade `enhanceJewelryMaterials` (`src/rendering/presets.ts`) to promote diamonds (`ior: 2.417, dispersion: 3.5, clearcoat: 1.0, iridescence: 0.28, envMapIntensity: 2.2`), pearls (`iridescence`, `sheen`), and sapphire watch dials (`clearcoat: 0.75`) to `MeshPhysicalMaterial` while keeping occluders untouched by metal presets.
  - Rebuild `public/assets/watches/classic-chronograph.glb` with dial-centered pivoted hands (`WatchHourHand`, `WatchMinuteHand`, `WatchSecondHand`) driven live every frame by `updateWatchHands` (`src/rendering/watchAnimation.ts`).
- **Consequences:** Ring bands, bracelets, and watch straps clip naturally behind finger/wrist geometry, stacked ring looks are supported natively on one hand, diamonds sparkle sharply against transparent camera video, and watches tell real-time hours/minutes/seconds in both AR and 3D turntable previews.

## ADR-009: Group 1 Ring/Wrist Orientation Fix — Un-mirrored Handedness Correction & Aspect-Ratio Isotropy

- **Status:** Accepted
- **Date:** 2026-12-01
- **Context:** Live webcam testing revealed two orientation/scale flaws across non-square camera feeds: (1) MediaPipe `HandLandmarker` outputs Left/Right labels assuming selfie-mirrored frames, whereas browser `getUserMedia` `<video>` frames are un-mirrored optical streams (mirroring is applied only via CSS `scaleX(-1)` on front view), inverting `computePalmNormal` 180° onto the inside of the palm on dorsal hands; (2) computing `basis` and `palmWidth` / `faceWidth` / `shoulderWidth` directly in `[0..1] x [0..1]` warped finger tilt angles and blew up ring/wrist scale when rotating hands on `16:9` or `9:16` cameras.
- **Decision:**
  - Add `resolveAnatomicalHandedness(categoryName, rawVideoIsUnmirrored)` (`src/tracking/fingerAnchor.ts`) and enable `unmirroredVideo: true` in both `useHandTracking` and `useJewelryTracking` (`extractJewelryFrame`) while defaulting `computePalmNormal` on `'Unknown'` handedness to dorsal camera-facing (`+z`).
  - Add `applyAspectRatio(v, videoAspectRatio)` (`videoHeight / videoWidth`) across `computeFingerAnchor`, `computeWristPlacementAnchors`, `computeEarringAnchors`, and `computeNecklaceAnchors` so basis vectors and scale references measure true square-pixel geometry while interpolated `[0..1]` anchor coordinates remain aligned with `object-fit: cover`.
- **Consequences:** Restores accurate dorsal crown / dial facing (`+Z`) vs palm-up back-side (`-Z`) wrap on both Left and Right hands across rear and mirrored front cameras, and keeps ring/watch tilt angles and sizes invariant across rotation on landscape and portrait viewports.

## ADR-010: Phase 2 — Interactive Ring & Wrist Sizers, Watch Case Presets, and Per-Finger Mix-and-Match

- **Status:** Accepted
- **Date:** 2026-12-01
- **Context:** Benchmarking against WANNA and Perfect Corp VTO experiences showed shoppers expect calibrated physical sizing (`mm` caliper sizers, international ring conversions, watch case sizes) and mixed-style multi-finger ring curation.
- **Decision:**
  - Add pure calibration & conversion helpers in `src/tracking/sizing.ts` (`RING_SIZE_CHART`, `findClosestRingSize`, `estimateWristCircumferenceMm`, `computeRingFitMultiplier`, `computeWatchCaseFitMultiplier`, `computeBraceletFitMultiplier`).
  - Scale watch cases inversely with calibrated wrist breadth (`(caseSizeMm / 40) * (52 / wristWidthMm)`) so `36 mm`, `40 mm`, and `44 mm` cases reflect physical wrist coverage ratios accurately.
  - Build `src/ui/SizeFinderModal.tsx` providing an on-screen `mm` Ring Sizer (with US/UK/EU/JP table and `85.6 mm` card screen-scale calibration), an on-screen Wrist Sizer, and direct AR scale application.
  - Support per-finger SKU styling overrides in Multi-Finger ring mode inside `src/ui/TryOnStage.tsx`.
- **Consequences:** Shoppers can calibrate virtual try-on proportions to their true finger/wrist dimensions and compare watch case sizes or mixed multi-finger ring stacks before purchase.

## ADR-011: Phase 3 — 3-Mode Try-On (Camera, Studio Model, Photo Upload), Snapshot Capture & Before/After Compare

- **Status:** Accepted
- **Date:** 2026-12-01
- **Context:** Shoppers on desktops without a webcam, privacy-cautious mobile visitors, or bright/low-light shoppers benefit from static photo & curated studio model try-on alongside live AR comparison and snapshot export, matching WANNA / Perfect Corp VTO UX patterns.
- **Decision:**
  - Extend `createMultiTrackerHandle` (`src/tracking/multiTrackerService.ts`) with `detectImageFrame(image)` switching MediaPipe `runningMode` to `'IMAGE'` while keeping `detectVideoFrame` synchronous for the RAF video loop.
  - Add self-contained studio model fixtures (`src/tracking/sampleModels.ts`) and generalize `useJewelryTracking` + `useJewelryRenderer` to drive static images (`model` and `photo` modes) through the same anchor extraction, One Euro / `MultiAnchorSmoother`, depth occlusion, and PBR shaders as live camera frames.
  - Enable `preserveDrawingBuffer: true` in `createStudioSceneHandles` (`src/rendering/sceneEnvironment.ts`) and implement `captureCompositeSnapshot` (`src/ui/snapshotCapture.ts`) using `object-fit: cover` geometry to export PNG snapshots combining camera/photo, optional client-side skin smoothing, and crisp WebGL jewelry.
  - Add CSS `clip-path` split-screen Before/After comparison, category framing silhouettes (`src/ui/FramingSilhouette.tsx`), and strict hardware camera stream release (`stopCamera()`) whenever leaving Live Camera mode.
- **Consequences:** All six jewelry categories work seamlessly across Live Camera, Studio Model presets, and private in-browser Photo Upload without uploading images to any server.

## ADR-012: Phase 4 — POI 3D Viewer, Deep-Linking & Local Zero-Dependency QR Mobile Handoff

- **Status:** Accepted
- **Date:** 2026-12-01
- **Context:** Benchmarking against `wanna.fashion` showed desktop shoppers need fast 3D Points of Interest inspection (`Hero`, `Detail`, `Side`), pan/zoom controls, `Try-On` switching, deep-linked product URLs (`?category=&model=&mode=`), and scannable mobile QR handoff without depending on third-party QR image servers.
- **Decision:**
  - Upgrade `createFallbackViewerController` (`src/rendering/fallbackScene.ts`) and `FallbackRingViewer` (`src/ui/FallbackRingViewer.tsx`) with `VIEWER_POI_PRESETS`, `setPointOfInterest`, `zoomBy`, `setPanEnabled`, dismissing onboarding drag hint, and an optional `Try-On` switch callback.
  - Implement a zero-dependency ISO/IEC 18004 Byte-mode ECC Level L QR encoder in pure TypeScript (`src/ui/qrCode.ts`) rendered cleanly inside `QrHandoffModal` (`src/ui/QrHandoffModal.tsx`).
  - Add catalog-validated URL query parsing (`parseTryOnQueryParams`, `buildTryOnShareUrl` in `src/ui/deepLink.ts`) supporting `vto`, `3d`, `model`, and `sizer` destinations without accepting arbitrary untrusted URLs or paths.
- **Consequences:** Desktop-to-mobile WebAR handoff works 100% offline with zero third-party requests, while merchants and shoppers can deep-link directly to any category, SKU, metal finish, or mode.

## ADR-013: Release 2 Asset Pipeline Completion — Binary GLB Extension Inspection, Multi-Category Blender Export & `assets:audit` CLI

- **Status:** Accepted
- **Date:** 2026-12-01
- **Context:** Completing Release 2 (`PROJECT_PLAN.md` §2 & §6) required multi-category Blender export support beyond rings, runtime & CLI verification of Draco/KTX2 compression metadata against actual GLB binaries, and category-appropriate centering validation in `AssetQaPanel`.
- **Decision:**
  - Add pure TypeScript glTF JSON chunk parsing (`parseGlbJsonExtensions` in `src/assets/glbValidator.ts`) detecting `KHR_draco_mesh_compression`, `KHR_texture_basisu`, and PBR material counts without adding third-party runtime dependencies, and display Compression & Extensions telemetry in `src/ui/AssetQaPanel.tsx`.
  - Upgrade `blender/scripts/export_ring_glb.py` to accept `--category`, `--recenter`, and automatic `/assets/<category_folder>/` manifest routing.
  - Add `scripts/audit-assets.mjs` (`npm run assets:audit`) to validate every catalog entry, binary GLB header/chunk, payload budget, and compression flag parity across `public/assets/`.
- **Consequences:** Prevents stale or misconfigured `compression` flags in `.meta.json`, validates all 6 jewelry categories cleanly in CI and browser QA, and completes the documented Release 2 asset authoring/validation workflow before Release 3 backend work.

## ADR-014: Release 3 — Multi-Tenant Merchant SaaS API, PostgreSQL RLS Migration & Merchant Portal

- **Status:** Accepted
- **Date:** 2026-12-01
- **Context:** Release 3 (`PROJECT_PLAN.md` §2 & §7) introduces merchant registration/login, product CRUD (`draft | processing | published | archived`), validated GLB uploads, product-to-asset mapping, public published-only try-on configuration, usage metering, and immutable audit logs without committing secrets or requiring paid third-party services for local verification.
- **Decision:**
  - Define PostgreSQL 15+ multi-tenant DDL and Row Level Security (`ENABLE ROW LEVEL SECURITY` bound to `app.current_merchant_id`) in `server/migrations/0001_release3_schema.sql`, paired with operational migration and `pg_dump`/`pg_restore` backup docs in `docs/database.md`.
  - Implement a dependency-free Node HTTP API (`server/auth.ts`, `server/storage.ts`, `server/service.ts`, `server/app.ts`, `server/index.ts`) using salted `crypto.scryptSync` + `timingSafeEqual` passwords, HMAC-SHA256 tokens signed with server-only `API_TOKEN_SECRET`, path-traversal-safe object storage, GLB binary v2 validation, strict `401`/`403` tenant isolation, `404` suppression on un-published drafts, usage aggregation, and audit trails.
  - Keep API logic cleanly separated from UI via `src/api/merchantClient.ts` (targeting `VITE_SAAS_API_URL` or switching to `createSandboxMerchantClient()` for local client-only previewing) rendered inside the `Merchant Portal` workspace (`src/ui/MerchantDashboard.tsx`).
- **Consequences:** All Release 3 authorization rules, GLB upload validation, and public/private isolation guarantees are verified in automated HTTP tests without embedding secrets or paid vendor credentials in the frontend bundle.

## ADR-015: Release 4 — Embeddable Storefront Widget, Origin Enforcement & Commerce Guides

- **Status:** Accepted
- **Date:** 2026-12-01
- **Context:** Release 4 (`PROJECT_PLAN.md` §2 & §8) requires enabling merchants to embed live Virtual Try-On directly into Shopify, WooCommerce, and custom HTML storefronts while validating product IDs and origin access rules server-side without trusting storefront-supplied merchant IDs, plan flags, or secrets.
- **Decision:**
  - Add PostgreSQL migration `server/migrations/0002_release4_integrations.sql` creating the `integrations` table with RLS (`app.current_merchant_id`) and expanding metered `usage_events` types (`widget_open`, `tryon_session`).
  - Implement integration CRUD (`GET/POST /api/integrations`, `PATCH/DELETE /api/integrations/:id`) and strict normalized origin verification (`403 ORIGIN_NOT_ALLOWED` + matched `Access-Control-Allow-Origin` and `Vary: Origin`) across `/api/public/products/:id`, `/api/public/usage`, and public `/api/assets/:id/download` in `server/service.ts` and `server/app.ts`.
  - Provide a dependency-free storefront loader script (`public/ar-widget.js`) supporting lazy click-to-load `modal` and `inline` modes with keyboard Escape cleanup, postMessage close handling, and zero camera initialization on page load, wired to `?embed=widget` mode in `src/ui/WidgetTryOnView.tsx` and documented in `docs/integrations.md`.
- **Consequences:** Storefronts can integrate try-on via a single `<script>` tag or SPA call without theme rewrites, cross-origin abuse from unregistered origins is rejected server-side, and widget opens/sessions flow directly into merchant analytics.

## ADR-016: Release 5 — AI-Assisted 3D Asset Generation, Draft Review Gate & Provenance Tracking

- **Status:** Accepted
- **Date:** 2026-12-01
- **Context:** Release 5 (`PROJECT_PLAN.md` §2) speeds up catalog onboarding by allowing merchants to generate initial 3D models from studio product photos while preventing low-fidelity single-view hallucinations from being published automatically and keeping paid provider credentials off the frontend.
- **Decision:**
  - Add PostgreSQL migration `server/migrations/0003_release5_ai_generation.sql` introducing `product_photos`, `asset_generation_jobs`, and AI provenance/cost columns on `assets` with tenant RLS policies.
  - Implement server-side binary image inspection (`server/photoInspector.ts`) verifying PNG/JPEG/WebP signatures, minimum dimensions, aspect ratio warnings, and multi-angle coverage (`front`, `side`, `back`, `top`, `detail`), plus a pluggable worker registry (`server/aiAssetWorker.ts`) defaulting to a zero-cost parametric GLB builder (`local_draft`) and supporting server-side optional provider keys without exposing secrets or auto-billing.
  - Enforce that generated GLBs enter `assets` with `status = 'draft'` (blocked from `mapProductAsset` and `publish` until human approval via `POST /api/generation-jobs/:id/approve`), surface Blender cleanup CLI commands via `blender/scripts/cleanup_ai_glb.py`, and allow manual GLB uploads to replace AI models at any time.
- **Consequences:** Merchants gain rapid photo-to-3D drafting, transparent cost and provenance attribution (`provider`, `sourcePhotoIds`, `generationJobId`), and strict human approval before any storefront publication.

## ADR-017: Release 7 — Production Hardening, Plan Entitlements, Signed Webhooks & Privacy Deletion

- **Status:** Accepted
- **Date:** 2026-12-01
- **Context:** Release 7 (`PROJECT_PLAN.md` §2, §9 & §10) requires server-side plan entitlement enforcement, signed billing webhook synchronization, API rate limits/abuse protection, structured error monitoring, data retention enforcement, tenant account deletion, and deployment/rollback runbooks before public launch.
- **Decision:**
  - Add PostgreSQL migration `server/migrations/0004_release7_production.sql` creating `subscriptions` (with tenant RLS), `billing_webhook_events` (idempotency keys), `error_events`, and a retention index on `usage_events`.
  - Enforce server-side plan caps (`free | starter | growth | scale`) via `server/entitlements.ts` across product creation, AI generation jobs, storefront integrations, and widget telemetry, updated solely through HMAC-SHA256 signed webhooks (`POST /api/billing/webhook` verified with `crypto.timingSafeEqual`).
  - Protect endpoints using sliding-window rate limits (`server/rateLimiter.ts` returning `429` + `Retry-After`), capture redacted telemetry in `server/monitoring.ts`, add usage-event retention sweeps (`POST /api/privacy/purge-expired`), and support confirmed owner account erasure (`DELETE /api/merchant/account`) purging both database records and object-storage binaries.
- **Consequences:** Client tampering cannot elevate plan entitlements or bypass quotas, billing updates are replay-safe and auditable, burst traffic is bounded cleanly, and merchant privacy erasure removes binary assets completely.

## ADR-018: Fix `@mediapipe/tasks-vision` Subject Handedness Mapping for Hand & Wrist Assets

- **Status:** Accepted
- **Date:** 2026-12-02
- **Context:** Live try-on assets across all four hand/wrist categories (`ring`, `bracelet`, `watch`, `watch-set`) appeared visually mirrored / reversed back-to-front because `resolveAnatomicalHandedness()` in `src/tracking/fingerAnchor.ts` unconditionally swapped `'Left' <-> 'Right'` on un-mirrored video/photo inputs. Inspection of the installed `@mediapipe/tasks-vision` `vision.d.ts` contract confirmed that `HandLandmarker` already outputs true subject handedness (`"Left"` / `"Right"`) for un-mirrored frames and only inverts when passed a horizontally mirrored image.
- **Decision:**
  - Update `resolveAnatomicalHandedness(categoryName, rawVideoIsUnmirrored = true)` in `src/tracking/fingerAnchor.ts` to preserve `HandLandmarker`'s reported subject handedness on un-mirrored `<video>`/`<img>` inputs and swap only when `rawVideoIsUnmirrored === false` (pre-mirrored frames).
  - Align `buildSampleModelDetection()` in `src/tracking/sampleModels.ts` (`'Right'` for the un-mirrored dorsal right-hand SVG fixtures) and add orientation regression tests across `ring`, `bracelet`, `watch`, and `watch-set` in `src/rendering/ringPlacement.test.ts` verifying `localX.x > 0.95`, `localY.y > 0.95`, and `localZ.z > 0.95`.
- **Consequences:** All hand and wrist categories orient outward toward the viewer with non-mirrored watch dials/crowns, ring settings, and cuff openings under both un-mirrored and CSS-mirrored (`facingMode === 'user'`) views.

## ADR-019: Mobile Portrait Camera Stage Overlay Alignment & Resize Synchronization

- **Status:** Accepted
- **Date:** 2026-12-02
- **Context:** On mobile viewports (`<= 36rem`, `aspect-ratio: 3 / 4`), active `<video class="camera-video">` rendered as an in-flow CSS Grid child while `.render-overlay` and `.tracking-overlay` used `position: absolute; inset: 0;`. Intrinsic `<video>` sizing inside `.camera-viewport` and an unconstrained `1fr` mobile grid track caused `<video>` and the overlay `<canvas>` elements to occupy mismatched rectangles, while `useRingRenderer` / `useJewelryRenderer` resized the WebGL frustum without re-projecting anchor transforms when canvas dimensions or video metadata changed, and `useCamera` always requested `1280x720` landscape constraints even on portrait phones.
- **Decision:**
  - Pin `.camera-video` to `position: absolute; inset: 0; inline-size: 100%; block-size: 100%; object-fit: cover;` in `src/styles/app.css` alongside `.photo-stage-img`, `.render-overlay`, and `.tracking-overlay`, and set `minmax(0, 1fr)` / `min-inline-size: 0` on mobile grid containers.
  - Add `getOrientationAwareIdealDimensions()` in `src/camera/controller.ts` and pass orientation-aware ideal constraints (`720x1280` when portrait) from `useCamera`.
  - Synchronize `useRingRenderer`, `useJewelryRenderer`, and static `useJewelryTracking` debug overlays on `ResizeObserver`, `window` `resize`/`orientationchange`, `video` `loadedmetadata`/`resize`, and `img` `load` events so anchors re-project immediately on mobile viewport or stream changes.
- **Consequences:** Video feeds and 3D WebGL / 2D landmark overlays always share the exact same layout box across mobile portrait, landscape, and dynamic camera metadata updates.

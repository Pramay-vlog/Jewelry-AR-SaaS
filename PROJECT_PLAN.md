# Jewelry AR Try-On SaaS --- Consolidated Product & Development Plan

**Document type:** Product requirements, technical architecture, and phased implementation roadmap  
**Working title:** Jewelry AR SaaS  
**Primary objective:** Build an affordable, self-service virtual try-on platform for jewelry merchants, beginning with rings and expanding to earrings, necklaces, and bracelets.  
**Intended development workflow:** Google Antigravity AI IDE with an AI coding agent, working phase by phase against this specification.

------------------------------------------------------------------------

## 1. Product vision

Build a browser-based augmented-reality (AR) jewelry try-on SaaS that lets an online shopper preview a merchant's jewelry using a phone or computer camera.

The product should help merchants:

- Add interactive try-on to product pages without building their own AR stack.
- Manage jewelry products and their 3D assets.
- Publish an embeddable widget or product-specific try-on link.
- Measure engagement and usage.
- Upgrade from a free tier to paid plans as their catalogue and traffic grow.

### Initial product strategy

Do not attempt to build every jewelry category in the first release.

**MVP scope: rings only.** Deliver a stable, convincing ring try-on experience first. Earrings and necklaces require different tracking and occlusion approaches and should be separate phases.

### Product principles

1. **Browser-first:** Avoid requiring shoppers to install an app.
2. **On-device tracking:** Process camera frames locally wherever possible.
3. **Merchant self-service:** Make product setup and publishing straightforward.
4. **Asset quality matters:** AR realism depends heavily on accurate 3D geometry, scale, materials, and lighting.
5. **Progressive enhancement:** If a device cannot support the full AR experience, provide a 3D product viewer or product photography fallback.
6. **Privacy by design:** Do not upload or retain camera footage by default.
7. **Measured performance:** Define and test performance targets on real devices rather than relying on desktop-only demos.

------------------------------------------------------------------------

## 2. Product scope and phased releases

### Release 1 --- Ring try-on engine (technical MVP)

**Goal:** A shopper can open a web page, grant camera permission, see a tracked hand, and preview one 3D ring that stays aligned to a selected finger as the hand moves.

Deliverables:

- Camera permission and camera lifecycle handling.
- MediaPipe hand landmark detection.
- Ring-finger landmark selection and tracking.
- 3D ring loading from GLB.
- Initial ring position, orientation, and scale calibration.
- Temporal smoothing to reduce jitter.
- Tracking-loss and camera-error states.
- Mobile browser testing.
- A simple demo page with one or more sample rings.

Not included:

- Merchant billing.
- Automated AI 3D generation.
- Full merchant dashboard.
- Production Shopify app.
- Precision ring-size measurement claims.

**Exit criteria:**

- Camera can be started and stopped reliably.
- Ring remains acceptably aligned during common hand movements.
- Tracking recovers after brief occlusion.
- No camera frame is sent to the backend by default.
- A documented set of supported browsers/devices has been tested.
- The demo has a usable fallback when camera access or tracking is unavailable.

### Release 2 --- Ring rendering and asset pipeline

**Goal:** Make ring models look convincing and make it repeatable to prepare assets.

Deliverables:

- Blender source project and export conventions.
- GLB export pipeline.
- PBR material conventions for gold, silver, platinum, and gemstones.
- Environment maps and lighting presets.
- Optional custom shader experiments for gemstone appearance.
- Geometry compression using Draco where appropriate.
- Texture compression using KTX2/Basis where appropriate.
- Asset validation and preview page.
- Model metadata: dimensions, scale, finger target, anchor offsets, material variant, and asset version.

Important technical note:

- Draco compresses mesh geometry; it does not replace texture compression.
- KTX2/Basis can reduce GPU texture memory and transfer size.
- Compression settings must be tested against visual quality and device decoding support.
- Real diamonds are difficult to reproduce accurately in real time. Start with a convincing approximation using facet geometry, environment reflections, and carefully tuned materials. Do not promise physically exact refraction or caustics in the MVP.

**Exit criteria:**

- A documented, repeatable process can turn a prepared ring model into an optimized GLB.
- Assets load correctly in the target browsers.
- Visual quality is reviewed on both high-end and mid-range phones.
- Model scale and anchor offsets can be adjusted without changing application code.

### Release 3 --- Merchant dashboard and SaaS backend

**Goal:** Merchants can create an account, manage products, upload approved 3D assets, and publish try-on experiences.

Deliverables:

- Merchant registration and authentication.
- Multi-tenant data model.
- Merchant dashboard.
- Product CRUD.
- Asset upload and storage.
- Product-to-asset mapping.
- Product status: draft, processing, published, archived.
- Product-specific try-on URL.
- API authorization and tenant isolation.
- Usage events and basic analytics.
- Audit logging for important account and asset operations.

**Exit criteria:**

- A merchant cannot access another merchant's products or assets.
- Uploads are validated for type, size, and ownership.
- Public try-on pages expose only published product data.
- Merchant-only operations require authenticated, authorized requests.
- Database migrations and backup procedures are documented.

### Release 4 --- Embeddable widget and commerce integrations

**Goal:** A merchant can add try-on to an existing storefront.

Deliverables:

- Small JavaScript loader.
- Product widget mount point.
- Product configuration fetched from the backend.
- Allowed-origin configuration.
- Shopify integration path.
- WooCommerce integration path.
- Generic HTML integration instructions.
- Responsive modal or inline experience.
- Analytics events for widget opens, camera starts, try-on sessions, and product interactions.

**Exit criteria:**

- Widget works on a test storefront without requiring the merchant to rewrite their theme.
- Product identifiers are validated server-side.
- Cross-origin behavior is explicitly configured.
- Widget does not trust client-provided merchant identity or subscription status.
- Widget degrades gracefully when camera access is unavailable.

### Release 5 --- AI-assisted 3D asset generation

**Goal:** Reduce the manual work required to prepare product models.

Deliverables:

- Product photo upload workflow.
- Image quality and angle checks.
- Optional image-to-3D provider integration.
- Job queue for generation and processing.
- Blender automation for cleanup and export where feasible.
- Human review and approval.
- Generation status and error reporting.
- Cost tracking per generated asset.

Important limitation:

A single product photograph cannot reliably reveal hidden geometry, exact dimensions, gemstone facets, prong construction, or the back of a piece. Treat AI-generated models as drafts. Premium or high-value products should use multiple views, measured dimensions, human modeling, or merchant-supplied CAD files.

**Exit criteria:**

- Generated models are never automatically published without passing validation and merchant approval.
- The system records provider, generation cost, source images, and asset version.
- Merchants can replace a generated model with a manually prepared model.

### Release 6 --- Earrings and necklaces

**Earrings:**

- Face landmark tracking.
- Head pose estimation.
- Ear anchor detection.
- Occlusion handling for hair and ears.
- Separate left/right earring placement.
- Motion smoothing.

**Necklaces:**

- Face and upper-body landmarks.
- Neck and shoulder anchor estimation.
- Head and torso movement handling.
- Necklace drape approximation.
- Occlusion handling for hair, clothing, and neck.
- Separate chain and pendant asset considerations.

Do not reuse the ring tracker as the sole solution for these categories. They need category-specific anchors, scale calibration, and occlusion logic.

### Release 7 --- Production hardening and growth

Deliverables:

- Load and performance testing.
- Error monitoring.
- Usage and cost dashboards.
- Subscription billing.
- Plan limits and server-side entitlement checks.
- Rate limiting and abuse controls.
- Data retention and deletion workflows.
- Customer support tooling.
- Merchant onboarding and documentation.
- Production deployment and rollback procedures.

------------------------------------------------------------------------

## 3. Recommended technology stack

The following is a proposed stack, not a claim about any competitor's internal implementation.

| Layer | Recommended technology | Purpose |
| --- | --- | --- |
| Frontend | React + TypeScript + Vite | Dashboard and demo |
| AR rendering | Three.js | 3D scene and model rendering |
| Hand tracking | MediaPipe Hand Landmarker | Hand and finger landmarks |
| Face tracking | MediaPipe Face Landmarker | Later earrings/necklace work |
| Camera | `navigator.mediaDevices.getUserMedia` | Browser camera access |
| 3D authoring | Blender | Modeling, materials, cleanup |
| Model format | GLB/glTF | Web delivery |
| Geometry compression | Draco or Meshopt | Smaller geometry payloads |
| Texture compression | KTX2/Basis | Smaller textures and GPU memory |
| Backend | Node.js + TypeScript | API and business logic |
| Database | PostgreSQL via Supabase | Merchants, products, assets, usage |
| Authentication | Supabase Auth | Merchant authentication |
| Storage | Cloudflare R2 or Supabase Storage | 3D models and product assets |
| CDN | Cloudflare | Static delivery |
| Background jobs | Queue/worker service | Asset processing and AI generation |
| Payments | Stripe or a suitable regional provider | Subscription billing |
| Monitoring | Sentry or equivalent | Frontend/backend error monitoring |
| CI/CD | GitHub Actions | Tests and deployment |

### Why GLB?

Use GLB as the primary web asset format because it packages geometry, materials, textures, and scene data into a convenient binary file. USDZ can be generated as an optional Apple ecosystem export if a native Quick Look flow is later needed. OBJ is not recommended as the primary production delivery format because it does not provide the same integrated material and scene capabilities.

### Why local camera processing?

The shopper's camera feed should be processed in the browser by default. Send only necessary product and usage events to the backend. This reduces latency and infrastructure costs and limits the handling of sensitive camera data.

------------------------------------------------------------------------

## 4. High-level system architecture

```text
                         MERCHANT
                            |
                    React Dashboard
                            |
                      Node.js API
                            |
          +-----------------+-----------------+
          |                 |                 |
      Supabase           Object Storage     Billing
    PostgreSQL/Auth       Cloudflare R2      Provider
          |
     Product + Asset
       Metadata

                         SHOPPER
                            |
                  Merchant Storefront
                            |
                    Embed JS Widget
                            |
                 Product Configuration API
                            |
                 GLB Asset CDN / Storage
                            |
             Browser Camera + MediaPipe
                            |
                     Three.js Renderer
                            |
                  Live AR Try-On Result
```

### Core services

1. **Dashboard:** Merchant account, products, assets, integrations, analytics, and billing.
2. **API:** Authentication, authorization, product configuration, asset metadata, usage metering, and billing webhooks.
3. **Asset pipeline:** Validation, optimization, thumbnail generation, and optional AI-assisted generation.
4. **Widget:** Lightweight loader that initializes the try-on experience.
5. **AR runtime:** Runs camera capture, tracking, model placement, and rendering in the browser.
6. **Storage/CDN:** Serves versioned 3D assets and textures.

------------------------------------------------------------------------

## 5. Ring tracking and rendering design

### Tracking flow

1. Request camera permission only after the shopper explicitly starts try-on.
2. Select a suitable camera, normally the rear camera on supported mobile devices when it provides a better view of the hand.
3. Run MediaPipe Hand Landmarker locally.
4. Identify the target finger and estimate its local direction and width.
5. Convert landmarks into the coordinate system used by the 3D scene.
6. Place and orient the ring using a calibrated anchor transform.
7. Apply temporal smoothing to reduce jitter.
8. Render the ring and any required occlusion/shadow effects.
9. Handle lost tracking, hand switching, and camera interruptions.

### Placement considerations

A basic implementation can use landmarks around the base and middle joints of the selected finger, but a robust implementation also needs:

- Correct landmark-to-world coordinate mapping.
- Camera intrinsics or a practical calibration approximation.
- Hand orientation and palm direction.
- Finger-width estimation.
- Ring-specific anchor offsets.
- Ring inner diameter and band width metadata.
- A consistent coordinate convention for all GLB assets.
- Tracking confidence thresholds.
- Smoothing that does not introduce excessive lag.

Do not claim accurate ring sizing based solely on uncalibrated camera landmarks. Real-world measurement needs a known scale reference or a calibration flow.

### Smoothing

Start with a One Euro Filter or another low-latency adaptive filter. Tune it using recorded test sequences and real devices. Excessive smoothing makes the ring lag behind the hand; insufficient smoothing causes jitter.

### Rendering realism

For metals:

- Use PBR materials.
- Tune metallic and roughness values.
- Use high-quality environment maps.
- Provide different material presets for yellow gold, white gold, rose gold, silver, and platinum.
- Test under varied real-world lighting.

For gemstones:

- Use actual facet geometry where practical.
- Use environment reflections and Fresnel effects.
- Consider a custom shader for controlled highlights.
- Use realistic stone color and transparency settings.
- Avoid expensive full path tracing in the mobile real-time MVP.

For contact and occlusion:

- Use soft contact shadows where the device can handle them.
- Investigate hand segmentation or depth information for occlusion.
- Keep the ring from visually floating above the finger.
- Test hand rotations, partial occlusion, and different skin/background contrasts.

------------------------------------------------------------------------

## 6. 3D asset workflow

### Manual/precision workflow

```text
Reference photos + measurements or CAD
                 |
               Blender
                 |
       Geometry and scale cleanup
                 |
         UVs and material setup
                 |
           GLB export
                 |
      Geometry compression
                 |
       Texture compression
                 |
       Browser visual QA
                 |
       Versioned asset storage
```

### Asset metadata

Each model should have a metadata record similar to:

```json
{
  "assetId": "asset_001",
  "category": "ring",
  "format": "glb",
  "version": 1,
  "units": "meters",
  "targetFinger": "ring",
  "anchorOffset": {
    "x": 0,
    "y": 0,
    "z": 0
  },
  "scale": 1,
  "materialPreset": "yellow-gold",
  "modelUrl": "versioned-storage-url",
  "status": "approved"
}
```

The example values are placeholders. Establish a coordinate and unit convention before creating production assets.

### Asset validation

Validate:

- File type and maximum size.
- GLB parsing.
- Mesh and texture counts.
- Texture dimensions.
- Material presence.
- Model bounding box.
- Scale and orientation.
- Required metadata.
- Browser rendering.
- Asset ownership and version.

Never accept arbitrary uploaded executable content. Treat uploaded models and images as untrusted files.

------------------------------------------------------------------------

## 7. Data model

A starting PostgreSQL schema can include:

### `merchants`

- `id`
- `name`
- `owner_user_id`
- `plan_id`
- `status`
- `created_at`

### `products`

- `id`
- `merchant_id`
- `name`
- `sku`
- `category`
- `description`
- `status`
- `created_at`
- `updated_at`

### `assets`

- `id`
- `merchant_id`
- `product_id`
- `storage_key`
- `format`
- `version`
- `metadata`
- `status`
- `created_at`

### `integrations`

- `id`
- `merchant_id`
- `platform`
- `allowed_origin`
- `configuration`
- `status`

### `usage_events`

- `id`
- `merchant_id`
- `product_id`
- `event_type`
- `session_id`
- `created_at`

### `subscriptions`

- `id`
- `merchant_id`
- `provider_customer_id`
- `provider_subscription_id`
- `plan_id`
- `status`
- `current_period_end`

### Security requirements

- Enforce tenant isolation with PostgreSQL Row Level Security (RLS).
- Validate ownership on every server-side operation.
- Never trust a merchant ID, plan, or entitlement supplied by the browser.
- Keep provider secrets in server-side environment variables.
- Verify payment webhook signatures.
- Use signed or otherwise access-controlled asset URLs when assets are private.
- Keep public product configuration separate from private merchant data.
- Record important administrative and billing changes.

------------------------------------------------------------------------

## 8. Embeddable widget design

The merchant should be able to add a small script and a mount element to a storefront.

Illustrative integration:

```html
<div id="jewelry-ar-widget"></div>

<script
  src="https://cdn.example.com/ar-widget.js"
  data-product="PUBLIC_PRODUCT_ID"
  defer
></script>
```

The widget should:

1. Read the public product identifier.
2. Fetch a public, published product configuration from the API.
3. Verify that the requesting origin is permitted.
4. Load the correct category-specific AR runtime.
5. Load the versioned GLB asset.
6. Request camera permission only after user interaction.
7. Track and render locally.
8. Send privacy-conscious usage events.
9. Display an accessible fallback if AR is unsupported.

The example domain and product ID are placeholders. Do not embed secret API keys or trust client-supplied merchant identifiers.

### Widget requirements

- Responsive layout.
- Lazy loading.
- Accessible buttons and status messages.
- Camera start/stop controls.
- Clear permission-denied state.
- Loading progress and retry.
- Tracking-lost state.
- Product image/3D fallback.
- No camera activation on initial page load.
- Avoid blocking the host storefront's main thread.
- Versioned widget releases and rollback capability.

------------------------------------------------------------------------

## 9. Product plans and monetization

Suggested initial pricing for validation; revise after measuring actual costs and customer interviews.

| Plan | Illustrative price | Suggested limits |
| --- | --- | --- |
| Free | \$0/month | 5 products, platform branding, limited usage |
| Growth | \$49/month | 50 products, custom branding, basic analytics |
| Pro | \$149/month | 250 products, advanced analytics, API access |
| Enterprise | Custom | Contracted SKU and usage limits, support, SLA |

Potential additional revenue:

- Precision 3D model creation.
- Bulk catalogue conversion.
- Custom storefront integration.
- Enterprise onboarding.
- Additional usage packs.

### Pricing principles

- Meter expensive AI generation separately from browser rendering.
- Define what "unlimited" means; do not promise unlimited usage without fair-use controls.
- Apply plan entitlements on the server.
- Show merchants usage and overage costs transparently.
- Keep free-tier limits clear.
- Validate willingness to pay with pilot merchants before locking pricing.

------------------------------------------------------------------------

## 10. Security, privacy, and reliability

### Privacy

- Camera access must follow an explicit user action.
- Process camera frames locally by default.
- Do not record or upload video unless a separate, clear feature and consent flow requires it.
- Document analytics collected by the widget.
- Provide appropriate privacy notices and data deletion workflows.
- Minimize retention of session identifiers and event data.

### Application security

- Authentication and authorization on every private endpoint.
- Supabase RLS policies tested for cross-tenant access.
- Rate limits on APIs and asset-generation jobs.
- File upload validation and size limits.
- Signed webhook verification.
- Secret management outside source control.
- Dependency scanning and regular updates.
- CORS and allowed-origin configuration.
- Audit logs for sensitive actions.
- Backups and tested restoration.

### Reliability

- Graceful fallback for unsupported browsers.
- Retry and timeout handling for asset loading.
- Worker-based processing for expensive asset jobs.
- Monitoring for API errors, tracking failures, and asset load failures.
- Staged deployments and rollback.
- Real-device testing, not only emulator testing.

------------------------------------------------------------------------

## 11. Performance targets to validate

These are initial engineering targets, not guarantees.

| Metric | Initial target |
| --- | --- |
| Widget loader | Keep it small and defer nonessential code |
| First useful product view | Aim for under 3 seconds on a reasonable mobile connection |
| Tracking/rendering | Aim for responsive 24--30 FPS on supported mid-range devices |
| Camera startup | Show clear progress and avoid indefinite loading |
| Model payload | Optimize each asset to a category-appropriate size |
| API | Keep public product configuration lightweight and cacheable |
| Recovery | Recover from short tracking loss without restarting the entire experience |

Measure separately:

- Widget JavaScript transfer size.
- GLB and texture transfer size.
- Model parse/decode time.
- Camera startup time.
- Hand-landmarker inference time.
- Render frame time.
- Memory use.
- Battery and thermal behavior during longer sessions.

------------------------------------------------------------------------

## 12. Testing strategy

### Unit tests

- Product and asset validation.
- API authorization helpers.
- Plan entitlement checks.
- Asset metadata parsing.
- Coordinate transform helpers.
- Smoothing/filter logic.

### Integration tests

- Merchant signup and login.
- Product creation and publishing.
- Asset upload and retrieval.
- Public widget configuration.
- Cross-tenant access denial.
- Billing webhook processing.
- Usage event ingestion.

### Device/browser tests

Test a representative selection of:

- iOS Safari on supported iPhones.
- Android Chrome on mid-range and high-end devices.
- Desktop Chrome and Safari where relevant.
- Camera denied, unavailable, or already in use.
- Low light and bright light.
- Different hand sizes and skin/background contrasts.
- Left and right hands.
- Hand rotation and partial occlusion.
- Network interruption during model loading.

### Acceptance checklist for the ring MVP

- [ ] Camera only starts after user interaction.
- [ ] User can stop the camera.
- [ ] Hand landmarks are detected reliably in supported conditions.
- [ ] Ring is attached to the intended finger.
- [ ] Ring orientation responds to hand rotation.
- [ ] Jitter is controlled without obvious lag.
- [ ] Tracking loss is communicated clearly.
- [ ] Camera frames remain local by default.
- [ ] GLB loading errors have a fallback.
- [ ] Tested devices and limitations are documented.

------------------------------------------------------------------------

## 13. Fourteen-day prototype schedule

This is an aggressive prototype schedule. Production hardening, precision asset quality, broad device support, and full SaaS functionality will take longer.

| Day | Focus | Deliverable |
| --- | --- | --- |
| 1 | Project setup | React, TypeScript, Vite, linting, test setup |
| 2 | Camera | Start/stop camera and permission states |
| 3 | MediaPipe | Hand landmarks visible in debug view |
| 4 | Ring anchor | Select finger landmarks and estimate orientation |
| 5 | Three.js | Load one GLB and render it in the scene |
| 6 | Placement | Align ring to finger in camera view |
| 7 | Smoothing | Reduce jitter and handle tracking loss |
| 8 | Materials | Gold/silver presets and environment lighting |
| 9 | Asset workflow | Blender export and GLB optimization |
| 10 | Mobile QA | Test real phones and fix major issues |
| 11 | API foundation | Supabase schema and authenticated API |
| 12 | Product management | Create product and assign approved asset |
| 13 | Widget | Publish a basic embeddable demo |
| 14 | Demo hardening | Acceptance tests, documentation, pilot demo |

Do not begin the full multi-tenant billing system until the ring experience has demonstrated acceptable tracking and rendering.

------------------------------------------------------------------------

## 14. Development workflow using Google Antigravity

Use Antigravity as the coding environment and agentic development assistant. Keep this document in the repository as the project source of truth.

### Recommended repository structure

```text
jewelry-ar-saas/
├── README.md
├── PROJECT_PLAN.md
├── AGENTS.md
├── docs/
│   ├── architecture.md
│   ├── decisions.md
│   ├── api-contracts.md
│   ├── data-model.md
│   ├── asset-pipeline.md
│   ├── testing.md
│   └── deployment.md
├── apps/
│   ├── demo/
│   ├── dashboard/
│   └── widget-demo/
├── packages/
│   ├── ar-core/
│   ├── ring-tracking/
│   ├── rendering/
│   ├── widget/
│   ├── shared-types/
│   └── ui/
├── services/
│   ├── api/
│   └── asset-worker/
├── blender/
│   ├── scripts/
│   └── templates/
├── supabase/
│   ├── migrations/
│   └── tests/
└── tests/
    ├── unit/
    ├── integration/
    └── e2e/
```

This is a target structure; the agent may recommend a simpler initial structure if that reduces premature complexity. Keep module boundaries clear.

### Agent operating rules

Give the coding agent these rules:

1. Read `PROJECT_PLAN.md` and `AGENTS.md` before making changes.
2. Work on one phase or one clearly scoped task at a time.
3. Do not implement future phases prematurely.
4. Before coding, inspect the existing repository and summarize the files and architecture involved.
5. Propose a short implementation plan and identify assumptions.
6. Prefer small, reviewable changes over large rewrites.
7. Use TypeScript strict mode.
8. Keep camera, tracking, rendering, API, and UI concerns separated.
9. Do not invent library APIs. Check current official documentation and installed package versions.
10. Do not add paid services or external providers without explaining cost, licensing, and alternatives.
11. Do not place secrets in frontend code or commit them.
12. Add tests for business logic and authorization.
13. Run linting, type checking, tests, and production builds before declaring a task complete.
14. Report changed files, commands run, test results, known limitations, and the next recommended task.
15. Do not claim a feature works unless it has been run and verified.
16. Ask before destructive database changes, production deployment, or actions that incur meaningful cost.
17. Keep `PROJECT_PLAN.md`, architecture docs, and decision records updated when decisions change.

### Phase execution prompt template

Use this prompt at the start of each phase:

```text
You are the senior full-stack and computer-vision engineer for this project.

Read PROJECT_PLAN.md and AGENTS.md completely before starting.

We are implementing: [PHASE / TASK]

First:
1. Inspect the existing repository and report its current structure.
2. Identify relevant files, dependencies, and existing implementation.
3. Compare the current state with the acceptance criteria in PROJECT_PLAN.md.
4. Propose a small, ordered implementation plan.
5. Identify technical risks and assumptions.

Then implement only this phase/task.

Requirements:
- Use TypeScript and maintain clear module boundaries.
- Prefer official, maintained libraries.
- Do not invent APIs or silently substitute dependencies.
- Do not expose secrets or send camera frames to the backend by default.
- Add or update tests.
- Handle loading, error, and unsupported-device states.
- Do not implement later phases unless explicitly requested.

Before finishing:
- Run lint, typecheck, tests, and build where available.
- Fix failures caused by your changes.
- List all changed files.
- Report actual test results and any manual tests still required.
- Update project documentation if architecture or behavior changed.
- Do not claim success for anything that was not verified.
```

### Antigravity review checkpoints

At the end of each phase, ask the agent to:

- Review its own changes for bugs and security problems.
- Check for unnecessary dependencies.
- Check for duplicated logic.
- Verify camera cleanup and resource disposal.
- Verify that animation loops and workers are terminated correctly.
- Check mobile performance.
- Confirm that acceptance criteria are met.
- Write a concise phase completion report.

Keep commits small and create a Git checkpoint before each major phase.

------------------------------------------------------------------------

## 15. Initial project setup checklist

Before the first coding task:

- [x] Create a Git repository.
- [x] Add this file as `PROJECT_PLAN.md`.
- [x] Add `AGENTS.md` with the agent operating rules.
- [x] Create a React + TypeScript + Vite application.
- [x] Enable TypeScript strict mode.
- [x] Add ESLint and formatting rules.
- [x] Add a test runner.
- [x] Create a simple camera permission screen.
- [ ] Confirm the app runs on a real mobile browser.
- [x] Record the initial architecture decisions.

------------------------------------------------------------------------

## 16. Key risks and decisions

| Risk | Mitigation |
| --- | --- |
| Ring alignment looks inaccurate | Calibrate anchor transforms using real hand recordings and test devices |
| Tracking jitters | Tune adaptive smoothing and confidence thresholds |
| Finger is occluded | Add tracking-loss behavior and investigate segmentation/depth |
| Gemstones look artificial | Use proper geometry, environment lighting, and material tuning |
| AI-generated model is inaccurate | Require merchant review and offer precision modeling |
| Mobile performance is poor | Profile inference, rendering, textures, and memory on real phones |
| Merchant data leaks across tenants | RLS, server authorization, and cross-tenant tests |
| AI generation becomes expensive | Queue jobs, track cost, set quotas, and meter separately |
| Browser support differs | Publish a tested compatibility matrix and fallback experience |
| Scope grows too quickly | Keep the first release limited to rings |

### Decisions to make during implementation

- Exact MediaPipe package and runtime version.
- Whether inference runs on the main thread or in a Web Worker.
- Whether Three.js uses WebGL only initially or later adds WebGPU.
- Whether the first API is a Node.js service or Supabase Edge Functions.
- Storage provider and CDN configuration.
- Ring anchor coordinate convention.
- Asset size and texture budgets.
- Supported browser/device matrix.
- Payment provider based on launch markets and business requirements.

Record each decision, alternatives considered, and reason in `docs/decisions.md`.

------------------------------------------------------------------------

## 17. Competitor research and market positioning

Use publicly available information and normal product evaluation to understand competitors. Do not rely on leaked credentials, stolen source code, cracked software, private customer data, or unauthorized access.

Evaluate public demos using a consistent test protocol:

- Time until the try-on experience becomes interactive.
- Time until the first model is visible.
- Tracking stability during hand/head movement.
- Visual alignment and scale.
- Material realism under different lighting.
- Behavior during occlusion.
- Mobile device compatibility.
- Merchant onboarding complexity.
- Publicly disclosed integration options and pricing.

Do not infer a competitor's private backend, hosting provider, SDK, or security posture from appearance alone. Label unknowns as unknowns.

### Proposed positioning

**"Self-service virtual try-on for jewelry stores."**

Differentiators to validate:

- Fast merchant onboarding.
- Transparent, accessible pricing.
- Easy product and asset management.
- Browser-based shopper experience.
- Category-specific tracking.
- Merchant-controlled assets and analytics.
- AI-assisted asset preparation with human quality control.

The goal is to win customers through product quality, price, support, and distribution---not disruption of a competitor's service.

------------------------------------------------------------------------

## 18. Launch and validation plan

### First pilot customers

Start with a small group of independent jewelry merchants. Ask them to provide:

- A few representative ring products.
- Product dimensions and material details.
- Existing product images or CAD files.
- A test storefront or product page.
- Feedback on setup effort and visual accuracy.

### Metrics to track

Product metrics:

- Widget load success rate.
- Camera start rate.
- Successful tracking session rate.
- Average try-on duration.
- Product interaction rate.
- Try-on-to-cart conversion, where merchant analytics integration permits.

Business metrics:

- Merchant activation rate.
- Time from signup to first published product.
- Products published per merchant.
- Free-to-paid conversion.
- Monthly recurring revenue.
- Merchant churn.
- Asset generation cost.
- Support time per merchant.

Run controlled experiments and compare against each merchant's own baseline. Do not promise conversion improvements before measuring them.

------------------------------------------------------------------------

## 19. Six-month illustrative business model

A simple planning scenario:

| Month | Paying merchants | Assumed average revenue/merchant | Monthly revenue |
| --- | --- | --- | --- |
| 1 | 2 | \$100 | \$200 |
| 2 | 5 | \$100 | \$500 |
| 3 | 12 | \$100 | \$1,200 |
| 4 | 25 | \$100 | \$2,500 |
| 5 | 40 | \$100 | \$4,000 |
| 6 | 60 | \$100 | \$6,000 |

Under these assumptions, month-six MRR would be \$6,000. The sum of the six monthly revenue figures is \$14,400.

This is an illustrative scenario, not a forecast or guaranteed outcome. It excludes churn, discounts, failed payments, taxes, infrastructure, AI generation, support, labor, marketing, and payment fees. Build a more complete financial model after actual pilot costs and conversion data are available.

------------------------------------------------------------------------

## 20. Definition of MVP success

The ring MVP is ready for a limited merchant pilot when:

1. A shopper can open the experience on a supported mobile browser.
2. The shopper can grant camera access and see their hand.
3. A real 3D ring model can be loaded and anchored to the selected finger.
4. The ring follows normal hand movement with acceptable stability.
5. Tracking loss and camera failures are handled clearly.
6. The experience is responsive on the agreed test-device list.
7. Camera frames are not uploaded by default.
8. The model and asset workflow is documented.
9. Known limitations are visible and documented.
10. A merchant can publish a product-specific demo without developer intervention---or the remaining manual step is clearly identified.

**Build the ring experience first. Validate it on real phones. Then add the asset pipeline, merchant dashboard, widget, billing, and additional jewelry categories in that order.**

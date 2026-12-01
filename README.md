# Jewelry AR Try-On SaaS

Browser-based virtual jewelry try-on platform starting with an on-device **Ring Try-On Engine** (Release 1 MVP).

## Current Scope (Release 1: Day 1–2)

- React + TypeScript (strict mode) + Vite demo application
- ESLint + Prettier formatting + Vitest unit/component testing
- Privacy-first camera permission & lifecycle module (`src/camera/`)
- Responsive camera try-on stage with accessible permission, loading, error, and fallback states

## Architecture & Module Boundaries

```text
src/
├── camera/        # Browser MediaDevices camera lifecycle, device selection, error mapping
├── tracking/      # (Day 3-4) MediaPipe Hand Landmarker & ring finger anchor estimation
├── rendering/     # (Day 5-8) Three.js scene, GLB ring loader, materials, lighting
├── ui/            # React UI components (permission screen, camera controls, status states)
└── test/          # Test setup and helpers
```

## Getting Started

```bash
npm install
npm run dev
```

On mobile devices on the same network, HTTPS is typically required by mobile browsers for `navigator.mediaDevices.getUserMedia` (other than `localhost`). See `vite.config.ts` or use a secure tunnel when testing on physical phones.

## Quality Checks

```bash
npm run lint
npm run format:check
npm run typecheck
npm test
npm run build
```

## Documentation

- [Project Plan](PROJECT_PLAN.md)
- [Agent Operating Rules](AGENTS.md)
- [Architecture Decision Records](docs/decisions.md)
- [Testing & Browser Compatibility](docs/testing.md)
- [Ring Asset Pipeline](docs/asset-pipeline.md)

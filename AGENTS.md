# AGENTS.md

Operating rules for AI coding agents working on the Jewelry AR Try-On SaaS repository.

## Core Rules

1. Read `PROJECT_PLAN.md` and `AGENTS.md` before making changes.
2. Work on one phase or one clearly scoped task at a time.
3. Do not implement future phases prematurely.
4. Before coding, inspect the existing repository and summarize the files and architecture involved.
5. Propose a short implementation plan and identify assumptions.
6. Prefer small, reviewable changes over large rewrites.
7. Use TypeScript strict mode (`strict: true` and strict checks in `tsconfig.json`).
8. Keep camera, tracking, rendering, API, and UI concerns separated (`src/camera/`, `src/tracking/`, `src/rendering/`, `src/ui/`).
9. Do not invent library APIs. Check current official documentation and installed package versions.
10. Do not add paid services or external providers without explaining cost, licensing, and alternatives.
11. Do not place secrets in frontend code or commit them.
12. Add tests for business logic and authorization.
13. Run linting, type checking, tests, and production builds before declaring a task complete.
14. Report changed files, commands run, test results, known limitations, and the next recommended task.
15. Do not claim a feature works unless it has been run and verified.
16. Ask before destructive database changes, production deployment, or actions that incur meaningful cost.
17. Keep `PROJECT_PLAN.md`, architecture docs, and decision records (`docs/decisions.md`) updated when decisions change.

## Privacy & Browser Support Policy

- **On-device camera processing:** Never transmit camera frames or video streams to any backend by default.
- **Explicit consent:** Never call `navigator.mediaDevices.getUserMedia` on page load; start the camera only after an explicit user action.
- **Resource disposal:** Always stop all `MediaStreamTrack`s, clear video `srcObject`, cancel animation frames, and dispose rendering/tracking resources on stop or unmount.
- **Browser Support:** Target modern mobile & desktop browsers (iOS Safari, Android Chrome, Desktop Chrome/Safari/Edge). Prefer Baseline Widely Available web APIs, and feature-detect optional capabilities (`navigator.mediaDevices`, `getUserMedia`, WebGL) with clear fallback states.

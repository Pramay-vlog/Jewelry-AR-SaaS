# Release 1 Testing & Browser Compatibility

## Automated Test Suite

Run all checks locally before every release or merge:

```bash
npm run format:check
npm run lint
npm run typecheck
npm test
npm run build
```

Current automated coverage (`vitest` + `jsdom` with mocked browser media/WebGL APIs):

- `src/camera/`: secure-context & MediaDevices support detection, `DOMException` error mapping, constraints & `OverconstrainedError` fallback, stream/track disposal.
- `src/tracking/`: 21-point hand landmark extraction, ring-finger anchor & orthonormal basis math, GPU-to-CPU delegate fallback, `object-fit: cover` + front-camera mirror projection, One Euro Filter jitter dampening & finger-switch reset.
- `src/rendering/`: WebGL feature detection, GLB normalization & procedural fallback, GPU disposal, ring transform alignment (Left/Right dorsal hands), PBR metal preset application preserving gemstones.
- `src/ui/`: explicit-start privacy check, camera start/stop disposal, target finger switching, fallback 3D viewer activation on camera denial/insecure context, and metal/lighting preset switching.

## Mobile & Real-Device QA Checklist (Manual)

Mobile browsers require **HTTPS** (except `localhost`) for `navigator.mediaDevices.getUserMedia`.
To test on a phone over your local network, run `npm run dev:host` behind an HTTPS reverse proxy or secure tunnel.

### Target Browser & Device Matrix

| Platform              | Browser       | Status            | Notes                                                         |
| --------------------- | ------------- | ----------------- | ------------------------------------------------------------- |
| iOS (iPhone)          | Safari        | Pending manual QA | Verify `playsInline` + `muted` autoplay & rear camera default |
| Android (mid-range)   | Chrome        | Pending manual QA | Verify 24–30 FPS target, GPU/CPU delegate, thermal stability  |
| Desktop macOS/Windows | Chrome / Edge | Pending manual QA | Verify webcam permission flow, smoothing, metal presets       |
| Desktop macOS         | Safari        | Pending manual QA | Verify WebGL `PMREMGenerator` reflections & MediaPipe WASM    |

### Release 1 Manual Verification Steps

- [ ] **No premature camera prompt:** Opening the page does not request camera access until clicking **Start Camera**.
- [ ] **Start & stop cleanup:** Clicking **Stop Camera** turns off the hardware camera indicator immediately.
- [ ] **Ring placement & rotation:** Ring stays aligned on the selected finger (`ring`, `index`, `middle`, `pinky`) during tilt, twist, and translation for both left and right hands.
- [ ] **Jitter vs lag:** Toggle **Smooth Motion** on/off to confirm reduced jitter when holding still without excessive lag when moving.
- [ ] **Brief occlusion recovery:** Passing another finger briefly in front of the target finger holds smoothly across short drops (`<= 220 ms`) and recovers cleanly.
- [ ] **Permission denied / insecure HTTP fallback:** Denying permission or opening on plain HTTP displays the interactive 3D turntable fallback viewer (and static SVG fallback if WebGL is disabled).
- [ ] **Network verification:** Inspect DevTools Network tab to verify zero video frames or hand images are transmitted to any backend.

## Known MVP Limitations

1. **No finger occlusion pass:** The rear half of the ring band is not masked behind the finger yet; addressed in Release 2 experiments.
2. **Monocular scale estimate:** Ring diameter is estimated from palm width (`index MCP -> pinky MCP`) plus manual **Band fit scale** calibration (`0.75×`–`1.35×`); do not make physical ring-size measurement claims.
3. **External MediaPipe CDN default:** By default, WASM and `hand_landmarker.task` load from official Google/jsDelivr CDNs unless `VITE_MEDIAPIPE_WASM_PATH` and `VITE_HAND_LANDMARKER_MODEL_PATH` are configured for self-hosting.

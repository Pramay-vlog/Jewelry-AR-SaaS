import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  applyMetalPresetToRing,
  enhanceJewelryMaterials,
  type LightingPresetId,
  type MetalPresetId,
} from './presets';
import { disposeObject3D } from './ringLoader';
import { createStudioSceneHandles } from './sceneEnvironment';
import { updateWatchHands } from './watchAnimation';

export type ViewerPoiId = 'hero' | 'crown' | 'profile';

export interface ViewerPoiPreset {
  id: ViewerPoiId;
  label: string;
  position: [number, number, number];
  target: [number, number, number];
}

export const VIEWER_POI_PRESETS: readonly ViewerPoiPreset[] = [
  { id: 'hero', label: 'Hero Angle', position: [0, 0.72, 2.25], target: [0, 0, 0] },
  { id: 'crown', label: 'Detail Close-Up', position: [0, 0.22, 1.48], target: [0, 0, 0.14] },
  { id: 'profile', label: 'Side Profile', position: [1.92, 0.34, 0.68], target: [0, 0, 0] },
];

export interface FallbackViewerController {
  getRenderer: () => THREE.WebGLRenderer;
  setRingObject: (ringObject: THREE.Group) => void;
  setMetalPreset: (presetId: MetalPresetId) => void;
  setLightingPreset: (presetId: LightingPresetId) => void;
  setAutoRotate: (enabled: boolean) => void;
  setPanEnabled: (enabled: boolean) => void;
  setPointOfInterest: (poiId: ViewerPoiId) => void;
  zoomBy: (factor: number) => void;
  resetView: () => void;
  resize: (width: number, height: number) => void;
  dispose: () => void;
}

export function createFallbackViewerController(
  canvas: HTMLCanvasElement,
  initialAutoRotate = true,
): FallbackViewerController {
  const { renderer, scene, applyLighting, disposeEnvironment } = createStudioSceneHandles(canvas);

  const initialWidth = Math.max(1, canvas.clientWidth);
  const initialHeight = Math.max(1, canvas.clientHeight);
  const camera = new THREE.PerspectiveCamera(38, initialWidth / initialHeight, 0.1, 20);
  camera.position.set(0, 0.72, 2.25);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.enablePan = false;
  controls.minDistance = 1.25;
  controls.maxDistance = 4.0;
  controls.autoRotate = initialAutoRotate;
  controls.autoRotateSpeed = 1.8;
  controls.target.set(0, 0, 0);
  controls.saveState();
  controls.update();

  const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
  renderer.setPixelRatio(dpr);
  renderer.setSize(initialWidth, initialHeight, false);

  let activeRing: THREE.Group | null = null;
  let currentMetalPreset: MetalPresetId = 'yellow-gold';
  let disposed = false;
  let rafId: number | null = null;
  let lastFrameTimeMs = performance.now();

  const tick = (nowMs: number) => {
    if (disposed) {
      return;
    }
    const deltaSeconds = Math.min((nowMs - lastFrameTimeMs) / 1000, 0.1);
    lastFrameTimeMs = nowMs;
    if (activeRing) {
      updateWatchHands(activeRing);
    }
    controls.update(deltaSeconds);
    renderer.render(scene, camera);
    rafId = window.requestAnimationFrame(tick);
  };

  rafId = window.requestAnimationFrame(tick);

  return {
    getRenderer() {
      return renderer;
    },

    setRingObject(ringObject: THREE.Group) {
      if (disposed) {
        disposeObject3D(ringObject);
        return;
      }
      if (activeRing) {
        scene.remove(activeRing);
        disposeObject3D(activeRing);
      }
      activeRing = ringObject;
      // Tilt slightly forward so the solitaire setting is immediately showcased.
      activeRing.rotation.set(0.32, 0.35, 0);
      enhanceJewelryMaterials(activeRing);
      applyMetalPresetToRing(activeRing, currentMetalPreset);
      updateWatchHands(activeRing);
      scene.add(activeRing);
      renderer.render(scene, camera);
    },

    setMetalPreset(presetId: MetalPresetId) {
      currentMetalPreset = presetId;
      if (disposed || !activeRing) {
        return;
      }
      applyMetalPresetToRing(activeRing, presetId);
      renderer.render(scene, camera);
    },

    setLightingPreset(presetId: LightingPresetId) {
      if (disposed) {
        return;
      }
      applyLighting(presetId);
      renderer.render(scene, camera);
    },

    setAutoRotate(enabled: boolean) {
      controls.autoRotate = enabled;
    },

    setPanEnabled(enabled: boolean) {
      controls.enablePan = enabled;
    },

    setPointOfInterest(poiId: ViewerPoiId) {
      if (disposed) {
        return;
      }
      const preset = VIEWER_POI_PRESETS.find((item) => item.id === poiId) ?? VIEWER_POI_PRESETS[0];
      if (!preset) {
        return;
      }
      camera.position.set(preset.position[0], preset.position[1], preset.position[2]);
      controls.target.set(preset.target[0], preset.target[1], preset.target[2]);
      controls.update();
      renderer.render(scene, camera);
    },

    zoomBy(factor: number) {
      if (disposed || factor <= 0) {
        return;
      }
      const offset = camera.position.clone().sub(controls.target);
      const currentDistance = offset.length();
      const targetDistance = Math.min(
        controls.maxDistance,
        Math.max(controls.minDistance, currentDistance * factor),
      );
      if (currentDistance > 1e-6) {
        offset.multiplyScalar(targetDistance / currentDistance);
        camera.position.copy(controls.target).add(offset);
        controls.update();
        renderer.render(scene, camera);
      }
    },

    resetView() {
      controls.reset();
      renderer.render(scene, camera);
    },

    resize(width: number, height: number) {
      if (disposed) {
        return;
      }
      const safeWidth = Math.max(1, Math.round(width));
      const safeHeight = Math.max(1, Math.round(height));
      const nextDpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
      renderer.setPixelRatio(nextDpr);
      renderer.setSize(safeWidth, safeHeight, false);
      camera.aspect = safeWidth / safeHeight;
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
    },

    dispose() {
      if (disposed) {
        return;
      }
      disposed = true;
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      controls.dispose();
      if (activeRing) {
        scene.remove(activeRing);
        disposeObject3D(activeRing);
        activeRing = null;
      }
      disposeEnvironment();
    },
  };
}

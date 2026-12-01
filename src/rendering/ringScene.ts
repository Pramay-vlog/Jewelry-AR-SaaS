import * as THREE from 'three';
import type { OcclusionProfile, PlacementAnchor, RingAnchor } from '../tracking';
import { syncGroupDepthOccluder } from './occlusion';
import {
  applyMetalPresetToRing,
  enhanceJewelryMaterials,
  type LightingPresetId,
  type MetalPresetId,
} from './presets';
import { disposeObject3D } from './ringLoader';
import { computePlacementTransform, computeRingTransformFromAnchor } from './ringPlacement';
import { createStudioSceneHandles } from './sceneEnvironment';
import type { RingPlacementConfig, ViewportMetrics } from './types';
import { updateWatchHands } from './watchAnimation';

export interface RingSceneController {
  getRenderer: () => THREE.WebGLRenderer;
  setRingObject: (ringObject: THREE.Group) => void;
  setSlotObject: (slotId: string, object: THREE.Group, metalPreset?: MetalPresetId) => void;
  retainOnlySlots: (activeSlotIds: readonly string[]) => void;
  setMetalPreset: (presetId: MetalPresetId) => void;
  setSlotMetalPreset: (slotId: string, presetId: MetalPresetId) => void;
  setLightingPreset: (presetId: LightingPresetId) => void;
  setOcclusionEnabled: (enabled: boolean) => void;
  resize: (width: number, height: number) => void;
  updateAnchor: (
    anchor: RingAnchor | null,
    viewport: ViewportMetrics,
    config?: Partial<RingPlacementConfig>,
  ) => void;
  updateAnchors: (
    anchors: readonly PlacementAnchor[],
    viewport: ViewportMetrics,
    configBySlot?: ReadonlyMap<string, Partial<RingPlacementConfig>>,
  ) => void;
  dispose: () => void;
}

export function createRingSceneController(canvas: HTMLCanvasElement): RingSceneController {
  const { renderer, scene, applyLighting, disposeEnvironment } = createStudioSceneHandles(canvas);

  const initialWidth = Math.max(1, canvas.clientWidth);
  const initialHeight = Math.max(1, canvas.clientHeight);
  const camera = new THREE.OrthographicCamera(
    -initialWidth * 0.5,
    initialWidth * 0.5,
    initialHeight * 0.5,
    -initialHeight * 0.5,
    -2000,
    2000,
  );
  camera.position.set(0, 0, 800);
  camera.lookAt(0, 0, 0);

  let currentWidth = initialWidth;
  let currentHeight = initialHeight;
  const slotObjects = new Map<string, THREE.Group>();
  const slotMetals = new Map<string, MetalPresetId>();
  const slotOcclusionProfiles = new Map<string, OcclusionProfile>();
  let defaultMetalPreset: MetalPresetId = 'yellow-gold';
  let occlusionEnabled = true;
  let disposed = false;

  const applySize = (width: number, height: number) => {
    const safeWidth = Math.max(1, Math.round(width));
    const safeHeight = Math.max(1, Math.round(height));
    if (safeWidth === currentWidth && safeHeight === currentHeight) {
      return;
    }

    currentWidth = safeWidth;
    currentHeight = safeHeight;
    const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
    renderer.setPixelRatio(dpr);
    renderer.setSize(safeWidth, safeHeight, false);

    camera.left = -safeWidth * 0.5;
    camera.right = safeWidth * 0.5;
    camera.top = safeHeight * 0.5;
    camera.bottom = -safeHeight * 0.5;
    camera.updateProjectionMatrix();
  };

  const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
  renderer.setPixelRatio(dpr);
  renderer.setSize(initialWidth, initialHeight, false);

  const setSlotObjectImpl = (slotId: string, object: THREE.Group, metalPreset?: MetalPresetId) => {
    if (disposed) {
      disposeObject3D(object);
      return;
    }
    const existing = slotObjects.get(slotId);
    if (existing) {
      scene.remove(existing);
      disposeObject3D(existing);
    }
    const chosenMetal = metalPreset ?? slotMetals.get(slotId) ?? defaultMetalPreset;
    slotMetals.set(slotId, chosenMetal);
    enhanceJewelryMaterials(object);
    applyMetalPresetToRing(object, chosenMetal);
    updateWatchHands(object);
    const profile = slotOcclusionProfiles.get(slotId) ?? 'none';
    syncGroupDepthOccluder(object, profile, occlusionEnabled);
    object.visible = false;
    slotObjects.set(slotId, object);
    scene.add(object);
    renderer.render(scene, camera);
  };

  return {
    getRenderer() {
      return renderer;
    },

    setRingObject(ringObject: THREE.Group) {
      setSlotObjectImpl('primary', ringObject);
    },

    setSlotObject(slotId: string, object: THREE.Group, metalPreset?: MetalPresetId) {
      setSlotObjectImpl(slotId, object, metalPreset);
    },

    retainOnlySlots(activeSlotIds: readonly string[]) {
      if (disposed) {
        return;
      }
      const keep = new Set(activeSlotIds);
      for (const [slotId, group] of slotObjects.entries()) {
        if (!keep.has(slotId)) {
          scene.remove(group);
          disposeObject3D(group);
          slotObjects.delete(slotId);
          slotMetals.delete(slotId);
          slotOcclusionProfiles.delete(slotId);
        }
      }
      renderer.render(scene, camera);
    },

    setMetalPreset(presetId: MetalPresetId) {
      defaultMetalPreset = presetId;
      if (disposed) {
        return;
      }
      for (const [slotId, group] of slotObjects.entries()) {
        if (
          slotId === 'primary' ||
          slotId === 'left-ear' ||
          slotId === 'right-ear' ||
          slotId.startsWith('ring-')
        ) {
          slotMetals.set(slotId, presetId);
          applyMetalPresetToRing(group, presetId);
        }
      }
      renderer.render(scene, camera);
    },

    setSlotMetalPreset(slotId: string, presetId: MetalPresetId) {
      slotMetals.set(slotId, presetId);
      if (disposed) {
        return;
      }
      const group = slotObjects.get(slotId);
      if (group) {
        applyMetalPresetToRing(group, presetId);
        renderer.render(scene, camera);
      }
    },

    setLightingPreset(presetId: LightingPresetId) {
      if (disposed) {
        return;
      }
      applyLighting(presetId);
      renderer.render(scene, camera);
    },

    setOcclusionEnabled(enabled: boolean) {
      occlusionEnabled = enabled;
      if (disposed) {
        return;
      }
      for (const [slotId, group] of slotObjects.entries()) {
        const profile = slotOcclusionProfiles.get(slotId) ?? 'none';
        syncGroupDepthOccluder(group, profile, occlusionEnabled);
      }
      renderer.render(scene, camera);
    },

    resize(width: number, height: number) {
      if (disposed) {
        return;
      }
      applySize(width, height);
      renderer.render(scene, camera);
    },

    updateAnchor(
      anchor: RingAnchor | null,
      viewport: ViewportMetrics,
      config?: Partial<RingPlacementConfig>,
    ) {
      if (disposed) {
        return;
      }
      applySize(viewport.canvasWidth, viewport.canvasHeight);

      const primary = slotObjects.get('primary');
      if (!primary) {
        renderer.clear();
        return;
      }

      if (!anchor) {
        if (primary.visible) {
          primary.visible = false;
          renderer.render(scene, camera);
        } else {
          renderer.clear();
        }
        return;
      }

      const transform = computeRingTransformFromAnchor(anchor, viewport, config);
      if (!transform) {
        primary.visible = false;
        renderer.render(scene, camera);
        return;
      }

      slotOcclusionProfiles.set('primary', 'ring');
      syncGroupDepthOccluder(primary, 'ring', occlusionEnabled);

      primary.visible = true;
      primary.position.set(transform.position.x, transform.position.y, transform.position.z);
      primary.quaternion.set(
        transform.quaternion[0],
        transform.quaternion[1],
        transform.quaternion[2],
        transform.quaternion[3],
      );
      primary.scale.setScalar(transform.uniformScale);
      renderer.render(scene, camera);
    },

    updateAnchors(
      anchors: readonly PlacementAnchor[],
      viewport: ViewportMetrics,
      configBySlot?: ReadonlyMap<string, Partial<RingPlacementConfig>>,
    ) {
      if (disposed) {
        return;
      }
      applySize(viewport.canvasWidth, viewport.canvasHeight);

      if (slotObjects.size === 0) {
        renderer.clear();
        return;
      }

      const anchorMap = new Map<string, PlacementAnchor>();
      for (const anchor of anchors) {
        anchorMap.set(anchor.slotId, anchor);
      }

      const now = new Date();
      for (const [slotId, group] of slotObjects.entries()) {
        const anchor = anchorMap.get(slotId);
        if (!anchor || !anchor.visible) {
          group.visible = false;
          continue;
        }
        const slotConfig = configBySlot?.get(slotId);
        const transform = computePlacementTransform(anchor, viewport, slotConfig);
        if (!transform) {
          group.visible = false;
          continue;
        }
        const profile = anchor.occlusionProfile ?? 'none';
        slotOcclusionProfiles.set(slotId, profile);
        syncGroupDepthOccluder(group, profile, occlusionEnabled);
        updateWatchHands(group, now);
        group.visible = true;
        group.position.set(transform.position.x, transform.position.y, transform.position.z);
        group.quaternion.set(
          transform.quaternion[0],
          transform.quaternion[1],
          transform.quaternion[2],
          transform.quaternion[3],
        );
        group.scale.setScalar(transform.uniformScale);
      }

      renderer.render(scene, camera);
    },

    dispose() {
      if (disposed) {
        return;
      }
      disposed = true;
      for (const group of slotObjects.values()) {
        scene.remove(group);
        disposeObject3D(group);
      }
      slotObjects.clear();
      slotMetals.clear();
      slotOcclusionProfiles.clear();
      disposeEnvironment();
    },
  };
}

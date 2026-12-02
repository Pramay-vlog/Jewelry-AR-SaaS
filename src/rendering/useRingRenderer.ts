import { useEffect, useMemo, useRef, useState } from 'react';
import type { CameraFacingMode, CameraStatus } from '../camera';
import type { HandTrackingFrame, JewelryTrackingFrame } from '../tracking';
import type { LightingPresetId, MetalPresetId } from './presets';
import {
  createFallbackRingGroup,
  disposeObject3D,
  loadRingAsset,
  SAMPLE_RING_ASSET,
} from './ringLoader';
import { createRingSceneController, type RingSceneController } from './ringScene';
import type { RendererStatus, RingAssetSpec, RingModelStatus, RingPlacementConfig } from './types';
import { checkWebGLSupport } from './webglSupport';

export interface JewelrySlotAsset {
  slotId: string;
  modelUrl: string;
  metalPreset?: MetalPresetId;
  scaleMultiplier: number;
  axialOffsetRatio: number;
  anchorOffset?: { x: number; y: number; z: number };
}

export interface UseRingRendererOptions {
  cameraStatus: CameraStatus;
  facingMode: CameraFacingMode;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  renderCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  latestFrame: HandTrackingFrame | null;
  asset?: RingAssetSpec;
  fitScale?: number;
  axialOffsetOverride?: number;
  anchorOffsetOverride?: { x: number; y: number; z: number };
  metalPreset?: MetalPresetId;
  lightingPreset?: LightingPresetId;
}

export interface UseRingRendererResult {
  rendererStatus: RendererStatus;
  modelStatus: RingModelStatus;
  rendererError: string | null;
  modelError: string | null;
}

function measureRenderCanvas(canvas: HTMLCanvasElement): { width: number; height: number } {
  const rect = canvas.getBoundingClientRect();
  return {
    width: canvas.clientWidth || Math.round(rect.width) || canvas.width,
    height: canvas.clientHeight || Math.round(rect.height) || canvas.height,
  };
}

/** Subscribes to canvas/media resize and metadata changes so mobile viewport shifts re-project cleanly. */
function subscribeStageLayoutSync(params: {
  canvas: HTMLCanvasElement;
  controller: RingSceneController;
  video?: HTMLVideoElement | null;
  photo?: HTMLImageElement | null;
  onLayoutChange: () => void;
}): () => void {
  const { canvas, controller, video, photo, onLayoutChange } = params;

  const handleResize = () => {
    const { width, height } = measureRenderCanvas(canvas);
    if (width > 0 && height > 0) {
      controller.resize(width, height);
    }
    onLayoutChange();
  };

  const resizeObserver =
    typeof ResizeObserver !== 'undefined' ? new ResizeObserver(handleResize) : null;
  resizeObserver?.observe(canvas);

  video?.addEventListener('loadedmetadata', onLayoutChange);
  video?.addEventListener('resize', onLayoutChange);
  photo?.addEventListener('load', onLayoutChange);
  if (typeof window !== 'undefined') {
    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleResize);
  }

  return () => {
    resizeObserver?.disconnect();
    video?.removeEventListener('loadedmetadata', onLayoutChange);
    video?.removeEventListener('resize', onLayoutChange);
    photo?.removeEventListener('load', onLayoutChange);
    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleResize);
    }
  };
}

export function useRingRenderer({
  cameraStatus,
  facingMode,
  videoRef,
  renderCanvasRef,
  latestFrame,
  asset = SAMPLE_RING_ASSET,
  fitScale = 1.0,
  axialOffsetOverride,
  anchorOffsetOverride,
  metalPreset = 'yellow-gold',
  lightingPreset = 'studio',
}: UseRingRendererOptions): UseRingRendererResult {
  const [rendererStatus, setRendererStatus] = useState<RendererStatus>('idle');
  const [modelStatus, setModelStatus] = useState<RingModelStatus>('idle');
  const [rendererError, setRendererError] = useState<string | null>(null);
  const [modelError, setModelError] = useState<string | null>(null);
  const [layoutRevision, setLayoutRevision] = useState(0);

  const controllerRef = useRef<RingSceneController | null>(null);
  const metalPresetRef = useRef(metalPreset);
  const lightingPresetRef = useRef(lightingPreset);

  useEffect(() => {
    metalPresetRef.current = metalPreset;
    controllerRef.current?.setMetalPreset(metalPreset);
  }, [metalPreset]);

  useEffect(() => {
    lightingPresetRef.current = lightingPreset;
    controllerRef.current?.setLightingPreset(lightingPreset);
  }, [lightingPreset]);

  useEffect(() => {
    const canvas = renderCanvasRef.current;

    if (cameraStatus !== 'active' || !canvas) {
      controllerRef.current?.dispose();
      controllerRef.current = null;
      setRendererStatus('idle');
      setModelStatus('idle');
      setRendererError(null);
      setModelError(null);
      return;
    }

    const webgl = checkWebGLSupport();
    if (!webgl.supported) {
      setRendererStatus('unsupported');
      setRendererError(webgl.reason);
      setModelStatus('idle');
      return;
    }

    let cancelled = false;
    let controller: RingSceneController;

    try {
      controller = createRingSceneController(canvas);
      controller.setMetalPreset(metalPresetRef.current);
      controller.setLightingPreset(lightingPresetRef.current);
      controller.setOcclusionEnabled(true);
      controllerRef.current = controller;
      setRendererStatus('ready');
      setRendererError(null);
    } catch (err) {
      setRendererStatus('error');
      setRendererError(
        err instanceof Error ? err.message : 'Failed to initialize Three.js WebGL renderer.',
      );
      return;
    }

    setModelStatus('loading');
    setModelError(null);

    void loadRingAsset(asset.modelUrl, { renderer: controller.getRenderer() })
      .then((ringGroup) => {
        if (cancelled) {
          disposeObject3D(ringGroup);
          return;
        }
        controller.setRingObject(ringGroup);
        setModelStatus('ready');
      })
      .catch((err: unknown) => {
        if (cancelled) {
          return;
        }
        controller.setRingObject(createFallbackRingGroup());
        setModelStatus('fallback');
        setModelError(
          err instanceof Error
            ? `GLB load failed (${err.message}); using built-in 3D fallback ring.`
            : 'GLB load failed; using built-in 3D fallback ring.',
        );
      });

    const unsubscribeLayout = subscribeStageLayoutSync({
      canvas,
      controller,
      video: videoRef.current,
      onLayoutChange: () => {
        setLayoutRevision((prev) => prev + 1);
      },
    });

    return () => {
      cancelled = true;
      unsubscribeLayout();
      controller.dispose();
      if (controllerRef.current === controller) {
        controllerRef.current = null;
      }
    };
  }, [asset.modelUrl, cameraStatus, renderCanvasRef, videoRef]);

  useEffect(() => {
    const controller = controllerRef.current;
    const canvas = renderCanvasRef.current;
    const video = videoRef.current;

    if (!controller || !canvas || !video || cameraStatus !== 'active') {
      return;
    }

    const { width: canvasWidth, height: canvasHeight } = measureRenderCanvas(canvas);
    const videoWidth = video.videoWidth || canvasWidth;
    const videoHeight = video.videoHeight || canvasHeight;

    controller.updateAnchor(
      latestFrame?.anchor ?? null,
      {
        videoWidth,
        videoHeight,
        canvasWidth,
        canvasHeight,
        mirrored: facingMode === 'user',
      },
      {
        scaleMultiplier: asset.scaleMultiplier,
        axialOffsetRatio: axialOffsetOverride ?? asset.axialOffsetRatio,
        anchorOffset: anchorOffsetOverride,
        fitScale,
      },
    );
  }, [
    anchorOffsetOverride,
    asset.axialOffsetRatio,
    asset.scaleMultiplier,
    axialOffsetOverride,
    cameraStatus,
    facingMode,
    fitScale,
    latestFrame,
    layoutRevision,
    modelStatus,
    renderCanvasRef,
    videoRef,
  ]);

  return {
    rendererStatus,
    modelStatus,
    rendererError,
    modelError,
  };
}

export interface UseJewelryRendererOptions {
  cameraStatus: CameraStatus;
  sourceActive?: boolean;
  facingMode: CameraFacingMode;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  photoElementRef?: React.RefObject<HTMLImageElement | null>;
  renderCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  latestFrame: JewelryTrackingFrame | null;
  slots: readonly JewelrySlotAsset[];
  fitScale?: number;
  metalPreset?: MetalPresetId;
  lightingPreset?: LightingPresetId;
  occlusionEnabled?: boolean;
}

export function useJewelryRenderer({
  cameraStatus,
  sourceActive,
  facingMode,
  videoRef,
  photoElementRef,
  renderCanvasRef,
  latestFrame,
  slots,
  fitScale = 1.0,
  metalPreset = 'yellow-gold',
  lightingPreset = 'studio',
  occlusionEnabled = true,
}: UseJewelryRendererOptions): UseRingRendererResult {
  const isStageActive = sourceActive ?? cameraStatus === 'active';
  const [rendererStatus, setRendererStatus] = useState<RendererStatus>('idle');
  const [modelStatus, setModelStatus] = useState<RingModelStatus>('idle');
  const [rendererError, setRendererError] = useState<string | null>(null);
  const [modelError, setModelError] = useState<string | null>(null);
  const [layoutRevision, setLayoutRevision] = useState(0);

  const controllerRef = useRef<RingSceneController | null>(null);
  const metalPresetRef = useRef(metalPreset);
  const lightingPresetRef = useRef(lightingPreset);
  const occlusionEnabledRef = useRef(occlusionEnabled);

  const slotsKey = useMemo(
    () => slots.map((s) => `${s.slotId}:${s.modelUrl}:${s.metalPreset ?? ''}`).join('|'),
    [slots],
  );

  useEffect(() => {
    metalPresetRef.current = metalPreset;
    controllerRef.current?.setMetalPreset(metalPreset);
  }, [metalPreset]);

  useEffect(() => {
    lightingPresetRef.current = lightingPreset;
    controllerRef.current?.setLightingPreset(lightingPreset);
  }, [lightingPreset]);

  useEffect(() => {
    occlusionEnabledRef.current = occlusionEnabled;
    controllerRef.current?.setOcclusionEnabled(occlusionEnabled);
  }, [occlusionEnabled]);

  useEffect(() => {
    const canvas = renderCanvasRef.current;

    if (!isStageActive || !canvas) {
      controllerRef.current?.dispose();
      controllerRef.current = null;
      setRendererStatus('idle');
      setModelStatus('idle');
      setRendererError(null);
      setModelError(null);
      return;
    }

    const webgl = checkWebGLSupport();
    if (!webgl.supported) {
      setRendererStatus('unsupported');
      setRendererError(webgl.reason);
      setModelStatus('idle');
      return;
    }

    let controller: RingSceneController;

    try {
      controller = createRingSceneController(canvas);
      controller.setMetalPreset(metalPresetRef.current);
      controller.setLightingPreset(lightingPresetRef.current);
      controller.setOcclusionEnabled(occlusionEnabledRef.current);
      controllerRef.current = controller;
      setRendererStatus('ready');
      setRendererError(null);
    } catch (err) {
      setRendererStatus('error');
      setRendererError(
        err instanceof Error ? err.message : 'Failed to initialize Three.js WebGL renderer.',
      );
      return;
    }

    const unsubscribeLayout = subscribeStageLayoutSync({
      canvas,
      controller,
      video: videoRef.current,
      photo: photoElementRef?.current,
      onLayoutChange: () => {
        setLayoutRevision((prev) => prev + 1);
      },
    });

    return () => {
      unsubscribeLayout();
      controller.dispose();
      if (controllerRef.current === controller) {
        controllerRef.current = null;
      }
    };
  }, [isStageActive, photoElementRef, renderCanvasRef, videoRef]);

  useEffect(() => {
    const controller = controllerRef.current;
    if (!controller || !isStageActive) {
      return;
    }

    let cancelled = false;
    controller.retainOnlySlots(slots.map((s) => s.slotId));
    setModelStatus('loading');
    setModelError(null);

    void Promise.all(
      slots.map(async (slot) => {
        try {
          const group = await loadRingAsset(slot.modelUrl, {
            renderer: controller.getRenderer(),
          });
          if (cancelled) {
            disposeObject3D(group);
            return false;
          }
          controller.setSlotObject(slot.slotId, group, slot.metalPreset);
          return true;
        } catch {
          if (cancelled) {
            return false;
          }
          controller.setSlotObject(slot.slotId, createFallbackRingGroup(), slot.metalPreset);
          return false;
        }
      }),
    ).then((results) => {
      if (cancelled) {
        return;
      }
      const anyFailed = results.some((ok) => !ok);
      setModelStatus(anyFailed ? 'fallback' : 'ready');
      if (anyFailed) {
        setModelError('One or more GLB assets fell back to built-in 3D geometry.');
      }
    });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isStageActive, slotsKey]);

  useEffect(() => {
    const controller = controllerRef.current;
    const canvas = renderCanvasRef.current;
    const video = videoRef.current;
    const photo = photoElementRef?.current;

    if (!controller || !canvas || !isStageActive) {
      return;
    }

    const { width: canvasWidth, height: canvasHeight } = measureRenderCanvas(canvas);
    const videoWidth =
      sourceActive && photo && photo.naturalWidth > 0
        ? photo.naturalWidth
        : (video?.videoWidth ?? 0) || canvasWidth;
    const videoHeight =
      sourceActive && photo && photo.naturalHeight > 0
        ? photo.naturalHeight
        : (video?.videoHeight ?? 0) || canvasHeight;

    const configBySlot = new Map<string, Partial<RingPlacementConfig>>();
    for (const slot of slots) {
      configBySlot.set(slot.slotId, {
        scaleMultiplier: slot.scaleMultiplier,
        axialOffsetRatio: slot.axialOffsetRatio,
        anchorOffset: slot.anchorOffset,
        fitScale,
      });
    }

    controller.updateAnchors(
      latestFrame?.anchors ?? [],
      {
        videoWidth,
        videoHeight,
        canvasWidth,
        canvasHeight,
        mirrored: !(sourceActive && photo) && facingMode === 'user',
      },
      configBySlot,
    );
  }, [
    facingMode,
    fitScale,
    isStageActive,
    latestFrame,
    layoutRevision,
    modelStatus,
    photoElementRef,
    renderCanvasRef,
    slots,
    sourceActive,
    videoRef,
  ]);

  return {
    rendererStatus,
    modelStatus,
    rendererError,
    modelError,
  };
}

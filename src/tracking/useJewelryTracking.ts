import { useCallback, useEffect, useRef, useState } from 'react';
import type { CompanionAssetSpec, JewelryCategory } from '../assets';
import type { CameraFacingMode, CameraStatus } from '../camera';
import { drawJewelryDebugOverlay } from './debugOverlay';
import { computeEarringAnchors } from './earringAnchor';
import {
  computeFingerAnchor,
  computeMultiFingerAnchors,
  EXPECTED_LANDMARK_COUNT,
  FINGER_RELATIVE_WIDTH_SCALE,
  resolveAnatomicalHandedness,
} from './fingerAnchor';
import {
  createMultiTrackerHandle,
  type MultiTrackerHandle,
  type TrackerDetectionResult,
} from './multiTrackerService';
import { computeNecklaceAnchors } from './necklaceAnchor';
import { DEFAULT_TRACKING_GRACE_MS, MultiAnchorSmoother } from './oneEuroFilter';
import {
  buildSampleModelDetection,
  type SampleStudioModel,
  type TryOnInputMode,
} from './sampleModels';
import type {
  FingerId,
  JewelryTrackingFrame,
  PlacementAnchor,
  RingAnchor,
  TrackerKind,
  TrackingErrorInfo,
  TrackingStatus,
} from './types';
import {
  buildBraceletStackSlots,
  computeWristPlacementAnchors,
  WRIST_TO_PALM_SCALE_FACTOR,
} from './wristAnchor';

export const RING_TO_PALM_SCALE_FACTOR = 0.255;

export function getTrackerKindForCategory(category: JewelryCategory): TrackerKind {
  if (category === 'earring') {
    return 'face';
  }
  if (category === 'necklace') {
    return 'pose';
  }
  return 'hand';
}

export interface ExtractFrameConfig {
  category: JewelryCategory;
  targetFinger: FingerId;
  multiFingerMode?: boolean;
  activeFingers?: readonly FingerId[];
  braceletStackCount: number;
  companionAssets: readonly CompanionAssetSpec[];
  videoAspectRatio?: number;
  unmirroredVideo?: boolean;
}

function ringAnchorToPlacement(
  ringAnchor: RingAnchor,
  slotId = 'primary',
  fingerScale = 1,
): PlacementAnchor {
  return {
    slotId,
    visible: true,
    position: ringAnchor.position,
    basis: ringAnchor.basis,
    scaleReference: ringAnchor.palmWidth,
    scaleFactor: RING_TO_PALM_SCALE_FACTOR * fingerScale,
    occlusionProfile: 'ring',
    label: ringAnchor.finger,
  };
}

export function extractJewelryFrame(
  detection: TrackerDetectionResult,
  timestampMs: number,
  config: ExtractFrameConfig,
): JewelryTrackingFrame | null {
  if (detection.kind === 'face') {
    const faceLandmarks = detection.result.faceLandmarks[0];
    if (!faceLandmarks) {
      return null;
    }
    const anchors = computeEarringAnchors(faceLandmarks, {
      videoAspectRatio: config.videoAspectRatio,
    });
    if (anchors.length === 0) {
      return null;
    }
    return {
      timestampMs,
      trackerKind: 'face',
      handedness: 'Unknown',
      landmarks: faceLandmarks,
      anchors,
      ringAnchor: null,
    };
  }

  if (detection.kind === 'pose') {
    const poseLandmarks = detection.result.landmarks[0];
    if (!poseLandmarks) {
      return null;
    }
    const anchors = computeNecklaceAnchors(poseLandmarks, {
      videoAspectRatio: config.videoAspectRatio,
    });
    if (anchors.length === 0) {
      return null;
    }
    return {
      timestampMs,
      trackerKind: 'pose',
      handedness: 'Unknown',
      landmarks: poseLandmarks,
      anchors,
      ringAnchor: null,
    };
  }

  const handLandmarks = detection.result.landmarks[0];
  if (!handLandmarks || handLandmarks.length < EXPECTED_LANDMARK_COUNT) {
    return null;
  }

  const handednessCategory = detection.result.handedness[0]?.[0];
  const handedness = resolveAnatomicalHandedness(
    handednessCategory?.categoryName,
    config.unmirroredVideo ?? true,
  );

  if (config.category === 'ring') {
    if (config.multiFingerMode && config.activeFingers && config.activeFingers.length > 0) {
      const ringAnchors = computeMultiFingerAnchors(handLandmarks, config.activeFingers, {
        handedness,
        videoAspectRatio: config.videoAspectRatio,
      });
      if (ringAnchors.length === 0) {
        return null;
      }
      return {
        timestampMs,
        trackerKind: 'hand',
        handedness,
        landmarks: handLandmarks,
        anchors: ringAnchors.map((anchor) =>
          ringAnchorToPlacement(
            anchor,
            `ring-${anchor.finger}`,
            FINGER_RELATIVE_WIDTH_SCALE[anchor.finger],
          ),
        ),
        ringAnchor: ringAnchors[0] ?? null,
      };
    }

    const ringAnchor = computeFingerAnchor(handLandmarks, {
      finger: config.targetFinger,
      handedness,
      videoAspectRatio: config.videoAspectRatio,
    });
    if (!ringAnchor) {
      return null;
    }
    return {
      timestampMs,
      trackerKind: 'hand',
      handedness,
      landmarks: handLandmarks,
      anchors: [ringAnchorToPlacement(ringAnchor)],
      ringAnchor,
    };
  }

  if (config.category === 'bracelet') {
    const slots = buildBraceletStackSlots(config.braceletStackCount);
    const anchors = computeWristPlacementAnchors(handLandmarks, handedness, {
      slotOffsets: slots,
      scaleFactor: WRIST_TO_PALM_SCALE_FACTOR,
      videoAspectRatio: config.videoAspectRatio,
    });
    if (anchors.length === 0) {
      return null;
    }
    return {
      timestampMs,
      trackerKind: 'hand',
      handedness,
      landmarks: handLandmarks,
      anchors,
      ringAnchor: null,
    };
  }

  if (config.category === 'watch') {
    const anchors = computeWristPlacementAnchors(handLandmarks, handedness, {
      slotOffsets: [{ slotId: 'primary', axialOffset: 0, scaleMultiplier: 1.0 }],
      scaleFactor: WRIST_TO_PALM_SCALE_FACTOR,
      videoAspectRatio: config.videoAspectRatio,
    });
    if (anchors.length === 0) {
      return null;
    }
    return {
      timestampMs,
      trackerKind: 'hand',
      handedness,
      landmarks: handLandmarks,
      anchors,
      ringAnchor: null,
    };
  }

  // watch-set: primary watch + companion stacked jewelry pieces
  const setSlots = [
    { slotId: 'primary', axialOffset: 0, scaleMultiplier: 1.0 },
    ...config.companionAssets.map((companion, idx) => ({
      slotId: `companion-${String(idx)}`,
      axialOffset: companion.axialOffset,
      scaleMultiplier: companion.scale,
    })),
  ];
  const anchors = computeWristPlacementAnchors(handLandmarks, handedness, {
    slotOffsets: setSlots,
    scaleFactor: WRIST_TO_PALM_SCALE_FACTOR,
    videoAspectRatio: config.videoAspectRatio,
  });
  if (anchors.length === 0) {
    return null;
  }
  return {
    timestampMs,
    trackerKind: 'hand',
    handedness,
    landmarks: handLandmarks,
    anchors,
    ringAnchor: null,
  };
}

export interface UseJewelryTrackingOptions {
  cameraStatus: CameraStatus;
  facingMode: CameraFacingMode;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  inputMode?: TryOnInputMode;
  photoElementRef?: React.RefObject<HTMLImageElement | null>;
  photoSrc?: string | null;
  sampleModel?: SampleStudioModel | null;
  category: JewelryCategory;
  targetFinger: FingerId;
  multiFingerMode?: boolean;
  activeFingers?: readonly FingerId[];
  braceletStackCount: number;
  companionAssets: readonly CompanionAssetSpec[];
  showDebugOverlay: boolean;
  smoothingEnabled?: boolean;
  graceHoldMs?: number;
}

export interface UseJewelryTrackingResult {
  trackerKind: TrackerKind;
  trackingStatus: TrackingStatus;
  delegate: 'GPU' | 'CPU' | null;
  latestFrame: JewelryTrackingFrame | null;
  fps: number;
  loadProgress: number;
  error: TrackingErrorInfo | null;
  retryTracking: () => void;
}

interface PhotoInferenceParams {
  trackerKind: TrackerKind;
  img: HTMLImageElement;
  cacheKey: string;
  isCancelled: () => boolean;
  onHandleCreated: (handle: MultiTrackerHandle) => void;
  setDelegate: (delegate: 'GPU' | 'CPU') => void;
  setLoadProgress: (progress: number) => void;
  onCachedDetection: (key: string, detection: TrackerDetectionResult) => void;
  getCurrentConfig: () => {
    category: JewelryCategory;
    targetFinger: FingerId;
    multiFingerMode: boolean;
    activeFingers: readonly FingerId[] | undefined;
    braceletStackCount: number;
    companionAssets: readonly CompanionAssetSpec[];
    facingMode: CameraFacingMode;
    showDebugOverlay: boolean;
  };
  setLatestFrame: (frame: JewelryTrackingFrame | null) => void;
  setTrackingStatus: (status: TrackingStatus) => void;
  getOverlayCanvas: () => HTMLCanvasElement | null;
  clearOverlay: () => void;
  setError: (error: TrackingErrorInfo | null) => void;
}

async function runStaticPhotoInference(params: PhotoInferenceParams): Promise<void> {
  if (params.isCancelled() || !params.img.complete || params.img.naturalWidth <= 0) {
    return;
  }
  try {
    const created = await createMultiTrackerHandle(params.trackerKind);
    if (params.isCancelled()) {
      created.dispose();
      return;
    }
    params.onHandleCreated(created);
    params.setDelegate(created.delegate);
    params.setLoadProgress(75);

    const detection = created.detectImageFrame ? await created.detectImageFrame(params.img) : null;
    if (params.isCancelled()) {
      return;
    }
    if (detection) {
      params.onCachedDetection(params.cacheKey, detection);
    }

    const current = params.getCurrentConfig();
    const frame = detection
      ? extractJewelryFrame(detection, performance.now(), {
          category: current.category,
          targetFinger: current.targetFinger,
          multiFingerMode: current.multiFingerMode,
          activeFingers: current.activeFingers,
          braceletStackCount: current.braceletStackCount,
          companionAssets: current.companionAssets,
          videoAspectRatio: params.img.naturalHeight / Math.max(1, params.img.naturalWidth),
          unmirroredVideo: true,
        })
      : null;

    params.setLoadProgress(100);
    params.setLatestFrame(frame);
    params.setTrackingStatus(frame ? 'tracking' : 'lost');

    const overlayCanvas = params.getOverlayCanvas();
    if (overlayCanvas) {
      if (current.showDebugOverlay) {
        drawJewelryDebugOverlay(overlayCanvas, params.img, frame, current.facingMode, false);
      } else {
        params.clearOverlay();
      }
    }
  } catch (err: unknown) {
    if (params.isCancelled()) {
      return;
    }
    params.setLoadProgress(0);
    params.setError({
      title: 'Photo landmark error',
      message:
        err instanceof Error ? err.message : 'Failed to analyze landmarks on uploaded photo.',
    });
    params.setTrackingStatus('error');
  }
}

export function useJewelryTracking({
  cameraStatus,
  facingMode,
  videoRef,
  canvasRef,
  inputMode = 'camera',
  photoElementRef,
  photoSrc = null,
  sampleModel = null,
  category,
  targetFinger,
  multiFingerMode = false,
  activeFingers,
  braceletStackCount,
  companionAssets,
  showDebugOverlay,
  smoothingEnabled = true,
  graceHoldMs = DEFAULT_TRACKING_GRACE_MS,
}: UseJewelryTrackingOptions): UseJewelryTrackingResult {
  const trackerKind = getTrackerKindForCategory(category);

  const [trackingStatus, setTrackingStatus] = useState<TrackingStatus>('idle');
  const [delegate, setDelegate] = useState<'GPU' | 'CPU' | null>(null);
  const [latestFrame, setLatestFrame] = useState<JewelryTrackingFrame | null>(null);
  const [fps, setFps] = useState(0);
  const [loadProgress, setLoadProgress] = useState(0);
  const [error, setError] = useState<TrackingErrorInfo | null>(null);
  const [retryToken, setRetryToken] = useState(0);
  const staticDetectionRef = useRef<{ key: string; detection: TrackerDetectionResult } | null>(
    null,
  );

  const configRef = useRef({
    category,
    targetFinger,
    multiFingerMode,
    activeFingers,
    braceletStackCount,
    companionAssets,
    facingMode,
    showDebugOverlay,
    smoothingEnabled,
    graceHoldMs,
  });

  useEffect(() => {
    configRef.current = {
      category,
      targetFinger,
      multiFingerMode,
      activeFingers,
      braceletStackCount,
      companionAssets,
      facingMode,
      showDebugOverlay,
      smoothingEnabled,
      graceHoldMs,
    };
  }, [
    activeFingers,
    braceletStackCount,
    category,
    companionAssets,
    facingMode,
    graceHoldMs,
    multiFingerMode,
    showDebugOverlay,
    smoothingEnabled,
    targetFinger,
  ]);

  const retryTracking = useCallback(() => {
    setError(null);
    setRetryToken((prev) => prev + 1);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const clearOverlayIfNeeded = () => {
      const activeCanvas = canvasRef.current;
      if (activeCanvas) {
        const ctx = activeCanvas.getContext('2d');
        ctx?.clearRect(0, 0, activeCanvas.width, activeCanvas.height);
      }
    };

    if (inputMode === 'model') {
      if (!sampleModel) {
        clearOverlayIfNeeded();
        setTrackingStatus('idle');
        setLatestFrame(null);
        setLoadProgress(0);
        setError(null);
        return;
      }

      const detection = buildSampleModelDetection(sampleModel, trackerKind);
      const frame = extractJewelryFrame(detection, performance.now(), {
        category,
        targetFinger,
        multiFingerMode,
        activeFingers,
        braceletStackCount,
        companionAssets,
        videoAspectRatio: sampleModel.height / Math.max(1, sampleModel.width),
        unmirroredVideo: true,
      });

      setDelegate(null);
      setLoadProgress(100);
      setError(null);
      setLatestFrame(frame);
      setTrackingStatus(frame ? 'tracking' : 'lost');

      const img = photoElementRef?.current;
      if (canvas && img) {
        if (showDebugOverlay) {
          drawJewelryDebugOverlay(canvas, img, frame, facingMode, false);
        } else {
          clearOverlayIfNeeded();
        }
      }
      return;
    }

    if (inputMode === 'photo') {
      if (!photoSrc) {
        clearOverlayIfNeeded();
        setTrackingStatus('idle');
        setLatestFrame(null);
        setLoadProgress(0);
        setError(null);
        return;
      }

      const img = photoElementRef?.current;
      const cacheKey = `${photoSrc}:${trackerKind}`;
      const cached = staticDetectionRef.current;
      if (cached && cached.key === cacheKey && img && img.naturalWidth > 0) {
        const frame = extractJewelryFrame(cached.detection, performance.now(), {
          category,
          targetFinger,
          multiFingerMode,
          activeFingers,
          braceletStackCount,
          companionAssets,
          videoAspectRatio: img.naturalHeight / Math.max(1, img.naturalWidth),
          unmirroredVideo: true,
        });
        setLoadProgress(100);
        setError(null);
        setLatestFrame(frame);
        setTrackingStatus(frame ? 'tracking' : 'lost');
        if (canvas) {
          if (showDebugOverlay) {
            drawJewelryDebugOverlay(canvas, img, frame, facingMode, false);
          } else {
            clearOverlayIfNeeded();
          }
        }
        return;
      }

      let cancelled = false;
      let handle: MultiTrackerHandle | null = null;
      setTrackingStatus('initializing');
      setLoadProgress(30);
      setError(null);

      const triggerInference = (targetImg: HTMLImageElement) => {
        void runStaticPhotoInference({
          trackerKind,
          img: targetImg,
          cacheKey,
          isCancelled: () => cancelled,
          onHandleCreated: (created) => {
            handle = created;
          },
          setDelegate,
          setLoadProgress,
          onCachedDetection: (key, detection) => {
            staticDetectionRef.current = { key, detection };
          },
          getCurrentConfig: () => configRef.current,
          setLatestFrame,
          setTrackingStatus,
          getOverlayCanvas: () => canvasRef.current,
          clearOverlay: clearOverlayIfNeeded,
          setError,
        });
      };

      const onLoad = () => {
        if (photoElementRef?.current) {
          triggerInference(photoElementRef.current);
        }
      };
      if (img) {
        if (img.complete && img.naturalWidth > 0) {
          triggerInference(img);
        } else {
          img.addEventListener('load', onLoad);
        }
      }

      return () => {
        cancelled = true;
        img?.removeEventListener('load', onLoad);
        handle?.dispose();
        clearOverlayIfNeeded();
      };
    }

    if (cameraStatus !== 'active') {
      if (canvas) {
        const ctx = canvas.getContext('2d');
        ctx?.clearRect(0, 0, canvas.width, canvas.height);
      }
      setTrackingStatus('idle');
      setLatestFrame(null);
      setFps(0);
      setLoadProgress(0);
      setError(null);
      return;
    }

    let cancelled = false;
    let rafId: number | null = null;
    let handle: MultiTrackerHandle | null = null;

    let frameCounter = 0;
    let lastFpsSampleMs = performance.now();
    let lastStatus: TrackingStatus = 'initializing';
    const smoother = new MultiAnchorSmoother();
    let lastValidFrame: JewelryTrackingFrame | null = null;
    let lastValidTimeMs = -Infinity;

    setTrackingStatus('initializing');
    setLoadProgress(40);
    setError(null);

    const runLoop = () => {
      if (cancelled || !handle) {
        return;
      }

      const video = videoRef.current;
      const activeCanvas = canvasRef.current;
      const current = configRef.current;

      if (video && video.readyState >= 2 && video.videoWidth > 0) {
        const nowMs = performance.now();
        try {
          const detection = handle.detectVideoFrame(video, nowMs);
          if (detection) {
            const videoAspectRatio =
              video.videoWidth > 0 && video.videoHeight > 0
                ? video.videoHeight / video.videoWidth
                : 1;
            const rawFrame = extractJewelryFrame(detection, nowMs, {
              category: current.category,
              targetFinger: current.targetFinger,
              multiFingerMode: current.multiFingerMode,
              activeFingers: current.activeFingers,
              braceletStackCount: current.braceletStackCount,
              companionAssets: current.companionAssets,
              videoAspectRatio,
              unmirroredVideo: true,
            });

            let outputFrame: JewelryTrackingFrame | null = null;
            if (rawFrame) {
              const smoothedAnchors = current.smoothingEnabled
                ? smoother.smoothAll(rawFrame.anchors, nowMs)
                : rawFrame.anchors;

              outputFrame = {
                ...rawFrame,
                anchors: smoothedAnchors,
              };
              lastValidFrame = outputFrame;
              lastValidTimeMs = nowMs;
            } else if (lastValidFrame && nowMs - lastValidTimeMs <= current.graceHoldMs) {
              outputFrame = lastValidFrame;
            } else {
              lastValidFrame = null;
              smoother.reset();
            }

            setLatestFrame(outputFrame);

            const nextStatus: TrackingStatus = outputFrame ? 'tracking' : 'lost';
            if (nextStatus !== lastStatus) {
              lastStatus = nextStatus;
              setTrackingStatus(nextStatus);
            }

            if (activeCanvas) {
              if (current.showDebugOverlay) {
                drawJewelryDebugOverlay(activeCanvas, video, outputFrame, current.facingMode);
              } else {
                clearOverlayIfNeeded();
              }
            }

            frameCounter += 1;
            const elapsed = nowMs - lastFpsSampleMs;
            if (elapsed >= 500) {
              setFps(Math.round((frameCounter * 1000) / elapsed));
              frameCounter = 0;
              lastFpsSampleMs = nowMs;
            }
          }
        } catch (err) {
          setError({
            title: 'Tracking error',
            message:
              err instanceof Error ? err.message : 'MediaPipe inference failed on this browser.',
          });
          setTrackingStatus('error');
          clearOverlayIfNeeded();
          return;
        }
      }

      rafId = window.requestAnimationFrame(runLoop);
    };

    void createMultiTrackerHandle(trackerKind)
      .then((createdHandle) => {
        if (cancelled) {
          createdHandle.dispose();
          return;
        }
        handle = createdHandle;
        setDelegate(createdHandle.delegate);
        setLoadProgress(100);
        lastStatus = 'ready';
        setTrackingStatus('ready');
        rafId = window.requestAnimationFrame(runLoop);
      })
      .catch((err: unknown) => {
        if (cancelled) {
          return;
        }
        setLoadProgress(0);
        setError({
          title: 'Could not initialize tracker',
          message:
            err instanceof Error
              ? err.message
              : `Failed to load MediaPipe ${trackerKind} landmarker runtime or model.`,
        });
        setTrackingStatus('error');
      });

    return () => {
      cancelled = true;
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      if (handle) {
        handle.dispose();
        handle = null;
      }
      clearOverlayIfNeeded();
    };
  }, [
    activeFingers,
    braceletStackCount,
    cameraStatus,
    canvasRef,
    category,
    companionAssets,
    facingMode,
    inputMode,
    multiFingerMode,
    photoElementRef,
    photoSrc,
    retryToken,
    sampleModel,
    showDebugOverlay,
    targetFinger,
    trackerKind,
    videoRef,
  ]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    if (!showDebugOverlay) {
      const ctx = canvas.getContext('2d');
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }
    if (inputMode === 'camera') {
      return;
    }

    const syncStaticOverlay = () => {
      const activeCanvas = canvasRef.current;
      const activeImg = photoElementRef?.current;
      if (activeCanvas && activeImg) {
        drawJewelryDebugOverlay(activeCanvas, activeImg, latestFrame, facingMode, false);
      }
    };

    syncStaticOverlay();
    const img = photoElementRef?.current;
    const resizeObserver =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncStaticOverlay) : null;
    resizeObserver?.observe(canvas);
    img?.addEventListener('load', syncStaticOverlay);

    return () => {
      resizeObserver?.disconnect();
      img?.removeEventListener('load', syncStaticOverlay);
    };
  }, [canvasRef, facingMode, inputMode, latestFrame, photoElementRef, showDebugOverlay]);

  return {
    trackerKind,
    trackingStatus,
    delegate,
    latestFrame,
    fps,
    loadProgress,
    error,
    retryTracking,
  };
}

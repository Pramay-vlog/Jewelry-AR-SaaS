import { useCallback, useEffect, useRef, useState } from 'react';
import type { CameraFacingMode, CameraStatus } from '../camera';
import { drawHandDebugOverlay } from './debugOverlay';
import { extractPrimaryHandFrame } from './fingerAnchor';
import { createHandLandmarkerHandle, type HandLandmarkerHandle } from './handLandmarkerService';
import { DEFAULT_TRACKING_GRACE_MS, RingAnchorSmoother } from './oneEuroFilter';
import type { FingerId, HandTrackingFrame, TrackingErrorInfo, TrackingStatus } from './types';

export interface UseHandTrackingOptions {
  cameraStatus: CameraStatus;
  facingMode: CameraFacingMode;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  targetFinger: FingerId;
  showDebugOverlay: boolean;
  smoothingEnabled?: boolean;
  graceHoldMs?: number;
}

export interface UseHandTrackingResult {
  trackingStatus: TrackingStatus;
  delegate: 'GPU' | 'CPU' | null;
  latestFrame: HandTrackingFrame | null;
  fps: number;
  error: TrackingErrorInfo | null;
  retryTracking: () => void;
}

export function useHandTracking({
  cameraStatus,
  facingMode,
  videoRef,
  canvasRef,
  targetFinger,
  showDebugOverlay,
  smoothingEnabled = true,
  graceHoldMs = DEFAULT_TRACKING_GRACE_MS,
}: UseHandTrackingOptions): UseHandTrackingResult {
  const [trackingStatus, setTrackingStatus] = useState<TrackingStatus>('idle');
  const [delegate, setDelegate] = useState<'GPU' | 'CPU' | null>(null);
  const [latestFrame, setLatestFrame] = useState<HandTrackingFrame | null>(null);
  const [fps, setFps] = useState(0);
  const [error, setError] = useState<TrackingErrorInfo | null>(null);
  const [retryToken, setRetryToken] = useState(0);

  const targetFingerRef = useRef(targetFinger);
  const facingModeRef = useRef(facingMode);
  const showOverlayRef = useRef(showDebugOverlay);
  const smoothingEnabledRef = useRef(smoothingEnabled);
  const graceHoldMsRef = useRef(graceHoldMs);

  useEffect(() => {
    targetFingerRef.current = targetFinger;
    facingModeRef.current = facingMode;
    showOverlayRef.current = showDebugOverlay;
    smoothingEnabledRef.current = smoothingEnabled;
    graceHoldMsRef.current = graceHoldMs;
  }, [facingMode, graceHoldMs, showDebugOverlay, smoothingEnabled, targetFinger]);

  const retryTracking = useCallback(() => {
    setError(null);
    setRetryToken((prev) => prev + 1);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;

    if (cameraStatus !== 'active') {
      if (canvas) {
        const ctx = canvas.getContext('2d');
        ctx?.clearRect(0, 0, canvas.width, canvas.height);
      }
      setTrackingStatus('idle');
      setLatestFrame(null);
      setFps(0);
      setError(null);
      return;
    }

    let cancelled = false;
    let rafId: number | null = null;
    let handle: HandLandmarkerHandle | null = null;

    let frameCounter = 0;
    let lastFpsSampleMs = performance.now();
    let lastStatus: TrackingStatus = 'initializing';
    const smoother = new RingAnchorSmoother();
    let lastValidFrame: HandTrackingFrame | null = null;
    let lastValidTimeMs = -Infinity;

    setTrackingStatus('initializing');
    setError(null);

    const clearOverlayIfNeeded = () => {
      const activeCanvas = canvasRef.current;
      if (activeCanvas) {
        const ctx = activeCanvas.getContext('2d');
        ctx?.clearRect(0, 0, activeCanvas.width, activeCanvas.height);
      }
    };

    const runLoop = () => {
      if (cancelled || !handle) {
        return;
      }

      const video = videoRef.current;
      const activeCanvas = canvasRef.current;

      if (video && video.readyState >= 2 && video.videoWidth > 0) {
        const nowMs = performance.now();
        try {
          const result = handle.detectVideoFrame(video, nowMs);
          if (result) {
            const videoAspectRatio =
              video.videoWidth > 0 && video.videoHeight > 0
                ? video.videoHeight / video.videoWidth
                : 1;
            const rawFrame = extractPrimaryHandFrame(result, nowMs, targetFingerRef.current, {
              unmirroredVideo: true,
              videoAspectRatio,
            });
            let outputFrame: HandTrackingFrame | null = null;

            if (rawFrame) {
              const smoothedAnchor =
                rawFrame.anchor && smoothingEnabledRef.current
                  ? smoother.smooth(rawFrame.anchor, nowMs)
                  : rawFrame.anchor;

              outputFrame = {
                ...rawFrame,
                anchor: smoothedAnchor,
              };
              lastValidFrame = outputFrame;
              lastValidTimeMs = nowMs;
            } else if (lastValidFrame && nowMs - lastValidTimeMs <= graceHoldMsRef.current) {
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
              if (showOverlayRef.current) {
                drawHandDebugOverlay(activeCanvas, video, outputFrame, facingModeRef.current);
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
            title: 'Hand tracking error',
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

    void createHandLandmarkerHandle()
      .then((createdHandle) => {
        if (cancelled) {
          createdHandle.dispose();
          return;
        }
        handle = createdHandle;
        setDelegate(createdHandle.delegate);
        lastStatus = 'ready';
        setTrackingStatus('ready');
        rafId = window.requestAnimationFrame(runLoop);
      })
      .catch((err: unknown) => {
        if (cancelled) {
          return;
        }
        setError({
          title: 'Could not initialize hand tracker',
          message:
            err instanceof Error
              ? err.message
              : 'Failed to load MediaPipe Hand Landmarker runtime or model.',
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
  }, [cameraStatus, canvasRef, retryToken, videoRef]);

  // Clear debug canvas immediately when user toggles overlay off
  useEffect(() => {
    if (!showDebugOverlay && canvasRef.current) {
      const ctx = canvasRef.current.getContext('2d');
      ctx?.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
    }
  }, [canvasRef, showDebugOverlay]);

  return {
    trackingStatus,
    delegate,
    latestFrame,
    fps,
    error,
    retryTracking,
  };
}

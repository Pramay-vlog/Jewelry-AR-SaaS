import { useEffect, useRef, useState } from 'react';
import {
  checkWebGLSupport,
  createFallbackRingGroup,
  createFallbackViewerController,
  disposeObject3D,
  type FallbackViewerController,
  type LightingPresetId,
  loadRingAsset,
  METAL_PRESETS,
  type MetalPresetId,
  parseRingAssetBuffer,
  type RingAssetSpec,
  type ViewerPoiId,
} from '../rendering';

const VIEWER_POI_BUTTONS: ReadonlyArray<{ id: ViewerPoiId; label: string }> = [
  { id: 'hero', label: 'Hero Angle' },
  { id: 'crown', label: 'Detail Close-Up' },
  { id: 'profile', label: 'Side Profile' },
];

export interface FallbackRingViewerProps {
  asset: RingAssetSpec;
  metalPreset: MetalPresetId;
  lightingPreset: LightingPresetId;
  modelBuffer?: ArrayBuffer | null;
  onSwitchToTryOn?: () => void;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function FallbackRingViewer({
  asset,
  metalPreset,
  lightingPreset,
  modelBuffer = null,
  onSwitchToTryOn,
}: FallbackRingViewerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const controllerRef = useRef<FallbackViewerController | null>(null);

  const [webglAvailable, setWebglAvailable] = useState(() => checkWebGLSupport().supported);
  const [autoRotate, setAutoRotate] = useState(() => !prefersReducedMotion());
  const [panEnabled, setPanEnabled] = useState(false);
  const [activePoi, setActivePoi] = useState<ViewerPoiId>('hero');
  const [dragHintDismissed, setDragHintDismissed] = useState(false);
  const [modelNotice, setModelNotice] = useState<string | null>(null);

  const metalRef = useRef(metalPreset);
  const lightingRef = useRef(lightingPreset);
  const autoRotateRef = useRef(autoRotate);

  useEffect(() => {
    metalRef.current = metalPreset;
    controllerRef.current?.setMetalPreset(metalPreset);
  }, [metalPreset]);

  useEffect(() => {
    lightingRef.current = lightingPreset;
    controllerRef.current?.setLightingPreset(lightingPreset);
  }, [lightingPreset]);

  useEffect(() => {
    autoRotateRef.current = autoRotate;
    controllerRef.current?.setAutoRotate(autoRotate);
  }, [autoRotate]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !webglAvailable) {
      return;
    }

    let cancelled = false;
    let controller: FallbackViewerController;

    try {
      controller = createFallbackViewerController(canvas, autoRotateRef.current);
      controller.setMetalPreset(metalRef.current);
      controller.setLightingPreset(lightingRef.current);
      controllerRef.current = controller;
    } catch {
      setWebglAvailable(false);
      return;
    }

    const loaderPromise = modelBuffer
      ? parseRingAssetBuffer(modelBuffer, { renderer: controller.getRenderer() }).then(
          (details) => details.root,
        )
      : loadRingAsset(asset.modelUrl, { renderer: controller.getRenderer() });

    void loaderPromise
      .then((ringGroup) => {
        if (cancelled) {
          disposeObject3D(ringGroup);
          return;
        }
        controller.setRingObject(ringGroup);
        setModelNotice(null);
      })
      .catch(() => {
        if (cancelled) {
          return;
        }
        controller.setRingObject(createFallbackRingGroup());
        setModelNotice('Showing built-in 3D preview model.');
      });

    const handleResize = () => {
      if (canvas.clientWidth > 0 && canvas.clientHeight > 0) {
        controller.resize(canvas.clientWidth, canvas.clientHeight);
      }
    };

    const resizeObserver =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(handleResize) : null;
    resizeObserver?.observe(canvas);

    return () => {
      cancelled = true;
      resizeObserver?.disconnect();
      controller.dispose();
      if (controllerRef.current === controller) {
        controllerRef.current = null;
      }
    };
  }, [asset.modelUrl, modelBuffer, webglAvailable]);

  if (!webglAvailable) {
    const activeMetal = METAL_PRESETS[metalPreset];
    return (
      <div className="fallback-static-preview">
        <svg
          className="fallback-ring-svg"
          role="img"
          aria-label={`${asset.name} in ${activeMetal.label}`}
          viewBox="0 0 160 160"
        >
          <defs>
            <linearGradient id="ringBandGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#fff4cf" />
              <stop offset="50%" stopColor={activeMetal.colorHex} />
              <stop offset="100%" stopColor="#6f5222" />
            </linearGradient>
          </defs>
          <circle cx="80" cy="92" r="42" fill="none" stroke="url(#ringBandGrad)" strokeWidth="13" />
          <polygon
            points="80,22 98,42 80,54 62,42"
            fill="#eef6ff"
            stroke="#cbd5e1"
            strokeWidth="2"
          />
        </svg>
        <p className="field-label">
          Interactive 3D requires WebGL. Showing static product preview for {asset.name} (
          {activeMetal.label}).
        </p>
      </div>
    );
  }

  return (
    <div className="fallback-viewer">
      <canvas
        ref={canvasRef}
        className="fallback-canvas"
        aria-label={`Interactive 3D preview of ${asset.name}. Drag to rotate and scroll to zoom.`}
        onPointerDown={() => {
          setDragHintDismissed(true);
        }}
      />

      {!dragHintDismissed && (
        <div className="viewer-onboarding-pill" aria-hidden="true">
          Drag to inspect in 360°
        </div>
      )}

      <div className="viewer-floating-rail" role="group" aria-label="3D view manipulation">
        <button
          type="button"
          className="btn btn-secondary btn-compact"
          aria-pressed={panEnabled}
          aria-label="Toggle move object"
          onClick={() => {
            setPanEnabled((prev) => {
              const next = !prev;
              controllerRef.current?.setPanEnabled(next);
              return next;
            });
          }}
        >
          Move
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-compact"
          aria-label="Zoom in 3D view"
          onClick={() => {
            controllerRef.current?.zoomBy(0.8);
          }}
        >
          +
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-compact"
          aria-label="Zoom out 3D view"
          onClick={() => {
            controllerRef.current?.zoomBy(1.25);
          }}
        >
          −
        </button>
      </div>

      <div className="viewer-poi-dots" role="group" aria-label="Points of interest">
        {VIEWER_POI_BUTTONS.map((poi, idx) => (
          <button
            key={poi.id}
            type="button"
            className="poi-dot-btn"
            aria-pressed={activePoi === poi.id}
            aria-label={`Select point of interest ${String(idx + 1)}: ${poi.label}`}
            onClick={() => {
              setActivePoi(poi.id);
              controllerRef.current?.setPointOfInterest(poi.id);
            }}
          >
            {poi.label}
          </button>
        ))}
      </div>

      <div className="fallback-controls">
        <span className="fallback-hint">
          {modelNotice ?? 'Drag to inspect 3D piece · Scroll or pinch to zoom'}
        </span>
        <div className="fallback-actions">
          {onSwitchToTryOn && (
            <button type="button" className="btn btn-primary btn-compact" onClick={onSwitchToTryOn}>
              Try-On
            </button>
          )}
          <button
            type="button"
            className="btn btn-secondary btn-compact"
            aria-pressed={autoRotate}
            onClick={() => {
              setAutoRotate((prev) => !prev);
            }}
          >
            {autoRotate ? 'Pause Spin' : 'Auto-Spin'}
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-compact"
            onClick={() => {
              setActivePoi('hero');
              setPanEnabled(false);
              controllerRef.current?.setPanEnabled(false);
              controllerRef.current?.resetView();
            }}
          >
            Reset View
          </button>
        </div>
      </div>
    </div>
  );
}

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { PublicUsageEventType } from '../api';
import {
  DEFAULT_JEWELRY_CATALOG,
  DEFAULT_SUITE_CATALOG_URL,
  getCatalogByCategory,
  type JewelryAssetMetadata,
  type JewelryCategory,
  loadRingCatalog,
  toRingAssetSpec,
} from '../assets';
import { useCamera } from '../camera';
import type { CameraFacingMode } from '../camera';
import {
  type JewelrySlotAsset,
  LIGHTING_PRESETS,
  type LightingPresetId,
  METAL_PRESETS,
  type MetalPresetId,
  useJewelryRenderer,
} from '../rendering';
import {
  computeBraceletFitMultiplier,
  computeRingFitMultiplier,
  computeWatchCaseFitMultiplier,
  DEFAULT_RING_DIAMETER_MM,
  DEFAULT_WATCH_CASE_MM,
  DEFAULT_WRIST_WIDTH_MM,
  FINGER_LANDMARK_PAIRS,
  type FingerId,
  findClosestRingSize,
  getSampleModelsForCategory,
  type TryOnInputMode,
  useJewelryTracking,
  WATCH_CASE_SIZES_MM,
  type WatchCaseSizeMm,
} from '../tracking';
import { parseTryOnQueryParams } from './deepLink';
import { FallbackRingViewer } from './FallbackRingViewer';
import { FramingSilhouette } from './FramingSilhouette';
import { QrHandoffModal } from './QrHandoffModal';
import { SizeFinderModal } from './SizeFinderModal';
import { captureCompositeSnapshot } from './snapshotCapture';

const CATEGORY_OPTIONS: Array<{ id: JewelryCategory; label: string }> = [
  { id: 'ring', label: 'Rings' },
  { id: 'earring', label: 'Earrings' },
  { id: 'bracelet', label: 'Bracelets Stacking' },
  { id: 'necklace', label: 'Necklaces' },
  { id: 'watch', label: 'Watches' },
  { id: 'watch-set', label: 'Watch Set' },
];

const FINGER_OPTIONS: Array<{ id: FingerId; label: string }> = [
  { id: 'ring', label: 'Ring finger' },
  { id: 'index', label: 'Index finger' },
  { id: 'middle', label: 'Middle finger' },
  { id: 'pinky', label: 'Pinky finger' },
];

const METAL_PRESET_LIST = Object.values(METAL_PRESETS);
const LIGHTING_PRESET_LIST = Object.values(LIGHTING_PRESETS);

function getRecommendedFacing(category: JewelryCategory): CameraFacingMode {
  return category === 'earring' || category === 'necklace' ? 'user' : 'environment';
}

function getGuidancePrompt(category: JewelryCategory): string {
  switch (category) {
    case 'earring':
      return 'Center your face and ears in frame.';
    case 'necklace':
      return 'Step back slightly so your neck and shoulders are visible.';
    case 'bracelet':
    case 'watch':
    case 'watch-set':
      return 'Hold your wrist in frame with the back of your wrist facing the lens.';
    default:
      return 'Hold your hand inside the frame.';
  }
}

export interface TryOnStageProps {
  publishedAsset?: JewelryAssetMetadata;
  onUsageEvent?: (eventType: PublicUsageEventType) => void;
}

export function TryOnStage({ publishedAsset, onUsageEvent }: TryOnStageProps = {}) {
  const {
    status,
    facingMode,
    devices,
    activeDeviceId,
    error,
    videoRef,
    setPreferredFacingMode,
    startCamera,
    stopCamera,
    switchFacingMode,
    selectDevice,
  } = useCamera('environment');

  const renderCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const photoElementRef = useRef<HTMLImageElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  const [initialLink] = useState(() =>
    parseTryOnQueryParams(
      typeof window !== 'undefined' ? window.location.search : '',
      DEFAULT_JEWELRY_CATALOG,
    ),
  );
  const [catalog, setCatalog] = useState<readonly JewelryAssetMetadata[]>(() =>
    publishedAsset ? [publishedAsset, ...DEFAULT_JEWELRY_CATALOG] : DEFAULT_JEWELRY_CATALOG,
  );
  const [category, setCategory] = useState<JewelryCategory>(
    publishedAsset?.category ?? initialLink.category,
  );
  const [inputMode, setInputMode] = useState<TryOnInputMode>(initialLink.inputMode);
  const [selectedModelId, setSelectedModelId] = useState<string>(
    () =>
      getSampleModelsForCategory(publishedAsset?.category ?? initialLink.category)[0]?.id ??
      'hand-studio',
  );
  const [uploadedPhotoUrl, setUploadedPhotoUrl] = useState<string | null>(null);
  const [compareMode, setCompareMode] = useState(false);
  const [compareSplitPercent, setCompareSplitPercent] = useState(50);
  const [skinSmoothPercent, setSkinSmoothPercent] = useState(0);
  const [snapshotNotice, setSnapshotNotice] = useState<string | null>(null);

  const effectiveCatalog = useMemo(() => {
    if (!publishedAsset) {
      return catalog;
    }
    return [publishedAsset, ...catalog.filter((item) => item.assetId !== publishedAsset.assetId)];
  }, [catalog, publishedAsset]);

  const categoryItems = useMemo(
    () => getCatalogByCategory(effectiveCatalog, category),
    [effectiveCatalog, category],
  );

  const [selectedAssetId, setSelectedAssetId] = useState<string>(
    publishedAsset?.assetId ?? initialLink.assetId,
  );

  const activeMetadata =
    categoryItems.find((item) => item.assetId === selectedAssetId) ??
    categoryItems[0] ??
    DEFAULT_JEWELRY_CATALOG[0];

  if (!activeMetadata) {
    throw new Error('Jewelry catalog cannot be empty.');
  }

  const activeAssetSpec = toRingAssetSpec(activeMetadata);

  const [targetFinger, setTargetFinger] = useState<FingerId>(activeMetadata.targetFinger);
  const [ringStackMode, setRingStackMode] = useState<'single' | 'multi'>('single');
  const [activeFingers, setActiveFingers] = useState<FingerId[]>(['ring', 'index']);
  const [fingerSlotOverrides, setFingerSlotOverrides] = useState<Partial<Record<FingerId, string>>>(
    {},
  );
  const [braceletStackCount, setBraceletStackCount] = useState(3);
  const [watchSetCompanions, setWatchSetCompanions] = useState(2);
  const [calibratedRingMm, setCalibratedRingMm] = useState(DEFAULT_RING_DIAMETER_MM);
  const [calibratedWristMm, setCalibratedWristMm] = useState(DEFAULT_WRIST_WIDTH_MM);
  const [watchCaseSizeMm, setWatchCaseSizeMm] = useState<WatchCaseSizeMm>(DEFAULT_WATCH_CASE_MM);
  const [sizerOpen, setSizerOpen] = useState(initialLink.sizerOpen);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [showDebugOverlay, setShowDebugOverlay] = useState(false);
  const [smoothingEnabled, setSmoothingEnabled] = useState(true);
  const [occlusionEnabled, setOcclusionEnabled] = useState(true);
  const [show3DPreview, setShow3DPreview] = useState(initialLink.show3DPreview);
  const [fitScale, setFitScale] = useState(1.0);
  const [axialOffsetOverride, setAxialOffsetOverride] = useState(activeMetadata.anchorOffset.y);
  const [metalPreset, setMetalPreset] = useState<MetalPresetId>(
    initialLink.metalPreset ?? activeMetadata.materialPreset,
  );
  const [lightingPreset, setLightingPreset] = useState<LightingPresetId>('studio');

  useEffect(() => {
    let cancelled = false;
    void loadRingCatalog(DEFAULT_SUITE_CATALOG_URL)
      .then((loaded) => {
        if (!cancelled && loaded.length > 0) {
          setCatalog(loaded);
        }
      })
      .catch(() => {
        // Retain built-in DEFAULT_JEWELRY_CATALOG when offline or in isolated tests.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (uploadedPhotoUrl) {
        URL.revokeObjectURL(uploadedPhotoUrl);
      }
    };
  }, [uploadedPhotoUrl]);

  const categorySampleModels = useMemo(() => getSampleModelsForCategory(category), [category]);
  const activeSampleModel =
    categorySampleModels.find((m) => m.id === selectedModelId) ?? categorySampleModels[0] ?? null;

  const applyAssetDefaults = (item: JewelryAssetMetadata) => {
    setSelectedAssetId(item.assetId);
    setTargetFinger(item.targetFinger);
    setMetalPreset(item.materialPreset);
    setAxialOffsetOverride(item.anchorOffset.y);
  };

  const handleSelectCategory = (nextCategory: JewelryCategory) => {
    setCategory(nextCategory);
    const items = getCatalogByCategory(catalog, nextCategory);
    const first = items[0];
    if (first) {
      applyAssetDefaults(first);
    }
    const nextModels = getSampleModelsForCategory(nextCategory);
    if (nextModels[0]) {
      setSelectedModelId(nextModels[0].id);
    }
    if (status !== 'active' && status !== 'requesting') {
      setPreferredFacingMode(getRecommendedFacing(nextCategory));
    }
  };

  const handleSelectInputMode = (nextMode: TryOnInputMode) => {
    setSnapshotNotice(null);
    if (nextMode !== 'camera' && (status === 'active' || status === 'requesting')) {
      stopCamera();
    }
    if (nextMode !== 'camera') {
      setShow3DPreview(false);
    }
    setInputMode(nextMode);
  };

  const handlePhotoUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }
    const nextUrl = URL.createObjectURL(file);
    setUploadedPhotoUrl((prev) => {
      if (prev) {
        URL.revokeObjectURL(prev);
      }
      return nextUrl;
    });
    handleSelectInputMode('photo');
    event.target.value = '';
  };

  const handleSelectProduct = (assetId: string) => {
    const chosen = categoryItems.find((item) => item.assetId === assetId);
    if (chosen) {
      applyAssetDefaults(chosen);
    }
  };

  const activeCompanions = useMemo(() => {
    const allCompanions = activeMetadata.companionAssets ?? [];
    if (category === 'bracelet') {
      return allCompanions.slice(0, Math.max(0, braceletStackCount - 1));
    }
    if (category === 'watch-set') {
      return allCompanions.slice(0, watchSetCompanions);
    }
    return [];
  }, [activeMetadata.companionAssets, braceletStackCount, category, watchSetCompanions]);

  const anchorOffsetOverride = useMemo(
    () => ({
      x: activeMetadata.anchorOffset.x,
      y: axialOffsetOverride,
      z: activeMetadata.anchorOffset.z,
    }),
    [activeMetadata.anchorOffset.x, activeMetadata.anchorOffset.z, axialOffsetOverride],
  );

  const slots = useMemo<JewelrySlotAsset[]>(() => {
    if (category === 'earring') {
      return [
        {
          slotId: 'left-ear',
          modelUrl: activeMetadata.modelUrl,
          metalPreset,
          scaleMultiplier: activeMetadata.scale,
          axialOffsetRatio: axialOffsetOverride,
          anchorOffset: anchorOffsetOverride,
        },
        {
          slotId: 'right-ear',
          modelUrl: activeMetadata.modelUrl,
          metalPreset,
          scaleMultiplier: activeMetadata.scale,
          axialOffsetRatio: axialOffsetOverride,
          anchorOffset: anchorOffsetOverride,
        },
      ];
    }

    if (category === 'ring' && ringStackMode === 'multi') {
      return activeFingers.map((finger) => {
        const overrideAssetId = fingerSlotOverrides[finger];
        const chosenItem =
          (overrideAssetId
            ? categoryItems.find((item) => item.assetId === overrideAssetId)
            : undefined) ?? activeMetadata;
        return {
          slotId: `ring-${finger}`,
          modelUrl: chosenItem.modelUrl,
          metalPreset: overrideAssetId ? chosenItem.materialPreset : metalPreset,
          scaleMultiplier: chosenItem.scale,
          axialOffsetRatio: axialOffsetOverride,
          anchorOffset: anchorOffsetOverride,
        };
      });
    }

    const baseSlot: JewelrySlotAsset = {
      slotId: 'primary',
      modelUrl: activeMetadata.modelUrl,
      metalPreset,
      scaleMultiplier: activeMetadata.scale,
      axialOffsetRatio: axialOffsetOverride,
      anchorOffset: anchorOffsetOverride,
    };

    if (category === 'bracelet' || category === 'watch-set') {
      const companionSlots: JewelrySlotAsset[] = activeCompanions.map((comp, idx) => ({
        slotId: `companion-${String(idx)}`,
        modelUrl: comp.modelUrl,
        metalPreset: comp.materialPreset,
        scaleMultiplier: comp.scale,
        axialOffsetRatio: 0,
        anchorOffset: { x: 0, y: 0, z: 0 },
      }));
      return [baseSlot, ...companionSlots];
    }

    return [baseSlot];
  }, [
    activeCompanions,
    activeFingers,
    activeMetadata,
    anchorOffsetOverride,
    axialOffsetOverride,
    category,
    categoryItems,
    fingerSlotOverrides,
    metalPreset,
    ringStackMode,
  ]);

  const calibrationScale = useMemo(() => {
    if (category === 'ring') {
      return computeRingFitMultiplier(
        calibratedRingMm,
        activeMetadata.dimensionsMm?.innerDiameterMm ?? DEFAULT_RING_DIAMETER_MM,
      );
    }
    if (category === 'watch' || category === 'watch-set') {
      return computeWatchCaseFitMultiplier(watchCaseSizeMm, calibratedWristMm);
    }
    if (category === 'bracelet') {
      return computeBraceletFitMultiplier(calibratedWristMm);
    }
    return 1;
  }, [
    activeMetadata.dimensionsMm?.innerDiameterMm,
    calibratedRingMm,
    calibratedWristMm,
    category,
    watchCaseSizeMm,
  ]);

  const effectiveFitScale = fitScale * calibrationScale;
  const closestRingSize = findClosestRingSize(calibratedRingMm);

  const toggleStackFinger = (finger: FingerId) => {
    setActiveFingers((prev) => {
      if (prev.includes(finger)) {
        return prev.length > 1 ? prev.filter((item) => item !== finger) : prev;
      }
      return [...prev, finger];
    });
  };

  const staticMediaReady =
    (inputMode === 'model' && activeSampleModel !== null) ||
    (inputMode === 'photo' && uploadedPhotoUrl !== null);

  const {
    trackerKind,
    trackingStatus,
    delegate,
    latestFrame,
    fps,
    loadProgress,
    error: trackingError,
    retryTracking,
  } = useJewelryTracking({
    cameraStatus: status,
    facingMode,
    videoRef,
    canvasRef: overlayCanvasRef,
    inputMode,
    photoElementRef,
    photoSrc: uploadedPhotoUrl,
    sampleModel: activeSampleModel,
    category,
    targetFinger,
    multiFingerMode: ringStackMode === 'multi',
    activeFingers,
    braceletStackCount,
    companionAssets: activeCompanions,
    showDebugOverlay,
    smoothingEnabled,
  });

  const { rendererStatus, modelStatus, rendererError, modelError } = useJewelryRenderer({
    cameraStatus: status,
    sourceActive: inputMode === 'camera' ? status === 'active' : staticMediaReady,
    facingMode,
    videoRef,
    photoElementRef,
    renderCanvasRef,
    latestFrame,
    slots,
    fitScale: effectiveFitScale,
    metalPreset,
    lightingPreset,
    occlusionEnabled,
  });

  const deviceSelectId = useId();
  const fingerSelectId = useId();
  const styleSelectId = useId();
  const fitSliderId = useId();
  const axialSliderId = useId();
  const skinSliderId = useId();
  const compareSliderId = useId();
  const lightingSelectId = useId();
  const stackSelectId = useId();

  const tryonSessionLoggedRef = useRef(false);

  const isActive = status === 'active';
  const isStageLive = (inputMode === 'camera' && isActive) || staticMediaReady;
  const isRequesting = status === 'requesting';
  const hasErrorOrUnsupported =
    inputMode === 'camera' && (status === 'error' || status === 'unsupported');
  const shouldShowFallbackViewer =
    hasErrorOrUnsupported ||
    (inputMode === 'camera' && !isActive && !isRequesting && show3DPreview);
  const activeMetal = METAL_PRESETS[metalPreset];
  const staticImageSrc =
    inputMode === 'model' ? (activeSampleModel?.imageUrl ?? null) : uploadedPhotoUrl;

  const hasDetectedAnchor = (latestFrame?.anchors.length ?? 0) > 0;

  useEffect(() => {
    if (!tryonSessionLoggedRef.current && isStageLive && hasDetectedAnchor) {
      tryonSessionLoggedRef.current = true;
      onUsageEvent?.('tryon_session');
    }
  }, [hasDetectedAnchor, isStageLive, onUsageEvent]);

  const handleStartLiveCamera = () => {
    setSnapshotNotice(null);
    setInputMode('camera');
    setShow3DPreview(false);
    onUsageEvent?.('camera_start');
    void startCamera();
  };

  const handleSaveSnapshot = () => {
    const renderCanvas = renderCanvasRef.current;
    const background = inputMode === 'camera' ? videoRef.current : photoElementRef.current;
    if (!renderCanvas || !background) {
      return;
    }
    const width = renderCanvas.clientWidth || renderCanvas.width || 800;
    const height = renderCanvas.clientHeight || renderCanvas.height || 600;
    const dataUrl = captureCompositeSnapshot({
      background,
      renderCanvas,
      overlayCanvas: showDebugOverlay ? overlayCanvasRef.current : null,
      mirrored: inputMode === 'camera' && facingMode === 'user',
      skinSmoothPercent,
      width,
      height,
    });
    if (!dataUrl) {
      return;
    }
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = `jewelry-tryon-${category}.png`;
    link.click();
    setSnapshotNotice(`Saved snapshot (${activeAssetSpec.name}).`);
    onUsageEvent?.('snapshot_saved');
  };

  const handleFacingToggle = () => {
    const nextMode: CameraFacingMode = facingMode === 'environment' ? 'user' : 'environment';
    if (isActive) {
      void switchFacingMode();
    } else {
      setPreferredFacingMode(nextMode);
    }
  };

  const getTrackingBadgeLabel = (): string => {
    switch (trackingStatus) {
      case 'initializing':
        return `Loading ${trackerKind} tracker…`;
      case 'ready':
      case 'lost':
        return getGuidancePrompt(category);
      case 'tracking':
        if (category === 'ring') {
          const fingerSummary =
            ringStackMode === 'multi'
              ? `${String(activeFingers.length)} fingers stacked`
              : FINGER_LANDMARK_PAIRS[targetFinger].label;
          return `${latestFrame?.handedness ?? ''} hand · ${fingerSummary}`;
        }
        return `${activeAssetSpec.name} · Tracked`;
      case 'error':
        return 'Tracker unavailable';
      default:
        return `Camera active (${facingMode === 'environment' ? 'Rear' : 'Front'})`;
    }
  };

  return (
    <div className="workspace-grid">
      <section className="stage-card" aria-labelledby="camera-stage-heading">
        <div className="stage-top-bars">
          <div className="category-bar" role="group" aria-label="Jewelry categories">
            {CATEGORY_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className="category-pill"
                aria-pressed={category === opt.id}
                onClick={() => {
                  handleSelectCategory(opt.id);
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="preset-group" role="group" aria-label="Try-on input mode">
            <button
              type="button"
              className="preset-pill"
              aria-pressed={inputMode === 'camera'}
              onClick={() => {
                handleSelectInputMode('camera');
              }}
            >
              Live Camera
            </button>
            <button
              type="button"
              className="preset-pill"
              aria-pressed={inputMode === 'model'}
              onClick={() => {
                handleSelectInputMode('model');
              }}
            >
              Choose Model
            </button>
            <button
              type="button"
              className="preset-pill"
              aria-pressed={inputMode === 'photo'}
              onClick={() => {
                photoInputRef.current?.click();
                handleSelectInputMode('photo');
              }}
            >
              Upload Photo
            </button>
            <input
              ref={photoInputRef}
              type="file"
              accept="image/*"
              className="visually-hidden"
              aria-label="Upload jewelry try-on photo"
              onChange={handlePhotoUpload}
            />
          </div>
        </div>

        <h2 id="camera-stage-heading">Camera Try-On Stage</h2>

        <div className="camera-viewport">
          <video
            ref={videoRef}
            className={[
              'camera-video',
              facingMode === 'user' ? 'camera-video--mirrored' : '',
              inputMode !== 'camera' || !isActive ? 'camera-video--hidden' : '',
            ]
              .filter(Boolean)
              .join(' ')}
            style={
              skinSmoothPercent > 0
                ? {
                    filter: `blur(${((skinSmoothPercent / 100) * 1.4).toFixed(2)}px) contrast(1.03)`,
                  }
                : undefined
            }
            autoPlay
            playsInline
            muted
            aria-label="Live camera preview for jewelry try-on"
          />

          {staticImageSrc && (
            <img
              ref={photoElementRef}
              src={staticImageSrc}
              alt={
                inputMode === 'model'
                  ? `${activeSampleModel?.label ?? 'Studio model'} for ${category} try-on`
                  : 'Uploaded jewelry try-on photo'
              }
              className="photo-stage-img"
              style={
                skinSmoothPercent > 0
                  ? {
                      filter: `blur(${((skinSmoothPercent / 100) * 1.4).toFixed(2)}px) contrast(1.03)`,
                    }
                  : undefined
              }
            />
          )}

          <canvas
            ref={renderCanvasRef}
            className="render-overlay"
            style={
              compareMode && isStageLive
                ? { clipPath: `inset(0 ${String(100 - compareSplitPercent)}% 0 0)` }
                : undefined
            }
            aria-hidden="true"
          />
          <canvas ref={overlayCanvasRef} className="tracking-overlay" aria-hidden="true" />

          {isStageLive && (
            <>
              <div className="stage-badge">
                <span className="privacy-dot" aria-hidden="true" />
                <span>
                  {inputMode === 'model'
                    ? `${activeSampleModel?.label ?? 'Studio Model'} · ${activeAssetSpec.name}`
                    : inputMode === 'photo'
                      ? `Photo Try-On · ${trackingStatus === 'tracking' ? activeAssetSpec.name : trackingStatus}`
                      : getTrackingBadgeLabel()}
                </span>
              </div>
              <div className="guide-frame" aria-hidden="true" />
            </>
          )}

          {compareMode && isStageLive && (
            <div
              className="compare-divider"
              style={{ left: `${String(compareSplitPercent)}%` }}
              aria-hidden="true"
            >
              <span className="compare-pill">AR | Original</span>
            </div>
          )}

          {((inputMode === 'camera' &&
            isActive &&
            (trackingStatus === 'ready' || trackingStatus === 'lost')) ||
            (inputMode === 'camera' &&
              (status === 'idle' || status === 'stopped') &&
              !shouldShowFallbackViewer)) && <FramingSilhouette category={category} />}

          {isStageLive && (trackingStatus === 'initializing' || modelStatus === 'loading') && (
            <div className="stage-progress-pill" role="status">
              <span>Loading AR engine ({String(Math.min(100, Math.max(15, loadProgress)))}%)</span>
              <progress
                max={100}
                value={Math.min(100, Math.max(15, loadProgress))}
                aria-label="Loading AR tracking and 3D assets"
              />
            </div>
          )}

          {shouldShowFallbackViewer && (
            <FallbackRingViewer
              asset={activeAssetSpec}
              metalPreset={metalPreset}
              lightingPreset={lightingPreset}
              onSwitchToTryOn={
                !hasErrorOrUnsupported && !isRequesting ? handleStartLiveCamera : undefined
              }
            />
          )}

          {inputMode === 'photo' && !uploadedPhotoUrl && (
            <div className="stage-overlay">
              <h3>Upload a Photo</h3>
              <p>
                Choose a clear hand, wrist, portrait, or neckline photo. Landmarks run 100% locally
                in your browser.
              </p>
              <div className="fallback-actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    photoInputRef.current?.click();
                  }}
                >
                  Choose Image File
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    handleSelectInputMode('model');
                  }}
                >
                  Use Studio Model
                </button>
              </div>
            </div>
          )}

          {inputMode === 'camera' &&
            (status === 'idle' || status === 'stopped') &&
            !shouldShowFallbackViewer && (
              <div className="stage-overlay">
                <h3>
                  {status === 'stopped' ? 'Camera stopped' : `Try on ${activeAssetSpec.name}`}
                </h3>
                <p>
                  Grant camera access when ready. Video frames and {trackerKind} landmarks are
                  processed locally on your device and are never uploaded or stored.
                </p>
                <div className="fallback-actions">
                  <button type="button" className="btn btn-primary" onClick={handleStartLiveCamera}>
                    {status === 'stopped' ? 'Restart Camera' : 'Start Camera'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => {
                      setShow3DPreview(true);
                      onUsageEvent?.('viewer_3d_open');
                    }}
                  >
                    Inspect 3D Model
                  </button>
                </div>
              </div>
            )}

          {isRequesting && (
            <div className="stage-overlay">
              <h3>Starting camera</h3>
              <p>Approve the browser camera permission prompt to begin.</p>
              <progress aria-label="Requesting camera access" />
            </div>
          )}

          {hasErrorOrUnsupported && error && (
            <div className="stage-error-bar" role="alert">
              <div className="stage-error-copy">
                <strong>{error.title}</strong>
                <span>{error.message}</span>
              </div>
              {error.recoverable && (
                <button
                  type="button"
                  className="btn btn-primary btn-compact"
                  onClick={() => {
                    void startCamera();
                  }}
                >
                  Try Again
                </button>
              )}
            </div>
          )}
        </div>

        <div className="controls-toolbar" role="toolbar" aria-label="Camera and tracking controls">
          {!isActive ? (
            <button
              type="button"
              className="btn btn-primary"
              disabled={isRequesting || status === 'unsupported'}
              onClick={handleStartLiveCamera}
            >
              {isRequesting ? 'Requesting Camera...' : 'Start Camera'}
            </button>
          ) : (
            <button type="button" className="btn btn-danger" onClick={stopCamera}>
              Stop Camera
            </button>
          )}

          {isStageLive && (
            <>
              <button
                type="button"
                className="btn btn-secondary"
                aria-pressed={compareMode}
                onClick={() => {
                  setCompareMode((prev) => !prev);
                }}
              >
                {compareMode ? 'Exit Compare' : 'Compare'}
              </button>
              <button type="button" className="btn btn-secondary" onClick={handleSaveSnapshot}>
                Save Snapshot
              </button>
            </>
          )}

          {compareMode && isStageLive && (
            <div className="field-group">
              <label htmlFor={compareSliderId} className="field-label">
                Before / After split
              </label>
              <input
                id={compareSliderId}
                type="range"
                min={5}
                max={95}
                step={1}
                value={compareSplitPercent}
                onChange={(event) => {
                  setCompareSplitPercent(Number(event.target.value));
                }}
              />
            </div>
          )}

          {inputMode === 'camera' && !isActive && !isRequesting && !hasErrorOrUnsupported && (
            <button
              type="button"
              className="btn btn-secondary"
              aria-pressed={show3DPreview}
              onClick={() => {
                setShow3DPreview((prev) => !prev);
              }}
            >
              {show3DPreview ? 'Close 3D Preview' : '3D Preview'}
            </button>
          )}

          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setQrModalOpen(true);
            }}
          >
            Try on Mobile (QR)
          </button>

          <button
            type="button"
            className="btn btn-secondary"
            disabled={isRequesting || status === 'unsupported'}
            onClick={handleFacingToggle}
          >
            {facingMode === 'environment' ? 'Use Front Camera' : 'Use Rear Camera'}
          </button>

          {category === 'ring' && (
            <>
              <div className="preset-group" role="group" aria-label="Ring finger mode">
                <button
                  type="button"
                  className="preset-pill"
                  aria-pressed={ringStackMode === 'single'}
                  onClick={() => {
                    setRingStackMode('single');
                  }}
                >
                  Single Finger
                </button>
                <button
                  type="button"
                  className="preset-pill"
                  aria-pressed={ringStackMode === 'multi'}
                  onClick={() => {
                    setRingStackMode('multi');
                  }}
                >
                  Multi-Finger
                </button>
              </div>

              {ringStackMode === 'single' ? (
                <div className="field-group">
                  <label htmlFor={fingerSelectId} className="field-label">
                    Target finger
                  </label>
                  <select
                    id={fingerSelectId}
                    className="select-input"
                    value={targetFinger}
                    onChange={(event) => {
                      setTargetFinger(event.target.value as FingerId);
                    }}
                  >
                    {FINGER_OPTIONS.map((option) => (
                      <option key={option.id} value={option.id}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="preset-group" role="group" aria-label="Select stacked fingers">
                  {FINGER_OPTIONS.map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      className="preset-pill"
                      aria-pressed={activeFingers.includes(option.id)}
                      onClick={() => {
                        toggleStackFinger(option.id);
                      }}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}

          {category === 'bracelet' && (
            <div className="field-group">
              <label htmlFor={stackSelectId} className="field-label">
                Stack count
              </label>
              <select
                id={stackSelectId}
                className="select-input"
                value={braceletStackCount}
                onChange={(event) => {
                  setBraceletStackCount(Number(event.target.value));
                }}
              >
                <option value={1}>1 bracelet</option>
                <option value={2}>2 stacked</option>
                <option value={3}>3 stacked</option>
              </select>
            </div>
          )}

          {category === 'watch-set' && (
            <div className="field-group">
              <label htmlFor={stackSelectId} className="field-label">
                Companion bracelets
              </label>
              <select
                id={stackSelectId}
                className="select-input"
                value={watchSetCompanions}
                onChange={(event) => {
                  setWatchSetCompanions(Number(event.target.value));
                }}
              >
                <option value={0}>Watch only</option>
                <option value={1}>Watch + 1 bracelet</option>
                <option value={2}>Watch + 2 bracelets</option>
              </select>
            </div>
          )}

          {(category === 'watch' || category === 'watch-set') && (
            <>
              <div className="preset-group" role="group" aria-label="Watch case size presets">
                {WATCH_CASE_SIZES_MM.map((caseMm) => (
                  <button
                    key={caseMm}
                    type="button"
                    className="preset-pill"
                    aria-pressed={watchCaseSizeMm === caseMm}
                    onClick={() => {
                      setWatchCaseSizeMm(caseMm);
                    }}
                  >
                    {String(caseMm)} mm
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setSizerOpen(true);
                }}
              >
                Wrist Sizer ({String(calibratedWristMm)} mm)
              </button>
            </>
          )}

          {category === 'ring' && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setSizerOpen(true);
              }}
            >
              Ring Sizer (US {closestRingSize.us} · {calibratedRingMm.toFixed(1)} mm)
            </button>
          )}

          {category === 'bracelet' && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setSizerOpen(true);
              }}
            >
              Wrist Sizer ({String(calibratedWristMm)} mm)
            </button>
          )}

          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={smoothingEnabled}
              onChange={(event) => {
                setSmoothingEnabled(event.target.checked);
              }}
            />
            <span>Smooth Motion</span>
          </label>

          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={occlusionEnabled}
              onChange={(event) => {
                setOcclusionEnabled(event.target.checked);
              }}
            />
            <span>Depth Occlusion</span>
          </label>

          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={showDebugOverlay}
              onChange={(event) => {
                setShowDebugOverlay(event.target.checked);
              }}
            />
            <span>Show Debug Landmarks</span>
          </label>

          {devices.length > 1 && (
            <div className="field-group">
              <label htmlFor={deviceSelectId} className="field-label">
                Camera device
              </label>
              <select
                id={deviceSelectId}
                className="select-input"
                value={activeDeviceId ?? devices[0]?.deviceId ?? ''}
                disabled={isRequesting}
                onChange={(event) => {
                  const chosenId = event.target.value;
                  if (chosenId) {
                    void selectDevice(chosenId);
                  }
                }}
              >
                {devices.map((device) => (
                  <option key={device.deviceId} value={device.deviceId}>
                    {device.label}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {isActive && trackingStatus === 'error' && trackingError && (
          <div className="status-banner status-banner--error" role="alert">
            <p>
              <strong>{trackingError.title}:</strong> {trackingError.message}
            </p>
            <button type="button" className="btn btn-secondary" onClick={retryTracking}>
              Retry Tracker
            </button>
          </div>
        )}

        {isActive && (rendererError || modelError) && (
          <div className="status-banner status-banner--error" role="alert">
            <p>{rendererError ?? modelError}</p>
          </div>
        )}

        <div
          className={`status-banner ${hasErrorOrUnsupported ? 'status-banner--error' : ''}`}
          role="status"
          aria-live="polite"
        >
          {snapshotNotice
            ? snapshotNotice
            : inputMode === 'model'
              ? `Studio model preview active (${activeSampleModel?.label ?? 'Model'} · ${activeAssetSpec.name}). Switch to Live Camera anytime.`
              : inputMode === 'photo'
                ? uploadedPhotoUrl
                  ? trackingStatus === 'tracking'
                    ? `Photo try-on active (${activeAssetSpec.name} · ${String(slots.length)} piece${slots.length === 1 ? '' : 's'}).`
                    : trackingStatus === 'lost'
                      ? `No ${trackerKind} landmarks detected in photo. Try a clearer photo or switch to Studio Model.`
                      : `Analyzing photo for ${trackerKind} landmarks…`
                  : 'Photo mode active. Choose an image from your device to preview locally.'
                : null}
          {!snapshotNotice &&
            inputMode === 'camera' &&
            status === 'idle' &&
            (show3DPreview
              ? `3D turntable preview active (${activeAssetSpec.name}). Click Start Camera anytime for AR try-on.`
              : 'Camera is off. Click Start Camera to try on, or Inspect 3D Model.')}
          {!snapshotNotice &&
            inputMode === 'camera' &&
            status === 'stopped' &&
            'Camera stopped and hardware stream released.'}
          {!snapshotNotice &&
            inputMode === 'camera' &&
            status === 'active' &&
            trackingStatus === 'initializing' &&
            `Live camera active. Loading on-device MediaPipe ${trackerKind} model and 3D assets.`}
          {!snapshotNotice &&
            inputMode === 'camera' &&
            status === 'active' &&
            (trackingStatus === 'ready' || trackingStatus === 'lost') &&
            `Live camera running (${facingMode === 'environment' ? 'rear' : 'front'} view). ${getGuidancePrompt(category)}`}
          {!snapshotNotice &&
            inputMode === 'camera' &&
            status === 'active' &&
            trackingStatus === 'tracking' &&
            `Tracking ${activeAssetSpec.name} (${String(slots.length)} piece${slots.length === 1 ? '' : 's'}).`}
          {!snapshotNotice &&
            inputMode === 'camera' &&
            status === 'active' &&
            trackingStatus === 'error' &&
            'Camera active, but landmark tracking failed to initialize.'}
          {!snapshotNotice &&
            inputMode === 'camera' &&
            status === 'requesting' &&
            'Waiting for camera permission and stream startup.'}
          {!snapshotNotice &&
            hasErrorOrUnsupported &&
            (error?.message ?? 'Camera is unavailable. Showing interactive 3D fallback preview.')}
        </div>
      </section>

      <aside className="panel-card" aria-labelledby="sample-product-heading">
        <div className="panel-section">
          <h2 id="sample-product-heading">Jewelry Catalog</h2>
          <div className="sample-ring-card">
            <div className="field-group">
              <label htmlFor={styleSelectId} className="field-label">
                Product style
              </label>
              <select
                id={styleSelectId}
                className="select-input"
                value={activeMetadata.assetId}
                onChange={(event) => {
                  handleSelectProduct(event.target.value);
                }}
              >
                {categoryItems.map((item) => (
                  <option key={item.assetId} value={item.assetId}>
                    {item.name}
                  </option>
                ))}
              </select>
            </div>

            <h3>{activeAssetSpec.name}</h3>
            <div className="sample-ring-swatch">
              <span
                className="swatch-dot"
                style={{ background: activeMetal.swatchGradient }}
                aria-hidden="true"
              />
              <span>{activeMetal.label}</span>
            </div>
            <p className="field-label">
              {category === 'ring'
                ? `Target: ${
                    ringStackMode === 'multi'
                      ? `${String(activeFingers.length)} fingers stacked`
                      : FINGER_LANDMARK_PAIRS[targetFinger].label
                  } · v${String(activeMetadata.version)}`
                : `Tracker: ${trackerKind} · ${String(slots.length)} active slot${slots.length === 1 ? '' : 's'}`}
            </p>

            <div className="panel-section">
              <span className="field-label">Metal finish</span>
              <div className="preset-group" role="group" aria-label="Metal finish presets">
                {METAL_PRESET_LIST.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className="preset-pill"
                    aria-pressed={metalPreset === preset.id}
                    onClick={() => {
                      setMetalPreset(preset.id);
                    }}
                  >
                    <span
                      className="swatch-dot"
                      style={{ background: preset.swatchGradient }}
                      aria-hidden="true"
                    />
                    <span>{preset.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="field-group">
              <label htmlFor={lightingSelectId} className="field-label">
                Lighting
              </label>
              <select
                id={lightingSelectId}
                className="select-input"
                value={lightingPreset}
                onChange={(event) => {
                  setLightingPreset(event.target.value as LightingPresetId);
                }}
              >
                {LIGHTING_PRESET_LIST.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="range-field">
              <div className="range-header">
                <label htmlFor={fitSliderId} className="field-label">
                  Size fit scale
                </label>
                <span className="field-label">{fitScale.toFixed(2)}×</span>
              </div>
              <input
                id={fitSliderId}
                className="range-input"
                type="range"
                min={0.75}
                max={1.35}
                step={0.05}
                value={fitScale}
                onChange={(event) => {
                  setFitScale(Number(event.target.value));
                }}
              />
            </div>

            <div className="range-field">
              <div className="range-header">
                <label htmlFor={axialSliderId} className="field-label">
                  Axial anchor offset
                </label>
                <span className="field-label">{axialOffsetOverride.toFixed(2)}</span>
              </div>
              <input
                id={axialSliderId}
                className="range-input"
                type="range"
                min={-0.25}
                max={0.25}
                step={0.02}
                value={axialOffsetOverride}
                onChange={(event) => {
                  setAxialOffsetOverride(Number(event.target.value));
                }}
              />
            </div>

            <div className="range-field">
              <div className="range-header">
                <label htmlFor={skinSliderId} className="field-label">
                  Skin smooth
                </label>
                <span className="field-label">{String(skinSmoothPercent)}%</span>
              </div>
              <input
                id={skinSliderId}
                className="range-input"
                type="range"
                min={0}
                max={100}
                step={5}
                value={skinSmoothPercent}
                onChange={(event) => {
                  setSkinSmoothPercent(Number(event.target.value));
                }}
              />
            </div>

            {category === 'ring' && ringStackMode === 'multi' && (
              <div className="panel-section">
                <span className="field-label">Per-finger ring styling</span>
                <div className="finger-mix-grid">
                  {activeFingers.map((finger) => {
                    const label = FINGER_LANDMARK_PAIRS[finger].label;
                    return (
                      <div key={finger} className="field-group">
                        <label htmlFor={`finger-style-${finger}`} className="field-label">
                          {label} style
                        </label>
                        <select
                          id={`finger-style-${finger}`}
                          className="select-input"
                          value={fingerSlotOverrides[finger] ?? ''}
                          onChange={(event) => {
                            const chosen = event.target.value;
                            setFingerSlotOverrides((prev) => ({
                              ...prev,
                              [finger]: chosen || undefined,
                            }));
                          }}
                        >
                          <option value="">Match active ring ({activeMetadata.name})</option>
                          {categoryItems.map((item) => (
                            <option key={item.assetId} value={item.assetId}>
                              {item.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="panel-section">
          <h3>Tracking &amp; 3D Telemetry</h3>
          <div className="telemetry-grid">
            <div className="telemetry-item">
              <span className="telemetry-label">Tracker ({trackerKind})</span>
              <span className="telemetry-value">{trackingStatus}</span>
            </div>
            <div className="telemetry-item">
              <span className="telemetry-label">Inference FPS</span>
              <span className="telemetry-value">{isActive ? String(fps) : '—'}</span>
            </div>
            <div className="telemetry-item">
              <span className="telemetry-label">3D Renderer</span>
              <span className="telemetry-value">{rendererStatus}</span>
            </div>
            <div className="telemetry-item">
              <span className="telemetry-label">3D Asset(s)</span>
              <span className="telemetry-value">{modelStatus}</span>
            </div>
            <div className="telemetry-item">
              <span className="telemetry-label">Handedness</span>
              <span className="telemetry-value">{latestFrame?.handedness ?? '—'}</span>
            </div>
            <div className="telemetry-item">
              <span className="telemetry-label">Delegate</span>
              <span className="telemetry-value">{delegate ?? '—'}</span>
            </div>
          </div>
        </div>

        <div className="panel-section">
          <h3>Privacy &amp; Fallback</h3>
          <ul className="panel-list">
            <li>Camera permission is requested only after you click Start Camera.</li>
            <li>Hand, face, and pose tracking run locally; no video leaves the browser.</li>
            <li>
              If camera access is unavailable, inspect any piece in the interactive 3D viewer.
            </li>
          </ul>
        </div>
      </aside>

      <SizeFinderModal
        open={sizerOpen}
        mode={category === 'ring' ? 'ring' : 'wrist'}
        ringDiameterMm={calibratedRingMm}
        wristWidthMm={calibratedWristMm}
        onApplyRingDiameter={setCalibratedRingMm}
        onApplyWristWidth={setCalibratedWristMm}
        onClose={() => {
          setSizerOpen(false);
        }}
      />

      <QrHandoffModal
        open={qrModalOpen}
        productName={activeAssetSpec.name}
        category={category}
        assetId={activeMetadata.assetId}
        metalPreset={metalPreset}
        onClose={() => {
          setQrModalOpen(false);
        }}
      />
    </div>
  );
}

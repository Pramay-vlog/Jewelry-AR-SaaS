import { act, render } from '@testing-library/react';
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { JewelryTrackingFrame } from '../tracking';
import { useJewelryRenderer } from './useRingRenderer';

const updateAnchorsMock = vi.fn();
const resizeMock = vi.fn();

vi.mock('./webglSupport', () => ({
  checkWebGLSupport: () => ({ supported: true, reason: null }),
}));

vi.mock('./ringLoader', () => ({
  SAMPLE_RING_ASSET: {
    id: 'sample-ring',
    name: 'Sample Ring',
    modelUrl: '/assets/rings/solitaire-gold.glb',
    scaleMultiplier: 1,
    axialOffsetRatio: 0,
  },
  createFallbackRingGroup: () => new THREE.Group(),
  disposeObject3D: vi.fn(),
  loadRingAsset: vi.fn().mockResolvedValue(new THREE.Group()),
}));

vi.mock('./ringScene', () => ({
  createRingSceneController: () => ({
    getRenderer: () => Object.create(THREE.WebGLRenderer.prototype) as THREE.WebGLRenderer,
    setRingObject: vi.fn(),
    setSlotObject: vi.fn(),
    retainOnlySlots: vi.fn(),
    setMetalPreset: vi.fn(),
    setSlotMetalPreset: vi.fn(),
    setLightingPreset: vi.fn(),
    setOcclusionEnabled: vi.fn(),
    resize: resizeMock,
    updateAnchor: vi.fn(),
    updateAnchors: updateAnchorsMock,
    dispose: vi.fn(),
  }),
}));

const SAMPLE_FRAME: JewelryTrackingFrame = {
  timestampMs: 1000,
  trackerKind: 'hand',
  handedness: 'Right',
  landmarks: [],
  anchors: [
    {
      slotId: 'primary',
      visible: true,
      position: { x: 0.4, y: 0.45, z: 0 },
      basis: {
        axis: { x: 0, y: -1, z: 0 },
        normal: { x: 0, y: 0, z: 1 },
        side: { x: 1, y: 0, z: 0 },
      },
      scaleReference: 0.25,
      scaleFactor: 0.255,
      occlusionProfile: 'ring',
    },
  ],
  ringAnchor: null,
};

function RendererHarness({
  canvasEl,
  videoEl,
}: {
  canvasEl: HTMLCanvasElement;
  videoEl: HTMLVideoElement;
}) {
  useJewelryRenderer({
    cameraStatus: 'active',
    facingMode: 'environment',
    videoRef: { current: videoEl },
    renderCanvasRef: { current: canvasEl },
    latestFrame: SAMPLE_FRAME,
    slots: [
      {
        slotId: 'primary',
        modelUrl: '/assets/rings/solitaire-gold.glb',
        scaleMultiplier: 1,
        axialOffsetRatio: 0,
      },
    ],
  });
  return null;
}

describe('useJewelryRenderer mobile resize and video metadata sync', () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });

  it('re-projects anchors when canvas resizes or mobile video loadedmetadata changes dimensions', async () => {
    let resizeCallback: ResizeObserverCallback | null = null;
    class MockResizeObserver {
      constructor(cb: ResizeObserverCallback) {
        resizeCallback = cb;
      }
      observe() {}
      disconnect() {}
      unobserve() {}
    }
    vi.stubGlobal('ResizeObserver', MockResizeObserver);

    let canvasWidth = 800;
    let canvasHeight = 600;
    const canvasEl = document.createElement('canvas');
    Object.defineProperty(canvasEl, 'clientWidth', { get: () => canvasWidth, configurable: true });
    Object.defineProperty(canvasEl, 'clientHeight', {
      get: () => canvasHeight,
      configurable: true,
    });

    let vidWidth = 1280;
    let vidHeight = 720;
    const videoEl = document.createElement('video');
    Object.defineProperty(videoEl, 'videoWidth', { get: () => vidWidth, configurable: true });
    Object.defineProperty(videoEl, 'videoHeight', { get: () => vidHeight, configurable: true });

    await act(async () => {
      render(<RendererHarness canvasEl={canvasEl} videoEl={videoEl} />);
      await Promise.resolve();
    });

    expect(updateAnchorsMock).toHaveBeenLastCalledWith(
      SAMPLE_FRAME.anchors,
      expect.objectContaining({
        canvasWidth: 800,
        canvasHeight: 600,
        videoWidth: 1280,
        videoHeight: 720,
      }),
      expect.anything(),
    );

    // Simulate mobile portrait transition + portrait video metadata arriving
    canvasWidth = 360;
    canvasHeight = 480;
    vidWidth = 720;
    vidHeight = 1280;

    act(() => {
      resizeCallback?.([], {} as ResizeObserver);
    });

    expect(resizeMock).toHaveBeenCalledWith(360, 480);
    expect(updateAnchorsMock).toHaveBeenLastCalledWith(
      SAMPLE_FRAME.anchors,
      expect.objectContaining({
        canvasWidth: 360,
        canvasHeight: 480,
        videoWidth: 720,
        videoHeight: 1280,
      }),
      expect.anything(),
    );

    vidWidth = 1080;
    vidHeight = 1920;
    act(() => {
      videoEl.dispatchEvent(new Event('loadedmetadata'));
    });

    expect(updateAnchorsMock).toHaveBeenLastCalledWith(
      SAMPLE_FRAME.anchors,
      expect.objectContaining({
        videoWidth: 1080,
        videoHeight: 1920,
      }),
      expect.anything(),
    );
  });
});

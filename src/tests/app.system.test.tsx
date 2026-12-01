import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GLB_MAGIC } from '../assets';

const {
  createMultiTrackerHandleMock,
  createRingSceneControllerMock,
  createFallbackViewerControllerMock,
  loadRingAssetMock,
  parseRingAssetBufferMock,
  checkWebGLSupportMock,
} = vi.hoisted(() => ({
  createMultiTrackerHandleMock: vi.fn(),
  createRingSceneControllerMock: vi.fn(),
  createFallbackViewerControllerMock: vi.fn(),
  loadRingAssetMock: vi.fn(),
  parseRingAssetBufferMock: vi.fn(),
  checkWebGLSupportMock: vi.fn(),
}));

vi.mock('../tracking/multiTrackerService', () => ({
  createMultiTrackerHandle: createMultiTrackerHandleMock,
  DEFAULT_FACE_LANDMARKER_MODEL_PATH: 'https://example.invalid/face.task',
  DEFAULT_POSE_LANDMARKER_MODEL_PATH: 'https://example.invalid/pose.task',
}));

vi.mock('../rendering/ringScene', () => ({
  createRingSceneController: createRingSceneControllerMock,
}));

vi.mock('../rendering/fallbackScene', () => ({
  createFallbackViewerController: createFallbackViewerControllerMock,
  VIEWER_POI_PRESETS: [
    { id: 'hero', label: 'Hero Angle', position: [0, 0.72, 2.25], target: [0, 0, 0] },
    { id: 'crown', label: 'Detail Close-Up', position: [0, 0.22, 1.48], target: [0, 0, 0.14] },
    { id: 'profile', label: 'Side Profile', position: [1.92, 0.34, 0.68], target: [0, 0, 0] },
  ],
}));

vi.mock('../rendering/webglSupport', () => ({
  checkWebGLSupport: checkWebGLSupportMock,
}));

vi.mock('../rendering/ringLoader', async () => {
  const actual =
    await vi.importActual<typeof import('../rendering/ringLoader')>('../rendering/ringLoader');
  return {
    ...actual,
    loadRingAsset: loadRingAssetMock,
    parseRingAssetBuffer: parseRingAssetBufferMock,
  };
});

import { App } from '../App';

function makeValidGlbBuffer(byteLength = 128): ArrayBuffer {
  const buffer = new ArrayBuffer(byteLength);
  const view = new DataView(buffer);
  view.setUint32(0, GLB_MAGIC, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, byteLength, true);
  return buffer;
}

describe('System, UAT & Smoke: Full App workflows', () => {
  let stopTrackMock: ReturnType<typeof vi.fn>;
  let disposeTrackingMock: ReturnType<typeof vi.fn>;
  let disposeRendererMock: ReturnType<typeof vi.fn>;
  let getUserMediaMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.stubGlobal('isSecureContext', true);
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);

    stopTrackMock = vi.fn();
    disposeTrackingMock = vi.fn();
    disposeRendererMock = vi.fn();
    getUserMediaMock = vi.fn();

    const track = {
      stop: stopTrackMock,
      addEventListener: vi.fn(),
      getSettings: () => ({ deviceId: 'cam-1', facingMode: 'environment' }),
    };
    const stream = {
      getTracks: () => [track],
      getVideoTracks: () => [track],
    } as unknown as MediaStream;

    getUserMediaMock.mockResolvedValue(stream);

    vi.stubGlobal('navigator', {
      mediaDevices: {
        getUserMedia: getUserMediaMock,
        enumerateDevices: vi
          .fn()
          .mockResolvedValue([{ kind: 'videoinput', deviceId: 'cam-1', label: 'Rear Cam' }]),
      },
    });

    const sampleMesh = new THREE.Mesh(
      new THREE.TorusGeometry(0.4, 0.06, 8, 16),
      new THREE.MeshStandardMaterial(),
    );
    const rawScene = new THREE.Group();
    rawScene.add(sampleMesh);

    checkWebGLSupportMock.mockReturnValue({ supported: true, reason: null });
    createRingSceneControllerMock.mockReturnValue({
      getRenderer: () => ({}),
      setRingObject: vi.fn(),
      setSlotObject: vi.fn(),
      retainOnlySlots: vi.fn(),
      setMetalPreset: vi.fn(),
      setSlotMetalPreset: vi.fn(),
      setLightingPreset: vi.fn(),
      setOcclusionEnabled: vi.fn(),
      resize: vi.fn(),
      updateAnchor: vi.fn(),
      updateAnchors: vi.fn(),
      dispose: disposeRendererMock,
    });
    createFallbackViewerControllerMock.mockReturnValue({
      getRenderer: () => ({}),
      setRingObject: vi.fn(),
      setMetalPreset: vi.fn(),
      setLightingPreset: vi.fn(),
      setAutoRotate: vi.fn(),
      setPanEnabled: vi.fn(),
      setPointOfInterest: vi.fn(),
      zoomBy: vi.fn(),
      resetView: vi.fn(),
      resize: vi.fn(),
      dispose: vi.fn(),
    });
    loadRingAssetMock.mockResolvedValue(new THREE.Group());
    parseRingAssetBufferMock.mockResolvedValue({
      root: rawScene.clone(true),
      rawScene,
    });
    createMultiTrackerHandleMock.mockResolvedValue({
      kind: 'hand',
      delegate: 'GPU',
      detectVideoFrame: vi.fn().mockReturnValue(null),
      dispose: disposeTrackingMock,
    });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        arrayBuffer: async () => Promise.resolve(makeValidGlbBuffer()),
      }),
    );
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('UAT-1: releases active camera, tracker, and WebGL resources when switching to Asset QA view', async () => {
    const user = userEvent.setup();
    render(<App />);

    // Smoke: initial render shows Try-On view without requesting camera
    expect(
      screen.getByRole('heading', { level: 1, name: 'Jewelry AR Try-On' }),
    ).toBeInTheDocument();
    expect(getUserMediaMock).not.toHaveBeenCalled();

    const startButtons = screen.getAllByRole('button', { name: 'Start Camera' });
    const primaryStart = startButtons[0];
    if (!primaryStart) {
      throw new Error('Expected Start Camera button');
    }
    await user.click(primaryStart);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Stop Camera' })).toBeInTheDocument();
    });

    // Switch to Asset QA tab
    await user.click(screen.getByRole('button', { name: 'Asset QA' }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 2, name: /Asset QA/i })).toBeInTheDocument();
    });

    expect(stopTrackMock).toHaveBeenCalledTimes(1);
    expect(disposeTrackingMock).toHaveBeenCalledTimes(1);
    expect(disposeRendererMock).toHaveBeenCalledTimes(1);

    // Switch back to Ring Try-On
    await user.click(screen.getByRole('button', { name: 'Ring Try-On' }));
    expect(
      screen.getByRole('heading', { level: 2, name: 'Camera Try-On Stage' }),
    ).toBeInTheDocument();
  });
});

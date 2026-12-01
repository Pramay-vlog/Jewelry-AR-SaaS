import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const {
  createMultiTrackerHandleMock,
  createRingSceneControllerMock,
  createFallbackViewerControllerMock,
  loadRingAssetMock,
  checkWebGLSupportMock,
} = vi.hoisted(() => ({
  createMultiTrackerHandleMock: vi.fn(),
  createRingSceneControllerMock: vi.fn(),
  createFallbackViewerControllerMock: vi.fn(),
  loadRingAssetMock: vi.fn(),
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
  };
});

import { TryOnStage } from './TryOnStage';

function createMockStream(facingMode: 'user' | 'environment' = 'environment') {
  const stop = vi.fn();
  const track = {
    stop,
    addEventListener: vi.fn(),
    getSettings: () => ({ deviceId: 'cam-1', facingMode }),
  };

  const stream = {
    getTracks: () => [track],
    getVideoTracks: () => [track],
  } as unknown as MediaStream;

  return { stream, stop };
}

async function clickPrimaryStartCamera(user: ReturnType<typeof userEvent.setup>) {
  const startButtons = screen.getAllByRole('button', { name: 'Start Camera' });
  const primaryStart = startButtons[0];
  if (!primaryStart) {
    throw new Error('Expected Start Camera button');
  }
  await user.click(primaryStart);
}

describe('TryOnStage', () => {
  let disposeControllerMock: ReturnType<typeof vi.fn>;
  let setSlotObjectMock: ReturnType<typeof vi.fn>;
  let retainOnlySlotsMock: ReturnType<typeof vi.fn>;
  let setMetalPresetMock: ReturnType<typeof vi.fn>;
  let setLightingPresetMock: ReturnType<typeof vi.fn>;
  let setOcclusionEnabledMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.stubGlobal('isSecureContext', true);
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);

    disposeControllerMock = vi.fn();
    setSlotObjectMock = vi.fn();
    retainOnlySlotsMock = vi.fn();
    setMetalPresetMock = vi.fn();
    setLightingPresetMock = vi.fn();
    setOcclusionEnabledMock = vi.fn();

    checkWebGLSupportMock.mockReturnValue({ supported: true, reason: null });
    createRingSceneControllerMock.mockReturnValue({
      getRenderer: () => ({}),
      setRingObject: vi.fn(),
      setSlotObject: setSlotObjectMock,
      retainOnlySlots: retainOnlySlotsMock,
      setMetalPreset: setMetalPresetMock,
      setSlotMetalPreset: vi.fn(),
      setLightingPreset: setLightingPresetMock,
      setOcclusionEnabled: setOcclusionEnabledMock,
      resize: vi.fn(),
      updateAnchor: vi.fn(),
      updateAnchors: vi.fn(),
      dispose: disposeControllerMock,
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

    createMultiTrackerHandleMock.mockImplementation(async (kind: 'hand' | 'face' | 'pose') =>
      Promise.resolve({
        kind,
        delegate: 'GPU',
        detectVideoFrame: vi.fn().mockReturnValue(null),
        dispose: vi.fn(),
      }),
    );
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('does not request camera, tracking, or 3D rendering on initial mount', () => {
    const getUserMedia = vi.fn();
    vi.stubGlobal('navigator', {
      mediaDevices: {
        getUserMedia,
        enumerateDevices: vi.fn().mockResolvedValue([]),
      },
    });

    render(<TryOnStage />);

    expect(getUserMedia).not.toHaveBeenCalled();
    expect(createMultiTrackerHandleMock).not.toHaveBeenCalled();
    expect(createRingSceneControllerMock).not.toHaveBeenCalled();
    expect(screen.getAllByRole('button', { name: 'Start Camera' }).length).toBeGreaterThan(0);
  });

  it('initializes tracking + 3D GLB asset on start and disposes both on stop', async () => {
    const user = userEvent.setup();
    const { stream, stop } = createMockStream('environment');
    const disposeTracking = vi.fn();
    createMultiTrackerHandleMock.mockResolvedValue({
      kind: 'hand',
      delegate: 'GPU',
      detectVideoFrame: vi.fn().mockReturnValue(null),
      dispose: disposeTracking,
    });

    const getUserMedia = vi.fn().mockResolvedValue(stream);
    const enumerateDevices = vi
      .fn()
      .mockResolvedValue([{ kind: 'videoinput', deviceId: 'cam-1', label: 'Rear Camera' }]);

    vi.stubGlobal('navigator', {
      mediaDevices: { getUserMedia, enumerateDevices },
    });

    render(<TryOnStage />);

    const startButtons = screen.getAllByRole('button', { name: 'Start Camera' });
    const primaryStart = startButtons[0];
    if (!primaryStart) {
      throw new Error('Expected Start Camera button');
    }
    await user.click(primaryStart);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Stop Camera' })).toBeInTheDocument();
      expect(createMultiTrackerHandleMock).toHaveBeenCalledWith('hand');
      expect(createRingSceneControllerMock).toHaveBeenCalledTimes(1);
      expect(loadRingAssetMock).toHaveBeenCalledWith(
        '/assets/rings/solitaire-gold.glb',
        expect.any(Object),
      );
      expect(setSlotObjectMock).toHaveBeenCalledWith(
        'primary',
        expect.any(THREE.Group),
        'yellow-gold',
      );
    });

    await user.click(screen.getByRole('button', { name: 'Stop Camera' }));

    expect(stop).toHaveBeenCalledTimes(1);
    expect(disposeTracking).toHaveBeenCalledTimes(1);
    expect(disposeControllerMock).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('status')).toHaveTextContent(/stopped/i);
  });

  it('switches across Earrings, Bracelets Stacking, Necklaces, Watches, and Watch Set categories', async () => {
    const user = userEvent.setup();
    const { stream } = createMockStream('user');

    vi.stubGlobal('navigator', {
      mediaDevices: {
        getUserMedia: vi.fn().mockResolvedValue(stream),
        enumerateDevices: vi.fn().mockResolvedValue([]),
      },
    });

    render(<TryOnStage />);

    await clickPrimaryStartCamera(user);

    // 1. Earrings -> face tracker + 2 ear slots
    await user.click(screen.getByRole('button', { name: 'Earrings' }));
    await waitFor(() => {
      expect(createMultiTrackerHandleMock).toHaveBeenCalledWith('face');
      expect(setSlotObjectMock).toHaveBeenCalledWith(
        'left-ear',
        expect.any(THREE.Group),
        'yellow-gold',
      );
      expect(setSlotObjectMock).toHaveBeenCalledWith(
        'right-ear',
        expect.any(THREE.Group),
        'yellow-gold',
      );
    });

    // 2. Bracelets Stacking -> hand tracker + stack count control
    await user.click(screen.getByRole('button', { name: 'Bracelets Stacking' }));
    expect(screen.getByLabelText('Stack count')).toBeInTheDocument();
    await waitFor(() => {
      expect(loadRingAssetMock).toHaveBeenCalledWith(
        '/assets/bracelets/tennis-bangle.glb',
        expect.any(Object),
      );
    });

    // 3. Necklaces -> pose tracker
    await user.click(screen.getByRole('button', { name: 'Necklaces' }));
    await waitFor(() => {
      expect(createMultiTrackerHandleMock).toHaveBeenCalledWith('pose');
      expect(loadRingAssetMock).toHaveBeenCalledWith(
        '/assets/necklaces/pendant-chain.glb',
        expect.any(Object),
      );
    });

    // 4. Watches -> hand tracker + chronograph GLB
    await user.click(screen.getByRole('button', { name: 'Watches' }));
    await waitFor(() => {
      expect(loadRingAssetMock).toHaveBeenCalledWith(
        '/assets/watches/classic-chronograph.glb',
        expect.any(Object),
      );
    });

    // 5. Watch Set -> companion bracelets selector
    await user.click(screen.getByRole('button', { name: 'Watch Set' }));
    expect(screen.getByLabelText('Companion bracelets')).toBeInTheDocument();
  });

  it('falls back to procedural 3D ring when GLB asset fails to load', async () => {
    const user = userEvent.setup();
    const { stream } = createMockStream('environment');
    loadRingAssetMock.mockRejectedValueOnce(new Error('404 Not Found'));

    vi.stubGlobal('navigator', {
      mediaDevices: {
        getUserMedia: vi.fn().mockResolvedValue(stream),
        enumerateDevices: vi.fn().mockResolvedValue([]),
      },
    });

    render(<TryOnStage />);

    await clickPrimaryStartCamera(user);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/built-in 3D/i);
    expect(setSlotObjectMock).toHaveBeenCalledTimes(1);
  });

  it('updates target finger selection in the sample ring panel', async () => {
    const user = userEvent.setup();
    vi.stubGlobal('navigator', {
      mediaDevices: {
        getUserMedia: vi.fn(),
        enumerateDevices: vi.fn().mockResolvedValue([]),
      },
    });

    render(<TryOnStage />);

    await user.selectOptions(screen.getByLabelText('Target finger'), 'index');
    expect(screen.getByText(/Target: Index finger/)).toBeInTheDocument();
  });

  it('switches metal finish and lighting presets in the active 3D scene', async () => {
    const user = userEvent.setup();
    const { stream } = createMockStream('environment');

    vi.stubGlobal('navigator', {
      mediaDevices: {
        getUserMedia: vi.fn().mockResolvedValue(stream),
        enumerateDevices: vi.fn().mockResolvedValue([]),
      },
    });

    render(<TryOnStage />);

    await clickPrimaryStartCamera(user);

    await waitFor(() => {
      expect(createRingSceneControllerMock).toHaveBeenCalledTimes(1);
    });

    const roseGoldButton = screen.getByRole('button', { name: '18k Rose Gold' });
    await user.click(roseGoldButton);
    expect(roseGoldButton).toHaveAttribute('aria-pressed', 'true');
    expect(setMetalPresetMock).toHaveBeenCalledWith('rose-gold');

    await user.selectOptions(screen.getByLabelText('Lighting'), 'warm-daylight');
    expect(setLightingPresetMock).toHaveBeenCalledWith('warm-daylight');
  });

  it('shows tracker retry banner when tracker fails to initialize', async () => {
    const user = userEvent.setup();
    const { stream } = createMockStream('environment');
    createMultiTrackerHandleMock.mockRejectedValueOnce(new Error('WASM load failed'));

    vi.stubGlobal('navigator', {
      mediaDevices: {
        getUserMedia: vi.fn().mockResolvedValue(stream),
        enumerateDevices: vi.fn().mockResolvedValue([]),
      },
    });

    render(<TryOnStage />);

    await clickPrimaryStartCamera(user);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/WASM load failed/i);
    expect(screen.getByRole('button', { name: 'Retry Tracker' })).toBeInTheDocument();
  });

  it('shows an accessible error state and retry option when permission is denied', async () => {
    const user = userEvent.setup();
    const getUserMedia = vi
      .fn()
      .mockRejectedValue(new DOMException('Permission denied', 'NotAllowedError'));

    vi.stubGlobal('navigator', {
      mediaDevices: {
        getUserMedia,
        enumerateDevices: vi.fn().mockResolvedValue([]),
      },
    });

    render(<TryOnStage />);

    await clickPrimaryStartCamera(user);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/permission denied/i);
    expect(screen.getByRole('button', { name: 'Try Again' })).toBeInTheDocument();
  });

  it('shows unsupported fallback state with interactive 3D preview when page is not in a secure context', () => {
    vi.stubGlobal('isSecureContext', false);

    render(<TryOnStage />);

    expect(screen.getByRole('alert')).toHaveTextContent(/HTTPS required/i);
    expect(screen.getByRole('button', { name: 'Start Camera' })).toBeDisabled();
    expect(createFallbackViewerControllerMock).toHaveBeenCalledTimes(1);
  });

  it('allows opening and closing the 3D turntable preview while camera is idle', async () => {
    const user = userEvent.setup();
    vi.stubGlobal('navigator', {
      mediaDevices: {
        getUserMedia: vi.fn(),
        enumerateDevices: vi.fn().mockResolvedValue([]),
      },
    });

    render(<TryOnStage />);

    await user.click(screen.getByRole('button', { name: 'Inspect 3D Model' }));
    expect(createFallbackViewerControllerMock).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Close 3D Preview' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Close 3D Preview' }));
    expect(screen.getByRole('button', { name: 'Inspect 3D Model' })).toBeInTheDocument();
  });

  it('switches product styles from the catalog and applies manifest metal preset', async () => {
    const user = userEvent.setup();
    vi.stubGlobal('navigator', {
      mediaDevices: {
        getUserMedia: vi.fn(),
        enumerateDevices: vi.fn().mockResolvedValue([]),
      },
    });

    render(<TryOnStage />);

    await user.selectOptions(screen.getByLabelText('Product style'), 'eternity-pave-01');
    expect(
      screen.getByRole('heading', { level: 3, name: 'Eternity Pavé Band' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '18k White Gold' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('supports Multi-Finger ring stacking and Depth Occlusion toggles', async () => {
    const user = userEvent.setup();
    const { stream } = createMockStream();
    vi.stubGlobal('navigator', {
      mediaDevices: {
        getUserMedia: vi.fn().mockResolvedValue(stream),
        enumerateDevices: vi.fn().mockResolvedValue([]),
      },
    });

    render(<TryOnStage />);
    await clickPrimaryStartCamera(user);

    await waitFor(() => {
      expect(setOcclusionEnabledMock).toHaveBeenLastCalledWith(true);
    });

    await user.click(screen.getByRole('checkbox', { name: 'Depth Occlusion' }));
    expect(setOcclusionEnabledMock).toHaveBeenLastCalledWith(false);

    await user.click(screen.getByRole('button', { name: 'Multi-Finger' }));
    await user.click(screen.getByRole('button', { name: 'Middle finger' }));

    await waitFor(() => {
      expect(retainOnlySlotsMock).toHaveBeenCalledWith(['ring-ring', 'ring-index', 'ring-middle']);
    });

    await user.selectOptions(screen.getByLabelText('Index finger style'), 'halo-rose-01');
    await waitFor(() => {
      expect(loadRingAssetMock).toHaveBeenCalledWith(
        '/assets/rings/halo-rose.glb',
        expect.any(Object),
      );
    });
  });

  it('opens Ring Sizer and Wrist Sizer dialogs and applies watch case size presets', async () => {
    const user = userEvent.setup();
    vi.stubGlobal('navigator', {
      mediaDevices: {
        getUserMedia: vi.fn(),
        enumerateDevices: vi.fn().mockResolvedValue([]),
      },
    });

    render(<TryOnStage />);

    await user.click(screen.getByRole('button', { name: /Ring Sizer \(US 7 · 17\.3 mm\)/i }));
    expect(screen.getByRole('dialog', { name: 'Interactive Ring Sizer' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Increase finger diameter' }));
    await user.click(screen.getByRole('button', { name: 'Apply Calibration to Try-On' }));
    expect(
      screen.getByRole('button', { name: /Ring Sizer \(US 7\.5 · 17\.8 mm\)/i }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Watches' }));
    const case44 = screen.getByRole('button', { name: '44 mm' });
    await user.click(case44);
    expect(case44).toHaveAttribute('aria-pressed', 'true');

    await user.click(screen.getByRole('button', { name: /Wrist Sizer \(52 mm\)/i }));
    expect(screen.getByRole('dialog', { name: 'Interactive Wrist Sizer' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Decrease wrist width' }));
    await user.click(screen.getByRole('button', { name: 'Apply Calibration to Try-On' }));
    expect(screen.getByRole('button', { name: /Wrist Sizer \(51 mm\)/i })).toBeInTheDocument();
  });

  it('supports Studio Model and Upload Photo try-on modes plus Compare toggle and releases camera on switch', async () => {
    const user = userEvent.setup();
    const { stream, stop } = createMockStream();
    const getUserMedia = vi.fn().mockResolvedValue(stream);
    vi.stubGlobal('navigator', {
      mediaDevices: {
        getUserMedia,
        enumerateDevices: vi.fn().mockResolvedValue([]),
      },
    });

    render(<TryOnStage />);

    // Switching straight to Choose Model must initialize 3D overlay without requesting camera permission
    await user.click(screen.getByRole('button', { name: 'Choose Model' }));
    expect(getUserMedia).not.toHaveBeenCalled();
    expect(screen.getByAltText(/Studio Dorsal Hand/i)).toBeInTheDocument();
    await waitFor(() => {
      expect(createRingSceneControllerMock).toHaveBeenCalledTimes(1);
    });

    // Compare mode toggle reveals Before / After split slider
    await user.click(screen.getByRole('button', { name: 'Compare' }));
    expect(screen.getByLabelText('Before / After split')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Exit Compare' }));

    // Starting live camera and then switching to Choose Model stops active hardware tracks
    await clickPrimaryStartCamera(user);
    await waitFor(() => {
      expect(getUserMedia).toHaveBeenCalledTimes(1);
    });

    await user.click(screen.getByRole('button', { name: 'Choose Model' }));
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it('opens Continue on Mobile (QR) modal and updates deep-linked destination URLs', async () => {
    const user = userEvent.setup();
    vi.stubGlobal('navigator', {
      mediaDevices: {
        getUserMedia: vi.fn(),
        enumerateDevices: vi.fn().mockResolvedValue([]),
      },
      clipboard: {
        writeText: vi.fn().mockResolvedValue(undefined),
      },
    });

    render(<TryOnStage />);

    await user.click(screen.getByRole('button', { name: 'Watches' }));
    await user.click(screen.getByRole('button', { name: 'Try on Mobile (QR)' }));

    expect(screen.getByRole('dialog', { name: 'Continue on Mobile (QR)' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /QR code/i })).toBeInTheDocument();

    const urlInput = screen.getByLabelText<HTMLInputElement>('Shareable try-on link');
    expect(urlInput.value).toContain('category=watch');
    expect(urlInput.value).toContain('mode=vto');

    await user.click(screen.getByRole('button', { name: 'Mobile 3D Viewer' }));
    expect(urlInput.value).toContain('mode=3d');

    await user.click(screen.getByRole('button', { name: 'Copy Link' }));
    expect(screen.getByRole('button', { name: 'Copied' })).toBeInTheDocument();
  });
});

import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { createFallbackViewerControllerMock, loadRingAssetMock, checkWebGLSupportMock } = vi.hoisted(
  () => ({
    createFallbackViewerControllerMock: vi.fn(),
    loadRingAssetMock: vi.fn(),
    checkWebGLSupportMock: vi.fn(),
  }),
);

vi.mock('../rendering', async () => {
  const actual = await vi.importActual<typeof import('../rendering')>('../rendering');
  return {
    ...actual,
    createFallbackViewerController: createFallbackViewerControllerMock,
    loadRingAsset: loadRingAssetMock,
    checkWebGLSupport: checkWebGLSupportMock,
  };
});

import { SAMPLE_RING_ASSET } from '../rendering';
import { FallbackRingViewer } from './FallbackRingViewer';

describe('FallbackRingViewer', () => {
  let setAutoRotateMock: ReturnType<typeof vi.fn>;
  let setPanEnabledMock: ReturnType<typeof vi.fn>;
  let setPointOfInterestMock: ReturnType<typeof vi.fn>;
  let zoomByMock: ReturnType<typeof vi.fn>;
  let resetViewMock: ReturnType<typeof vi.fn>;
  let disposeMock: ReturnType<typeof vi.fn>;
  let setRingObjectMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    setAutoRotateMock = vi.fn();
    setPanEnabledMock = vi.fn();
    setPointOfInterestMock = vi.fn();
    zoomByMock = vi.fn();
    resetViewMock = vi.fn();
    disposeMock = vi.fn();
    setRingObjectMock = vi.fn();

    checkWebGLSupportMock.mockReturnValue({ supported: true, reason: null });
    loadRingAssetMock.mockResolvedValue(new THREE.Group());
    createFallbackViewerControllerMock.mockReturnValue({
      getRenderer: () => ({}),
      setRingObject: setRingObjectMock,
      setMetalPreset: vi.fn(),
      setLightingPreset: vi.fn(),
      setAutoRotate: setAutoRotateMock,
      setPanEnabled: setPanEnabledMock,
      setPointOfInterest: setPointOfInterestMock,
      zoomBy: zoomByMock,
      resetView: resetViewMock,
      resize: vi.fn(),
      dispose: disposeMock,
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  it('mounts 3D turntable, toggles spin, resets view, and disposes on unmount', async () => {
    const user = userEvent.setup();

    const { unmount } = render(
      <FallbackRingViewer
        asset={SAMPLE_RING_ASSET}
        metalPreset="yellow-gold"
        lightingPreset="studio"
      />,
    );

    await waitFor(() => {
      expect(createFallbackViewerControllerMock).toHaveBeenCalledTimes(1);
      expect(setRingObjectMock).toHaveBeenCalledTimes(1);
    });

    const spinBtn = screen.getByRole('button', { name: 'Pause Spin' });
    expect(spinBtn).toHaveAttribute('aria-pressed', 'true');
    await user.click(spinBtn);
    expect(setAutoRotateMock).toHaveBeenLastCalledWith(false);
    expect(screen.getByRole('button', { name: 'Auto-Spin' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );

    await user.click(screen.getByRole('button', { name: 'Reset View' }));
    expect(resetViewMock).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: /Select point of interest 2/i }));
    expect(setPointOfInterestMock).toHaveBeenCalledWith('crown');

    await user.click(screen.getByRole('button', { name: 'Toggle move object' }));
    expect(setPanEnabledMock).toHaveBeenLastCalledWith(true);

    await user.click(screen.getByRole('button', { name: 'Zoom in 3D view' }));
    expect(zoomByMock).toHaveBeenCalledWith(0.8);

    await user.click(screen.getByRole('button', { name: 'Zoom out 3D view' }));
    expect(zoomByMock).toHaveBeenCalledWith(1.25);

    unmount();
    expect(disposeMock).toHaveBeenCalledTimes(1);
  });

  it('triggers Try-On switch callback when provided', async () => {
    const user = userEvent.setup();
    const onSwitchToTryOn = vi.fn();

    render(
      <FallbackRingViewer
        asset={SAMPLE_RING_ASSET}
        metalPreset="yellow-gold"
        lightingPreset="studio"
        onSwitchToTryOn={onSwitchToTryOn}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Try-On' }));
    expect(onSwitchToTryOn).toHaveBeenCalledTimes(1);
  });

  it('pauses auto-spin by default when prefers-reduced-motion is enabled', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(prefers-reduced-motion: reduce)',
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));

    render(
      <FallbackRingViewer
        asset={SAMPLE_RING_ASSET}
        metalPreset="yellow-gold"
        lightingPreset="studio"
      />,
    );

    expect(createFallbackViewerControllerMock).toHaveBeenCalledWith(
      expect.any(HTMLCanvasElement),
      false,
    );
    expect(screen.getByRole('button', { name: 'Auto-Spin' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    vi.unstubAllGlobals();
  });

  it('renders static SVG product fallback when WebGL is unavailable', () => {
    checkWebGLSupportMock.mockReturnValue({
      supported: false,
      reason: 'WebGL disabled',
    });

    render(
      <FallbackRingViewer
        asset={SAMPLE_RING_ASSET}
        metalPreset="platinum"
        lightingPreset="studio"
      />,
    );

    expect(
      screen.getByRole('img', { name: /Classic Solitaire Band in Platinum 950/i }),
    ).toBeInTheDocument();
    expect(createFallbackViewerControllerMock).not.toHaveBeenCalled();
  });
});

import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GLB_MAGIC } from '../assets';

const { createFallbackViewerControllerMock, parseRingAssetBufferMock, checkWebGLSupportMock } =
  vi.hoisted(() => ({
    createFallbackViewerControllerMock: vi.fn(),
    parseRingAssetBufferMock: vi.fn(),
    checkWebGLSupportMock: vi.fn(),
  }));

vi.mock('../rendering', async () => {
  const actual = await vi.importActual<typeof import('../rendering')>('../rendering');
  return {
    ...actual,
    createFallbackViewerController: createFallbackViewerControllerMock,
    parseRingAssetBuffer: parseRingAssetBufferMock,
    checkWebGLSupport: checkWebGLSupportMock,
  };
});

import { AssetQaPanel } from './AssetQaPanel';

function makeValidGlbBuffer(byteLength = 128): ArrayBuffer {
  const buffer = new ArrayBuffer(byteLength);
  const view = new DataView(buffer);
  view.setUint32(0, GLB_MAGIC, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, byteLength, true);
  return buffer;
}

describe('AssetQaPanel', () => {
  beforeEach(() => {
    const sampleMesh = new THREE.Mesh(
      new THREE.TorusGeometry(0.4, 0.06, 12, 24),
      new THREE.MeshStandardMaterial(),
    );
    const rawScene = new THREE.Group();
    rawScene.add(sampleMesh);

    checkWebGLSupportMock.mockReturnValue({ supported: true, reason: null });
    createFallbackViewerControllerMock.mockReturnValue({
      getRenderer: () => ({}),
      setRingObject: vi.fn(),
      setMetalPreset: vi.fn(),
      setLightingPreset: vi.fn(),
      setAutoRotate: vi.fn(),
      resetView: vi.fn(),
      resize: vi.fn(),
      dispose: vi.fn(),
    });
    parseRingAssetBufferMock.mockResolvedValue({
      root: rawScene.clone(true),
      rawScene,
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

  it('fetches and validates the sample GLB asset on mount', async () => {
    render(<AssetQaPanel />);

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(/Passed GLB validation/i);
    });

    expect(screen.getByText('1 / 1')).toBeInTheDocument();
  });

  it('validates editable metadata JSON and surfaces errors on invalid fields', async () => {
    const user = userEvent.setup();
    render(<AssetQaPanel />);

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(/Passed GLB validation/i);
    });

    const textarea = screen.getByLabelText('Asset Metadata JSON Validator');
    await user.clear(textarea);
    await user.type(textarea, 'not-valid-json');
    expect(screen.getByRole('alert')).toHaveTextContent(/JSON syntax error/i);

    await user.clear(textarea);
    await user.type(textarea, '{{"assetId": ""}');
    expect(screen.getByRole('alert')).toHaveTextContent(/assetId must be a non-empty string/i);
  });
});

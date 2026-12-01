import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkCameraSupport } from '../camera';
import { checkWebGLSupport } from '../rendering';
import { projectNormalizedPointToCoverCanvas } from '../tracking';

describe('Compatibility Matrix: Browser APIs & Viewports', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('gracefully detects missing MediaDevices (older WebViews / restricted contexts)', () => {
    vi.stubGlobal('isSecureContext', true);
    vi.stubGlobal('navigator', { mediaDevices: undefined });

    const support = checkCameraSupport();
    expect(support.supported).toBe(false);
    expect(support.error?.code).toBe('unsupported-browser');
  });

  it('gracefully detects insecure HTTP context on mobile LAN testing', () => {
    vi.stubGlobal('isSecureContext', false);
    const support = checkCameraSupport();
    expect(support.supported).toBe(false);
    expect(support.error?.code).toBe('insecure-context');
  });

  it('supports WebGL1 fallback when WebGL2 is unavailable', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((contextId: string) => {
      if (contextId === 'webgl') {
        return {} as WebGLRenderingContext;
      }
      return null;
    });

    const webgl = checkWebGLSupport();
    expect(webgl.supported).toBe(true);
  });

  it('projects landmarks accurately across both mobile portrait (375x500) and desktop landscape (960x720)', () => {
    const mobilePoint = projectNormalizedPointToCoverCanvas(0.5, 0.5, {
      videoWidth: 1280,
      videoHeight: 720,
      canvasWidth: 375,
      canvasHeight: 500,
      mirrored: false,
    });
    expect(mobilePoint.x).toBeCloseTo(187.5, 3);
    expect(mobilePoint.y).toBeCloseTo(250, 3);

    const desktopPoint = projectNormalizedPointToCoverCanvas(0.5, 0.5, {
      videoWidth: 1280,
      videoHeight: 720,
      canvasWidth: 960,
      canvasHeight: 720,
      mirrored: true,
    });
    expect(desktopPoint.x).toBeCloseTo(480, 3);
    expect(desktopPoint.y).toBeCloseTo(360, 3);
  });
});

import type { RendererSupportResult } from './types';

export function checkWebGLSupport(): RendererSupportResult {
  if (typeof document === 'undefined') {
    return {
      supported: false,
      reason: 'WebGL rendering requires a browser DOM environment.',
    };
  }

  try {
    const probeCanvas = document.createElement('canvas');
    const gl =
      probeCanvas.getContext('webgl2') ??
      probeCanvas.getContext('webgl') ??
      probeCanvas.getContext('experimental-webgl');

    if (!gl) {
      return {
        supported: false,
        reason: 'WebGL is unavailable or disabled in this browser. Using 2D/preview fallback.',
      };
    }

    return { supported: true, reason: null };
  } catch {
    return {
      supported: false,
      reason: 'WebGL initialization is blocked in this browser context.',
    };
  }
}

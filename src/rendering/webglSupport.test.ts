import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkWebGLSupport } from './webglSupport';

describe('checkWebGLSupport', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('reports unsupported when canvas returns no WebGL context', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);

    const result = checkWebGLSupport();
    expect(result.supported).toBe(false);
    expect(result.reason).toMatch(/WebGL is unavailable/i);
  });

  it('reports supported when webgl2 context is available', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((contextId: string) => {
      if (contextId === 'webgl2') {
        return {} as WebGL2RenderingContext;
      }
      return null;
    });

    const result = checkWebGLSupport();
    expect(result.supported).toBe(true);
    expect(result.reason).toBeNull();
  });
});

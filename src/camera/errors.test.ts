import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkCameraSupport, mapCameraError } from './errors';

describe('checkCameraSupport', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('reports unsupported when context is not secure', () => {
    vi.stubGlobal('isSecureContext', false);

    const result = checkCameraSupport();

    expect(result.supported).toBe(false);
    expect(result.error?.code).toBe('insecure-context');
    expect(result.error?.recoverable).toBe(false);
  });

  it('reports unsupported when navigator.mediaDevices.getUserMedia is missing', () => {
    vi.stubGlobal('isSecureContext', true);
    vi.stubGlobal('navigator', {});

    const result = checkCameraSupport();

    expect(result.supported).toBe(false);
    expect(result.error?.code).toBe('unsupported-browser');
  });

  it('reports supported when secure context and getUserMedia are available', () => {
    vi.stubGlobal('isSecureContext', true);
    vi.stubGlobal('navigator', {
      mediaDevices: {
        getUserMedia: vi.fn(),
      },
    });

    const result = checkCameraSupport();

    expect(result.supported).toBe(true);
    expect(result.error).toBeNull();
  });
});

describe('mapCameraError', () => {
  it('maps NotAllowedError to recoverable permission-denied', () => {
    const info = mapCameraError(new DOMException('Denied', 'NotAllowedError'));
    expect(info.code).toBe('permission-denied');
    expect(info.recoverable).toBe(true);
  });

  it('maps NotFoundError to device-not-found', () => {
    const info = mapCameraError(new DOMException('Missing', 'NotFoundError'));
    expect(info.code).toBe('device-not-found');
    expect(info.recoverable).toBe(true);
  });

  it('maps NotReadableError to device-in-use', () => {
    const info = mapCameraError(new DOMException('Busy', 'NotReadableError'));
    expect(info.code).toBe('device-in-use');
    expect(info.recoverable).toBe(true);
  });

  it('maps OverconstrainedError to overconstrained', () => {
    const info = mapCameraError(new DOMException('Too strict', 'OverconstrainedError'));
    expect(info.code).toBe('overconstrained');
    expect(info.recoverable).toBe(true);
  });

  it('maps SecurityError to non-recoverable insecure-context', () => {
    const info = mapCameraError(new DOMException('Blocked', 'SecurityError'));
    expect(info.code).toBe('insecure-context');
    expect(info.recoverable).toBe(false);
  });

  it('handles non-Error values safely', () => {
    const info = mapCameraError('unexpected failure');
    expect(info.code).toBe('unknown');
    expect(info.recoverable).toBe(true);
  });
});

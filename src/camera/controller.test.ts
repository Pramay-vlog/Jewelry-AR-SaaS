import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildVideoConstraints,
  getOrientationAwareIdealDimensions,
  listVideoInputDevices,
  startCameraStream,
  stopCameraStream,
} from './controller';

describe('camera controller', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('builds default environment facing constraints without audio', () => {
    const constraints = buildVideoConstraints();
    expect(constraints).toEqual({
      audio: false,
      video: {
        width: { ideal: 1280 },
        height: { ideal: 720 },
        facingMode: { ideal: 'environment' },
      },
    });
  });

  it('prefers exact deviceId over facingMode when deviceId is provided', () => {
    const constraints = buildVideoConstraints({
      facingMode: 'user',
      deviceId: 'cam-123',
    });

    expect(constraints).toEqual({
      audio: false,
      video: {
        width: { ideal: 1280 },
        height: { ideal: 720 },
        deviceId: { exact: 'cam-123' },
      },
    });
  });

  it('falls back to generic video constraints on OverconstrainedError', async () => {
    const mockStream = { getTracks: () => [] } as unknown as MediaStream;
    const getUserMedia = vi
      .fn()
      .mockRejectedValueOnce(new DOMException('Overconstrained', 'OverconstrainedError'))
      .mockResolvedValueOnce(mockStream);

    vi.stubGlobal('isSecureContext', true);
    vi.stubGlobal('navigator', {
      mediaDevices: { getUserMedia },
    });

    const stream = await startCameraStream({ facingMode: 'environment' });

    expect(stream).toBe(mockStream);
    expect(getUserMedia).toHaveBeenCalledTimes(2);
    expect(getUserMedia).toHaveBeenNthCalledWith(2, { audio: false, video: true });
  });

  it('stops every media track and detaches video element srcObject', () => {
    const stopA = vi.fn();
    const stopB = vi.fn();
    const mockStream = {
      getTracks: () => [{ stop: stopA }, { stop: stopB }],
    } as unknown as MediaStream;

    const pause = vi.fn();
    const mockVideo = {
      srcObject: mockStream,
      pause,
    } as unknown as HTMLVideoElement;

    stopCameraStream(mockStream, mockVideo);

    expect(stopA).toHaveBeenCalledTimes(1);
    expect(stopB).toHaveBeenCalledTimes(1);
    expect(pause).toHaveBeenCalledTimes(1);
    expect(mockVideo.srcObject).toBeNull();
  });

  it('filters enumerated devices to videoinput and assigns fallback labels', async () => {
    const enumerateDevices = vi.fn().mockResolvedValue([
      { kind: 'audioinput', deviceId: 'mic-1', label: 'Built-in Mic' },
      { kind: 'videoinput', deviceId: 'cam-1', label: 'Back Camera' },
      { kind: 'videoinput', deviceId: 'cam-2', label: '  ' },
    ]);

    vi.stubGlobal('navigator', {
      mediaDevices: { enumerateDevices },
    });

    const devices = await listVideoInputDevices();
    expect(devices).toEqual([
      { deviceId: 'cam-1', label: 'Back Camera' },
      { deviceId: 'cam-2', label: 'Camera 2' },
    ]);
  });

  it('chooses portrait ideal camera dimensions on portrait mobile viewports and landscape on desktop', () => {
    expect(getOrientationAwareIdealDimensions({ width: 390, height: 844 })).toEqual({
      idealWidth: 720,
      idealHeight: 1280,
    });
    expect(getOrientationAwareIdealDimensions({ width: 1280, height: 800 })).toEqual({
      idealWidth: 1280,
      idealHeight: 720,
    });
  });
});

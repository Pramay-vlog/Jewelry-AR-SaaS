import { beforeEach, describe, expect, it, vi } from 'vitest';

const { forVisionTasksMock, createFromOptionsMock } = vi.hoisted(() => ({
  forVisionTasksMock: vi.fn(),
  createFromOptionsMock: vi.fn(),
}));

vi.mock('@mediapipe/tasks-vision', () => ({
  FilesetResolver: {
    forVisionTasks: forVisionTasksMock,
  },
  HandLandmarker: {
    createFromOptions: createFromOptionsMock,
  },
}));

import { createHandLandmarkerHandle } from './handLandmarkerService';

describe('createHandLandmarkerHandle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    forVisionTasksMock.mockResolvedValue({ wasmLoaderPath: 'loader', wasmBinaryPath: 'bin' });
  });

  it('initializes with GPU delegate first and enforces monotonic video timestamps', async () => {
    const detectForVideo = vi.fn().mockReturnValue({
      landmarks: [],
      worldLandmarks: [],
      handedness: [],
      handednesses: [],
    });
    const close = vi.fn();

    createFromOptionsMock.mockResolvedValue({ detectForVideo, close });

    const handle = await createHandLandmarkerHandle();
    expect(handle.delegate).toBe('GPU');

    const unreadyVideo = { readyState: 1, videoWidth: 0, videoHeight: 0 } as HTMLVideoElement;
    expect(handle.detectVideoFrame(unreadyVideo, 100)).toBeNull();
    expect(detectForVideo).not.toHaveBeenCalled();

    const readyVideo = { readyState: 4, videoWidth: 1280, videoHeight: 720 } as HTMLVideoElement;
    handle.detectVideoFrame(readyVideo, 100);
    handle.detectVideoFrame(readyVideo, 100);

    expect(detectForVideo).toHaveBeenNthCalledWith(1, readyVideo, 100);
    expect(detectForVideo).toHaveBeenNthCalledWith(2, readyVideo, 101);

    handle.dispose();
    handle.dispose();
    expect(close).toHaveBeenCalledTimes(1);
    expect(handle.detectVideoFrame(readyVideo, 200)).toBeNull();
  });

  it('falls back to CPU delegate when GPU initialization fails', async () => {
    const close = vi.fn();
    const detectForVideo = vi.fn();

    createFromOptionsMock
      .mockRejectedValueOnce(new Error('WebGL delegate unavailable'))
      .mockResolvedValueOnce({ detectForVideo, close });

    const handle = await createHandLandmarkerHandle();

    expect(handle.delegate).toBe('CPU');
    expect(createFromOptionsMock).toHaveBeenCalledTimes(2);
  });
});

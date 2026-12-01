import { beforeEach, describe, expect, it, vi } from 'vitest';

const { forVisionTasksMock, handCreateMock, faceCreateMock, poseCreateMock } = vi.hoisted(() => ({
  forVisionTasksMock: vi.fn(),
  handCreateMock: vi.fn(),
  faceCreateMock: vi.fn(),
  poseCreateMock: vi.fn(),
}));

vi.mock('@mediapipe/tasks-vision', () => ({
  FilesetResolver: {
    forVisionTasks: forVisionTasksMock,
  },
  HandLandmarker: {
    createFromOptions: handCreateMock,
  },
  FaceLandmarker: {
    createFromOptions: faceCreateMock,
  },
  PoseLandmarker: {
    createFromOptions: poseCreateMock,
  },
}));

import { createMultiTrackerHandle } from './multiTrackerService';

describe('createMultiTrackerHandle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    forVisionTasksMock.mockResolvedValue({ wasmLoaderPath: 'loader', wasmBinaryPath: 'bin' });
  });

  it('creates face tracker with GPU-to-CPU fallback and cleans up on dispose', async () => {
    const close = vi.fn();
    const detectForVideo = vi.fn().mockReturnValue({ faceLandmarks: [] });

    faceCreateMock
      .mockRejectedValueOnce(new Error('No GPU'))
      .mockResolvedValueOnce({ detectForVideo, close });

    const handle = await createMultiTrackerHandle('face');
    expect(handle.kind).toBe('face');
    expect(handle.delegate).toBe('CPU');

    const video = { readyState: 4, videoWidth: 640, videoHeight: 480 } as HTMLVideoElement;
    const res = handle.detectVideoFrame(video, 50);
    expect(res?.kind).toBe('face');

    handle.dispose();
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('creates pose tracker and enforces monotonic timestamps', async () => {
    const close = vi.fn();
    const detectForVideo = vi.fn().mockReturnValue({ landmarks: [] });
    poseCreateMock.mockResolvedValue({ detectForVideo, close });

    const handle = await createMultiTrackerHandle('pose');
    expect(handle.kind).toBe('pose');
    expect(handle.delegate).toBe('GPU');

    const video = { readyState: 4, videoWidth: 640, videoHeight: 480 } as HTMLVideoElement;
    handle.detectVideoFrame(video, 200);
    handle.detectVideoFrame(video, 200);

    expect(detectForVideo).toHaveBeenNthCalledWith(1, video, 200);
    expect(detectForVideo).toHaveBeenNthCalledWith(2, video, 201);

    handle.dispose();
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('switches to IMAGE runningMode when calling detectImageFrame', async () => {
    const close = vi.fn();
    const detect = vi.fn().mockReturnValue({ landmarks: [] });
    const setOptions = vi.fn().mockResolvedValue(undefined);
    handCreateMock.mockResolvedValue({ detect, detectForVideo: vi.fn(), setOptions, close });

    const handle = await createMultiTrackerHandle('hand');
    const img = { width: 800, height: 600 } as HTMLCanvasElement;
    const res = await handle.detectImageFrame?.(img);

    expect(setOptions).toHaveBeenCalledWith({ runningMode: 'IMAGE' });
    expect(detect).toHaveBeenCalledWith(img);
    expect(res?.kind).toBe('hand');

    handle.dispose();
    expect(close).toHaveBeenCalledTimes(1);
  });
});

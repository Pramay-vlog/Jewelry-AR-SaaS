import { checkCameraSupport } from './errors';
import type { CameraDeviceInfo, CameraStartOptions } from './types';

const DEFAULT_IDEAL_WIDTH = 1280;
const DEFAULT_IDEAL_HEIGHT = 720;

export function getOrientationAwareIdealDimensions(viewport?: { width: number; height: number }): {
  idealWidth: number;
  idealHeight: number;
} {
  const width =
    viewport?.width ?? (typeof window !== 'undefined' ? window.innerWidth : DEFAULT_IDEAL_WIDTH);
  const height =
    viewport?.height ?? (typeof window !== 'undefined' ? window.innerHeight : DEFAULT_IDEAL_HEIGHT);

  if (height > width) {
    return {
      idealWidth: DEFAULT_IDEAL_HEIGHT,
      idealHeight: DEFAULT_IDEAL_WIDTH,
    };
  }

  return {
    idealWidth: DEFAULT_IDEAL_WIDTH,
    idealHeight: DEFAULT_IDEAL_HEIGHT,
  };
}

export function buildVideoConstraints(options: CameraStartOptions = {}): MediaStreamConstraints {
  const {
    facingMode = 'environment',
    deviceId,
    idealWidth = DEFAULT_IDEAL_WIDTH,
    idealHeight = DEFAULT_IDEAL_HEIGHT,
  } = options;

  const video: MediaTrackConstraints = {
    width: { ideal: idealWidth },
    height: { ideal: idealHeight },
  };

  if (deviceId) {
    video.deviceId = { exact: deviceId };
  } else {
    video.facingMode = { ideal: facingMode };
  }

  return {
    audio: false,
    video,
  };
}

export async function startCameraStream(options: CameraStartOptions = {}): Promise<MediaStream> {
  const support = checkCameraSupport();
  if (!support.supported) {
    throw new DOMException(
      support.error?.message ?? 'Camera is not supported in this browser.',
      support.error?.code === 'insecure-context' ? 'SecurityError' : 'NotSupportedError',
    );
  }

  const primaryConstraints = buildVideoConstraints(options);

  try {
    return await navigator.mediaDevices.getUserMedia(primaryConstraints);
  } catch (error) {
    const isOverconstrained =
      error instanceof DOMException &&
      (error.name === 'OverconstrainedError' || error.name === 'ConstraintNotSatisfiedError');

    if (isOverconstrained && (options.deviceId || options.facingMode)) {
      return await navigator.mediaDevices.getUserMedia({ audio: false, video: true });
    }

    throw error;
  }
}

export function stopCameraStream(
  stream: MediaStream | null,
  videoElement?: HTMLVideoElement | null,
): void {
  if (stream) {
    for (const track of stream.getTracks()) {
      track.stop();
    }
  }

  if (videoElement?.srcObject) {
    videoElement.pause();
    videoElement.srcObject = null;
  }
}

export async function attachStreamToVideo(
  videoElement: HTMLVideoElement,
  stream: MediaStream,
): Promise<void> {
  videoElement.playsInline = true;
  videoElement.muted = true;
  videoElement.srcObject = stream;

  await videoElement.play();
}

export async function listVideoInputDevices(): Promise<CameraDeviceInfo[]> {
  if (
    typeof navigator === 'undefined' ||
    typeof navigator.mediaDevices === 'undefined' ||
    typeof navigator.mediaDevices.enumerateDevices !== 'function'
  ) {
    return [];
  }

  const devices = await navigator.mediaDevices.enumerateDevices();
  let videoIndex = 0;

  return devices
    .filter((device) => device.kind === 'videoinput')
    .map((device) => {
      videoIndex += 1;
      return {
        deviceId: device.deviceId,
        label: device.label.trim() || `Camera ${String(videoIndex)}`,
      };
    });
}

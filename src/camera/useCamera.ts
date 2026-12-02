import { useCallback, useEffect, useRef, useState } from 'react';
import {
  attachStreamToVideo,
  getOrientationAwareIdealDimensions,
  listVideoInputDevices,
  startCameraStream,
  stopCameraStream,
} from './controller';
import { checkCameraSupport, mapCameraError } from './errors';
import type { CameraDeviceInfo, CameraErrorInfo, CameraFacingMode, CameraStatus } from './types';

export interface UseCameraResult {
  status: CameraStatus;
  facingMode: CameraFacingMode;
  devices: CameraDeviceInfo[];
  activeDeviceId: string | null;
  error: CameraErrorInfo | null;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  setPreferredFacingMode: (mode: CameraFacingMode) => void;
  startCamera: (override?: { facingMode?: CameraFacingMode; deviceId?: string }) => Promise<void>;
  stopCamera: () => void;
  switchFacingMode: () => Promise<void>;
  selectDevice: (deviceId: string) => Promise<void>;
}

export function useCamera(initialFacingMode: CameraFacingMode = 'environment'): UseCameraResult {
  const support = checkCameraSupport();

  const [status, setStatus] = useState<CameraStatus>(() =>
    support.supported ? 'idle' : 'unsupported',
  );
  const [facingMode, setFacingMode] = useState<CameraFacingMode>(initialFacingMode);
  const [devices, setDevices] = useState<CameraDeviceInfo[]>([]);
  const [activeDeviceId, setActiveDeviceId] = useState<string | null>(null);
  const [error, setError] = useState<CameraErrorInfo | null>(() => support.error);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const requestCounterRef = useRef(0);
  const mountedRef = useRef(true);

  const clearCurrentStream = useCallback(() => {
    stopCameraStream(streamRef.current, videoRef.current);
    streamRef.current = null;
    setActiveDeviceId(null);
  }, []);

  const stopCamera = useCallback(() => {
    requestCounterRef.current += 1;
    clearCurrentStream();
    if (!support.supported) {
      setStatus('unsupported');
      return;
    }
    setError(null);
    setStatus('stopped');
  }, [clearCurrentStream, support.supported]);

  const startCamera = useCallback(
    async (override?: { facingMode?: CameraFacingMode; deviceId?: string }) => {
      const currentSupport = checkCameraSupport();
      if (!currentSupport.supported) {
        setStatus('unsupported');
        setError(currentSupport.error);
        return;
      }

      const targetFacingMode = override?.facingMode ?? facingMode;
      const targetDeviceId = override?.deviceId;
      const requestId = requestCounterRef.current + 1;
      requestCounterRef.current = requestId;
      const isStaleRequest = (): boolean =>
        !mountedRef.current || requestCounterRef.current !== requestId;

      clearCurrentStream();
      setError(null);
      setStatus('requesting');

      try {
        const { idealWidth, idealHeight } = getOrientationAwareIdealDimensions();
        const stream = await startCameraStream({
          facingMode: targetFacingMode,
          deviceId: targetDeviceId,
          idealWidth,
          idealHeight,
        });

        // If the component unmounted or another start/stop occurred while awaiting permission,
        // immediately release the stream so the camera hardware is never left open.
        if (isStaleRequest()) {
          stopCameraStream(stream);
          return;
        }

        streamRef.current = stream;
        const primaryTrack = stream.getVideoTracks()[0];
        const trackSettings = primaryTrack?.getSettings();
        if (trackSettings?.facingMode === 'user' || trackSettings?.facingMode === 'environment') {
          setFacingMode(trackSettings.facingMode);
        } else {
          setFacingMode(targetFacingMode);
        }
        setActiveDeviceId(trackSettings?.deviceId ?? targetDeviceId ?? null);

        if (primaryTrack) {
          primaryTrack.addEventListener(
            'ended',
            () => {
              if (!mountedRef.current || streamRef.current !== stream) {
                return;
              }
              clearCurrentStream();
              setError({
                code: 'stream-ended',
                title: 'Camera feed interrupted',
                message:
                  'The camera stream stopped unexpectedly. Start the camera again to resume.',
                recoverable: true,
              });
              setStatus('error');
            },
            { once: true },
          );
        }

        if (videoRef.current) {
          await attachStreamToVideo(videoRef.current, stream);
        }

        if (isStaleRequest()) {
          stopCameraStream(stream, videoRef.current);
          streamRef.current = null;
          return;
        }

        const enumeratedDevices = await listVideoInputDevices();
        if (!isStaleRequest()) {
          setDevices(enumeratedDevices);
          setStatus('active');
        }
      } catch (err) {
        if (isStaleRequest()) {
          return;
        }
        clearCurrentStream();
        const mapped = mapCameraError(err);
        setError(mapped);
        setStatus(
          mapped.code === 'unsupported-browser' || mapped.code === 'insecure-context'
            ? 'unsupported'
            : 'error',
        );
      }
    },
    [clearCurrentStream, facingMode],
  );

  const switchFacingMode = useCallback(async () => {
    const nextMode: CameraFacingMode = facingMode === 'environment' ? 'user' : 'environment';
    await startCamera({ facingMode: nextMode });
  }, [facingMode, startCamera]);

  const setPreferredFacingMode = useCallback((mode: CameraFacingMode) => {
    setFacingMode(mode);
  }, []);

  const selectDevice = useCallback(
    async (deviceId: string) => {
      await startCamera({ deviceId });
    },
    [startCamera],
  );

  useEffect(() => {
    mountedRef.current = true;
    const videoElement = videoRef.current;
    return () => {
      mountedRef.current = false;
      requestCounterRef.current += 1;
      stopCameraStream(streamRef.current, videoElement);
      streamRef.current = null;
    };
  }, []);

  // Re-attach stream if the video element mounts slightly after stream acquisition
  useEffect(() => {
    if (status === 'active' && videoRef.current && streamRef.current) {
      if (videoRef.current.srcObject !== streamRef.current) {
        void attachStreamToVideo(videoRef.current, streamRef.current);
      }
    }
  }, [status]);

  return {
    status,
    facingMode,
    devices,
    activeDeviceId,
    error,
    videoRef,
    setPreferredFacingMode,
    startCamera,
    stopCamera,
    switchFacingMode,
    selectDevice,
  };
}

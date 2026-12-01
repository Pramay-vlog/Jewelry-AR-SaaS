import type { CameraErrorInfo, CameraSupportResult } from './types';

export function checkCameraSupport(): CameraSupportResult {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      supported: false,
      error: {
        code: 'unsupported-browser',
        title: 'Camera unavailable',
        message: 'Camera access requires a browser environment.',
        recoverable: false,
      },
    };
  }

  if (!window.isSecureContext) {
    return {
      supported: false,
      error: {
        code: 'insecure-context',
        title: 'HTTPS required for camera access',
        message:
          'Browsers only allow camera access on HTTPS pages or localhost. Open this demo over HTTPS to enable try-on.',
        recoverable: false,
      },
    };
  }

  if (
    typeof navigator.mediaDevices === 'undefined' ||
    typeof navigator.mediaDevices.getUserMedia !== 'function'
  ) {
    return {
      supported: false,
      error: {
        code: 'unsupported-browser',
        title: 'Camera API not supported',
        message:
          'This browser does not support live camera access (MediaDevices.getUserMedia). Try a recent version of Chrome, Safari, or Edge.',
        recoverable: false,
      },
    };
  }

  return { supported: true, error: null };
}

export function mapCameraError(error: unknown): CameraErrorInfo {
  if (error instanceof DOMException || error instanceof Error) {
    switch (error.name) {
      case 'NotAllowedError':
      case 'PermissionDeniedError':
        return {
          code: 'permission-denied',
          title: 'Camera permission denied',
          message:
            'Allow camera access in your browser site settings, then try again. No video frames are recorded or sent to any server.',
          recoverable: true,
        };
      case 'NotFoundError':
      case 'DevicesNotFoundError':
        return {
          code: 'device-not-found',
          title: 'No camera found',
          message:
            'No usable camera was detected on this device. Connect or enable a camera and retry.',
          recoverable: true,
        };
      case 'NotReadableError':
      case 'TrackStartError':
        return {
          code: 'device-in-use',
          title: 'Camera is busy',
          message:
            'Your camera is currently in use by another app or browser tab. Close the other session and try again.',
          recoverable: true,
        };
      case 'OverconstrainedError':
      case 'ConstraintNotSatisfiedError':
        return {
          code: 'overconstrained',
          title: 'Selected camera unavailable',
          message:
            'The requested camera configuration is not supported on this device. Switching to the default camera may resolve this.',
          recoverable: true,
        };
      case 'SecurityError':
        return {
          code: 'insecure-context',
          title: 'Camera blocked by browser security policy',
          message:
            'Camera access is restricted in this context. Ensure the page is served over HTTPS and not blocked by Permissions-Policy.',
          recoverable: false,
        };
      default:
        return {
          code: 'unknown',
          title: 'Could not start camera',
          message: error.message || 'An unexpected error occurred while accessing the camera.',
          recoverable: true,
        };
    }
  }

  return {
    code: 'unknown',
    title: 'Could not start camera',
    message: 'An unexpected error occurred while accessing the camera.',
    recoverable: true,
  };
}

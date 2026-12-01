export type CameraFacingMode = 'environment' | 'user';

export type CameraStatus = 'idle' | 'requesting' | 'active' | 'stopped' | 'error' | 'unsupported';

export type CameraErrorCode =
  | 'unsupported-browser'
  | 'insecure-context'
  | 'permission-denied'
  | 'device-not-found'
  | 'device-in-use'
  | 'overconstrained'
  | 'stream-ended'
  | 'unknown';

export interface CameraErrorInfo {
  code: CameraErrorCode;
  title: string;
  message: string;
  recoverable: boolean;
}

export interface CameraDeviceInfo {
  deviceId: string;
  label: string;
}

export interface CameraSupportResult {
  supported: boolean;
  error: CameraErrorInfo | null;
}

export interface CameraStartOptions {
  facingMode?: CameraFacingMode;
  deviceId?: string;
  idealWidth?: number;
  idealHeight?: number;
}

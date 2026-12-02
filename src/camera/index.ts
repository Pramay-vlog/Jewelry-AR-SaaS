export {
  attachStreamToVideo,
  buildVideoConstraints,
  getOrientationAwareIdealDimensions,
  listVideoInputDevices,
  startCameraStream,
  stopCameraStream,
} from './controller';
export { checkCameraSupport, mapCameraError } from './errors';
export type {
  CameraDeviceInfo,
  CameraErrorCode,
  CameraErrorInfo,
  CameraFacingMode,
  CameraStartOptions,
  CameraStatus,
  CameraSupportResult,
} from './types';
export { useCamera } from './useCamera';
export type { UseCameraResult } from './useCamera';

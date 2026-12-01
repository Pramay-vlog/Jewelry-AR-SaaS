import {
  FilesetResolver,
  HandLandmarker,
  type HandLandmarkerResult,
} from '@mediapipe/tasks-vision';

export const DEFAULT_MEDIAPIPE_WASM_PATH =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/wasm';

export const DEFAULT_HAND_LANDMARKER_MODEL_PATH =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

export interface HandLandmarkerConfig {
  wasmBasePath?: string;
  modelAssetPath?: string;
  numHands?: number;
  minHandDetectionConfidence?: number;
  minHandPresenceConfidence?: number;
  minTrackingConfidence?: number;
}

export interface HandLandmarkerHandle {
  readonly delegate: 'GPU' | 'CPU';
  detectVideoFrame: (video: HTMLVideoElement, timestampMs: number) => HandLandmarkerResult | null;
  dispose: () => void;
}

function resolveEnvConfig(overrides: HandLandmarkerConfig = {}): Required<HandLandmarkerConfig> {
  const envWasm = import.meta.env.VITE_MEDIAPIPE_WASM_PATH as string | undefined;
  const envModel = import.meta.env.VITE_HAND_LANDMARKER_MODEL_PATH as string | undefined;

  return {
    wasmBasePath: overrides.wasmBasePath ?? (envWasm?.trim() || DEFAULT_MEDIAPIPE_WASM_PATH),
    modelAssetPath:
      overrides.modelAssetPath ?? (envModel?.trim() || DEFAULT_HAND_LANDMARKER_MODEL_PATH),
    numHands: overrides.numHands ?? 1,
    minHandDetectionConfidence: overrides.minHandDetectionConfidence ?? 0.5,
    minHandPresenceConfidence: overrides.minHandPresenceConfidence ?? 0.5,
    minTrackingConfidence: overrides.minTrackingConfidence ?? 0.5,
  };
}

async function createWithDelegate(
  vision: Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>,
  config: Required<HandLandmarkerConfig>,
  delegate: 'GPU' | 'CPU',
): Promise<HandLandmarker> {
  return await HandLandmarker.createFromOptions(vision, {
    baseOptions: {
      modelAssetPath: config.modelAssetPath,
      delegate,
    },
    runningMode: 'VIDEO',
    numHands: config.numHands,
    minHandDetectionConfidence: config.minHandDetectionConfidence,
    minHandPresenceConfidence: config.minHandPresenceConfidence,
    minTrackingConfidence: config.minTrackingConfidence,
  });
}

export async function createHandLandmarkerHandle(
  overrides: HandLandmarkerConfig = {},
): Promise<HandLandmarkerHandle> {
  const config = resolveEnvConfig(overrides);
  const vision = await FilesetResolver.forVisionTasks(config.wasmBasePath);

  let delegate: 'GPU' | 'CPU' = 'GPU';
  let landmarker: HandLandmarker;

  try {
    landmarker = await createWithDelegate(vision, config, 'GPU');
  } catch {
    delegate = 'CPU';
    landmarker = await createWithDelegate(vision, config, 'CPU');
  }

  let disposed = false;
  let lastTimestampMs = -1;

  return {
    delegate,
    detectVideoFrame(video: HTMLVideoElement, timestampMs: number): HandLandmarkerResult | null {
      if (disposed || video.readyState < 2 || video.videoWidth <= 0 || video.videoHeight <= 0) {
        return null;
      }

      const safeTimestamp = Math.max(timestampMs, lastTimestampMs + 1);
      lastTimestampMs = safeTimestamp;
      return landmarker.detectForVideo(video, safeTimestamp);
    },
    dispose() {
      if (disposed) {
        return;
      }
      disposed = true;
      landmarker.close();
    },
  };
}

import {
  FaceLandmarker,
  type FaceLandmarkerResult,
  FilesetResolver,
  HandLandmarker,
  type HandLandmarkerResult,
  PoseLandmarker,
  type PoseLandmarkerResult,
} from '@mediapipe/tasks-vision';
import {
  DEFAULT_HAND_LANDMARKER_MODEL_PATH,
  DEFAULT_MEDIAPIPE_WASM_PATH,
} from './handLandmarkerService';
import type { TrackerKind } from './types';

export const DEFAULT_FACE_LANDMARKER_MODEL_PATH =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

export const DEFAULT_POSE_LANDMARKER_MODEL_PATH =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';

export type TrackerDetectionResult =
  | { kind: 'hand'; result: HandLandmarkerResult }
  | { kind: 'face'; result: FaceLandmarkerResult }
  | { kind: 'pose'; result: PoseLandmarkerResult };

export interface MultiTrackerHandle {
  readonly kind: TrackerKind;
  readonly delegate: 'GPU' | 'CPU';
  detectVideoFrame: (video: HTMLVideoElement, timestampMs: number) => TrackerDetectionResult | null;
  detectImageFrame?: (
    image: HTMLImageElement | HTMLCanvasElement,
  ) => Promise<TrackerDetectionResult | null>;
  dispose: () => void;
}

type VisionRunner = HandLandmarker | FaceLandmarker | PoseLandmarker;

function resolveModelPath(kind: TrackerKind): string {
  if (kind === 'face') {
    const envFace = import.meta.env.VITE_FACE_LANDMARKER_MODEL_PATH as string | undefined;
    return envFace?.trim() || DEFAULT_FACE_LANDMARKER_MODEL_PATH;
  }
  if (kind === 'pose') {
    const envPose = import.meta.env.VITE_POSE_LANDMARKER_MODEL_PATH as string | undefined;
    return envPose?.trim() || DEFAULT_POSE_LANDMARKER_MODEL_PATH;
  }
  const envHand = import.meta.env.VITE_HAND_LANDMARKER_MODEL_PATH as string | undefined;
  return envHand?.trim() || DEFAULT_HAND_LANDMARKER_MODEL_PATH;
}

async function createRunnerWithDelegate(
  kind: TrackerKind,
  vision: Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>,
  modelAssetPath: string,
  delegate: 'GPU' | 'CPU',
): Promise<VisionRunner> {
  if (kind === 'face') {
    return await FaceLandmarker.createFromOptions(vision, {
      baseOptions: { modelAssetPath, delegate },
      runningMode: 'VIDEO',
      numFaces: 1,
      minFaceDetectionConfidence: 0.5,
      minFacePresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
  }

  if (kind === 'pose') {
    return await PoseLandmarker.createFromOptions(vision, {
      baseOptions: { modelAssetPath, delegate },
      runningMode: 'VIDEO',
      numPoses: 1,
      minPoseDetectionConfidence: 0.5,
      minPosePresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
  }

  return await HandLandmarker.createFromOptions(vision, {
    baseOptions: { modelAssetPath, delegate },
    runningMode: 'VIDEO',
    numHands: 1,
    minHandDetectionConfidence: 0.5,
    minHandPresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
  });
}

export async function createMultiTrackerHandle(kind: TrackerKind): Promise<MultiTrackerHandle> {
  const envWasm = import.meta.env.VITE_MEDIAPIPE_WASM_PATH as string | undefined;
  const wasmPath = envWasm?.trim() || DEFAULT_MEDIAPIPE_WASM_PATH;
  const modelPath = resolveModelPath(kind);

  const vision = await FilesetResolver.forVisionTasks(wasmPath);

  let delegate: 'GPU' | 'CPU' = 'GPU';
  let runner: VisionRunner;

  try {
    runner = await createRunnerWithDelegate(kind, vision, modelPath, 'GPU');
  } catch {
    delegate = 'CPU';
    runner = await createRunnerWithDelegate(kind, vision, modelPath, 'CPU');
  }

  let disposed = false;
  let lastTimestampMs = -1;
  let runningMode: 'VIDEO' | 'IMAGE' = 'VIDEO';

  return {
    kind,
    delegate,
    detectVideoFrame(video: HTMLVideoElement, timestampMs: number): TrackerDetectionResult | null {
      if (disposed || video.readyState < 2 || video.videoWidth <= 0 || video.videoHeight <= 0) {
        return null;
      }

      if (runningMode !== 'VIDEO') {
        return null;
      }

      const safeTimestamp = Math.max(timestampMs, lastTimestampMs + 1);
      lastTimestampMs = safeTimestamp;

      if (kind === 'face') {
        return {
          kind: 'face',
          result: (runner as FaceLandmarker).detectForVideo(video, safeTimestamp),
        };
      }
      if (kind === 'pose') {
        return {
          kind: 'pose',
          result: (runner as PoseLandmarker).detectForVideo(video, safeTimestamp),
        };
      }
      return {
        kind: 'hand',
        result: (runner as HandLandmarker).detectForVideo(video, safeTimestamp),
      };
    },
    async detectImageFrame(
      image: HTMLImageElement | HTMLCanvasElement,
    ): Promise<TrackerDetectionResult | null> {
      if (disposed) {
        return null;
      }

      const width =
        image instanceof HTMLImageElement ? image.naturalWidth || image.width : image.width;
      const height =
        image instanceof HTMLImageElement ? image.naturalHeight || image.height : image.height;
      if (width <= 0 || height <= 0) {
        return null;
      }

      if (runningMode !== 'IMAGE') {
        await runner.setOptions({ runningMode: 'IMAGE' });
        runningMode = 'IMAGE';
      }

      if (kind === 'face') {
        return {
          kind: 'face',
          result: (runner as FaceLandmarker).detect(image),
        };
      }
      if (kind === 'pose') {
        return {
          kind: 'pose',
          result: (runner as PoseLandmarker).detect(image),
        };
      }
      return {
        kind: 'hand',
        result: (runner as HandLandmarker).detect(image),
      };
    },
    dispose() {
      if (disposed) {
        return;
      }
      disposed = true;
      runner.close();
    },
  };
}

import type {
  FaceLandmarkerResult,
  HandLandmarkerResult,
  NormalizedLandmark,
  PoseLandmarkerResult,
} from '@mediapipe/tasks-vision';
import type { JewelryCategory } from '../assets';
import type { TrackerDetectionResult } from './multiTrackerService';
import type { TrackerKind } from './types';

export type TryOnInputMode = 'camera' | 'model' | 'photo';

export interface SampleStudioModel {
  id: string;
  label: string;
  trackerKind: TrackerKind;
  categories: readonly JewelryCategory[];
  imageUrl: string;
  width: number;
  height: number;
}

function encodeSvgDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.trim())}`;
}

const STUDIO_HAND_SVG = encodeSvgDataUrl(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600" width="800" height="600">
  <defs>
    <radialGradient id="bg" cx="50%" cy="42%" r="65%">
      <stop offset="0%" stop-color="#252c3b"/>
      <stop offset="100%" stop-color="#0d1017"/>
    </radialGradient>
    <linearGradient id="skin" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#e3b699"/>
      <stop offset="55%" stop-color="#cf9b7c"/>
      <stop offset="100%" stop-color="#a87559"/>
    </linearGradient>
  </defs>
  <rect width="800" height="600" fill="url(#bg)"/>
  <g fill="url(#skin)" stroke="#9b694e" stroke-width="2">
    <rect x="336" y="455" width="136" height="165" rx="46"/>
    <path d="M312 315 Q325 270 398 268 Q476 268 492 318 L480 475 Q404 495 330 475 Z"/>
    <rect x="275" y="340" width="44" height="108" rx="22" transform="rotate(-32 297 394)"/>
    <rect x="315" y="138" width="38" height="158" rx="19"/>
    <rect x="366" y="102" width="40" height="184" rx="20"/>
    <rect x="420" y="118" width="38" height="172" rx="19"/>
    <rect x="470" y="168" width="33" height="145" rx="16.5"/>
  </g>
</svg>`);

const STUDIO_WRIST_SVG = encodeSvgDataUrl(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600" width="800" height="600">
  <defs>
    <radialGradient id="bgW" cx="50%" cy="48%" r="65%">
      <stop offset="0%" stop-color="#222836"/>
      <stop offset="100%" stop-color="#0b0e14"/>
    </radialGradient>
    <linearGradient id="skinW" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#dfb193"/>
      <stop offset="60%" stop-color="#c99577"/>
      <stop offset="100%" stop-color="#a17054"/>
    </linearGradient>
  </defs>
  <rect width="800" height="600" fill="url(#bgW)"/>
  <g fill="url(#skinW)" stroke="#99684d" stroke-width="2">
    <path d="M332 600 L338 355 Q340 285 320 220 L310 140 Q340 120 398 120 Q456 120 486 140 L476 220 Q456 285 458 355 L466 600 Z"/>
    <rect x="322" y="45" width="32" height="105" rx="16"/>
    <rect x="366" y="30" width="34" height="112" rx="17"/>
    <rect x="410" y="40" width="32" height="106" rx="16"/>
    <rect x="452" y="68" width="28" height="92" rx="14"/>
  </g>
</svg>`);

const STUDIO_FACE_SVG = encodeSvgDataUrl(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600" width="800" height="600">
  <defs>
    <radialGradient id="bgF" cx="50%" cy="40%" r="62%">
      <stop offset="0%" stop-color="#272d3d"/>
      <stop offset="100%" stop-color="#0c0f16"/>
    </radialGradient>
    <linearGradient id="skinF" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#e5baa0"/>
      <stop offset="100%" stop-color="#be8a6d"/>
    </linearGradient>
  </defs>
  <rect width="800" height="600" fill="url(#bgF)"/>
  <g fill="url(#skinF)" stroke="#9c6a4f" stroke-width="2">
    <path d="M342 415 L342 585 L458 585 L458 415 Z"/>
    <ellipse cx="272" cy="296" rx="18" ry="34"/>
    <ellipse cx="528" cy="296" rx="18" ry="34"/>
    <ellipse cx="400" cy="275" rx="122" ry="155"/>
  </g>
  <g fill="#2b211c" opacity="0.72">
    <ellipse cx="352" cy="248" rx="14" ry="8"/>
    <ellipse cx="448" cy="248" rx="14" ry="8"/>
    <path d="M368 358 Q400 374 432 358" fill="none" stroke="#9e5a52" stroke-width="5" stroke-linecap="round"/>
  </g>
</svg>`);

const STUDIO_NECKLINE_SVG = encodeSvgDataUrl(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600" width="800" height="600">
  <defs>
    <radialGradient id="bgN" cx="50%" cy="44%" r="68%">
      <stop offset="0%" stop-color="#242a38"/>
      <stop offset="100%" stop-color="#0b0e14"/>
    </radialGradient>
    <linearGradient id="skinN" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#e3b79c"/>
      <stop offset="100%" stop-color="#bc896d"/>
    </linearGradient>
  </defs>
  <rect width="800" height="600" fill="url(#bgN)"/>
  <g fill="url(#skinN)" stroke="#99684e" stroke-width="2">
    <ellipse cx="400" cy="112" rx="76" ry="96"/>
    <path d="M352 195 L350 285 Q240 315 170 365 L140 600 L660 600 L630 365 Q560 315 450 285 L448 195 Z"/>
  </g>
  <path d="M175 430 Q400 540 625 430 L660 600 L140 600 Z" fill="#171b24"/>
</svg>`);

export const SAMPLE_STUDIO_MODELS: readonly SampleStudioModel[] = [
  {
    id: 'hand-studio',
    label: 'Studio Dorsal Hand',
    trackerKind: 'hand',
    categories: ['ring'],
    imageUrl: STUDIO_HAND_SVG,
    width: 800,
    height: 600,
  },
  {
    id: 'wrist-studio',
    label: 'Studio Forearm & Wrist',
    trackerKind: 'hand',
    categories: ['bracelet', 'watch', 'watch-set'],
    imageUrl: STUDIO_WRIST_SVG,
    width: 800,
    height: 600,
  },
  {
    id: 'face-studio',
    label: 'Studio Portrait',
    trackerKind: 'face',
    categories: ['earring'],
    imageUrl: STUDIO_FACE_SVG,
    width: 800,
    height: 600,
  },
  {
    id: 'neckline-studio',
    label: 'Studio Collarbone',
    trackerKind: 'pose',
    categories: ['necklace'],
    imageUrl: STUDIO_NECKLINE_SVG,
    width: 800,
    height: 600,
  },
];

export function getSampleModelsForCategory(category: JewelryCategory): SampleStudioModel[] {
  const matched = SAMPLE_STUDIO_MODELS.filter((model) => model.categories.includes(category));
  if (matched.length > 0) {
    return matched;
  }
  const fallback = SAMPLE_STUDIO_MODELS[0];
  return fallback ? [fallback] : [];
}

function createDefaultHandLandmarks(mode: 'hand' | 'wrist'): NormalizedLandmark[] {
  const landmarks: NormalizedLandmark[] = Array.from({ length: 21 }, () => ({
    x: 0.5,
    y: 0.5,
    z: 0,
    visibility: 1,
  }));

  if (mode === 'wrist') {
    landmarks[0] = { x: 0.5, y: 0.64, z: 0, visibility: 1 };
    landmarks[5] = { x: 0.41, y: 0.36, z: 0, visibility: 1 };
    landmarks[6] = { x: 0.41, y: 0.24, z: -0.01, visibility: 1 };
    landmarks[9] = { x: 0.48, y: 0.34, z: 0, visibility: 1 };
    landmarks[10] = { x: 0.48, y: 0.22, z: -0.01, visibility: 1 };
    landmarks[13] = { x: 0.54, y: 0.36, z: 0, visibility: 1 };
    landmarks[14] = { x: 0.54, y: 0.24, z: -0.01, visibility: 1 };
    landmarks[17] = { x: 0.6, y: 0.39, z: 0, visibility: 1 };
    landmarks[18] = { x: 0.6, y: 0.28, z: -0.01, visibility: 1 };
    return landmarks;
  }

  // Matches STUDIO_HAND_SVG proportions (dorsal view, fingers extending up)
  landmarks[0] = { x: 0.5, y: 0.78, z: 0, visibility: 1 };
  landmarks[5] = { x: 0.418, y: 0.485, z: 0, visibility: 1 };
  landmarks[6] = { x: 0.418, y: 0.35, z: -0.01, visibility: 1 };
  landmarks[9] = { x: 0.482, y: 0.465, z: 0, visibility: 1 };
  landmarks[10] = { x: 0.482, y: 0.31, z: -0.01, visibility: 1 };
  landmarks[13] = { x: 0.548, y: 0.478, z: 0, visibility: 1 };
  landmarks[14] = { x: 0.548, y: 0.325, z: -0.01, visibility: 1 };
  landmarks[17] = { x: 0.608, y: 0.51, z: 0, visibility: 1 };
  landmarks[18] = { x: 0.608, y: 0.38, z: -0.01, visibility: 1 };
  return landmarks;
}

function createDefaultFaceLandmarks(): NormalizedLandmark[] {
  const landmarks: NormalizedLandmark[] = Array.from({ length: 468 }, () => ({
    x: 0.5,
    y: 0.46,
    z: 0,
    visibility: 1,
  }));

  // Notice SVG Right-on-screen / Left-on-screen ear symmetry at 272 & 528 / 800
  landmarks[1] = { x: 0.5, y: 0.49, z: -0.04, visibility: 1 };
  landmarks[10] = { x: 0.5, y: 0.2, z: 0, visibility: 1 };
  landmarks[152] = { x: 0.5, y: 0.71, z: 0, visibility: 1 };
  landmarks[234] = { x: 0.34, y: 0.47, z: 0.02, visibility: 1 };
  landmarks[177] = { x: 0.34, y: 0.55, z: 0.02, visibility: 1 };
  landmarks[454] = { x: 0.66, y: 0.47, z: 0.02, visibility: 1 };
  landmarks[401] = { x: 0.66, y: 0.55, z: 0.02, visibility: 1 };
  return landmarks;
}

function createDefaultPoseLandmarks(): NormalizedLandmark[] {
  const landmarks: NormalizedLandmark[] = Array.from({ length: 33 }, () => ({
    x: 0.5,
    y: 0.5,
    z: 0,
    visibility: 0.95,
  }));

  landmarks[9] = { x: 0.47, y: 0.28, z: 0, visibility: 0.96 };
  landmarks[10] = { x: 0.53, y: 0.28, z: 0, visibility: 0.96 };
  landmarks[11] = { x: 0.72, y: 0.56, z: 0.02, visibility: 0.98 };
  landmarks[12] = { x: 0.28, y: 0.56, z: 0.02, visibility: 0.98 };
  return landmarks;
}

/**
 * Generates canonical landmark detection for built-in Studio Models when raw neural image
 * inference finds zero landmarks on stylized silhouettes.
 */
export function buildSampleModelDetection(
  model: SampleStudioModel,
  kind: TrackerKind,
): TrackerDetectionResult {
  if (kind === 'face') {
    const result = {
      faceLandmarks: [createDefaultFaceLandmarks()],
      faceBlendshapes: [],
      facialTransformationMatrixes: [],
    } as unknown as FaceLandmarkerResult;
    return { kind: 'face', result };
  }

  if (kind === 'pose') {
    const result = {
      landmarks: [createDefaultPoseLandmarks()],
      worldLandmarks: [],
      segmentationMasks: [],
    } as unknown as PoseLandmarkerResult;
    return { kind: 'pose', result };
  }

  const mode = model.id === 'wrist-studio' ? 'wrist' : 'hand';
  const result = {
    landmarks: [createDefaultHandLandmarks(mode)],
    worldLandmarks: [[]],
    handedness: [[{ categoryName: 'Right', displayName: 'Right', score: 0.98, index: 0 }]],
    handednesses: [],
  } as unknown as HandLandmarkerResult;
  return { kind: 'hand', result };
}

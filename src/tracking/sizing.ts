export type WatchCaseSizeMm = 36 | 40 | 44;

export const WATCH_CASE_SIZES_MM: readonly WatchCaseSizeMm[] = [36, 40, 44];

export const DEFAULT_RING_DIAMETER_MM = 17.3;
export const DEFAULT_WRIST_WIDTH_MM = 52;
export const DEFAULT_WATCH_CASE_MM: WatchCaseSizeMm = 40;
export const STANDARD_CREDIT_CARD_WIDTH_MM = 85.6;

export interface RingSizeEntry {
  us: string;
  uk: string;
  eu: number;
  jp: number;
  diameterMm: number;
  circumferenceMm: number;
}

export const RING_SIZE_CHART: readonly RingSizeEntry[] = [
  { us: '4', uk: 'H', eu: 47, jp: 7, diameterMm: 14.9, circumferenceMm: 46.8 },
  { us: '4.5', uk: 'I', eu: 48, jp: 8, diameterMm: 15.3, circumferenceMm: 48.0 },
  { us: '5', uk: 'J½', eu: 49, jp: 9, diameterMm: 15.7, circumferenceMm: 49.3 },
  { us: '5.5', uk: 'K½', eu: 51, jp: 10, diameterMm: 16.1, circumferenceMm: 50.6 },
  { us: '6', uk: 'L½', eu: 52, jp: 11, diameterMm: 16.5, circumferenceMm: 51.9 },
  { us: '6.5', uk: 'M½', eu: 53, jp: 13, diameterMm: 16.9, circumferenceMm: 53.1 },
  { us: '7', uk: 'N½', eu: 54, jp: 14, diameterMm: 17.3, circumferenceMm: 54.4 },
  { us: '7.5', uk: 'O½', eu: 56, jp: 15, diameterMm: 17.7, circumferenceMm: 55.7 },
  { us: '8', uk: 'P½', eu: 57, jp: 16, diameterMm: 18.1, circumferenceMm: 57.0 },
  { us: '8.5', uk: 'Q½', eu: 58, jp: 17, diameterMm: 18.5, circumferenceMm: 58.3 },
  { us: '9', uk: 'R½', eu: 60, jp: 18, diameterMm: 18.9, circumferenceMm: 59.5 },
  { us: '9.5', uk: 'S½', eu: 61, jp: 19, diameterMm: 19.4, circumferenceMm: 60.8 },
  { us: '10', uk: 'T½', eu: 62, jp: 20, diameterMm: 19.8, circumferenceMm: 62.1 },
  { us: '10.5', uk: 'U½', eu: 63, jp: 22, diameterMm: 20.2, circumferenceMm: 63.4 },
  { us: '11', uk: 'V½', eu: 65, jp: 23, diameterMm: 20.6, circumferenceMm: 64.6 },
  { us: '11.5', uk: 'W½', eu: 66, jp: 24, diameterMm: 21.0, circumferenceMm: 65.9 },
  { us: '12', uk: 'Y', eu: 67, jp: 25, diameterMm: 21.4, circumferenceMm: 67.2 },
  { us: '13', uk: 'Z+1', eu: 70, jp: 27, diameterMm: 22.2, circumferenceMm: 69.7 },
];

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function findClosestRingSize(diameterMm: number): RingSizeEntry {
  const safeDiameter = clamp(diameterMm, 14.0, 23.0);
  let best = RING_SIZE_CHART[0];
  if (!best) {
    throw new Error('RING_SIZE_CHART must not be empty.');
  }
  let bestDiff = Math.abs(safeDiameter - best.diameterMm);

  for (const entry of RING_SIZE_CHART) {
    const diff = Math.abs(safeDiameter - entry.diameterMm);
    if (diff < bestDiff) {
      best = entry;
      bestDiff = diff;
    }
  }
  return best;
}

/**
 * Estimates total wrist circumference in mm from dorsal wrist width assuming an anatomical
 * elliptical forearm cross-section (~0.68 depth-to-width ratio).
 */
export function estimateWristCircumferenceMm(wristWidthMm: number): number {
  const safeWidth = clamp(wristWidthMm, 36, 80);
  const a = safeWidth * 0.5;
  const b = a * 0.68;
  // Ramanujan's ellipse perimeter approximation
  const h = Math.pow(a - b, 2) / Math.pow(a + b, 2);
  const perimeter = Math.PI * (a + b) * (1 + (3 * h) / (10 + Math.sqrt(4 - 3 * h)));
  return Math.round(perimeter);
}

/**
 * Computes ring AR scale factor relative to the baseline 17.3 mm (US 7) ring specification.
 */
export function computeRingFitMultiplier(
  calibratedDiameterMm: number,
  baselineMm = DEFAULT_RING_DIAMETER_MM,
): number {
  if (baselineMm <= 0) {
    return 1;
  }
  return clamp(calibratedDiameterMm / baselineMm, 0.78, 1.35);
}

/**
 * Computes true-scale watch overlay multiplier: larger case diameters cover more of the wrist,
 * and narrower wrists cause the same watch case to span a larger fraction of wrist breadth.
 */
export function computeWatchCaseFitMultiplier(
  caseSizeMm: WatchCaseSizeMm,
  wristWidthMm: number,
): number {
  const safeWrist = clamp(wristWidthMm, 38, 76);
  const raw = (caseSizeMm / DEFAULT_WATCH_CASE_MM) * (DEFAULT_WRIST_WIDTH_MM / safeWrist);
  return clamp(raw, 0.72, 1.38);
}

/**
 * Computes subtle bracelet/cuff scale adjustment from calibrated wrist breadth.
 */
export function computeBraceletFitMultiplier(wristWidthMm: number): number {
  const safeWrist = clamp(wristWidthMm, 38, 76);
  return clamp((safeWrist / DEFAULT_WRIST_WIDTH_MM) * 0.5 + 0.5, 0.85, 1.2);
}

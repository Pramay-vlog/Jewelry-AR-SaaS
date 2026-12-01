export type ProductPhotoMimeType = 'image/png' | 'image/jpeg' | 'image/webp';

export type PhotoAngleTag = 'front' | 'side' | 'back' | 'top' | 'detail';

export interface PhotoInspectionResult {
  valid: boolean;
  mimeType: ProductPhotoMimeType | null;
  width: number;
  height: number;
  qualityScore: number;
  errors: string[];
  warnings: string[];
}

export interface MultiAngleCoverageReport {
  sufficientForDraft: boolean;
  uniqueAngles: PhotoAngleTag[];
  missingRecommendedAngles: PhotoAngleTag[];
  warnings: string[];
}

const MAX_PHOTO_BYTES = 15 * 1024 * 1024;
const MIN_PHOTO_DIMENSION_PX = 256;
const RECOMMENDED_DIMENSION_PX = 800;

function readPngDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.byteLength < 24) {
    return null;
  }
  const pngSig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  for (let i = 0; i < pngSig.length; i += 1) {
    if (bytes[i] !== pngSig[i]) {
      return null;
    }
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return {
    width: view.getUint32(16, false),
    height: view.getUint32(20, false),
  };
}

function readJpegDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.byteLength < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return null;
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 2;

  while (offset + 3 < bytes.byteLength) {
    if (bytes[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = bytes[offset + 1];
    offset += 2;
    if (marker === undefined) {
      break;
    }
    if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) {
      continue;
    }
    if (offset + 2 > bytes.byteLength) {
      break;
    }
    const segmentLength = view.getUint16(offset, false);
    if (segmentLength < 2 || offset + segmentLength > bytes.byteLength) {
      break;
    }
    // SOF0..SOF2 markers carry frame height & width
    if ((marker >= 0xc0 && marker <= 0xc3) || (marker >= 0xc5 && marker <= 0xc7)) {
      if (offset + 7 <= bytes.byteLength) {
        return {
          height: view.getUint16(offset + 3, false),
          width: view.getUint16(offset + 5, false),
        };
      }
      break;
    }
    offset += segmentLength;
  }
  return null;
}

function readWebpDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.byteLength < 30) {
    return null;
  }
  const riff = bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46;
  const webp = bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50;
  if (!riff || !webp) {
    return null;
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const chunkFourCc = String.fromCharCode(
    bytes[12] ?? 0,
    bytes[13] ?? 0,
    bytes[14] ?? 0,
    bytes[15] ?? 0,
  );

  if (chunkFourCc === 'VP8X') {
    const wMinus1 = (bytes[24] ?? 0) | ((bytes[25] ?? 0) << 8) | ((bytes[26] ?? 0) << 16);
    const hMinus1 = (bytes[27] ?? 0) | ((bytes[28] ?? 0) << 8) | ((bytes[29] ?? 0) << 16);
    return { width: wMinus1 + 1, height: hMinus1 + 1 };
  }
  if (chunkFourCc === 'VP8 ' && bytes.byteLength >= 30) {
    return {
      width: view.getUint16(26, true) & 0x3fff,
      height: view.getUint16(28, true) & 0x3fff,
    };
  }
  if (chunkFourCc === 'VP8L' && bytes.byteLength >= 25) {
    const bits = view.getUint32(21, true);
    return {
      width: (bits & 0x3fff) + 1,
      height: ((bits >> 14) & 0x3fff) + 1,
    };
  }
  return null;
}

export function inspectProductPhoto(
  filename: string,
  bytes: Uint8Array,
  declaredMimeType?: string,
): PhotoInspectionResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (bytes.byteLength === 0) {
    return {
      valid: false,
      mimeType: null,
      width: 0,
      height: 0,
      qualityScore: 0,
      errors: ['Uploaded photo is empty.'],
      warnings: [],
    };
  }
  if (bytes.byteLength > MAX_PHOTO_BYTES) {
    errors.push('Photo exceeds 15 MB upload limit.');
  }

  let detectedMime: ProductPhotoMimeType | null = null;
  let dims: { width: number; height: number } | null = null;

  const png = readPngDimensions(bytes);
  if (png) {
    detectedMime = 'image/png';
    dims = png;
  } else {
    const jpeg = readJpegDimensions(bytes);
    if (jpeg) {
      detectedMime = 'image/jpeg';
      dims = jpeg;
    } else {
      const webp = readWebpDimensions(bytes);
      if (webp) {
        detectedMime = 'image/webp';
        dims = webp;
      }
    }
  }

  if (!detectedMime || !dims) {
    return {
      valid: false,
      mimeType: null,
      width: 0,
      height: 0,
      qualityScore: 0,
      errors: ['Unsupported or corrupted image binary. Upload valid PNG, JPEG, or WebP photos.'],
      warnings: [],
    };
  }

  if (
    declaredMimeType &&
    declaredMimeType !== detectedMime &&
    declaredMimeType !== 'application/octet-stream'
  ) {
    warnings.push(
      `File ${filename} declared MIME ${declaredMimeType} but binary header is ${detectedMime}.`,
    );
  }

  const minEdge = Math.min(dims.width, dims.height);
  const maxEdge = Math.max(dims.width, dims.height);
  if (minEdge < MIN_PHOTO_DIMENSION_PX) {
    errors.push(
      `Image resolution ${String(dims.width)}x${String(dims.height)} is below the ${String(MIN_PHOTO_DIMENSION_PX)}px minimum.`,
    );
  }

  let qualityScore = 100;
  if (minEdge < RECOMMENDED_DIMENSION_PX) {
    qualityScore -= 25;
    warnings.push(
      `Resolution ${String(dims.width)}x${String(dims.height)} is below recommended ${String(RECOMMENDED_DIMENSION_PX)}px for clean silhouette extraction.`,
    );
  }

  const aspectRatio = minEdge > 0 ? maxEdge / minEdge : 99;
  if (aspectRatio > 2.2) {
    qualityScore -= 20;
    warnings.push(
      'Image aspect ratio is heavily elongated (> 2.2:1); centered square/4:3 studio shots improve geometry reconstruction.',
    );
  }

  if (bytes.byteLength < 8 * 1024 && minEdge >= MIN_PHOTO_DIMENSION_PX) {
    qualityScore -= 10;
    warnings.push('Very small compressed file size; verify image sharpness and lighting detail.');
  }

  return {
    valid: errors.length === 0,
    mimeType: detectedMime,
    width: dims.width,
    height: dims.height,
    qualityScore: Math.max(0, Math.min(100, qualityScore)),
    errors,
    warnings,
  };
}

export function evaluateAngleCoverage(angles: PhotoAngleTag[]): MultiAngleCoverageReport {
  const uniqueAngles = Array.from(new Set(angles));
  const coreAngles: PhotoAngleTag[] = ['front', 'side', 'back'];
  const missingRecommendedAngles = coreAngles.filter((angle) => !uniqueAngles.includes(angle));
  const warnings: string[] = [];

  if (uniqueAngles.length <= 1) {
    warnings.push(
      'Single-view photo cannot reveal hidden back geometry, prong construction, or exact millimeter depth; generated model must be reviewed as a draft.',
    );
  } else if (missingRecommendedAngles.length > 0) {
    warnings.push(
      `Adding ${missingRecommendedAngles.join(', ')} view(s) is recommended for higher geometric fidelity.`,
    );
  }

  return {
    sufficientForDraft: uniqueAngles.length >= 1,
    uniqueAngles,
    missingRecommendedAngles,
    warnings,
  };
}

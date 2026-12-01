export interface CoverDrawRect {
  drawX: number;
  drawY: number;
  drawWidth: number;
  drawHeight: number;
}

export function computeCoverDrawRect(
  sourceWidth: number,
  sourceHeight: number,
  targetWidth: number,
  targetHeight: number,
): CoverDrawRect {
  if (sourceWidth <= 0 || sourceHeight <= 0 || targetWidth <= 0 || targetHeight <= 0) {
    return { drawX: 0, drawY: 0, drawWidth: targetWidth, drawHeight: targetHeight };
  }
  const coverScale = Math.max(targetWidth / sourceWidth, targetHeight / sourceHeight);
  const drawWidth = sourceWidth * coverScale;
  const drawHeight = sourceHeight * coverScale;
  const drawX = (targetWidth - drawWidth) * 0.5;
  const drawY = (targetHeight - drawHeight) * 0.5;
  return { drawX, drawY, drawWidth, drawHeight };
}

export interface SnapshotCaptureOptions {
  background: HTMLVideoElement | HTMLImageElement;
  renderCanvas: HTMLCanvasElement;
  overlayCanvas?: HTMLCanvasElement | null;
  mirrored?: boolean;
  skinSmoothPercent?: number;
  width: number;
  height: number;
}

export function captureCompositeSnapshot({
  background,
  renderCanvas,
  overlayCanvas,
  mirrored = false,
  skinSmoothPercent = 0,
  width,
  height,
}: SnapshotCaptureOptions): string | null {
  if (width <= 0 || height <= 0) {
    return null;
  }

  const output = document.createElement('canvas');
  output.width = Math.round(width);
  output.height = Math.round(height);
  const ctx = output.getContext('2d');
  if (!ctx) {
    return null;
  }

  const sourceWidth =
    typeof HTMLImageElement !== 'undefined' && background instanceof HTMLImageElement
      ? background.naturalWidth || background.width
      : (background as HTMLVideoElement).videoWidth;
  const sourceHeight =
    typeof HTMLImageElement !== 'undefined' && background instanceof HTMLImageElement
      ? background.naturalHeight || background.height
      : (background as HTMLVideoElement).videoHeight;

  const rect = computeCoverDrawRect(
    sourceWidth || output.width,
    sourceHeight || output.height,
    output.width,
    output.height,
  );

  ctx.save();
  if (mirrored) {
    ctx.translate(output.width, 0);
    ctx.scale(-1, 1);
  }
  if (skinSmoothPercent > 0) {
    const blurPx = ((Math.min(100, skinSmoothPercent) / 100) * 1.6).toFixed(2);
    ctx.filter = `blur(${blurPx}px)`;
  }
  ctx.drawImage(background, rect.drawX, rect.drawY, rect.drawWidth, rect.drawHeight);
  ctx.restore();

  if (renderCanvas.width > 0 && renderCanvas.height > 0) {
    ctx.drawImage(renderCanvas, 0, 0, output.width, output.height);
  }
  if (overlayCanvas && overlayCanvas.width > 0 && overlayCanvas.height > 0) {
    ctx.drawImage(overlayCanvas, 0, 0, output.width, output.height);
  }

  return output.toDataURL('image/png');
}

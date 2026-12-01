import { describe, expect, it } from 'vitest';
import { projectNormalizedPointToCoverCanvas } from './debugOverlay';

describe('projectNormalizedPointToCoverCanvas', () => {
  it('centers and crops landscape video inside a portrait canvas using cover scaling', () => {
    // Video 1280x720 (16:9) inside 300x400 canvas: scale = 400/720 = 0.5555...
    // Rendered width = 1280 * (400/720) = 711.111..., offsetX = (300 - 711.111) / 2 = -205.555...
    const center = projectNormalizedPointToCoverCanvas(0.5, 0.5, {
      videoWidth: 1280,
      videoHeight: 720,
      canvasWidth: 300,
      canvasHeight: 400,
      mirrored: false,
    });

    expect(center.x).toBeCloseTo(150, 3);
    expect(center.y).toBeCloseTo(200, 3);
  });

  it('mirrors horizontal coordinates when mirrored is true (front camera)', () => {
    const unmirrored = projectNormalizedPointToCoverCanvas(0.25, 0.5, {
      videoWidth: 640,
      videoHeight: 480,
      canvasWidth: 640,
      canvasHeight: 480,
      mirrored: false,
    });

    const mirrored = projectNormalizedPointToCoverCanvas(0.25, 0.5, {
      videoWidth: 640,
      videoHeight: 480,
      canvasWidth: 640,
      canvasHeight: 480,
      mirrored: true,
    });

    expect(unmirrored.x).toBeCloseTo(160, 5);
    expect(mirrored.x).toBeCloseTo(480, 5);
    expect(mirrored.y).toBeCloseTo(240, 5);
  });
});

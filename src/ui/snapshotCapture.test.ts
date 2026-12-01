import { describe, expect, it, vi } from 'vitest';
import { captureCompositeSnapshot, computeCoverDrawRect } from './snapshotCapture';

describe('snapshotCapture', () => {
  it('computes cover crop rectangles matching object-fit: cover aspect scaling', () => {
    // Wide 16:9 media inside 4:3 target should overflow horizontally centered
    const wideInBox = computeCoverDrawRect(1280, 720, 800, 600);
    expect(wideInBox.drawHeight).toBeCloseTo(600, 4);
    expect(wideInBox.drawWidth).toBeCloseTo(1066.6667, 2);
    expect(wideInBox.drawX).toBeCloseTo(-133.3333, 2);
    expect(wideInBox.drawY).toBe(0);
  });

  it('composites background, render canvas, and debug overlay into PNG data URL', () => {
    const drawImage = vi.fn();
    const save = vi.fn();
    const restore = vi.fn();
    const translate = vi.fn();
    const scale = vi.fn();

    const mockCanvas = {
      width: 0,
      height: 0,
      getContext: vi.fn().mockReturnValue({
        drawImage,
        save,
        restore,
        translate,
        scale,
        filter: 'none',
      }),
      toDataURL: vi.fn().mockReturnValue('data:image/png;base64,MOCK'),
    } as unknown as HTMLCanvasElement;

    const createElementSpy = vi.spyOn(document, 'createElement').mockReturnValue(mockCanvas);

    const background = { videoWidth: 800, videoHeight: 600 } as HTMLVideoElement;
    const renderCanvas = { width: 800, height: 600 } as HTMLCanvasElement;

    const url = captureCompositeSnapshot({
      background,
      renderCanvas,
      mirrored: true,
      skinSmoothPercent: 40,
      width: 800,
      height: 600,
    });

    expect(url).toBe('data:image/png;base64,MOCK');
    expect(translate).toHaveBeenCalledWith(800, 0);
    expect(scale).toHaveBeenCalledWith(-1, 1);
    expect(drawImage).toHaveBeenCalledTimes(2);

    createElementSpy.mockRestore();
  });
});

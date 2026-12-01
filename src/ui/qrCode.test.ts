import { describe, expect, it } from 'vitest';
import { encodeQrMatrix, renderQrSvgString } from './qrCode';

describe('pure TypeScript QR encoder', () => {
  it('encodes short payloads into a 21x21 Version 1 matrix with intact finder patterns', () => {
    const matrix = encodeQrMatrix('https://a.co/1');
    expect(matrix).toHaveLength(21);
    expect(matrix[0]).toHaveLength(21);

    // Top-left 7x7 finder outer border should be dark modules
    for (let i = 0; i < 7; i += 1) {
      expect(matrix[0]?.[i]).toBe(true);
      expect(matrix[6]?.[i]).toBe(true);
      expect(matrix[i]?.[0]).toBe(true);
      expect(matrix[i]?.[6]).toBe(true);
    }
    // Inner 3x3 finder core dark center
    expect(matrix[3]?.[3]).toBe(true);
  });

  it('scales version cleanly for deep-link try-on URLs and renders crisp SVG', () => {
    const url =
      'https://jewelry-ar.example.com/?category=watch-set&model=jewelry-watch-set-01&mode=vto&metal=platinum';
    const matrix = encodeQrMatrix(url);
    expect(matrix.length).toBeGreaterThanOrEqual(37);

    const svg = renderQrSvgString(url);
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg).toContain('shape-rendering="crispEdges"');
    expect(svg).toContain('<path d="');
  });
});

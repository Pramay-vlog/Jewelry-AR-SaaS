import { describe, expect, it } from 'vitest';
import { dotProduct } from './fingerAnchor';
import { OneEuroScalarFilter, RingAnchorSmoother } from './oneEuroFilter';
import type { RingAnchor } from './types';

function createSampleAnchor(overrides: Partial<RingAnchor> = {}): RingAnchor {
  return {
    finger: 'ring',
    handedness: 'Right',
    position: { x: 0.5, y: 0.5, z: 0 },
    mcp: { x: 0.5, y: 0.58, z: 0 },
    pip: { x: 0.5, y: 0.42, z: 0 },
    basis: {
      axis: { x: 0, y: -1, z: 0 },
      normal: { x: 0, y: 0, z: 1 },
      side: { x: 1, y: 0, z: 0 },
    },
    proximalLength: 0.16,
    palmWidth: 0.2,
    ...overrides,
  };
}

describe('OneEuroScalarFilter', () => {
  it('reduces high-frequency jitter around a stationary signal', () => {
    const filter = new OneEuroScalarFilter({ minCutoff: 1.0, beta: 0.0, dCutoff: 1.0 });

    const inputs = [0.5, 0.52, 0.48, 0.52, 0.48, 0.52];
    const outputs = inputs.map((val, idx) => filter.filter(val, idx * 33));

    const maxDeviation = Math.max(...outputs.slice(1).map((v) => Math.abs(v - 0.5)));
    expect(maxDeviation).toBeLessThan(0.015);
  });

  it('tracks rapid movement faster when beta > 0 than when beta = 0', () => {
    const responsive = new OneEuroScalarFilter({ minCutoff: 1.0, beta: 0.8, dCutoff: 1.0 });
    const sluggish = new OneEuroScalarFilter({ minCutoff: 1.0, beta: 0.0, dCutoff: 1.0 });

    responsive.filter(0, 0);
    sluggish.filter(0, 0);

    const outResponsive = responsive.filter(1.0, 33);
    const outSluggish = sluggish.filter(1.0, 33);

    expect(outResponsive).toBeGreaterThan(outSluggish);
  });
});

describe('RingAnchorSmoother', () => {
  it('maintains an orthonormal basis and smooths noisy anchor positions', () => {
    const smoother = new RingAnchorSmoother();
    const first = smoother.smooth(createSampleAnchor(), 0);
    const second = smoother.smooth(
      createSampleAnchor({
        position: { x: 0.54, y: 0.52, z: -0.02 },
        basis: {
          axis: { x: 0.15, y: -0.98, z: 0.12 },
          normal: { x: 0.1, y: 0.12, z: 0.98 },
          side: { x: 0.98, y: 0.15, z: -0.1 },
        },
      }),
      33,
    );

    expect(first.position.x).toBeCloseTo(0.5, 5);
    expect(second.position.x).toBeGreaterThan(0.5);
    expect(second.position.x).toBeLessThan(0.54);

    const { axis, normal, side } = second.basis;
    expect(Math.hypot(axis.x, axis.y, axis.z)).toBeCloseTo(1, 5);
    expect(Math.hypot(normal.x, normal.y, normal.z)).toBeCloseTo(1, 5);
    expect(Math.hypot(side.x, side.y, side.z)).toBeCloseTo(1, 5);
    expect(dotProduct(axis, normal)).toBeCloseTo(0, 5);
    expect(dotProduct(axis, side)).toBeCloseTo(0, 5);
  });

  it('resets filter history immediately when switching target finger', () => {
    const smoother = new RingAnchorSmoother();
    smoother.smooth(createSampleAnchor({ finger: 'ring', position: { x: 0.2, y: 0.5, z: 0 } }), 0);

    const switched = smoother.smooth(
      createSampleAnchor({ finger: 'index', position: { x: 0.8, y: 0.5, z: 0 } }),
      33,
    );

    expect(switched.finger).toBe('index');
    expect(switched.position.x).toBeCloseTo(0.8, 5);
  });
});

import { describe, expect, it } from 'vitest';
import {
  computeBraceletFitMultiplier,
  computeRingFitMultiplier,
  computeWatchCaseFitMultiplier,
  estimateWristCircumferenceMm,
  findClosestRingSize,
} from './sizing';

describe('sizing calibration helpers', () => {
  it('maps measured finger diameter in mm to closest international ring sizes', () => {
    const us7 = findClosestRingSize(17.3);
    expect(us7.us).toBe('7');
    expect(us7.eu).toBe(54);
    expect(us7.uk).toBe('N½');

    const us10 = findClosestRingSize(19.8);
    expect(us10.us).toBe('10');
    expect(us10.eu).toBe(62);
  });

  it('scales ring fit proportional to calibrated finger diameter and clamps extremes', () => {
    expect(computeRingFitMultiplier(17.3)).toBeCloseTo(1, 4);
    expect(computeRingFitMultiplier(20.6)).toBeGreaterThan(1.15);
    expect(computeRingFitMultiplier(30)).toBe(1.35);
    expect(computeRingFitMultiplier(8)).toBe(0.78);
  });

  it('scales watch case sizes inversely to wrist breadth and estimates circumference', () => {
    expect(computeWatchCaseFitMultiplier(40, 52)).toBeCloseTo(1, 4);
    expect(computeWatchCaseFitMultiplier(44, 52)).toBeCloseTo(1.1, 4);
    expect(computeWatchCaseFitMultiplier(36, 52)).toBeCloseTo(0.9, 4);

    // Same 40mm case appears proportionally larger on a 44mm slim wrist than a 60mm wide wrist
    expect(computeWatchCaseFitMultiplier(40, 44)).toBeGreaterThan(
      computeWatchCaseFitMultiplier(40, 60),
    );

    expect(estimateWristCircumferenceMm(52)).toBeGreaterThan(130);
    expect(estimateWristCircumferenceMm(52)).toBeLessThan(165);
    expect(computeBraceletFitMultiplier(52)).toBeCloseTo(1, 4);
  });
});

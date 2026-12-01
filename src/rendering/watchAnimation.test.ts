import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { updateWatchHands } from './watchAnimation';

describe('updateWatchHands', () => {
  it('rotates WatchHourHand, WatchMinuteHand, and WatchSecondHand to reflect wall-clock time', () => {
    const group = new THREE.Group();
    const hour = new THREE.Mesh();
    hour.name = 'WatchHourHand';
    const minute = new THREE.Mesh();
    minute.name = 'WatchMinuteHand';
    const second = new THREE.Mesh();
    second.name = 'WatchSecondHand';
    group.add(hour, minute, second);

    // Local 03:15:30 -> quarter past 3
    const date = new Date(2026, 0, 1, 3, 15, 30, 0);
    expect(updateWatchHands(group, date)).toBe(true);

    expect(second.rotation.z).toBeCloseTo(-Math.PI, 4);
    expect(minute.rotation.z).toBeCloseTo(-(15.5 / 60) * Math.PI * 2, 4);
    expect(hour.rotation.z).toBeCloseTo(-((3 + 15.5 / 60) / 12) * Math.PI * 2, 4);
  });

  it('returns false safely on non-watch jewelry groups', () => {
    const group = new THREE.Group();
    const band = new THREE.Mesh();
    band.name = 'RingBand';
    group.add(band);

    expect(updateWatchHands(group, new Date())).toBe(false);
  });
});

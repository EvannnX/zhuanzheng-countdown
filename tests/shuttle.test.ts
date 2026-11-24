import { describe, expect, test } from 'vitest';
import { STEER_SECONDS, steerSwing } from '../client/scene/steer.ts';
import { LANES, ROADS } from '../shared/hazards.ts';

describe('steering swing', () => {
  test('is at rest before the turn, after it, and when driving straight on', () => {
    expect(steerSwing({ dir: 1, at: 10 }, 9)).toBe(0);
    expect(steerSwing({ dir: 1, at: 10 }, 10 + STEER_SECONDS)).toBeCloseTo(0);
    expect(steerSwing({ dir: 1, at: 10 }, 10 + STEER_SECONDS * 2)).toBe(0);
    expect(steerSwing({ dir: 0, at: 10 }, 10 + STEER_SECONDS / 2)).toBe(0);
  });

  test('peaks at full lock halfway through, signed by direction', () => {
    expect(steerSwing({ dir: 1, at: 10 }, 10 + STEER_SECONDS / 2)).toBeCloseTo(1);
    expect(steerSwing({ dir: -1, at: 10 }, 10 + STEER_SECONDS / 2)).toBeCloseTo(-1);
  });
});

describe('street traffic', () => {
  test('keeps to the right: on every road the lane heading +x is the one with the larger z', () => {
    for (const road of ROADS) {
      const lanes = LANES.filter((l) => l.area === 'street' && l.z > road.z0 && l.z < road.z1).sort((a, b) => a.z - b.z);
      expect(lanes.map((l) => l.dir)).toEqual([-1, 1]);
    }
  });

  test('the bus runs in the kerb lane of its road', () => {
    const bus = LANES.find((l) => l.area === 'street' && l.kind === 'bus');
    const road = ROADS.find((r) => bus !== undefined && bus.z > r.z0 && bus.z < r.z1);
    expect(bus?.dir).toBe(1);
    expect(road && bus ? road.z1 - bus.z : Number.NaN).toBeLessThan(2);
  });
});

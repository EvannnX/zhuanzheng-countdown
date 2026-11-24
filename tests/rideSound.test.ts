import { describe, expect, test } from 'vitest';
import { CAR_SHOTS, carShots, platformShots, rumbleShare } from '../client/rideSound.ts';
import { loopVolume } from '../client/soundscape.ts';
import { SCENES } from '../client/soundscapeScenes.ts';
import { TRAIN } from '../shared/hazards.ts';
import { HOME_STOP, OFFICE_STOP, PATTERN, outService, platformVisit, rideAt } from '../shared/subwayLines.ts';

const P = TRAIN.period;
const STEP = 0.05;
const local = Array.from({ length: PATTERN.length }, (_, i) => 40 + i).find((run) => outService(run).id === 'local') as number;
const trap = Array.from({ length: PATTERN.length }, (_, i) => 40 + i).find((run) => outService(run).id === 'expressSkip') as number;
const times = (from: number, seconds: number): number[] => Array.from({ length: Math.round(seconds / STEP) }, (_, i) => from + i * STEP);
const rumble = (run: number, t: number): number => loopVolume('trainRide', SCENES.train!, 'train', { x: 409, z: 601, time: t, airborne: false, motion: rumbleShare('out', run, t), car: { dir: 'out', run } });

describe('inside the car', () => {
  test('boarding a standing train: no rumble at all until the doors have shut', () => {
    const dwell = times(local * P + TRAIN.arrive, TRAIN.open - TRAIN.arrive);
    expect(dwell.every((t) => rumble(local, t) === 0)).toBe(true);
    expect(rumble(local, local * P + TRAIN.open + 0.05)).toBeLessThan(0.02);
  });

  test('the rumble eases in after departure and out before every stop, never jumping', () => {
    const ride = times(local * P + TRAIN.open, 4 * P).map((t) => ({ t, v: rumble(local, t), doors: rideAt('out', local, t).doorsOpen }));
    expect(Math.max(...ride.map((r) => r.v))).toBeCloseTo(SCENES.train!.beds.trainRide!, 1);
    for (let i = 1; i < ride.length; i++) expect(Math.abs(ride[i].v - ride[i - 1].v)).toBeLessThan(0.05);
    expect(ride.filter((r) => r.doors).every((r) => r.v === 0)).toBe(true);
    // Half a second either side of a stop it is already (or still) nearly silent.
    for (const stop of [1, 2, 3]) {
      expect(rumble(local, (local + stop) * P + TRAIN.arrive - 0.3)).toBeLessThan(0.25 * SCENES.train!.beds.trainRide!);
      expect(rumble(local, (local + stop) * P + TRAIN.open + 0.3)).toBeLessThan(0.25 * SCENES.train!.beds.trainRide!);
    }
  });

  test('the only effects are the doors, and only at stations where they open', () => {
    const shots = (run: number, from: number, seconds: number): string[] => times(from, seconds).flatMap((t) => carShots('out', run, t, t + STEP));
    const whole = shots(local, local * P, 6 * P);
    expect(whole.length).toBeGreaterThan(0);
    expect(whole.every((sound) => (CAR_SHOTS as readonly string[]).includes(sound))).toBe(true);
    expect(whole).not.toContain('trainPass');
    expect(shots(local, (local + 1) * P, P).sort()).toEqual(['doorClose', 'doorOpen']);
    // The express that runs through the office stop keeps its doors, and its chime, shut there.
    expect(shots(trap, (trap + 3) * P, P)).toEqual([]);
    expect(times((trap + 3) * P, P).every((t) => rumble(trap, t) > 0)).toBe(true);
  });
});

describe('on the platform', () => {
  const shots = (stop: number, cycle: number): string[] => times(cycle * P, P).flatMap((t) => platformShots(stop, 'out', t, t + STEP));

  test('a stopping train is heard pulling in, opening, closing and pulling out', () => {
    expect(shots(HOME_STOP, local).filter((s) => s !== 'trainPass').sort()).toEqual(['doorClose', 'doorOpen']);
    expect(shots(HOME_STOP, local).filter((s) => s === 'trainPass').length).toBe(2);
  });

  test('a cycle with no train is silent, and a train running through only whooshes', () => {
    const empty = Array.from({ length: 16 }, (_, i) => 60 + i).find((c) => platformVisit(OFFICE_STOP, 'out', c) === null && platformVisit(OFFICE_STOP, 'out', c + 1) === null);
    if (empty !== undefined) expect(shots(OFFICE_STOP, empty)).toEqual([]);
    const through = trap + 3;
    expect(shots(OFFICE_STOP, through).filter((s) => s !== 'trainPass')).toEqual([]);
    expect(shots(OFFICE_STOP, through)).toContain('trainPass');
  });
});

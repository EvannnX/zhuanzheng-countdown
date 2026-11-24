import { describe, expect, test } from 'vitest';
import { TRAIN } from '../shared/hazards.ts';
import {
  BRANCH_END,
  FORK_STOP,
  HOME_STOP,
  MAIN_END,
  OFFICE_STOP,
  PATTERN,
  STOPS,
  callsAhead,
  departures,
  destinationOf,
  headingOf,
  isThrough,
  outService,
  platformAt,
  platformDir,
  platformVisit,
  reaches,
  rideAt,
  visit,
} from '../shared/subwayLines.ts';
import type { Dir, ServiceId } from '../shared/subwayLines.ts';

const P = TRAIN.period;
const DIRS: readonly Dir[] = ['out', 'back'];
/** The first outbound run at or after `from` that is this kind of train. */
const runOf = (id: ServiceId, from = 0): number => Array.from({ length: PATTERN.length }, (_, i) => from + i).find((run) => outService(run).id === id) as number;
const stationsOf = (dir: Dir, run: number, fromCycle: number, cycles: number): number[] => Array.from({ length: cycles }, (_, i) => visit(dir, run, fromCycle + i).station);

describe('the line', () => {
  test('runs from the home stop to the office stop through a fork, with two far ends', () => {
    expect(STOPS[HOME_STOP].name).toBe('幸福里');
    expect(STOPS[OFFICE_STOP].name).toBe('鲸跃大厦');
    expect(STOPS[FORK_STOP].pos).toBeLessThan(STOPS[OFFICE_STOP].pos);
    expect(STOPS[BRANCH_END].name).toBe('加班大道');
    expect([HOME_STOP, MAIN_END, BRANCH_END].some(isThrough)).toBe(false);
    expect([1, FORK_STOP, OFFICE_STOP, 4].every(isThrough)).toBe(true);
  });

  test('the published pattern has locals, a G and two kinds of express, and a G is always followed by a local 7', () => {
    const ids = PATTERN.map((s) => s.id);
    expect(new Set(ids)).toEqual(new Set(['local', 'branch', 'express', 'expressSkip']));
    PATTERN.forEach((s, i) => {
      if (s.line === 'G') expect(PATTERN[(i + 1) % PATTERN.length].id).toBe('local');
    });
  });
});

describe('where each train goes', () => {
  test('a local 7 calls at every stop, one per cycle, and reaches the office three cycles after home', () => {
    const run = runOf('local');
    expect(stationsOf('out', run, run, 5)).toEqual([0, 1, 2, 3, 4]);
    expect(visit('out', run, run + 3)).toMatchObject({ station: OFFICE_STOP, stops: true, dir: 'out' });
    expect(callsAhead(visit('out', run, run))).toEqual([1, 2, 3, 4, 5]);
    expect(STOPS[destinationOf(visit('out', run, run))].name).toBe('福报园');
  });

  test('the G shares the first stops, then turns off at the fork to the wrong terminal', () => {
    const run = runOf('branch');
    expect(stationsOf('out', run, run, 4)).toEqual([0, 1, FORK_STOP, BRANCH_END]);
    expect(reaches(visit('out', run, run), FORK_STOP)).toBe(true);
    expect(reaches(visit('out', run, run), OFFICE_STOP)).toBe(false);
  });

  test('one express stops at the office and skips the small stations; the other runs straight past the office', () => {
    const good = runOf('express');
    const trap = runOf('expressSkip');
    expect(callsAhead(visit('out', good, good))).toEqual([FORK_STOP, OFFICE_STOP, MAIN_END]);
    expect(visit('out', good, good + 1)).toMatchObject({ station: 1, stops: false });
    expect(callsAhead(visit('out', trap, trap))).toEqual([FORK_STOP, MAIN_END]);
    expect(visit('out', trap, trap + 3)).toMatchObject({ station: OFFICE_STOP, stops: false });
    expect(reaches(visit('out', trap, trap), OFFICE_STOP)).toBe(false);
  });

  test('at the end of the line the same train heads back, and at home it sets out again', () => {
    const local = runOf('local');
    const far = visit('out', local, local + 5);
    expect(far).toMatchObject({ dir: 'back', station: MAIN_END, terminal: true, stops: true });
    expect(stationsOf('out', local, local + 5, 6)).toEqual([5, 4, 3, 2, 1, 0]);
    const home = visit('out', local, local + 10);
    expect(home).toMatchObject({ dir: 'out', station: HOME_STOP });
    // Asking by the returning train's own name gives the same answers.
    expect(visit(far.dir, far.run, local + 7)).toEqual(visit('out', local, local + 7));

    const g = runOf('branch');
    expect(stationsOf('out', g, g + 3, 4)).toEqual([BRANCH_END, FORK_STOP, 1, 0]);
    expect(visit('out', g, g + 4)).toMatchObject({ dir: 'back', station: FORK_STOP, stops: true });
  });
});

describe('platforms', () => {
  test('terminals have one platform, named after the way trains leave', () => {
    expect(platformDir(HOME_STOP, 'back')).toBe('out');
    expect(platformDir(MAIN_END, 'out')).toBe('back');
    expect(platformDir(BRANCH_END, 'out')).toBe('back');
    expect(platformDir(FORK_STOP, 'back')).toBe('back');
  });

  test('no two trains ever want the same platform in the same cycle', () => {
    for (let cycle = 40; cycle < 40 + 3 * PATTERN.length; cycle++) {
      const seen = new Map<string, string>();
      // Every train alive in this cycle: outbound runs and the runs coming back.
      for (let run = cycle - 12; run <= cycle + 12; run++) {
        for (const dir of DIRS) {
          const v = visit(dir, run, cycle);
          const train = `${v.dir}:${v.run}`;
          const platform = `${v.station}:${platformDir(v.station, v.dir)}`;
          expect(seen.get(platform) ?? train, `cycle ${cycle} platform ${platform}`).toBe(train);
          seen.set(platform, train);
          expect(platformVisit(v.station, v.dir, cycle)).toEqual(v);
        }
      }
    }
  });

  test('a train comes to the home platform every cycle; the office platform gets no G and sees one express run through', () => {
    const cycles = Array.from({ length: PATTERN.length }, (_, i) => 100 + i);
    expect(cycles.every((c) => platformVisit(HOME_STOP, 'out', c)?.stops)).toBe(true);
    const office = cycles.map((c) => platformVisit(OFFICE_STOP, 'out', c));
    expect(office.filter((v) => v === null)).toHaveLength(2);
    expect(office.filter((v) => v && !v.stops)).toHaveLength(1);
    expect(office.every((v) => v === null || v.service.line === '7')).toBe(true);
    expect(cycles.filter((c) => platformVisit(BRANCH_END, 'back', c)).length).toBe(2);
  });

  test('doors are open only while a stopping train stands there', () => {
    const cycle = runOf('expressSkip') + STOPS[OFFICE_STOP].pos;
    const through = platformAt(OFFICE_STOP, 'out', cycle * P + TRAIN.arrive + 1);
    expect(through.here?.stops).toBe(false);
    expect(through.doorsOpen).toBe(false);
    const local = (runOf('local') + STOPS[OFFICE_STOP].pos) * P;
    expect(platformAt(OFFICE_STOP, 'out', local + TRAIN.arrive - 0.1).doorsOpen).toBe(false);
    expect(platformAt(OFFICE_STOP, 'out', local + TRAIN.arrive + 0.1).doorsOpen).toBe(true);
    expect(platformAt(OFFICE_STOP, 'out', local + TRAIN.open + 0.1).doorsOpen).toBe(false);
  });

  test('the departure board lists the coming trains in order with their waits, and drops a train once its doors have shut', () => {
    const t = 200 * P + TRAIN.arrive + 1;
    const board = departures(HOME_STOP, 'out', t, 3);
    expect(board.map((d) => d.visit.run)).toEqual([200, 201, 202]);
    expect(board[0].wait).toBe(0);
    expect(board[1].wait).toBeCloseTo(P - 1);
    expect(departures(HOME_STOP, 'out', 200 * P + TRAIN.open + 0.5, 1)[0].visit.run).toBe(201);
  });

  test('signs name the place the trains are heading for', () => {
    expect(headingOf(HOME_STOP, 'out')).toBe(OFFICE_STOP);
    expect(headingOf(4, 'out')).toBe(MAIN_END);
    expect(headingOf(FORK_STOP, 'back')).toBe(HOME_STOP);
    expect(headingOf(BRANCH_END, 'out')).toBe(HOME_STOP);
  });
});

describe('the ride', () => {
  const STEP = 0.05;
  const samples = (dir: Dir, run: number, from: number, seconds: number) => Array.from({ length: Math.round(seconds / STEP) }, (_, i) => rideAt(dir, run, from + i * STEP));

  test.each(['local', 'branch', 'express', 'expressSkip'] as const)('a %s train never jumps: it only moves forward, smoothly, round the end of the line and back', (id) => {
    const run = runOf(id, 300);
    const ride = samples('out', run, run * P, 14 * P);
    for (let i = 1; i < ride.length; i++) {
      const moved = ride[i].travelled - ride[i - 1].travelled;
      expect(moved).toBeGreaterThanOrEqual(-1e-6);
      expect(moved).toBeLessThan(2);
      expect(ride[i].speed).toBeGreaterThanOrEqual(0);
      expect(ride[i].speed).toBeLessThanOrEqual(1);
      expect(Math.abs(ride[i].speed - ride[i - 1].speed)).toBeLessThan(0.08);
    }
  });

  test('it stands still for as long as the doors are open, and its doors are shut whenever it moves', () => {
    const run = runOf('local', 300);
    const ride = samples('out', run, run * P, 8 * P);
    expect(ride.some((r) => r.doorsOpen)).toBe(true);
    expect(ride.filter((r) => r.doorsOpen).every((r) => r.speed === 0 && r.offset === 0)).toBe(true);
    expect(ride.filter((r) => r.speed > 0).every((r) => !r.doorsOpen)).toBe(true);
    expect(Math.max(...ride.map((r) => r.speed))).toBeGreaterThan(0.95);
  });

  test('doors open for the whole dwell at a stop and never at a station an express runs through', () => {
    const trap = runOf('expressSkip', 300);
    const atOffice = samples('out', trap, (trap + 3) * P, P);
    expect(atOffice.every((r) => !r.doorsOpen && r.speed > 0)).toBe(true);
    expect(atOffice.some((r) => r.near === OFFICE_STOP && Math.abs(r.offset) < 2)).toBe(true);
    const atFork = rideAt('out', trap, (trap + 2) * P + TRAIN.arrive + 0.5);
    expect(atFork).toMatchObject({ doorsOpen: true, near: FORK_STOP, nextStop: FORK_STOP, opensIn: 0 });
    expect(atFork.closesIn).toBeCloseTo(TRAIN.open - TRAIN.arrive - 0.5);
  });

  test('the next-stop display names the station ahead, skipping the ones the train does not serve', () => {
    const good = runOf('express', 300);
    const leaving = rideAt('out', good, good * P + TRAIN.open + 1);
    expect(leaving.nextStop).toBe(FORK_STOP);
    expect(leaving.opensIn).toBeCloseTo(2 * P + TRAIN.arrive - TRAIN.open - 1);
    const local = runOf('local', 300);
    expect(rideAt('out', local, local * P + TRAIN.open + 1).nextStop).toBe(1);
  });

  test('the platform outside the windows belongs to the nearer station', () => {
    const run = runOf('local', 300);
    const justLeft = rideAt('out', run, run * P + TRAIN.open + 1);
    const almostThere = rideAt('out', run, (run + 1) * P + TRAIN.arrive - 1);
    expect(justLeft.near).toBe(HOME_STOP);
    expect(justLeft.offset).toBeGreaterThan(0);
    expect(almostThere.near).toBe(1);
    expect(almostThere.offset).toBeLessThan(0);
  });
});

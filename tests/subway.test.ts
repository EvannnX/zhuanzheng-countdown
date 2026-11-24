import { describe, expect, test } from 'vitest';
import { SEAT_ENERGY } from '../shared/constants.ts';
import { TRAIN } from '../shared/hazards.ts';
import { CAR_DOOR_XS, CAR_SHIFT, seenFromCar, seenFromPlatform } from '../shared/subwayGeometry.ts';
import { BRANCH_END, FORK_STOP, HOME_STOP, MAIN_END, OFFICE_STOP, cycleOf, platformVisit } from '../shared/subwayLines.ts';
import { PLATFORM_EDGE_Z, TRAIN_DOOR_XS, areaAt } from '../shared/world.ts';
import { getPrompts } from '../server/sim/prompts.ts';
import { buildSnapshots } from '../server/sim/snapshot.ts';
import { addPlayer, createGame } from '../server/sim/state.ts';
import type { GameState } from '../server/sim/state.ts';
import { applyCommand, step } from '../server/sim/step.ts';
import { adviceAt, platformCohort } from '../server/sim/subway.ts';
import { DOOR_PLANE_Z, DT, STAIRS_Z, STREET_WELL_FLOOR, STREET_WELL_MOUTH, boardTrain, byDoor, cycleWith, inDoor, put, rideTo, runUntil, subwayToPlaza, upStairs, walk } from './subwayWalk.ts';

const P = TRAIN.period;
const NAMES = ['甲', '乙', '丙', '丁'];

function morning(players = 1): GameState {
  const lobby = NAMES.slice(0, players).reduce((s, name, i) => addPlayer(s, `p${i + 1}`, name), createGame('1234', 7));
  const started = applyCommand({ ...lobby, introShown: true }, 'p1', { t: 'start' });
  // The day never runs out under a test, whatever the clock is set to.
  return { ...started, eventQueue: [], outbox: [], phaseEndsAt: Number.MAX_SAFE_INTEGER };
}
const heard = (s: GameState, text: string): boolean => s.outbox.some((o) => o.text.includes(text));
const seenBy = (s: GameState, pid: string): string[] => (buildSnapshots(s).get(pid)?.players ?? []).map((p) => p.id).sort();
const you = (s: GameState, pid: string) => buildSnapshots(s).get(pid)!.you;
/** On the platform of `stop`, standing back from the middle door. */
const onPlatform = (s: GameState, pid: string, stop = HOME_STOP, dir: 'out' | 'back' = 'out'): GameState => put(s, pid, { stage: 'subway', stop, lineDir: dir, cohort: platformCohort(stop, dir), ...byDoor(1) });

describe('into the station', () => {
  test('walking into the street stairwell goes down to the foot of the stairs; no key is involved', () => {
    const outside = step(put(morning(), 'p1', { stage: 'street', ...STREET_WELL_MOUTH, safeUntil: 1e9 }), DT);
    expect(outside.players.p1.stage).toBe('street');
    expect(getPrompts(put(outside, 'p1', { x: 116, z: 636.6 }), outside.players.p1).some((q) => q.act === 'enter')).toBe(false);

    const below = walk(outside, 'p1', STREET_WELL_FLOOR);
    expect(below.players.p1).toMatchObject({ stage: 'subway', stop: HOME_STOP, lineDir: 'out', cohort: platformCohort(HOME_STOP, 'out') });
    expect(areaAt(below.players.p1)).toBe('subway');
    expect(below.players.p1.x).toBeLessThan(202);
    expect(Math.abs(below.players.p1.z - STAIRS_Z)).toBeLessThan(1);
    expect(heard(below, '幸福里')).toBe(true);
  });

  test('the stairs of the home station stay open: walking back up them puts you on the street again', () => {
    const s = step(put(onPlatform(morning(), 'p1'), 'p1', upStairs), DT);
    expect(s.players.p1).toMatchObject({ stage: 'street', cohort: null });
    expect(areaAt(s.players.p1)).toBe('street');
    // Clear of the stairwell, so you are not sent straight back down.
    expect(step(s, DT).players.p1.stage).toBe('street');
  });
});

describe('boarding on foot', () => {
  const doorway = (s: GameState, time: number, x: number): GameState => step(put(onPlatform({ ...s, time }, 'p1'), 'p1', { x, z: PLATFORM_EDGE_Z - 0.45 }), DT);

  test('stepping into an open doorway puts you in the matching doorway of the car, with the same heading and sideways offset', () => {
    const open = cycleWith('local', HOME_STOP, 'out', 50) * P + TRAIN.arrive + 1;
    const s = doorway(put(morning(), 'p1', { yaw: 1.23 }), open, TRAIN_DOOR_XS[2] + 0.3);
    const p = s.players.p1;
    expect(p.stage).toBe('train');
    expect(areaAt(p)).toBe('train');
    expect(p.x).toBeCloseTo(CAR_DOOR_XS[2] + 0.3);
    expect(p.yaw).toBeCloseTo(1.23);
    expect(p.cohort).toBe(`train:out:${cycleOf(open)}`);
    expect(heard(s, '7 号线慢车')).toBe(true);
    // Every platform door is one doorway of the car, the same distance apart.
    expect(TRAIN_DOOR_XS.map((x, i) => CAR_DOOR_XS[i] - x)).toEqual(TRAIN_DOOR_XS.map(() => CAR_SHIFT.x));
    expect(doorway(morning(), open, TRAIN_DOOR_XS[0]).players.p1.x).toBeCloseTo(CAR_DOOR_XS[0]);
  });

  test('shut doors, the wall between doors and a key press let nobody in', () => {
    const cycle = cycleWith('local', HOME_STOP, 'out', 50) * P;
    expect(doorway(morning(), cycle + TRAIN.open + 0.5, TRAIN_DOOR_XS[1]).players.p1.stage).toBe('subway');
    expect(doorway(morning(), cycle + TRAIN.arrive + 1, (TRAIN_DOOR_XS[0] + TRAIN_DOOR_XS[1]) / 2).players.p1.stage).toBe('subway');
    const waiting = put(onPlatform({ ...morning(), time: cycle + TRAIN.arrive + 1 }, 'p1'), 'p1', { x: TRAIN_DOOR_XS[1], z: PLATFORM_EDGE_Z - 1.2 });
    const prompt = getPrompts(waiting, waiting.players.p1).find((q) => q.act === 'board');
    expect(prompt).toMatchObject({ disabled: true });
    expect(applyCommand(waiting, 'p1', { t: 'act', act: 'board', target: 'traindoor1' }).players.p1.stage).toBe('subway');
  });

  test('an express that runs through, or a cycle with no train, opens no doors', () => {
    const through = cycleWith('express', 1, 'out', 50) * P + TRAIN.arrive + 1;
    const s = step(put(onPlatform({ ...morning(), time: through }, 'p1', 1), 'p1', inDoor(1)), DT);
    expect(s.players.p1.stage).toBe('subway');
    const empty = Array.from({ length: 16 }, (_, i) => 60 + i).find((c) => platformVisit(OFFICE_STOP, 'out', c) === null) as number;
    const none = step(put(onPlatform({ ...morning(), time: empty * P + TRAIN.arrive + 1 }, 'p1', OFFICE_STOP), 'p1', inDoor(1)), DT);
    expect(none.players.p1.stage).toBe('subway');
  });

  test('the camera can be carried through the doorway: the two views of one doorway line up', () => {
    const outside = { x: TRAIN_DOOR_XS[2] - 0.2, z: PLATFORM_EDGE_Z - 0.45 };
    const asSeenFromCar = seenFromCar(outside);
    expect(asSeenFromCar.x).toBeCloseTo(CAR_DOOR_XS[2] - 0.2);
    expect(asSeenFromCar.z).toBeCloseTo(600 - (DOOR_PLANE_Z - outside.z));
    expect(seenFromPlatform(asSeenFromCar)).toEqual(outside);
  });

  test('stepping in and straight back out lands in front of the same door, at any door, station or side', () => {
    for (const [stop, dir] of [[HOME_STOP, 'out'], [FORK_STOP, 'out'], [FORK_STOP, 'back'], [OFFICE_STOP, 'back'], [BRANCH_END, 'back']] as const) {
      for (const door of [0, 1, 2]) {
        const cycle = Array.from({ length: 16 }, (_, i) => 80 + i).find((c) => platformVisit(stop, dir, c)?.stops) as number;
        const x = TRAIN_DOOR_XS[door] + 0.25;
        let s = step(put(onPlatform({ ...morning(), time: cycle * P + TRAIN.arrive + 0.5 }, 'p1', stop, dir), 'p1', { x, z: PLATFORM_EDGE_Z - 0.45, yaw: 0.7 }), DT);
        expect(s.players.p1.stage).toBe('train');
        expect(seenFromPlatform(s.players.p1).x).toBeCloseTo(x);
        s = step(put(s, 'p1', { z: 600.5 }), DT);
        expect(s.players.p1).toMatchObject({ stage: 'subway', stop, lineDir: dir });
        expect(s.players.p1.x).toBeCloseTo(x);
        expect(s.players.p1.yaw).toBeCloseTo(0.7);
      }
    }
  });
});

describe('riding and getting off', () => {
  const aboard = (id: Parameters<typeof cycleWith>[0]): GameState => boardTrain(onPlatform({ ...morning(), time: 600 }, 'p1'), 'p1', id);

  test('nobody is put off the train: it stops at every station and carries on with you aboard', () => {
    let s = aboard('local');
    const boardedAt = cycleOf(s.time);
    s = runUntil(s, (boardedAt + 3) * P + TRAIN.arrive + 1);
    expect(s.players.p1).toMatchObject({ stage: 'train', stop: OFFICE_STOP });
    expect(you(s, 'p1')).toMatchObject({ rolling: false, stage: 'train' });
    expect(you(s, 'p1').departIn).toBeGreaterThan(0);
    s = runUntil(s, (boardedAt + 4) * P - 1);
    expect(s.players.p1.stage).toBe('train');
    expect(you(s, 'p1')).toMatchObject({ rolling: true, departIn: 0 });
    expect(heard(s, '坐过站了')).toBe(false);
    s = runUntil(s, (boardedAt + 4) * P + 0.2);
    expect(heard(s, '坐过站了')).toBe(true);
  });

  test('you get off by walking into a doorway while the doors are open, and only then', () => {
    let s = aboard('local');
    const boardedAt = cycleOf(s.time);
    // Rolling between stations: the doorway is shut.
    s = put(runUntil(s, boardedAt * P + TRAIN.open + 2), 'p1', { x: CAR_DOOR_XS[1], z: 600.5 });
    expect(step(s, DT).players.p1.stage).toBe('train');
    s = put(s, 'p1', { x: 409, z: 601.4 });

    s = rideTo(s, 'p1', OFFICE_STOP);
    expect(s.players.p1).toMatchObject({ stage: 'subway', stop: OFFICE_STOP, lineDir: 'out', cohort: platformCohort(OFFICE_STOP, 'out') });
    expect(areaAt(s.players.p1)).toBe('subway');
    expect(s.players.p1.x).toBeCloseTo(TRAIN_DOOR_XS[1]);
    expect(s.players.p1.z).toBeLessThan(PLATFORM_EDGE_Z - 0.75);
    expect(heard(s, '鲸跃大厦到了')).toBe(true);
    expect(adviceAt(OFFICE_STOP, 'out')).toBe('leave');
  });

  test('a seated rider stays put through an open doorway until they stand up; the seat pays once a morning', () => {
    let s = put(aboard('local'), 'p1', { x: 404.5, z: 600.95, energy: 40 });
    s = applyCommand(s, 'p1', { t: 'act', act: 'seat', target: 'seat0' });
    expect(s.players.p1).toMatchObject({ seat: 'seat0', energy: 40 + SEAT_ENERGY });
    expect(buildSnapshots(s).get('p1')?.players[0].status).toBe('seated');
    s = applyCommand(s, 'p1', { t: 'cancel' });
    expect(s.players.p1.seat).toBeNull();
    s = applyCommand(s, 'p1', { t: 'act', act: 'seat', target: 'seat0' });
    expect(s.players.p1).toMatchObject({ seat: 'seat0', energy: 40 + SEAT_ENERGY });
  });

  test('getting off early leaves you on that station to wait for the next right train', () => {
    let s = rideTo(aboard('branch'), 'p1', FORK_STOP);
    expect(s.players.p1).toMatchObject({ stage: 'subway', stop: FORK_STOP, lineDir: 'out' });
    expect(heard(s, '换乘站')).toBe(true);
    expect(adviceAt(FORK_STOP, 'out')).toBe('ride');
    // The train after a G is always a local 7: one cycle's wait.
    const leftAt = cycleOf(s.time);
    s = rideTo(boardTrain(s, 'p1', 'local'), 'p1', OFFICE_STOP);
    expect(s.players.p1.stop).toBe(OFFICE_STOP);
    expect(cycleOf(s.time)).toBe(leftAt + 2);
  });
});

describe('wrong trains', () => {
  const aboard = (id: Parameters<typeof cycleWith>[0]): GameState => boardTrain(onPlatform({ ...morning(), time: 600 }, 'p1'), 'p1', id);

  test('staying on a G past the fork ends at the wrong terminal; the same train brings you back to the fork, on the other platform', () => {
    let s = aboard('branch');
    const boardedAt = cycleOf(s.time);
    s = runUntil(s, (boardedAt + 3) * P + TRAIN.arrive + 1);
    expect(s.players.p1).toMatchObject({ stage: 'train', stop: BRANCH_END, lineDir: 'back' });
    expect(heard(s, '加班大道')).toBe(true);
    expect(you(s, 'p1').rolling).toBe(false);

    s = rideTo(s, 'p1', FORK_STOP);
    expect(cycleOf(s.time)).toBe(boardedAt + 4);
    expect(s.players.p1).toMatchObject({ stage: 'subway', stop: FORK_STOP, lineDir: 'back' });
    expect(adviceAt(FORK_STOP, 'back')).toBe('cross');
    expect(heard(s, '对面站台')).toBe(true);

    // Up and over the stairs: same station, the other direction's platform.
    s = walk(walk(s, 'p1', { x: 201.5, z: STAIRS_Z }), 'p1', upStairs);
    expect(s.players.p1).toMatchObject({ stage: 'subway', stop: FORK_STOP, lineDir: 'out', cohort: platformCohort(FORK_STOP, 'out') });
    expect(s.players.p1.x).toBeGreaterThan(200);
    s = rideTo(boardTrain(s, 'p1', 'local'), 'p1', OFFICE_STOP);
    // The detour cost several trains compared with the three cycles of a clean ride.
    expect(cycleOf(s.time) - boardedAt).toBeGreaterThanOrEqual(8);
  });

  test('the express that skips the office runs to the end of the line; riding back, the office is two stops away', () => {
    let s = aboard('expressSkip');
    const boardedAt = cycleOf(s.time);
    s = runUntil(s, (boardedAt + 3) * P + TRAIN.arrive + 1);
    expect(you(s, 'p1').rolling).toBe(true);
    s = runUntil(s, (boardedAt + 4) * P + 0.2);
    expect(heard(s, '不停鲸跃大厦')).toBe(true);
    s = runUntil(s, (boardedAt + 5) * P + TRAIN.arrive + 0.5);
    expect(s.players.p1).toMatchObject({ stop: MAIN_END, lineDir: 'back' });
    expect(heard(s, '终点站福报园')).toBe(true);

    s = rideTo(s, 'p1', OFFICE_STOP);
    expect(cycleOf(s.time)).toBe(boardedAt + 7);
    expect(s.players.p1).toMatchObject({ stage: 'subway', stop: OFFICE_STOP, lineDir: 'back' });
    // The way out is the same from either platform of the office stop.
    s = walk(walk(s, 'p1', { x: 201.5, z: STAIRS_Z }), 'p1', upStairs);
    expect(s.players.p1.stage).toBe('plaza');
  });

  test('getting off at a far terminal: the platform says to ride back', () => {
    const s = rideTo(aboard('branch'), 'p1', BRANCH_END);
    expect(s.players.p1).toMatchObject({ stage: 'subway', stop: BRANCH_END, lineDir: 'back' });
    expect(adviceAt(BRANCH_END, 'back')).toBe('ride');
    expect(heard(s, '坐过头了')).toBe(true);
    // No way out up the stairs here.
    expect(step(put(s, 'p1', upStairs), DT).players.p1.stage).toBe('subway');
  });
});

describe('out of the station', () => {
  test('the whole way on foot: street stairs, platform, local 7, off at the office stop, up the stairs to the plaza', () => {
    const s = subwayToPlaza(morning(), 'p1');
    const p = s.players.p1;
    expect(p).toMatchObject({ stage: 'plaza', cohort: null });
    expect(areaAt(p)).toBe('plaza');
    expect(p.z).toBeGreaterThan(602.6);
    expect(p.z).toBeLessThan(606);
    expect(Math.abs(p.yaw)).toBeLessThan(0.01);
    expect(heard(s, '出站了')).toBe(true);
  });
});

describe('who can see whom', () => {
  test('people on platforms of different stations, or different sides of one station, never see or touch each other', () => {
    let s = morning(4);
    s = onPlatform(s, 'p1', HOME_STOP);
    s = onPlatform(s, 'p2', HOME_STOP);
    s = onPlatform(s, 'p3', FORK_STOP, 'out');
    s = onPlatform(s, 'p4', FORK_STOP, 'back');
    expect(seenBy(s, 'p1')).toEqual(['p1', 'p2']);
    expect(seenBy(s, 'p3')).toEqual(['p3']);
    expect(seenBy(s, 'p4')).toEqual(['p4']);
    expect(getPrompts(s, s.players.p1).some((q) => q.act === 'shove' && q.target === 'p2')).toBe(true);
    expect(getPrompts(s, s.players.p3).some((q) => q.act === 'shove')).toBe(false);
  });

  test('riders of one train share a car wherever they boarded; other trains and the platforms they pass are invisible', () => {
    let s = onPlatform(onPlatform(onPlatform({ ...morning(3), time: 600 }, 'p1'), 'p2'), 'p3', 1);
    const cycle = cycleWith('local', HOME_STOP, 'out', cycleOf(s.time) + 1);
    s = runUntil(s, cycle * P + TRAIN.arrive + 0.2);
    s = walk(s, 'p1', inDoor(0));
    expect(seenBy(s, 'p1')).toEqual(['p1']);
    expect(seenBy(s, 'p2')).toEqual(['p2']);
    // p2 lets it go and takes the next train; p3 boards the first one a station later.
    s = walk(runUntil(s, (cycle + 1) * P + TRAIN.arrive + 0.2), 'p3', inDoor(2));
    s = walk(s, 'p2', inDoor(0));
    expect(s.players.p3.cohort).toBe(s.players.p1.cohort);
    expect(s.players.p2.cohort).not.toBe(s.players.p1.cohort);
    expect(seenBy(s, 'p1')).toEqual(['p1', 'p3']);
    expect(seenBy(s, 'p2')).toEqual(['p2']);

    // Seats belong to a train.
    s = applyCommand(put(s, 'p1', { x: 404.5, z: 600.95 }), 'p1', { t: 'act', act: 'seat', target: 'seat0' });
    const seatFor = (pid: string) => getPrompts(put(s, pid, { x: 404.5, z: 600.95 }), { ...s.players[pid], x: 404.5, z: 600.95 }).find((q) => q.act === 'seat');
    expect(seatFor('p3')?.disabled).toBe(true);
    expect(seatFor('p2')?.disabled).toBe(false);
  });

  test('a train keeps its riders together when it turns round at the end of the line', () => {
    let s = onPlatform(onPlatform({ ...morning(2), time: 600 }, 'p1'), 'p2');
    const cycle = cycleWith('branch', HOME_STOP, 'out', cycleOf(s.time) + 1);
    s = runUntil(s, cycle * P + TRAIN.arrive + 0.2);
    s = walk(walk(s, 'p1', inDoor(0)), 'p2', inDoor(2));
    s = runUntil(s, (cycle + 4) * P + 1);
    expect(s.players.p1.lineDir).toBe('back');
    expect(s.players.p1.cohort).toBe(s.players.p2.cohort);
    expect(seenBy(s, 'p1')).toEqual(['p1', 'p2']);
  });
});

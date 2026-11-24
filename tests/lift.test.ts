import { describe, expect, test } from 'vitest';
import { LIFT_BOSS_CAPACITY, LIFT_CAPACITY } from '../shared/constants.ts';
import { LIFT, LIFT_LAP, liftBossAboard, liftCallAt, liftCarAt, liftWait } from '../shared/hazards.ts';
import { LOBBY_BANK, OFFICE_BANK, liftBars } from '../shared/liftDoors.ts';
import { LIFT_CARS, LIFT_PITCH, areaAt, carDoorX, carSillZ, landingDoorX, landingRect, stationById } from '../shared/world.ts';
import { getPrompts } from '../server/sim/prompts.ts';
import { buildSnapshots } from '../server/sim/snapshot.ts';
import { addPlayer, createGame, patchPlayer } from '../server/sim/state.ts';
import type { GameState, Player } from '../server/sim/state.ts';
import { applyCommand, startDay, step } from '../server/sim/step.ts';
import { boardLift, crossSill, rideUntilOpenAt, takeLift } from './liftWalk.ts';

const DT = 0.05;
const NAMES = ['甲', '乙', '丙', '丁', '戊'];
const MID = 5;

/** A morning with everyone already through the turnstiles, the room clock rewound to 0. */
function lobby(players = 1, day = 1): GameState {
  const room = NAMES.slice(0, players).reduce((s, name, i) => addPlayer(s, `p${i + 1}`, name), createGame('1234', 7));
  const started = applyCommand({ ...room, introShown: true }, 'p1', { t: 'start' });
  const s: GameState = { ...(day === 1 ? started : startDay(started, day)), eventQueue: [], outbox: [] };
  return Object.keys(s.players).reduce<GameState>((acc, id) => patchPlayer(acc, id, { stage: 'lobby', badged: true }), s);
}

function run(s: GameState, seconds: number): GameState {
  let state = s;
  for (let t = 0; t < seconds; t += DT) state = step(state, DT);
  return state;
}
const heard = (s: GameState, pid: string, text: string): boolean => s.outbox.some((o) => o.to === pid && o.text.includes(text));
const snapOf = (s: GameState, pid: string) => {
  const snap = buildSnapshots(s).get(pid);
  if (!snap) throw new Error(`no snapshot for ${pid}`);
  return snap;
};
const press = (s: GameState, pid: string, target: string): GameState => {
  const st = stationById(target);
  if (!st) throw new Error(`no station ${target}`);
  return applyCommand(patchPlayer(s, pid, { x: st.x, z: st.z, movedAt: s.time }), pid, { t: 'act', act: 'lift', target });
};
const liftPrompt = (s: GameState, pid: string, target: string) => {
  const st = stationById(target);
  if (!st) throw new Error(`no station ${target}`);
  const there = patchPlayer(s, pid, { x: st.x, z: st.z });
  return getPrompts(there, there.players[pid]).find((q) => q.act === 'lift');
};
/** Seconds into the round at which car 0 stands open on the ground floor during a trip the director takes. */
const bossTripStart = (): number => Array.from({ length: 12 }, (_, lap) => lap * LIFT_LAP + 0.5).find((t) => liftBossAboard(liftCarAt(t, 0))) ?? -1;

describe('one lift bank for the whole building', () => {
  test('the lobby, the 12th floor and the cars all have the same two lifts, the same distance apart and in the same order', () => {
    expect(LOBBY_BANK.xs).toHaveLength(LIFT.cars);
    expect(OFFICE_BANK.xs).toHaveLength(LIFT.cars);
    expect(LIFT_CARS).toHaveLength(LIFT.cars);
    for (const bank of [LOBBY_BANK, OFFICE_BANK]) expect(bank.xs[1] - bank.xs[0]).toBeCloseTo(LIFT_PITCH);
    expect([LOBBY_BANK.width, LOBBY_BANK.height]).toEqual([OFFICE_BANK.width, OFFICE_BANK.height]);
    expect(landingDoorX(0, 1) - landingDoorX(0, 0)).toBeCloseTo(LIFT_PITCH);
    expect(landingDoorX(1, 1) - landingDoorX(1, 0)).toBeCloseTo(LIFT_PITCH);
    // Lift 1 is on the low-x side on every floor, and its landing has room for both doors.
    expect(landingRect(0).x1).toBeLessThanOrEqual(landingRect(1).x0);
    expect(landingDoorX(1, 0)).toBeGreaterThan(landingRect(1).x0);
  });

  test('every car calls at every floor of the round with its doors open for several seconds; the two cars run half a round apart', () => {
    for (const car of [0, 1]) {
      const round = Array.from({ length: LIFT_LAP * 10 }, (_, i) => liftCarAt((car * LIFT_LAP) / 2 + i / 10, car));
      const open = round.filter((r) => r.doorsOpen);
      expect([...new Set(open.map((r) => r.stop))]).toEqual(LIFT.route.map((_, i) => i));
      expect(open.filter((r) => r.stop === 2).length / 10).toBeCloseTo(LIFT.dwell, 0);
      expect(Math.max(...round.map((r) => r.floor))).toBe(LIFT.floors);
    }
    expect(LIFT.dwell).toBeGreaterThanOrEqual(4);
    expect(liftCarAt(1, 0).doorsOpen && liftCarAt(1, 0).floor === LIFT.ground).toBe(true);
    expect(liftCarAt(1 + LIFT_LAP / 2, 1).floor).toBe(LIFT.ground);
    expect(liftWait(1, 0, LIFT.ground)).toBe(0);
    expect(liftWait(LIFT.dwell + 0.5, 0, LIFT.ground)).toBeCloseTo(LIFT_LAP / 2 - LIFT.dwell - 0.5 + LIFT_LAP / 2);
    expect(liftCallAt(LIFT.dwell + 0.5, LIFT.ground).car).toBe(1);
  });
});

describe('getting out on the right floor', () => {
  test('the car you board is the car you ride, and nothing happens on the 12th floor until you walk out yourself', () => {
    let s = boardLift({ ...lobby(), time: LIFT_LAP / 2 + 0.5 }, 'p1');
    expect(s.players.p1).toMatchObject({ stage: 'lift', liftCar: 1, liftFloor: 0, liftDown: false });
    expect(s.players.p1.x).toBeGreaterThan(LIFT_CARS[1].x0);
    expect(snapOf(s, 'p1').you.lift).toEqual({ car: 1, floor: 0, goal: LIFT.office });

    s = rideUntilOpenAt(s, 'p1', LIFT.office);
    expect(s.players.p1.stage).toBe('lift');
    s = crossSill(s, 'p1', true);
    expect(s.players.p1.stage).toBe('work');
    expect(areaAt(s.players.p1)).toBe('office');
    expect(s.outbox.some((o) => o.text.includes('第一个到公司'))).toBe(true);
  });

  test('staying in past the 12th floor carries you to the top and back before you get another chance', () => {
    let s = rideUntilOpenAt(boardLift(lobby(), 'p1'), 'p1', LIFT.office);
    const firstChance = s.time;
    s = run(s, LIFT.dwell + 0.5);
    expect(s.players.p1.stage).toBe('lift');
    expect(heard(s, 'p1', '坐过站了')).toBe(true);
    s = rideUntilOpenAt(s, 'p1', LIFT.floors);
    s = rideUntilOpenAt(run(s, LIFT.dwell), 'p1', LIFT.office);
    expect(s.time - firstChance).toBeGreaterThan(2 * LIFT.dwell);
    expect(crossSill(s, 'p1', true).players.p1.stage).toBe('work');
  });

  test('walking out on a wrong floor leaves you on its landing until a car opens there again', () => {
    let s = takeLift(lobby(), 'p1', LIFT.ground, MID);
    expect(s.players.p1).toMatchObject({ stage: 'lift', liftFloor: MID });
    expect(heard(s, 'p1', '下错了')).toBe(true);
    expect(snapOf(s, 'p1').you.lift?.floor).toBe(MID);
    expect(snapOf(s, 'p1').you.tasks[0].title).toContain(`${MID} 楼`);
    expect(liftBars(s.time + LIFT.dwell + 1, snapOf(s, 'p1').you.lift)).toHaveLength(1);

    // The car has gone: its shut doors cannot be walked through.
    s = run(s, LIFT.dwell + 1);
    expect(crossSill(s, 'p1', false).players.p1).toMatchObject({ liftFloor: MID });
    expect(crossSill(s, 'p1', false).players.p1.z).toBeLessThan(carSillZ(0));

    // Wait for the same car to come round, walk back in, and this time get it right.
    const stranded = s.time;
    s = crossSill(rideUntilOpenAt(s, 'p1', MID), 'p1', false);
    expect(s.players.p1.liftFloor).toBe(0);
    expect(s.time - stranded).toBeGreaterThan(10);
    s = crossSill(rideUntilOpenAt(s, 'p1', LIFT.office), 'p1', true);
    expect(s.players.p1.stage).toBe('work');
  });

  test('the other lift stops on that landing too: lean into its doorway while it is open and you are in that car', () => {
    let s = takeLift(lobby(), 'p1', LIFT.ground, MID);
    for (let i = 0; i < 4000 && !(liftCarAt(s.time, 1).doorsOpen && liftCarAt(s.time, 1).floor === MID); i++) s = step(s, DT);
    s = step(patchPlayer(s, 'p1', { x: landingDoorX(0, 1), z: carSillZ(0) - 0.4, movedAt: s.time }), DT);
    expect(s.players.p1).toMatchObject({ liftCar: 1, liftFloor: 0 });
    expect(s.players.p1.x).toBeCloseTo(carDoorX(1));
    expect(s.players.p1.z).toBeGreaterThan(carSillZ(1));
  });

  test('riding the whole round back to the ground floor puts you back in the lobby to start again', () => {
    let s = rideUntilOpenAt(boardLift(lobby(), 'p1'), 'p1', LIFT.office);
    s = crossSill(rideUntilOpenAt(run(s, LIFT_LAP / 2), 'p1', LIFT.ground), 'p1', true);
    expect(s.players.p1).toMatchObject({ stage: 'lobby', badged: true });
    expect(areaAt(s.players.p1)).toBe('plaza');
    expect(liftPrompt(s, 'p1', 'lift0')).toBeDefined();
  });

  test('shut doors keep riders in: nobody leaves a moving car', () => {
    let s = run(boardLift(lobby(), 'p1'), LIFT.dwell + 1);
    expect(liftCarAt(s.time, 0).doorsOpen).toBe(false);
    s = crossSill(s, 'p1', true);
    expect(s.players.p1).toMatchObject({ stage: 'lift', liftFloor: 0 });
    expect(s.players.p1.z).toBeGreaterThan(carSillZ(0));
    expect(liftBars(s.time, { car: 0, floor: 0 })).toHaveLength(1);
    expect(liftBars(0.5, { car: 0, floor: 0 })).toEqual([]);
  });
});

describe('away days: down again from the 12th floor', () => {
  const upstairs = (): GameState => patchPlayer(lobby(1, 2), 'p1', { stage: 'dispatch', hasSlip: true, clockedIn: true });

  test('on an away day the 12th floor is where you are told about it', () => {
    const s = takeLift(lobby(1, 2), 'p1', LIFT.ground, LIFT.office);
    expect(s.site).toBe('warehouse');
    expect(s.players.p1).toMatchObject({ stage: 'dispatch', clockedIn: true });
    expect(areaAt(s.players.p1)).toBe('office');
  });

  test('the ride down ends when you walk out on the ground floor, by the door of the car you were in', () => {
    let s = boardLift(upstairs(), 'p1', LIFT.office);
    expect(s.players.p1).toMatchObject({ stage: 'lift', liftDown: true });
    expect(snapOf(s, 'p1').you.lift?.goal).toBe(LIFT.ground);
    const car = s.players.p1.liftCar;
    s = crossSill(rideUntilOpenAt(s, 'p1', LIFT.ground), 'p1', true);
    expect(s.players.p1.stage).toBe('depart');
    expect(areaAt(s.players.p1)).toBe('plaza');
    expect(Math.abs(s.players.p1.x - LOBBY_BANK.xs[car])).toBeLessThan(1);
  });

  test('getting out on the 12th floor again just puts you back at reception', () => {
    let s = boardLift({ ...upstairs(), time: 3 * (LIFT.dwell + LIFT.travel) + 0.5 }, 'p1', LIFT.office);
    expect(liftCarAt(s.time, s.players.p1.liftCar).up).toBe(true);
    s = crossSill(rideUntilOpenAt(run(s, LIFT.dwell + 1), 'p1', LIFT.office), 'p1', true);
    expect(s.players.p1.stage).toBe('dispatch');
    expect(heard(s, 'p1', '你要去的是 1 楼')).toBe(true);
  });
});

describe('who fits and who sees whom', () => {
  const everyoneBoards = (s0: GameState, target: string): GameState => Object.keys(s0.players).reduce((s, id) => press(s, id, target), s0);
  const aboard = (s: GameState): string[] => Object.keys(s.players).filter((id) => s.players[id].stage === 'lift');

  test('a car takes a limited number of interns; the rest see it is full and wait', () => {
    const s = everyoneBoards({ ...lobby(5), time: 0.5 }, 'lift0');
    expect(aboard(s)).toHaveLength(LIFT_CAPACITY);
    expect(liftPrompt(s, 'p5', 'lift0')).toMatchObject({ disabled: true, label: expect.stringContaining('满员') });
    expect(liftPrompt(s, 'p5', 'lift1')).toMatchObject({ disabled: true, label: expect.stringContaining('1 号梯') });
  });

  test('a shut lift cannot be entered and says where it is', () => {
    const s = { ...lobby(), time: LIFT.dwell + 1 };
    expect(liftPrompt(s, 'p1', 'lift0')).toMatchObject({ disabled: true, label: expect.stringContaining('楼') });
    expect(press(s, 'p1', 'lift0').players.p1.stage).toBe('lobby');
    expect(liftPrompt(patchPlayer(s, 'p1', { badged: false }), 'p1', 'lift0')?.disabled).toBe(true);
  });

  test('when the director cuts in only one intern fits', () => {
    const time = bossTripStart();
    expect(time).toBeGreaterThan(0);
    const s = everyoneBoards({ ...lobby(2), time }, 'lift0');
    expect(aboard(s)).toHaveLength(LIFT_BOSS_CAPACITY);
    expect(liftPrompt(s, 'p2', 'lift0')?.label).toContain('插队');
  });

  test('a supervisor rides without taking an intern\'s place and walks out to work like anyone else', () => {
    const fired: Partial<Player> = { fired: true };
    let s = everyoneBoards({ ...patchPlayer(lobby(5), 'p1', fired), time: 0.5 }, 'lift0');
    expect(aboard(s)).toHaveLength(LIFT_CAPACITY + 1);
    s = crossSill(rideUntilOpenAt(s, 'p1', LIFT.office), 'p1', true);
    expect(s.players.p1.stage).toBe('work');
    expect(s.players.p1.tasks).toEqual([]);
  });

  test('riders of one car see each other, but not the other car, nor whoever got out on a floor they have left', () => {
    let s = everyoneBoards({ ...lobby(3), time: 0.5 }, 'lift0');
    s = patchPlayer(s, 'p3', { stage: 'lobby', cohort: null });
    s = boardLift({ ...s, time: LIFT_LAP / 2 + 0.5 }, 'p3');
    const seen = (viewer: string): string[] => snapOf(s, viewer).players.map((p) => p.id).sort();
    s = step(s, DT);
    expect(seen('p1')).toEqual(['p1', 'p2']);
    expect(seen('p3')).toEqual(['p3']);

    s = crossSill(rideUntilOpenAt(s, 'p2', MID), 'p2', true);
    expect(seen('p1')).toEqual(['p1', 'p2']);
    s = run(s, LIFT.dwell + 1);
    expect(seen('p1')).toEqual(['p1']);
    expect(seen('p2')).toEqual(['p2']);
  });

  test('the to-do card says which floor is yours and that you have to walk', () => {
    const s = boardLift(lobby(), 'p1');
    const [chore] = snapOf(s, 'p1').you.tasks;
    expect(chore.text).toContain('12 楼门开时自己走出去');
    expect(chore.done).toBe(false);
    expect(heard(s, 'p1', '自己走出去')).toBe(true);
  });
});

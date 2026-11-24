import { describe, expect, test } from 'vitest';
import { COMMUTE_SECONDS, HOLD_SECONDS, VAN_EXIT_SECONDS, VAN_TOW_SECONDS, VAN_WAIT_SECONDS } from '../shared/constants.ts';
import { AVENUE, CROSSWALK, LANES, LIFT, SIGNAL, laneHit, signalAt, vehiclesAt } from '../shared/hazards.ts';
import { LOBBY_GATE_Z, TOWER_DOOR, TOWER_FACADE_Z, areaAt, stationById } from '../shared/world.ts';
import { getPrompts } from '../server/sim/prompts.ts';
import { buildSnapshots } from '../server/sim/snapshot.ts';
import { addPlayer, createGame, patchPlayer } from '../server/sim/state.ts';
import type { GameState, Player } from '../server/sim/state.ts';
import { applyCommand, startDay, step } from '../server/sim/step.ts';
import { boardLift, takeLift } from './liftWalk.ts';
import { subwayToPlaza } from './subwayWalk.ts';

const DT = 0.05;
/** Longer than any shuttle trip can last, the wait at the kerb and the walk-out included. */
const VAN_TRIP_MAX = VAN_WAIT_SECONDS + VAN_TOW_SECONDS + VAN_EXIT_SECONDS + 2;
const NAMES = ['甲', '乙', '丙', '丁', '戊'];

/** A fresh morning on `day` with the room clock rewound to 0, so trains and lifts are easy to time. */
function morning(players = 2, day = 1): GameState {
  const lobby = NAMES.slice(0, players).reduce((s, name, i) => addPlayer(s, `p${i + 1}`, name), createGame('1234', 7));
  const started = applyCommand({ ...lobby, introShown: true }, 'p1', { t: 'start' });
  return { ...(day === 1 ? started : startDay(started, day)), eventQueue: [], outbox: [] };
}

function run(s: GameState, seconds: number): GameState {
  let state = s;
  for (let t = 0; t < seconds; t += DT) state = step(state, DT);
  return state;
}

const runUntil = (s: GameState, time: number): GameState => run(s, Math.max(0, time - s.time));
const put = (s: GameState, pid: string, patch: Partial<Player>): GameState => patchPlayer(s, pid, { movedAt: s.time, ...patch });
const at = (s: GameState, pid: string, stationId: string, patch: Partial<Player> = {}): GameState => {
  const st = stationById(stationId);
  if (!st) throw new Error(`no station ${stationId}`);
  return put(s, pid, { x: st.x, z: st.z, ...patch });
};
const act = (s: GameState, pid: string, kind: Parameters<typeof applyCommand>[2] & { t: 'act' }): GameState => applyCommand(s, pid, kind);
const press = (s: GameState, pid: string, name: string, target: string): GameState => act(s, pid, { t: 'act', act: name as never, target });
const heard = (s: GameState, text: string): boolean => s.outbox.some((o) => o.text.includes(text));
const ids = (s: GameState): string[] => Object.keys(s.players);
const everyone = (s: GameState, fn: (acc: GameState, id: string) => GameState): GameState => ids(s).reduce(fn, s);

/** Swipe until the turnstile gives in (it is allowed to fail). */
function badgeIn(s0: GameState, pid: string): GameState {
  let s = at(s0, pid, 'badge1', { stage: 'lobby' });
  for (let i = 0; i < 20 && !s.players[pid].badged; i++) s = run(press(s, pid, 'badge', 'badge1'), HOLD_SECONDS.badge + 0.1);
  return s;
}

describe('the avenue', () => {
  test('traffic waiting at the red light leaves the crossing clear in every lane', () => {
    const lanes = LANES.filter((l) => l.area === 'plaza');
    expect(lanes.length).toBeGreaterThanOrEqual(4);
    for (const cycle of [0, 1, 7]) {
      const t = cycle * SIGNAL.period + SIGNAL.go + 1;
      expect(signalAt(t).walk).toBe(true);
      for (const l of lanes) {
        const blocked = vehiclesAt(l, t).some((x) => x + l.length / 2 > CROSSWALK.x0 && x - l.length / 2 < CROSSWALK.x1);
        expect(blocked, `${l.id} cycle ${cycle}`).toBe(false);
        // The queue behind the line stands still; whatever had already passed it drives on (tests/signalTraffic.test.ts).
      }
    }
  });

  test('jaywalking on a green light for cars throws you back to the far sidewalk', () => {
    const lane = LANES.find((l) => l.id === 'ave2') as (typeof LANES)[number];
    const t = 3;
    const x = vehiclesAt(lane, t)[0];
    expect(laneHit('plaza', x, lane.z, t)).not.toBeNull();
    const s = step(put({ ...morning(1), time: t - DT }, 'p1', { stage: 'plaza', x: Math.min(529, Math.max(501, x)), z: lane.z }), DT);
    if (laneHit('plaza', s.players.p1.x, lane.z, t)) expect(s.players.p1.z).toBeLessThan(AVENUE.z0);
  });
});

describe('tower lobby', () => {
  test('walking through the revolving door starts the lobby stage', () => {
    const outside = step(put(morning(1), 'p1', { stage: 'plaza', x: 515, z: TOWER_FACADE_Z - 1 }), DT);
    const inside = step(put(outside, 'p1', { x: (TOWER_DOOR.from + TOWER_DOOR.to) / 2, z: TOWER_FACADE_Z + 0.8 }), DT);
    expect(outside.players.p1.stage).toBe('plaza');
    expect(inside.players.p1.stage).toBe('lobby');
  });

  test('the guard sends back anyone who walks past the turnstiles without swiping', () => {
    const sneaking = step(put(morning(1), 'p1', { stage: 'lobby', x: 512.6, z: LOBBY_GATE_Z + 1.5 }), DT);
    const badged = step(put(morning(1), 'p1', { stage: 'lobby', badged: true, x: 512.6, z: LOBBY_GATE_Z + 1.5 }), DT);
    expect(sneaking.players.p1.z).toBeLessThan(LOBBY_GATE_Z);
    expect(heard(sneaking, '保安')).toBe(true);
    expect(badged.players.p1.z).toBeGreaterThan(LOBBY_GATE_Z);
  });

  test('a badge swipe sometimes fails and has to be repeated, but always works in the end', () => {
    const outcomes = Array.from({ length: 30 }, (_, seed) => {
      const s = run(press(at({ ...morning(1), seed }, 'p1', 'badge1', { stage: 'lobby' }), 'p1', 'badge', 'badge1'), HOLD_SECONDS.badge + 0.1);
      return { ok: s.players.p1.badged, refused: heard(s, '再刷一次') };
    });
    expect(outcomes.some((o) => o.ok)).toBe(true);
    expect(outcomes.some((o) => !o.ok && o.refused)).toBe(true);
    expect(outcomes.every((o) => o.ok !== o.refused)).toBe(true);
    expect(badgeIn(morning(1), 'p1').players.p1.badged).toBe(true);
  });

  test('the lifts are closed to anyone who has not swiped', () => {
    const s = at({ ...morning(1), time: 1 }, 'p1', 'lift0', { stage: 'lobby' });
    expect(getPrompts(s, s.players.p1).find((q) => q.act === 'lift')?.disabled).toBe(true);
  });
});

// The lift rules have their own file: tests/lift.test.ts.

/** Take a lone intern from the platform to the 12th floor by the book. */
function soloToTwelfth(s0: GameState): GameState {
  // The subway leg is walked for real (tests/subway.test.ts covers its rules).
  let s = subwayToPlaza(runUntil(s0, s0.time + 0.1), 'p1');
  expect(s.players.p1.stage).toBe('plaza');
  s = step(put(s, 'p1', { x: 515, z: TOWER_FACADE_Z + 1 }), DT);
  expect(s.players.p1.stage).toBe('lobby');
  return takeLift(badgeIn(s, 'p1'), 'p1', LIFT.ground, LIFT.office);
}

describe('whole journeys', () => {
  test('a solo intern gets from the platform to a desk on an office day', () => {
    const s = soloToTwelfth(morning(1));
    expect(s.players.p1.stage).toBe('work');
    expect(areaAt(s.players.p1)).toBe('office');
    expect(s.players.p1.tasks.length).toBeGreaterThan(0);
  });

  test('on an away day a solo intern clocks in upstairs, collects the slip, rides down and drives the van to the warehouse', () => {
    let s = soloToTwelfth(morning(1, 2));
    expect(s.site).toBe('warehouse');
    expect(s.players.p1).toMatchObject({ stage: 'dispatch', clockedIn: true });
    expect(areaAt(s.players.p1)).toBe('office');
    expect(getPrompts(at(s, 'p1', 'lift12'), at(s, 'p1', 'lift12').players.p1).find((q) => q.act === 'lift')?.disabled).toBe(true);

    s = run(press(at(s, 'p1', 'bossdesk'), 'p1', 'slip', 'bossdesk'), HOLD_SECONDS.slip + 0.1);
    expect(s.players.p1.hasSlip).toBe(true);
    s = boardLift(s, 'p1', LIFT.office);
    expect(s.players.p1.liftDown).toBe(true);
    s = takeLift(s, 'p1', LIFT.office, LIFT.ground);
    expect(s.players.p1.stage).toBe('depart');
    expect(areaAt(s.players.p1)).toBe('plaza');

    s = step(press(at(s, 'p1', 'shuttle'), 'p1', 'drive', 'shuttle'), DT);
    expect(s.players.p1.stage).toBe('van');
    expect(areaAt(s.players.p1)).toBe('van');
    // Alone, the van does not wait for anyone.
    expect(s.vans[0].drive).not.toBeNull();
    expect(s.players.p1.busy).toBeNull();
    // Nobody touches the wheel: the sat-nav creeps there, and the rider left sitting is walked out in the end.
    s = run(s, VAN_TRIP_MAX);
    expect(s.players.p1.stage).toBe('work');
    expect(areaAt(s.players.p1)).toBe('warehouse');
    expect(s.vans).toHaveLength(0);
  });

  test('lateness is judged on reaching the office, not the warehouse', () => {
    let s = soloToTwelfth(morning(1, 2));
    const before = s.players.p1.kpi;
    s = at({ ...s, time: s.dayStartedAt + COMMUTE_SECONDS + 60, outbox: [] }, 'p1', 'shuttle', { stage: 'depart', hasSlip: true });
    s = run(press(s, 'p1', 'drive', 'shuttle'), VAN_TRIP_MAX);
    expect(s.players.p1.stage).toBe('work');
    expect(heard(s, '迟到')).toBe(false);
    expect(s.players.p1.kpi).toBeGreaterThanOrEqual(before);
  });

  test('the morning alarm no longer gives the away day away, and office stations stay shut until work starts', () => {
    const s = startDay(morning(1), 2);
    expect(heard(s, '外派')).toBe(false);
    const upstairs = at(s, 'p1', 'perfpc', { stage: 'dispatch' });
    expect(getPrompts(upstairs, upstairs.players.p1).some((q) => q.act === 'tamper' || q.act === 'phone')).toBe(false);
  });
});

describe('the shuttle', () => {
  const kerb = (players: number): GameState => everyone(morning(players, 2), (acc, id) => at(acc, id, 'shuttle', { stage: 'depart', clockedIn: true, hasSlip: true }));

  test('the first aboard drives, the others ride, and everyone arrives together', () => {
    let s = press(kerb(3), 'p1', 'drive', 'shuttle');
    expect(getPrompts(s, s.players.p2).find((q) => q.target === 'shuttle')?.act).toBe('ride');
    s = press(s, 'p2', 'ride', 'shuttle');
    expect(s.players.p2.cohort).toBe(s.players.p1.cohort);
    expect(s.players.p2.seat).not.toBe(s.players.p1.seat);

    // p3 dawdles: the van leaves when the wait is up and a fresh one can be boarded.
    s = run(s, VAN_WAIT_SECONDS + 0.2);
    expect(s.vans[0].drive).not.toBeNull();
    expect(s.players.p2.busy).toBeNull();
    expect(getPrompts(s, s.players.p3).find((q) => q.target === 'shuttle')?.act).toBe('drive');
    s = press(s, 'p3', 'drive', 'shuttle');
    expect(buildSnapshots(s).get('p3')?.players.map((p) => p.id)).toEqual(['p3']);

    s = run(s, 20);
    expect([s.players.p1.stage, s.players.p2.stage]).toEqual(['van', 'van']);
    s = run(s, VAN_TRIP_MAX);
    expect([s.players.p1.stage, s.players.p2.stage, s.players.p3.stage]).toEqual(['work', 'work', 'work']);
    expect(areaAt(s.players.p2)).toBe('warehouse');
  });

  test('on office days the shuttle offers nothing', () => {
    const s = at(morning(1), 'p1', 'shuttle', { stage: 'plaza' });
    expect(getPrompts(s, s.players.p1).some((q) => q.target === 'shuttle')).toBe(false);
  });
});

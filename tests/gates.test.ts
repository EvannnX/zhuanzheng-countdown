import { describe, expect, test } from 'vitest';
import { pickActionSpot, spotIsClear } from '../client/actionSpot.ts';
import { HOLD_SECONDS, LIFT_RIDE_SECONDS } from '../shared/constants.ts';
import { GATE, GATE_LANE_XS, closedLanes, laneDenied, laneOpener } from '../shared/gates.ts';
import type { GateWalker } from '../shared/gates.ts';
import { resolveCircle } from '../shared/geometry.ts';
import { LIFT, liftCarAt } from '../shared/hazards.ts';
import { LIFT_OPENINGS } from '../shared/liftDoors.ts';
import { COLLIDERS, LOBBY_GATE_Z, STATIONS, WALLS, areaAt, stationById } from '../shared/world.ts';
import { buildSnapshots } from '../server/sim/snapshot.ts';
import { addPlayer, createGame, patchPlayer } from '../server/sim/state.ts';
import type { GameState } from '../server/sim/state.ts';
import { applyCommand, step } from '../server/sim/step.ts';

const DT = 0.05;
const PLAYER_RADIUS = 0.3;

function morning(): GameState {
  const lobby = addPlayer(addPlayer(createGame('1234', 7), 'p1', '甲'), 'p2', '乙');
  return { ...applyCommand({ ...lobby, introShown: true }, 'p1', { t: 'start' }), eventQueue: [], outbox: [] };
}

function run(s: GameState, seconds: number): GameState {
  let state = s;
  for (let t = 0; t < seconds; t += DT) state = step(state, DT);
  return state;
}

const walker = (x: number, z: number, badged: boolean, deniedAt = 0): GateWalker => ({ x, z, badged, deniedAt });
const viewOf = (s: GameState, pid: string) => buildSnapshots(s).get('p2')?.players.find((p) => p.id === pid);

describe('lobby turnstile flaps', () => {
  const lane = 1;
  const x = GATE_LANE_XS[lane];

  test('there is one lane per badge reader and every lane is shut until somebody badged walks up', () => {
    expect(GATE_LANE_XS).toHaveLength(STATIONS.filter((s) => s.type === 'badge').length);
    expect(closedLanes([])).toHaveLength(GATE_LANE_XS.length);
    expect(laneOpener(lane, [walker(x, LOBBY_GATE_Z - 0.9, false)])).toBeUndefined();
  });

  test('a badged intern opens only their own lane, and it shuts again once they are clear on either side', () => {
    const near = [walker(x, LOBBY_GATE_Z - 0.9, true)];
    expect(laneOpener(lane, near)).toBeDefined();
    expect(GATE_LANE_XS.map((_, i) => laneOpener(i, near) !== undefined)).toEqual(GATE_LANE_XS.map((_, i) => i === lane));
    expect(laneOpener(lane, [walker(x, LOBBY_GATE_Z + GATE.openWithin - 0.1, true)])).toBeDefined();
    expect(laneOpener(lane, [walker(x, LOBBY_GATE_Z + GATE.openWithin + 0.2, true)])).toBeUndefined();
    expect(laneOpener(lane, [walker(x, LOBBY_GATE_Z - GATE.openWithin - 0.2, true)])).toBeUndefined();
  });

  test('shut flaps stop a walker who has not swiped, but a lane somebody holds open can be tailgated', () => {
    const push = (bars: ReturnType<typeof closedLanes>): number => {
      let at = { x, z: LOBBY_GATE_Z - 1 };
      for (let i = 0; i < 60; i++) at = resolveCircle(resolveCircle({ x: at.x, z: at.z + 0.05 }, PLAYER_RADIUS, COLLIDERS), PLAYER_RADIUS, bars);
      return at.z;
    };
    expect(push(closedLanes([walker(x, LOBBY_GATE_Z - 1, false)]))).toBeLessThan(LOBBY_GATE_Z);
    expect(push(closedLanes([walker(x, LOBBY_GATE_Z + 0.5, true)]))).toBeGreaterThan(LOBBY_GATE_Z + 1);
  });

  test('a refused card flashes its lane for a moment, then the lane goes back to idle', () => {
    const refused = [walker(x, LOBBY_GATE_Z - 0.9, false, 100)];
    expect(laneDenied(lane, refused, 100.2)).toBe(true);
    expect(laneDenied(lane + 1, refused, 100.2)).toBe(false);
    expect(laneDenied(lane, refused, 100 + GATE.denySeconds + 0.1)).toBe(false);
    expect(laneDenied(lane, [walker(x, LOBBY_GATE_Z - 0.9, false)], 0.2)).toBe(false);
  });

  test('everyone else sees a swipe fail and then succeed through the snapshot', () => {
    const st = stationById('badge1');
    if (!st) throw new Error('no badge1');
    let s = patchPlayer(morning(), 'p1', { x: st.x, z: st.z, stage: 'lobby' });
    expect(viewOf(s, 'p1')).toMatchObject({ badged: false, badgeDeniedAt: 0 });
    let refusals = 0;
    for (let i = 0; i < 40 && !s.players.p1.badged; i++) {
      const before = s.players.p1.badgeDeniedAt;
      s = run(applyCommand(s, 'p1', { t: 'act', act: 'badge', target: 'badge1' }), HOLD_SECONDS.badge + 0.1);
      if (s.players.p1.badgeDeniedAt > before) {
        refusals += 1;
        expect(viewOf(s, 'p1')?.badgeDeniedAt).toBeCloseTo(s.players.p1.badgeDeniedAt);
        expect(s.time - s.players.p1.badgeDeniedAt).toBeLessThan(GATE.denySeconds);
      }
    }
    expect(viewOf(s, 'p1')?.badged).toBe(true);
    expect(refusals).toBe(s.outbox.filter((o) => o.text.includes('再刷一次')).length);
  });
});

describe('lift doors and what is behind them', () => {
  test('every lift doorway is cut into a wall that still blocks walking', () => {
    for (const o of LIFT_OPENINGS) {
      const mid = { x: (o.from + o.to) / 2, z: o.at };
      expect(WALLS.some((w) => !w.low && mid.x >= w.x0 && mid.x <= w.x1 && mid.z >= w.z0 && mid.z <= w.z1)).toBe(true);
    }
  });

  test('a ride ends stopped at the destination with the doors open, in both directions', () => {
    const end = (down: boolean) => liftCarAt(LIFT.open - (down ? LIFT.period / 2 : 0) + LIFT_RIDE_SECONDS - 0.2, LIFT_RIDE_SECONDS, down);
    expect(end(false)).toEqual({ floor: LIFT.floors, doorsOpen: true, crowd: false });
    expect(end(true)).toEqual({ floor: 1, doorsOpen: true, crowd: false });
  });

  test('the car is shut while it moves and only ever opens on the boarding floor, a stop or the destination', () => {
    const ride = Array.from({ length: 140 }, (_, i) => liftCarAt(LIFT.open + (i * LIFT_RIDE_SECONDS) / 140, LIFT_RIDE_SECONDS));
    const open = ride.filter((r) => r.doorsOpen);
    expect(new Set(open.map((r) => r.floor)).size).toBe(3);
    expect(open.every((r) => r.crowd || r.floor === LIFT.floors)).toBe(true);
    expect(ride.some((r) => !r.doorsOpen)).toBe(true);
  });
});

describe('over-the-shoulder camera for routines', () => {
  const spots = ['fridge', 'wash0', 'wash1', 'wardrobe', 'pancake'].map((id) => {
    const st = stationById(id);
    if (!st) throw new Error(`no station ${id}`);
    return st;
  });
  const yaws = Array.from({ length: 16 }, (_, i) => (i / 16) * Math.PI * 2);

  test('whichever way the intern faces, the camera stands clear of walls and tall furniture and can see them', () => {
    for (const st of spots) {
      for (const yaw of yaws) {
        const cam = pickActionSpot(st, yaw);
        expect(spotIsClear(cam, st), `${st.id} @ ${yaw.toFixed(2)}`).toBe(true);
        expect(areaAt(cam), `${st.id} @ ${yaw.toFixed(2)}`).toBe(areaAt(st));
        expect(Math.hypot(cam.x - st.x, cam.z - st.z)).toBeGreaterThan(0.8);
      }
    }
  });

  test('in the open it takes the classic view over the left shoulder', () => {
    const cam = pickActionSpot({ x: 115, z: 606 }, 0);
    expect(cam.x).toBeCloseTo(115 - 1.5, 1);
    expect(cam.z).toBeCloseTo(606 + 1.1, 1);
  });

  test('boxed in on every side it falls back to a view from overhead instead of a wall', () => {
    const cell = [{ x0: -1, x1: 1, z0: -1, z1: -0.4 }, { x0: -1, x1: 1, z0: 0.4, z1: 1 }, { x0: -1, x1: -0.4, z0: -1, z1: 1 }, { x0: 0.4, x1: 1, z0: -1, z1: 1 }];
    const cam = pickActionSpot({ x: 0, z: 0 }, 0, cell);
    expect(Math.hypot(cam.x, cam.z)).toBeLessThan(0.4);
    expect(cam.height).toBeGreaterThan(2);
  });
});

import { describe, expect, test } from 'vitest';
import { ASSIST_REWARD, CARRY_DROP_COST, CARRY_LINK, CARRY_LINK_SLACK, CARRY_SPEED_FACTOR, UNLOAD_REWARD } from '../shared/constants.ts';
import { dist } from '../shared/geometry.ts';
import { crateSpot, stationById } from '../shared/world.ts';
import { unloadCrates } from '../server/sim/carry.ts';
import { arrive } from '../server/sim/commute.ts';
import { getPrompts } from '../server/sim/prompts.ts';
import { buildSnapshots } from '../server/sim/snapshot.ts';
import { addPlayer, createGame, patchPlayer } from '../server/sim/state.ts';
import type { GameState } from '../server/sim/state.ts';
import { applyCommand, startDay, step } from '../server/sim/step.ts';

const DT = 0.05;
const NAMES = ['甲', '乙', '丙'];
/** Metres a carrier covers per tick at a carrying shuffle. */
const STRIDE = 4.2 * CARRY_SPEED_FACTOR * DT;
type Way = { x: number; z: number };
const STILL: Way = { x: 0, z: 0 };
const EAST: Way = { x: 1, z: 0 };
const WEST: Way = { x: -1, z: 0 };

/** Day two at the warehouse, everybody at work, the boss parked out of the way. */
function warehouse(players = 2): GameState {
  const lobby = NAMES.slice(0, players).reduce((s, name, i) => addPlayer(s, `p${i + 1}`, name), createGame('1234', 7));
  const started = startDay(applyCommand({ ...lobby, introShown: true }, 'p1', { t: 'start' }), 2);
  const atWork = Object.keys(started.players).reduce((s, id) => patchPlayer(arrive(s, id), id, { kpi: 0, tasks: [] }), started);
  return { ...atWork, eventQueue: [], outbox: [], npcs: atWork.npcs.map((n) => ({ ...n, x: 339, z: 601, path: [], waitUntil: 1e9 })) };
}

const put = (s: GameState, pid: string, x: number, z: number): GameState => patchPlayer(s, pid, { x, z, movedAt: s.time });
const press = (s: GameState, pid: string, act: string, target: string): GameState => applyCommand(s, pid, { t: 'act', act: act as never, target });
const you = (s: GameState, pid: string) => buildSnapshots(s).get(pid)?.you;
const heard = (s: GameState, text: string): boolean => s.outbox.some((o) => o.text.includes(text));

/**
 * What a browser does with a carrier's keys: step that way, but never further
 * from the partner than the link allows (the same clamp as client/awayDay.ts),
 * then report the position.
 */
function stepCarrier(s: GameState, pid: string, other: string, way: Way): GameState {
  if (way.x === 0 && way.z === 0) return s;
  const me = s.players[pid];
  const partner = s.players[other];
  const want = { x: me.x + way.x * STRIDE, z: me.z + way.z * STRIDE };
  const gap = dist(want, partner);
  const k = gap > CARRY_LINK ? CARRY_LINK / gap : 1;
  const next = { x: partner.x + (want.x - partner.x) * k, z: partner.z + (want.z - partner.z) * k };
  return applyCommand(s, pid, { t: 'move', ...next, yaw: 0, air: false });
}

function walk(s0: GameState, seconds: number, p1: Way, p2: Way): GameState {
  let s = s0;
  for (let t = 0; t < seconds; t += DT) s = step(stepCarrier(stepCarrier(s, 'p1', 'p2', p1), 'p2', 'p1', p2), DT);
  return s;
}

/** Interns at the shuttle's tailgate with one crate on the ground. */
function atTailgate(players = 2): { s: GameState; crate: string } {
  const spot = crateSpot(0);
  const based = unloadCrates(warehouse(players), 1, 0);
  const s = Object.keys(based.players).reduce((acc, id, i) => put(acc, id, spot.x + i * 0.8, spot.z + 1), based);
  return { s, crate: s.crates[0].id };
}

function lifted(): { s: GameState; crate: string } {
  const { s, crate } = atTailgate();
  return { s: { ...step(press(press(s, 'p1', 'unload', crate), 'p2', 'assist', crate), DT), outbox: [] }, crate };
}

describe('lifting a crate', () => {
  test('one prompt each: the first to press E waits, the second takes the other end', () => {
    const { s, crate } = atTailgate();
    expect(getPrompts(s, s.players.p1).find((q) => q.act === 'unload')).toMatchObject({ key: 'E', target: crate });
    const waiting = press(s, 'p1', 'unload', crate);
    expect(you(waiting, 'p1')?.busy).toMatchObject({ kind: 'hold', progress: 0 });
    // The wait is not a timer: nothing happens however long it lasts.
    let later = waiting;
    for (let t = 0; t < 5; t += DT) later = step(later, DT);
    expect(later.crates[0].hold).toBeNull();
    expect(you(later, 'p1')?.busy).toMatchObject({ kind: 'hold', progress: 0 });
    expect(getPrompts(later, later.players.p2).find((q) => q.act === 'assist')).toMatchObject({ key: 'E', target: crate });
    expect(press(later, 'p2', 'assist', crate).crates[0].hold).toMatchObject({ a: 'p1', b: 'p2' });
  });

  test('nobody is moved by the lift; the crate hangs half-way between the two, and their hands are full', () => {
    const { s: before } = atTailgate();
    const { s } = lifted();
    expect(s.players.p1).toMatchObject({ x: before.players.p1.x, z: before.players.p1.z });
    expect(s.crates[0].x).toBeCloseTo((s.players.p1.x + s.players.p2.x) / 2, 5);
    expect(getPrompts(s, s.players.p2).map((q) => q.act)).toEqual(['putdown']);
    expect(you(s, 'p1')?.busy).toBeNull();
    expect(you(s, 'p1')?.speedFactor).toBeCloseTo(CARRY_SPEED_FACTOR, 5);
  });

  test('alone in the room, one intern carries it alone by simply walking', () => {
    const { s, crate } = atTailgate(1);
    const solo = step(press(s, 'p1', 'unload', crate), DT);
    expect(solo.crates[0].hold).toMatchObject({ a: 'p1', b: null });
    const moved = step(put(solo, 'p1', solo.players.p1.x + 3, solo.players.p1.z), DT);
    expect(moved.crates[0].x).toBeGreaterThan(solo.crates[0].x + 2.5);
  });
});

describe('walking it together', () => {
  test('both walking takes the crate with them, in whatever direction each of them likes', () => {
    const { s } = lifted();
    const from = s.crates[0];
    const moved = walk(s, 2, EAST, EAST);
    expect(moved.crates[0].x - from.x).toBeGreaterThan(STRIDE * 38);
    expect(moved.crates[0].x).toBeCloseTo((moved.players.p1.x + moved.players.p2.x) / 2, 5);
    expect(you(moved, 'p1')?.carry).toMatchObject({ walking: [true, true] });
    // Not the same direction: one heads east, the other south-east. Still fine.
    const loose = walk(s, 2, EAST, { x: 0.7, z: 0.7 });
    expect(loose.crates[0].x - from.x).toBeGreaterThan(STRIDE * 25);
  });

  test('if the partner stands still, the walker is held back at the end of the link and the crate gets nowhere', () => {
    const { s } = lifted();
    const from = s.crates[0];
    const pulled = walk(s, 4, EAST, STILL);
    expect(dist(pulled.players.p1, pulled.players.p2)).toBeLessThanOrEqual(CARRY_LINK + 1e-6);
    expect(pulled.players.p2).toMatchObject({ x: s.players.p2.x, z: s.players.p2.z });
    expect(dist(pulled.crates[0], from)).toBeLessThan(CARRY_LINK);
    // Straining at the end of the link gets nobody anywhere: neither counts as walking, and the link shows as taut.
    expect(you(pulled, 'p1')?.carry).toMatchObject({ walking: [false, false], taut: true });
    expect(you(pulled, 'p2')?.carry).toEqual(you(pulled, 'p1')?.carry);
    expect(you(walk(s, 0.3, EAST, STILL), 'p2')?.carry?.walking).toEqual([true, false]);
    // Once stuck at the end of the link, pushing on moves nothing at all.
    expect(walk(pulled, 1, EAST, STILL).crates[0].x).toBeCloseTo(pulled.crates[0].x, 5);
  });

  test('the walker can still swing round a partner who stands still', () => {
    const { s } = lifted();
    const stuck = walk(s, 3, EAST, STILL);
    const swung = walk(stuck, 2, { x: 0, z: 1 }, STILL);
    expect(swung.players.p1.z).toBeGreaterThan(stuck.players.p1.z + 0.5);
    expect(dist(swung.players.p1, swung.players.p2)).toBeLessThanOrEqual(CARRY_LINK + 1e-6);
  });

  test('a carrier who breaks the link (lag, or cheating) is put back at the end of it', () => {
    const { s } = lifted();
    const ran = step(put(s, 'p1', s.players.p2.x + CARRY_LINK + CARRY_LINK_SLACK + 3, s.players.p2.z), DT);
    expect(dist(ran.players.p1, ran.players.p2)).toBeCloseTo(CARRY_LINK, 3);
    expect(ran.players.p1.spawnSeq).toBeGreaterThan(s.players.p1.spawnSeq);
    expect(ran.crates[0].hold).not.toBeNull();
  });

  test('both partners are always sent exactly the same carry, progress included', () => {
    let { s } = lifted();
    for (let i = 0; i < 60; i++) {
      s = walk(s, DT, i % 7 < 4 ? EAST : STILL, i % 5 < 3 ? EAST : WEST);
      const mine = you(s, 'p1')?.carry;
      expect(mine).not.toBeNull();
      expect(you(s, 'p2')?.carry).toEqual(mine);
    }
  });
});

describe('letting go and picking up again', () => {
  test('X sets it down where it is, unharmed, and the pair can lift it again', () => {
    const { s } = lifted();
    const moved = walk(s, 1, EAST, EAST);
    const down = step(press(moved, 'p2', 'putdown', moved.crates[0].id), DT);
    expect(down.crates[0]).toMatchObject({ hold: null, dents: 0, x: moved.crates[0].x });
    expect(you(down, 'p1')?.carry).toBeNull();
    const id = down.crates[0].id;
    expect(getPrompts(down, down.players.p1).some((q) => q.act === 'unload')).toBe(true);
    const again = step(press(press(down, 'p2', 'unload', id), 'p1', 'assist', id), DT);
    expect(again.crates[0].hold).toMatchObject({ a: 'p2', b: 'p1' });
    expect(walk(again, 1, EAST, EAST).crates[0].x).toBeGreaterThan(down.crates[0].x + 1);
  });

  test('a carrier knocked flat lets go: the crate is set down gently, with no penalty', () => {
    const { s } = lifted();
    const hit = step(patchPlayer(s, 'p2', { busy: { kind: 'hold', act: 'stun', target: '', startedAt: s.time, endsAt: s.time + 2 } }), DT);
    expect(hit.crates[0]).toMatchObject({ hold: null, dents: 0 });
    expect(heard(hit, '松手')).toBe(true);
  });

  test("yesterday's crates are gone in the morning", () => {
    const { s } = atTailgate();
    expect(step(startDay(s, 3), DT).crates).toHaveLength(0);
  });
});

describe('delivering', () => {
  /** A carrying pair put a short walk west of the crate's bay. */
  const nearBay = (dents = 0): GameState => {
    const { s } = lifted();
    const bay = stationById(s.crates[0].dest) as { x: number; z: number };
    const placed = put(put(s, 'p1', bay.x - 5, bay.z - 1), 'p2', bay.x - 6.5, bay.z - 1);
    return step({ ...placed, crates: placed.crates.map((c) => ({ ...c, dents, originDist: null })) }, DT);
  };

  test('walked into its bay the crate is set down by itself, pays both carriers and counts for the department', () => {
    const s = nearBay();
    const half = walk(s, 0.8, EAST, EAST);
    const progress = you(half, 'p1')?.carry?.progress ?? 0;
    expect(progress).toBeGreaterThan(0.1);
    expect(progress).toBeLessThan(1);
    expect(you(half, 'p2')?.carry?.progress).toBe(progress);
    const done = walk(s, 4, EAST, EAST);
    expect(done.crates).toHaveLength(0);
    expect(done.players.p1.kpi).toBe(UNLOAD_REWARD);
    expect(done.players.p2.kpi).toBe(UNLOAD_REWARD);
    expect(done.okr.done).toBe(s.okr.done + 1);
    expect(you(done, 'p1')?.carry).toBeNull();
  });

  test('one carrier straining towards the bay alone does not deliver it', () => {
    const stuck = walk(nearBay(), 6, EAST, STILL);
    expect(stuck.crates).toHaveLength(1);
    expect(stuck.players.p1.kpi).toBe(0);
  });

  test('a crate that fell over in the van pays less', () => {
    expect(unloadCrates(warehouse(2), 2, 1).crates.map((c) => c.dents)).toEqual([1, 0]);
    expect(walk(nearBay(1), 4, EAST, EAST).players.p1.kpi).toBe(UNLOAD_REWARD - CARRY_DROP_COST);
  });

  test('the to-do list says the van needs unloading, then where the crate in hand goes', () => {
    const { s } = atTailgate();
    expect(you(s, 'p1')?.tasks[0]).toMatchObject({ uid: 'unload', target: 'vantail' });
    const { s: carrying } = lifted();
    expect(you(carrying, 'p2')?.tasks[0]).toMatchObject({ uid: 'carry', target: carrying.crates[0].dest });
  });
});

describe('the two-person task in the warehouse', () => {
  const heavy = (): GameState => {
    const s = patchPlayer(warehouse(2), 'p1', { tasks: [{ uid: 'tx', defId: 'heavy', step: 0, dest: 'bayA' }] });
    const pile = stationById('boxpile') as { x: number; z: number };
    return press(put(put(s, 'p1', pile.x, pile.z), 'p2', pile.x, pile.z + 0.6), 'p1', 'work', 'boxpile');
  };

  test('it is the very same carry: the helper takes the other end and it only gets anywhere when both walk', () => {
    const waiting = heavy();
    expect(you(waiting, 'p1')?.busy).toMatchObject({ kind: 'hold', progress: 0 });
    const s = step(press(waiting, 'p2', 'assist', 'boxpile'), DT);
    expect(s.crates[0]).toMatchObject({ kind: 'task', ownerId: 'p1', dest: 'bayA' });
    expect(you(s, 'p1')?.carry).toEqual(you(s, 'p2')?.carry);
    const from = s.crates[0];
    expect(dist(walk(s, 3, EAST, STILL).crates[0], from)).toBeLessThan(CARRY_LINK);
    expect(walk(s, 3, EAST, EAST).crates[0].x).toBeGreaterThan(from.x + CARRY_LINK);
  });

  test('delivered to the bay it finishes the owner’s task and pays the helper', () => {
    const start = step(press(heavy(), 'p2', 'assist', 'boxpile'), DT);
    const bay = stationById('bayA') as { x: number; z: number };
    const done = step(put(put(start, 'p1', bay.x, bay.z - 0.5), 'p2', bay.x - 1.5, bay.z - 0.5), DT);
    expect(done.crates).toHaveLength(0);
    expect(done.players.p1.kpi).toBe(24);
    expect(done.players.p2.kpi).toBe(ASSIST_REWARD);
    expect(done.players.p1.tasks.some((t) => t.uid === 'tx')).toBe(false);
  });
});

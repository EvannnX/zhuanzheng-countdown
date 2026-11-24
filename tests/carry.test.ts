import { describe, expect, test } from 'vitest';
import { ASSIST_REWARD, CARRY_DROP_COST, CARRY_REACH, CARRY_SPEED_FACTOR, CARRY_STRAIN_SECONDS, UNLOAD_REWARD } from '../shared/constants.ts';
import { crateSpot, stationById } from '../shared/world.ts';
import { stepGrip, unloadCrates } from '../server/sim/carry.ts';
import type { Grip } from '../server/sim/carry.ts';
import { arrive } from '../server/sim/commute.ts';
import { getPrompts } from '../server/sim/prompts.ts';
import { buildSnapshots } from '../server/sim/snapshot.ts';
import { addPlayer, createGame, patchPlayer } from '../server/sim/state.ts';
import type { GameState } from '../server/sim/state.ts';
import { applyCommand, startDay, step } from '../server/sim/step.ts';

const DT = 0.05;
const NAMES = ['甲', '乙', '丙'];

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

/** Both carriers keep their end level the way a careful player would: push against the lean. */
function steady(s0: GameState, seconds: number, move: (s: GameState, t: number) => GameState = (s) => s): GameState {
  let s = s0;
  for (let t = 0; t < seconds && s.crates.some((c) => c.hold); t += DT) {
    const hold = s.crates.find((c) => c.hold)?.hold;
    if (!hold) break;
    [hold.a, hold.b].forEach((id, i) => {
      const g = hold.grips[i];
      const lean = g.pos + g.vel * 0.35;
      if (id) s = applyCommand(s, id, { t: 'bal', dir: lean > 0.1 ? -1 : lean < -0.1 ? 1 : 0 });
    });
    s = step(move(s, t), DT);
  }
  return s;
}

/** Two interns at the shuttle's tailgate with one crate on the ground. */
function atTailgate(players = 2): { s: GameState; crate: string } {
  const spot = crateSpot(0);
  const based = unloadCrates(warehouse(players), 1, 0);
  const s = Object.keys(based.players).reduce((acc, id, i) => put(acc, id, spot.x + i * 0.8, spot.z + 1), based);
  return { s, crate: s.crates[0].id };
}

function lifted(): { s: GameState; crate: string } {
  const { s, crate } = atTailgate();
  return { s: { ...press(press(s, 'p1', 'unload', crate), 'p2', 'assist', crate), outbox: [] }, crate };
}

describe('a grip', () => {
  const level: Grip = { pos: 0, vel: 0, push: 0 };
  const settle = (g: Grip, seconds: number, noise = 0.5): Grip => {
    let grip = g;
    for (let t = 0; t < seconds; t += DT) grip = stepGrip(grip, noise, 0, DT);
    return grip;
  };

  test('a level, undisturbed grip stays level; a leaning one tips further on its own', () => {
    expect(settle(level, 3).pos).toBe(0);
    expect(settle({ ...level, pos: 0.2 }, 2).pos).toBeGreaterThan(0.4);
  });

  test('pushing moves the grip the way it is pushed', () => {
    expect(settle({ ...level, push: 1 }, 0.5).pos).toBeGreaterThan(0.1);
    expect(settle({ ...level, push: -1 }, 0.5).pos).toBeLessThan(-0.1);
  });

  test('walking shakes it harder than standing still', () => {
    const still = Math.abs(stepGrip(level, 1, 0, DT).vel);
    expect(Math.abs(stepGrip(level, 1, 2.6, DT).vel)).toBeGreaterThan(still * 1.5);
  });
});

describe('unloading the shuttle', () => {
  test('one intern alone cannot lift a crate while a colleague is around: they wait, and anyone nearby may take the other end', () => {
    const { s, crate } = atTailgate();
    expect(getPrompts(s, s.players.p1).find((q) => q.act === 'unload')?.target).toBe(crate);
    const waiting = press(s, 'p1', 'unload', crate);
    expect(waiting.players.p1.busy).toMatchObject({ kind: 'hold', act: 'unload' });
    expect(you(waiting, 'p1')?.busy).toMatchObject({ kind: 'hold', progress: 0 });
    // The wait is not a timer: nothing happens however long it lasts.
    const later = (() => {
      let acc = waiting;
      for (let t = 0; t < 5; t += DT) acc = step(acc, DT);
      return acc;
    })();
    expect(later.crates[0].hold).toBeNull();
    expect(you(later, 'p1')?.busy).toMatchObject({ kind: 'hold', progress: 0 });
    expect(getPrompts(later, later.players.p2).find((q) => q.act === 'assist')?.target).toBe(crate);
  });

  test('once lifted, both partners are shown exactly the same carry: same grips, same strain, same progress', () => {
    let { s } = lifted();
    for (let i = 0; i < 40; i++) {
      s = step(applyCommand(s, 'p1', { t: 'bal', dir: i % 3 === 0 ? 1 : 0 }), DT);
      const mine = you(s, 'p1')?.carry;
      expect(mine).not.toBeNull();
      expect(you(s, 'p2')?.carry).toEqual(mine);
      expect(you(s, 'p1')?.busy).toBeNull();
      expect(you(s, 'p2')?.busy).toBeNull();
    }
    expect(you(s, 'p1')?.carry?.holders).toEqual(['p1', 'p2']);
  });

  test('carriers shuffle, and the only thing their hands can do is put the crate down', () => {
    const { s } = lifted();
    expect(you(s, 'p1')?.speedFactor).toBeCloseTo(CARRY_SPEED_FACTOR, 5);
    expect(getPrompts(s, s.players.p2).map((q) => q.act)).toEqual(['putdown']);
    const down = press(s, 'p2', 'putdown', s.crates[0].id);
    expect(down.crates[0]).toMatchObject({ hold: null, dents: 0 });
    expect(you(down, 'p1')?.carry).toBeNull();
  });

  test('if nobody balances it the crate tips, the strain fills and it hits the floor, dented', () => {
    let { s } = lifted();
    for (let t = 0; t < 30 && s.crates[0].hold; t += DT) s = step(s, DT);
    expect(s.crates[0].hold).toBeNull();
    expect(s.crates[0].dents).toBe(1);
    expect(heard(s, '摔在了地上')).toBe(true);
    // It lies where it fell and can be lifted again.
    expect(getPrompts(s, s.players.p1).some((q) => q.act === 'unload')).toBe(true);
  });

  test('walking apart pulls it out of their hands just the same', () => {
    let { s } = lifted();
    const a = s.players.p1;
    s = steady(s, CARRY_STRAIN_SECONDS + 1, (acc) => put(acc, 'p2', a.x + CARRY_REACH + 1, a.z));
    expect(s.crates[0].hold).toBeNull();
    expect(s.crates[0].dents).toBe(1);
  });

  test('kept level and walked to its bay, the crate pays both carriers and counts for the department', () => {
    const { s: start } = lifted();
    const bay = stationById(start.crates[0].dest) as { x: number; z: number };
    const from = { ...start.players.p1 };
    const walk = (acc: GameState, t: number): GameState => {
      const k = Math.min(1, t / 6);
      const x = from.x + (bay.x - from.x) * k;
      const z = from.z + (bay.z - from.z) * k;
      return put(put(acc, 'p1', x, z), 'p2', x + 0.8, z);
    };
    const mid = steady(start, 3, walk);
    const progress = you(mid, 'p1')?.carry?.progress ?? 0;
    expect(progress).toBeGreaterThan(0.2);
    expect(progress).toBeLessThan(0.9);
    expect(you(mid, 'p2')?.carry?.progress).toBe(progress);

    const done = steady(start, 12, walk);
    expect(done.crates).toHaveLength(0);
    expect(done.players.p1.kpi).toBe(UNLOAD_REWARD);
    expect(done.players.p2.kpi).toBe(UNLOAD_REWARD);
    expect(done.okr.done).toBe(start.okr.done + 1);
  });

  test('a crate that fell over in the van, or was dropped on the way, pays less', () => {
    const dented = unloadCrates(warehouse(2), 2, 1);
    expect(dented.crates.map((c) => c.dents)).toEqual([1, 0]);
    const bay = stationById(dented.crates[0].dest) as { x: number; z: number };
    const near = put(put(dented, 'p1', bay.x - 3, bay.z), 'p2', bay.x - 3.8, bay.z);
    const carried = press(press({ ...near, crates: near.crates.map((c, i) => (i === 0 ? { ...c, x: bay.x - 3, z: bay.z } : c)) }, 'p1', 'unload', dented.crates[0].id), 'p2', 'assist', dented.crates[0].id);
    const done = steady(carried, 6, (acc, t) => put(put(acc, 'p1', bay.x - 3 + Math.min(3, t * 2), bay.z), 'p2', bay.x - 3.8 + Math.min(3, t * 2), bay.z));
    expect(done.players.p1.kpi).toBe(UNLOAD_REWARD - CARRY_DROP_COST);
  });

  test('alone in the room, one intern just has to manage by themselves', () => {
    const { s, crate } = atTailgate(1);
    const solo = press(s, 'p1', 'unload', crate);
    expect(solo.crates[0].hold).toMatchObject({ a: 'p1', b: null });
    expect(you(solo, 'p1')?.carry?.holders).toEqual(['p1', null]);
  });

  test('a carrier knocked flat lets go; the crate stays where it was', () => {
    const { s } = lifted();
    const hit = step(patchPlayer(s, 'p2', { busy: { kind: 'hold', act: 'stun', target: '', startedAt: s.time, endsAt: s.time + 2 } }), DT);
    expect(hit.crates[0].hold).toBeNull();
    expect(you(hit, 'p1')?.carry).toBeNull();
  });

  test('the to-do list says the van needs unloading, then where the crate in hand goes', () => {
    const { s } = atTailgate();
    expect(you(s, 'p1')?.tasks[0]).toMatchObject({ uid: 'unload', target: 'vantail' });
    const { s: carrying } = lifted();
    expect(you(carrying, 'p2')?.tasks[0]).toMatchObject({ uid: 'carry', target: carrying.crates[0].dest });
  });

  test("yesterday's crates are gone in the morning", () => {
    const { s } = atTailgate();
    const next = step(startDay(s, 3), DT);
    expect(next.crates).toHaveLength(0);
  });
});

describe('the two-person task in the warehouse', () => {
  const heavy = (): GameState => {
    const s = patchPlayer(warehouse(2), 'p1', { tasks: [{ uid: 'tx', defId: 'heavy', step: 0, dest: 'bayA' }] });
    const pile = stationById('boxpile') as { x: number; z: number };
    return press(put(put(s, 'p1', pile.x, pile.z), 'p2', pile.x, pile.z + 0.6), 'p1', 'work', 'boxpile');
  };

  test('it uses the very same carry: the helper takes the other end and both get one shared set of bars', () => {
    const waiting = heavy();
    expect(you(waiting, 'p1')?.busy).toMatchObject({ kind: 'hold', progress: 0 });
    const s = step(press(waiting, 'p2', 'assist', 'boxpile'), DT);
    expect(s.crates[0]).toMatchObject({ kind: 'task', ownerId: 'p1', dest: 'bayA' });
    expect(you(s, 'p1')?.carry).toEqual(you(s, 'p2')?.carry);
    expect(you(s, 'p1')?.carry?.progress).toBe(you(s, 'p2')?.carry?.progress);
    expect(s.players.p1.carrying).toBeNull();
  });

  test('delivered to the bay it finishes the owner’s task and pays the helper; every drop costs both', () => {
    const start = step(press(heavy(), 'p2', 'assist', 'boxpile'), DT);
    const bay = stationById('bayA') as { x: number; z: number };
    const dropped = { ...start, crates: start.crates.map((c) => ({ ...c, dents: 1 })) };
    const done = steady(dropped, 3, (acc) => put(put(acc, 'p1', bay.x, bay.z), 'p2', bay.x + 0.8, bay.z));
    expect(done.crates).toHaveLength(0);
    expect(done.players.p1.kpi).toBe(24 - CARRY_DROP_COST);
    expect(done.players.p2.kpi).toBe(ASSIST_REWARD - CARRY_DROP_COST);
    expect(done.players.p1.tasks.some((t) => t.uid === 'tx')).toBe(false);
  });
});

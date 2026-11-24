import {
  ASSIST_REWARD,
  CARRY_DAMPING,
  CARRY_DELIVER_RANGE,
  CARRY_DROP_COST,
  CARRY_GRIP_LIMIT,
  CARRY_INSTABILITY,
  CARRY_JITTER,
  CARRY_MIN_REWARD,
  CARRY_PUSH,
  CARRY_REACH,
  CARRY_SAFE,
  CARRY_SPEED_FACTOR,
  CARRY_STRAIN_RECOVERY,
  CARRY_STRAIN_SECONDS,
  CARRY_WALK_JITTER,
  INTERACT_RANGE,
  UNLOAD_REWARD,
  WORK_ENERGY_COST,
} from '../../shared/constants.ts';
import { clamp, dist } from '../../shared/geometry.ts';
import type { Vec } from '../../shared/geometry.ts';
import type { CarryView, CrateView, Prompt, PromptKey, TaskView } from '../../shared/protocol.ts';
import { taskDef } from '../../shared/tasks.ts';
import { BAY_XS, crateSpot, stationById } from '../../shared/world.ts';
import { activePlayers, award, patchPlayer, roll, say } from './state.ts';
import type { GameState, Player } from './state.ts';
import { replaceTask, workOn } from './tasks.ts';
import { countTowardsGoal } from './teamwork.ts';

/** One carrier's end of the crate: where it is, how fast it is going, and which way they are pushing. */
export interface Grip {
  readonly pos: number;
  readonly vel: number;
  readonly push: -1 | 0 | 1;
}

export interface Hold {
  readonly a: string;
  /** Empty only when there is nobody else in the room to help. */
  readonly b: string | null;
  readonly grips: readonly [Grip, Grip];
  /** Seconds the crate has spent tipping or stretched; it falls at CARRY_STRAIN_SECONDS. */
  readonly strain: number;
  /** Where the carriers stood last tick: walking shakes the crate. */
  readonly last: readonly [Vec, Vec];
}

/** A crate that takes two: cargo off the shuttle, or the heavy item of somebody's task. */
export interface Crate {
  readonly id: string;
  readonly day: number;
  readonly kind: 'unload' | 'task';
  readonly x: number;
  readonly z: number;
  /** Task crates: whose job it is, and which. */
  readonly ownerId: string | null;
  readonly taskUid: string | null;
  /** Station it has to reach. */
  readonly dest: string;
  /** Times it has hit the floor (or fallen over in the van): each one costs part of the reward. */
  readonly dents: number;
  /** Distance to the destination when it was first lifted: the yardstick for the progress bar. */
  readonly originDist: number | null;
  readonly hold: Hold | null;
}

const CRATE_PREFIX = 'crate';
const LEVEL: Grip = { pos: 0, vel: 0, push: 0 };
const BAY_IDS = BAY_XS.map((_, i) => `bay${'ABC'[i]}`);

export const cratesToday = (s: GameState): Crate[] => s.crates.filter((c) => c.day === s.day);
export const carryOf = (s: GameState, pid: string): Crate | undefined => cratesToday(s).find((c) => c.hold && (c.hold.a === pid || c.hold.b === pid));
const holders = (hold: Hold): string[] => (hold.b ? [hold.a, hold.b] : [hold.a]);
const patchCrate = (s: GameState, id: string, patch: Partial<Crate>): GameState => ({ ...s, crates: s.crates.map((c) => (c.id === id ? { ...c, ...patch } : c)) });
const removeCrate = (s: GameState, id: string): GameState => ({ ...s, crates: s.crates.filter((c) => c.id !== id) });
const destOf = (crate: Crate): Vec => stationById(crate.dest) ?? crate;

/** What each carrier earns for this crate, after its knocks. */
export const cratePay = (crate: Crate, base: number): number => Math.max(CARRY_MIN_REWARD, base - CARRY_DROP_COST * crate.dents);

/** The shuttle's cargo, set down behind its tailgate. `dented` of them fell over on the way. */
export function unloadCrates(s: GameState, count: number, dented: number): GameState {
  const fresh: Crate[] = Array.from({ length: count }, (_, i) => ({
    id: `${CRATE_PREFIX}${s.nextUid + i}`,
    day: s.day,
    kind: 'unload',
    ...crateSpot(i),
    ownerId: null,
    taskUid: null,
    dest: BAY_IDS[i % BAY_IDS.length],
    dents: i < dented ? 1 : 0,
    originDist: null,
    hold: null,
  }));
  return { ...s, nextUid: s.nextUid + count, crates: [...cratesToday(s), ...fresh] };
}

/** Somebody already bent over this crate, waiting for a second pair of hands. */
const waitingAt = (s: GameState, crateId: string): Player | undefined =>
  activePlayers(s).find((o) => o.busy?.kind === 'hold' && o.busy.act === 'unload' && o.busy.target === crateId);

/** The owner of a two-person task step, holding on at its station until help arrives. */
const waitingOwner = (s: GameState, stationId: string, helperId: string): Player | undefined =>
  activePlayers(s).find((o) => o.id !== helperId && o.busy?.kind === 'hold' && o.busy.act === 'work' && o.busy.target === stationId && (workOn(o, stationId)?.step.crew ?? 1) > 1);

function lift(s: GameState, crateId: string, a: string, b: string | null): GameState {
  const crate = s.crates.find((c) => c.id === crateId);
  const first = s.players[a];
  if (!crate || !first) return s;
  const second = b ? s.players[b] : first;
  const hold: Hold = { a, b, grips: [LEVEL, LEVEL], strain: 0, last: [first, second ?? first] };
  const freed = [a, ...(b ? [b] : [])].reduce((acc, id) => patchPlayer(acc, id, { busy: null }), patchCrate(s, crateId, { hold }));
  return holders(hold).reduce((acc, id) => say(acc, id, '一、二、起！按 Q / E 稳住自己这头，别离搭档太远', 'alert'), freed);
}

/** Bend down to a crate on the floor. With a colleague in the room it takes two; alone you just have to manage. */
export function grabCrate(s: GameState, pid: string, crateId: string): GameState {
  const crate = cratesToday(s).find((c) => c.id === crateId);
  if (!crate || crate.hold || waitingAt(s, crateId)) return s;
  if (activePlayers(s).length < 2) return lift(s, crateId, pid, null);
  const waiting = patchPlayer(s, pid, { busy: { kind: 'hold', act: 'unload', target: crateId, startedAt: s.time, endsAt: s.time + 1 } });
  return say(waiting, 'all', `${s.players[pid].name} 抬不动大货箱：过去按 E 搭把手 KPI +${cratePay(crate, UNLOAD_REWARD)}`, 'alert');
}

/** A two-person task step turns into a crate the moment the helper takes the other end. */
function liftTaskItem(s: GameState, owner: Player, helperId: string, stationId: string): GameState {
  const job = workOn(owner, stationId);
  const st = stationById(stationId);
  if (!job || !st || !job.task.dest) return s;
  const tasks = owner.tasks.map((t) => (t.uid === job.task.uid ? { ...t, step: t.step + 1 } : t));
  const crate: Crate = { id: `${CRATE_PREFIX}${s.nextUid}`, day: s.day, kind: 'task', x: st.x, z: st.z, ownerId: owner.id, taskUid: job.task.uid, dest: job.task.dest, dents: 0, originDist: null, hold: null };
  const made = patchPlayer({ ...s, nextUid: s.nextUid + 1, crates: [...cratesToday(s), crate] }, owner.id, { tasks, energy: Math.max(0, owner.energy - WORK_ENERGY_COST) });
  return lift(made, crate.id, owner.id, helperId);
}

/** Take the other end: of a crate somebody is waiting at, or of the heavy item at a station. */
export function joinCarry(s: GameState, pid: string, target: string): GameState {
  const waiter = waitingAt(s, target);
  if (waiter && waiter.id !== pid) return lift(s, target, waiter.id, pid);
  const owner = waitingOwner(s, target, pid);
  return owner ? liftTaskItem(s, owner, pid, target) : s;
}

const midpoint = (s: GameState, hold: Hold): Vec => {
  const a = s.players[hold.a];
  const b = hold.b ? s.players[hold.b] : a;
  return { x: (a.x + (b ?? a).x) / 2, z: (a.z + (b ?? a).z) / 2 };
};

function setDown(s: GameState, crate: Crate, dent: boolean, text: string): GameState {
  const hold = crate.hold;
  if (!hold) return s;
  const still = holders(hold).filter((id) => s.players[id]);
  const at = still.length > 0 ? midpoint(s, { ...hold, a: still[0], b: still[1] ?? null }) : crate;
  const down = patchCrate(s, crate.id, { ...at, hold: null, dents: crate.dents + (dent ? 1 : 0) });
  return still.reduce((acc, id) => say(acc, id, text, dent ? 'bad' : 'info'), down);
}

/** Put the crate down on purpose: no harm done, anyone can pick it up again. */
export function putDown(s: GameState, pid: string): GameState {
  const crate = carryOf(s, pid);
  return crate ? setDown(s, crate, false, '货箱先放在这儿了，找到人再抬') : s;
}

/** Which way a carrier is pushing their end. */
export function balance(s: GameState, pid: string, dir: -1 | 0 | 1): GameState {
  const crate = carryOf(s, pid);
  const hold = crate?.hold;
  if (!crate || !hold) return s;
  const grips = hold.grips.map((g, i) => ((i === 0 ? hold.a : hold.b) === pid ? { ...g, push: dir } : g)) as unknown as readonly [Grip, Grip];
  return patchCrate(s, crate.id, { hold: { ...hold, grips } });
}

/** One end of the crate for one tick: it wants to tip, walking shakes it, the carrier pushes back. */
export function stepGrip(g: Grip, noise: number, walkSpeed: number, dt: number): Grip {
  const shake = (noise - 0.5) * 2 * CARRY_JITTER * (1 + walkSpeed * CARRY_WALK_JITTER);
  const vel = (g.vel + (CARRY_INSTABILITY * g.pos + shake + g.push * CARRY_PUSH) * dt) * Math.max(0, 1 - CARRY_DAMPING * dt);
  const pos = g.pos + vel * dt;
  const held = clamp(pos, -CARRY_GRIP_LIMIT, CARRY_GRIP_LIMIT);
  return { ...g, pos: held, vel: held === pos ? vel : 0 };
}

function deliver(s: GameState, crate: Crate, hold: Hold): GameState {
  const gone = removeCrate(s, crate.id);
  if (crate.kind === 'unload') {
    const pay = cratePay(crate, UNLOAD_REWARD);
    const paid = holders(hold).reduce((acc, id) => say(award(acc, id, pay), id, `货箱卸到位了 KPI +${pay}`, 'good'), gone);
    return countTowardsGoal(paid);
  }
  const owner = crate.ownerId ? gone.players[crate.ownerId] : undefined;
  const task = owner?.tasks.find((t) => t.uid === crate.taskUid);
  const def = task ? taskDef(task.defId) : undefined;
  if (!owner || !task || !def) return gone;
  const mainPay = Math.max(Math.ceil(def.kpi / 2), def.kpi - CARRY_DROP_COST * crate.dents);
  const helperPay = cratePay(crate, ASSIST_REWARD);
  const paidOwner = say(award(gone, owner.id, mainPay), owner.id, `完成「${def.title}」 KPI +${mainPay}`, 'good');
  const paid = holders(hold).filter((id) => id !== owner.id).reduce((acc, id) => say(award(acc, id, helperPay), id, `帮 ${owner.name} 抬完了 KPI +${helperPay}`, 'good'), paidOwner);
  return countTowardsGoal(replaceTask(paid, owner.id, task.uid));
}

const canCarry = (p: Player | undefined): p is Player => p !== undefined && !p.fired && p.stage === 'work' && p.busy === null;

function tickHeld(s0: GameState, crate: Crate, hold: Hold, dt: number): GameState {
  const a = s0.players[hold.a];
  const b = hold.b ? s0.players[hold.b] : undefined;
  if (!canCarry(a) || (hold.b !== null && !canCarry(b))) return setDown(s0, crate, false, '搭档松手了，货箱落在了地上');
  const [n0, s1] = roll(s0);
  const [n1, s] = roll(s1);
  const pair: readonly [Player, Player] = [a, b ?? a];
  const speeds = pair.map((p, i) => (dt > 0 ? dist(p, hold.last[i]) / dt : 0));
  const grips: readonly [Grip, Grip] = [stepGrip(hold.grips[0], n0, speeds[0], dt), b ? stepGrip(hold.grips[1], n1, speeds[1], dt) : LEVEL];
  const gap = dist(pair[0], pair[1]);
  const danger = grips.some((g) => Math.abs(g.pos) > CARRY_SAFE) || gap > CARRY_REACH;
  const strain = Math.max(0, hold.strain + (danger ? dt : -dt * CARRY_STRAIN_RECOVERY));
  const mid = midpoint(s, hold);
  const next: Hold = { ...hold, grips, strain, last: [pair[0], pair[1]] };
  const held = patchCrate(s, crate.id, { ...mid, hold: next, originDist: crate.originDist ?? Math.max(1, dist(mid, destOf(crate))) });
  if (strain >= CARRY_STRAIN_SECONDS) return setDown(held, { ...crate, ...mid, hold: next }, true, '货箱脱手摔在了地上！奖励打折，回去重新抬');
  return dist(mid, destOf(crate)) <= CARRY_DELIVER_RANGE ? deliver(held, crate, next) : held;
}

/** A task crate whose job is gone (stolen, reset, its owner left) has nowhere to go. */
const orphaned = (s: GameState, crate: Crate): boolean => crate.kind === 'task' && !s.players[crate.ownerId ?? '']?.tasks.some((t) => t.uid === crate.taskUid);

/** Wobble every crate being carried, and drop the ones that tipped for too long. */
export function tickCarries(s0: GameState, dt: number): GameState {
  if (s0.crates.length === 0) return s0;
  const today: GameState = { ...s0, crates: cratesToday(s0).filter((c) => !orphaned(s0, c)) };
  // Nobody stays bent over a crate that has already been lifted or taken away.
  const freed = activePlayers(today).reduce((acc, p) => {
    const bentOver = p.busy?.kind === 'hold' && p.busy.act === 'unload' ? p.busy.target : null;
    const stuck = bentOver !== null && today.crates.find((c) => c.id === bentOver)?.hold !== null;
    return stuck ? patchPlayer(acc, p.id, { busy: null }) : acc;
  }, today);
  return freed.crates.reduce((acc, c0) => {
    const crate = acc.crates.find((c) => c.id === c0.id);
    return crate?.hold ? tickHeld(acc, crate, crate.hold, dt) : acc;
  }, freed);
}

// ---- what the players are shown ----

const labelOf = (crate: Crate): string => stationById(crate.dest)?.label ?? '';
const payOf = (crate: Crate): number => cratePay(crate, crate.kind === 'unload' ? UNLOAD_REWARD : ASSIST_REWARD);

/** Carrying: the only thing left to do with your hands is to let go. */
export function carryPrompts(s: GameState, p: Player): Prompt[] | null {
  const crate = carryOf(s, p.id);
  return crate ? [{ key: 'X', act: 'putdown', target: crate.id, label: '放下货箱' }] : null;
}

/** A crate on the floor within reach: lift it, or take the other end from whoever is waiting. */
export function cratePrompts(s: GameState, p: Player, taken: readonly PromptKey[]): Prompt[] {
  const key = (['E', 'F'] as const).find((k) => !taken.includes(k));
  if (!key || p.stage !== 'work' || p.fired || p.carrying) return [];
  const near = cratesToday(s).filter((c) => !c.hold && dist(c, p) <= INTERACT_RANGE).sort((x, y) => dist(x, p) - dist(y, p))[0];
  if (!near) return [];
  const waiter = waitingAt(s, near.id);
  if (waiter) return [{ key, act: 'assist', target: near.id, label: `帮 ${waiter.name} 搭把手（KPI +${payOf(near)}）` }];
  return [{ key, act: 'unload', target: near.id, label: activePlayers(s).length < 2 ? '一个人硬抬大货箱' : '抬大货箱（要两个人）' }];
}

/** The same object for both partners: their bars are one bar. */
export function carryView(s: GameState, p: Player): CarryView | null {
  const crate = carryOf(s, p.id);
  const hold = crate?.hold;
  if (!crate || !hold) return null;
  const a = s.players[hold.a];
  const b = hold.b ? s.players[hold.b] : a;
  const left = dist(crate, destOf(crate));
  return {
    crateId: crate.id,
    holders: [hold.a, hold.b],
    grips: [hold.grips[0].pos, hold.grips[1].pos],
    strain: clamp(hold.strain / CARRY_STRAIN_SECONDS, 0, 1),
    progress: clamp(1 - (left - CARRY_DELIVER_RANGE) / Math.max(1, (crate.originDist ?? left) - CARRY_DELIVER_RANGE), 0, 1),
    dest: crate.dest,
    gap: a && b ? dist(a, b) : 0,
    reward: payOf(crate),
  };
}

export const crateViews = (s: GameState): CrateView[] =>
  cratesToday(s).map((c) => ({
    id: c.id,
    x: c.x,
    z: c.z,
    carried: c.hold !== null,
    holders: c.hold ? holders(c.hold) : [],
    tilt: c.hold ? clamp(c.hold.grips[0].pos - c.hold.grips[1].pos, -1, 1) : 0,
    dents: c.dents,
  }));

/** Carriers walk at a shuffle. */
export const carrySpeed = (s: GameState, p: Player): number => (carryOf(s, p.id) ? CARRY_SPEED_FACTOR : 1);

/** To-do lines for the cargo: where the crate in your hands goes, or that the van still needs unloading. */
export function carryTasks(s: GameState, p: Player): TaskView[] {
  if (p.fired) return [];
  const mine = carryOf(s, p.id);
  if (mine) return [{ uid: 'carry', title: '合抬货箱', text: `和搭档把货箱抬到${labelOf(mine)}，按 Q / E 稳住`, kpi: payOf(mine), target: mine.dest }];
  const waitingCrates = cratesToday(s).filter((c) => c.kind === 'unload' && !c.hold);
  if (waitingCrates.length === 0) return [];
  return [{ uid: 'unload', title: '卸货', text: `班车后面还有 ${waitingCrates.length} 箱货，找个同事一起抬进仓库`, kpi: UNLOAD_REWARD, target: 'vantail' }];
}

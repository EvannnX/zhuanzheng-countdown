import {
  ASSIST_REWARD,
  CARRY_DELIVER_RANGE,
  CARRY_DROP_COST,
  CARRY_LINK,
  CARRY_LINK_SLACK,
  CARRY_MIN_REWARD,
  CARRY_SOLO_REACH,
  CARRY_SPEED_FACTOR,
  CARRY_WALK_SECONDS,
  INTERACT_RANGE,
  UNLOAD_REWARD,
  WORK_ENERGY_COST,
} from '../../shared/constants.ts';
import { clamp, dist } from '../../shared/geometry.ts';
import type { Vec } from '../../shared/geometry.ts';
import type { CarryView, CrateView, Prompt, PromptKey, TaskView } from '../../shared/protocol.ts';
import { taskDef } from '../../shared/tasks.ts';
import { BAY_XS, crateSpot, stationById } from '../../shared/world.ts';
import { activePlayers, award, patchPlayer, say } from './state.ts';
import type { GameState, Player } from './state.ts';
import { replaceTask, workOn } from './tasks.ts';
import { teleport } from './travel.ts';
import { countTowardsGoal } from './teamwork.ts';

/** The two carriers of a crate. Each walks on their own feet; the crate hangs between them. */
export interface Hold {
  readonly a: string;
  /** Empty only when there is nobody else in the room to help. */
  readonly b: string | null;
  /** Where each carrier stood last tick, and when each last moved. */
  readonly last: readonly [Vec, Vec];
  readonly movedAt: readonly [number, number];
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
  /** Boxes that fell over in the van arrive dented, and pay less. */
  readonly dents: number;
  /** Distance to the destination when it was first lifted: the yardstick for the progress bar. */
  readonly originDist: number | null;
  readonly hold: Hold | null;
}

const CRATE_PREFIX = 'crate';
/** Less than this in a tick is standing still (a position report repeating itself). */
const MOVED = 0.01;
const TAUT_MARGIN = 0.2;
const LONG_AGO = Number.NEGATIVE_INFINITY;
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
  const second = (b ? s.players[b] : undefined) ?? first;
  const hold: Hold = { a, b, last: [first, second], movedAt: [LONG_AGO, LONG_AGO] };
  const freed = holders(hold).reduce((acc, id) => patchPlayer(acc, id, { busy: null }), patchCrate(s, crateId, { hold }));
  const text = b ? '抬起来了！各走各的就行，但箱子连着你俩：两个人都走才走得动' : '抬起来了！走到发光的货位就行';
  return holders(hold).reduce((acc, id) => say(acc, id, text, 'alert'), freed);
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

/** The crate goes down where it is. Nothing is lost: anybody can pick it up again. */
function setDown(s: GameState, crate: Crate, text: string): GameState {
  const hold = crate.hold;
  if (!hold) return s;
  const down = patchCrate(s, crate.id, { hold: null });
  return holders(hold).filter((id) => s.players[id]).reduce((acc, id) => say(acc, id, text, 'info'), down);
}

/** Put the crate down on purpose. */
export function putDown(s: GameState, pid: string): GameState {
  const crate = carryOf(s, pid);
  return crate ? setDown(s, crate, '货箱先放在这儿了，两个人再按 E 就能重新抬起') : s;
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
  const paidOwner = say(award(gone, owner.id, def.kpi), owner.id, `完成「${def.title}」 KPI +${def.kpi}`, 'good');
  const paid = holders(hold).filter((id) => id !== owner.id).reduce((acc, id) => say(award(acc, id, ASSIST_REWARD), id, `帮 ${owner.name} 抬完了 KPI +${ASSIST_REWARD}`, 'good'), paidOwner);
  return countTowardsGoal(replaceTask(paid, owner.id, task.uid));
}

const canCarry = (p: Player | undefined): p is Player => p !== undefined && !p.fired && p.stage === 'work' && p.busy === null;

/** Where the crate is: half-way between its carriers, or just in front of a lone one. */
function crateSpotOf(a: Player, b: Player | undefined): Vec {
  if (b) return { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
  return { x: a.x + Math.sin(a.yaw) * CARRY_SOLO_REACH, z: a.z + Math.cos(a.yaw) * CARRY_SOLO_REACH };
}

/**
 * The link is enforced in each carrier's own browser. If the two still end up
 * too far apart (lag, or somebody cheating), whoever moved last is put back at
 * the end of the link.
 */
function reined(s: GameState, hold: Hold, a: Player, b: Player): GameState {
  const gap = dist(a, b);
  if (gap <= CARRY_LINK + CARRY_LINK_SLACK) return s;
  const [runner, anchor] = a.movedAt >= b.movedAt ? [a, b] : [b, a];
  const k = CARRY_LINK / gap;
  return teleport(s, runner.id, { x: anchor.x + (runner.x - anchor.x) * k, z: anchor.z + (runner.z - anchor.z) * k, yaw: runner.yaw });
}

function tickHeld(s0: GameState, crate: Crate, hold: Hold): GameState {
  const a0 = s0.players[hold.a];
  const b0 = hold.b ? s0.players[hold.b] : undefined;
  if (!canCarry(a0) || (hold.b !== null && !canCarry(b0))) return setDown(s0, crate, '搭档松手了，货箱先放在了地上');
  const s = b0 ? reined(s0, hold, a0, b0) : s0;
  const a = s.players[hold.a];
  const b = hold.b ? s.players[hold.b] : undefined;
  const now: readonly [Vec, Vec] = [a, b ?? a];
  const movedAt = now.map((p, i) => (dist(p, hold.last[i]) > MOVED ? s.time : hold.movedAt[i])) as unknown as readonly [number, number];
  const centre = crateSpotOf(a, b);
  const next: Hold = { ...hold, last: [{ x: now[0].x, z: now[0].z }, { x: now[1].x, z: now[1].z }], movedAt };
  const moved = patchCrate(s, crate.id, { ...centre, hold: next, originDist: crate.originDist ?? Math.max(1, dist(centre, destOf(crate))) });
  return dist(centre, destOf(crate)) <= CARRY_DELIVER_RANGE ? deliver(moved, { ...crate, ...centre }, next) : moved;
}

/** A task crate whose job is gone (stolen, reset, its owner left) has nowhere to go. */
const orphaned = (s: GameState, crate: Crate): boolean => crate.kind === 'task' && !s.players[crate.ownerId ?? '']?.tasks.some((t) => t.uid === crate.taskUid);

/** Keep every carried crate between its carriers, deliver the ones that have arrived and set down the ones somebody let go of. */
export function tickCarries(s0: GameState): GameState {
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
    return crate?.hold ? tickHeld(acc, crate, crate.hold) : acc;
  }, freed);
}

// ---- what the players are shown ----

const labelOf = (crate: Crate): string => stationById(crate.dest)?.label ?? '';
const payOf = (crate: Crate): number => (crate.kind === 'unload' ? cratePay(crate, UNLOAD_REWARD) : ASSIST_REWARD);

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
  return [{ key, act: 'unload', target: near.id, label: activePlayers(s).length < 2 ? '一个人抬起大货箱' : '抬起大货箱（要两个人都按 E）' }];
}

/** The same object for both partners: their screens show one carry. */
export function carryView(s: GameState, p: Player): CarryView | null {
  const crate = carryOf(s, p.id);
  const hold = crate?.hold;
  if (!crate || !hold) return null;
  const a = s.players[hold.a];
  const b = hold.b ? s.players[hold.b] : undefined;
  const gap = a && b ? dist(a, b) : 0;
  const left = dist(crate, destOf(crate));
  const walking = hold.movedAt.map((t, i) => (i === 0 || hold.b !== null) && s.time - t <= CARRY_WALK_SECONDS) as unknown as readonly [boolean, boolean];
  return {
    crateId: crate.id,
    holders: [hold.a, hold.b],
    walking,
    gap,
    taut: gap >= CARRY_LINK - TAUT_MARGIN,
    progress: clamp(1 - (left - CARRY_DELIVER_RANGE) / Math.max(1, (crate.originDist ?? left) - CARRY_DELIVER_RANGE), 0, 1),
    dest: crate.dest,
    reward: payOf(crate),
  };
}

export const crateViews = (s: GameState): CrateView[] =>
  cratesToday(s).map((c) => ({ id: c.id, x: c.x, z: c.z, carried: c.hold !== null, holders: c.hold ? holders(c.hold) : [], dest: c.dest, dents: c.dents }));

/** Carriers walk at a shuffle. */
export const carrySpeed = (s: GameState, p: Player): number => (carryOf(s, p.id) ? CARRY_SPEED_FACTOR : 1);

/** To-do lines for the cargo: where the crate in your hands goes, or that the van still needs unloading. */
export function carryTasks(s: GameState, p: Player): TaskView[] {
  if (p.fired) return [];
  const mine = carryOf(s, p.id);
  if (mine) return [{ uid: 'carry', title: '合抬货箱', text: `和搭档一起走，把货箱抬到${labelOf(mine)}`, kpi: payOf(mine), target: mine.dest }];
  const waitingCrates = cratesToday(s).filter((c) => c.kind === 'unload' && !c.hold);
  if (waitingCrates.length === 0) return [];
  return [{ uid: 'unload', title: '卸货', text: `班车后面还有 ${waitingCrates.length} 箱货，找个同事一起抬进仓库`, kpi: UNLOAD_REWARD, target: 'vantail' }];
}

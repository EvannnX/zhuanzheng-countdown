import { CARGO_PUSH, CARGO_PUSH_COOLDOWN, CARGO_SAVE_FROM, VAN_HONK_COOLDOWN } from '../../shared/constants.ts';
import type { ActKind, Prompt, VanView } from '../../shared/protocol.ts';
import { navAt } from '../../shared/vanRoute.ts';
import type { Turn } from '../../shared/vanRoute.ts';
import { say } from './state.ts';
import type { GameState, Player, Van } from './state.ts';
import { navigatorOf, patchDrive, roleOf, ridersOf, tellRiders, vanOf } from './vanCrew.ts';
import type { VanDrive } from './vanDrive.ts';

/** What the passengers (and the driver's free hand) can do while the shuttle is on the road. */
export const VAN_ACTS: readonly ActKind[] = ['honk', 'nag', 'brace', 'navcall', 'getout'];

const TURN_WORDS: Record<Turn, string> = { L: '左转', S: '直行', R: '右转' };
const CALL_KEYS = [
  { key: '←', target: 'L', label: '喊：左转' },
  { key: '↑', target: 'S', label: '喊：直行' },
  { key: '→', target: 'R', label: '喊：右转' },
] as const;
const NAGS = ['师傅，能不能开快点', '这条路我熟，你走错了', '我奶奶开得都比你稳', '慢点慢点，我要吐了', '到了叫我'];
const isTurn = (v: string): v is Turn => v === 'L' || v === 'S' || v === 'R';

/** Every prompt of somebody sitting in the shuttle; null when the intern is not in one. */
export function vanPrompts(s: GameState, p: Player): Prompt[] | null {
  if (p.stage !== 'van') return null;
  const van = vanOf(s, p);
  if (!van?.drive) return [];
  if (van.drive.parkedAt !== null) return [{ key: 'E', act: 'getout', target: '', label: '下车（或者自己走到右手边的侧门）' }];
  if (van.driverId === p.id) return [{ key: 'Q', act: 'honk', target: '', label: '按喇叭' }];
  const base: Prompt[] = [
    { key: 'F', act: 'brace', target: '', label: '扶住后面的货箱' },
    { key: 'Q', act: 'nag', target: '', label: '催司机' },
  ];
  const calls: Prompt[] = navigatorOf(s, van)?.id === p.id ? CALL_KEYS.map((c) => ({ key: c.key, act: 'navcall', target: c.target, label: c.label })) : [];
  return [...calls, ...base];
}

const onCooldown = (d: VanDrive, pid: string, time: number): boolean => time - (d.honkedAt[pid] ?? Number.NEGATIVE_INFINITY) < VAN_HONK_COOLDOWN;

function makeNoise(s: GameState, van: Van, d: VanDrive, p: Player, text: string): GameState {
  if (onCooldown(d, p.id, s.time)) return s;
  return tellRiders(patchDrive(s, van.trip, { honkedAt: { ...d.honkedAt, [p.id]: s.time } }), van, text, 'info');
}

/** Shove the sliding boxes back. It only counts as a save if they had really started to go. */
function brace(s: GameState, van: Van, d: VanDrive, p: Player): GameState {
  const { cargo } = d;
  if (s.time - (cargo.pushedAt[p.id] ?? Number.NEGATIVE_INFINITY) < CARGO_PUSH_COOLDOWN) return s;
  const saved = cargo.slip >= CARGO_SAVE_FROM;
  const saves = saved ? { ...cargo.saves, [p.id]: (cargo.saves[p.id] ?? 0) + 1 } : cargo.saves;
  const pushed = patchDrive(s, van.trip, { cargo: { ...cargo, slip: Math.max(0, cargo.slip - CARGO_PUSH), saves, pushedAt: { ...cargo.pushedAt, [p.id]: s.time } } });
  return saved ? say(pushed, p.id, '扶住了！货箱没倒', 'good') : pushed;
}

/** The navigator names the turn for the junction coming up; the driver sees exactly that, right or wrong. */
function callTurn(s: GameState, van: Van, d: VanDrive, p: Player, dir: Turn): GameState {
  if (navigatorOf(s, van)?.id !== p.id) return s;
  const next = navAt(d.pose).next;
  if (!next) return say(s, p.id, '前面没有路口了，一直开进仓库', 'info');
  const called = patchDrive(s, van.trip, { call: { node: next.node, dir, by: p.id, good: dir === next.dir } });
  return say(called, van.driverId, `领航员 ${p.name} 喊：${TURN_WORDS[dir]}`, 'alert');
}

/** Effects of the in-van actions. `getout` is handled by the caller, who knows how to unload people. */
export function vanAct(s: GameState, pid: string, act: ActKind, target: string): GameState {
  const p = s.players[pid];
  const van = p ? vanOf(s, p) : undefined;
  const d = van?.drive;
  if (!p || !van || !d || d.parkedAt !== null) return s;
  if (act === 'honk') return makeNoise(s, van, d, p, `${p.name} 按了喇叭：嘀——！`);
  if (act === 'nag') return makeNoise(s, van, d, p, `${p.name} 在后排喊：${NAGS[Math.floor(s.time) % NAGS.length]}`);
  if (act === 'brace') return brace(s, van, d, p);
  if (act === 'navcall' && isTurn(target)) return callTurn(s, van, d, p, target);
  return s;
}

/** The shuttle as its riders are shown it. */
export function vanView(s: GameState, p: Player): VanView | null {
  const van = vanOf(s, p);
  const d = van?.drive;
  if (!van || !d) return null;
  return {
    x: d.pose.x,
    z: d.pose.z,
    heading: d.pose.heading,
    speed: d.pose.speed,
    steer: d.pose.steer,
    startedAt: d.startedAt,
    driverId: van.driverId,
    navigatorId: navigatorOf(s, van)?.id ?? null,
    role: roleOf(s, van, p),
    auto: d.auto,
    parked: d.parkedAt !== null,
    stalled: s.time < d.stalledUntil,
    call: d.call ? { node: d.call.node, dir: d.call.dir } : null,
    cargo: { slip: ridersOf(s, van).length > 1 ? d.cargo.slip : 0, dropped: d.cargo.dropped, total: d.cargo.total },
  };
}

const ROLE_CHORES: Record<VanView['role'], { title: string; text: string; reward: string }> = {
  driver: { title: '把车开到仓库', text: 'W 油门，S 刹车，A / D 打方向，到了停进黄框。', reward: '开好 +KPI' },
  navigator: { title: '给司机领航', text: '看地图，用 ← ↑ → 报路口。', reward: '报对 +KPI' },
  rider: { title: '扶住货箱', text: '货箱要滑的时候按 F。', reward: '没摔 +KPI' },
};

/** The one line of the to-do list while in the shuttle: what your seat makes you responsible for. */
export function vanChore(s: GameState, p: Player): { title: string; text: string; reward: string } {
  const van = vanOf(s, p);
  if (!van) return { title: '坐稳', text: '', reward: '自动' };
  const driving = van.driverId === p.id;
  const d = van.drive;
  if (!d) return { title: driving ? '你来开车' : '坐稳', text: `${Math.max(0, Math.ceil(van.leavesAt - s.time))} 秒后发车`, reward: driving ? '开好 +KPI' : '自动' };
  if (d.parkedAt !== null) return { title: '下车', text: '车停好了：自己走到右手边的侧门，或者按 E', reward: '必做' };
  const chore = ROLE_CHORES[roleOf(s, van, p)];
  return { ...chore, text: `${chore.text}还剩 ${Math.round(navAt(d.pose).remaining)} 米` };
}

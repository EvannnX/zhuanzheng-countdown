import {
  MAX_CRATES,
  VAN_BRACE_REWARD,
  VAN_CLEAN_BONUS,
  VAN_DRIVER_REWARD,
  VAN_EXIT_SECONDS,
  VAN_NAV_REWARD,
  VAN_PARK_BONUS,
  VAN_RED_FINE,
  VAN_SEATS,
  VAN_TOAST_GAP_SECONDS,
  VAN_WAIT_SECONDS,
} from '../../shared/constants.ts';
import { clamp, inRect } from '../../shared/geometry.ts';
import type { ActKind } from '../../shared/protocol.ts';
import { NO_INPUT, parkingScore } from '../../shared/vanPhysics.ts';
import type { VanInput } from '../../shared/vanPhysics.ts';
import { VAN_DOORSTEP, vanSeat, yardExit } from '../../shared/world.ts';
import type { Station } from '../../shared/world.ts';
import { unloadCrates } from './carry.ts';
import { activePlayers, award, patchPlayer, say } from './state.ts';
import type { GameState, Player, Van } from './state.ts';
import { arrive, option, teleport } from './travel.ts';
import type { Option } from './travel.ts';
import { DRIVER_SEAT, NAVIGATOR_SEAT, navigatorOf, patchDrive, patchVan, ridersOf, seatId, tellRiders, unbuckle, vanCohort, vanOf } from './vanCrew.ts';
import { advanceDrive, freshDrive, steerDrive } from './vanDrive.ts';
import type { DriveEvent, VanDrive } from './vanDrive.ts';
import { VAN_ACTS, vanAct } from './vanRoles.ts';

/** Parked this neatly (0..1) earns the driver a bonus. */
const NEAT_PARKING = 0.55;
/** The shuttle still standing at the kerb, if there is one. */
const boardingVan = (s: GameState): Van | undefined => s.vans.find((v) => !v.started);

/** The shuttle at the kerb: the first intern aboard has to drive, the rest ride. */
export function vanOptions(s: GameState, p: Player, st: Station): Option[] {
  if (st.type !== 'shuttle' || s.site !== 'warehouse') return [];
  if (p.stage !== 'depart') return p.stage === 'plaza' || p.stage === 'lobby' ? [option('ride', st.id, '班车还没发车：先上楼打卡', true)] : [];
  const van = boardingVan(s);
  if (!van) return [option('drive', st.id, '驾驶位空着：坐上去，今天你开车')];
  const aboard = ridersOf(s, van).length;
  if (aboard >= VAN_SEATS) return [option('ride', st.id, '坐满了，等下一辆', true)];
  const wait = Math.max(0, Math.ceil(van.leavesAt - s.time));
  return [option('ride', st.id, aboard === NAVIGATOR_SEAT ? `抢副驾：你来领航（${wait} 秒后发车）` : `上车坐后排（${wait} 秒后发车）`)];
}

function sitIn(s: GameState, pid: string, van: Van, seat: number): GameState {
  return patchPlayer(teleport(s, pid, vanSeat(seat)), pid, { stage: 'van', cohort: vanCohort(van.trip), seat: seatId(seat), busy: null });
}

function takeWheel(s: GameState, pid: string): GameState {
  if (boardingVan(s) || s.players[pid].stage !== 'depart') return s;
  const van: Van = { trip: s.nextVanTrip, driverId: pid, leavesAt: s.time + VAN_WAIT_SECONDS, started: false, drive: null };
  const seated = sitIn({ ...s, vans: [...s.vans, van], nextVanTrip: s.nextVanTrip + 1 }, pid, van, DRIVER_SEAT);
  return say(seated, 'all', `${s.players[pid].name} 坐上了班车驾驶位，${VAN_WAIT_SECONDS} 秒后发车，过时不候`, 'alert');
}

function hopIn(s: GameState, pid: string): GameState {
  const van = boardingVan(s);
  if (!van || s.players[pid].stage !== 'depart') return s;
  const taken = ridersOf(s, van).map((p) => p.seat);
  const seat = Array.from({ length: VAN_SEATS }, (_, i) => i).find((i) => !taken.includes(seatId(i)));
  if (seat === undefined) return s;
  const text = seat === NAVIGATOR_SEAT ? '你抢到了副驾。地图在你手机上，路口怎么走全靠你喊' : '上车了。后面那堆货箱没绑，路上帮忙扶着点';
  return say(sitIn(s, pid, van, seat), pid, text, 'info');
}

/** Walk down from the parked shuttle into the yard: clocked in, tasks handed out, crates waiting at the tailgate. */
function stepOut(s: GameState, pid: string): GameState {
  const p = s.players[pid];
  const van = p ? vanOf(s, p) : undefined;
  if (!p || !van?.drive || van.drive.parkedAt === null) return s;
  const out = teleport(arrive(s, pid), pid, yardExit(p.deskIndex));
  return say(out, pid, '下车了。货箱在车尾，仓库的小门在前面墙上', 'info');
}

/** Effects of the shuttle actions. Returns null for acts this module does not own. */
export function completeVan(s: GameState, pid: string, act: ActKind, target = ''): GameState | null {
  if (act === 'drive') return takeWheel(s, pid);
  if (act === 'ride') return hopIn(s, pid);
  if (act === 'getout') return stepOut(s, pid);
  return VAN_ACTS.includes(act) ? vanAct(s, pid, act, target) : null;
}

/** The driver's wheel and pedals. Anybody else's are ignored. */
export function driveInput(s: GameState, pid: string, input: VanInput): GameState {
  const van = s.vans.find((v) => v.driverId === pid && v.drive !== null && v.drive.parkedAt === null);
  const driver = s.players[pid];
  if (!van?.drive || !driver || vanOf(s, driver)?.trip !== van.trip) return s;
  return patchVan(s, van.trip, { drive: steerDrive(van.drive, input, s.time) });
}

const cargoFor = (riders: number): number => clamp(Math.ceil(riders / 2), 1, MAX_CRATES);

function setOff(s: GameState, van: Van): GameState {
  const aboard = ridersOf(s, van);
  const rolling = patchVan(s, van.trip, { started: true, drive: freshDrive(s.time, cargoFor(aboard.length)) });
  const navigator = navigatorOf(s, van);
  return aboard.reduce((acc, p) => {
    if (p.id === van.driverId) return say(acc, p.id, '发车！W 油门，S 刹车，A / D 打方向。跟着导航开到仓库，停进黄框', 'alert');
    if (p.id === navigator?.id) return say(acc, p.id, '发车！你是领航员：看地图，用 ← ↑ → 给司机报路口', 'alert');
    return say(acc, p.id, '发车！货箱要滑的时候按 F 扶住，嫌慢就按 Q 催司机', 'alert');
  }, rolling);
}

/** The wheel never stays empty: when the driver vanishes, the navigator (or whoever sits furthest forward) slides over. */
function ensureDriver(s: GameState, van: Van): GameState {
  const aboard = ridersOf(s, van);
  if (aboard.length === 0 || aboard.some((p) => p.id === van.driverId)) return s;
  const heir = aboard.slice().sort((a, b) => (a.seat ?? '').localeCompare(b.seat ?? ''))[0];
  const seated = patchPlayer(teleport(s, heir.id, vanSeat(DRIVER_SEAT)), heir.id, { seat: seatId(DRIVER_SEAT) });
  const handed = patchDrive(patchVan(seated, van.trip, { driverId: heir.id }), van.trip, { input: NO_INPUT, activeAt: s.time, heardAt: s.time, auto: false });
  return tellRiders(handed, van, `司机不见了！${heir.name} 接过了方向盘`, 'alert');
}

function paidDriver(s: GameState, van: Van, d: VanDrive): GameState {
  const driver = s.players[van.driverId];
  if (!driver || d.auto || d.towed) return s;
  const clean = d.bumps === 0 && d.reds.length === 0 && d.wrong.length === 0;
  const neat = parkingScore(d.pose) >= NEAT_PARKING;
  const pay = VAN_DRIVER_REWARD + (clean ? VAN_CLEAN_BONUS : 0) + (neat ? VAN_PARK_BONUS : 0);
  const text = clean && neat ? '零剐蹭、停得正，老司机' : clean ? '一路零剐蹭，就是车停歪了' : neat ? '路上磕磕碰碰，好在车停得正' : '总算把车开到了';
  return say(award(s, driver.id, pay), driver.id, `${text} KPI +${pay}`, 'good');
}

/** Arrived: pay the crew, open the doors and set the cargo down behind the tailgate. */
function park(s: GameState, van: Van, d: VanDrive): GameState {
  const seconds = Math.round(s.time - d.startedAt);
  const told = tellRiders(s, van, `到甲方仓库了，路上花了 ${seconds} 秒。车门已开：自己走到右手边的侧门下车`, 'alert');
  const braced = ridersOf(told, van).filter((p) => d.cargo.dropped === 0 && (d.cargo.saves[p.id] ?? 0) > 0);
  const thanked = braced.reduce((acc, p) => say(award(acc, p.id, VAN_BRACE_REWARD), p.id, `货一箱没摔，扶得好 KPI +${VAN_BRACE_REWARD}`, 'good'), paidDriver(told, van, d));
  return unloadCrates(unbuckle(thanked, van), d.cargo.total, d.cargo.dropped);
}

/** Who gets the blame or the credit for a junction: the navigator, if they called it. */
function junctionTaken(s: GameState, van: Van, d: VanDrive, junction: string, wrong: boolean): GameState {
  const call = d.call?.node === junction ? d.call : null;
  const caller = call ? s.players[call.by] : undefined;
  const cleared = call ? patchDrive(s, van.trip, { call: null }) : s;
  const driverName = s.players[van.driverId]?.name ?? '';
  if (wrong) return tellRiders(cleared, van, caller && call && !call.good ? `领航员 ${caller.name} 指错了路，全车陪着绕` : `${driverName} 走错路了，全车陪着绕`, 'bad');
  if (!caller || !call?.good) return cleared;
  return tellRiders(award(cleared, caller.id, VAN_NAV_REWARD), van, `${caller.name} 报对了路口 KPI +${VAN_NAV_REWARD}`, 'good');
}

function onEvent(s: GameState, van: Van, e: DriveEvent): GameState {
  const d = s.vans.find((v) => v.trip === van.trip)?.drive;
  if (!d) return s;
  const driverName = s.players[van.driverId]?.name ?? '';
  switch (e.kind) {
    case 'bump':
      if (s.time < d.toastAt) return s;
      return tellRiders(patchDrive(s, van.trip, { toastAt: s.time + VAN_TOAST_GAP_SECONDS }), van, `${driverName} 蹭到了马路牙子，全车一颠`, 'bad');
    case 'crash':
      return tellRiders(s, van, '追尾了！对方司机下车理论，全车干等', 'bad');
    case 'red':
      return tellRiders(award(s, van.driverId, -VAN_RED_FINE), van, `${driverName} 闯红灯被拍了 KPI -${VAN_RED_FINE}`, 'bad');
    case 'wrong':
      return junctionTaken(s, van, d, e.junction, true);
    case 'right':
      return junctionTaken(s, van, d, e.junction, false);
    case 'spill':
      return tellRiders(s, van, '后面的货箱摔了一箱！卸货的奖励要打折了', 'bad');
    case 'autoOn':
      return tellRiders(s, van, '司机走神了：导航接管了方向盘，龟速前进', 'alert');
    case 'towed':
      return tellRiders(s, van, '开得太久，拖车把班车拖进了仓库，全车丢人', 'bad');
    default:
      return park(s, van, d);
  }
}

function tickRolling(s0: GameState, van0: Van): GameState {
  const s = ensureDriver(s0, van0);
  const van = s.vans.find((v) => v.trip === van0.trip);
  if (!van?.drive) return s;
  const { drive, events } = advanceDrive(van.drive, s.time, ridersOf(s, van).length > 1);
  return events.reduce((acc, e) => onEvent(acc, van, e), patchVan(s, van.trip, { drive }));
}

/** Parked: whoever walks onto the doorstep is out; stragglers are walked out after a while. */
function tickParked(s: GameState, van: Van, parkedAt: number): GameState {
  const overdue = s.time - parkedAt >= VAN_EXIT_SECONDS;
  return ridersOf(s, van).reduce((acc, p) => (overdue || inRect(VAN_DOORSTEP, p) ? stepOut(acc, p.id) : acc), s);
}

/** Shuttles leave when everyone still on the way is aboard or the wait is up, are driven to the yard, and empty there. */
export function tickVans(s: GameState): GameState {
  return s.vans.reduce((acc, v0) => {
    const van = acc.vans.find((v) => v.trip === v0.trip);
    if (!van) return acc;
    const aboard = ridersOf(acc, van);
    if (aboard.length === 0) return { ...acc, vans: acc.vans.filter((v) => v.trip !== van.trip) };
    if (!van.started || !van.drive) {
      const everyone = activePlayers(acc).every((p) => p.stage === 'work' || p.cohort === vanCohort(van.trip));
      return everyone || acc.time >= van.leavesAt ? setOff(acc, van) : acc;
    }
    return van.drive.parkedAt === null ? tickRolling(acc, van) : tickParked(acc, van, van.drive.parkedAt);
  }, s);
}

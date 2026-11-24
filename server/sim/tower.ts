import { BADGE_FAIL_CHANCE, LIFT_BOSS_CAPACITY, LIFT_CAPACITY, LIFT_TALKS, LOBBY_GATE_SLACK } from '../../shared/constants.ts';
import { inRect } from '../../shared/geometry.ts';
import { LIFT, liftBossAboard, liftCallAt, liftCarAt } from '../../shared/hazards.ts';
import type { LiftCarState } from '../../shared/hazards.ts';
import { SILL_DEPTH } from '../../shared/liftDoors.ts';
import type { ActKind } from '../../shared/protocol.ts';
import { LIFT_DOOR, LOBBY_GATE_Z, TOWER_FACADE_Z, TOWER_LOBBY, carDoorX, carSillZ, dispatchSpawn, landingDoorX, liftSpawn, lobbySpawn, stationById } from '../../shared/world.ts';
import type { Station } from '../../shared/world.ts';
import { patchPlayer, playerList, roll, say } from './state.ts';
import type { GameState, Player } from './state.ts';
import { arrive, clockIn, option, teleport } from './travel.ts';
import type { Option } from './travel.ts';

const DOWN_STATION = 'lift12';
/** How far inside the facade counts as having come through the revolving door. */
const DOOR_DEPTH = 0.4;
const GUARD_PUSH_METERS = 1.2;
/** A step taken just as the doors shut still counts: the client's clock is never exactly ours. */
const DOOR_GRACE = 0.5;
/** Where somebody is put who walked into shut doors or a full car. */
const PUSH_METERS = 0.9;
const NOTE_BASE = 100;
/** How close to the wall counts as leaning into the neighbouring lift's doorway. */
const NEIGHBOUR_REACH = 0.55;

const CAR_IDS: readonly number[] = Array.from({ length: LIFT.cars }, (_, car) => car);
const floorCohort = (car: number, floor: number): string => `liftfloor:${car}:${floor}`;
/** Riders see the people on a landing only while their car stands open at it. */
const riderCohort = (state: LiftCarState): string => (state.doorsOpen ? floorCohort(state.car, LIFT.route[state.stop]) : `liftcar:${state.car}`);
const noteKey = (state: LiftCarState): number => state.lap * NOTE_BASE + state.stop;
const isOpenAt = (state: LiftCarState, floor: number): boolean => state.doorsOpen && LIFT.route[state.stop] === floor;

/** The floor an intern in the lift is trying to reach. */
export const liftGoal = (p: Player): number => (p.liftDown ? LIFT.ground : LIFT.office);
export const liftCapacity = (state: LiftCarState): number => (liftBossAboard(state) ? LIFT_BOSS_CAPACITY : LIFT_CAPACITY);

/** Interns riding in the car. Supervisors squeeze in without taking a place: they never cost an intern the lift. */
const placesTaken = (s: GameState, car: number): number => playerList(s).filter((o) => o.stage === 'lift' && o.liftCar === car && o.liftFloor === 0 && !o.fired).length;
const hasRoom = (s: GameState, p: Player, state: LiftCarState): boolean => p.fired || placesTaken(s, state.car) < liftCapacity(state);

/** The car a press at this call station means: the lobby has a button per door, the 12th floor one for the bank. */
function calledCar(s: GameState, p: Player, st: Station, floor: number): number {
  if (floor === LIFT.ground) return Math.max(0, CAR_IDS.findIndex((car) => st.id === `lift${car}`));
  const open = CAR_IDS.filter((car) => isOpenAt(liftCarAt(s.time, car), floor));
  return open.find((car) => hasRoom(s, p, liftCarAt(s.time, car))) ?? open[0] ?? liftCallAt(s.time, floor).car;
}

function liftOption(s: GameState, p: Player, st: Station, floor: number): Option {
  const car = calledCar(s, p, st, floor);
  const state = liftCarAt(s.time, car);
  if (!isOpenAt(state, floor)) {
    const other = CAR_IDS.find((o) => o !== car && isOpenAt(liftCarAt(s.time, o), floor));
    if (other !== undefined) return option('lift', st.id, `开门的是 ${other + 1} 号梯，快过去`, true);
    return option('lift', st.id, `${car + 1} 号梯在 ${state.floor} 楼，${state.up ? '上行' : '下行'}中`, true);
  }
  const boss = liftBossAboard(state);
  if (!hasRoom(s, p, state)) return option('lift', st.id, boss ? '王总监带客户插队，满员了，等下一趟' : '满员了，等下一趟', true);
  if (boss) return option('lift', st.id, '王总监插队占了大半部，贴门挤进去');
  const places = `${placesTaken(s, car)}/${liftCapacity(state)}`;
  return option('lift', st.id, floor === LIFT.office && state.up ? `${car + 1} 号梯先上 15 楼再下来（${places}）` : `挤进 ${car + 1} 号梯（${places}）`);
}

/** What the lobby turnstiles, the lifts and the director's desk offer on the way in (and out). */
export function towerOptions(s: GameState, p: Player, st: Station): Option[] {
  switch (st.type) {
    case 'badge':
      return p.stage === 'lobby' && !p.badged ? [option('badge', st.id, '刷工牌')] : [];
    case 'liftCall':
      if (p.stage !== 'lobby') return [];
      return [p.badged ? liftOption(s, p, st, LIFT.ground) : option('lift', st.id, '先回闸机刷工牌', true)];
    case 'liftDown':
      if (p.stage !== 'dispatch') return [];
      return [p.hasSlip ? liftOption(s, p, st, LIFT.office) : option('lift', st.id, '先去总监办公室领外派单', true)];
    case 'bossdesk':
      return p.stage === 'dispatch' && !p.hasSlip ? [option('slip', st.id, '领外派单')] : [];
    default:
      return [];
  }
}

function swipe(s: GameState, pid: string): GameState {
  const [chance, rolled] = roll(s);
  if (chance < BADGE_FAIL_CHANCE) return say(patchPlayer(rolled, pid, { badgeDeniedAt: rolled.time }), pid, '工牌没反应，再刷一次', 'bad');
  return say(patchPlayer(rolled, pid, { badged: true }), pid, '滴——闸机开了。去等电梯', 'good');
}

function enterLift(s: GameState, pid: string, st: Station): GameState {
  const p = s.players[pid];
  const floor = st.id === DOWN_STATION ? LIFT.office : LIFT.ground;
  const state = liftCarAt(s.time, calledCar(s, p, st, floor));
  if (!isOpenAt(state, floor) || !hasRoom(s, p, state)) return s;
  const down = floor === LIFT.office;
  const inside = patchPlayer(teleport(s, pid, liftSpawn(p.deskIndex, state.car)), pid, {
    stage: 'lift',
    cohort: riderCohort(state),
    liftDown: down,
    liftCar: state.car,
    liftFloor: 0,
    liftNoted: noteKey(state),
    rideStartsAt: s.time + state.closesIn,
    rideEndsAt: 0,
    rideTalks: 0,
    busy: null,
  });
  if (liftBossAboard(state)) return say(inside, pid, '你贴着门站在王总监和客户中间，大气不敢出', 'info');
  return say(inside, pid, down ? '挤进来了。每层都停，到 1 楼门开时自己走出去' : '挤进来了。每层都停，到 12 楼门开时自己走出去', 'info');
}

/** Effects of the lobby and lift actions. Returns null for acts this module does not own. */
export function completeTower(s: GameState, pid: string, act: ActKind, target: string): GameState | null {
  switch (act) {
    case 'badge':
      return swipe(s, pid);
    case 'lift': {
      const st = stationById(target);
      return st ? enterLift(s, pid, st) : s;
    }
    case 'slip':
      return say(patchPlayer(s, pid, { hasSlip: true }), pid, '外派单到手：“甲方仓库，自带干粮”。回前台坐电梯下楼', 'alert');
    default:
      return null;
  }
}

/** Coming through the revolving door starts the lobby stage; the guard turns back anyone who has not swiped. */
export function tickLobby(s: GameState): GameState {
  return playerList(s).reduce((acc, p) => {
    if (!inRect(TOWER_LOBBY, p)) return acc;
    if (p.stage === 'plaza' && p.z > TOWER_FACADE_Z + DOOR_DEPTH) {
      return say(patchPlayer(acc, p.id, { stage: 'lobby' }), p.id, '进了大堂。先刷工牌过闸机，再去等电梯', 'alert');
    }
    if (p.stage !== 'lobby' || p.badged || p.z <= LOBBY_GATE_Z + LOBBY_GATE_SLACK) return acc;
    const back = patchPlayer(teleport(acc, p.id, { x: p.x, z: LOBBY_GATE_Z - GUARD_PUSH_METERS, yaw: p.yaw }), p.id, { busy: null });
    return say(back, p.id, '保安：“哎哎哎，刷卡！别跟着别人混进去。”', 'bad');
  }, s);
}

const STOP_LINES = ['门开了。外面站着十几个人，没人挤得进来，门又关上了', '有人把每一层都按亮了，没有人承认', '门一开，外面的人看了一眼，说“我等下一趟”'];
const CHAT_LINES = ['“最近忙吗？”“还行。”——然后是漫长的沉默', '同事小声问：“你们组……还招人吗？”', '王姐：“周末团建，自愿参加，不来的写个说明。”', '电梯里信号全无，你的周报卡在了“发送中”'];

/** The same line for everyone in the car: it is picked from the ride, not from chance. */
function talkLine(p: Player): string {
  const lines = p.rideTalks % 2 === 0 ? STOP_LINES : CHAT_LINES;
  return lines[Math.abs(Math.floor(p.rideStartsAt) + p.rideTalks) % lines.length];
}

/** Out on the 12th floor: the day starts for those who wanted it, and it is the wrong floor for those on their way down. */
function outAtOffice(s: GameState, p: Player): GameState {
  const free = { cohort: null, liftDown: false };
  if (p.liftDown) {
    const back = patchPlayer(teleport(s, p.id, dispatchSpawn(p.deskIndex, p.liftCar)), p.id, { ...free, stage: 'dispatch' });
    return say(back, p.id, '这是 12 楼，你要去的是 1 楼。再等一趟往下的电梯', 'bad');
  }
  if (s.site === 'office') return arrive(patchPlayer(s, p.id, free), p.id);
  const up = patchPlayer(teleport(clockIn(s, p.id), p.id, dispatchSpawn(p.deskIndex, p.liftCar)), p.id, { ...free, stage: 'dispatch' });
  return say(up, p.id, '刚到 12 楼就被通知：今天外派去甲方仓库！先去总监办公室领外派单', 'alert');
}

function outAtGround(s: GameState, p: Player): GameState {
  const out = patchPlayer(teleport(s, p.id, lobbySpawn(p.deskIndex, p.liftCar)), p.id, { cohort: null, liftDown: false, stage: p.liftDown ? 'depart' : 'lobby' });
  if (p.liftDown) return say(out, p.id, '一楼到了。穿过大堂出旋转门，班车停在门口右手边', 'alert');
  return say(out, p.id, '又回到 1 楼了。重新等电梯，这次记得在 12 楼出去', 'bad');
}

/** Walking out of the car: the right floor moves you on, any other leaves you on its landing to wait for the next car. */
function stepOut(s: GameState, p: Player, floor: number): GameState {
  if (floor === LIFT.office) return outAtOffice(s, p);
  if (floor === LIFT.ground) return outAtGround(s, p);
  const stranded = patchPlayer(s, p.id, { liftFloor: floor, cohort: floorCohort(p.liftCar, floor) });
  return say(stranded, p.id, `这里是 ${floor} 楼，下错了！等电梯再开门，自己走回去`, 'bad');
}

const pushed = (s: GameState, p: Player, intoCar: boolean): GameState =>
  teleport(s, p.id, { x: carDoorX(p.liftCar), z: carSillZ(p.liftCar) + (intoCar ? PUSH_METERS : -PUSH_METERS), yaw: p.yaw });

/** Back into a car from a landing, through its own door or the neighbouring one. */
function reboard(s: GameState, p: Player, state: LiftCarState): GameState {
  if (!hasRoom(s, p, state)) return say(pushed(s, p, false), p.id, '满员了，等下一趟', 'bad');
  const moved = state.car === p.liftCar ? s : teleport(s, p.id, { x: carDoorX(state.car) + p.x - landingDoorX(p.liftCar, state.car), z: carSillZ(state.car) + PUSH_METERS, yaw: p.yaw });
  const aboard = patchPlayer(moved, p.id, { liftCar: state.car, liftFloor: 0, cohort: riderCohort(state), liftNoted: noteKey(state) });
  return say(aboard, p.id, `上来了。这回看好楼层：${liftGoal(p)} 楼`, 'info');
}

/** Once per stop left behind: a groan if it was yours, otherwise the small talk of a lift that stops everywhere. */
function remark(s: GameState, p: Player, state: LiftCarState): GameState {
  const key = noteKey(state);
  if (state.doorsOpen || key === p.liftNoted) return s;
  if (LIFT.route[state.stop] === liftGoal(p)) return say(patchPlayer(s, p.id, { liftNoted: key }), p.id, '坐过站了！电梯不等人，绕一圈才回来', 'bad');
  if (p.rideTalks >= LIFT_TALKS) return patchPlayer(s, p.id, { liftNoted: key });
  return say(patchPlayer(s, p.id, { liftNoted: key, rideTalks: p.rideTalks + 1 }), p.id, talkLine(p), 'info');
}

/** The doors a walker may pass right now: the open ones, or the ones that shut a moment ago. */
function passable(s: GameState, car: number): LiftCarState | null {
  const now = liftCarAt(s.time, car);
  const before = liftCarAt(s.time - DOOR_GRACE, car);
  return now.doorsOpen ? now : before.doorsOpen ? before : null;
}

function tickRider(s: GameState, p: Player): GameState {
  const open = passable(s, p.liftCar);
  if (p.z < carSillZ(p.liftCar) - SILL_DEPTH) return open ? stepOut(s, p, LIFT.route[open.stop]) : pushed(s, p, true);
  const now = liftCarAt(s.time, p.liftCar);
  return remark(patchPlayer(s, p.id, { cohort: riderCohort(now) }), p, now);
}

function tickStranded(s: GameState, p: Player): GameState {
  const sill = carSillZ(p.liftCar);
  if (p.z > sill + SILL_DEPTH) {
    const own = passable(s, p.liftCar);
    return own && LIFT.route[own.stop] === p.liftFloor ? reboard(s, p, own) : pushed(s, p, false);
  }
  // The neighbouring lift's door is on the same landing: lean into it while it stands open here and you are in that car.
  const next = CAR_IDS.filter((car) => car !== p.liftCar && Math.abs(p.x - landingDoorX(p.liftCar, car)) < LIFT_DOOR.width / 2 && p.z > sill - NEIGHBOUR_REACH).map((car) => liftCarAt(s.time, car)).find((state) => isOpenAt(state, p.liftFloor));
  return next ? reboard(s, p, next) : s;
}

/** Nobody is put out of a lift: riders walk out at a stop, and whoever got out on the wrong floor walks back in. */
export function tickLifts(s: GameState): GameState {
  return playerList(s).reduce((acc, p0) => {
    const p = acc.players[p0.id];
    if (p.stage !== 'lift') return acc;
    return p.liftFloor === 0 ? tickRider(acc, p) : tickStranded(acc, p);
  }, s);
}

import { MAX_ENERGY, SEAT_ENERGY } from '../../shared/constants.ts';
import { TRAIN } from '../../shared/hazards.ts';
import { alightingDoor, boardingDoor, carEntry, footFromStairs, footFromStreet, inStationStairs, inStreetWell, platformLanding, plazaFromStairs, streetFromStairs } from '../../shared/subwayGeometry.ts';
import { BRANCH_END, FORK_STOP, HOME_STOP, MAIN_END, OFFICE_STOP, STOPS, cycleOf, destinationOf, platformAt, platformDir, rideAt, stairsOpen, visit } from '../../shared/subwayLines.ts';
import type { Dir, Ride, ServiceId, Visit } from '../../shared/subwayLines.ts';
import { STATIONS } from '../../shared/world.ts';
import type { Station } from '../../shared/world.ts';
import { patchPlayer, playerList, say } from './state.ts';
import type { GameState, Player } from './state.ts';
import { cohortMates, teleport } from './travel.ts';

/**
 * The subway leg of the morning. Nothing here is started with a key: you walk
 * down the stairs, through an open door, out of an open door and up the stairs.
 * Every station shares one modelled platform and every train one modelled car,
 * so each platform and each train is a cohort of its own.
 */
export const platformCohort = (stop: number, dir: Dir): string => `platform:${stop}:${platformDir(stop, dir)}`;
export const trainCohort = (dir: Dir, run: number): string => `train:${dir}:${run}`;

export const rideOf = (s: GameState, p: Player): Ride => rideAt(p.lineDir, p.trainRun, s.time);

const TRAIN_NAMES: Record<ServiceId, string> = {
  local: '7 号线慢车',
  express: '7 号线快车',
  expressSkip: '7 号线快车',
  branch: 'G 线',
  backMain: '7 号线回程车',
  backBranch: 'G 线回程车',
};
export const trainName = (v: Visit): string => TRAIN_NAMES[v.service.id];
const stopName = (station: number): string => STOPS[station].name;

export type Advice = 'leave' | 'ride' | 'cross';

/** The way to the office from this station: which direction to travel. */
const wayToOffice = (station: number): Dir => (station === BRANCH_END || STOPS[station].pos > STOPS[OFFICE_STOP].pos ? 'back' : 'out');

/** What someone bound for the office should do on this platform: leave the station, take a train from here, or change sides. */
export function adviceAt(station: number, dir: Dir): Advice {
  if (station === OFFICE_STOP) return 'leave';
  return platformDir(station, dir) === wayToOffice(station) ? 'ride' : 'cross';
}

function alightLine(station: number, dir: Dir): string {
  const advice = adviceAt(station, dir);
  if (advice === 'leave') return '鲸跃大厦到了！沿站台往西走到头，上楼梯出站';
  if (advice === 'cross') return `这里是${stopName(station)}，可这边的车开往反方向。走西头楼梯去对面站台`;
  if (wayToOffice(station) === 'back') return `坐过头了！这里是${stopName(station)}。在这个站台等回程车往回坐`;
  if (station === FORK_STOP) return '摸鱼湾是换乘站：G 线从这里拐去加班大道，去鲸跃大厦要坐 7 号线';
  return `这里是${stopName(station)}，还没到鲸跃大厦。看屏幕，等一班到鲸跃大厦的车`;
}

// ---------------------------------------------------------------- seats

/** Seats belong to one train: riders of another train find them free. */
export const seatTaken = (s: GameState, p: Player, seatId: string): boolean =>
  p.cohort !== null && cohortMates(s, p.cohort).some((o) => o.stage === 'train' && o.seat === seatId);

/** How far in front of the seat back a rider's hips end up. */
const SEAT_DEPTH = 0.12;
const seats = (): Station[] => STATIONS.filter((st) => st.type === 'seat');
const nearestSeat = (p: Player): Station | undefined => seats().sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];

/** Sit down on the nearest free seat. The rest it gives is collected once a morning, however often you get up. */
export function takeSeat(s: GameState, pid: string): GameState {
  const p = s.players[pid];
  const st = nearestSeat(p);
  if (!st || p.seat || seatTaken(s, p, st.id)) return s;
  const energy = p.seatPaid ? p.energy : Math.min(MAX_ENERGY, p.energy + SEAT_ENERGY);
  const sat = patchPlayer(teleport(s, pid, { x: st.ax, z: st.az + SEAT_DEPTH, yaw: 0 }), pid, { seat: st.id, energy, seatPaid: true });
  return say(sat, pid, p.seatPaid ? '又坐下了。到站按方向键起身' : `坐下了，精力 +${SEAT_ENERGY}。到站按方向键起身`, 'good');
}

/** Get up from a train seat (any movement key): you have to be on your feet to walk off. */
export function standUp(s: GameState, pid: string): GameState {
  const p = s.players[pid];
  const st = STATIONS.find((seat) => seat.id === p?.seat);
  if (!p || p.stage !== 'train' || !st) return s;
  return patchPlayer(teleport(s, pid, { x: st.x, z: st.z, yaw: p.yaw }), pid, { seat: null });
}

// ---------------------------------------------------------------- stairs

/** Walking into the street stairwell takes you down to the home station's concourse. */
function goDown(s: GameState, p: Player): GameState {
  const below = patchPlayer(teleport(s, p.id, footFromStreet(p)), p.id, { stage: 'subway', stop: HOME_STOP, lineDir: 'out', cohort: platformCohort(HOME_STOP, 'out'), busy: null });
  return say(below, p.id, '下到幸福里站了。过闸机上站台，先看屏幕再上车', 'alert');
}

/** Up the stairs at the office stop: out onto the sidewalk across the avenue from the tower. */
function leaveStation(s: GameState, p: Player): GameState {
  const out = patchPlayer(teleport(s, p.id, plazaFromStairs(p)), p.id, { stage: 'plaza', cohort: null, seat: null });
  return say(out, p.id, '出站了！等绿灯过马路，从旋转门进鲸跃大厦', 'alert');
}

/** Back up the stairs you came down: onto the street at home again. */
function backToStreet(s: GameState, p: Player): GameState {
  const out = patchPlayer(teleport(s, p.id, streetFromStairs(p)), p.id, { stage: 'street', cohort: null, seat: null });
  return say(out, p.id, '又回到街上了。地铁口就在你身后', 'info');
}

/** Up and over to the platform for the other direction of the same station. */
function crossOver(s: GameState, p: Player): GameState {
  const dir: Dir = p.lineDir === 'out' ? 'back' : 'out';
  const across = patchPlayer(teleport(s, p.id, footFromStairs(p)), p.id, { lineDir: dir, cohort: platformCohort(p.stop, dir) });
  return say(across, p.id, adviceAt(p.stop, dir) === 'ride' ? '到了对面站台。这边的车才是往鲸跃大厦去的' : '到了对面站台。这边的车开往反方向，想清楚再上', 'info');
}

function tickStairs(s: GameState): GameState {
  return playerList(s).reduce((acc, p0) => {
    const p = acc.players[p0.id];
    if (p.stage === 'street' && !p.busy && inStreetWell(p)) return goDown(acc, p);
    if (p.stage !== 'subway' || !inStationStairs(p) || !stairsOpen(p.stop)) return acc;
    if (p.stop === HOME_STOP) return backToStreet(acc, p);
    return p.stop === OFFICE_STOP ? leaveStation(acc, p) : crossOver(acc, p);
  }, s);
}

// ---------------------------------------------------------------- doors

/** Step through platform door `door` into the train standing there. Everyone in it shares one car. */
function board(s: GameState, p: Player, door: number, train: Visit): GameState {
  const aboard = patchPlayer(teleport(s, p.id, { ...carEntry(p, door), yaw: p.yaw }), p.id, {
    stage: 'train',
    lineDir: train.dir,
    trainRun: train.run,
    cohort: trainCohort(train.dir, train.run),
    seat: null,
    busy: null,
  });
  return say(aboard, p.id, `上了${trainName(train)}，开往${stopName(destinationOf(train))}。到站要自己走下车`, 'good');
}

/** Walking up to an open train door is enough to board: no key press needed. */
function tickBoarding(s: GameState): GameState {
  return playerList(s).reduce((acc, p0) => {
    const p = acc.players[p0.id];
    if (p.stage !== 'subway' || p.busy) return acc;
    const door = boardingDoor(p);
    const platform = door < 0 ? null : platformAt(p.stop, p.lineDir, acc.time);
    return platform?.doorsOpen && platform.here ? board(acc, p, door, platform.here) : acc;
  }, s);
}

/** Step out of interior doorway `carDoor` onto the platform of the station the train is standing at. */
function alight(s: GameState, p: Player, carDoor: number, train: Visit): GameState {
  const dir = platformDir(train.station, train.dir);
  const out = patchPlayer(teleport(s, p.id, { ...platformLanding(p, carDoor), yaw: p.yaw }), p.id, { stage: 'subway', stop: train.station, lineDir: dir, cohort: platformCohort(train.station, dir), seat: null });
  return say(out, p.id, alightLine(train.station, dir), train.station === OFFICE_STOP ? 'good' : 'alert');
}

/** Nobody is put off the train: while it stands with its doors open, walking into a doorway gets you off. */
function tickAlighting(s: GameState): GameState {
  return playerList(s).reduce((acc, p0) => {
    const p = acc.players[p0.id];
    if (p.stage !== 'train' || p.seat) return acc;
    const carDoor = alightingDoor(p);
    const ride = carDoor < 0 ? null : rideOf(acc, p);
    return ride?.doorsOpen ? alight(acc, p, carDoor, ride.visit) : acc;
  }, s);
}

// ---------------------------------------------------------------- the ride

/** What a rider is told as the train pulls out of `left` towards `now`, when that was a mistake. */
function missedLine(left: Visit, now: Visit): string | null {
  if (left.station === OFFICE_STOP) {
    return left.stops ? '坐过站了！鲸跃大厦已经过了。下一站下车，去对面站台往回坐' : '这班快车不停鲸跃大厦！只能坐到福报园，再原路坐回来';
  }
  if (now.station === BRANCH_END) return '这趟 G 线拐弯了，下一站是终点加班大道。到站别下车，原路坐回摸鱼湾换 7 号线';
  if (left.station === FORK_STOP && left.dir === 'back') return '摸鱼湾过了！这趟回程车一路开回幸福里';
  return null;
}

function turnLine(now: Visit): string | null {
  if (now.station === MAIN_END || now.station === BRANCH_END) return `终点站${stopName(now.station)}。这趟车原路返回，留在车上就行`;
  return now.station === HOME_STOP ? '又回到幸福里了。这趟车重新出发，这次看清楚再下' : null;
}

/** Riders are carried from station to station; their train changes its name when it turns round at the end of the line. */
function tickRiders(s: GameState): GameState {
  const cycle = cycleOf(s.time);
  return playerList(s).reduce((acc, p) => {
    if (p.stage !== 'train') return acc;
    const now = visit(p.lineDir, p.trainRun, cycle);
    if (now.station === p.stop && now.dir === p.lineDir && now.run === p.trainRun) return acc;
    const left = visit(p.lineDir, p.trainRun, cycle - 1);
    const moved = patchPlayer(acc, p.id, { stop: now.station, lineDir: now.dir, trainRun: now.run, cohort: trainCohort(now.dir, now.run) });
    const line = now.station === p.stop ? null : (missedLine(left, now) ?? (now.terminal ? turnLine(now) : null));
    return line ? say(moved, p.id, line, now.terminal ? 'info' : 'bad') : moved;
  }, s);
}

/** Everything on the subway that happens by walking or by the timetable. */
export const tickSubway = (s: GameState): GameState => tickRiders(tickAlighting(tickBoarding(tickStairs(s))));

/** What the sign by a platform door says: boarding is done by walking in, never by a key. */
export function doorHint(s: GameState, p: Player): string {
  const platform = platformAt(p.stop, p.lineDir, s.time);
  if (platform.doorsOpen && platform.here) return `${trainName(platform.here)}开着门，直接走进去`;
  if (platform.here && !platform.here.stops && platform.local < TRAIN.open) return '这班车不停本站，往后站';
  return '等车进站，车门打开时直接走进去';
}

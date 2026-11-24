import { TRAIN } from './hazards.ts';

/**
 * The morning subway: one trunk line with a fork, three kinds of train and a
 * timetable that is a pure function of the room clock, like the traffic.
 *
 * Every platform of every station runs on the same 12-second cycle (`TRAIN`):
 * a train pulls in, stands with its doors open, and leaves. One cycle later the
 * same train is doing that one station further on. So "train `run`" is at
 * position `cycle - run` on its way out and `run - cycle` on its way back.
 */
export type Dir = 'out' | 'back';

export interface Stop {
  readonly name: string;
  /** Stations from the home terminal. The branch terminal shares position 3 with the office stop. */
  readonly pos: number;
}

/** Station index is the station's id everywhere (snapshot, cohorts, signs). */
export const STOPS: readonly Stop[] = [
  { name: '幸福里', pos: 0 },
  { name: '早八路', pos: 1 },
  { name: '摸鱼湾', pos: 2 },
  { name: '鲸跃大厦', pos: 3 },
  { name: '画饼桥', pos: 4 },
  { name: '福报园', pos: 5 },
  { name: '加班大道', pos: 3 },
];
export const HOME_STOP = 0;
/** Where the G leaves the trunk: the place to change trains. */
export const FORK_STOP = 2;
export const OFFICE_STOP = 3;
export const MAIN_END = 5;
export const BRANCH_END = 6;

const MAIN_PATH: readonly number[] = [0, 1, 2, 3, 4, 5];
const BRANCH_PATH: readonly number[] = [0, 1, 2, 6];

export type LineId = '7' | 'G';
export type ServiceId = 'local' | 'branch' | 'express' | 'expressSkip' | 'backMain' | 'backBranch';

export interface Service {
  readonly id: ServiceId;
  readonly line: LineId;
  readonly express: boolean;
  /** The station at each position, counted from the home terminal. */
  readonly path: readonly number[];
  /** Stations where the doors open. */
  readonly stops: readonly number[];
}

const service = (id: ServiceId, line: LineId, path: readonly number[], stops: readonly number[] = path): Service => ({ id, line, express: stops.length < path.length, path, stops });

const LOCAL = service('local', '7', MAIN_PATH);
const BRANCH = service('branch', 'G', BRANCH_PATH);
/** The good express: skips the two small stations but calls at the office. */
const EXPRESS = service('express', '7', MAIN_PATH, [0, 2, 3, 5]);
/** The trap: runs non-stop from the fork to the end of the line. */
const EXPRESS_SKIP = service('expressSkip', '7', MAIN_PATH, [0, 2, 5]);
const BACK_MAIN = service('backMain', '7', MAIN_PATH);
const BACK_BRANCH = service('backBranch', 'G', BRANCH_PATH);

/** What leaves the home terminal, one train per cycle, over and over. A G is always followed by a 7. */
export const PATTERN: readonly Service[] = [LOCAL, BRANCH, LOCAL, EXPRESS, LOCAL, BRANCH, LOCAL, EXPRESS_SKIP];
const BRANCH_TURN = 2 * (BRANCH_PATH.length - 1);

const mod = (v: number, n: number): number => ((v % n) + n) % n;

export const outService = (run: number): Service => PATTERN[mod(run, PATTERN.length)];

/**
 * A train that reaches the end of its line goes straight back: outbound run k
 * returns as run k + 2n (n = its last position). Because the G comes every
 * fourth train and the two ends differ by two positions, no two returning
 * trains ever want the same platform in the same cycle.
 */
export const backService = (run: number): Service => (outService(run - BRANCH_TURN).line === 'G' ? BACK_BRANCH : BACK_MAIN);

export const serviceOf = (dir: Dir, run: number): Service => (dir === 'out' ? outService(run) : backService(run));

export const cycleOf = (t: number): number => Math.floor(t / TRAIN.period);
const localOf = (t: number): number => t - cycleOf(t) * TRAIN.period;

/** One train during one cycle: which station it is at (or rolling through). */
export interface Visit {
  readonly dir: Dir;
  readonly run: number;
  readonly service: Service;
  readonly pos: number;
  readonly station: number;
  /** The doors open here. */
  readonly stops: boolean;
  /** End of the line: it leaves the way it came. */
  readonly terminal: boolean;
}

const MAX_TURNS = 64;

/**
 * Where train (dir, run) is in `cycle`, following it round the ends of the line.
 * The answer carries the train's name for that cycle: at a far terminal it is
 * already the returning train, at the home terminal already the next outbound one.
 */
export function visit(dir: Dir, run: number, cycle: number): Visit {
  let d = dir;
  let r = run;
  for (let turn = 0; turn < MAX_TURNS; turn++) {
    const svc = serviceOf(d, r);
    const last = svc.path.length - 1;
    const pos = d === 'out' ? cycle - r : r - cycle;
    const inRange = d === 'out' ? pos >= 0 && pos < last : pos > 0 && pos <= last;
    if (inRange) return { dir: d, run: r, service: svc, pos, station: svc.path[pos], stops: svc.stops.includes(svc.path[pos]), terminal: pos === 0 || pos === last };
    // Past the far end the run number jumps by a round trip; at the home end it stays the same.
    const farEnd = d === 'out' ? pos >= last : pos > last;
    r = farEnd ? r + (d === 'out' ? 2 : -2) * last : r;
    d = d === 'out' ? 'back' : 'out';
  }
  // Only reachable by asking about a cycle absurdly far from the run: park it at home.
  return { dir: 'out', run: cycle, service: outService(cycle), pos: 0, station: HOME_STOP, stops: true, terminal: true };
}

const isFarTerminal = (station: number): boolean => station === MAIN_END || station === BRANCH_END;
/** A station with a platform in each direction (the ends of the line have just one). */
export const isThrough = (station: number): boolean => station !== HOME_STOP && !isFarTerminal(station);

/** Whether the stairs at the west end of this station lead anywhere: up to the street at the home and office stops, over to the other platform at a through station. */
export const stairsOpen = (station: number): boolean => station === HOME_STOP || station === OFFICE_STOP || isThrough(station);

/** Terminals have a single platform, named after the way trains leave it. */
export function platformDir(station: number, dir: Dir): Dir {
  if (station === HOME_STOP) return 'out';
  return isFarTerminal(station) ? 'back' : dir;
}

/** The train that calls at (or runs through) this platform in `cycle`, if there is one. */
export function platformVisit(station: number, dir: Dir, cycle: number): Visit | null {
  const side = platformDir(station, dir);
  const pos = STOPS[station].pos;
  const run = side === 'out' ? cycle - pos : cycle + pos;
  const found = visit(side, run, cycle);
  return found.dir === side && found.run === run && found.station === station ? found : null;
}

export interface PlatformState {
  readonly cycle: number;
  /** Seconds into the cycle. */
  readonly local: number;
  /** This cycle's train and the next cycle's. */
  readonly here: Visit | null;
  readonly next: Visit | null;
  readonly doorsOpen: boolean;
}

const doorsOpenAt = (local: number): boolean => local >= TRAIN.arrive && local < TRAIN.open;

export function platformAt(station: number, dir: Dir, t: number): PlatformState {
  const cycle = cycleOf(t);
  const local = localOf(t);
  const here = platformVisit(station, dir, cycle);
  return { cycle, local, here, next: platformVisit(station, dir, cycle + 1), doorsOpen: here !== null && here.stops && doorsOpenAt(local) };
}

export interface Departure {
  readonly visit: Visit;
  /** Seconds until its doors open here (0: boarding now). For a train that does not stop, until it is alongside. */
  readonly wait: number;
}

/** How far ahead the departure board looks for trains. */
const BOARD_HORIZON = 16;

/** The next `count` trains at this platform, including the ones that run through without stopping. */
export function departures(station: number, dir: Dir, t: number, count: number): Departure[] {
  const now = cycleOf(t);
  const first = localOf(t) < TRAIN.open ? now : now + 1;
  const out: Departure[] = [];
  for (let cycle = first; cycle < first + BOARD_HORIZON && out.length < count; cycle++) {
    const found = platformVisit(station, dir, cycle);
    if (found) out.push({ visit: found, wait: Math.max(0, cycle * TRAIN.period + TRAIN.arrive - t) });
  }
  return out;
}

/** Stations where this train will still open its doors before it turns round, nearest first. */
export function callsAhead(v: Visit): number[] {
  const last = v.service.path.length - 1;
  const ahead = v.dir === 'out' ? v.service.path.slice(v.pos + 1, last + 1) : v.service.path.slice(0, v.pos).reverse();
  return ahead.filter((station) => v.service.stops.includes(station));
}

/** The last station of the trip the train is on. */
export const destinationOf = (v: Visit): number => (v.dir === 'out' ? v.service.path[v.service.path.length - 1] : HOME_STOP);

// ---------------------------------------------------------------- the ride itself

/** Metres between stations as seen from inside the car, and the speed a train reaches between two stops. */
export const STATION_SPACING = 120;
const HOP_SECONDS = TRAIN.period - (TRAIN.open - TRAIN.arrive);
/** Peak speed of the ease-in / ease-out curve over one stop-to-stop hop. */
export const TOP_SPEED = (1.5 * STATION_SPACING) / HOP_SECONDS;
/** A train that does not stop rolls through at this steady speed and is alongside at this moment of the cycle. */
const PASS_SPEED = STATION_SPACING / TRAIN.period;
const PASS_AT = (TRAIN.arrive + TRAIN.open) / 2;

interface Anchor {
  readonly from: number;
  readonly until: number;
  readonly speed: number;
}

/** When the train is exactly at the station of `cycle`: a standing interval, or one instant if it runs through. */
function anchor(v: Visit, cycle: number): Anchor {
  const base = cycle * TRAIN.period;
  return v.stops ? { from: base + TRAIN.arrive, until: base + TRAIN.open, speed: 0 } : { from: base + PASS_AT, until: base + PASS_AT, speed: PASS_SPEED };
}

/** Metres past station A and speed, `t` seconds into the run from anchor `a` to anchor `b` (cubic Hermite: speeds match at both ends). */
function between(a: Anchor, b: Anchor, t: number): { metres: number; speed: number } {
  const span = b.from - a.until;
  const s = Math.min(1, Math.max(0, (t - a.until) / span));
  const m0 = a.speed * span;
  const m1 = b.speed * span;
  const L = STATION_SPACING;
  const metres = L * (3 * s * s - 2 * s * s * s) + m0 * (s * s * s - 2 * s * s + s) + m1 * (s * s * s - s * s);
  const speed = (L * (6 * s - 6 * s * s) + m0 * (3 * s * s - 4 * s + 1) + m1 * (3 * s * s - 2 * s)) / span;
  return { metres, speed };
}

export interface Ride {
  /** The train's name right now (it changes at the ends of the line). */
  readonly visit: Visit;
  readonly doorsOpen: boolean;
  /** Seconds until the open doors shut; 0 when they are shut. */
  readonly closesIn: number;
  /** 0 standing … 1 at top speed. Sway and rumble follow it. */
  readonly speed: number;
  /** The station whose platform is nearest outside the windows, and metres past its stopping mark (negative: not there yet). */
  readonly near: number;
  readonly offset: number;
  /** Metres run since the timetable began: only differences matter (tunnel lamps streaming by). */
  readonly travelled: number;
  /** Where the doors open next (this station while it is still ahead or the doors are open), and in how many seconds. */
  readonly nextStop: number;
  readonly opensIn: number;
}

function nextCall(dir: Dir, run: number, cycle: number, local: number, t: number): { station: number; wait: number } {
  const first = local < TRAIN.open ? cycle : cycle + 1;
  for (let c = first; c < first + BOARD_HORIZON; c++) {
    const v = visit(dir, run, c);
    if (v.stops) return { station: v.station, wait: Math.max(0, c * TRAIN.period + TRAIN.arrive - t) };
  }
  return { station: HOME_STOP, wait: 0 };
}

/** Everything a rider of train (dir, run) sees and hears at room time `t`. */
export function rideAt(dir: Dir, run: number, t: number): Ride {
  const cycle = cycleOf(t);
  const local = localOf(t);
  const here = visit(dir, run, cycle);
  const mine = anchor(here, cycle);
  const call = nextCall(dir, run, cycle, local, t);
  const base = { visit: here, nextStop: call.station, opensIn: call.wait };
  if (t >= mine.from && t <= mine.until && here.stops) {
    const doorsOpen = doorsOpenAt(local);
    return { ...base, doorsOpen, closesIn: doorsOpen ? mine.until - t : 0, speed: 0, near: here.station, offset: 0, travelled: cycle * STATION_SPACING };
  }
  const leaving = t > mine.until;
  const otherCycle = leaving ? cycle + 1 : cycle - 1;
  const other = visit(dir, run, otherCycle);
  const leg = leaving ? between(mine, anchor(other, otherCycle), t) : between(anchor(other, otherCycle), mine, t);
  const fromCycle = leaving ? cycle : otherCycle;
  const pastHalf = leg.metres > STATION_SPACING / 2;
  const nearCycle = pastHalf ? fromCycle + 1 : fromCycle;
  const near = nearCycle === cycle ? here.station : other.station;
  return { ...base, doorsOpen: false, closesIn: 0, speed: Math.min(1, leg.speed / TOP_SPEED), near, offset: pastHalf ? leg.metres - STATION_SPACING : leg.metres, travelled: fromCycle * STATION_SPACING + leg.metres };
}

/** Whether a rider who stays aboard gets to `station` without changing trains or turning round first. */
export const reaches = (v: Visit, station: number): boolean => v.station === station || callsAhead(v).includes(station);

/** What the platform signs call the way trains leave: the name of the place they are heading for. */
export function headingOf(station: number, dir: Dir): number {
  if (platformDir(station, dir) === 'back') return HOME_STOP;
  return STOPS[station].pos < STOPS[OFFICE_STOP].pos ? OFFICE_STOP : MAIN_END;
}

import { LIFT_BOSS_EVERY } from './constants.ts';
import { flowAt, flowCount } from './signalTraffic.ts';
import type { Flow } from './signalTraffic.ts';
import type { AreaId } from './world.ts';

/**
 * Moving hazards (traffic, forklifts, the metro train) are pure functions of the
 * room clock, so the server can test hits and every client can draw them in the
 * same place without any extra network traffic.
 */
export interface Lane {
  readonly id: string;
  readonly area: AreaId;
  readonly kind: 'car' | 'bus' | 'forklift';
  /** Vehicles drive along x at this z. */
  readonly z: number;
  readonly x0: number;
  readonly x1: number;
  readonly dir: 1 | -1;
  readonly speed: number;
  readonly count: number;
  readonly length: number;
  readonly width: number;
  /** Obeys the avenue's traffic light (shared/signalTraffic.ts): queues behind the stop line on red. */
  readonly flow?: Flow;
}

const SIZES = { car: [4.2, 1.9], bus: [9, 2.4], forklift: [2.4, 1.3] } as const;
const SPANS: Partial<Record<AreaId, readonly [number, number]>> = { street: [76, 156], warehouse: [292, 348] };

const lane = (id: string, area: AreaId, kind: Lane['kind'], z: number, dir: 1 | -1, speed: number, count: number, extra: Partial<Lane> = {}): Lane => {
  const [x0, x1] = SPANS[area] ?? [0, 0];
  return { id, area, kind, z, dir, speed, count, length: SIZES[kind][0], width: SIZES[kind][1], x0, x1, ...extra };
};

/** The two roads of the morning street. */
export const ROADS: readonly { readonly z0: number; readonly z1: number }[] = [
  { z0: 610, z1: 616 },
  { z0: 624, z1: 630 },
];
/** The one-way avenue in front of the tower. */
export const AVENUE = { z0: 606, z1: 618 } as const;
export { CROSSWALK, SIGNAL, signalAt } from './signalTraffic.ts';
export type { SignalState } from './signalTraffic.ts';

/** Signalled avenue lanes: vehicles wait out of sight under the bridge buildings at either end. */
const AVENUE_ENDS = { x0: 446, x1: 584 } as const;
const CAR_DRIVE = { accel: 3.5, brake: 4 } as const;
const BUS_DRIVE = { accel: 2.5, brake: 3 } as const;

const signalled = (id: string, kind: 'car' | 'bus', z: number, speed: number, queue: number, through: number): Lane => {
  const base = lane(id, 'plaza', kind, z, 1, speed, 0, AVENUE_ENDS);
  const flow: Flow = { speed, length: base.length, ...AVENUE_ENDS, queue, through, ...(kind === 'bus' ? BUS_DRIVE : CAR_DRIVE) };
  return { ...base, count: flowCount(flow), flow };
};

export const LANES: readonly Lane[] = [
  // Right-hand traffic: on each road the lane with the larger z heads +x, so kerbs are on the drivers' right.
  lane('road1a', 'street', 'car', 611.5, -1, 9, 4),
  lane('road1b', 'street', 'car', 614.5, 1, 12, 4),
  lane('road2a', 'street', 'car', 625.5, -1, 14, 4),
  lane('road2b', 'street', 'bus', 628.5, 1, 8, 3),
  lane('fork1', 'warehouse', 'forklift', 605, -1, 4.5, 3),
  lane('fork2', 'warehouse', 'forklift', 612, 1, 6, 3),
  lane('fork3', 'warehouse', 'forklift', 619.3, -1, 5, 3),
  signalled('ave1', 'car', 607.5, 14, 3, 2),
  signalled('ave2', 'car', 610.5, 10, 2, 2),
  signalled('ave3', 'car', 613.5, 12, 3, 1),
  signalled('ave4', 'bus', 616.5, 8, 1, 1),
];

/** Centre x of every vehicle in the lane at time `t` (seconds). */
export function vehiclesAt(l: Lane, t: number): number[] {
  if (l.flow) return flowAt(l.flow, t).map((v) => v.x);
  const span = l.x1 - l.x0;
  const gap = span / l.count;
  // Uneven spacing so the gaps are not perfectly predictable.
  const jitter = (k: number): number => ((k * 7919) % 5) * 0.09 * gap;
  return Array.from({ length: l.count }, (_, k) => {
    const travelled = (((t * l.speed + k * gap + jitter(k)) % span) + span) % span;
    return l.dir === 1 ? l.x0 + travelled : l.x1 - travelled;
  });
}

const HIT_MARGIN = 0.3;

/** The lane whose vehicle is currently on top of this point, if any. */
export function laneHit(area: AreaId, x: number, z: number, t: number): Lane | null {
  for (const l of LANES) {
    if (l.area !== area || Math.abs(z - l.z) > l.width / 2 + HIT_MARGIN) continue;
    // A vehicle standing in the queue at the red light hurts nobody; one that is still rolling does.
    const xs = l.flow ? flowAt(l.flow, t).filter((v) => v.moving).map((v) => v.x) : vehiclesAt(l, t);
    if (xs.some((vx) => Math.abs(x - vx) <= l.length / 2 + HIT_MARGIN)) return l;
  }
  return null;
}

/**
 * One platform cycle: a train pulls in during `arrive` seconds, stands with its doors open until `open`,
 * and is gone by `leave`. Every platform of the line runs on this same cycle (shared/subwayLines.ts).
 */
export const TRAIN = { period: 12, arrive: 2, open: 8, leave: 10, travel: 46 } as const;

/** The train on the opposite track runs half a headway out of step with yours (scenery and sound only). */
export const FAR_TRAIN_PHASE = TRAIN.period / 2;

export interface TrainState {
  /** Index of the current train since the day began. */
  readonly cycle: number;
  readonly doorsOpen: boolean;
  /** Metres from its stopping position (negative = still approaching). */
  readonly offset: number;
  readonly visible: boolean;
}

export function trainAt(t: number): TrainState {
  const cycle = Math.floor(t / TRAIN.period);
  const local = t - cycle * TRAIN.period;
  if (local < TRAIN.arrive) {
    const k = 1 - local / TRAIN.arrive;
    return { cycle, doorsOpen: false, offset: -TRAIN.travel * k * k, visible: true };
  }
  if (local < TRAIN.open) return { cycle, doorsOpen: true, offset: 0, visible: true };
  if (local < TRAIN.leave) {
    const k = (local - TRAIN.open) / (TRAIN.leave - TRAIN.open);
    return { cycle, doorsOpen: false, offset: TRAIN.travel * k * k, visible: true };
  }
  return { cycle, doorsOpen: false, offset: 0, visible: false };
}

/** Absolute time at which train `cycle` shuts its doors. */
export const trainDoorsClose = (cycle: number): number => cycle * TRAIN.period + TRAIN.open;

/**
 * The tower's lifts, as deterministic as the trains. Every car runs the same
 * endless round trip (up to the plant floor at the top and back down), stopping
 * with its doors open for `dwell` seconds at each floor on `route`. The cars
 * run half a lap apart. Nobody is put out of a car: you walk out yourself.
 */
export const LIFT = {
  cars: 2,
  /** Seconds the doors stand open at every stop. */
  dwell: 4,
  /** Seconds between two stops. */
  travel: 2,
  /** Highest floor on the indicator. */
  floors: 15,
  /** The floors called at in one lap, in order; after the last the car is back at the first. */
  route: [1, 5, 9, 12, 15, 12, 6],
  ground: 1,
  office: 12,
} as const;

const LIFT_LEG = LIFT.dwell + LIFT.travel;
/** Seconds one car takes for a whole lap. */
export const LIFT_LAP = LIFT.route.length * LIFT_LEG;

export interface LiftCarState {
  readonly car: number;
  /** Laps completed since the clock started (negative before it). */
  readonly lap: number;
  /** Index into `LIFT.route` of the stop the car stands at, or has just left. */
  readonly stop: number;
  /** What the indicator reads: the stop's floor, or the floors ticking past on the way to the next. */
  readonly floor: number;
  readonly doorsOpen: boolean;
  /** Heading up once it leaves (or while it travels). */
  readonly up: boolean;
  /** The floor it will open at next. */
  readonly nextFloor: number;
  /** Seconds until the open doors close (0 while shut). */
  readonly closesIn: number;
  /** Seconds until the doors open at `nextFloor` (0 while open). */
  readonly opensIn: number;
  /** The doors have opened on a floor full of people who also want in. */
  readonly crowd: boolean;
}

const lapStart = (car: number): number => (car * LIFT_LAP) / LIFT.cars;

/** Where car `car` is at room time `t`. */
export function liftCarAt(t: number, car: number): LiftCarState {
  const since = t - lapStart(car);
  const lap = Math.floor(since / LIFT_LAP);
  const local = since - lap * LIFT_LAP;
  const stop = Math.min(LIFT.route.length - 1, Math.floor(local / LIFT_LEG));
  const within = local - stop * LIFT_LEG;
  const here = LIFT.route[stop];
  const nextFloor = LIFT.route[(stop + 1) % LIFT.route.length];
  const doorsOpen = within < LIFT.dwell;
  const k = doorsOpen ? 0 : (within - LIFT.dwell) / LIFT.travel;
  return {
    car,
    lap,
    stop,
    floor: Math.round(here + (nextFloor - here) * k),
    doorsOpen,
    up: nextFloor > here,
    nextFloor,
    closesIn: doorsOpen ? LIFT.dwell - within : 0,
    opensIn: doorsOpen ? 0 : LIFT_LEG - within,
    crowd: doorsOpen && here !== LIFT.ground && here !== LIFT.office,
  };
}

/** Seconds until car `car` next stands open at `floor` (0 when it does now). */
export function liftWait(t: number, car: number, floor: number): number {
  const since = t - lapStart(car);
  const local = since - Math.floor(since / LIFT_LAP) * LIFT_LAP;
  const waits = LIFT.route.flatMap((f, stop) => {
    if (f !== floor) return [];
    const opens = stop * LIFT_LEG;
    if (local >= opens && local < opens + LIFT.dwell) return [0];
    return [(opens - local + LIFT_LAP) % LIFT_LAP];
  });
  return Math.min(...waits);
}

/** The car that is open at `floor` now, or else the next one to get there. */
export function liftCallAt(t: number, floor: number): LiftCarState & { readonly wait: number } {
  const waits = Array.from({ length: LIFT.cars }, (_, car) => ({ car, wait: liftWait(t, car, floor) }));
  const best = waits.reduce((a, b) => (b.wait < a.wait ? b : a));
  return { ...liftCarAt(t, best.car), wait: best.wait };
}

/** Departures from the ground floor are numbered across the whole bank; the director takes every third one up to the office. */
export function liftBossAboard(state: LiftCarState): boolean {
  const trip = state.lap * LIFT.cars + state.car;
  const officeStop = LIFT.route.indexOf(LIFT.office);
  const onWayUp = state.stop < officeStop || (state.stop === officeStop && state.doorsOpen);
  return onWayUp && ((trip % LIFT_BOSS_EVERY) + LIFT_BOSS_EVERY) % LIFT_BOSS_EVERY === LIFT_BOSS_EVERY - 1;
}

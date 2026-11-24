/**
 * Traffic at the avenue's signalled crossing, as a pure function of the room clock.
 *
 * Every signal cycle a lane releases one platoon: a few vehicles that rolled up
 * during red and queued behind the stop line, then a few that arrive on green and
 * drive straight through. A vehicle that has passed the line never stops again; it
 * simply drives off under the buildings at the end of the avenue. Nothing is
 * simulated step by step, so the server and every client agree on every position.
 */
export const SIGNAL = { period: 17, go: 10 } as const;
/** The zebra crossing spans these x; while WALK shows, no vehicle is inside it. */
export const CROSSWALK = { x0: 512, x1: 518 } as const;
/** Centre of the painted stop line; traffic comes from the west. */
export const STOP_LINE_X = CROSSWALK.x0 - 1.4;
/** Platoons of this many consecutive cycles are on the avenue at once. */
export const SIGNAL_POOLS = 3;

const STOP_SHORT = 0.5;
const STOP_FRONT_X = STOP_LINE_X - STOP_SHORT;
const QUEUE_GAP = 2.2;
/** Seconds after green before the first driver moves, and between each driver behind. */
const START = { delay: 0.4, wave: 0.7 } as const;
/** Seconds after red before the first vehicle has come to rest, and between each one behind. */
const REST = { delay: 0.6, wave: 1.2 } as const;
const THROUGH = { margin: 0.3, spacing: 0.9 } as const;
const CLEAR_MARGIN = 0.3;

export interface SignalState {
  /** Pedestrians may cross. */
  readonly walk: boolean;
  /** Seconds until the light changes. */
  readonly left: number;
}

export function signalAt(t: number): SignalState {
  const local = ((t % SIGNAL.period) + SIGNAL.period) % SIGNAL.period;
  return local < SIGNAL.go ? { walk: false, left: SIGNAL.go - local } : { walk: true, left: SIGNAL.period - local };
}

/** How one lane behaves at the light. */
export interface Flow {
  readonly speed: number;
  readonly length: number;
  /** Vehicles are parked out of sight at these x until (and after) their run down the avenue. */
  readonly x0: number;
  readonly x1: number;
  /** Vehicles per cycle that wait at the red light. */
  readonly queue: number;
  /** Vehicles per cycle that arrive on green and never stop. */
  readonly through: number;
  readonly accel: number;
  readonly brake: number;
}

export interface VehicleState {
  /** Centre of the vehicle. */
  readonly x: number;
  readonly moving: boolean;
}

export const flowCount = (flow: Flow): number => SIGNAL_POOLS * (flow.queue + flow.through);

/** Distance covered `seconds` after setting off from rest, accelerating at `rate` up to `speed`. */
function ramp(seconds: number, speed: number, rate: number): number {
  if (seconds <= 0) return 0;
  const reach = speed / rate;
  return seconds < reach ? (rate * seconds * seconds) / 2 : (speed * speed) / (2 * rate) + speed * (seconds - reach);
}

const slot = (flow: Flow): number => flow.length + QUEUE_GAP;
const startAt = (n: number): number => START.delay + n * START.wave;
const restAt = (n: number): number => SIGNAL.go - SIGNAL.period + REST.delay + n * REST.wave;

/** When (seconds into the green) through-vehicle `j` crosses the stop line: behind the queue once it is up to speed. */
export function throughAt(flow: Flow, j: number): number {
  const behindQueue = flow.queue > 0 ? startAt(flow.queue - 1) + flow.speed / (2 * flow.accel) + (slot(flow) * flow.queue) / flow.speed : 0;
  return behindQueue + THROUGH.margin + j * (slot(flow) / flow.speed + THROUGH.spacing);
}

/** The last moment (seconds into the green) a vehicle may cross the line and still be off the zebra when WALK shows. */
export function lastCrossing(flow: Flow): number {
  return SIGNAL.go - (CROSSWALK.x1 - STOP_FRONT_X + flow.length) / flow.speed - CLEAR_MARGIN;
}

/** Front bumper of vehicle `n` of a platoon, in metres past its stopping point, `local` seconds after its green began. */
function frontAt(flow: Flow, n: number, local: number): { readonly front: number; readonly moving: boolean } {
  if (n >= flow.queue) return { front: flow.speed * (local - throughAt(flow, n - flow.queue)), moving: true };
  const place = -n * slot(flow);
  if (local < restAt(n)) return { front: place - ramp(restAt(n) - local, flow.speed, flow.brake), moving: true };
  if (local < startAt(n)) return { front: place, moving: false };
  return { front: place + ramp(local - startAt(n), flow.speed, flow.accel), moving: true };
}

/**
 * Every vehicle of the lane at time `t`. The list has a fixed length and order
 * (`flowCount`), so a model can be bound to each entry; vehicles between runs
 * wait, stationary, at the hidden ends of the lane.
 */
export function flowAt(flow: Flow, t: number): VehicleState[] {
  const perCycle = flow.queue + flow.through;
  const cycles = t / SIGNAL.period;
  return Array.from({ length: flowCount(flow) }, (_, index) => {
    const pool = Math.floor(index / perCycle);
    // Of the cycles this pool serves, the one in progress is the one nearest to now.
    const cycle = pool + SIGNAL_POOLS * Math.round((cycles - pool) / SIGNAL_POOLS);
    const { front, moving } = frontAt(flow, index % perCycle, t - cycle * SIGNAL.period);
    const x = STOP_FRONT_X + front - flow.length / 2;
    const hidden = x <= flow.x0 || x >= flow.x1;
    return { x: Math.min(flow.x1, Math.max(flow.x0, x)), moving: moving && !hidden };
  });
}

import { angleDiff, clamp, inRect, inflate, yawTo } from './geometry.ts';
import type { Vec } from './geometry.ts';
import { BAY, GOAL, OBSTACLES, ROADS, navAt, nodeById } from './vanRoute.ts';

/**
 * How the shuttle handles. Arcade and forgiving: it settles into its lane by
 * itself, eases off in hard corners, and a kerb turns it along the road rather
 * than stopping it. Every rate is per second, so it drives the same at 20 steps
 * a second (the server) and at 60 (the driver's own screen, which predicts it).
 */
export const VAN_MAX_SPEED = 13;
export const VAN_REVERSE_SPEED = 4;
const ACCEL = 4.5;
const BRAKE = 12;
const REVERSE_ACCEL = 3;
const COAST = 2.2;
/** The wheel turns in at this rate and springs back to centre faster when let go. */
const STEER_RATE = 5;
const STEER_RETURN = 8;
/** Turning circle at walking pace, and how much it opens up per m/s. */
const TURN_RADIUS = 6;
const UNDERSTEER = 0.75;
/** Above this speed a hard turn of the wheel takes speed off by itself. */
const CORNER = { speed: 7.5, steer: 0.5, drag: 5 } as const;
/** With the wheel centred the van lines itself up with the road, if it is nearly straight already. */
const LANE_ASSIST = { within: 0.3, rate: 2.5, speed: 2, deadzone: 0.05 } as const;
/** A kerb swings the nose along the road and only takes speed off for the part driven into it. */
const KERB = { turn: 3.5, drag: 0.6, bite: 6 } as const;
const QUARTER = Math.PI / 2;
export const VAN_HALF_WIDTH = 1.1;
export const VAN_HALF_LENGTH = 2.6;
/** Obstacles are drawn this much fatter on maps: it is how close the van's centre can get. */
export const OBSTACLE_MARGIN = VAN_HALF_WIDTH;
const STOPPED = 0.05;

export interface VanPose {
  readonly x: number;
  readonly z: number;
  /** Yaw, like every heading in the game: forward is (sin, cos) on x/z. */
  readonly heading: number;
  /** Metres per second; negative in reverse. */
  readonly speed: number;
  /** Where the wheel actually is (-1 full left, 1 full right); it follows the input with a lag. */
  readonly steer: number;
}

export interface VanInput {
  readonly steer: number;
  readonly gas: number;
}

export const NO_INPUT: VanInput = { steer: 0, gas: 0 };

/** Whether the centre of the van may be at this point: on a road and clear of whatever is parked in it. */
export function drivable(p: Vec): boolean {
  if (OBSTACLES.some((o) => inRect(inflate(o.rect, VAN_HALF_WIDTH), p))) return false;
  return ROADS.some((r) => inRect(inflate(r.rect, -VAN_HALF_WIDTH), p));
}

function nextSpeed(speed: number, gas: number, steer: number, dt: number): number {
  const cornering = Math.abs(steer) > CORNER.steer && speed > CORNER.speed ? CORNER.drag * dt : 0;
  if (cornering > 0 && gas >= 0) return Math.max(CORNER.speed, speed - cornering);
  if (gas > 0) return speed < 0 ? Math.min(0, speed + BRAKE * gas * dt) : Math.min(VAN_MAX_SPEED, speed + ACCEL * gas * dt);
  if (gas < 0) return speed > STOPPED ? Math.max(0, speed + BRAKE * gas * dt) : Math.max(-VAN_REVERSE_SPEED, speed + REVERSE_ACCEL * gas * dt);
  const slowed = Math.max(0, Math.abs(speed) - COAST * dt);
  return Math.sign(speed) * slowed;
}

/** Radians per second the nose swings at this speed and wheel angle. */
export const yawRate = (speed: number, steer: number): number => (steer * speed) / (TURN_RADIUS + UNDERSTEER * Math.abs(speed));

/** Hands off the wheel and nearly straight: ease the heading onto the road's own direction (every road runs along an axis). */
function laneAssist(heading: number, speed: number, wanted: number, dt: number): number {
  if (Math.abs(wanted) > LANE_ASSIST.deadzone || Math.abs(speed) < LANE_ASSIST.speed) return heading;
  const off = angleDiff(Math.round(heading / QUARTER) * QUARTER, heading);
  return Math.abs(off) > LANE_ASSIST.within ? heading : heading + off * Math.min(1, LANE_ASSIST.rate * dt);
}

export interface DriveResult {
  readonly pose: VanPose;
  /** Speed at which the van drove into a kerb or an obstacle this step, square on (0: it did not). */
  readonly scrape: number;
  /** Sideways push on everything inside, m/s². */
  readonly lateral: number;
}

/** Blocked: slide along whatever was hit, swing the nose that way and lose speed only for the part driven into it. */
function alongKerb(pose: VanPose, heading: number, speed: number, steer: number, dx: number, dz: number, dt: number): DriveResult {
  const keepX = drivable({ x: pose.x + dx, z: pose.z });
  const keepZ = !keepX && drivable({ x: pose.x, z: pose.z + dz });
  const slid = keepX ? { x: pose.x + dx, z: pose.z } : keepZ ? { x: pose.x, z: pose.z + dz } : { x: pose.x, z: pose.z };
  const into = keepX ? Math.abs(Math.cos(heading)) : keepZ ? Math.abs(Math.sin(heading)) : 1;
  const forward = speed >= 0 ? 1 : -1;
  const along = keepX ? (dx * forward > 0 ? QUARTER : -QUARTER) : dz * forward > 0 ? 0 : Math.PI;
  const turned = keepX || keepZ ? heading + angleDiff(along, heading) * Math.min(1, KERB.turn * dt) : heading;
  const kept = speed * Math.exp(-(KERB.drag + KERB.bite * into) * dt);
  return { pose: { ...slid, heading: turned, speed: kept, steer }, scrape: Math.abs(speed) * into, lateral: 0 };
}

/** One step of the driving model. Pure: the server runs it, the driver's browser predicts with it, the autopilot is checked against it. */
export function driveStep(pose: VanPose, input: VanInput, dt: number): DriveResult {
  const wanted = clamp(input.steer, -1, 1);
  const rate = (Math.abs(wanted) < Math.abs(pose.steer) ? STEER_RETURN : STEER_RATE) * dt;
  const steer = pose.steer + clamp(wanted - pose.steer, -rate, rate);
  const speed = nextSpeed(pose.speed, clamp(input.gas, -1, 1), steer, dt);
  const swing = yawRate(speed, steer);
  const heading = laneAssist(pose.heading - swing * dt, speed, wanted, dt);
  const dx = Math.sin(heading) * speed * dt;
  const dz = Math.cos(heading) * speed * dt;
  const free = { x: pose.x + dx, z: pose.z + dz };
  if (drivable(free)) return { pose: { ...free, heading, speed, steer }, scrape: 0, lateral: Math.abs(swing * speed) };
  return alongKerb(pose, heading, speed, steer, dx, dz, dt);
}

/** Whether the van stands properly in the bay. */
export function inBay(pose: VanPose): boolean {
  const square = Math.abs(angleDiff(pose.heading, BAY.heading)) <= BAY.maxAngle;
  return square && Math.abs(pose.x - BAY.x) <= BAY.halfWidth && pose.z >= BAY.front && pose.z <= BAY.back;
}

/** 0 (barely in) to 1 (dead centre and straight). */
export function parkingScore(pose: VanPose): number {
  const offset = Math.hypot((pose.x - BAY.x) / BAY.halfWidth, (pose.z - BAY.z) / ((BAY.back - BAY.front) / 2));
  const skew = Math.abs(angleDiff(pose.heading, BAY.heading)) / BAY.maxAngle;
  return clamp(1 - Math.max(offset, skew), 0, 1);
}

// ---- traffic lights ----

/** A signalled pedestrian crossing: a line across the road at `at` on the x axis. */
export interface Crossing {
  readonly id: string;
  readonly x: number;
  readonly z: number;
  /** Seconds after setting off at which it first turns red. */
  readonly firstRed: number;
}

export const CROSSINGS: readonly Crossing[] = [
  { id: 'x1', x: 18.2, z: 520, firstRed: 6 },
  { id: 'x2', x: 238.2, z: 700, firstRed: 44 },
];
export const LIGHT = { period: 16, red: 5, amber: 2 } as const;

export type LightColor = 'green' | 'amber' | 'red';

/** The light at a crossing, `since` seconds after the van set off. Deterministic, so every rider sees the same colour. */
export function lightAt(c: Crossing, since: number): LightColor {
  const local = (((since - c.firstRed) % LIGHT.period) + LIGHT.period) % LIGHT.period;
  if (local < LIGHT.red) return 'red';
  return local >= LIGHT.period - LIGHT.amber ? 'amber' : 'green';
}

/** The crossing whose stop line the van went over between two positions, if it did. Both crossings are driven eastwards. */
export const crossingPassed = (from: Vec, to: Vec): Crossing | undefined =>
  CROSSINGS.find((c) => from.x < c.x && to.x >= c.x && Math.abs(to.z - c.z) < 10);

// ---- other traffic ----

/** Cars on the middle leg, driving up and down x = const. Pure functions of the trip clock, like every hazard in the game. */
export interface TrafficLane {
  readonly id: string;
  readonly kind: 'truck' | 'car';
  readonly x: number;
  readonly z0: number;
  readonly z1: number;
  /** 1 drives towards +z (the way the shuttle goes), -1 comes the other way. */
  readonly dir: 1 | -1;
  readonly speed: number;
  readonly count: number;
  readonly length: number;
  readonly width: number;
}

const LEG_X = nodeById('j1').x;
const LEG = { z0: 548, z1: 684 } as const;
const LANE_OFFSET = 3.2;

export const TRAFFIC: readonly TrafficLane[] = [
  { id: 'slow', kind: 'truck', x: LEG_X - LANE_OFFSET, ...LEG, dir: 1, speed: 4.5, count: 1, length: 9, width: 2.4 },
  { id: 'oncoming', kind: 'car', x: LEG_X + LANE_OFFSET, ...LEG, dir: -1, speed: 8, count: 2, length: 4.2, width: 1.9 },
];

/** z of every vehicle in a lane, `since` seconds into the trip. */
export function trafficAt(lane: TrafficLane, since: number): number[] {
  const span = lane.z1 - lane.z0;
  return Array.from({ length: lane.count }, (_, k) => {
    const along = (((since * lane.speed + (k * span) / lane.count + span / 3) % span) + span) % span;
    return lane.dir === 1 ? lane.z0 + along : lane.z1 - along;
  });
}

/** The lane whose vehicle the van is touching. */
export function trafficHit(p: Vec, since: number): TrafficLane | null {
  for (const lane of TRAFFIC) {
    if (Math.abs(p.x - lane.x) > lane.width / 2 + VAN_HALF_WIDTH) continue;
    if (trafficAt(lane, since).some((z) => Math.abs(p.z - z) <= lane.length / 2 + VAN_HALF_LENGTH)) return lane;
  }
  return null;
}

// ---- autopilot ----

const AUTO = { speed: 7, corner: 3.5, steerGain: 2.2, sharp: 0.5, arrive: 0.8, lightRange: 16, lineGap: 4, lookAhead: 12, slowBefore: 16 } as const;

function redAhead(pose: VanPose, since: number): boolean {
  return CROSSINGS.some((c) => {
    const gap = c.x - pose.x;
    return Math.abs(pose.z - c.z) < 10 && Math.sin(pose.heading) > 0.5 && gap > AUTO.lineGap && gap < AUTO.lightRange && lightAt(c, since) !== 'green';
  });
}

/** A point a little way ahead on the middle of the road leading to `target` (every road runs along an axis). */
function centreLine(pose: Vec, target: Vec): Vec {
  const dx = target.x - pose.x;
  const dz = target.z - pose.z;
  if (Math.hypot(dx, dz) <= AUTO.lookAhead) return target;
  return Math.abs(dx) > Math.abs(dz) ? { x: pose.x + Math.sign(dx) * AUTO.lookAhead, z: target.z } : { x: target.x, z: pose.z + Math.sign(dz) * AUTO.lookAhead };
}

/** What the sat-nav does with the pedals when nobody is driving: slow, legal, and it parks. */
export function autoInput(pose: VanPose, since: number): VanInput {
  if (inBay(pose) && Math.abs(pose.z - BAY.z) < AUTO.arrive) return { steer: 0, gas: pose.speed > STOPPED ? -1 : 0 };
  const fix = navAt(pose, pose.heading);
  const parking = fix.target.id === GOAL;
  const aim = parking ? { x: BAY.x, z: BAY.z - VAN_HALF_LENGTH } : centreLine(pose, fix.target);
  const off = angleDiff(yawTo(pose, aim), pose.heading);
  const steer = clamp(-off * AUTO.steerGain, -1, 1);
  const turning = fix.next !== null && fix.next.dir !== 'S' && fix.next.dist < AUTO.slowBefore;
  const cruise = Math.abs(off) > AUTO.sharp || turning ? AUTO.corner : AUTO.speed;
  const toBay = Math.max(0, pose.z - BAY.z);
  const wanted = redAhead(pose, since) ? 0 : parking ? Math.min(cruise, toBay * 0.9 + 0.4) : cruise;
  const gas = pose.speed < wanted - 0.3 ? 0.7 : pose.speed > wanted + 0.6 ? -0.6 : 0;
  return { steer, gas };
}

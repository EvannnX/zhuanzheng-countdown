import type { Vec } from '../shared/geometry.ts';
import type { Stage } from '../shared/protocol.ts';
import { CAR_STEP, STAIRS_GATE, inStationStairs, inStreetWell, seenFromCar, seenFromPlatform } from '../shared/subwayGeometry.ts';
import { HOME_STOP, OFFICE_STOP, stairsOpen } from '../shared/subwayLines.ts';
import { PLAZA_WELL, STREET_WELL, areaAt, nearestArea } from '../shared/world.ts';
import { FLIGHT } from './scene/rooms/subwayStairs.ts';

/**
 * The walks that join the subway's separate models into one continuous trip:
 * down the street stairs, through a train door, out of it again, and up the
 * stairs to the avenue. Each is a short first-person camera move. The server
 * still moves the player in one step; the camera carries the eye across, so
 * nothing ever cuts. The stair walks start the moment you step in (the client
 * can tell as well as the server) and finish once the server has put you there.
 */
interface Pose {
  readonly x: number;
  /** Metres above (or below) normal eye height. */
  readonly lift: number;
  readonly z: number;
}

interface Leg {
  readonly seconds: number;
  readonly from: Pose;
  readonly to: Pose;
  /** How much of the view the veil hides at each end of the leg (0 clear … 1 solid). */
  readonly veil: readonly [number, number];
  readonly color: string;
  /** Where to look while walking this leg; left alone when absent. */
  readonly yaw?: number;
  readonly pitch?: number;
}

export interface PassageFrame {
  readonly x: number;
  readonly lift: number;
  readonly z: number;
  readonly yaw?: number;
  readonly pitch?: number;
}

export interface Passages {
  /** The player's own movement is suspended while a walk plays. */
  isActive(): boolean;
  /** Each frame, with the player's position: starts a stair walk the moment they step into a stairwell. */
  watch(pos: Vec, stage: Stage, stop: number): void;
  /** The server has moved the player. True when the camera should keep its heading (a step through a door). */
  arrive(from: Vec, to: Vec): boolean;
  /** Advance the walk; where the camera is this frame, or null when the player is in control. */
  frame(dt: number): PassageFrame | null;
  /** Walls that only exist for now: the shut stairs of a station with no way out. */
  bars(stage: Stage | null, stop: number): readonly { x0: number; x1: number; z0: number; z1: number }[];
}

const DARK = '#050506';
const DAYLIGHT = '#f4f8fb';
const LOOK = { north: 0, south: Math.PI, east: -Math.PI / 2, west: Math.PI / 2 } as const;
const STEP = { rise: 0.18, run: 0.3 } as const;
/** How many steps of the station flight the camera actually walks: the rest is behind the veil. */
const STEPS_WALKED = 14;
/** The street stairwell's visible steps (client/scene/rooms/subway.ts builds them with the same rise and run). */
const WELL_SLOPE = STEP.rise / STEP.run;
const STREET_SINK = { forward: 1.6, seconds: 0.6 } as const;
const FLIGHT_SECONDS = 1.05;
const FOOT_SECONDS = 0.28;
/** Coming up out of a street stairwell: this far down its steps to start with, then a stride out onto the pavement. */
const WELL_RISE = { inside: 1.7, seconds: 0.7, outSeconds: 0.25 } as const;
const DOOR_STEP = { seconds: 0.42, veil: 0.45 } as const;
/** How long the camera waits behind the veil for the server before giving the player back. */
const HOLD_LIMIT = 1.5;
const RETRY_SECONDS = 1.5;
/** Arrivals this close to the foot of the stairs came down (or up and over) them. */
const FOOT_ZONE_X = STAIRS_GATE.x1 + 1.5;

const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
const ease = (k: number): number => k * k * (3 - 2 * k);
const flat = (p: Vec): Pose => ({ x: p.x, lift: 0, z: p.z });
const onFlight = (steps: number, z: number): Pose => ({ x: FLIGHT.footX - STEP.run * steps, lift: STEP.rise * steps, z });

/** Sinking into the street stairwell, into the dark. */
const streetLead = (pos: Vec): Leg[] => [{ seconds: STREET_SINK.seconds, from: flat(pos), to: { x: pos.x, lift: -(pos.z + STREET_SINK.forward - STREET_WELL.z0) * WELL_SLOPE, z: pos.z + STREET_SINK.forward }, veil: [0, 1], color: DARK, yaw: LOOK.south, pitch: -0.4 }];

/** Down the station flight to the foot of the stairs, out of the dark into the concourse. */
const flightDown = (to: Vec): Leg[] => [
  { seconds: FLIGHT_SECONDS, from: onFlight(STEPS_WALKED, to.z), to: onFlight(0, to.z), veil: [1, 0], color: DARK, yaw: LOOK.east, pitch: -0.3 },
  { seconds: FOOT_SECONDS, from: onFlight(0, to.z), to: flat(to), veil: [0, 0], color: DARK, yaw: LOOK.east, pitch: 0 },
];

/** Up the station flight: into daylight where it leads to the street, into the dark of the footbridge otherwise. */
const flightUp = (pos: Vec, color: string): Leg[] => [
  { seconds: FOOT_SECONDS, from: flat(pos), to: onFlight(0, pos.z), veil: [0, 0], color, yaw: LOOK.west, pitch: 0.25 },
  { seconds: FLIGHT_SECONDS, from: onFlight(0, pos.z), to: onFlight(STEPS_WALKED, pos.z), veil: [0, 1], color, yaw: LOOK.west, pitch: 0.3 },
];

/** The last steps up out of a street stairwell whose mouth is at `mouthZ`, walking in direction `heading` (+1 south, -1 north). */
function wellRise(to: Vec, mouthZ: number, heading: 1 | -1): Leg[] {
  const yaw = heading === 1 ? LOOK.south : LOOK.north;
  const mouth: Pose = { x: to.x, lift: 0, z: mouthZ };
  const below: Pose = { x: to.x, lift: -WELL_RISE.inside * WELL_SLOPE, z: mouthZ - heading * WELL_RISE.inside };
  return [
    { seconds: WELL_RISE.seconds, from: below, to: mouth, veil: [1, 0], color: DAYLIGHT, yaw, pitch: 0.15 },
    { seconds: WELL_RISE.outSeconds, from: mouth, to: flat(to), veil: [0, 0], color: DAYLIGHT, yaw, pitch: 0 },
  ];
}

/** One stride through a doorway, from where you stood (seen from the new side) to where you now stand. */
const doorStep = (from: Vec, to: Vec, stepUp: number): Leg[] => [{ seconds: DOOR_STEP.seconds, from: { x: from.x, lift: -stepUp, z: from.z }, to: flat(to), veil: [DOOR_STEP.veil, 0], color: DARK }];

function makeVeil(): HTMLElement {
  const veil = document.createElement('div');
  veil.style.cssText = 'position:fixed;inset:0;pointer-events:none;opacity:0;z-index:4;';
  document.body.appendChild(veil);
  return veil;
}

function legsFor(from: Vec, to: Vec): { legs: Leg[]; keepsHeading: boolean } | null {
  const was = nearestArea(from);
  const now = areaAt(to);
  if (was === 'subway' && now === 'train') return { legs: doorStep(seenFromCar(from), to, CAR_STEP), keepsHeading: true };
  if (was === 'train' && now === 'subway') return { legs: doorStep(seenFromPlatform(from), to, -CAR_STEP), keepsHeading: true };
  if (was === 'subway' && now === 'plaza') return { legs: wellRise(to, PLAZA_WELL.z1, 1), keepsHeading: false };
  if (was === 'subway' && now === 'street') return { legs: wellRise(to, STREET_WELL.z0, -1), keepsHeading: false };
  const atFoot = now === 'subway' && to.x < FOOT_ZONE_X;
  if (atFoot && (was === 'street' || (was === 'subway' && from.x < FOOT_ZONE_X))) return { legs: flightDown(to), keepsHeading: false };
  return null;
}

export function createPassages(): Passages {
  const veil = makeVeil();
  let legs: Leg[] = [];
  let index = 0;
  let clock = 0;
  /** A stair walk begun here is waiting for the server to put the player at the other end. */
  let isLeading = false;
  let held = 0;
  let retryIn = 0;

  const start = (next: Leg[], leading: boolean): void => {
    legs = next;
    index = 0;
    clock = 0;
    held = 0;
    isLeading = leading;
  };
  const finish = (): void => {
    legs = [];
    isLeading = false;
    veil.style.opacity = '0';
  };
  const pose = (leg: Leg, k: number): PassageFrame => {
    const s = ease(k);
    veil.style.background = leg.color;
    veil.style.opacity = String(lerp(leg.veil[0], leg.veil[1], k));
    return { x: lerp(leg.from.x, leg.to.x, s), lift: lerp(leg.from.lift, leg.to.lift, s), z: lerp(leg.from.z, leg.to.z, s), yaw: leg.yaw, pitch: leg.pitch };
  };

  return {
    isActive: () => legs.length > 0,
    watch(pos, stage, stop) {
      if (legs.length > 0 || retryIn > 0) return;
      if (stage === 'street' && inStreetWell(pos)) start(streetLead(pos), true);
      else if (stage === 'subway' && inStationStairs(pos) && stairsOpen(stop)) start(flightUp(pos, stop === OFFICE_STOP || stop === HOME_STOP ? DAYLIGHT : DARK), true);
    },
    arrive(from, to) {
      const next = legsFor(from, to);
      if (!next) {
        finish();
        return false;
      }
      // A stair walk in progress finishes its climb first; the way in on the far side follows it.
      if (isLeading) {
        legs = [...legs.slice(0, index + 1), ...next.legs];
        clock = Math.min(clock, legs[index].seconds);
      }
      if (!isLeading) start(next.legs, false);
      isLeading = false;
      return next.keepsHeading;
    },
    frame(dt) {
      retryIn = Math.max(0, retryIn - dt);
      if (legs.length === 0) return null;
      clock += dt;
      while (index < legs.length - 1 && clock >= legs[index].seconds) {
        clock -= legs[index].seconds;
        index += 1;
      }
      const leg = legs[index];
      if (clock < leg.seconds) return pose(leg, clock / leg.seconds);
      if (!isLeading) {
        finish();
        return null;
      }
      // Behind the veil at the top of the stairs, until the server answers.
      held += dt;
      if (held > HOLD_LIMIT) {
        retryIn = RETRY_SECONDS;
        finish();
        return null;
      }
      return pose(leg, 1);
    },
    bars: (stage, stop) => (stage === 'subway' && stairsOpen(stop) ? [] : [STAIRS_GATE]),
  };
}

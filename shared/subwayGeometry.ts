import { BOARD_DEPTH, BOARD_HALF_WIDTH } from './constants.ts';
import { clamp, inRect } from './geometry.ts';
import type { Vec } from './geometry.ts';
import { PLATFORM_EDGE_Z, PLAZA_WELL, STREET_WELL, SUBWAY_STAIRS, TRAIN_DOOR_XS, areaById } from './world.ts';

/**
 * Where the pieces of the subway join up. The platform, the car and the two
 * street stairwells are separate models hundreds of metres apart, so walking
 * from one into the next means mapping a point of one onto the other: the
 * server uses these to place the player, the client to carry the camera across.
 */
const CAR = areaById('train');
const STATION = areaById('subway');

/** Doorways on the platform side of the car interior (client/scene/rooms/train.ts draws them here). */
export const CAR_DOOR_XS: readonly number[] = [403, 409, 415];

/** The doorway plane of the train standing at the platform, and of the car seen from inside. */
export const PLATFORM_DOOR_Z = 606.55;
export const CAR_DOOR_Z = CAR.z0;
/**
 * The car interior is the standing train moved by this much: platform door i is interior doorway i,
 * and any point of the station has one place in the car's coordinates. The car floor is a step above the platform.
 */
export const CAR_SHIFT = { x: CAR_DOOR_XS[1] - TRAIN_DOOR_XS[1], z: CAR_DOOR_Z - PLATFORM_DOOR_Z } as const;
export const CAR_STEP = 0.36;

/** Inside the car you must step right into a doorway to get off. */
const ALIGHT_HALF_WIDTH = 0.6;
const ALIGHT_DEPTH = 0.72;
/** Where the server stands you after the step: clear of the line that would send you straight back. */
const CAR_ENTRY_DEPTH = 1.05;
const LANDING_DEPTH = 1.2;
/** You keep your sideways offset in the doorway, within the width a person fits through. */
const DOORWAY_SLACK = 0.45;

export type Spot = { x: number; z: number };

/** A point of the station in the car's coordinates, and back. */
export const seenFromCar = (onPlatform: Vec): Spot => ({ x: onPlatform.x + CAR_SHIFT.x, z: onPlatform.z + CAR_SHIFT.z });
export const seenFromPlatform = (inCar: Vec): Spot => ({ x: inCar.x - CAR_SHIFT.x, z: inCar.z - CAR_SHIFT.z });

/** The platform door (index) whose open doorway this point is standing in, or -1. */
export function boardingDoor(p: Vec): number {
  if (p.z < PLATFORM_EDGE_Z - BOARD_DEPTH) return -1;
  return TRAIN_DOOR_XS.findIndex((x) => Math.abs(p.x - x) <= BOARD_HALF_WIDTH);
}

/** The interior doorway (index) this point has stepped into, or -1. */
export function alightingDoor(p: Vec): number {
  if (p.z > CAR_DOOR_Z + ALIGHT_DEPTH) return -1;
  return CAR_DOOR_XS.findIndex((x) => Math.abs(p.x - x) <= ALIGHT_HALF_WIDTH);
}

/** Just inside the car, straight ahead of where you walked in through platform door `door`. */
export function carEntry(p: Vec, door: number): Spot {
  const x = clamp(p.x, TRAIN_DOOR_XS[door] - DOORWAY_SLACK, TRAIN_DOOR_XS[door] + DOORWAY_SLACK);
  return { x: x + CAR_SHIFT.x, z: CAR_DOOR_Z + CAR_ENTRY_DEPTH };
}

/** On the platform, straight ahead of where you walked out through interior doorway `carDoor`. */
export function platformLanding(p: Vec, carDoor: number): Spot {
  const x = clamp(p.x, CAR_DOOR_XS[carDoor] - DOORWAY_SLACK, CAR_DOOR_XS[carDoor] + DOORWAY_SLACK);
  return { x: x - CAR_SHIFT.x, z: PLATFORM_EDGE_Z - LANDING_DEPTH };
}

// ---------------------------------------------------------------- stairs

const STAIRS_MID_Z = (SUBWAY_STAIRS.z0 + SUBWAY_STAIRS.z1) / 2;
const STAIRS_HALF = (SUBWAY_STAIRS.z1 - SUBWAY_STAIRS.z0) / 2;
/** You start climbing once you are through the gap in the station's west wall. */
const STAIRS_TRIGGER_X = STATION.x0 - 0.05;
/** The foot of the stairs, a step inside the station. */
const FOOT_X = STATION.x0 + 0.9;
const FOOT_MARGIN = 0.5;
/** Past the fences of the street stairwell by this much, you are on your way down. */
const WELL_LIP = 0.45;
const WELL_MID_X = (STREET_WELL.x0 + STREET_WELL.x1) / 2;
const WELL_HALF = (STREET_WELL.x1 - STREET_WELL.x0) / 2;
const PLAZA_MID_X = (PLAZA_WELL.x0 + PLAZA_WELL.x1) / 2;
const PLAZA_HALF = (PLAZA_WELL.x1 - PLAZA_WELL.x0) / 2 - 0.4;
/** How far past the mouth of a street stairwell you are stood when you come up out of it. */
const MOUTH_CLEARANCE = 0.8;

const EAST = Math.PI / 2;
const SOUTH = 0;
const NORTH = Math.PI;

export type Arrival = Spot & { yaw: number };

/** Standing in the street stairwell (stage 'street'): the walk down begins. */
export const inStreetWell = (p: Vec): boolean => inRect({ ...STREET_WELL, z0: STREET_WELL.z0 + WELL_LIP }, p);

/** Through the gap at the west end of the station (stage 'subway'): the walk up begins. */
export const inStationStairs = (p: Vec): boolean => p.x < STAIRS_TRIGGER_X && p.z > SUBWAY_STAIRS.z0 && p.z < SUBWAY_STAIRS.z1;

/** The gap itself, as a barrier for stations whose stairs lead nowhere. */
export const STAIRS_GATE = { x0: STATION.x0 - 0.1, x1: STATION.x0 + 0.1, z0: SUBWAY_STAIRS.z0, z1: SUBWAY_STAIRS.z1 } as const;

/** `right` is how far to the walker's right of the stair centre line, as a share (-1..1) of the half width. */
const footAt = (right: number): Arrival => ({ x: FOOT_X, z: STAIRS_MID_Z + clamp(right, -1, 1) * (STAIRS_HALF - FOOT_MARGIN), yaw: EAST });

/** Foot of the station stairs for someone who walked into the street stairwell at `p` (heading south, so west is on their right). */
export const footFromStreet = (p: Vec): Arrival => footAt((WELL_MID_X - p.x) / WELL_HALF);

/** Foot of the stairs again after crossing over to the other platform: you come down on the side you went up. */
export const footFromStairs = (p: Vec): Arrival => footAt((p.z - STAIRS_MID_Z) / STAIRS_HALF);

/** Out of the stairwell opposite the tower, facing the avenue, for someone who climbed the station stairs at `p` (heading west, so north is on their right). */
export function plazaFromStairs(p: Vec): Arrival {
  const right = clamp((STAIRS_MID_Z - p.z) / STAIRS_HALF, -1, 1);
  return { x: PLAZA_MID_X - right * PLAZA_HALF, z: PLAZA_WELL.z1 + MOUTH_CLEARANCE, yaw: SOUTH };
}

/** Back out of the street stairwell at home, facing the street you came from (north, so east is on your right). */
export function streetFromStairs(p: Vec): Arrival {
  const right = clamp((STAIRS_MID_Z - p.z) / STAIRS_HALF, -1, 1);
  return { x: WELL_MID_X + right * (WELL_HALF - 0.4), z: STREET_WELL.z0 - MOUTH_CLEARANCE, yaw: NORTH };
}

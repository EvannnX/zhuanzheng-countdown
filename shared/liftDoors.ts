import type { Rect, Vec } from './geometry.ts';
import { LIFT, liftCarAt } from './hazards.ts';
import { LIFT_DOOR, LIFT_DOOR_XS, LIFT_PITCH, TOWER_LOBBY, carDoorX, carSillZ } from './world.ts';

/** A doorway cut into a wall for scenery only: collision still treats the wall as solid. */
export interface WallOpening {
  readonly axis: 'x' | 'z';
  readonly at: number;
  readonly from: number;
  readonly to: number;
  /** Height of the opening; the wall carries on above it. */
  readonly top: number;
}

export interface LiftBank {
  /** z of the wall the doors are set in; the cars are behind it, towards +z. */
  readonly z: number;
  readonly xs: readonly number[];
  readonly width: number;
  readonly height: number;
}

/** Ground-floor lobby: the bank on the back wall, lift 1 on the west side. */
export const LOBBY_BANK: LiftBank = { z: TOWER_LOBBY.z1, xs: LIFT_DOOR_XS, ...LIFT_DOOR };
/** 12th-floor reception: the same bank on the south wall, in the same order. */
export const OFFICE_BANK: LiftBank = { z: 28, xs: [34.5 - LIFT_PITCH / 2, 34.5 + LIFT_PITCH / 2], ...LIFT_DOOR };

export const LIFT_OPENINGS: readonly WallOpening[] = [LOBBY_BANK, OFFICE_BANK].flatMap((bank) =>
  bank.xs.map((x) => ({ axis: 'z' as const, at: bank.z, from: x - bank.width / 2, to: x + bank.width / 2, top: bank.height })),
);

// ---- the cars and the landings outside them ----
const BAR_HALF = 0.1;
/** How far past the sill counts as having stepped through a door. */
export const SILL_DEPTH = 0.25;

/** Where somebody in the lift area is: riding in a car (`floor` 0) or standing on a floor's landing. */
export interface LiftSpot {
  readonly car: number;
  readonly floor: number;
}

/** Whether the door of car `car` can be walked through by somebody at `spot`. */
export function carDoorOpenFor(t: number, spot: LiftSpot): boolean {
  const state = liftCarAt(t, spot.car);
  return state.doorsOpen && (spot.floor === 0 || LIFT.route[state.stop] === spot.floor);
}

/** The shut doors of your car as an obstacle (empty while they stand open on your floor). */
export function liftBars(t: number, spot: LiftSpot | null): Rect[] {
  if (!spot || carDoorOpenFor(t, spot)) return [];
  const x = carDoorX(spot.car);
  const z = carSillZ(spot.car);
  return [{ x0: x - LIFT_DOOR.width / 2, x1: x + LIFT_DOOR.width / 2, z0: z - BAR_HALF, z1: z + BAR_HALF }];
}

export const isInCar = (car: number, p: Vec): boolean => p.z > carSillZ(car);

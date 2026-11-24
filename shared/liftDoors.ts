import { LIFT_DOOR_XS, TOWER_LOBBY } from './world.ts';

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

/** Ground-floor lobby: three lifts on the back wall. */
export const LOBBY_BANK: LiftBank = { z: TOWER_LOBBY.z1, xs: LIFT_DOOR_XS, width: 1.3, height: 2.2 };
/** 12th-floor reception: two lifts on the south wall, either side of the call station. */
export const OFFICE_BANK: LiftBank = { z: 28, xs: [33.4, 35.6], width: 1.4, height: 2.14 };

export const LIFT_OPENINGS: readonly WallOpening[] = [LOBBY_BANK, OFFICE_BANK].flatMap((bank) =>
  bank.xs.map((x) => ({ axis: 'z' as const, at: bank.z, from: x - bank.width / 2, to: x + bank.width / 2, top: bank.height })),
);

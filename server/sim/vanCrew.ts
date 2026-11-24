import type { VanRole } from '../../shared/protocol.ts';
import { patchPlayer, say } from './state.ts';
import type { GameState, Player, Van } from './state.ts';
import { cohortMates } from './travel.ts';
import type { VanDrive } from './vanDrive.ts';

/** Who is aboard a shuttle and what each of them is there to do. */
export const DRIVER_SEAT = 0;
export const NAVIGATOR_SEAT = 1;
export const vanCohort = (trip: number): string => `van:${trip}`;
export const seatId = (seat: number): string => `van${seat}`;

export const ridersOf = (s: GameState, van: Van): Player[] => cohortMates(s, vanCohort(van.trip));
export const vanOf = (s: GameState, p: Player): Van | undefined => (p.stage === 'van' ? s.vans.find((v) => p.cohort === vanCohort(v.trip)) : undefined);

export const patchVan = (s: GameState, trip: number, patch: Partial<Van>): GameState => ({ ...s, vans: s.vans.map((v) => (v.trip === trip ? { ...v, ...patch } : v)) });

/** Change the trip of a van that is on the road; a van still at the kerb is left alone. */
export function patchDrive(s: GameState, trip: number, patch: Partial<VanDrive>): GameState {
  const van = s.vans.find((v) => v.trip === trip);
  return van?.drive ? patchVan(s, trip, { drive: { ...van.drive, ...patch } }) : s;
}

export const tellRiders = (s: GameState, van: Van, text: string, tone: 'good' | 'bad' | 'alert' | 'info'): GameState =>
  ridersOf(s, van).reduce((acc, p) => say(acc, p.id, text, tone), s);

/** Whoever got the front passenger seat has the map. */
export const navigatorOf = (s: GameState, van: Van): Player | undefined => ridersOf(s, van).find((p) => p.seat === seatId(NAVIGATOR_SEAT) && p.id !== van.driverId);

export function roleOf(s: GameState, van: Van, p: Player): VanRole {
  if (van.driverId === p.id) return 'driver';
  return navigatorOf(s, van)?.id === p.id ? 'navigator' : 'rider';
}

/** Let everybody out of their seat belts (the van has stopped for good). */
export const unbuckle = (s: GameState, van: Van): GameState => ridersOf(s, van).reduce((acc, p) => patchPlayer(acc, p.id, { seat: null }), s);

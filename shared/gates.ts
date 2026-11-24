import type { Rect, Vec } from './geometry.ts';
import { LOBBY_GATE_Z, STATIONS } from './world.ts';

/** Centre line (x) of each walk-through lane of the lobby turnstiles, west to east. */
export const GATE_LANE_XS: readonly number[] = STATIONS.filter((s) => s.type === 'badge').map((s) => s.x);

export const GATE = {
  /** Half the clear width of a lane, pedestal face to pedestal face. */
  laneHalf: 0.65,
  /** The flaps stay open while a badged intern is this close to the line, on either side. */
  openWithin: 1.2,
  /** Half the thickness of the closed flaps as an obstacle. */
  barHalf: 0.06,
  /** How long the reader stays red after refusing a card. */
  denySeconds: 0.9,
  /** A refusal lights the lane of whoever stands this close in front of it. */
  denyReach: 1.8,
} as const;

/** What the turnstiles need to know about one intern. */
export interface GateWalker extends Vec {
  readonly badged: boolean;
  /** Room clock of the last refused swipe; 0 when there was none today. */
  readonly deniedAt: number;
}

const inLane = (lane: number, p: Vec): boolean => Math.abs(p.x - GATE_LANE_XS[lane]) <= GATE.laneHalf;

/** The badged intern holding a lane open, if any: the flaps part for them and shut once they are clear. */
export const laneOpener = (lane: number, walkers: readonly GateWalker[]): GateWalker | undefined =>
  walkers.find((w) => w.badged && inLane(lane, w) && Math.abs(w.z - LOBBY_GATE_Z) <= GATE.openWithin);

/** A card was just refused at this lane. */
export const laneDenied = (lane: number, walkers: readonly GateWalker[], now: number): boolean =>
  walkers.some((w) => !w.badged && w.deniedAt > 0 && now - w.deniedAt >= 0 && now - w.deniedAt < GATE.denySeconds && inLane(lane, w) && w.z <= LOBBY_GATE_Z && LOBBY_GATE_Z - w.z <= GATE.denyReach);

/**
 * The shut flaps as obstacles for an intern who has not swiped yet. A lane
 * somebody else holds open is left clear: tailgating is possible, and it is
 * the guard who deals with it.
 */
export function closedLanes(walkers: readonly GateWalker[]): Rect[] {
  return GATE_LANE_XS.flatMap((x, lane) =>
    laneOpener(lane, walkers) ? [] : [{ x0: x - GATE.laneHalf, x1: x + GATE.laneHalf, z0: LOBBY_GATE_Z - GATE.barHalf, z1: LOBBY_GATE_Z + GATE.barHalf }],
  );
}

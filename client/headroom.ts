import { EYE_HEIGHT } from '../shared/constants.ts';
import type { Rect, Vec } from '../shared/geometry.ts';
import { inRect, inflate } from '../shared/geometry.ts';
import { CONCOURSE_END_X, SUBWAY_STAIRS, areaById, nearestArea } from '../shared/world.ts';
import type { AreaId } from '../shared/world.ts';
import { BOARD_SIZE, DEPARTURE_BOARDS, HEADING_SIGNS, OVERHEAD, OVERHEAD_Z, RULE_SIGN_XS } from './scene/rooms/subwayLayout.ts';

/**
 * How high the camera may rise in each place. A jump is cut short under a low
 * ceiling or a hanging sign, so the view never pokes through either.
 */
/** Clear height of the low places as a whole; anywhere not listed has all the room a jump needs. */
const CEILINGS: Partial<Record<AreaId, number>> = {
  // Handrails and the next-stop display hang below the car's ceiling.
  train: 1.9,
  // Pipes and light fittings under the station's slab.
  subway: 2.6,
  lift: 2.5,
  van: 1.75,
};

interface LowSpot {
  readonly area: AreaId;
  readonly rect: Rect;
  /** Height of its underside. */
  readonly bottom: number;
}

/** A head is this wide: a sign is in the way a little before you are right under it. */
const REACH = 0.4;
/** The eye stays this far below whatever is overhead (the camera's near plane and a little air). */
const HEAD_CLEARANCE = 0.22;
const STATION = areaById('subway');
const STAIRS_MID_Z = (SUBWAY_STAIRS.z0 + SUBWAY_STAIRS.z1) / 2;
const PORTAL = { depth: 8, bottom: 2.2 } as const;
const FARE_SIGN = { x: CONCOURSE_END_X - 1.9, half: 1.7, bottom: 2.25 } as const;
const BOARD_THICKNESS = 0.1;

const low = (area: AreaId, x0: number, x1: number, z0: number, z1: number, bottom: number): LowSpot => ({ area, rect: inflate({ x0, x1, z0, z1 }, REACH), bottom });

const LOW_SPOTS: readonly LowSpot[] = [
  ...[...HEADING_SIGNS.map((at) => at.x), ...RULE_SIGN_XS].map((x) => low('subway', x - OVERHEAD.half, x + OVERHEAD.half, OVERHEAD_Z, OVERHEAD_Z, OVERHEAD.bottom)),
  ...DEPARTURE_BOARDS.map((at) => low('subway', at.x - BOARD_THICKNESS, at.x + BOARD_THICKNESS, at.z - BOARD_SIZE.w / 2, at.z + BOARD_SIZE.w / 2, BOARD_SIZE.y - BOARD_SIZE.h / 2 - 0.05)),
  // The header over the stairs and the sloping soffit beyond it; the sign over the fare line.
  low('subway', STATION.x0 - PORTAL.depth, STATION.x0, SUBWAY_STAIRS.z0, SUBWAY_STAIRS.z1, PORTAL.bottom),
  low('subway', FARE_SIGN.x, FARE_SIGN.x, STAIRS_MID_Z - FARE_SIGN.half, STAIRS_MID_Z + FARE_SIGN.half, FARE_SIGN.bottom),
];

/** Clear height above the floor at this spot. */
export function headroomAt(p: Vec): number {
  const area = nearestArea(p);
  const ceiling = CEILINGS[area] ?? Infinity;
  return LOW_SPOTS.filter((spot) => spot.area === area && inRect(spot.rect, p)).reduce((least, spot) => Math.min(least, spot.bottom), ceiling);
}

/** How far off the floor a jump may lift a standing player here. */
export const jumpLimit = (p: Vec): number => Math.max(0, headroomAt(p) - EYE_HEIGHT - HEAD_CLEARANCE);

/** A jump that has met the ceiling: held under it and already on the way down. */
export function capJump(jump: { y: number; speed: number }, limit: number): { y: number; speed: number } {
  return jump.y <= limit ? jump : { y: limit, speed: Math.min(0, jump.speed) };
}

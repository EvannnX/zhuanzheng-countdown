import { dist, inRect, inflate, segmentHitsRect } from '../shared/geometry.ts';
import type { Rect, Vec } from '../shared/geometry.ts';
import { PROPS, WALLS, propRect } from '../shared/world.ts';

/** Where the over-the-shoulder camera stands while a routine plays. */
export interface ActionSpot {
  readonly x: number;
  readonly z: number;
  readonly height: number;
}

/** The framing we would like: behind the left shoulder, a little under two metres away. */
const IDEAL = { distance: 1.86, angle: 0.94, height: 1.75 } as const;
/** Angles off "straight behind" (positive = left shoulder), best first. */
const ANGLES = [0.94, -0.94, 0.52, -0.52, 1.4, -1.4, 0, 1.92, -1.92, 2.5, -2.5, Math.PI];
const DISTANCES = [1.86, 1.5, 1.2, 0.9];
/** Closer spots look down from higher up so the body still fits in frame. */
const RISE_PER_METER = 0.3;
/** Keeps the near plane out of walls and cupboards. */
const CLEARANCE = 0.3;
const REACH = 4;
const WEIGHT = { distance: 1, angle: 0.45, room: 0.6 } as const;
const ROOMY = 0.8;
/** Last resort in a cupboard-sized space: straight overhead, just behind the crown. */
const FALLBACK = { back: 0.35, height: 2.3 } as const;
/** Furniture the camera can hover over and see across. */
const LOW_KINDS: readonly string[] = ['coffeeTable', 'diningTable', 'beanbag', 'homeSofa', 'nightstand', 'washer', 'boxes', 'lobbyBench', 'platformBench', 'bench', 'lounger'];

const BLOCKERS: readonly Rect[] = [...WALLS, ...PROPS.filter((p) => p.solid && !LOW_KINDS.includes(p.kind)).map(propRect)];

const gapTo = (p: Vec, r: Rect): number => Math.hypot(Math.max(r.x0 - p.x, 0, p.x - r.x1), Math.max(r.z0 - p.z, 0, p.z - r.z1));

interface Candidate extends ActionSpot {
  readonly distance: number;
  readonly angle: number;
}

function candidates(player: Vec, yaw: number): Candidate[] {
  const back = { x: Math.sin(yaw), z: Math.cos(yaw) };
  const left = { x: -Math.cos(yaw), z: Math.sin(yaw) };
  return DISTANCES.flatMap((distance) =>
    ANGLES.map((angle) => {
      const b = Math.cos(angle) * distance;
      const l = Math.sin(angle) * distance;
      return { x: player.x + back.x * b + left.x * l, z: player.z + back.z * b + left.z * l, height: IDEAL.height + (IDEAL.distance - distance) * RISE_PER_METER, distance, angle };
    }),
  );
}

/** A spot works when it is clear of everything tall and nothing tall stands between it and the player. */
export function spotIsClear(spot: Vec, player: Vec, blockers: readonly Rect[] = BLOCKERS): boolean {
  return blockers.every((r) => !inRect(inflate(r, CLEARANCE), spot) && !segmentHitsRect(spot, player, r));
}

function score(c: Candidate, near: readonly Rect[]): number {
  const room = Math.min(ROOMY, ...near.map((r) => gapTo(c, r)));
  return room * WEIGHT.room - Math.abs(c.distance - IDEAL.distance) * WEIGHT.distance - Math.abs(Math.abs(c.angle) - IDEAL.angle) * WEIGHT.angle - (c.angle < 0 ? 0.05 : 0);
}

/**
 * Picks the camera spot for a routine: tries both shoulders at several
 * distances, throws out any that sit in (or look through) a wall or tall
 * furniture, and keeps the one closest to the ideal three-quarter view.
 * `yaw` is the first-person camera yaw (the player looks along -z at 0).
 */
export function pickActionSpot(player: Vec, yaw: number, blockers: readonly Rect[] = BLOCKERS): ActionSpot {
  const near = blockers.filter((r) => gapTo(player, r) <= REACH);
  const clear = candidates(player, yaw).filter((c) => spotIsClear(c, player, near));
  if (clear.length === 0) return { x: player.x + Math.sin(yaw) * FALLBACK.back, z: player.z + Math.cos(yaw) * FALLBACK.back, height: FALLBACK.height };
  const best = clear.reduce((top, c) => (score(c, near) > score(top, near) ? c : top));
  return { x: best.x, z: best.z, height: best.height };
}

/** How far a spot ended up from the player (for tests and tuning). */
export const spotDistance = (spot: ActionSpot, player: Vec): number => dist(spot, player);

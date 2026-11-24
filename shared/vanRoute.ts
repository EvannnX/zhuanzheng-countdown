import { angleDiff, dist, inRect, yawTo } from './geometry.ts';
import type { Rect, Vec } from './geometry.ts';
import { WAREHOUSE_YARD, YARD_LORRY, YARD_VAN } from './world.ts';

/**
 * The away-day drive: a small street map from the tower's kerb to the client's
 * warehouse. It lives in "route space", a map of its own that only exists
 * through the shuttle's windows; its last few metres are laid out on the real
 * coordinates of the warehouse yard, so the bay the driver parks in is the bay
 * everybody then walks away from.
 */
export type Turn = 'L' | 'S' | 'R';

export interface RouteNode extends Vec {
  readonly id: string;
}

export interface RouteEdge {
  readonly id: string;
  readonly a: string;
  readonly b: string;
  readonly width: number;
  /** Driving onto this road from the junction named here is a wrong turn. */
  readonly wrongFrom?: string;
  /** The stretch of the proper route that leaves the junction named here. */
  readonly rightFrom?: string;
}

const node = (id: string, x: number, z: number): RouteNode => ({ id, x, z });

const WEST_X = 103.2;
const MID_X = 193.2;
/** The yard lane and the road up to it line up with the parking bay. */
export const BAY_X = YARD_VAN.x;
const AVENUE_Z = 520;
const CROSS_Z = 610;
const DOCK_Z = 700;
const LOOP_Z = 790;
export const YARD_GATE_Z = 624;

export const GOAL = 'bay';

export const NODES: readonly RouteNode[] = [
  node('start', -66.8, AVENUE_Z),
  node('j1', WEST_X, AVENUE_Z),
  node('e1', MID_X, AVENUE_Z),
  node('e2', MID_X, CROSS_Z),
  node('j2', WEST_X, CROSS_Z),
  node('j3', WEST_X, DOCK_Z),
  node('s3', WEST_X, LOOP_Z),
  node('s4', MID_X, LOOP_Z),
  node('j4', MID_X, DOCK_Z),
  node('j5', BAY_X, DOCK_Z),
  node('gate', BAY_X, YARD_GATE_Z),
  node(GOAL, BAY_X, YARD_VAN.z),
];

export const ROAD_WIDTH = 13;
const SERVICE_WIDTH = 9;
const YARD_LANE_WIDTH = 6;

const edge = (a: string, b: string, extra: Partial<RouteEdge> = {}): RouteEdge => ({ id: `${a}-${b}`, a, b, width: ROAD_WIDTH, ...extra });

export const EDGES: readonly RouteEdge[] = [
  edge('start', 'j1'),
  edge('j1', 'j2', { rightFrom: 'j1' }),
  edge('j1', 'e1', { wrongFrom: 'j1' }),
  edge('e1', 'e2'),
  edge('e2', 'j2'),
  edge('j2', 'j3', { rightFrom: 'j2' }),
  edge('j3', 'j4', { rightFrom: 'j3' }),
  edge('j3', 's3', { wrongFrom: 'j3' }),
  edge('s3', 's4'),
  edge('s4', 'j4'),
  edge('j4', 'j5', { rightFrom: 'j4' }),
  edge('j5', 'gate', { width: SERVICE_WIDTH }),
  edge('gate', GOAL, { width: YARD_LANE_WIDTH }),
];

export const nodeById = (id: string): RouteNode => NODES.find((n) => n.id === id) as RouteNode;

/** Tarmac the shuttle may be on. Roads run past their end nodes by half a width, which squares off every junction. */
export interface Road {
  readonly edge: RouteEdge;
  readonly rect: Rect;
}

/** The bay itself: the yard wall stops the van just past the painted box. */
export const YARD_WALL_Z = WAREHOUSE_YARD.z0 + 2.1;

function roadRect(e: RouteEdge): Rect {
  const a = nodeById(e.a);
  const b = nodeById(e.b);
  const half = e.width / 2;
  const rect = { x0: Math.min(a.x, b.x) - half, x1: Math.max(a.x, b.x) + half, z0: Math.min(a.z, b.z) - half, z1: Math.max(a.z, b.z) + half };
  return e.b === GOAL ? { ...rect, z0: YARD_WALL_Z } : rect;
}

export const ROADS: readonly Road[] = EDGES.map((e) => ({ edge: e, rect: roadRect(e) }));

/** Things standing in the road that have to be driven round. */
export interface Obstacle {
  readonly id: string;
  readonly kind: 'truck' | 'works';
  readonly rect: Rect;
}

export const OBSTACLES: readonly Obstacle[] = [
  { id: 'doublePark', kind: 'truck', rect: { x0: 55, x1: 63, z0: 522.2, z1: 525.2 } },
  { id: 'roadWorks', kind: 'works', rect: { x0: 140, x1: 152, z0: 702.2, z1: 706.4 } },
  // The lorry backed up to the warehouse: the yard lane squeezes past its cab.
  { id: 'yardLorry', kind: 'truck', rect: { x0: YARD_LORRY.x0, x1: WAREHOUSE_YARD.x1, z0: YARD_LORRY.z - YARD_LORRY.halfWidth, z1: YARD_LORRY.z + YARD_LORRY.halfWidth } },
];

/** Where the trip starts: pulled up at the tower's kerb, nose east. */
export const START_POSE = { x: -62, z: AVENUE_Z + 3.4, heading: Math.PI / 2 } as const;

/** The painted box in the yard, generous on purpose. A van counts as parked when it stands still anywhere inside it, roughly nose to the wall. */
export const BAY = { x: BAY_X, z: YARD_VAN.z, heading: Math.PI, halfWidth: 1.6, front: YARD_VAN.z - 1.1, back: YARD_VAN.z + 4.4, maxAngle: 0.6 } as const;

const neighbours = (id: string): { to: string; edge: RouteEdge }[] =>
  EDGES.flatMap((e) => (e.a === id ? [{ to: e.b, edge: e }] : e.b === id ? [{ to: e.a, edge: e }] : []));

export const degree = (id: string): number => neighbours(id).length;

/** Shortest distance to the bay from every node, and the node to head for next (Dijkstra over a dozen nodes). */
function solve(): { left: Readonly<Record<string, number>>; toward: Readonly<Record<string, string>> } {
  const left: Record<string, number> = Object.fromEntries(NODES.map((n) => [n.id, n.id === GOAL ? 0 : Number.POSITIVE_INFINITY]));
  const toward: Record<string, string> = {};
  const open = new Set(NODES.map((n) => n.id));
  while (open.size > 0) {
    const here = [...open].reduce((a, b) => (left[b] < left[a] ? b : a));
    open.delete(here);
    for (const { to } of neighbours(here)) {
      const through = left[here] + dist(nodeById(here), nodeById(to));
      if (through >= left[to]) continue;
      left[to] = through;
      toward[to] = here;
    }
  }
  return { left, toward };
}

const SOLVED = solve();
export const distanceLeft = (id: string): number => SOLVED.left[id];
export const nextNode = (id: string): string | undefined => SOLVED.toward[id];
/** Length of the proper route from the kerb to the bay. */
export const ROUTE_LENGTH = distanceLeft('start');

/** A node this close has been reached: the sat-nav moves on to the one after it. */
const NODE_REACHED = 7;
const STRAIGHT_ON = Math.PI / 4;

/** Which way the road bends when arriving with heading `into` and leaving with heading `out`. */
export function turnBetween(into: number, out: number): Turn {
  const bend = angleDiff(out, into);
  if (Math.abs(bend) < STRAIGHT_ON) return 'S';
  // Yaw grows anticlockwise seen from above, so a right turn makes it smaller.
  return bend < 0 ? 'R' : 'L';
}

export interface NavFix {
  /** Metres still to drive, by the shortest way from here. */
  readonly remaining: number;
  /** The node to steer for right now. */
  readonly target: RouteNode;
  /** The next place the driver has to choose or turn, if any is left. */
  readonly next: { readonly node: string; readonly dir: Turn; readonly dist: number; readonly junction: boolean } | null;
}

/** Turning the van round costs about this many metres of driving, so the sat-nav only asks for it when it really pays. */
const U_TURN_METERS = 60;
const BEHIND = 2;

function targetFrom(p: Vec, heading?: number): RouteNode {
  const onRoads = ROADS.filter((r) => inRect(r.rect, p));
  const ends = (onRoads.length > 0 ? onRoads.flatMap((r) => [r.edge.a, r.edge.b]) : NODES.map((n) => n.id)).map(nodeById);
  // A node already reached hands over to the one after it, even when that road has not quite begun.
  const reached = (n: RouteNode): boolean => n.id !== GOAL && dist(n, p) <= NODE_REACHED;
  const ahead = ends.flatMap((n) => (reached(n) ? [nextNode(n.id)].flatMap((id) => (id ? [nodeById(id)] : [])) : [n]));
  const behind = (n: RouteNode): boolean => heading !== undefined && Math.abs(angleDiff(yawTo(p, n), heading)) > BEHIND;
  const cost = (n: RouteNode): number => dist(n, p) + distanceLeft(n.id) + (behind(n) ? U_TURN_METERS : 0);
  return (ahead.length > 0 ? ahead : ends).reduce((a, b) => (cost(b) < cost(a) ? b : a));
}

/** What the sat-nav knows at a point on the map. Works anywhere: after a wrong turn it simply re-plans. */
export function navAt(p: Vec, heading?: number): NavFix {
  const target = targetFrom(p, heading);
  const remaining = dist(target, p) + distanceLeft(target.id);
  let from: Vec = p;
  let here = target;
  let travelled = dist(p, target);
  for (let hops = 0; hops < NODES.length; hops++) {
    const onward = nextNode(here.id);
    if (!onward) break;
    const after = nodeById(onward);
    const dir = turnBetween(yawTo(from, here), yawTo(here, after));
    const junction = degree(here.id) > 2;
    if (junction || dir !== 'S') return { remaining, target, next: { node: here.id, dir, dist: travelled, junction } };
    travelled += dist(here, after);
    from = here;
    here = after;
  }
  return { remaining, target, next: null };
}

/** The proper route as a line of points, for previews and the navigator's map. */
export function routeLine(): RouteNode[] {
  const line = [nodeById('start')];
  for (let id = nextNode('start'); id; id = nextNode(id)) line.push(nodeById(id));
  return line;
}

/** The point `fraction` (0..1) of the way along the proper route, and the heading of the road there. */
export function poseAlong(fraction: number): { x: number; z: number; heading: number } {
  const line = routeLine();
  let left = Math.min(1, Math.max(0, fraction)) * ROUTE_LENGTH;
  for (let i = 0; i < line.length - 1; i++) {
    const span = dist(line[i], line[i + 1]);
    if (left <= span || i === line.length - 2) {
      const k = Math.min(1, left / span);
      return { x: line[i].x + (line[i + 1].x - line[i].x) * k, z: line[i].z + (line[i + 1].z - line[i].z) * k, heading: yawTo(line[i], line[i + 1]) };
    }
    left -= span;
  }
  return { ...BAY };
}

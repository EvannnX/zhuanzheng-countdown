import { TRAIN } from '../shared/hazards.ts';
import { PLATFORM_DOOR_Z } from '../shared/subwayGeometry.ts';
import { OFFICE_STOP, STOPS, cycleOf, outService, platformVisit, visit } from '../shared/subwayLines.ts';
import type { Dir, ServiceId } from '../shared/subwayLines.ts';
import { PLATFORM_EDGE_Z, STREET_WELL, SUBWAY_STAIRS, TRAIN_DOOR_XS } from '../shared/world.ts';
import { patchPlayer } from '../server/sim/state.ts';
import type { GameState, Player } from '../server/sim/state.ts';
import { applyCommand, step } from '../server/sim/step.ts';

/** Helpers that take an intern through the subway the way a player does: on foot, by `move` commands. */
export const DT = 0.05;
const WALK_SPEED = 4;
const P = TRAIN.period;

export const put = (s: GameState, pid: string, patch: Partial<Player>): GameState => patchPlayer(s, pid, { movedAt: s.time, ...patch });

export function run(s: GameState, seconds: number): GameState {
  let state = s;
  for (let t = 0; t < seconds; t += DT) state = step(state, DT);
  return state;
}
export const runUntil = (s: GameState, time: number): GameState => run(s, Math.max(0, time - s.time));

/** Walk in a straight line, one tick at a time, until there or until the sim moves the player somewhere else. */
export function walk(s0: GameState, pid: string, to: { x: number; z: number }): GameState {
  let s = s0;
  const seq = s.players[pid].spawnSeq;
  for (let i = 0; i < 4000 && s.players[pid].spawnSeq === seq; i++) {
    const p = s.players[pid];
    const gap = Math.hypot(to.x - p.x, to.z - p.z);
    if (gap < 0.01) return s;
    const stride = Math.min(1, (WALK_SPEED * DT) / gap);
    s = step(applyCommand(s, pid, { t: 'move', x: p.x + (to.x - p.x) * stride, z: p.z + (to.z - p.z) * stride, yaw: p.yaw, air: false }), DT);
  }
  return s;
}

export const STAIRS_Z = (SUBWAY_STAIRS.z0 + SUBWAY_STAIRS.z1) / 2;
export const STREET_WELL_MOUTH = { x: (STREET_WELL.x0 + STREET_WELL.x1) / 2, z: STREET_WELL.z0 - 1 };
export const STREET_WELL_FLOOR = { x: STREET_WELL_MOUTH.x, z: STREET_WELL.z1 - 0.4 };
/** Standing back from platform door `door`, and right in its doorway. */
export const byDoor = (door: number): { x: number; z: number } => ({ x: TRAIN_DOOR_XS[door], z: PLATFORM_EDGE_Z - 2 });
export const inDoor = (door: number): { x: number; z: number } => ({ x: TRAIN_DOOR_XS[door], z: PLATFORM_EDGE_Z - 0.45 });
export const upStairs = { x: 199.4, z: STAIRS_Z };
export const DOOR_PLANE_Z = PLATFORM_DOOR_Z;

/** The first cycle at or after `from` in which a train of this kind stands at the platform. */
export function cycleWith(id: ServiceId, station: number, dir: Dir, from: number): number {
  for (let c = from; c < from + 64; c++) if (platformVisit(station, dir, c)?.service.id === id) return c;
  throw new Error(`no ${id} train ever comes to ${STOPS[station].name}`);
}

/** Wait on the platform (well back from the edge) for a train of this kind, then walk in through `door`. */
export function boardTrain(s0: GameState, pid: string, id: ServiceId, door = 1): GameState {
  const p = s0.players[pid];
  const waiting = walk(s0, pid, byDoor(door));
  const cycle = cycleWith(id, p.stop, p.lineDir, cycleOf(waiting.time) + 1);
  return walk(runUntil(waiting, cycle * P + TRAIN.arrive + 0.2), pid, inDoor(door));
}

/** Stay aboard until the doors are open at `station`, then walk out of the middle doorway. */
export function rideTo(s0: GameState, pid: string, station: number): GameState {
  let s = s0;
  const open = (state: GameState): boolean => {
    const p = state.players[pid];
    const here = visit(p.lineDir, p.trainRun, cycleOf(state.time));
    const local = state.time - cycleOf(state.time) * P;
    return here.station === station && here.stops && local >= TRAIN.arrive + 0.2 && local < TRAIN.open - 1.5;
  };
  for (let i = 0; i < 20000 && !open(s); i++) s = step(s, DT);
  const p = s.players[pid];
  return walk(walk(s, pid, { x: 409, z: p.z }), pid, { x: 409, z: 600.5 });
}

/** From the street to the sidewalk opposite the tower, by the book: local 7, off at the office stop, up the stairs. */
export function subwayToPlaza(s0: GameState, pid: string): GameState {
  let s = put(s0, pid, { stage: 'street', ...STREET_WELL_MOUTH, safeUntil: 1e9 });
  s = walk(s, pid, STREET_WELL_FLOOR);
  s = boardTrain(walk(s, pid, { x: 206.2, z: 602.5 }), pid, 'local');
  s = rideTo(s, pid, OFFICE_STOP);
  return walk(walk(s, pid, { x: 201.5, z: STAIRS_Z }), pid, upStairs);
}

export const isLocal = (run: number): boolean => outService(run).id === 'local';

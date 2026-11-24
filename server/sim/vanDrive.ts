import {
  CARGO_AFTER_FALL,
  CARGO_BUMP_SLIP,
  CARGO_CRASH_SLIP,
  CARGO_GRIP,
  CARGO_SETTLE_RATE,
  CARGO_SLIDE_RATE,
  VAN_AFK_SECONDS,
  VAN_BUMP_SPEED,
  VAN_CRASH_SECONDS,
  VAN_INPUT_STALE_SECONDS,
  VAN_PARK_SPEED,
  VAN_PARK_STILL_SECONDS,
  VAN_TOW_SECONDS,
  VAN_TURN_COMMIT_METERS,
} from '../../shared/constants.ts';
import { clamp, dist, inRect } from '../../shared/geometry.ts';
import { NO_INPUT, autoInput, crossingPassed, driveStep, inBay, lightAt, trafficHit } from '../../shared/vanPhysics.ts';
import type { VanInput, VanPose } from '../../shared/vanPhysics.ts';
import { BAY, ROADS, START_POSE, nodeById } from '../../shared/vanRoute.ts';
import type { Turn } from '../../shared/vanRoute.ts';

/** Boxes riding loose in the back. */
export interface Cargo {
  readonly total: number;
  /** 0: stacked, 1: one goes over. */
  readonly slip: number;
  readonly dropped: number;
  /** Shoves that caught a sliding stack, per passenger. */
  readonly saves: Readonly<Record<string, number>>;
  readonly pushedAt: Readonly<Record<string, number>>;
}

export interface NavCall {
  readonly node: string;
  readonly dir: Turn;
  readonly by: string;
  /** Whether that was the right way when it was called. */
  readonly good: boolean;
}

/** Everything about one shuttle trip once it has pulled away. */
export interface VanDrive {
  readonly pose: VanPose;
  readonly input: VanInput;
  /** Room clock of the last message from the driver, and of the last one that actually steered or used a pedal. */
  readonly heardAt: number;
  readonly activeAt: number;
  readonly tickedAt: number;
  readonly startedAt: number;
  readonly auto: boolean;
  readonly parkedAt: number | null;
  readonly stillSince: number | null;
  readonly stalledUntil: number;
  readonly crashSafeUntil: number;
  readonly toastAt: number;
  readonly bumps: number;
  readonly reds: readonly string[];
  /** Junctions left by the wrong road, and by the right one. */
  readonly wrong: readonly string[];
  readonly right: readonly string[];
  readonly call: NavCall | null;
  readonly cargo: Cargo;
  readonly honkedAt: Readonly<Record<string, number>>;
  readonly towed: boolean;
}

export type DriveEvent =
  | { readonly kind: 'bump' }
  | { readonly kind: 'crash' }
  | { readonly kind: 'red'; readonly crossing: string }
  | { readonly kind: 'wrong'; readonly junction: string }
  | { readonly kind: 'right'; readonly junction: string }
  | { readonly kind: 'spill' }
  | { readonly kind: 'autoOn' }
  | { readonly kind: 'towed' }
  | { readonly kind: 'parked' };

export const freshDrive = (time: number, crates: number): VanDrive => ({
  pose: { ...START_POSE, speed: 0, steer: 0 },
  input: NO_INPUT,
  heardAt: time,
  activeAt: time,
  tickedAt: time,
  startedAt: time,
  auto: false,
  parkedAt: null,
  stillSince: null,
  stalledUntil: 0,
  crashSafeUntil: 0,
  toastAt: 0,
  bumps: 0,
  reds: [],
  wrong: [],
  right: [],
  call: null,
  cargo: { total: crates, slip: 0, dropped: 0, saves: {}, pushedAt: {} },
  honkedAt: {},
  towed: false,
});

/** The driver's wheel and pedals arrived. Any real input takes the van back from the autopilot. */
export function steerDrive(d: VanDrive, input: VanInput, time: number): VanDrive {
  const active = input.steer !== 0 || input.gas !== 0;
  return { ...d, input, heardAt: time, activeAt: active ? time : d.activeAt, auto: active ? false : d.auto };
}

const MAX_TICK = 0.25;
const CRASH_SAFE_SECONDS = 5;

interface Step {
  readonly drive: VanDrive;
  readonly events: readonly DriveEvent[];
}

const add = (step: Step, patch: Partial<VanDrive>, ...events: DriveEvent[]): Step => ({ drive: { ...step.drive, ...patch }, events: [...step.events, ...events] });

/** Who is driving this tick: the driver, nobody (stale wheel), or the sat-nav. */
function pickInput(step: Step, time: number): { step: Step; input: VanInput } {
  const d = step.drive;
  const idle = time - d.activeAt >= VAN_AFK_SECONDS;
  const next = idle && !d.auto ? add(step, { auto: true }, { kind: 'autoOn' }) : step;
  if (next.drive.auto) return { step: next, input: autoInput(d.pose, time - d.startedAt) };
  return { step: next, input: time - d.heardAt > VAN_INPUT_STALE_SECONDS ? NO_INPUT : d.input };
}

/** Turns taken since the last step: a road only counts once the van is well clear of the junction it left. */
function turnsTaken(d: VanDrive): { patch: Partial<VanDrive>; events: DriveEvent[] } {
  const committed = (junction: string): boolean => dist(nodeById(junction), d.pose) > VAN_TURN_COMMIT_METERS;
  const on = ROADS.filter((r) => inRect(r.rect, d.pose)).map((r) => r.edge);
  const wrong = on.flatMap((e) => (e.wrongFrom && !d.wrong.includes(e.wrongFrom) && !d.right.includes(e.wrongFrom) && committed(e.wrongFrom) ? [e.wrongFrom] : []));
  const right = on.flatMap((e) => (e.rightFrom && !d.right.includes(e.rightFrom) && committed(e.rightFrom) ? [e.rightFrom] : []));
  const events: DriveEvent[] = [...wrong.map((junction) => ({ kind: 'wrong' as const, junction })), ...right.map((junction) => ({ kind: 'right' as const, junction }))];
  return { patch: { wrong: [...d.wrong, ...wrong], right: [...d.right, ...right] }, events };
}

/** The boxes slide in hard corners and jump at every knock; a full slide sends one over. */
function slideCargo(cargo: Cargo, lateral: number, knock: number, dt: number, loose: boolean): { cargo: Cargo; spilled: boolean } {
  if (!loose || cargo.dropped >= cargo.total) return { cargo: { ...cargo, slip: 0 }, spilled: false };
  const push = Math.max(0, lateral - CARGO_GRIP) * CARGO_SLIDE_RATE - (lateral < CARGO_GRIP ? CARGO_SETTLE_RATE : 0);
  const slip = clamp(cargo.slip + push * dt + knock, 0, 1);
  if (slip < 1) return { cargo: { ...cargo, slip }, spilled: false };
  return { cargo: { ...cargo, slip: CARGO_AFTER_FALL, dropped: cargo.dropped + 1 }, spilled: true };
}

function moved(step: Step, input: VanInput, time: number, dt: number, loose: boolean): Step {
  const d = step.drive;
  const since = time - d.startedAt;
  const result = driveStep(d.pose, input, dt);
  const bumped = result.scrape >= VAN_BUMP_SPEED;
  const crashed = time >= d.crashSafeUntil && trafficHit(result.pose, since) !== null;
  const crossing = crossingPassed(d.pose, result.pose);
  const ranRed = crossing !== undefined && lightAt(crossing, since) === 'red' && !d.reds.includes(crossing.id);
  const knock = (bumped ? CARGO_BUMP_SLIP : 0) + (crashed ? CARGO_CRASH_SLIP : 0);
  const { cargo, spilled } = slideCargo(d.cargo, result.lateral, knock, dt, loose);
  const pose = crashed ? { ...result.pose, speed: 0 } : result.pose;
  const patch: Partial<VanDrive> = {
    pose,
    cargo,
    bumps: d.bumps + (bumped ? 1 : 0) + (crashed ? 1 : 0),
    reds: ranRed && crossing ? [...d.reds, crossing.id] : d.reds,
    ...(crashed ? { stalledUntil: time + VAN_CRASH_SECONDS, crashSafeUntil: time + VAN_CRASH_SECONDS + CRASH_SAFE_SECONDS } : {}),
  };
  const events: DriveEvent[] = [
    ...(bumped ? [{ kind: 'bump' as const }] : []),
    ...(crashed ? [{ kind: 'crash' as const }] : []),
    ...(ranRed && crossing ? [{ kind: 'red' as const, crossing: crossing.id }] : []),
    ...(spilled ? [{ kind: 'spill' as const }] : []),
  ];
  const after = add(step, patch, ...events);
  const turns = turnsTaken(after.drive);
  return add(after, turns.patch, ...turns.events);
}

function settled(step: Step, time: number): Step {
  const d = step.drive;
  if (!inBay(d.pose) || Math.abs(d.pose.speed) > VAN_PARK_SPEED) return add(step, { stillSince: null });
  const stillSince = d.stillSince ?? time;
  if (time - stillSince < VAN_PARK_STILL_SECONDS) return add(step, { stillSince });
  return add(step, { stillSince, parkedAt: time, pose: { ...d.pose, speed: 0 }, input: NO_INPUT }, { kind: 'parked' });
}

/**
 * Advance one trip to `time`. Pure: what happened on the way comes back as
 * events for the caller to turn into toasts, fines and rewards.
 * `loose` says whether there is anybody in the back to let the cargo slide.
 */
export function advanceDrive(d0: VanDrive, time: number, loose: boolean): Step {
  const dt = clamp(time - d0.tickedAt, 0, MAX_TICK);
  const start: Step = { drive: { ...d0, tickedAt: time }, events: [] };
  if (d0.parkedAt !== null || dt <= 0) return start;
  if (time - d0.startedAt >= VAN_TOW_SECONDS) {
    return add(start, { pose: { x: BAY.x, z: BAY.z, heading: BAY.heading, speed: 0, steer: 0 }, parkedAt: time, towed: true, input: NO_INPUT }, { kind: 'towed' }, { kind: 'parked' });
  }
  if (time < d0.stalledUntil) return add(start, { pose: { ...d0.pose, speed: 0 } });
  const { step, input } = pickInput(start, time);
  return settled(moved(step, input, time, dt, loose), time);
}

/**
 * The last steering input of the shuttle's driver. The driving minigame writes
 * it and the view through the windscreen reads it, so a turn of the wheel swings
 * the street; this is the one deliberately mutable cell shared between the two.
 */
export type SteerDir = -1 | 0 | 1;

export interface Steer {
  readonly dir: SteerDir;
  /** Seconds on the caller's clock. */
  readonly at: number;
}

export const STEER_SECONDS = 1.1;
const IDLE: Steer = { dir: 0, at: Number.NEGATIVE_INFINITY };

/** How far through a swing we are: 0 at rest, ±1 at full lock, signed by direction (right is positive). */
export function steerSwing(steer: Steer, now: number): number {
  const u = (now - steer.at) / STEER_SECONDS;
  if (steer.dir === 0 || u <= 0 || u >= 1) return 0;
  return steer.dir * Math.sin(Math.PI * u) ** 2;
}

const clock = (): number => performance.now() / 1000;
let latest: Steer = IDLE;

export function noteSteer(dir: SteerDir, now = clock()): void {
  latest = { dir, at: now };
}

export const currentSwing = (now = clock()): number => steerSwing(latest, now);

import { describe, expect, test } from 'vitest';
import { driveStep } from '../shared/vanPhysics.ts';
import type { VanInput, VanPose } from '../shared/vanPhysics.ts';
import { carriedForward, followFrame, predictFrame } from '../shared/vanPredict.ts';

const EAST = Math.PI / 2;
const START: VanPose = { x: -60, z: 523.4, heading: EAST, speed: 0, steer: 0 };
const SERVER_DT = 0.05;
const SNAPSHOT_EVERY = 0.1;
/** Round trip between pressing a key and seeing the server's answer. */
const LATENCY = 0.1;

/** What the driver does over a trip: pull away, weave a little, lift off. */
const inputAt = (t: number): VanInput => ({ gas: t < 6 ? 1 : 0, steer: t > 2 && t < 2.6 ? 0.5 : t > 3.2 && t < 3.8 ? -0.5 : 0 });

function drive(dt: number, seconds: number): VanPose {
  let p = START;
  for (let t = 0; t < seconds - 1e-9; t += dt) p = driveStep(p, inputAt(t), dt).pose;
  return p;
}

/**
 * A whole client: the true van steps at the server's rate on inputs that
 * arrive late, snapshots of it arrive later still, and the screen redraws at
 * `fps`. Returns how far the shown van moved in every frame, and how far it
 * was from the true van.
 */
function play(fps: number, seconds: number, driver: boolean): { steps: number[]; errors: number[]; shown: VanPose } {
  const dt = 1 / fps;
  const history: { t: number; pose: VanPose }[] = [{ t: 0, pose: START }];
  let truth = START;
  let truthTime = 0;
  let shown = START;
  const steps: number[] = [];
  const errors: number[] = [];
  for (let t = dt; t <= seconds; t += dt) {
    while (truthTime + SERVER_DT <= t) {
      truth = driveStep(truth, inputAt(truthTime - LATENCY / 2), SERVER_DT).pose;
      truthTime += SERVER_DT;
      if (Math.round(truthTime / SERVER_DT) % Math.round(SNAPSHOT_EVERY / SERVER_DT) === 0) history.push({ t: truthTime, pose: truth });
    }
    const seen = history.filter((h) => h.t <= t - LATENCY / 2).at(-1) ?? history[0];
    const age = t - LATENCY / 2 - seen.t;
    const before = shown;
    shown = driver ? predictFrame(shown, seen.pose, age, inputAt(t), dt) : followFrame(shown, seen.pose, age, dt);
    steps.push(Math.hypot(shown.x - before.x, shown.z - before.z) / dt);
    errors.push(Math.hypot(shown.x - truth.x, shown.z - truth.z));
  }
  return { steps, errors, shown };
}

/** The biggest change in on-screen speed between two consecutive frames, m/s. */
const jerk = (steps: readonly number[]): number => Math.max(...steps.slice(1).map((v, i) => Math.abs(v - steps[i])));

describe('the driving model at different frame rates', () => {
  test('the same inputs take the van to the same place at 20 and at 60 steps a second', () => {
    const slow = drive(1 / 20, 8);
    const fast = drive(1 / 60, 8);
    expect(Math.hypot(slow.x - fast.x, slow.z - fast.z)).toBeLessThan(1.5);
    expect(Math.abs(slow.heading - fast.heading)).toBeLessThan(0.05);
    expect(Math.abs(slow.speed - fast.speed)).toBeLessThan(0.3);
  });

  test('let go of the wheel and the van straightens itself along the road', () => {
    let p: VanPose = { ...START, speed: 8, heading: EAST + 0.2 };
    for (let t = 0; t < 2; t += 1 / 60) p = driveStep(p, { steer: 0, gas: 0.5 }, 1 / 60).pose;
    expect(Math.abs(p.heading - EAST)).toBeLessThan(0.02);
  });

  test('a glancing touch of the kerb turns the van along the road and costs little speed', () => {
    let p: VanPose = { x: 0, z: 524.9, heading: EAST - 0.25, speed: 10, steer: 0 };
    let worst = 0;
    for (let t = 0; t < 1.5; t += 0.05) {
      const out = driveStep(p, { steer: 0, gas: 1 }, 0.05);
      worst = Math.max(worst, out.scrape);
      p = out.pose;
    }
    expect(p.speed).toBeGreaterThan(7);
    expect(Math.abs(p.heading - EAST)).toBeLessThan(0.1);
    expect(worst).toBeLessThan(4);
  });

  test('a hard turn at speed takes speed off by itself', () => {
    let p: VanPose = { ...START, x: 0, z: 520, speed: 13 };
    for (let t = 0; t < 0.6; t += 0.05) p = driveStep(p, { steer: 1, gas: 1 }, 0.05).pose;
    expect(p.speed).toBeLessThan(11);
  });
});

describe.each([60, 20])('what the screen shows at %i frames a second', (fps) => {
  test('the driver sees the van move every single frame, with no stutter between snapshots', () => {
    const { steps, errors } = play(fps, 8, true);
    const cruising = steps.slice(Math.round(fps * 3.9));
    expect(Math.min(...cruising)).toBeGreaterThan(8);
    expect(jerk(steps)).toBeLessThan(fps === 60 ? 0.6 : 1.6);
    expect(Math.max(...errors)).toBeLessThan(2.5);
  });

  test('the driver feels the throttle at once, not a snapshot later', () => {
    const { steps } = play(fps, 0.2, true);
    expect(steps[0]).toBeGreaterThan(0);
  });

  test('passengers see it move smoothly too, carried forward between snapshots', () => {
    const { steps, errors } = play(fps, 8, false);
    expect(jerk(steps.slice(fps))).toBeLessThan(fps === 60 ? 0.8 : 2.2);
    expect(Math.max(...errors)).toBeLessThan(2.5);
  });

  test('once the van has stopped, what is shown settles on where it really is', () => {
    const settled = play(fps, 16, true);
    expect(settled.errors.at(-1)).toBeLessThan(0.15);
    expect(Math.abs(settled.shown.speed)).toBeLessThan(0.2);
  });
});

describe('carrying the server forward', () => {
  test('a moving van is carried along its heading, a parked one stays put, and never by more than a moment', () => {
    const moving: VanPose = { x: 0, z: 0, heading: EAST, speed: 10, steer: 0 };
    expect(carriedForward(moving, 0.1).x).toBeCloseTo(1, 5);
    expect(carriedForward({ ...moving, speed: 0 }, 0.1).x).toBe(0);
    expect(carriedForward(moving, 5).x).toBeLessThan(3.5);
  });
});

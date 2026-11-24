import { angleDiff } from './geometry.ts';
import { driveStep, yawRate } from './vanPhysics.ts';
import type { VanInput, VanPose } from './vanPhysics.ts';

/**
 * Showing the shuttle at display frame rate when its state only arrives ten
 * times a second. The driver's screen runs the very same physics on their own
 * inputs and leans gently towards what the server says; everybody else is shown
 * the server's van carried forward by its own speed since the last word of it.
 */
const MAX_EXTRAPOLATION = 0.3;
/** How hard the driver's own prediction is pulled towards the server, per second. */
const RECONCILE = 2.5;
/** Riders' view chases the carried-forward server state at this rate. */
const CHASE = 14;
/** Further off than this is not drift but an event (a crash, a tow): jump. */
const SNAP_METERS = 9;

/** The server's pose, `age` seconds on: same speed, same wheel. */
export function carriedForward(pose: VanPose, age: number): VanPose {
  const t = Math.min(MAX_EXTRAPOLATION, Math.max(0, age));
  const heading = pose.heading - yawRate(pose.speed, pose.steer) * t;
  return { ...pose, heading, x: pose.x + Math.sin(heading) * pose.speed * t, z: pose.z + Math.cos(heading) * pose.speed * t };
}

function pulled(shown: VanPose, target: VanPose, share: number): VanPose {
  if (Math.hypot(target.x - shown.x, target.z - shown.z) > SNAP_METERS) return target;
  return {
    x: shown.x + (target.x - shown.x) * share,
    z: shown.z + (target.z - shown.z) * share,
    heading: shown.heading + angleDiff(target.heading, shown.heading) * share,
    speed: shown.speed + (target.speed - shown.speed) * share,
    steer: shown.steer + (target.steer - shown.steer) * share,
  };
}

/** One frame of a rider's view: chase where the server's van must be by now. */
export function followFrame(shown: VanPose, server: VanPose, age: number, dt: number): VanPose {
  return pulled(shown, carriedForward(server, age), 1 - Math.exp(-CHASE * dt));
}

/**
 * One frame of the driver's view: drive the shown van with the driver's own
 * wheel and pedals right now, then lean a little towards the server so the two
 * never drift apart.
 */
export function predictFrame(shown: VanPose, server: VanPose, age: number, input: VanInput, dt: number): VanPose {
  const driven = driveStep(shown, input, dt).pose;
  const corrected = pulled(driven, carriedForward(server, age), 1 - Math.exp(-RECONCILE * dt));
  // The wheel is the driver's own hand: it is never pulled about by the network.
  return { ...corrected, steer: driven.steer };
}

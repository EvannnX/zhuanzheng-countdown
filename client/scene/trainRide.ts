import * as THREE from 'three';
import { TRAIN } from '../../shared/hazards.ts';
import { CAR_SHIFT, CAR_STEP } from '../../shared/subwayGeometry.ts';
import type { Ride } from '../../shared/subwayLines.ts';
import { tr } from '../i18n.ts';
import { stopLabel } from '../subwayText.ts';
import { box, glass, group, shiny } from './kit.ts';
import { drawText, liveSign } from './liveSign.ts';
import type { LiveSign } from './liveSign.ts';
import { CAR_DISPLAY, CAR_DOORS } from './rooms/train.ts';

/** Seconds the leaves take to slide, inside the window in which the doors count as open (the platform's view agrees). */
const DOOR_SECONDS = 0.7;
const DOOR_SLIDE = CAR_DOORS.leaf - 0.05;
const DISPLAY_GAP = 0.035;

export interface TrainRide {
  readonly root: THREE.Group;
  /** Call every frame; `ride` is the timetable's word on the train being ridden, or null when not aboard. */
  update(ride: Ride | null): void;
}

/**
 * Where to put the real station model so that it is what stands outside the car:
 * the very platform you will step onto, door for door, sliding by as the train moves.
 * (The car floor is a step above the platform, as it is for the train seen from outside.)
 */
export const stationOutside = (ride: Ride): { x: number; y: number; z: number } => ({ x: CAR_SHIFT.x - ride.offset, y: -CAR_STEP, z: CAR_SHIFT.z });

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
const smooth = (v: number): number => v * v * (3 - 2 * v);

interface Leaf {
  readonly mesh: THREE.Group;
  readonly home: number;
  readonly side: number;
}

/** The platform-side doors: each leaf slides away from the middle of its doorway, outside the car wall. */
function doorLeaves(): Leaf[] {
  const z = CAR_DOORS.wallZ - 0.07;
  return CAR_DOORS.xs.flatMap((x) =>
    [-1, 1].map((side): Leaf => {
      const home = x + (side * CAR_DOORS.leaf) / 2;
      const mesh = group(home, 0, z, box(CAR_DOORS.leaf, CAR_DOORS.height, 0.04, shiny('#aeb4ba'), 0, CAR_DOORS.height / 2, 0), box(0.36, 0.7, 0.05, glass('#9fb4c4', 0.35), 0, 1.4, 0), box(0.03, CAR_DOORS.height, 0.05, '#1f2937', (-side * CAR_DOORS.leaf) / 2, CAR_DOORS.height / 2, 0));
      return { mesh, home, side };
    }),
  );
}

/** 0 shut … 1 open, from how long the doors have been open and how soon they shut. */
function doorOpenness(ride: Ride): number {
  if (!ride.doorsOpen) return 0;
  const sinceOpen = TRAIN.open - TRAIN.arrive - ride.closesIn;
  return smooth(clamp01(Math.min(sinceOpen, ride.closesIn) / DOOR_SECONDS));
}

const displayText = (ride: Ride): string => `${tr(ride.doorsOpen ? '本站' : '下一站')}  ${stopLabel(ride.nextStop)}`;

/** The next-stop display across the middle of the car, one face towards each end. */
function carDisplay(sign: LiveSign): THREE.Mesh[] {
  return [-1, 1].map((side) => {
    const face = sign.plane();
    face.position.set(CAR_DISPLAY.x + side * DISPLAY_GAP, CAR_DISPLAY.y, CAR_DISPLAY.z);
    face.rotation.y = (side * Math.PI) / 2;
    return face;
  });
}

/**
 * The moving parts of the car interior: its doors and its next-stop display.
 * What is seen through the doors and windows is not drawn here at all: it is
 * the real station and tunnel, placed by `stationOutside`.
 */
export function makeTrainRide(): TrainRide {
  const display = liveSign(CAR_DISPLAY.w, CAR_DISPLAY.h);
  const leaves = doorLeaves();
  const root = group(0, 0, 0, ...leaves.map((l) => l.mesh), ...carDisplay(display));
  root.visible = false;
  return {
    root,
    update(ride) {
      root.visible = ride !== null;
      if (!ride) return;
      const open = doorOpenness(ride);
      for (const leaf of leaves) leaf.mesh.position.x = leaf.home + leaf.side * open * DOOR_SLIDE;
      display.show(displayText(ride), drawText(displayText(ride), { bg: '#050505', fg: '#fb923c' }));
    },
  };
}

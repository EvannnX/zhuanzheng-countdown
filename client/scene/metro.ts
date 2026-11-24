import * as THREE from 'three';
import { FAR_TRAIN_PHASE, TRAIN, trainAt } from '../../shared/hazards.ts';
import { HOME_STOP, destinationOf, platformAt } from '../../shared/subwayLines.ts';
import type { PlatformState, Visit } from '../../shared/subwayLines.ts';
import { TRAIN_DOOR_XS } from '../../shared/world.ts';
import { tr } from '../i18n.ts';
import { stopLabel, trainKind } from '../subwayText.ts';
import { drawText, liveSign } from './liveSign.ts';
import type { PlatformView } from './stationSigns.ts';
import { fuse } from './fuse.ts';
import { box, group } from './kit.ts';
import { CAR, DOOR, SIDE_SIGN, cabParts, carShellParts, leafParts, riderParts, riderSetCount } from './metroCar.ts';
import { FAR_TRACK } from './rooms/subwayFar.ts';
import { TRACK_Z, TUNNEL } from './rooms/tunnel.ts';

const CAR_INDICES = [-2, -1, 0, 1, 2];
/** The middle door is the middle of the train; cars are one door spacing long so every door sits mid-car. */
const TRAIN_X = TRAIN_DOOR_XS[Math.floor(TRAIN_DOOR_XS.length / 2)];
const CAR_PITCH = TRAIN_DOOR_XS[1] - TRAIN_DOOR_XS[0];
/** Seconds the leaves take to slide, inside the window in which the doors count as open. */
const DOOR_SECONDS = 0.7;
/** Speed at which the train enters and leaves the stretch covered by `trainAt` (it brakes from / accelerates to this). */
const ENTRY_SPEED = (2 * TRAIN.travel) / TRAIN.arrive;
const EXIT_SPEED = (2 * TRAIN.travel) / (TRAIN.leave - TRAIN.open);

/** Seconds of warning: headlights grow in the dark end of the tunnel before the train bursts out of it. */
const GLOW_SECONDS = 3;
const GLOW_FAR_SCALE = 0.25;
const HALF_TRAIN = (CAR_INDICES.length * CAR_PITCH) / 2;

interface Leaf {
  readonly mesh: THREE.Group;
  readonly home: number;
  readonly side: number;
}

interface Car {
  readonly root: THREE.Group;
  readonly x: number;
  readonly leaves: readonly Leaf[];
  /** Only cars that stop at a platform door open up. */
  readonly opens: boolean;
}

export interface Metro {
  readonly root: THREE.Group;
  /** `platform` says which station's trains to draw: they all share this one track. */
  update(t: number, platform: PlatformView): void;
}

/** A train that does not stop rolls through at this speed, alongside at this moment of the cycle. */
const PASS_SPEED = 26;
const PASS_AT = (TRAIN.arrive + TRAIN.open) / 2;


const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
const smooth = (v: number): number => v * v * (3 - 2 * v);

/**
 * Where the far-track train is drawn. While `trainAt` says it is around, that is the
 * truth; between trains it keeps rolling at its entry / exit speed so that it
 * comes out of, and disappears into, the dark end of the tunnel instead of popping.
 */
function drawnOffset(t: number): number {
  const state = trainAt(t);
  if (state.visible) return state.offset;
  const local = t - state.cycle * TRAIN.period;
  const sinceLeft = local - TRAIN.leave;
  const untilNext = TRAIN.period - local;
  return sinceLeft < untilNext ? TRAIN.travel + EXIT_SPEED * sinceLeft : -TRAIN.travel - ENTRY_SPEED * untilNext;
}

/** 0 closed … 1 open; the leaves only move while the doors are officially open. */
function doorOpenness(t: number): number {
  const state = trainAt(t);
  if (!state.doorsOpen) return 0;
  const local = t - state.cycle * TRAIN.period;
  return smooth(clamp01(Math.min(local - TRAIN.arrive, TRAIN.open - local) / DOOR_SECONDS));
}

interface Drawn {
  readonly train: Visit;
  readonly offset: number;
  readonly open: number;
}

/**
 * The train to draw at a platform and where: this cycle's while it is pulling in, standing or
 * just gone; otherwise the next cycle's on its way in. Cycles without a train draw nothing,
 * and a train that does not stop here rolls straight through.
 */
function drawnTrain(p: PlatformState, t: number): Drawn | null {
  const { here, next, local } = p;
  if (here && !here.stops) {
    const offset = PASS_SPEED * (local - PASS_AT);
    if (offset < TRAIN.travel * 2 || !next?.stops) return { train: here, offset, open: 0 };
  }
  const state = trainAt(t);
  if (here?.stops && state.visible) return { train: here, offset: state.offset, open: doorOpenness(t) };
  const sinceLeft = local - TRAIN.leave;
  const untilNext = TRAIN.period - local;
  const leaving = here?.stops ? { train: here, offset: TRAIN.travel + EXIT_SPEED * sinceLeft, open: 0 } : null;
  const coming = next?.stops ? { train: next, offset: -TRAIN.travel - ENTRY_SPEED * untilNext, open: 0 } : null;
  if (leaving && coming) return sinceLeft < untilNext ? leaving : coming;
  return local >= TRAIN.leave ? (leaving ?? coming) : null;
}

/** What the display over the doors says: line, kind and where it ends up, or that it is not stopping. */
function destText(train: Visit): string {
  if (!train.stops) return tr('不停本站');
  const to = train.dir === 'back' ? HOME_STOP : destinationOf(train);
  return `${train.service.line}  ${trainKind(train)}  ${stopLabel(to)}`;
}

/**
 * A pair of lamps hanging in the darkness at a tunnel end: the train's lights while it is still (or already)
 * beyond the modelled stretch. `nearness` runs from 0 (far, faint, small) to 1 (about to appear).
 */
function distantLamps(x: number, color: string): { root: THREE.Group; show(nearness: number): void } {
  const material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0 });
  const root = group(x, 1.3, 0, ...[-0.9, 0.9].map((z) => box(0.02, 0.14, 0.26, material, 0, -0.5, z)));
  root.visible = false;
  return {
    root,
    show(nearness) {
      root.visible = nearness > 0 && nearness < 1;
      material.opacity = nearness;
      root.scale.setScalar(GLOW_FAR_SCALE + (1 - GLOW_FAR_SCALE) * nearness);
    },
  };
}

function rearCab(): THREE.Group {
  const cab = fuse(cabParts(false), -CAR.body / 2);
  cab.rotation.y = Math.PI;
  return cab;
}

function buildCars(sign?: () => THREE.Mesh): Car[] {
  const shell = fuse(carShellParts());
  const leafPair = [-1, 1].map((side) => fuse(leafParts(-side)));
  const riders = Array.from({ length: riderSetCount }, (_, i) => fuse(riderParts(i)));
  const last = CAR_INDICES.length - 1;
  return CAR_INDICES.map((index, n) => {
    const leaves = [-1, 1].map((side, k): Leaf => {
      const home = side * (DOOR.leaf / 2);
      const mesh = leafPair[k].clone();
      mesh.position.set(home, CAR.floor, -(CAR.halfWidth - DOOR.inset));
      return { mesh, home, side };
    });
    const cabs = [...(n === last ? [fuse(cabParts(true), CAR.body / 2)] : []), ...(n === 0 ? [rearCab()] : [])];
    const x = index * CAR_PITCH;
    const dest = sign ? [sign()] : [];
    for (const face of dest) {
      face.position.set(SIDE_SIGN.x, SIDE_SIGN.y, SIDE_SIGN.z);
      face.rotation.y = Math.PI;
    }
    const root = group(x, 0, 0, shell.clone(), riders[n % riders.length].clone(), ...leaves.map((l) => l.mesh), ...cabs, ...dest);
    const opens = TRAIN_DOOR_XS.some((doorX) => Math.abs(doorX - (TRAIN_X + x)) < 0.01);
    return { root, x, leaves, opens };
  });
}

/** A car may poke this far past the station end: the black tunnel mouth hides the rest. */
const FAR_OVERHANG = CAR.body / 2;

/**
 * The train on the opposite track: the same cars turned round, running the
 * other way and opening onto the far platform. Scenery only, nobody boards it.
 */
function makeFarTrain(): { root: THREE.Group; update(t: number): void } {
  const cars = buildCars();
  const train = group(TRAIN_X, 0, FAR_TRACK.z, ...cars.map((c) => c.root));
  train.rotation.y = Math.PI;
  return {
    root: train,
    update(t) {
      const time = t + FAR_TRAIN_PHASE;
      const x = TRAIN_X - drawnOffset(time);
      const open = doorOpenness(time) * DOOR.slide;
      train.position.x = x;
      for (const car of cars) {
        // The train is turned round, so its cars sit at mirrored offsets.
        const carX = x - car.x;
        car.root.visible = carX > FAR_TRACK.x0 - FAR_OVERHANG && carX < FAR_TRACK.x1 + FAR_OVERHANG;
        if (car.opens) for (const leaf of car.leaves) leaf.mesh.position.x = leaf.home + leaf.side * open;
      }
      train.visible = cars.some((car) => car.root.visible);
    },
  };
}

/** The platform train: hollow cars you can see into, drawn only while inside the modelled tunnel. */
export function makeMetro(): Metro {
  const far = makeFarTrain();
  const dest = liveSign(SIDE_SIGN.w, SIDE_SIGN.h);
  const cars = buildCars(() => dest.plane());
  const train = group(TRAIN_X, 0, 0, ...cars.map((c) => c.root));
  const coming = distantLamps(TUNNEL.x0 + 0.3, '#fff7d6');
  const going = distantLamps(TUNNEL.x1 - 0.3, '#ef4444');
  const margin = CAR.body / 2 + 0.2;
  const placeCars = (x: number, open: number): void => {
    for (const car of cars) {
      car.root.visible = x + car.x > TUNNEL.x0 + margin && x + car.x < TUNNEL.x1 - margin;
      if (!car.opens) continue;
      for (const leaf of car.leaves) leaf.mesh.position.x = leaf.home + leaf.side * open;
    }
  };
  return {
    root: group(0, 0, 0, group(0, 0, TRACK_Z, train, coming.root, going.root), far.root),
    update(t, platform) {
      far.update(t);
      const drawn = drawnTrain(platformAt(platform.stop, platform.dir, t), t);
      train.visible = drawn !== null;
      coming.show(0);
      going.show(0);
      if (!drawn) return;
      const x = TRAIN_X + drawn.offset;
      train.position.x = x;
      placeCars(x, drawn.open * DOOR.slide);
      train.visible = cars.some((car) => car.root.visible);
      dest.show(destText(drawn.train), drawText(destText(drawn.train), { bg: '#050505', fg: '#fb923c' }));
      coming.show(1 - (TUNNEL.x0 - (x + HALF_TRAIN)) / (ENTRY_SPEED * GLOW_SECONDS));
      going.show(1 - (x - HALF_TRAIN - TUNNEL.x1) / (EXIT_SPEED * GLOW_SECONDS));
    },
  };
}

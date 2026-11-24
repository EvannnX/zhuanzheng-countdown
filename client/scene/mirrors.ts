import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import type { Rect, Vec } from '../../shared/geometry.ts';
import { dist, segmentHitsRect } from '../../shared/geometry.ts';
import { PROPS, SIGHT_BLOCKERS, nearestArea, propRect } from '../../shared/world.ts';

const TEXTURE_WIDTH = 768;
/** Mirrors seen from across the room get by with a quarter of the pixels. */
const FAR_TEXTURE_WIDTH = 384;
const NEAR_METERS = 4.5;
/** Beyond this a wash-stand mirror is a few pixels wide: not worth a second render of the scene. */
const VIEW_METERS = 14;
/** How far in front of the glass plane the eye must be to see anything in it. */
const MIN_FRONT = 0.05;
/** Points across the glass that are tested for a clear line from the eye (share of the half-width). */
const SIGHT_SAMPLES = [0, -0.9, 0.9];
const TINT = '#e3f0f4';
/** Stand the glass a hair in front of the painted panel it replaces. */
const PROUD = 0.004;

export interface MirrorSpec {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly w: number;
  readonly h: number;
  /** +1 looks towards +x, -1 towards -x. */
  readonly facing: 1 | -1;
}

const SPECS: readonly MirrorSpec[] = [
  { x: 18.154, y: 1.7, z: 20.5, w: 2.22, h: 1.02, facing: 1 },
  { x: 25.846, y: 1.7, z: 20.5, w: 2.22, h: 1.02, facing: -1 },
  { x: 15.785, y: 1.6, z: 602, w: 1, h: 0.6, facing: -1 },
  { x: 15.785, y: 1.6, z: 605, w: 1, h: 0.6, facing: -1 },
];

/** Full-height things a mirror cannot be seen through: walls, the flat's partitions, toilet stalls. */
const OPAQUE_KINDS: readonly string[] = ['homeWall', 'partition'];
const OPAQUE: readonly Rect[] = [...SIGHT_BLOCKERS, ...PROPS.filter((p) => OPAQUE_KINDS.includes(p.kind)).map(propRect)];

/**
 * Whether an eye at `viewer` can see any of the glass: same place, in front of
 * it, close enough, and at least one point of it not hidden behind a wall.
 */
export function mirrorInView(spec: MirrorSpec, viewer: Vec, blockers: readonly Rect[] = OPAQUE): boolean {
  if ((viewer.x - spec.x) * spec.facing < MIN_FRONT || dist(viewer, spec) > VIEW_METERS) return false;
  if (nearestArea(viewer) !== nearestArea(spec)) return false;
  // The glass hangs a hand's width off its wall, so aim just in front of it.
  const face = spec.x + spec.facing * MIN_FRONT;
  return SIGHT_SAMPLES.some((k) => {
    const point = { x: face, z: spec.z + (k * spec.w) / 2 };
    return blockers.every((r) => !segmentHitsRect(viewer, point, r));
  });
}

export const MIRROR_SPECS = SPECS;

export interface Mirrors {
  readonly root: THREE.Group;
  /** Switch on every mirror the eye at `viewer` can see; far ones render at a lower resolution. */
  update(viewer: Vec): void;
}

/**
 * Real reflections for the restroom and wash-stand mirrors. `reveal` is called
 * around each reflection pass so the caller can show the player's own body
 * (and hide the first-person hands) for the mirror's eyes only.
 */
export function makeMirrors(reveal: (inMirror: boolean) => void): Mirrors {
  const mirrors = SPECS.map((spec) => {
    const glass = new Reflector(new THREE.PlaneGeometry(spec.w, spec.h), { textureWidth: TEXTURE_WIDTH, textureHeight: Math.round((TEXTURE_WIDTH * spec.h) / spec.w), color: TINT, clipBias: 0.003 });
    glass.position.set(spec.x + spec.facing * PROUD, spec.y, spec.z);
    glass.rotation.y = (spec.facing * Math.PI) / 2;
    glass.visible = false;
    const render = glass.onBeforeRender;
    glass.onBeforeRender = (...args) => {
      reveal(true);
      render.apply(glass, args);
      reveal(false);
    };
    return { spec, glass, width: TEXTURE_WIDTH };
  });
  const resize = (m: (typeof mirrors)[number], width: number): void => {
    if (m.width === width) return;
    m.width = width;
    m.glass.getRenderTarget().setSize(width, Math.round((width * m.spec.h) / m.spec.w));
  };
  return {
    root: new THREE.Group().add(...mirrors.map((m) => m.glass)),
    update(viewer) {
      for (const m of mirrors) {
        m.glass.visible = mirrorInView(m.spec, viewer);
        if (m.glass.visible) resize(m, dist(viewer, m.spec) <= NEAR_METERS ? TEXTURE_WIDTH : FAR_TEXTURE_WIDTH);
      }
    },
  };
}

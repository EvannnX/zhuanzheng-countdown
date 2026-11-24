import * as THREE from 'three';
import type { CrateView, Snapshot } from '../../shared/protocol.ts';
import { box, group, rbox, textPlane } from './kit.ts';

/** The big crates: on the floor where they were left, or hanging between the two interns carrying them. */
const SIZE = { w: 1.5, h: 0.75, d: 0.85 } as const;
const HELD_Y = 0.78;
const TILT_ANGLE = 0.4;
const FOLLOW = 14;
const WOOD = '#c99657';
const WOOD_DARK = '#8a5a2b';

function crateModel(): THREE.Group {
  const stamp = textPlane('易碎｜两人抬', 0.9, 0.26, { bg: WOOD, fg: '#7f1d1d', lit: false });
  stamp.position.set(0, 0, SIZE.d / 2 + 0.006);
  const back = stamp.clone();
  back.rotation.y = Math.PI;
  back.position.z = -SIZE.d / 2 - 0.006;
  return group(
    0, 0, 0,
    rbox(SIZE.w, SIZE.h, SIZE.d, WOOD, 0, 0, 0, 0.02),
    ...[-1, 1].flatMap((s) => [box(0.09, SIZE.h + 0.02, SIZE.d + 0.02, WOOD_DARK, s * (SIZE.w / 2 - 0.1), 0, 0), box(SIZE.w + 0.02, 0.08, SIZE.d + 0.02, WOOD_DARK, 0, s * (SIZE.h / 2 - 0.06), 0)]),
    // rope handles at both ends
    ...[-1, 1].map((s) => box(0.05, 0.05, 0.4, '#e5e7eb', s * (SIZE.w / 2 + 0.03), 0.12, 0)),
    stamp,
    back,
  );
}

export interface Crates {
  readonly root: THREE.Group;
  sync(snap: Snapshot): void;
  /** `self` is where this player really stands (ahead of what the server last heard). */
  update(dt: number, self: { x: number; z: number } | null): void;
}

export function makeCrates(): Crates {
  const root = new THREE.Group();
  const models = new Map<string, THREE.Group>();
  let views: readonly CrateView[] = [];
  let snap: Snapshot | null = null;

  const holderAt = (id: string, self: { x: number; z: number } | null): { x: number; z: number } | null => {
    if (snap && id === snap.you.id && self) return self;
    return snap?.players.find((p) => p.id === id) ?? null;
  };

  return {
    root,
    sync(next) {
      snap = next;
      views = next.phase === 'day' ? next.crates : [];
      const alive = new Set(views.map((c) => c.id));
      for (const c of views) {
        if (models.has(c.id)) continue;
        const model = crateModel();
        model.position.set(c.x, SIZE.h / 2, c.z);
        models.set(c.id, model);
        root.add(model);
      }
      for (const [id, model] of models) {
        if (alive.has(id)) continue;
        model.removeFromParent();
        models.delete(id);
      }
    },
    update(dt, self) {
      const k = 1 - Math.exp(-FOLLOW * dt);
      for (const c of views) {
        const model = models.get(c.id);
        if (!model) continue;
        const ends = c.holders.map((id) => holderAt(id, self)).filter((p): p is { x: number; z: number } => p !== null);
        const two = ends.length === 2;
        const x = two ? (ends[0].x + ends[1].x) / 2 : c.x;
        const z = two ? (ends[0].z + ends[1].z) / 2 : c.z;
        const y = c.carried ? HELD_Y : SIZE.h / 2;
        model.position.x += (x - model.position.x) * k;
        model.position.z += (z - model.position.z) * k;
        model.position.y += (y - model.position.y) * k;
        // The long side runs from one carrier to the other; a dented crate sits a little skewed.
        if (two) model.rotation.y = Math.atan2(-(ends[1].z - ends[0].z), ends[1].x - ends[0].x);
        model.rotation.z += ((c.carried ? c.tilt * TILT_ANGLE : c.dents * 0.06) - model.rotation.z) * k;
      }
    },
  };
}

import * as THREE from 'three';
import type { CrateView, Snapshot } from '../../shared/protocol.ts';
import { CARRY_SOLO_REACH } from '../../shared/constants.ts';
import { stationById } from '../../shared/world.ts';
import { box, group, labelSprite, rbox, textPlane } from './kit.ts';

/** The big crates (on the floor, or carried between two interns) and the glowing spot the one in your hands goes to. */
const SIZE = { w: 1.5, h: 0.75, d: 0.85 } as const;
const HELD_Y = 0.78;
const FOLLOW = 14;
const WOOD = '#c99657';
const WOOD_DARK = '#8a5a2b';
const GLOW = '#22c55e';
const BEAM_HEIGHT = 2.6;
const DENT_SKEW = 0.06;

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

/** A pulsing ring on the floor, a soft column of light over it and a bobbing arrow: "put it here". */
function destinationMark(): { root: THREE.Group; pulse(time: number): void } {
  const see = (opacity: number): THREE.MeshBasicMaterial => new THREE.MeshBasicMaterial({ color: GLOW, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide });
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.2, 1.5, 40).rotateX(-Math.PI / 2), see(0.9));
  const pad = new THREE.Mesh(new THREE.CircleGeometry(1.2, 40).rotateX(-Math.PI / 2), see(0.25));
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, BEAM_HEIGHT, 28, 1, true), see(0.12));
  beam.position.y = BEAM_HEIGHT / 2;
  const arrow = labelSprite('▼', 0.7, { fg: '#bbf7d0' });
  arrow.material.depthTest = false;
  const root = group(0, 0.02, 0, pad, ring, beam, arrow);
  root.visible = false;
  return {
    root,
    pulse(time) {
      const beat = 0.5 + 0.5 * Math.sin(time * 4);
      ring.scale.setScalar(1 + beat * 0.12);
      (ring.material as THREE.MeshBasicMaterial).opacity = 0.5 + beat * 0.5;
      arrow.position.y = BEAM_HEIGHT + 0.3 + beat * 0.3;
    },
  };
}

export interface Crates {
  readonly root: THREE.Group;
  sync(snap: Snapshot): void;
  /** `self` is where this player really stands and looks right now, ahead of anything the server has heard. */
  update(dt: number, time: number, self: { x: number; z: number; yaw: number }): void;
}

interface Spot {
  x: number;
  z: number;
}

export function makeCrates(): Crates {
  const mark = destinationMark();
  const root = group(0, 0, 0, mark.root);
  const models = new Map<string, THREE.Group>();
  /** Other carriers, eased between snapshots so the crate between them glides instead of hopping ten times a second. */
  const eased = new Map<string, Spot>();
  let views: readonly CrateView[] = [];
  let snap: Snapshot | null = null;

  /** Where a carrier is drawn this frame. */
  const carrierAt = (id: string, self: Spot, k: number): Spot | null => {
    if (snap && id === snap.you.id) return self;
    const told = snap?.players.find((p) => p.id === id);
    if (!told) return null;
    const spot = eased.get(id) ?? { x: told.x, z: told.z };
    spot.x += (told.x - spot.x) * k;
    spot.z += (told.z - spot.z) * k;
    eased.set(id, spot);
    return spot;
  };

  /** A carried crate hangs half-way between its carriers; a lone carrier holds it out in front. */
  function place(model: THREE.Group, c: CrateView, self: Spot & { yaw: number }, k: number): void {
    const ends = c.holders.map((id) => carrierAt(id, self, k)).filter((p): p is Spot => p !== null);
    const soloSelf = ends.length === 1 && snap !== null && c.holders[0] === snap.you.id;
    if (ends.length === 2) {
      model.position.x = (ends[0].x + ends[1].x) / 2;
      model.position.z = (ends[0].z + ends[1].z) / 2;
      model.rotation.y = Math.atan2(-(ends[1].z - ends[0].z), ends[1].x - ends[0].x);
    } else if (soloSelf) {
      model.position.x = self.x + Math.sin(self.yaw) * CARRY_SOLO_REACH;
      model.position.z = self.z + Math.cos(self.yaw) * CARRY_SOLO_REACH;
      model.rotation.y = self.yaw;
    } else {
      model.position.x += (c.x - model.position.x) * k;
      model.position.z += (c.z - model.position.z) * k;
    }
  }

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
      const holding = new Set(views.flatMap((c) => c.holders));
      for (const id of eased.keys()) if (!holding.has(id)) eased.delete(id);
      const dest = next.you.carry ? stationById(next.you.carry.dest) : undefined;
      mark.root.visible = dest !== undefined;
      if (dest) mark.root.position.set(dest.x, 0.02, dest.z);
    },
    update(dt, time, self) {
      const k = 1 - Math.exp(-FOLLOW * dt);
      mark.pulse(time);
      for (const c of views) {
        const model = models.get(c.id);
        if (!model) continue;
        place(model, c, self, k);
        model.position.y += ((c.carried ? HELD_Y : SIZE.h / 2) - model.position.y) * k;
        model.rotation.z = c.carried ? 0 : c.dents * DENT_SKEW;
      }
    },
  };
}

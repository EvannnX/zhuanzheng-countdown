import * as THREE from 'three';
import { angleDiff } from '../../shared/geometry.ts';
import type { VanView } from '../../shared/protocol.ts';
import { CROSSINGS, LIGHT, TRAFFIC, lightAt, trafficAt, yawRate } from '../../shared/vanPhysics.ts';
import type { Crossing } from '../../shared/vanPhysics.ts';
import { ROAD_WIDTH, START_POSE, poseAlong } from '../../shared/vanRoute.ts';
import { areaById } from '../../shared/world.ts';
import { STAFF_LOOKS, makeCharacter } from './characters.ts';
import { box, cyl, group, shiny, turn } from './kit.ts';
import { steeringWheel } from './rooms/vanCabin.ts';
import { buildVanCity } from './vanCity.ts';
import { CAB_YELLOW, makeBus, makeCar } from './vehicles.ts';

/**
 * The drive as seen from inside the shuttle. The cabin never moves: the whole
 * town hangs from a pivot under it and is turned and slid the other way, by
 * the van's position and heading as the server reports them. Every rider gets
 * the same numbers, so everybody sees the same road, corner and bay.
 */
const V = areaById('van');
const CABIN = { x: (V.x0 + V.x1) / 2, z: (V.z0 + V.z1) / 2 };
/** The cabin floor rides this far above the road. */
const ROAD_DROP = 0.55;
const FOLLOW_RATE = 10;
const WHEEL_LOCK = 2.4;
const LEAN_PER_G = 0.012;
const MAX_LEAN = 0.07;
const WALKERS = 3;
const LAMPS = { red: '#ef4444', amber: '#facc15', green: '#22c55e', off: '#1c1c1e' } as const;

interface Pose {
  x: number;
  z: number;
  heading: number;
  speed: number;
  steer: number;
}

const params = new URLSearchParams(location.search);
const numberParam = (name: string): number | null => {
  const raw = params.get(name);
  return raw !== null && Number.isFinite(Number(raw)) ? Number(raw) : null;
};
/** `?view=...&van=0..1` parks the van that share of the way along the route; `&vanT=seconds` sets the trip clock. */
const PREVIEW = { along: numberParam('van'), clock: numberParam('vanT') ?? 20, side: numberParam('vanSide') ?? 3.2, turn: numberParam('vanTurn') ?? 0 };

function previewPose(): Pose {
  if (PREVIEW.along === null) return { ...START_POSE, speed: 0, steer: 0 };
  const at = poseAlong(PREVIEW.along);
  // Keep to the right-hand lane except on the last stretch into the bay.
  const side = PREVIEW.along > 0.86 ? 0 : PREVIEW.side;
  const heading = at.heading - PREVIEW.turn;
  return { x: at.x - Math.cos(at.heading) * side, z: at.z + Math.sin(at.heading) * side, heading, speed: 0, steer: 0 };
}

interface Signal {
  readonly root: THREE.Group;
  show(color: 'red' | 'amber' | 'green'): void;
}

/** A mast on the right-hand kerb with the head hung over our lane, facing the oncoming shuttle (which is heading +x). */
function signal(c: Crossing): Signal {
  const lamp = (): THREE.Mesh => turn(new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.05, 14), new THREE.MeshBasicMaterial({ color: LAMPS.off })), 0, 0, Math.PI / 2);
  const lamps = { red: lamp(), amber: lamp(), green: lamp() };
  lamps.red.position.set(-0.2, 5.95, 0);
  lamps.amber.position.set(-0.2, 5.55, 0);
  lamps.green.position.set(-0.2, 5.15, 0);
  const reach = ROAD_WIDTH / 2 - 2.6;
  const root = group(
    c.x + 5.6, 0, c.z + ROAD_WIDTH / 2 + 0.7,
    cyl(0.1, 0.14, 6.6, shiny('#1c1c1e'), 0, 3.3, 0, 8),
    box(0.14, 0.14, reach, shiny('#1c1c1e'), 0, 6.4, -reach / 2),
    group(0, 0, -reach, box(0.34, 1.4, 0.42, '#c9a400', 0, 5.55, 0), ...Object.values(lamps)),
  );
  const paint = (m: THREE.Mesh, color: string): void => void (m.material as THREE.MeshBasicMaterial).color.set(color);
  return {
    root,
    show(color) {
      paint(lamps.red, color === 'red' ? LAMPS.red : LAMPS.off);
      paint(lamps.amber, color === 'amber' ? LAMPS.amber : LAMPS.off);
      paint(lamps.green, color === 'green' ? LAMPS.green : LAMPS.off);
    },
  };
}

/** People who cross while the shuttle's light is red, one after another. */
function walkers(c: Crossing): { root: THREE.Group; update(since: number, dt: number): void } {
  const span = ROAD_WIDTH + 4;
  const people = Array.from({ length: WALKERS }, (_, i) => makeCharacter(STAFF_LOOKS[(i + (c.x > 100 ? 2 : 0)) % STAFF_LOOKS.length], '', c.x, c.z, 0));
  return {
    root: group(0, 0, 0, ...people.map((p) => p.root)),
    update(since, dt) {
      const local = (((since - c.firstRed) % LIGHT.period) + LIGHT.period) % LIGHT.period;
      people.forEach((person, i) => {
        const u = (local - i * 0.5) / (LIGHT.red - 1);
        const crossing = u > 0 && u < 1;
        const down = i % 2 === 0;
        const z = c.z + (down ? -1 : 1) * (span / 2 - u * span);
        person.root.visible = crossing;
        if (!crossing) return;
        person.root.position.set(c.x + 1.6 + i * 0.8, 0, z);
        person.moveTo(c.x + 1.6 + i * 0.8, z + (down ? 0.3 : -0.3), down ? 0 : Math.PI);
        person.update(dt);
      });
    },
  };
}

/** The lorry and the cars on the middle leg: models facing +x, turned to drive along z. */
function otherTraffic(): { root: THREE.Group; update(since: number): void } {
  const lanes = TRAFFIC.map((lane) => ({
    lane,
    cars: Array.from({ length: lane.count }, (_, k) => turn(lane.kind === 'truck' ? makeBus() : makeCar(k % 2 === 0 ? CAB_YELLOW : '#94a3b8', k), lane.dir === 1 ? -Math.PI / 2 : Math.PI / 2)),
  }));
  return {
    root: group(0, 0, 0, ...lanes.flatMap((l) => l.cars)),
    update(since) {
      for (const { lane, cars } of lanes) trafficAt(lane, since).forEach((z, k) => cars[k].position.set(lane.x, 0, z));
    },
  };
}

export interface VanDriveFx {
  readonly root: THREE.Group;
  /** `t` is the room clock; `van` is the server's word on the shuttle, null before it pulls away. */
  update(t: number, van: VanView | null): void;
  /** How far the cabin leans in the current corner, radians (positive: thrown to the right). */
  lean(): number;
}

export function makeVanDrive(): VanDriveFx {
  const map = group(0, 0, 0, buildVanCity());
  map.traverse((node) => void (node.castShadow = false));
  const signals = CROSSINGS.map((c) => ({ c, light: signal(c), people: walkers(c) }));
  const traffic = otherTraffic();
  map.add(traffic.root, ...signals.flatMap((s) => [s.light.root, s.people.root]));
  const pivot = group(CABIN.x, -ROAD_DROP, CABIN.z, map);
  const wheel = steeringWheel();
  const shown: Pose = previewPose();
  let last = 0;
  let lean = 0;

  const follow = (target: Pose, dt: number): void => {
    const k = 1 - Math.exp(-FOLLOW_RATE * dt);
    // A jump (the trip starting, a tow) is not a movement to smooth over.
    const snap = Math.hypot(target.x - shown.x, target.z - shown.z) > 12 ? 1 : k;
    shown.x += (target.x - shown.x) * snap;
    shown.z += (target.z - shown.z) * snap;
    shown.heading += angleDiff(target.heading, shown.heading) * snap;
    shown.speed = target.speed;
    shown.steer += (target.steer - shown.steer) * k;
  };

  return {
    root: group(0, 0, 0, pivot, wheel.root),
    update(t, van) {
      const dt = Math.min(0.1, Math.max(0, t - last));
      last = t;
      follow(van ?? previewPose(), dt);
      // Turn the town so the van's heading points down the cabin's own forward axis (-z), then slide it under the cabin.
      pivot.rotation.y = Math.PI - shown.heading;
      map.position.set(-shown.x, 0, -shown.z);
      const since = van ? t - van.startedAt : PREVIEW.clock;
      traffic.update(since);
      for (const s of signals) {
        s.light.show(lightAt(s.c, since));
        s.people.update(since, dt);
      }
      wheel.spin.rotation.z = -shown.steer * WHEEL_LOCK;
      const wanted = Math.max(-MAX_LEAN, Math.min(MAX_LEAN, yawRate(shown.speed, shown.steer) * shown.speed * LEAN_PER_G));
      lean += (wanted - lean) * Math.min(1, dt * 5);
    },
    lean: () => lean,
  };
}

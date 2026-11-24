import type * as THREE from 'three';
import { LIFT } from '../../shared/hazards.ts';
import type { LiftCarState } from '../../shared/hazards.ts';
import { LANDING, LIFT_CARS, LIFT_DOOR, LIFT_PITCH, carDoorX, carSillZ, landingDoorX } from '../../shared/world.ts';
import { frontIndicator, liftBankFx, liftFront } from './liftCar.ts';
import { STAFF_LOOKS, makeCharacter } from './characters.ts';
import { ball, box, cyl, glass, glow, group, rbox, shiny, textPlane, turn } from './kit.ts';
import { plant } from './parts.ts';

/**
 * What you see through the open doors of a lift car. The cars live in their own
 * far-away place, so each floor they call at is a stand-in built right outside
 * the doors: the ground-floor lobby, an anonymous floor on the way, and the
 * 12th-floor reception. Local space: origin on the door sill, the landing runs
 * towards -z.
 */
export interface CarLandings {
  readonly root: THREE.Group;
  /** Show the landing of `floor` (or nothing while the doors are shut); `states` are the cars of the bank, in order. */
  show(floor: number, visible: boolean, states: readonly LiftCarState[], boss: (state: LiftCarState) => boolean): void;
}

const HEIGHT = 3;
const WALL = '#efe7d8';
const STEEL = '#c5cad0';
const GOLD = '#d4af37';
const NAVY = '#1e3a8a';
const WALNUT = '#6b4226';
const GROUND = { width: 13, depth: 14, gateZ: -7, ropeZ: -2.6 } as const;
const MID = { width: LIFT_PITCH + LANDING.margin * 2, depth: LANDING.depth } as const;
const OFFICE = { width: 14, depth: 11, deskZ: -8.8, ringZ: -4.5 } as const;
/** Floors the cars stop at on the way, and who works there. */
const MID_FLOORS: Readonly<Record<number, string>> = {
  5: '客服中心｜您的来电对我们很重要',
  6: '行政部｜报销请走流程',
  9: '财务部｜预算已冻结',
  15: '设备层｜闲人免进',
};
const GAP_HALF = LIFT_DOOR.width / 2;
/** The wall the doors are in is drawn as a skin just outside the sill, so it also hides the outside of the real car. */
const SKIN = 0.04;

/** The wall the lifts are set in, seen from the landing: solid except for the doorways at `doors` (local x). */
function bankWall(width: number, doors: readonly number[]): THREE.Object3D[] {
  const edges = [-width / 2, ...[...doors].sort((a, b) => a - b).flatMap((x) => [x - GAP_HALF, x + GAP_HALF]), width / 2];
  const solid = edges.flatMap((from, i) => (i % 2 === 0 && edges[i + 1] > from ? [box(edges[i + 1] - from, HEIGHT, SKIN, WALL, (from + edges[i + 1]) / 2, HEIGHT / 2, -SKIN / 2)] : []));
  const lintels = doors.map((x) => box(LIFT_DOOR.width, HEIGHT - LIFT_DOOR.height, SKIN, WALL, x, (HEIGHT + LIFT_DOOR.height) / 2, -SKIN / 2));
  return [...solid, ...lintels];
}

/** Floor, ceiling and walls of a landing, with lit panels overhead. Local origin: the middle of the lift bank, on the sill line. */
function hall(width: number, depth: number, floor: string, ceiling: string, doors: readonly number[]): THREE.Object3D[] {
  const lamps = Math.max(1, Math.round(depth / 3.5));
  return [
    box(width, 0.04, depth, floor, 0, -0.02, -depth / 2),
    box(width, 0.1, depth, ceiling, 0, HEIGHT + 0.05, -depth / 2),
    box(width, HEIGHT, 0.1, WALL, 0, HEIGHT / 2, -depth - 0.05),
    ...[-1, 1].map((s) => box(0.1, HEIGHT, depth, WALL, s * (width / 2 + 0.05), HEIGHT / 2, -depth / 2)),
    ...bankWall(width, doors),
    ...Array.from({ length: lamps }, (_, i) => box(Math.min(width - 1.4, 3.2), 0.02, 0.6, glow('#fffdf5'), 0, HEIGHT - 0.012, -((i + 0.5) * depth) / lamps)),
  ];
}

const faceSouth = (text: string, w: number, h: number, x: number, y: number, z: number, style: { bg: string; fg: string }): THREE.Mesh => {
  const m = textPlane(text, w, h, style);
  m.position.set(x, y, z);
  return m;
};

function turnstiles(): THREE.Object3D[] {
  const xs = [-3.2, -1.6, 0, 1.6, 3.2];
  const railWidth = GROUND.width / 2 - 3.35;
  return [
    ...xs.map((x) => rbox(0.3, 1, 1.3, shiny(STEEL), x, 0.5, GROUND.gateZ, 0.05)),
    ...xs.slice(1).flatMap((x) => [-1, 1].map((s) => box(0.6, 0.78, 0.03, glass('#9bd4ee', 0.55), x - 0.8 + s * 0.35, 0.62, GROUND.gateZ))),
    ...[-1, 1].flatMap((s) => [
      box(railWidth, 0.95, 0.03, glass('#bfe3f5', 0.35), s * (3.35 + railWidth / 2), 0.575, GROUND.gateZ),
      box(railWidth, 0.05, 0.12, shiny(STEEL), s * (3.35 + railWidth / 2), 1.075, GROUND.gateZ),
    ]),
    box(4.7, 0.34, 0.04, '#27272a', 0, 2.7, GROUND.gateZ),
    faceSouth('下班请走此门（理论上）', 4.6, 0.26, 0, 2.7, GROUND.gateZ + 0.022, { bg: '#facc15', fg: '#111111' }),
  ];
}

function ropeLine(): THREE.Object3D[] {
  const xs = [-5, -1.6, 1.6, 5];
  return xs.flatMap((x, i) => [
    group(x, 0, GROUND.ropeZ, cyl(0.03, 0.03, 0.95, shiny(GOLD), 0, 0.5, 0, 8), cyl(0.14, 0.16, 0.04, shiny(GOLD), 0, 0.02, 0, 12), ball(0.05, shiny(GOLD), 0, 1, 0)),
    ...(i % 2 === 0 ? [box(xs[i + 1] - x - 0.1, 0.05, 0.03, '#7f1d1d', (x + xs[i + 1]) / 2, 0.86, GROUND.ropeZ)] : []),
  ]);
}

/** The glass front of the tower with the street glaring behind it. */
function facade(): THREE.Object3D[] {
  const z = -GROUND.depth + 0.02;
  return [
    box(GROUND.width, HEIGHT, 0.02, glow('#d9ecf7'), 0, HEIGHT / 2, z),
    ...Array.from({ length: 7 }, (_, i) => box(0.08, HEIGHT, 0.06, '#3b3f46', -GROUND.width / 2 + ((i + 0.5) * GROUND.width) / 7, HEIGHT / 2, z + 0.04)),
    box(GROUND.width, 0.1, 0.06, '#3b3f46', 0, 2.5, z + 0.04),
    cyl(1.45, 1.45, 2.5, glass('#e0f2fe', 0.35), 0, 1.25, z + 0.3, 20),
    cyl(1.5, 1.5, 0.1, shiny('#94a3b8'), 0, 2.55, z + 0.3, 20),
  ];
}

/** 1F: rope lanes, the turnstile line from behind, and daylight through the facade. */
export function groundLanding(own: number): THREE.Group {
  const logo = turn(textPlane('WHALE JUMP 鲸跃科技', 4.6, 0.7, { bg: WALNUT, fg: '#fbbf24' }), Math.PI / 2);
  logo.position.set(-GROUND.width / 2 + 0.03, 2.1, -10.4);
  const waiting = [
    makeCharacter(STAFF_LOOKS[1], '', -0.75, -2.3, 0.2).root,
    makeCharacter(STAFF_LOOKS[5 % STAFF_LOOKS.length], '', 2.5, -2, -0.4).root,
    makeCharacter(STAFF_LOOKS[3], '', -4.6, -9.6, Math.PI / 2).root,
  ];
  return group(
    0, 0, 0,
    ...hall(GROUND.width, GROUND.depth, '#e7e2d6', '#f4f1ea', [own]),
    box(7.4, 0.006, 5.4, '#cfc6b4', 0, 0.004, -10.6),
    ...facade(),
    ...turnstiles(),
    ...ropeLine(),
    box(0.04, 1.5, 5.4, WALNUT, -GROUND.width / 2 + 0.02, 1.9, -10.4),
    logo,
    rbox(1.1, 1.05, 3.6, '#3b3f46', -5.2, 0.525, -10.4, 0.03),
    faceSouth('1F 大堂 LOBBY', 1.6, 0.3, 3.4, 2.5, -GROUND.depth / 2 + 0.3, { bg: '#0f2a5f', fg: '#ffffff' }),
    group(GROUND.width / 2 - 0.9, 0, -0.9, plant('tree', 1.25, '#3b3f46')),
    ...waiting,
  );
}

/** A floor on the way: a strip of corridor, its number, and a department nobody asked for. */
export function midLanding(floors: readonly number[], doors: readonly number[]): { root: THREE.Group; show(floor: number): void } {
  const z = -MID.depth + 0.012;
  const signs = floors.map((floor) => {
    // The floor number faces each door, so it is the first thing seen from inside either car; and once more between the doors.
    const numbers = doors.map((x) => faceSouth(`${floor}F`, 1, 0.52, x, 2.36, z, { bg: NAVY, fg: '#ffffff' }));
    const who = faceSouth(MID_FLOORS[floor] ?? '', 2.6, 0.26, 0, 1.75, z, { bg: '#f8fafc', fg: NAVY });
    const between = turn(textPlane(`${floor}F`, 0.7, 0.36, { bg: NAVY, fg: '#ffffff' }), Math.PI);
    between.position.set(0, 1.75, -SKIN - 0.012);
    return { floor, parts: [...numbers, who, between] };
  });
  const root = group(
    0, 0, 0,
    ...hall(MID.width, MID.depth, '#5c7391', '#f1f0ec', doors),
    ...doors.flatMap((x, index) => liftFront(x, -SKIN, index)),
    box(MID.width, 0.9, 0.02, '#c7b299', 0, 0.55, -MID.depth + 0.006),
    box(MID.width, 0.05, 0.03, '#8a6a4a', 0, 1.02, -MID.depth + 0.01),
    box(MID.width, 0.1, 0.03, '#3d4b5f', 0, 0.05, -MID.depth + 0.01),
    group(MID.width / 2 - 0.5, 0, -MID.depth + 0.5, plant('leafy', 1, '#1f2937')),
    group(-MID.width / 2 + 0.45, 0, -MID.depth + 0.4, cyl(0.16, 0.13, 0.6, shiny('#6b7280'), 0, 0.3, 0, 12)),
    ...signs.flatMap((s) => s.parts),
  );
  return {
    root,
    show(floor) {
      for (const s of signs) for (const part of s.parts) part.visible = s.floor === floor;
    },
  };
}

function receptionDesk(): THREE.Object3D[] {
  const z = OFFICE.deskZ;
  const clerk = makeCharacter(STAFF_LOOKS[0], '', -0.9, z - 0.75, 0);
  clerk.sit();
  return [
    rbox(4, 1.06, 0.34, '#f8fafc', 0, 0.53, z + 0.33, 0.03),
    rbox(4.06, 0.05, 0.42, '#e2ae6b', 0, 1.085, z + 0.33, 0.015),
    box(4, 0.04, 0.02, glow('#ff7a2f'), 0, 0.2, z + 0.512),
    box(4, 0.03, 0.02, glow('#fff3c4'), 0, 0.98, z + 0.512),
    faceSouth('鲸跃科技', 1.5, 0.3, 0, 0.62, z + 0.532, { bg: '#ffffff', fg: NAVY }),
    clerk.root,
  ];
}

/** 12F: the reception desk across the lobby and the brand wall behind it. */
export function officeLanding(own: number): THREE.Group {
  const wallZ = -OFFICE.depth + 0.01;
  const lamps = Array.from({ length: 16 }, (_, i) => {
    const a = (i / 16) * Math.PI * 2;
    return turn(box(0.4, 0.06, 0.08, glow('#fff7e0'), Math.cos(a), 0, Math.sin(a)), -a + Math.PI / 2);
  });
  return group(
    0, 0, 0,
    ...hall(OFFICE.width, OFFICE.depth, '#f2ede3', '#f1f0ec', [own]),
    box(4.6, 0.012, 1.6, '#111827', 0, 0.006, -1.1),
    box(4.3, 0.014, 1.3, '#4b5563', 0, 0.007, -1.1),
    rbox(4.6, 2.5, 0.08, NAVY, 0, 1.5, wallZ + 0.04, 0.02),
    faceSouth('鲸跃科技\nWHALE JUMP', 3.6, 1.3, 0, 1.75, wallZ + 0.085, { bg: NAVY, fg: '#ffffff' }),
    faceSouth('把公司当成家', 2, 0.24, 0, 0.72, wallZ + 0.085, { bg: NAVY, fg: '#fbbf24' }),
    box(4.2, 0.04, 0.02, glow('#93c5fd'), 0, 0.5, wallZ + 0.09),
    ...receptionDesk(),
    group(0, 2.55, OFFICE.ringZ, ...lamps),
    // glazed doors to the corridor on the left, the delivery lockers on the right
    box(3, 2.2, 0.04, glass('#cfe9f6', 0.3), -5.5, 1.1, wallZ + 0.03),
    box(3.1, 0.08, 0.06, shiny('#2a2e35'), -5.5, 2.24, wallZ + 0.04),
    rbox(0.7, 2.22, 3, '#d97706', OFFICE.width / 2 - 0.4, 1.11, -8, 0.02),
    rbox(0.9, 0.45, 3, '#475569', -OFFICE.width / 2 + 0.5, 0.25, -4, 0.06),
    group(-OFFICE.width / 2 + 0.6, 0, -1.2, plant('leafy', 1.1, '#1f2937')),
    faceSouth('12F  研发中心', 2, 0.26, 4.2, 2.5, wallZ, { bg: '#111827', fg: '#ffffff' }),
  );
}

/**
 * All the landings one car can open onto, stacked in the same spot outside its
 * doors; one is shown at a time. The bank keeps its order on every floor: the
 * neighbouring lift's door is on the landing too, with its own car behind it.
 */
export function carLandings(car: number): CarLandings {
  const sill = carSillZ(car);
  const doorXs = LIFT_CARS.map((_, other) => landingDoorX(car, other));
  const centre = (Math.min(...doorXs) + Math.max(...doorXs)) / 2;
  const own = carDoorX(car) - centre;
  const ground = groundLanding(own);
  const office = officeLanding(own);
  const mid = midLanding(LIFT.route.filter((floor) => floor !== LIFT.ground && floor !== LIFT.office), doorXs.map((x) => x - centre));
  const ownSign = frontIndicator(carDoorX(car), sill - SKIN);
  const others = LIFT_CARS.map((_, other) => other).filter((other) => other !== car);
  const neighbours = liftBankFx({ z: sill + 0.03, xs: others.map((other) => landingDoorX(car, other)), ...LIFT_DOOR }, sill - SKIN, '');
  const live = group(0, 0, 0, ownSign.mesh, neighbours.root);
  const all = [ground, mid.root, office, live];
  for (const landing of all) landing.visible = false;
  return {
    root: group(0, 0, 0, group(centre, 0, sill, ground, mid.root, office), live),
    show(floor, visible, states, boss) {
      const isMid = floor !== LIFT.ground && floor !== LIFT.office;
      ground.visible = visible && floor === LIFT.ground;
      office.visible = visible && floor === LIFT.office;
      mid.root.visible = visible && isMid;
      live.visible = mid.root.visible;
      if (!live.visible) return;
      mid.show(floor);
      ownSign.show(states[car].floor);
      neighbours.update(others.map((other) => states[other]), floor, boss);
    },
  };
}

import * as THREE from 'three';
import { LIFT } from '../../shared/hazards.ts';
import type { LiftCarState } from '../../shared/hazards.ts';
import type { LiftBank } from '../../shared/liftDoors.ts';
import { LIFT_DOOR } from '../../shared/world.ts';
import { NPC_LOOKS, STAFF_LOOKS, makeCharacter } from './characters.ts';
import { box, cyl, glow, group, rbox, shiny, textPlane, turn } from './kit.ts';
import type { Paint } from './kit.ts';

const SLIDE_RATE = 0.2;
const STEEL = '#c5cad0';
const BRUSHED = '#9aa1a8';
/** Half the thickness of the wall the doors are set in: the car starts right behind it. */
const WALL_HALF = 0.1;
const CAR = { width: 2.5, depth: 2.2, height: 2.6 } as const;
/** Cars of neighbouring doors keep this much shaft wall between them. */
const CAR_GAP = 0.12;
/** Below this the leaves still hide everything behind them. */
const AJAR = 0.01;

/** The colleague who is somehow always already in the lift. */
export const RIDER_LOOK = STAFF_LOOKS[4 % STAFF_LOOKS.length];

export interface SlidingDoor {
  readonly leaves: THREE.Mesh[];
  /** Ease towards `open` (0..1); returns how far open the door is now. */
  set(open: number): number;
}

/** Two leaves that part from a centre line along x. */
export function slidingDoor(x: number, z: number, width: number, height: number, paint: Paint = shiny('#aeb4ba')): SlidingDoor {
  const leaves = [-1, 1].map((side) => box(width / 2, height, 0.03, paint, x + (side * width) / 4, height / 2, z));
  let at = 0;
  return {
    leaves,
    set(open) {
      at += (open - at) * SLIDE_RATE;
      leaves.forEach((leaf, i) => (leaf.position.x = x + (i === 0 ? -1 : 1) * (width / 4 + at * (width / 2 - 0.04))));
      return at;
    },
  };
}

/** The steel box itself, in local space: origin on the sill behind the wall, the car runs towards +z. */
function carShell(w: number, doorWidth: number, doorHeight: number): THREE.Object3D[] {
  const { depth: d, height: h } = CAR;
  const jamb = (w - doorWidth) / 2;
  const ad = turn(textPlane('电梯广告位招租\n（你已经看了 4000 遍）', 1.3, 0.7, { bg: '#fde047', fg: '#111111' }), Math.PI / 2);
  ad.position.set(-w / 2 + 0.03, 1.6, d / 2);
  const load = turn(textPlane('限载 13 人\n实载：看心情', 0.5, 0.3, { bg: '#111827', fg: '#e5e7eb' }), -Math.PI / 2);
  load.position.set(w / 2 - 0.03, 1.75, d / 2);
  return [
    box(w, 0.04, d, '#4b5563', 0, -0.02, d / 2),
    // sill plate bridging the thickness of the wall
    box(doorWidth, 0.012, WALL_HALF * 2 + 0.06, shiny(BRUSHED), 0, 0.002, -WALL_HALF),
    ...[-1, 1].map((s) => box(0.05, h, d, shiny(STEEL), s * (w / 2 + 0.025), h / 2, d / 2)),
    box(w + 0.1, h, 0.05, shiny(STEEL), 0, h / 2, d + 0.025),
    box(w - 0.5, 1.2, 0.02, shiny('#d6e6ee'), 0, 1.75, d - 0.012),
    ...[-1, 1].map((s) => box(jamb, h, 0.05, shiny(BRUSHED), s * (doorWidth / 2 + jamb / 2), h / 2, -0.025)),
    box(doorWidth, h - doorHeight, 0.05, shiny(BRUSHED), 0, (h + doorHeight) / 2, -0.025),
    box(w + 0.1, 0.1, d + 0.1, '#d4d4d8', 0, h + 0.05, d / 2),
    box(w - 1, 0.02, d - 1, glow('#fbfdf6'), 0, h - 0.012, d / 2),
    ...[-1, 1].map((s) => turn(cyl(0.02, 0.02, d - 0.5, shiny(STEEL), s * (w / 2 - 0.09), 0.95, d / 2, 8), 0, Math.PI / 2)),
    turn(cyl(0.02, 0.02, w - 0.5, shiny(STEEL), 0, 0.95, d - 0.09, 8), 0, 0, Math.PI / 2),
    ad,
    load,
  ];
}

export interface StandInCar {
  readonly root: THREE.Group;
  /** Who is already aboard: the director with his client, or an ordinary colleague. */
  setRiders(boss: boolean): void;
}

/**
 * A lift car as seen from the landing: built behind a door in the wall, and
 * only ever looked into. `floor` is what its indicator reads while it waits.
 */
export function standInCar(x: number, wallZ: number, width: number, doorWidth: number, doorHeight: number, floor: string): StandInCar {
  const back = CAR.depth - 0.5;
  const reading = turn(textPlane(floor, 0.5, 0.22, { bg: '#050505', fg: '#fb923c' }), Math.PI);
  reading.position.set(0, 2.42, CAR.depth - 0.02);
  const side = width / 2 - 0.55;
  const regular = makeCharacter(RIDER_LOOK, '', -side, back, Math.PI).root;
  const vips = group(0, 0, 0, makeCharacter(NPC_LOOKS.boss, '', -side, back, Math.PI).root, makeCharacter(STAFF_LOOKS[2], '', side, back, Math.PI).root);
  vips.visible = false;
  return {
    root: group(x, 0, wallZ + WALL_HALF, ...carShell(width, doorWidth, doorHeight), reading, regular, vips),
    setRiders(boss) {
      vips.visible = boss;
      regular.visible = !boss;
    },
  };
}

const DIGITS = { bg: '#050505', fg: '#fb923c' };
const FRONT = { jamb: 0.18, head: 0.2, signY: 2.46, panelDx: LIFT_DOOR.width / 2 + 0.42 } as const;
const PLATE = '#3b3f46';

export interface FloorIndicator {
  readonly mesh: THREE.Mesh;
  show(floor: number): void;
}

/** A floor indicator: one plane whose face is swapped between pre-drawn numbers. The same display is used on every floor and in the cars. */
export function floorIndicator(w = 0.6, h = 0.24): FloorIndicator {
  const faces = Array.from({ length: LIFT.floors }, (_, i) => textPlane(`${i + 1}`, w, h, DIGITS).material);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), faces[0]);
  return { mesh, show: (floor) => void (mesh.material = faces[Math.max(1, Math.min(LIFT.floors, floor)) - 1]) };
}

/**
 * The landing side of one lift, identical on every floor: steel frame, the
 * indicator's housing, the lift's number and the call panel on its right.
 * `face` is the z of the wall surface; the room is on the -z side.
 */
export function liftFront(x: number, face: number, index: number): THREE.Object3D[] {
  const { width, height } = LIFT_DOOR;
  const name = turn(textPlane(`${index + 1} 号梯`, 0.44, 0.18, { bg: PLATE, fg: '#ffffff' }), Math.PI);
  name.position.set(x - 0.62, FRONT.signY, face - 0.05);
  return [
    ...[-1, 1].map((s) => box(FRONT.jamb, height + FRONT.head, 0.08, shiny(STEEL), x + (s * (width + FRONT.jamb)) / 2, (height + FRONT.head) / 2, face - 0.02)),
    box(width + FRONT.jamb * 2, FRONT.head, 0.08, shiny(STEEL), x, height + FRONT.head / 2, face - 0.02),
    box(0.7, 0.3, 0.05, '#050505', x, FRONT.signY, face - 0.05),
    name,
    rbox(0.14, 0.3, 0.03, shiny(STEEL), x + FRONT.panelDx, 1.15, face - 0.02, 0.01),
    ...[0.07, -0.07].map((dy, i) => cyl(0.03, 0.03, 0.012, glow(i === 0 ? '#fb923c' : '#52525b'), x + FRONT.panelDx, 1.15 + dy, face - 0.04, 12).rotateX(Math.PI / 2)),
  ];
}

/** The live number in a front's indicator housing. */
export function frontIndicator(x: number, face: number): FloorIndicator {
  const sign = floorIndicator();
  sign.mesh.rotation.y = Math.PI;
  sign.mesh.position.set(x, FRONT.signY, face - 0.08);
  return sign;
}

export interface LiftBankFx {
  readonly root: THREE.Group;
  /** `states[i]` is the car behind door i; its door stands open while that car is stopped at `floor`. */
  update(states: readonly LiftCarState[], floor: number, boss: (state: LiftCarState) => boolean): void;
}

/** A row of lift doors in a wall, each with its indicator and a car interior behind it that is drawn only while the door is ajar. */
export function liftBankFx(bank: LiftBank, face: number, floorLabel: string): LiftBankFx {
  const doors = bank.xs.map((x) => slidingDoor(x, bank.z, bank.width, bank.height));
  const pitch = Math.min(CAR.width + CAR_GAP, ...bank.xs.slice(1).map((x, i) => x - bank.xs[i]));
  const cars = bank.xs.map((x) => standInCar(x, bank.z, pitch - CAR_GAP, bank.width, bank.height, floorLabel));
  const signs = bank.xs.map((x) => frontIndicator(x, face));
  for (const car of cars) car.root.visible = false;
  return {
    root: group(0, 0, 0, ...doors.flatMap((d) => d.leaves), ...cars.map((c) => c.root), ...signs.map((sign) => sign.mesh)),
    update(states, floor, boss) {
      doors.forEach((door, i) => {
        const state = states[i];
        const isHere = state.doorsOpen && LIFT.route[state.stop] === floor;
        cars[i].root.visible = door.set(isHere ? 1 : 0) > AJAR;
        if (isHere) cars[i].setRiders(boss(state));
        signs[i].show(state.floor);
      });
    },
  };
}

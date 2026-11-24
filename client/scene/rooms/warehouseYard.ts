import * as THREE from 'three';
import { WAREHOUSE_YARD, YARD_VAN } from '../../../shared/world.ts';
import { box, cyl, glass, mat, shiny, textPlane, turn } from '../kit.ts';

/**
 * The truck yard on the warehouse's west side: the shuttle's bay, the fence
 * and the gate. Built in real coordinates and drawn twice: around the parked
 * shuttle once everybody has got out, and at the end of the road the driver
 * sees through the windscreen, so the bay they aim for is the bay they get.
 */
const Y = WAREHOUSE_YARD;
const HAZARD = '#facc15';
const STEEL = '#6b7280';
const FENCE_HEIGHT = 2.2;
/** The gate in the south fence that the service road comes through. */
export const YARD_GATE = { x0: Y.x0, x1: Y.x0 + 6 } as const;
/** Painted as wide and as long as the parking rule in shared/vanRoute.ts allows, so what looks inside is inside. */
const BAY = { halfWidth: 2.6, front: YARD_VAN.z - 3.1, back: YARD_VAN.z + 6.6 } as const;
const PAINT_Y = 0.012;
const WALKWAY_Z = 608.5;

/** Road paint: a flat sheet just above the tarmac. */
function paint(w: number, d: number, color: string, x: number, z: number, ry = 0): THREE.Mesh {
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), mat(color));
  sheet.position.set(x, PAINT_Y, z);
  sheet.rotation.y = ry;
  return sheet;
}

/** A run of chain-link fence along one axis. */
function fence(axis: 'x' | 'z', at: number, from: number, to: number): THREE.Object3D[] {
  const length = to - from;
  const mid = (from + to) / 2;
  const posts = Array.from({ length: Math.max(2, Math.round(length / 3) + 1) }, (_, i) => from + (i * length) / Math.max(1, Math.round(length / 3)));
  const place = (along: number): [number, number] => (axis === 'x' ? [at, along] : [along, at]);
  const [w, d] = axis === 'x' ? [0.03, length] : [length, 0.03];
  const [mx, mz] = place(mid);
  return [
    box(w, FENCE_HEIGHT, d, glass('#9ca3af', 0.3), mx, FENCE_HEIGHT / 2, mz),
    box(axis === 'x' ? 0.06 : length, 0.06, axis === 'x' ? length : 0.06, shiny(STEEL), mx, FENCE_HEIGHT, mz),
    ...posts.map((p) => cyl(0.045, 0.045, FENCE_HEIGHT + 0.1, shiny(STEEL), ...([place(p)[0], (FENCE_HEIGHT + 0.1) / 2, place(p)[1]] as const), 6)),
  ];
}

/** The painted bay: box, chevrons at the nose end, a wheel stop and the name on the ground. */
function bay(): THREE.Object3D[] {
  const { x } = YARD_VAN;
  const length = BAY.back - BAY.front;
  const mid = (BAY.front + BAY.back) / 2;
  const label = textPlane('班车', 1.8, 0.9, { bg: '#3b3d41', fg: HAZARD, lit: false });
  label.rotation.set(-Math.PI / 2, 0, 0);
  label.position.set(x, PAINT_Y + 0.004, BAY.back + 0.8);
  return [
    ...[-1, 1].map((s) => paint(0.14, length, HAZARD, x + s * BAY.halfWidth, mid)),
    paint(BAY.halfWidth * 2 + 0.14, 0.14, HAZARD, x, BAY.front),
    paint(BAY.halfWidth * 2 + 0.14, 0.14, HAZARD, x, BAY.back),
    ...[-1.8, -0.9, 0, 0.9, 1.8].map((o) => paint(0.12, 1, HAZARD, x + o, BAY.front + 0.55, 0.6)),
    box(BAY.halfWidth * 2 - 0.3, 0.14, 0.2, HAZARD, x, 0.07, BAY.front - 0.35),
    label,
  ];
}

/** The north wall the van noses up to, the fences and the gate posts. */
function edges(): THREE.Object3D[] {
  const sign = textPlane('班车专用车位｜停进黄框', 3, 0.42, { bg: '#1e3a8a', fg: '#ffffff' });
  sign.position.set(YARD_VAN.x, 1.55, Y.z0 + 0.19);
  return [
    box(Y.x1 - Y.x0, 1.9, 0.3, '#8f8c85', (Y.x0 + Y.x1) / 2, 0.95, Y.z0),
    box(Y.x1 - Y.x0, 0.1, 0.4, '#6b6862', (Y.x0 + Y.x1) / 2, 1.95, Y.z0),
    ...Array.from({ length: 6 }, (_, i) => box(0.5, 0.3, 0.02, i % 2 === 0 ? HAZARD : '#18181b', YARD_VAN.x - 1.25 + i * 0.5, 0.45, Y.z0 + 0.17)),
    sign,
    ...fence('x', Y.x0, Y.z0, Y.z1),
    ...fence('z', Y.z1, YARD_GATE.x1, Y.x1),
    ...[YARD_GATE.x0, YARD_GATE.x1].map((gx) => box(0.3, 2.6, 0.3, HAZARD, gx, 1.3, Y.z1)),
    box(0.5, 1.1, 0.5, '#e5e7eb', YARD_GATE.x1 + 0.6, 0.55, Y.z1 - 0.5),
  ];
}

/** Green walkway from the tailgate to the staff door, so nobody wanders into the forklift lane. */
function walkway(): THREE.Object3D[] {
  const from = YARD_VAN.x + 1.4;
  return [paint(Y.x1 - from, 1.5, '#2f7d4f', (from + Y.x1) / 2, WALKWAY_Z), ...Array.from({ length: 5 }, (_, i) => paint(0.5, 0.14, '#e5e7eb', from + 1.2 + i * 2, WALKWAY_Z))];
}

/** The gate arm: lowered once the shuttle is in, raised while it is still on its way. */
function gateArm(open: boolean): THREE.Object3D[] {
  const length = YARD_GATE.x1 - YARD_GATE.x0 - 0.5;
  const arm = box(length, 0.1, 0.1, '#f8fafc', length / 2, 0, 0);
  const stripes = Array.from({ length: 5 }, (_, i) => box(0.4, 0.11, 0.11, '#dc2626', 0.5 + i * (length / 5), 0, 0));
  const pivot = new THREE.Group();
  pivot.add(arm, ...stripes);
  pivot.position.set(YARD_GATE.x1 - 0.2, 1, Y.z1);
  // Swing about the gate post: flat across the road when shut, pointing at the sky when open.
  pivot.rotation.set(0, Math.PI, open ? -1.3 : 0);
  return [pivot];
}

/** Arrow on the warehouse wall, pointing along it to the staff door. */
function doorSign(): THREE.Mesh {
  const sign = turn(textPlane('员工通道 →', 1.6, 0.34, { bg: '#166534', fg: '#ffffff' }), -Math.PI / 2);
  sign.position.set(Y.x1 - 0.14, 2.45, WALKWAY_Z - 2.2);
  return sign;
}

export function yardParts(gateOpen: boolean): THREE.Object3D[] {
  return [...bay(), ...edges(), ...walkway(), ...gateArm(gateOpen), doorSign()];
}

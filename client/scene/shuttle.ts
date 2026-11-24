import type * as THREE from 'three';
import { box, cyl, glass, glow, group, rbox, shiny, turn } from './kit.ts';
import type { Builder } from './rooms/types.ts';
import { FACE, decal, wheel } from './vehicles.ts';

/**
 * The away-day shuttle seen from outside: a white high-roof corporate minibus.
 * Built like the other vehicles (nose towards +x, kerb side +z) and then turned
 * to the prop convention (front faces +z), which puts the sliding door on -x.
 */
const PAINT = '#f4f6f8';
const NAVY = '#0f2a5f';
const ORANGE = '#ff7a2f';
const TRIM = '#1f2937';
const BLACK = '#0b0f17';
const CHROME = '#d1d5db';
const SEAM = '#9aa3ad';
const TINT = '#0f172a';
const HEADLIGHT = '#fff7d6';
const TAIL = '#ef4444';
const AMBER = '#fb923c';
const PLATE = { bg: '#1d4ed8', fg: '#ffffff' };
const SIDES = [-1, 1] as const;
const KERB = 1;
const STREET = -1;

/** Body envelope (metres): the prop footprint is 5.2 x 2.2, mirrors excepted. */
const NOSE = 2.5;
const TAIL_X = -2.5;
const HALF = 1;
const BELT = 1.3;
const ROOF = 2.42;
const CAB_FRONT = 1.45;
const WHEEL_R = 0.37;
const AXLES = [1.62, -1.5];
const GLASS_Y = 1.95;
const GLASS_H = 0.56;

function shell(): THREE.Object3D[] {
  const white = shiny(PAINT);
  const lean = Math.atan2(0.5, ROOF - BELT - 0.1);
  return [
    rbox(NOSE - TAIL_X, BELT - 0.36, HALF * 2, white, 0, (BELT + 0.36) / 2, 0, 0.1),
    rbox(CAB_FRONT - TAIL_X, ROOF - BELT + 0.1, HALF * 2 - 0.04, white, (CAB_FRONT + TAIL_X) / 2, (ROOF + BELT - 0.1) / 2, 0, 0.14),
    // raked windscreen with the body-coloured pillars behind it, and the short sloping bonnet
    turn(box(0.3, 1.14, HALF * 2 - 0.06, white, 1.6, 1.82, 0), 0, 0, lean),
    turn(box(0.04, 1.04, HALF * 2 - 0.3, glass(TINT, 0.82), 1.77, 1.82, 0), 0, 0, lean),
    turn(rbox(0.66, 0.1, HALF * 2 - 0.08, white, 2.18, BELT - 0.03, 0, 0.04), 0, 0, -0.14),
    box(4.5, 0.22, HALF * 2 - 0.3, BLACK, 0, 0.34, 0),
    // roof ribs
    ...[-1.9, -0.2, 0.9].map((x) => box(0.06, 0.03, HALF * 2 - 0.5, SEAM, x, ROOF + 0.045, 0)),
  ];
}

function livery(): THREE.Object3D[] {
  const stripeLength = NOSE - TAIL_X + 0.02;
  return [
    box(stripeLength, 0.2, HALF * 2 + 0.02, NAVY, 0, 1.02, 0),
    box(stripeLength, 0.07, HALF * 2 + 0.02, ORANGE, 0, 1.2, 0),
    decal('鲸跃科技  WHALE JUMP', 2.1, 0.26, { bg: PAINT, fg: NAVY, lit: false }, -1.15, 1.5, STREET * (HALF - 0.008), FACE.left),
    decal('把公司当成家 · 把班车当成床', 2.1, 0.13, { bg: NAVY, fg: '#ffffff', lit: false }, -1.15, 1.02, STREET * (HALF + 0.014), FACE.left),
    decal('外派班车 → 甲方仓库', 1.9, 0.28, { bg: ORANGE, fg: '#ffffff' }, -1.5, 1.5, KERB * (HALF - 0.008), FACE.right),
    decal('鲸跃科技', 0.8, 0.13, { bg: NAVY, fg: '#ffffff', lit: false }, 0.9, 1.02, KERB * (HALF + 0.014), FACE.right),
    decal('外派', 0.9, 0.2, { bg: BLACK, fg: AMBER }, CAB_FRONT + 0.012, ROOF - 0.2, 0, FACE.front),
  ];
}

/** Glazing all round: cab door glass, three saloon panes a side, and the pillars between them. */
function windows(): THREE.Object3D[] {
  const tint = glass(TINT, 0.82);
  const z = HALF - 0.015;
  return SIDES.flatMap((s) => [
    box(0.74, GLASS_H, 0.02, tint, 0.98, GLASS_Y, s * z),
    box(2.9, GLASS_H, 0.02, tint, -1, GLASS_Y, s * z),
    ...[-1.5, -0.5].map((x) => box(0.07, GLASS_H + 0.02, 0.03, shiny(PAINT), x, GLASS_Y, s * z)),
    box(3.8, 0.03, 0.03, TRIM, -0.55, GLASS_Y - GLASS_H / 2, s * z),
    box(3.8, 0.03, 0.03, TRIM, -0.55, GLASS_Y + GLASS_H / 2, s * z),
  ]);
}

/** Panel seams, handles, the sliding door with its rail and step on the kerb side, the fuel flap on the other. */
function doors(): THREE.Object3D[] {
  const seam = (x: number, s: number, y0 = 0.5, y1 = 2.3): THREE.Mesh => box(0.016, y1 - y0, 0.012, SEAM, x, (y0 + y1) / 2, s * (HALF + 0.002));
  const handle = (x: number, s: number): THREE.Mesh => rbox(0.16, 0.045, 0.03, TRIM, x, 1.38, s * (HALF + 0.012), 0.012);
  const z = KERB * (HALF + 0.004);
  return [
    ...SIDES.flatMap((s) => [seam(0.58, s), seam(1.38, s, 0.75), handle(0.72, s)]),
    seam(-0.62, KERB),
    handle(0.42, KERB),
    box(1.5, 0.04, 0.02, TRIM, -1.4, 1.34, z),
    box(1.2, 0.03, 0.012, SEAM, -0.02, 2.31, z),
    rbox(1.16, 0.05, 0.2, TRIM, -0.02, 0.33, KERB * (HALF + 0.06), 0.02),
    box(1.16, 0.012, 0.03, '#facc15', -0.02, 0.362, KERB * (HALF + 0.15)),
    seam(-0.62, STREET, 0.5, 1.6),
    turn(cyl(0.09, 0.09, 0.012, SEAM, -1.9, 1.02, STREET * (HALF + 0.016), 14), 0, Math.PI / 2),
  ];
}

function nose(): THREE.Object3D[] {
  const x = NOSE;
  return [
    rbox(0.24, 0.28, HALF * 2 + 0.06, TRIM, x - 0.05, 0.5, 0, 0.06),
    box(0.04, 0.34, 1.02, BLACK, x + 0.005, 0.95, 0),
    ...[0.84, 0.95, 1.06].map((y) => box(0.05, 0.028, 0.98, shiny(CHROME), x + 0.012, y, 0)),
    turn(cyl(0.1, 0.1, 0.03, shiny(CHROME), x + 0.03, 0.95, 0, 16), 0, 0, Math.PI / 2),
    turn(cyl(0.065, 0.065, 0.034, NAVY, x + 0.032, 0.95, 0, 16), 0, 0, Math.PI / 2),
    ...SIDES.flatMap((s) => [
      rbox(0.07, 0.22, 0.34, glow(HEADLIGHT), x - 0.01, 1, s * 0.72, 0.03),
      box(0.07, 0.22, 0.1, glow(AMBER), x - 0.02, 1, s * 0.94),
      turn(cyl(0.06, 0.06, 0.03, glow(HEADLIGHT), x + 0.07, 0.5, s * 0.72, 12), 0, 0, Math.PI / 2),
    ]),
    box(0.03, 0.12, 0.5, shiny(TRIM), x + 0.07, 0.36, 0),
    decal('沪A·KPI96', 0.46, 0.13, PLATE, x + 0.074, 0.5, 0, FACE.front),
    // wipers parked on the glass
    ...SIDES.map((s) => turn(box(0.02, 0.02, 0.62, BLACK, 1.99, BELT + 0.07, s * 0.42), 0, 0.12 * s)),
  ];
}

function tail(): THREE.Object3D[] {
  const x = TAIL_X;
  return [
    rbox(0.22, 0.26, HALF * 2 + 0.06, TRIM, x + 0.05, 0.5, 0, 0.06),
    box(0.03, 0.03, 1.5, shiny(CHROME), x - 0.07, 0.6, 0),
    box(0.012, 1.74, 0.016, SEAM, x - 0.002, 1.5, 0),
    ...SIDES.flatMap((s) => [
      box(0.02, 0.52, 0.72, glass(TINT, 0.82), x - 0.002, GLASS_Y, s * 0.45),
      rbox(0.05, 0.56, 0.14, glow(TAIL), x, 1.32, s * 0.9, 0.02),
      box(0.052, 0.12, 0.14, glow(AMBER), x, 1.7, s * 0.9),
      rbox(0.04, 0.05, 0.16, TRIM, x - 0.012, 1.3, s * 0.1, 0.012),
    ]),
    box(0.04, 0.05, 0.6, glow(TAIL), x, ROOF - 0.08, 0),
    decal('沪A·KPI96', 0.46, 0.13, PLATE, x - 0.066, 0.74, 0, FACE.back),
    decal('司机是实习生\n请保持车距', 0.66, 0.26, { bg: '#fde047', fg: '#111111', lit: false }, x - 0.004, 1.5, 0.42, FACE.back),
    turn(cyl(0.035, 0.035, 0.3, shiny(CHROME), x + 0.1, 0.3, -0.6, 8), 0, 0, Math.PI / 2),
  ];
}

/** Wheels under black arches, mud flaps behind the rear pair. */
function running(): THREE.Object3D[] {
  return SIDES.flatMap((s) => [
    ...AXLES.flatMap((x) => [
      turn(cyl(WHEEL_R + 0.11, WHEEL_R + 0.11, 0.05, TRIM, x, WHEEL_R + 0.02, s * (HALF - 0.012), 20), 0, Math.PI / 2),
      ...wheel(x, s * (HALF - 0.1), WHEEL_R, s, 0.24),
      turn(cyl(WHEEL_R * 0.22, WHEEL_R * 0.22, 0.03, TRIM, x, WHEEL_R, s * (HALF + 0.03), 10), 0, Math.PI / 2),
    ]),
    box(0.03, 0.26, 0.26, BLACK, AXLES[1] - WHEEL_R - 0.14, 0.3, s * (HALF - 0.14)),
  ]);
}

/** Door mirrors, the roof air-conditioner, marker lamps and the aerial. */
function fittings(): THREE.Object3D[] {
  const mirror = (s: number): THREE.Object3D[] => [
    box(0.05, 0.05, 0.2, TRIM, 1.42, 1.72, s * (HALF + 0.08)),
    rbox(0.1, 0.36, 0.17, TRIM, 1.44, 1.78, s * (HALF + 0.2), 0.03),
    box(0.012, 0.3, 0.13, shiny('#aebccb'), 1.385, 1.78, s * (HALF + 0.2)),
  ];
  return [
    ...SIDES.flatMap(mirror),
    rbox(1.5, 0.2, 1.3, '#e2e8f0', -0.95, ROOF + 0.13, 0, 0.06),
    ...[-0.36, -0.12, 0.12, 0.36].map((z) => box(1.1, 0.012, 0.1, TRIM, -0.95, ROOF + 0.235, z)),
    turn(cyl(0.3, 0.3, 0.02, TRIM, -1.35, ROOF + 0.24, 0, 16), 0),
    ...[-0.6, 0, 0.6].map((z) => box(0.05, 0.04, 0.12, glow(AMBER), CAB_FRONT - 0.1, ROOF + 0.02, z)),
    turn(cyl(0.008, 0.012, 0.6, BLACK, 0.7, ROOF + 0.28, -0.6, 6), 0, 0, 0.5),
  ];
}

export function shuttleParts(): THREE.Object3D[] {
  return [...shell(), ...livery(), ...windows(), ...doors(), ...nose(), ...tail(), ...running(), ...fittings()];
}

/** Prop builder: parked with its nose along the prop's front (+z). */
export const shuttleVan: Builder = () => [turn(group(0, 0, 0, ...shuttleParts()), -Math.PI / 2)];

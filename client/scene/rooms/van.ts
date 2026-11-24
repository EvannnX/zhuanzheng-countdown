import type * as THREE from 'three';
import { DESK_COUNT, areaById } from '../../../shared/world.ts';
import { box, cyl, glass, glow, rbox, shiny, textPlane, turn } from '../kit.ts';
import type { RoomArt } from './types.ts';
import { cockpit, seat } from './vanCabin.ts';

/** The away-day shuttle from inside. It faces -z: windscreen at z0, driver front left, sliding door on the right. */
const V = areaById('van');
const W = V.x1 - V.x0;
const D = V.z1 - V.z0;
const CX = (V.x0 + V.x1) / 2;
const CZ = (V.z0 + V.z1) / 2;
const SHELL = '#e5e7eb';
const LINING = '#f1f5f9';
const TRIM = '#374151';
const CHROME = '#cbd5e1';
const BRAND = '#ff7a2f';
const WINDOW_TINT = '#9fc4d8';
/** Underside of the van roof: the cutscene camera has to stay below it. */
export const VAN_ROOF = 1.82;
/** Side glazing runs from the sill to the head rail, low enough for seated eyes. */
const SILL = 0.84;
const HEAD = 1.52;
const REAR_SILL = 0.95;
const PILLAR_ZS = [V.z0 + 1.55, V.z0 + 2.85, V.z0 + 3.95, V.z1 - 0.05];
const DOOR = { z0: V.z0 + 1.55, z1: V.z0 + 2.85 } as const;
const RAIL_XS = [CX - 0.42, CX + 0.42];
const RAIL = { y: 1.66, z0: V.z0 + 1.7, z1: V.z1 - 0.3 } as const;

/** Both flanks: panel, window ledge, glass between the pillars and the company stripe. */
function sides(): THREE.Object3D[] {
  return [V.x0 + 0.03, V.x1 - 0.03].flatMap((x, i) => {
    const inward = i === 0 ? 1 : -1;
    return [
      box(0.06, SILL, D, SHELL, x, SILL / 2, CZ),
      box(0.012, 0.1, D, BRAND, x + inward * 0.036, 0.62, CZ),
      box(0.1, 0.03, D - 0.2, TRIM, x + inward * 0.02, SILL + 0.005, CZ),
      box(0.06, VAN_ROOF - HEAD, D, SHELL, x, (VAN_ROOF + HEAD) / 2, CZ),
      box(0.02, HEAD - SILL, D, glass(WINDOW_TINT, 0.14), x, (SILL + HEAD) / 2, CZ),
      ...PILLAR_ZS.map((z) => box(0.08, HEAD - SILL, 0.1, TRIM, x, (SILL + HEAD) / 2, z)),
    ];
  });
}

/** The sliding door on the kerb side: inset panel, handle, lit step and the sign over it. */
function slidingDoor(): THREE.Object3D[] {
  const x = V.x1 - 0.07;
  const mid = (DOOR.z0 + DOOR.z1) / 2;
  const sign = turn(textPlane('出口 EXIT · 下车请打卡', 0.9, 0.1, { bg: '#166534', fg: '#ffffff' }), -Math.PI / 2);
  sign.position.set(x + 0.006, HEAD + 0.15, mid);
  return [
    box(0.02, SILL - 0.1, DOOR.z1 - DOOR.z0 - 0.14, '#cdd3da', x, (SILL - 0.1) / 2 + 0.04, mid),
    rbox(0.03, 0.05, 0.2, TRIM, x - 0.02, 0.7, DOOR.z0 + 0.24, 0.012),
    box(0.3, 0.012, DOOR.z1 - DOOR.z0 - 0.14, '#111827', V.x1 - 0.22, 0.006, mid),
    box(0.03, 0.014, DOOR.z1 - DOOR.z0 - 0.14, '#facc15', V.x1 - 0.37, 0.007, mid),
    box(0.02, 0.03, DOOR.z1 - DOOR.z0, TRIM, x, HEAD + 0.06, mid),
    sign,
  ];
}

/** Headlining with ribs, two light strips, the air-conditioning duct and the grab rails with their straps. */
function roof(): THREE.Object3D[] {
  const railLength = RAIL.z1 - RAIL.z0;
  const railMid = (RAIL.z0 + RAIL.z1) / 2;
  const hangers = [0, 1, 2, 3].map((i) => RAIL.z0 + 0.05 + (i * (railLength - 0.1)) / 3);
  return [
    box(W + 0.1, 0.1, D + 0.1, LINING, CX, VAN_ROOF + 0.05, CZ),
    ...[1.2, 2.5, 3.8].map((o) => box(W - 0.1, 0.02, 0.05, '#d5dae0', CX, VAN_ROOF - 0.01, V.z0 + o)),
    ...[CX - 0.78, CX + 0.78].map((x) => box(0.1, 0.012, D - 1.8, glow('#fbfdf6'), x, VAN_ROOF - 0.006, CZ + 0.5)),
    rbox(0.5, 0.05, D - 1.9, '#dfe4ea', CX, VAN_ROOF - 0.025, CZ + 0.55, 0.02),
    ...[1.75, 2.85, 3.95].flatMap((o) => [-0.14, 0.14].map((side) => box(0.16, 0.008, 0.1, TRIM, CX + side, VAN_ROOF - 0.054, V.z0 + o))),
    ...RAIL_XS.flatMap((x) => [
      turn(cyl(0.016, 0.016, railLength, shiny(CHROME), x, RAIL.y, railMid, 10), 0, Math.PI / 2),
      ...hangers.map((z) => cyl(0.01, 0.01, VAN_ROOF - RAIL.y, shiny(CHROME), x, (VAN_ROOF + RAIL.y) / 2, z, 6)),
      ...hangers.slice(0, 3).map((z) => box(0.03, 0.13, 0.008, TRIM, x, RAIL.y - 0.075, z + 0.5)),
    ]),
  ];
}

/** Back wall with its window, the emergency hammer, a first-aid box and an extinguisher. */
function rear(): THREE.Object3D[] {
  const z = V.z1 - 0.03;
  const notice = turn(textPlane('紧急出口 · 敲碎玻璃前请先提 OA', 1.1, 0.1, { bg: '#b91c1c', fg: '#ffffff' }), Math.PI);
  notice.position.set(CX, HEAD + 0.15, z - 0.034);
  return [
    box(W, REAR_SILL, 0.06, SHELL, CX, REAR_SILL / 2, z),
    box(W, VAN_ROOF - HEAD, 0.06, SHELL, CX, (VAN_ROOF + HEAD) / 2, z),
    box(W - 0.3, HEAD - REAR_SILL, 0.02, glass(WINDOW_TINT, 0.16), CX, (REAR_SILL + HEAD) / 2, z),
    box(0.06, HEAD - REAR_SILL, 0.08, TRIM, CX, (REAR_SILL + HEAD) / 2, z),
    ...[V.x0 + 0.1, V.x1 - 0.1].map((x) => box(0.14, HEAD - REAR_SILL, 0.08, TRIM, x, (REAR_SILL + HEAD) / 2, z)),
    notice,
    box(0.05, 0.16, 0.03, '#dc2626', V.x0 + 0.32, HEAD + 0.14, z - 0.05),
    rbox(0.26, 0.2, 0.07, '#16a34a', CX - 0.5, 0.62, z - 0.07, 0.015),
    box(0.12, 0.035, 0.006, '#ffffff', CX - 0.5, 0.62, z - 0.107),
    box(0.035, 0.12, 0.006, '#ffffff', CX - 0.5, 0.62, z - 0.107),
    cyl(0.055, 0.055, 0.3, shiny('#dc2626'), CX + 0.5, 0.17, z - 0.12, 12),
    cyl(0.02, 0.02, 0.06, '#111827', CX + 0.5, 0.35, z - 0.12, 8),
  ];
}

/** Ribbed rubber down the aisle with yellow edges. */
function floor(): THREE.Object3D[] {
  const z0 = V.z0 + 1.5;
  const length = V.z1 - 0.1 - z0;
  return [
    box(0.5, 0.008, length, '#111827', CX, 0.004, z0 + length / 2),
    ...[-0.25, 0.25].map((o) => box(0.03, 0.01, length, '#facc15', CX + o, 0.005, z0 + length / 2)),
    ...Array.from({ length: 9 }, (_, i) => box(0.44, 0.012, 0.03, '#1f2937', CX, 0.006, z0 + 0.2 + i * 0.4)),
  ];
}

function vanDecor(): THREE.Object3D[] {
  return [...sides(), ...slidingDoor(), ...roof(), ...rear(), ...floor(), ...cockpit(VAN_ROOF), ...Array.from({ length: DESK_COUNT }, (_, i) => seat(i)).flat()];
}

export const van: RoomArt = { builders: {}, decor: vanDecor };

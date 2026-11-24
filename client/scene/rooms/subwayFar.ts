import * as THREE from 'three';
import { CONCOURSE_END_X, WALL_HEIGHT, areaById } from '../../../shared/world.ts';
import { STAFF_LOOKS, makeCharacter } from '../characters.ts';
import { box, glow, group, rbox, textPlane } from '../kit.ts';
import { hang, poster } from '../shell.ts';
import { every, rails } from './tunnel.ts';

/**
 * The other half of the station, seen across the tracks but never reached:
 * a column line between the two tracks, the uptown track and its platform.
 */
const STATION = areaById('subway');
const X0 = STATION.x0;
const X1 = STATION.x1;
const LENGTH = X1 - X0;
const MID_X = (X0 + X1) / 2;
/** z of each band, walking away from the near platform. */
const FAR = { divider: STATION.z1, track: 612.1, thirdRail: 610.7, edge: 614, back: 619 } as const;
/** Centre line of the uptown track, and the stretch of it that can be seen from the station. */
export const FAR_TRACK = { z: FAR.track, x0: X0, x1: X1 } as const;
const PLATFORM_DEPTH = FAR.back - FAR.edge;
const PLATFORM_MID_Z = (FAR.edge + FAR.back) / 2;
const IRON = '#1f5c4a';
const IRON_DARK = '#17453a';
const TILE = '#ece9df';
const MOSAIC = '#1f4f8f';
const GOLD = '#c8a24a';
const SIGN_BLACK = '#111214';
const DIVIDER_PITCH = 3;
const COLUMN_PITCH = 6;
const TABLET_PITCH = 8;
const AD_PITCH = 10;
const TUBE_PITCH = 3.4;
const WAITING_PITCH = 9;
const BENCH_PITCH = 16;

const ADS: readonly { text: string; bg: string; fg: string }[] = [
  { text: '下班方向\n本月停运', bg: '#dc2626', fg: '#fff7d6' },
  { text: '带薪休假\n了解一下\n（仅供了解）', bg: '#1e3a8a', fg: '#ffffff' },
  { text: '回家的车\n永远在\n对面', bg: '#fde047', fg: '#111111' },
];

/** I-beam columns between the two tracks: the only thing between you and the other platform. */
function divider(): THREE.Object3D[] {
  // West of the concourse wall the near track is in tunnel, with a solid wall where the columns would be.
  return every(CONCOURSE_END_X + 0.5, X1 - 1, DIVIDER_PITCH).flatMap((x) => [
    box(0.26, WALL_HEIGHT, 0.05, IRON_DARK, x, WALL_HEIGHT / 2, FAR.divider),
    ...[-1, 1].map((s) => box(0.05, WALL_HEIGHT, 0.26, IRON_DARK, x + s * 0.13, WALL_HEIGHT / 2, FAR.divider)),
    box(0.4, 0.12, 0.4, '#0f2f28', x, 0.06, FAR.divider),
  ]);
}

function trackAndSlab(): THREE.Object3D[] {
  return [
    box(LENGTH, 0.02, FAR.edge - FAR.divider + 0.4, '#141517', MID_X, 0.012, (FAR.divider + FAR.edge) / 2),
    ...rails(X0, X1, FAR.track, FAR.thirdRail),
    box(LENGTH, 0.03, PLATFORM_DEPTH, '#8f9296', MID_X, 0.016, PLATFORM_MID_Z),
    box(LENGTH, 0.012, 0.6, '#f2c230', MID_X, 0.034, FAR.edge + 0.4),
    box(LENGTH, 0.012, 0.14, '#f8fafc', MID_X, 0.034, FAR.edge + 0.08),
    box(LENGTH, 0.3, 0.1, '#050506', MID_X, 0.02, FAR.edge - 0.05),
  ];
}

function backWall(): THREE.Object3D[] {
  const tablet = (x: number): THREE.Mesh => hang(textPlane('鲸 跃 大 厦', 2.4, 0.5, { bg: MOSAIC, fg: '#ffffff', border: GOLD }), 's', FAR.back, x, 1.8, 0.03);
  return [
    box(LENGTH, WALL_HEIGHT, 0.2, TILE, MID_X, WALL_HEIGHT / 2, FAR.back + 0.1),
    box(LENGTH, 0.2, 0.02, MOSAIC, MID_X, 2.42, FAR.back - 0.012),
    ...[2.54, 2.3].map((y) => box(LENGTH, 0.03, 0.02, GOLD, MID_X, y, FAR.back - 0.014)),
    box(LENGTH, 0.14, 0.03, '#3f4348', MID_X, 0.07, FAR.back - 0.015),
    ...every(X0 + 6, X1 - 2, TABLET_PITCH).map(tablet),
    ...every(X0 + 10, X1 - 2, AD_PITCH).flatMap((x, i) => poster(ADS[i % ADS.length].text, 1.1, 1.5, { bg: ADS[i % ADS.length].bg, fg: ADS[i % ADS.length].fg, border: '#111111' }, 's', FAR.back + 0.09, x, 1.3)),
  ];
}

function ceiling(): THREE.Object3D[] {
  const depth = FAR.back - FAR.divider + 0.4;
  const midZ = (FAR.divider + FAR.back) / 2;
  return [
    box(LENGTH, 0.1, depth, '#3d4046', MID_X, WALL_HEIGHT + 0.05, midZ),
    ...every(X0 + 1.5, X1 - 1, 3.1).map((x) => box(0.3, 0.26, depth, '#2b2e33', x, WALL_HEIGHT - 0.14, midZ)),
    ...every(X0 + 2, X1 - 1, TUBE_PITCH).flatMap((x) => [box(1.5, 0.05, 0.18, '#d4d4d8', x, WALL_HEIGHT - 0.2, FAR.edge + 1), box(1.4, 0.03, 0.06, glow('#f4fbe8'), x, WALL_HEIGHT - 0.24, FAR.edge + 1)]),
  ];
}

function columnsAndSigns(): THREE.Object3D[] {
  const sign = (x: number): THREE.Object3D[] => {
    const face = textPlane('加班大道方向 Uptown', 2.6, 0.32, { bg: SIGN_BLACK, fg: '#ffffff' });
    face.rotation.y = Math.PI;
    face.position.set(x, 2.5, FAR.edge + 1.57);
    return [box(3, 0.46, 0.06, SIGN_BLACK, x, 2.5, FAR.edge + 1.6), box(3, 0.03, 0.07, '#f8fafc', x, 2.745, FAR.edge + 1.6), face];
  };
  return [
    ...every(X0 + 3, X1 - 1, COLUMN_PITCH).flatMap((x) => [box(0.34, WALL_HEIGHT, 0.34, IRON, x, WALL_HEIGHT / 2, FAR.edge + 0.9), box(0.44, 0.14, 0.44, IRON_DARK, x, 0.07, FAR.edge + 0.9)]),
    ...every(X0 + 12, X1 - 6, COLUMN_PITCH * 3).flatMap(sign),
    ...every(X0 + 8, X1 - 4, BENCH_PITCH).flatMap((x) => [rbox(2.4, 0.06, 0.5, '#b07a45', x, 0.46, FAR.back - 0.5, 0.02), rbox(2.4, 0.4, 0.05, '#b07a45', x, 0.76, FAR.back - 0.2, 0.02), ...[-1, 1].map((s) => box(0.06, 0.46, 0.46, '#6b4a2b', x + s * 1.1, 0.23, FAR.back - 0.5))]),
  ];
}

/** Commuters going the other way: they stand and stare back across the tracks. */
function waiting(): THREE.Object3D[] {
  return every(X0 + 5, X1 - 3, WAITING_PITCH).map((x, i) => {
    const look = STAFF_LOOKS[i % STAFF_LOOKS.length];
    const z = FAR.edge + 1.5 + (i % 3) * 0.9;
    return makeCharacter(look, '', x + (i % 2) * 1.3, z, Math.PI + ((i % 3) - 1) * 0.35).root;
  });
}

/** The ends: the uptown track vanishes into black, the platform stops at a tiled wall. */
function ends(): THREE.Object3D[] {
  return [X0, X1].flatMap((x) => [
    box(0.2, WALL_HEIGHT, FAR.edge - FAR.divider + 0.2, glow('#020203'), x, WALL_HEIGHT / 2, (FAR.divider + FAR.edge) / 2 + 0.1),
    box(0.2, WALL_HEIGHT, PLATFORM_DEPTH, TILE, x, WALL_HEIGHT / 2, PLATFORM_MID_Z),
  ]);
}

export function farSide(): THREE.Group {
  return group(0, 0, 0, ...divider(), ...trackAndSlab(), ...backWall(), ...ceiling(), ...columnsAndSigns(), ...waiting(), ...ends());
}

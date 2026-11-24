import * as THREE from 'three';
import { CONCOURSE_END_X, PLATFORM_EDGE_Z, SUBWAY_STAIRS, WALL_HEIGHT, areaById } from '../../../shared/world.ts';
import { box, cyl, glow, shiny, textPlane, turn } from '../kit.ts';
import { DARK, at, bin } from '../parts.ts';
import { hang, poster } from '../shell.ts';
import { ceramic } from '../textures.ts';
import { subwayMap } from '../texturesNyc.ts';
import type { Builder } from './types.ts';

/**
 * The fare-control end of the station (x0 .. CONCOURSE_END_X): a tiled wall shuts
 * it off from the track, so the booth, machines and map stand in a room of their own.
 */
const STATION = areaById('subway');
const X0 = STATION.x0;
const LENGTH = CONCOURSE_END_X - X0;
const MID_X = (X0 + CONCOURSE_END_X) / 2;
const NORTH_WALL_Z = STATION.z0;
/** The tunnel's concrete wall is 0.2 m thick on the platform side of the edge line; the tiles hang on it. */
const FARE_WALL_FACE_Z = PLATFORM_EDGE_Z - 0.2;
/** `hang` expects the centre line of a standard wall, not its face. */
const FARE_WALL_HANG_Z = FARE_WALL_FACE_Z + 0.1;
const STAIRS_MID_Z = (SUBWAY_STAIRS.z0 + SUBWAY_STAIRS.z1) / 2;
const TILE_METRES = 0.8;
const MOSAIC = '#1f4f8f';
const GOLD = '#c8a24a';
const SIGN_BLACK = '#111214';
const STAINLESS = '#c7ccd1';
const MAP = { x: 203.9, y: 1.4, w: 1.2, h: 1.5 } as const;
const TO_TRAINS = { x: 205.1, y: 2.5, length: 3.4 } as const;
const GATE_HEIGHT = 2;
const GATE_BAR_PITCH = 0.11;

const tileMap = (() => {
  let base: THREE.CanvasTexture | null = null;
  return (): THREE.CanvasTexture => {
    base ??= ceramic('#f3f1e9', '#b9b6ac', 8);
    const map = base.clone();
    map.needsUpdate = true;
    return map;
  };
})();

/** A stretch of the station's white wall tile, facing +z before it is turned by `ry`. */
export function tilePanel(length: number, height: number, x: number, y: number, z: number, ry: number): THREE.Mesh {
  const map = tileMap();
  map.repeat.set(length / TILE_METRES, height / TILE_METRES);
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(length, height), new THREE.MeshLambertMaterial({ map }));
  panel.position.set(x, y, z);
  panel.rotation.y = ry;
  panel.receiveShadow = true;
  return panel;
}

/** The wall between the concourse and the track, finished like the rest of the station. */
function fareWall(): THREE.Object3D[] {
  const z = FARE_WALL_FACE_Z;
  return [
    tilePanel(LENGTH - 0.2, WALL_HEIGHT - 0.12, MID_X, WALL_HEIGHT / 2 + 0.04, z - 0.012, Math.PI),
    box(LENGTH - 0.2, 0.2, 0.02, MOSAIC, MID_X, 2.42, z - 0.02),
    ...[2.54, 2.3].map((y) => box(LENGTH - 0.2, 0.03, 0.02, GOLD, MID_X, y, z - 0.022)),
    box(LENGTH - 0.2, 0.14, 0.03, '#3f4348', MID_X, 0.07, z - 0.02),
  ];
}

/** The framed system map every station has, with its title strip. */
function systemMap(): THREE.Object3D[] {
  const map = new THREE.Mesh(new THREE.PlaneGeometry(MAP.w, MAP.h), new THREE.MeshBasicMaterial({ map: subwayMap() }));
  const title = textPlane('线路图 Subway Map', MAP.w, 0.2, { bg: SIGN_BLACK, fg: '#ffffff' });
  const titleY = MAP.y + MAP.h / 2 + 0.12;
  return [
    hang(box(MAP.w + 0.14, MAP.h + 0.42, 0.04, shiny('#374151')), 's', FARE_WALL_HANG_Z, MAP.x, MAP.y + 0.12, 0.125),
    hang(map, 's', FARE_WALL_HANG_Z, MAP.x, MAP.y, 0.15),
    hang(title, 's', FARE_WALL_HANG_Z, MAP.x, titleY, 0.15),
    hang(box(0.5, 0.012, 0.012, glow('#ef4444')), 's', FARE_WALL_HANG_Z, MAP.x - 0.2, MAP.y - 0.3, 0.155),
  ];
}

/** Black sign over the fare line, read as you come down the stairs. */
function toTrainsSign(): THREE.Object3D[] {
  const face = textPlane('⑦ Ⓖ  进站 To Trains →\n先看屏幕 Check the board', TO_TRAINS.length - 0.3, 0.42, { bg: SIGN_BLACK, fg: '#ffffff' });
  face.rotation.y = -Math.PI / 2;
  face.position.set(TO_TRAINS.x - 0.034, TO_TRAINS.y, STAIRS_MID_Z);
  return [
    box(0.06, 0.5, TO_TRAINS.length, SIGN_BLACK, TO_TRAINS.x, TO_TRAINS.y, STAIRS_MID_Z),
    box(0.07, 0.03, TO_TRAINS.length, '#f8fafc', TO_TRAINS.x, TO_TRAINS.y + 0.265, STAIRS_MID_Z),
    face,
    ...[-1, 1].map((s) => box(0.03, 0.26, 0.03, DARK, TO_TRAINS.x, TO_TRAINS.y + 0.4, STAIRS_MID_Z + s * (TO_TRAINS.length / 2 - 0.2))),
  ];
}

function wallDressing(): THREE.Object3D[] {
  const fares = textPlane('售票｜充值 Fares', 2, 0.26, { bg: SIGN_BLACK, fg: '#ffffff' });
  return [
    hang(fares, 'n', NORTH_WALL_Z, 202.95, 2.1, 0.125),
    ...poster('周末停运\n平日延误', 0.8, 1.1, { bg: '#fde047', fg: '#111111', border: '#111111' }, 'n', NORTH_WALL_Z, 204.85, 1.4),
    ...poster('看好工牌\n少看手机', 0.9, 1.2, { bg: '#0f766e', fg: '#ffffff', border: '#111111' }, 's', FARE_WALL_HANG_Z, 205.5, 1.4),
    // help point: the blue light nobody has ever pressed
    hang(box(0.2, 0.5, 0.06, shiny(STAINLESS)), 's', FARE_WALL_HANG_Z, 202.75, 1.35, 0.13),
    hang(box(0.12, 0.05, 0.02, glow('#3b82f6')), 's', FARE_WALL_HANG_Z, 202.75, 1.66, 0.14),
    hang(box(0.07, 0.07, 0.02, glow('#ef4444')), 's', FARE_WALL_HANG_Z, 202.75, 1.3, 0.165),
  ];
}

/** Locked exit gate beside the fare line: steel bars and a red push bar that sets off the alarm. */
export const serviceGate: Builder = (w, d) => {
  const half = d / 2;
  const bars = Array.from({ length: Math.floor((d - 0.2) / GATE_BAR_PITCH) + 1 }, (_, i) => cyl(0.012, 0.012, GATE_HEIGHT - 0.1, shiny(STAINLESS), 0, GATE_HEIGHT / 2, -half + 0.1 + i * GATE_BAR_PITCH, 6));
  const label = (side: number): THREE.Mesh => {
    const face = turn(textPlane('紧急出口 EXIT', d - 0.3, 0.26, { bg: '#b91c1c', fg: '#ffffff' }), (side * Math.PI) / 2);
    face.position.set(side * 0.034, 1.05, 0);
    return face;
  };
  return [
    ...[-1, 1].map((s) => box(w, GATE_HEIGHT + 0.1, 0.08, shiny(STAINLESS), 0, (GATE_HEIGHT + 0.1) / 2, s * (half - 0.04))),
    ...[0.08, GATE_HEIGHT].map((y) => box(0.05, 0.05, d, shiny(STAINLESS), 0, y, 0)),
    ...bars,
    box(0.06, 0.3, d - 0.26, '#b91c1c', 0, 1.05, 0),
    label(-1),
    label(1),
    box(0.1, 0.14, 0.1, glow('#ef4444'), 0, GATE_HEIGHT + 0.14, half - 0.1),
  ];
};

/** Everything that makes the west end read as a fare-control room rather than a bare stretch of platform. */
export function concourse(): THREE.Object3D[] {
  return [
    ...fareWall(),
    ...systemMap(),
    ...toTrainsSign(),
    ...wallDressing(),
    at(204.2, 600.42, 0, bin('#1f3d2b')),
    at(202.65, 605.4, 0, bin('#1f3d2b')),
  ];
}

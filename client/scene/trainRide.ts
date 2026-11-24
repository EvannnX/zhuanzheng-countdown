import * as THREE from 'three';
import { WALL_HEIGHT, areaById } from '../../shared/world.ts';
import { STAFF_LOOKS, makeCharacter } from './characters.ts';
import { fuse } from './fuse.ts';
import { box, glass, glow, group, rbox, shiny, textPlane } from './kit.ts';
import { CAR_DOORS } from './rooms/train.ts';
import { ceramic } from './textures.ts';

const CAR = areaById('train');
/** The platform the car is standing at, in the car's own coordinates: it reaches further ahead (+x) than behind. */
const STATION = { x0: CAR.x0 - 24, x1: CAR.x1 + 30, wallZ: CAR.z0 - 4.6, edgeZ: CAR.z0 - 0.05 } as const;
const STATION_LENGTH = STATION.x1 - STATION.x0;
const STATION_MID_X = (STATION.x0 + STATION.x1) / 2;
const PLATFORM_DEPTH = STATION.edgeZ - STATION.wallZ;
const PLATFORM_MID_Z = (STATION.edgeZ + STATION.wallZ) / 2;
/** Tunnel wall faces either side of the car once it has left the station. */
const TUNNEL_NORTH_Z = CAR.z0 - 0.86;
const TUNNEL_SOUTH_Z = CAR.z1 + 0.81;
const TUNNEL_LENGTH = 90;
/** The station stops sliding once the tunnel wall behind it covers the whole car; the lamps keep going. */
const MAX_SLIDE = STATION.x1 - CAR.x0 + 12;
const COLUMN_PITCH = 6.8;
const COLUMN_FIRST_X = CAR_DOORS.xs[0] - COLUMN_PITCH / 2 - COLUMN_PITCH * 3;
const DIVIDER_PITCH = 3;
const TABLET_PITCH = 8;
const TUBE_PITCH = 3.4;
const TILE_METRES = 0.8;

const CRUISE_SPEED = 16;
/** Seconds the train takes to reach cruising speed after the doors shut. */
const ACCELERATE_SECONDS = 3.5;
/** The leaves start to close this long before departure. */
const DOOR_CLOSE_SECONDS = 1.4;
const DOOR_SLIDE = CAR_DOORS.leaf - 0.05;
const LAMP_PITCH = 6;
const LAMP_COUNT = 10;
const LAMP_LOOP = LAMP_PITCH * LAMP_COUNT;
const LAMP_START_X = CAR.x0 - 20;
const RIBS_PER_LAMP = 2;

const IRON = '#1f5c4a';
const IRON_DARK = '#17453a';
const MOSAIC = '#1f4f8f';
const GOLD = '#c8a24a';
const SOOT = '#050506';
const STATION_NAME = '鲸 跃 大 厦';

/** What the server says about the vehicle you are standing in. */
export interface RideState {
  readonly rolling: boolean;
  /** Seconds until the doors shut and the train leaves. */
  readonly departIn: number;
}

export interface TrainRide {
  readonly root: THREE.Group;
  /** Call every frame; `isAboard` says whether the car is the place being drawn. */
  update(dt: number, isAboard: boolean, ride: RideState): void;
  /** 0 standing at the platform … 1 at full speed: how hard the car should sway and rumble. */
  motion(): number;
}

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
const smooth = (v: number): number => v * v * (3 - 2 * v);
const every = (from: number, to: number, pitch: number): number[] => Array.from({ length: Math.max(0, Math.floor((to - from) / pitch) + 1) }, (_, i) => from + i * pitch);
const wrap = (v: number, loop: number): number => ((v % loop) + loop) % loop;

function tiledWall(): THREE.Mesh {
  const map = ceramic('#f3f1e9', '#b9b6ac', 8);
  map.repeat.set(STATION_LENGTH / TILE_METRES, WALL_HEIGHT / TILE_METRES);
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(STATION_LENGTH, WALL_HEIGHT), new THREE.MeshBasicMaterial({ map, color: '#c9c9c9' }));
  wall.position.set(STATION_MID_X, WALL_HEIGHT / 2, STATION.wallZ + 0.01);
  return wall;
}

/** Floor, warning strip, tiled back wall with the station name, ceiling and lights. */
function platformShell(): THREE.Object3D[] {
  const tablet = (x: number): THREE.Mesh => {
    const plate = textPlane(STATION_NAME, 2.4, 0.5, { bg: MOSAIC, fg: '#ffffff', border: GOLD });
    plate.position.set(x, 1.5, STATION.wallZ + 0.03);
    return plate;
  };
  return [
    box(STATION_LENGTH, 0.1, PLATFORM_DEPTH, glow('#8a8d91'), STATION_MID_X, -0.05, PLATFORM_MID_Z),
    box(STATION_LENGTH, 0.012, 0.6, glow('#e0b42c'), STATION_MID_X, 0.007, STATION.edgeZ - 0.5),
    box(STATION_LENGTH, 0.012, 0.14, glow('#e8eaec'), STATION_MID_X, 0.007, STATION.edgeZ - 0.1),
    tiledWall(),
    box(STATION_LENGTH, 0.2, 0.02, glow(MOSAIC), STATION_MID_X, 2.42, STATION.wallZ + 0.02),
    ...[2.54, 2.3].map((y) => box(STATION_LENGTH, 0.03, 0.02, glow(GOLD), STATION_MID_X, y, STATION.wallZ + 0.022)),
    box(STATION_LENGTH, 0.14, 0.03, glow('#3f4348'), STATION_MID_X, 0.07, STATION.wallZ + 0.02),
    ...every(STATION.x0 + 3, STATION.x1 - 2, TABLET_PITCH).map(tablet),
    box(STATION_LENGTH, 0.1, PLATFORM_DEPTH + 1, glow('#26282c'), STATION_MID_X, WALL_HEIGHT + 0.05, PLATFORM_MID_Z + 0.5),
    ...every(STATION.x0 + 2, STATION.x1 - 1, TUBE_PITCH).flatMap((x) => [box(1.5, 0.05, 0.18, glow('#9a9ca0'), x, WALL_HEIGHT - 0.2, PLATFORM_MID_Z), box(1.4, 0.03, 0.06, glow('#f4fbe8'), x, WALL_HEIGHT - 0.24, PLATFORM_MID_Z)]),
    ...[STATION.x0, STATION.x1].map((x) => box(0.3, WALL_HEIGHT, PLATFORM_DEPTH + 0.6, glow('#c4c2ba'), x, WALL_HEIGHT / 2, PLATFORM_MID_Z - 0.3)),
  ];
}

/** Columns standing between the car doors, a bench, a bin and the people who did not squeeze on. */
function platformFurniture(): THREE.Object3D[] {
  const column = (x: number): THREE.Object3D[] => [box(0.4, WALL_HEIGHT, 0.4, glow(IRON), x, WALL_HEIGHT / 2, STATION.edgeZ - 0.9), box(0.5, 0.14, 0.5, glow(IRON_DARK), x, 0.07, STATION.edgeZ - 0.9)];
  const benchX = CAR_DOORS.xs[1] + 3.6;
  const benchZ = STATION.wallZ + 0.45;
  const left = [
    { x: CAR_DOORS.xs[0] + 1.6, z: STATION.edgeZ - 1.9, yaw: 0.3 },
    { x: CAR_DOORS.xs[2] - 2.3, z: STATION.edgeZ - 2.6, yaw: -0.4 },
  ];
  return [
    ...every(COLUMN_FIRST_X, STATION.x1 - 1, COLUMN_PITCH).flatMap(column),
    rbox(2.4, 0.06, 0.5, glow('#b07a45'), benchX, 0.46, benchZ, 0.02),
    rbox(2.4, 0.4, 0.05, glow('#b07a45'), benchX, 0.76, benchZ - 0.3, 0.02),
    ...[-1, 1].map((s) => box(0.06, 0.46, 0.46, glow('#6b4a2b'), benchX + s * 1.1, 0.23, benchZ)),
    ...left.map((p, i) => makeCharacter(STAFF_LOOKS[(i + 3) % STAFF_LOOKS.length], '', p.x, p.z, p.yaw).root),
  ];
}

/** Dark walls that take over from the station: the bore ahead on the platform side, the divider columns on the other. */
function tunnelWalls(): THREE.Object3D[] {
  const boreMid = STATION.x1 + TUNNEL_LENGTH / 2;
  return [
    box(TUNNEL_LENGTH, WALL_HEIGHT, 0.1, glow(SOOT), boreMid, WALL_HEIGHT / 2, TUNNEL_NORTH_Z - 0.05),
    box(0.4, WALL_HEIGHT, 0.5, glow(IRON_DARK), STATION.x1 + 0.2, WALL_HEIGHT / 2, TUNNEL_NORTH_Z - 0.2),
    ...every(STATION.x0, STATION.x1, DIVIDER_PITCH).map((x) => box(0.26, WALL_HEIGHT, 0.22, glow('#2a7a62'), x, WALL_HEIGHT / 2, TUNNEL_SOUTH_Z - 0.3)),
  ];
}

interface Passing {
  readonly root: THREE.Group;
  /** Where it sits in the loop before the train has moved. */
  readonly offset: number;
}

/** One lamp with its pool of light, and the wall ribs up to the next lamp, on both tunnel walls. */
function passingUnit(index: number): Passing {
  const side = (z: number, out: number): THREE.Object3D[] => [
    box(2.6, 1.7, 0.02, glow('#1d1b16'), 0, 1.45, z),
    box(1.5, 1.1, 0.02, glow('#3a3421'), 0, 1.55, z + out * 0.006),
    box(0.6, 0.12, 0.05, glow('#ffe9a8'), 0, 1.75, z + out * 0.03),
    ...Array.from({ length: RIBS_PER_LAMP }, (_, i) => box(0.3, WALL_HEIGHT, 0.04, glow('#22262c'), (i + 0.5) * (LAMP_PITCH / RIBS_PER_LAMP) + 0.4, WALL_HEIGHT / 2, z)),
    ...[1.2, 1.32].map((y) => box(LAMP_PITCH, 0.04, 0.03, glow('#2c3036'), LAMP_PITCH / 2, y, z + out * 0.01)),
  ];
  return { root: fuse([...side(TUNNEL_NORTH_Z + 0.02, 1), ...side(TUNNEL_SOUTH_Z - 0.02, -1)]), offset: index * LAMP_PITCH };
}

interface Leaf {
  readonly mesh: THREE.Group;
  readonly home: number;
  readonly side: number;
}

/** The platform-side doors: each leaf slides away from the middle of its doorway, outside the car wall. */
function doorLeaves(): Leaf[] {
  const z = CAR_DOORS.wallZ - 0.07;
  return CAR_DOORS.xs.flatMap((x) =>
    [-1, 1].map((side): Leaf => {
      const home = x + (side * CAR_DOORS.leaf) / 2;
      const mesh = group(home, 0, z, box(CAR_DOORS.leaf, CAR_DOORS.height, 0.04, shiny('#aeb4ba'), 0, CAR_DOORS.height / 2, 0), box(0.36, 0.7, 0.05, glass('#9fb4c4', 0.35), 0, 1.4, 0), box(0.03, CAR_DOORS.height, 0.05, '#1f2937', (-side * CAR_DOORS.leaf) / 2, CAR_DOORS.height / 2, 0));
      return { mesh, home, side };
    }),
  );
}

/** Speed after `dt` seconds of pulling away (or of standing still). */
function nextSpeed(speed: number, rolling: boolean, dt: number): number {
  if (!rolling) return 0;
  return Math.min(CRUISE_SPEED, speed + (CRUISE_SPEED / ACCELERATE_SECONDS) * dt);
}

/**
 * The view from inside the metro car. Until the ride starts the car stands at the
 * platform with its doors open; then the doors shut, the station slides away and
 * tunnel lamps streak past, slowly at first.
 */
export function makeTrainRide(): TrainRide {
  const station = fuse([...platformShell(), ...platformFurniture(), ...tunnelWalls()]);
  const passing = Array.from({ length: LAMP_COUNT }, (_, i) => passingUnit(i));
  const leaves = doorLeaves();
  const root = group(0, 0, 0, station, ...passing.map((p) => p.root), ...leaves.map((l) => l.mesh));
  root.visible = false;
  let speed = 0;
  let travelled = 0;

  const place = (open: number): void => {
    const slide = Math.min(travelled, MAX_SLIDE);
    station.position.x = -slide;
    const tunnelFrom = STATION.x1 - slide;
    for (const unit of passing) {
      const x = LAMP_START_X + wrap(unit.offset - travelled, LAMP_LOOP);
      unit.root.position.x = x;
      unit.root.visible = x >= tunnelFrom;
    }
    for (const leaf of leaves) leaf.mesh.position.x = leaf.home + leaf.side * open * DOOR_SLIDE;
  };

  return {
    root,
    update(dt, isAboard, ride) {
      root.visible = isAboard;
      if (!isAboard) {
        speed = 0;
        travelled = 0;
        return;
      }
      speed = nextSpeed(speed, ride.rolling, dt);
      travelled += speed * dt;
      place(ride.rolling ? 0 : smooth(clamp01(ride.departIn / DOOR_CLOSE_SECONDS)));
    },
    motion: () => speed / CRUISE_SPEED,
  };
}

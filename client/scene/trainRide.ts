import * as THREE from 'three';
import { TRAIN } from '../../shared/hazards.ts';
import type { Ride } from '../../shared/subwayLines.ts';
import { WALL_HEIGHT, areaById } from '../../shared/world.ts';
import { getLang, tr } from '../i18n.ts';
import { stopLabel } from '../subwayText.ts';
import { drawText, liveSign } from './liveSign.ts';
import type { LiveSign } from './liveSign.ts';
import { STAFF_LOOKS, makeCharacter } from './characters.ts';
import { fuse } from './fuse.ts';
import { box, glass, glow, group, rbox, shiny } from './kit.ts';
import { CAR_DISPLAY, CAR_DOORS } from './rooms/train.ts';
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
/** Dark wall modelled either side of the station: longer than the furthest the station ever slides. */
const TUNNEL_LENGTH = 130;
const COLUMN_PITCH = 6.8;
const COLUMN_FIRST_X = CAR_DOORS.xs[0] - COLUMN_PITCH / 2 - COLUMN_PITCH * 3;
const DIVIDER_PITCH = 3;
const TABLET_PITCH = 8;
const TUBE_PITCH = 3.4;
const TILE_METRES = 0.8;

/** Seconds the leaves take to slide, inside the window in which the doors count as open (the platform's view agrees). */
const DOOR_SECONDS = 0.7;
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
const TABLET_SIZE = { w: 2.4, h: 0.5 } as const;
const DISPLAY_GAP = 0.035;

export interface TrainRide {
  readonly root: THREE.Group;
  /** Call every frame; `ride` is the timetable's word on the train being ridden, or null when not aboard. */
  update(ride: Ride | null): void;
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
function platformShell(name: LiveSign): THREE.Object3D[] {
  const tablet = (x: number): THREE.Mesh => {
    const plate = name.plane();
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

/** Dark walls that take over from the station at both ends: the bore on the platform side, the divider columns on the other. */
function tunnelWalls(): THREE.Object3D[] {
  const bore = (mid: number): THREE.Mesh => box(TUNNEL_LENGTH, WALL_HEIGHT, 0.1, glow(SOOT), mid, WALL_HEIGHT / 2, TUNNEL_NORTH_Z - 0.05);
  return [
    bore(STATION.x1 + TUNNEL_LENGTH / 2),
    bore(STATION.x0 - TUNNEL_LENGTH / 2),
    ...[STATION.x0 - 0.2, STATION.x1 + 0.2].map((x) => box(0.4, WALL_HEIGHT, 0.5, glow(IRON_DARK), x, WALL_HEIGHT / 2, TUNNEL_NORTH_Z - 0.2)),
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

/** 0 shut … 1 open, from how long the doors have been open and how soon they shut. */
function doorOpenness(ride: Ride): number {
  if (!ride.doorsOpen) return 0;
  const sinceOpen = TRAIN.open - TRAIN.arrive - ride.closesIn;
  return smooth(clamp01(Math.min(sinceOpen, ride.closesIn) / DOOR_SECONDS));
}

const tabletText = (station: number): string => (getLang() === 'zh' ? [...stopLabel(station)].join(' ') : stopLabel(station));
const displayText = (ride: Ride): string => `${tr(ride.doorsOpen ? '本站' : '下一站')}  ${stopLabel(ride.nextStop)}`;

/** The next-stop display across the middle of the car, one face towards each end. */
function carDisplay(sign: LiveSign): THREE.Mesh[] {
  return [-1, 1].map((side) => {
    const face = sign.plane();
    face.position.set(CAR_DISPLAY.x + side * DISPLAY_GAP, CAR_DISPLAY.y, CAR_DISPLAY.z);
    face.rotation.y = (side * Math.PI) / 2;
    return face;
  });
}

/**
 * The view from inside the metro car, driven entirely by the timetable: the
 * station outside slides away as the train pulls out, tunnel lamps streak past,
 * and the next station (with its own name on the wall) slides in and stops.
 */
export function makeTrainRide(): TrainRide {
  const name = liveSign(TABLET_SIZE.w, TABLET_SIZE.h);
  const display = liveSign(CAR_DISPLAY.w, CAR_DISPLAY.h);
  const station = fuse([...platformShell(name), ...platformFurniture(), ...tunnelWalls()]);
  const passing = Array.from({ length: LAMP_COUNT }, (_, i) => passingUnit(i));
  const leaves = doorLeaves();
  const root = group(0, 0, 0, station, ...passing.map((p) => p.root), ...leaves.map((l) => l.mesh), ...carDisplay(display));
  root.visible = false;

  const place = (ride: Ride): void => {
    station.position.x = -ride.offset;
    const from = STATION.x0 - ride.offset;
    const to = STATION.x1 - ride.offset;
    for (const unit of passing) {
      const x = LAMP_START_X + wrap(unit.offset - ride.travelled, LAMP_LOOP);
      unit.root.position.x = x;
      // Lamps only show where there is tunnel, not where the platform is.
      unit.root.visible = x >= to || x + LAMP_PITCH <= from;
    }
    const open = doorOpenness(ride);
    for (const leaf of leaves) leaf.mesh.position.x = leaf.home + leaf.side * open * DOOR_SLIDE;
  };

  return {
    root,
    update(ride) {
      root.visible = ride !== null;
      if (!ride) return;
      place(ride);
      name.show(tabletText(ride.near), drawText(tabletText(ride.near), { bg: MOSAIC, fg: '#ffffff', border: GOLD }));
      display.show(displayText(ride), drawText(displayText(ride), { bg: '#050505', fg: '#fb923c' }));
    },
  };
}

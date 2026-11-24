import * as THREE from 'three';
import { areaById } from '../../shared/world.ts';
import { towerGeometry } from './exterior.ts';
import { fuse } from './fuse.ts';
import { ball, box, cyl, glow, group, mat, pick, rbox, shiny, textPlane, turn } from './kit.ts';
import { steeringWheel } from './rooms/vanCabin.ts';
import { currentSwing } from './steer.ts';
import { facade } from './textures.ts';
import { CAB_YELLOW, makeBus, makeCar } from './vehicles.ts';

/**
 * The street the shuttle drives down, seen through its windows. The van never
 * moves: the street is cut into tiles that slide towards it and wrap round far
 * behind. Everything here is in "road space": x across the street from the
 * van's centre line, z along it (negative is ahead), y up from the asphalt.
 */
const CRUISE = 16;
const PICKUP = 1.4;
const TILE = 48;
const TILES = 5;
const LOOP = TILE * TILES;
const AHEAD = 200;
/** The cabin floor rides this far above the road. */
const ROAD_DROP = 0.55;
const SWAY = 0.2;
const WHEEL_LOCK = 1.5;
const WHEEL_TREMBLE = 0.03;
const X = { centre: -1.9, edge: 1.9, kerbR: 5.4, kerbL: -5.6, walk: 4.2 } as const;
const FRONT_R = X.kerbR + X.walk;
const FRONT_L = X.kerbL - X.walk;
const CROSS = 8;
const BLOCK = { depth: 14, length: 19.4 } as const;
const STREET = { length: AHEAD + 120, mid: -70 } as const;
const ASPHALT = '#3a3d42';
const PAVING = '#b9bdc2';
const GRANITE = '#8b8f94';
const PAINT = '#e5e7eb';
const YELLOW = '#facc15';
const IRON = '#1c1c1e';
const PAINT_Y = 0.006;
const HEIGHTS = [18, 30, 22, 42, 26, 34];
const SHOPS = [
  { text: 'DELI 熟食', bg: '#166534' }, { text: '咖啡 COFFEE', bg: '#7c2d12' }, { text: '打印 · 复印', bg: '#1d4ed8' }, { text: '$1 PIZZA', bg: '#b91c1c' },
  { text: '洗衣 LAUNDRY', bg: '#6d28d9' }, { text: '24H 便利店', bg: '#0f766e' }, { text: '房产中介', bg: '#a16207' }, { text: '健身 GYM', bg: '#111827' },
];
const ONCOMING = { x: -3.75, speed: 11 } as const;
const NEARSIDE = { x: 3.65, speed: -12.5 } as const;
const LEAD = { gap: 26, drift: 7, rate: 0.35 } as const;

/**
 * Road paint is a flat sheet, not a thin box: the edge-on side faces of a long
 * box running past the camera rasterise as hairlines over whatever is in front.
 */
function paintStrip(w: number, d: number, color: string, x: number, z: number): THREE.Mesh {
  const strip = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), mat(color));
  strip.position.set(x, PAINT_Y, z);
  return strip;
}

const wrap = (along: number): number => (((along % LOOP) + LOOP) % LOOP) - AHEAD;

function facades(): THREE.Material[] {
  const tones: readonly (readonly [string, string, number])[] = [['#8f5b45', '#27333f', 33], ['#b8ad98', '#33475a', 57], ['#9aa5b1', '#3f6f8f', 71], ['#a8846a', '#2b3a48', 19]];
  return tones.map(([wall, glassTone, seed]) => new THREE.MeshLambertMaterial({ map: facade(wall, glassTone, seed) }));
}

/** The parts that never slide: asphalt, sidewalks and the city the street runs into. */
function street(walls: readonly THREE.Material[]): THREE.Object3D[] {
  const { length, mid } = STREET;
  const tower = (x: number, w: number, h: number, wall: THREE.Material): THREE.Mesh => {
    const m = new THREE.Mesh(towerGeometry(w, h, 16), wall);
    m.position.set(x, h / 2, -AHEAD - 40);
    return m;
  };
  return [
    box(90, 0.02, length, ASPHALT, 0, -0.01, mid),
    ...[X.kerbR + X.walk / 2, X.kerbL - X.walk / 2].map((x) => box(X.walk, 0.16, length, PAVING, x, 0.08, mid)),
    ...[X.kerbR + 0.1, X.kerbL - 0.1].map((x) => box(0.2, 0.17, length, GRANITE, x, 0.085, mid)),
    tower(-30, 34, 60, walls[1]),
    tower(0, 26, 84, walls[2]),
    tower(30, 34, 52, walls[0]),
  ];
}

/** A junction: the side street cutting through both sidewalks, the zebra, the stop line and the signal over our lanes. */
function junction(): THREE.Object3D[] {
  const bars = Math.floor(X.kerbR - X.kerbL - 0.6);
  const head = (x: number): THREE.Object3D[] => [
    rbox(0.34, 1, 0.3, '#c9a400', x, 5.4, 0, 0.05),
    ...['#3b1111', '#3b300a', '#22c55e'].map((c, i) => turn(cyl(0.11, 0.11, 0.03, glow(c), x, 5.72 - i * 0.32, 0.16, 12), 0, Math.PI / 2)),
  ];
  return [
    ...[X.kerbR + 15.1, X.kerbL - 15.1].map((x) => box(30, 0.175, CROSS, ASPHALT, x, 0.0875, CROSS / 2)),
    ...Array.from({ length: bars }, (_, i) => paintStrip(0.5, 2.8, PAINT, X.kerbL + 0.8 + i, CROSS + 2)),
    paintStrip(X.kerbR - X.centre - 0.4, 0.3, PAINT, (X.kerbR + X.centre) / 2, CROSS + 4.2),
    group(
      0, 0, CROSS + 4.6,
      cyl(0.1, 0.14, 6.4, shiny(IRON), X.kerbR + 0.6, 3.2, 0, 10),
      box(X.kerbR + 0.6, 0.14, 0.14, shiny(IRON), (X.kerbR + 0.6) / 2, 6.1, 0),
      ...head(0),
      ...head(NEARSIDE.x),
    ),
    ...Array.from({ length: 6 }, (_, k) => paintStrip(0.14, 2.4, PAINT, X.edge, CROSS + 9 + k * 6)),
    // double yellow between us and the oncoming lane, broken at the junction
    ...[-0.1, 0.1].map((o) => paintStrip(0.1, TILE - CROSS - 4.4, YELLOW, X.centre + o, (TILE + CROSS + 4.4) / 2)),
  ];
}

/** Two buildings on one side of a tile, each with a shopfront, an awning and a sign over the door. */
function block(tile: number, side: 1 | -1, walls: readonly THREE.Material[]): THREE.Object3D[] {
  const front = side === 1 ? FRONT_R : FRONT_L;
  return [0, 1].flatMap((n) => {
    const seed = tile * 4 + n * 2 + (side === 1 ? 0 : 1);
    const height = pick(HEIGHTS, seed * 5 + 1);
    const z = CROSS + 0.4 + BLOCK.length / 2 + n * (BLOCK.length + 0.4);
    const shop = pick(SHOPS, seed * 3);
    const body = new THREE.Mesh(towerGeometry(BLOCK.depth, height, BLOCK.length), pick(walls, seed));
    body.position.set(front + side * (BLOCK.depth / 2), height / 2, z);
    const sign = turn(textPlane(shop.text, 5.2, 0.8, { bg: shop.bg, fg: '#ffffff' }), -side * (Math.PI / 2));
    sign.position.set(front - side * 0.27, 4, z + 2.4);
    return [
      body,
      box(0.24, 3.4, BLOCK.length - 0.8, shiny('#1f2937'), front - side * 0.12, 1.7, z),
      box(0.28, 2.3, 1.5, glow('#fde9b0'), front - side * 0.12, 1.31, z + 2.4),
      box(0.3, 1.5, 4.4, glow('#cfe3ee'), front - side * 0.12, 1.75, z - 4),
      turn(box(1.4, 0.08, 6, shop.bg, front - side * 0.8, 3.15, z - 4), 0, 0, side * 0.28),
      sign,
    ];
  });
}

/** Kerbside furniture for one side of a tile: lamps, trees in their pits, a hydrant or a mailbox. */
function kerbside(tile: number, side: 1 | -1): THREE.Object3D[] {
  const kerb = side === 1 ? X.kerbR : X.kerbL;
  const x = kerb + side * 0.7;
  const lamp = (z: number): THREE.Object3D[] => [
    cyl(0.08, 0.12, 7, shiny('#4b5563'), x, 3.58, z, 10),
    box(2, 0.1, 0.1, shiny('#4b5563'), x - side, 7, z),
    rbox(0.7, 0.12, 0.3, shiny('#4b5563'), x - side * 1.9, 6.92, z, 0.04),
    box(0.5, 0.03, 0.2, glow('#fff3c4'), x - side * 1.9, 6.85, z),
  ];
  const tree = (z: number): THREE.Object3D[] => [
    box(1.2, 0.18, 1.2, '#4b3a2a', x + side * 0.3, 0.09, z),
    cyl(0.1, 0.14, 2.4, '#7c5a3c', x + side * 0.3, 1.36, z, 8),
    ball(1.2, '#3f9a55', x + side * 0.3, 3.5, z),
    ball(0.8, '#4fae66', x + side * 0.8, 3, z + 0.4),
  ];
  const extra = (tile + (side === 1 ? 0 : 1)) % 2 === 0
    ? [cyl(0.12, 0.14, 0.6, shiny('#b91c1c'), x, 0.46, 26, 10), ball(0.13, shiny('#b91c1c'), x, 0.78, 26)]
    : [rbox(0.55, 1, 0.5, shiny('#1d4ed8'), x + side * 0.2, 0.81, 38, 0.12)];
  return [...[20, 44].flatMap(lamp), ...[14, 32].flatMap(tree), ...extra];
}

function tile(index: number, walls: readonly THREE.Material[]): THREE.Group {
  return fuse([...junction(), ...block(index, 1, walls), ...block(index, -1, walls), ...kerbside(index, 1), ...kerbside(index, -1)]);
}

interface Mover {
  readonly node: THREE.Group;
  readonly offset: number;
  /** Metres per second along the street, positive towards the van's tail. */
  readonly speed: number;
}

/** Vehicle models face +x; `towards` turns them to drive at the van (+z) or away from it. */
function mover(node: THREE.Group, x: number, towards: boolean, offset: number, speed: number): Mover {
  node.rotation.set(0, towards ? -Math.PI / 2 : Math.PI / 2, 0);
  node.position.x = x;
  return { node, offset, speed };
}

function otherTraffic(): Mover[] {
  const oncoming = [makeCar(CAB_YELLOW, 0), makeCar('#94a3b8', 1), makeBus(), makeCar('#111827', 2), makeCar(CAB_YELLOW, 1)];
  const nearside = [makeCar('#f8fafc', 3), makeCar(CAB_YELLOW, 2), makeCar('#94a3b8', 4)];
  return [
    ...oncoming.map((node, i) => mover(node, ONCOMING.x, true, (i * LOOP) / oncoming.length + 11, ONCOMING.speed)),
    ...nearside.map((node, i) => mover(node, NEARSIDE.x, false, (i * LOOP) / nearside.length + 150, NEARSIDE.speed)),
  ];
}

export interface VanRoad {
  readonly root: THREE.Group;
  update(t: number, rolling: boolean): void;
}

export function makeVanRoad(): VanRoad {
  const v = areaById('van');
  const walls = facades();
  const tiles = Array.from({ length: TILES }, (_, i) => tile(i, walls));
  const movers = otherTraffic();
  const lead = mover(makeCar(CAB_YELLOW, 0), 0, false, 0, 0).node;
  const world = group((v.x0 + v.x1) / 2, -ROAD_DROP, v.z0 + 1, ...street(walls), ...tiles, ...movers.map((m) => m.node), lead);
  const wheel = steeringWheel();
  let last = 0;
  let speed = 0;
  let travelled = 0;
  let clock = 0;
  return {
    root: group(0, 0, 0, world, wheel.root),
    update(t, rolling) {
      const dt = Math.min(0.1, Math.max(0, t - last));
      last = t;
      speed += ((rolling ? CRUISE : 0) - speed) * Math.min(1, dt * PICKUP);
      travelled = (travelled + speed * dt) % LOOP;
      clock += dt;
      const pace = speed / CRUISE;
      tiles.forEach((piece, i) => (piece.position.z = wrap(i * TILE + travelled)));
      for (const m of movers) m.node.position.z = wrap(m.offset + travelled + clock * m.speed);
      lead.position.z = -LEAD.gap - LEAD.drift * Math.sin(clock * LEAD.rate) * pace;
      const swing = currentSwing();
      world.rotation.y = swing * SWAY;
      wheel.spin.rotation.z = -swing * WHEEL_LOCK + Math.sin(clock * 1.3) * WHEEL_TREMBLE * pace;
    },
  };
}

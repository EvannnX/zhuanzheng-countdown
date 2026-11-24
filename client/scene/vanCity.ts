import * as THREE from 'three';
import { inRect, inflate } from '../../shared/geometry.ts';
import type { Rect } from '../../shared/geometry.ts';
import { CROSSINGS } from '../../shared/vanPhysics.ts';
import { NODES, OBSTACLES, ROADS, ROAD_WIDTH, degree, nodeById } from '../../shared/vanRoute.ts';
import type { Road } from '../../shared/vanRoute.ts';
import { WAREHOUSE_YARD, YARD_LORRY, areaById } from '../../shared/world.ts';
import { TOWER, towerFromStreet } from './cityKit.ts';
import { towerGeometry } from './exterior.ts';
import { fuse } from './fuse.ts';
import { box, cyl, glow, group, mat, pick, shiny, textPlane, turn } from './kit.ts';
import { masonry, tiledBox } from './masonry.ts';
import { lorry, riverside, yardNeighbours } from './rooms/warehouseOutside.ts';
import { yardParts } from './rooms/warehouseYard.ts';
import { facade } from './textures.ts';

/**
 * The town the shuttle drives through, built once from the route map in
 * shared/vanRoute.ts: tarmac wherever the map says there is road, pavements
 * along it, and a building on every lot that no road or yard needs.
 */
const ASPHALT = '#3a3d42';
const PAVING = '#b9bdc2';
const GROUND = '#55585d';
const PAINT = '#e5e7eb';
const YELLOW = '#facc15';
const WALK = 3.2;
const KERB = 0.14;
const PIECE = 8;
/** The town is baked in square cells this wide, so only the ones near the van are drawn. */
const CELL = 80;
const LOT = { depth: 15, min: 14, spread: 9, gap: 0.6 } as const;
const HEIGHTS = [12, 20, 15, 28, 18, 36, 14, 24];
const WAREHOUSE = areaById('warehouse');
/** The ground stops at the quay: east of it is the river the warehouse docks look out on. */
const BOUNDS: Rect = { x0: -130, z0: 440, x1: WAREHOUSE.x1 + 16, z1: 860 };
/** Ground the buildings must leave alone: the yard and the warehouse itself. */
/** The tower the shuttle pulls away from: on the kerb side of the first road, as far back from it as on the avenue. */
const START = nodeById('start');
const TOWER_AT = { x: START.x - 8.6, facadeZ: START.z + ROAD_WIDTH / 2 + 9 } as const;
const RESERVED: readonly Rect[] = [
  { x0: WAREHOUSE_YARD.x0 - 1, z0: WAREHOUSE.z0 - 8, x1: WAREHOUSE.x1 + 2, z1: WAREHOUSE.z1 + 2 },
  // the truck apron west of the yard (rooms/warehouseOutside.ts) and the tower's own plot
  { x0: 240, z0: 572, x1: WAREHOUSE_YARD.x0 - 1, z1: 652 },
  { x0: TOWER_AT.x - TOWER.width / 2 - 2, z0: START.z + ROAD_WIDTH / 2, x1: TOWER_AT.x + TOWER.width / 2 + 2, z1: TOWER_AT.facadeZ + TOWER.depth + 2 },
];
const SHOPS = [
  { text: 'DELI 熟食', bg: '#166534' }, { text: '咖啡 COFFEE', bg: '#7c2d12' }, { text: '打印｜复印', bg: '#1d4ed8' }, { text: '$1 PIZZA', bg: '#b91c1c' },
  { text: '洗衣 LAUNDRY', bg: '#6d28d9' }, { text: '24H 便利店', bg: '#0f766e' }, { text: '房产中介', bg: '#a16207' }, { text: '健身 GYM', bg: '#111827' },
];

const overlaps = (a: Rect, b: Rect): boolean => a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0;
const onRoad = (x: number, z: number, margin = 0): boolean => ROADS.some((r) => inRect(inflate(r.rect, margin), { x, z }));
const hash = (a: number, b: number): number => Math.abs(Math.floor(Math.sin(a * 12.9898 + b * 78.233) * 43758.5453));

function sheet(w: number, d: number, color: string, x: number, y: number, z: number): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), mat(color));
  m.position.set(x, y, z);
  return m;
}

/** The four edges of a road, as [x, z, alongX] sample points every PIECE metres, `out` metres outside it. */
function edgePoints(r: Rect, out: number): { x: number; z: number; alongX: boolean }[] {
  const xs = Array.from({ length: Math.ceil((r.x1 - r.x0) / PIECE) }, (_, i) => r.x0 + PIECE / 2 + i * PIECE);
  const zs = Array.from({ length: Math.ceil((r.z1 - r.z0) / PIECE) }, (_, i) => r.z0 + PIECE / 2 + i * PIECE);
  return [
    ...xs.flatMap((x) => [r.z0 - out, r.z1 + out].map((z) => ({ x, z, alongX: true }))),
    ...zs.flatMap((z) => [r.x0 - out, r.x1 + out].map((x) => ({ x, z, alongX: false }))),
  ];
}

function tarmac(): THREE.Object3D[] {
  const w = BOUNDS.x1 - BOUNDS.x0;
  const d = BOUNDS.z1 - BOUNDS.z0;
  return [sheet(w, d, GROUND, (BOUNDS.x0 + BOUNDS.x1) / 2, -0.02, (BOUNDS.z0 + BOUNDS.z1) / 2), ...ROADS.map((r) => sheet(r.rect.x1 - r.rect.x0, r.rect.z1 - r.rect.z0, ASPHALT, (r.rect.x0 + r.rect.x1) / 2, 0, (r.rect.z0 + r.rect.z1) / 2))];
}

/** Raised pavement slabs along every road edge that is not another road. */
function pavements(): THREE.Object3D[] {
  const clear = (x: number, z: number): boolean => !onRoad(x, z, -0.2) && !RESERVED.some((b) => inRect(b, { x, z }));
  return ROADS.flatMap((r) =>
    edgePoints(r.rect, WALK / 2)
      .filter((p) => clear(p.x, p.z))
      .map((p) => box(p.alongX ? PIECE : WALK, KERB, p.alongX ? WALK : PIECE, PAVING, p.x, KERB / 2, p.z)),
  );
}

/** Double yellow down the middle of the two-way roads, broken at junctions, and the zebra and stop line at each light. */
function markings(): THREE.Object3D[] {
  const lines = ROADS.filter((r) => r.edge.width === ROAD_WIDTH).flatMap((r) => {
    const a = nodeById(r.edge.a);
    const b = nodeById(r.edge.b);
    const alongX = a.z === b.z;
    const trim = (id: string): number => (degree(id) > 1 ? ROAD_WIDTH / 2 + 1 : 0);
    const from = Math.min(alongX ? a.x : a.z, alongX ? b.x : b.z) + trim(alongX ? (a.x < b.x ? a.id : b.id) : a.z < b.z ? a.id : b.id);
    const to = Math.max(alongX ? a.x : a.z, alongX ? b.x : b.z) - trim(alongX ? (a.x < b.x ? b.id : a.id) : a.z < b.z ? b.id : a.id);
    const mid = (from + to) / 2;
    return [-0.12, 0.12].map((o) => (alongX ? sheet(to - from, 0.1, YELLOW, mid, 0.012, a.z + o) : sheet(0.1, to - from, YELLOW, a.x + o, 0.012, mid)));
  });
  const zebras = CROSSINGS.flatMap((c) => [
    ...Array.from({ length: 12 }, (_, i) => sheet(2.8, 0.55, PAINT, c.x + 2.4, 0.012, c.z - ROAD_WIDTH / 2 + 0.8 + i * 1.04)),
    sheet(0.35, ROAD_WIDTH / 2 - 0.4, PAINT, c.x - 0.6, 0.012, c.z + ROAD_WIDTH / 4),
  ]);
  return [...lines, ...zebras];
}

interface Lot extends Rect {
  /** Which way the shopfront looks: the road is on this side. */
  readonly face: 'n' | 's' | 'e' | 'w';
}

/** March along both sides of every road and claim a lot wherever nothing else is in the way. */
function lots(): Lot[] {
  const taken: Lot[] = [];
  const free = (lot: Rect): boolean => !ROADS.some((r) => overlaps(inflate(r.rect, WALK - 0.1), lot)) && !RESERVED.some((b) => overlaps(b, lot)) && !taken.some((t) => overlaps(t, lot));
  const claim = (road: Road, side: -1 | 1): void => {
    const { rect } = road;
    const alongX = nodeById(road.edge.a).z === nodeById(road.edge.b).z;
    const [from, to] = alongX ? [rect.x0, rect.x1] : [rect.z0, rect.z1];
    const near = (alongX ? (side === 1 ? rect.z1 : rect.z0) : side === 1 ? rect.x1 : rect.x0) + side * WALK;
    const far = near + side * LOT.depth;
    for (let at = from, i = 0; at < to; i++) {
      const width = LOT.min + (hash(at, near) % LOT.spread);
      const [u0, u1] = [at + LOT.gap, at + width];
      const lot: Lot = alongX ? { x0: u0, x1: u1, z0: Math.min(near, far), z1: Math.max(near, far), face: side === 1 ? 'n' : 's' } : { z0: u0, z1: u1, x0: Math.min(near, far), x1: Math.max(near, far), face: side === 1 ? 'w' : 'e' };
      if (free(lot)) taken.push(lot);
      at += width;
    }
  };
  for (const road of ROADS) for (const side of [-1, 1] as const) claim(road, side);
  return taken;
}

/** One-off materials used by many buildings: flagged so that each cell bakes all their meshes into one. */
function shared<T extends THREE.Material>(material: T): T {
  material.userData = { merge: true, noShadow: true };
  return material;
}

function facades(): THREE.Material[] {
  const tones: readonly (readonly [string, string, number])[] = [['#8f5b45', '#27333f', 33], ['#b8ad98', '#33475a', 57], ['#9aa5b1', '#3f6f8f', 71], ['#a8846a', '#2b3a48', 19], ['#7d4a36', '#2b3a48', 90]];
  return tones.map(([wall, glassTone, seed]) => shared(new THREE.MeshLambertMaterial({ map: facade(wall, glassTone, seed) })));
}

/** One sign per shop name, shared by every building that carries it. */
function shopSigns(): THREE.Mesh[] {
  return SHOPS.map((shop) => {
    const sign = textPlane(shop.text, 5.2, 0.8, { bg: shop.bg, fg: '#ffffff' });
    shared(sign.material as THREE.Material);
    return sign;
  });
}

/** The street-level front of one building: dark shop glazing, a lit doorway, an awning and its sign. */
function shopfront(lot: Lot, seed: number, signs: readonly THREE.Mesh[]): THREE.Object3D[] {
  const alongX = lot.face === 'n' || lot.face === 's';
  const width = alongX ? lot.x1 - lot.x0 : lot.z1 - lot.z0;
  const out = lot.face === 'n' || lot.face === 'w' ? -1 : 1;
  const edge = lot.face === 'n' ? lot.z0 : lot.face === 's' ? lot.z1 : lot.face === 'w' ? lot.x0 : lot.x1;
  const mid = alongX ? (lot.x0 + lot.x1) / 2 : (lot.z0 + lot.z1) / 2;
  const place = (along: number, off: number): [number, number] => (alongX ? [along, edge + out * off] : [edge + out * off, along]);
  const slab = (len: number, h: number, t: number, p: THREE.Material | string, along: number, y: number, off: number): THREE.Mesh => {
    const [x, z] = place(along, off);
    return alongX ? box(len, h, t, p, x, y, z) : box(t, h, len, p, x, y, z);
  };
  const template = pick(signs, seed);
  const sign = new THREE.Mesh(template.geometry, template.material);
  const [sx, sz] = place(mid, 0.3);
  sign.position.set(sx, 4, sz);
  sign.rotation.y = { n: Math.PI, s: 0, w: -Math.PI / 2, e: Math.PI / 2 }[lot.face];
  return [
    slab(width - 1, 3.4, 0.24, shiny('#1f2937'), mid, 1.7 + KERB, 0.12),
    slab(1.5, 2.3, 0.28, glow('#fde9b0'), mid + width / 4, 1.3 + KERB, 0.13),
    slab(width / 3, 1.5, 0.3, glow('#cfe3ee'), mid - width / 5, 1.75 + KERB, 0.13),
    slab(width / 2, 0.08, 1.4, pick(SHOPS, seed).bg, mid - width / 5, 3.15, 0.8),
    sign,
  ];
}

/** Every building: its shell and the slab of pavement under it (always drawn), and its shopfront (dressing). */
function buildings(): { shells: THREE.Object3D[]; fronts: THREE.Object3D[] } {
  const walls = facades();
  const signs = shopSigns();
  const shells: THREE.Object3D[] = [];
  const fronts: THREE.Object3D[] = [];
  lots().forEach((lot, i) => {
    const w = lot.x1 - lot.x0;
    const d = lot.z1 - lot.z0;
    const cx = (lot.x0 + lot.x1) / 2;
    const cz = (lot.z0 + lot.z1) / 2;
    const seed = hash(lot.x0, lot.z0);
    const height = pick(HEIGHTS, seed);
    const tower = new THREE.Mesh(towerGeometry(w, height, d), walls[seed % walls.length]);
    tower.position.set(cx, height / 2 + KERB, cz);
    shells.push(tower, box(w + LOT.gap, KERB, d, PAVING, cx, KERB / 2, cz));
    fronts.push(...shopfront(lot, seed + i, signs));
  });
  return { shells, fronts };
}

const CROWN = new THREE.IcosahedronGeometry(1, 0);
/** A tree crown in twenty triangles. */
function crown(radius: number, color: string, x: number, y: number, z: number): THREE.Mesh {
  const m = new THREE.Mesh(CROWN, mat(color));
  m.position.set(x, y, z);
  m.scale.setScalar(radius);
  return m;
}

/** Lamps and trees on the pavement, alternating along every road. */
function furniture(): THREE.Object3D[] {
  const lamp = (x: number, z: number): THREE.Object3D[] => [cyl(0.08, 0.12, 7, shiny('#4b5563'), x, 3.5 + KERB, z, 5), box(0.7, 0.14, 0.7, shiny('#4b5563'), x, 7 + KERB, z), box(0.5, 0.04, 0.5, glow('#fff3c4'), x, 6.9 + KERB, z)];
  const tree = (x: number, z: number): THREE.Object3D[] => [cyl(0.1, 0.14, 2.4, '#7c5a3c', x, 1.2 + KERB, z, 5), crown(1.3, '#3f9a55', x, 3.4, z), crown(0.9, '#4fae66', x + 0.5, 2.9, z + 0.4)];
  return ROADS.flatMap((r) =>
    edgePoints(r.rect, 0.8)
      .filter((p, i) => i % 2 === 0 && !onRoad(p.x, p.z, 0.3) && !RESERVED.some((b) => inRect(b, p)))
      .flatMap((p, i) => (i % 2 === 0 ? lamp(p.x, p.z) : tree(p.x, p.z))),
  );
}

/** What stands in the road: a delivery lorry double-parked with its hazards on, and a dug-up lane behind barriers. */
function obstacles(): THREE.Object3D[] {
  return OBSTACLES.flatMap((o) => {
    const cx = (o.rect.x0 + o.rect.x1) / 2;
    const cz = (o.rect.z0 + o.rect.z1) / 2;
    if (o.id === 'yardLorry') return [];
    if (o.kind === 'truck') {
      return [box(o.rect.x1 - o.rect.x0 - 2.2, 2.6, 2.4, '#ece8df', cx - 1.1, 1.9, cz), box(2, 2.1, 2.3, shiny('#1e3a8a'), o.rect.x1 - 1, 1.45, cz), ...[-0.9, 0.9].map((s) => box(0.06, 0.2, 0.3, glow('#fb923c'), o.rect.x0 - 0.02, 1, cz + s)), ...[o.rect.x0 + 1.2, o.rect.x1 - 1.2].flatMap((x) => [-1.1, 1.1].map((s) => turn(cyl(0.45, 0.45, 0.3, '#1c1c1e', x, 0.45, cz + s, 12), 0, Math.PI / 2)))];
    }
    const board = turn(textPlane('前方施工\n请绕行', 1.6, 1, { bg: '#f97316', fg: '#111111' }), -Math.PI / 2);
    board.position.set(o.rect.x0 - 1.4, 1.3, cz);
    return [
      box(o.rect.x1 - o.rect.x0, 0.02, o.rect.z1 - o.rect.z0, '#6b5340', cx, 0.02, cz),
      ...Array.from({ length: 7 }, (_, i) => box(1.6, 0.9, 0.12, i % 2 === 0 ? '#f97316' : '#f8fafc', o.rect.x0 + 0.9 + i * 1.75, 0.6, o.rect.z0)),
      box(0.12, 0.9, o.rect.z1 - o.rect.z0, '#f97316', o.rect.x0, 0.6, cz),
      ...[0, 1, 2, 3].map((i) => cyl(0.03, 0.2, 0.6, '#f97316', o.rect.x0 - 2.5 - i * 3, 0.3, o.rect.z0 - 0.4 + i * 0.5, 8)),
      board,
      box(0.08, 0.8, 0.08, '#4b5563', o.rect.x0 - 1.4, 0.4, cz),
    ];
  });
}

/** The warehouse as the driver sees it arriving: brick shell, dock doors, the lorry at the wall and the yard in front. */
function warehouse(): THREE.Object3D[] {
  const w = WAREHOUSE.x1 - WAREHOUSE.x0;
  const d = WAREHOUSE.z1 - WAREHOUSE.z0;
  const name = turn(textPlane('WHALE JUMP 鲸跃物流｜收货', 9, 0.9, { bg: '#111827', fg: YELLOW }), -Math.PI / 2);
  name.position.set(WAREHOUSE.x0 - 0.16, 2.85, WAREHOUSE.z0 + d / 2);
  return [
    // Same height and roof slab as the warehouse you then walk into (rooms/away.ts roofs).
    tiledBox(w, 3.05, d, masonry('redBrick'), WAREHOUSE.x0 + w / 2, 1.525, WAREHOUSE.z0 + d / 2),
    box(w + 0.6, 0.3, d + 0.6, '#c9c4b7', WAREHOUSE.x0 + w / 2, 3.2, WAREHOUSE.z0 + d / 2),
    ...[605, 612, 619.3].map((z) => box(0.1, 2.5, 2.6, shiny('#7b828a'), WAREHOUSE.x0 - 0.06, 1.25, z)),
    box(0.1, 2.2, 2, '#b98d5f', WAREHOUSE.x0 - 0.06, 1.1, 608.5),
    name,
    group(WAREHOUSE.x0 - 1.4, 0, YARD_LORRY.z, lorry(6, '#f7c600', '#f7c600')),
    ...yardParts(true),
  ];
}

/** Street-name plates on the corners where the driver has to choose. */
function cornerSigns(): THREE.Object3D[] {
  const names: Readonly<Record<string, string>> = { j1: '福报大道', j2: '加班路', j3: '码头路', j4: '码头路', j5: '仓库专用道' };
  return NODES.filter((n) => names[n.id]).flatMap((n) => {
    const x = n.x + ROAD_WIDTH / 2 + 0.8;
    const z = n.z - ROAD_WIDTH / 2 - 0.8;
    // One painted plate per corner, hung on all four sides of the post.
    const plate = textPlane(names[n.id], 1.5, 0.34, { bg: '#166534', fg: '#ffffff' });
    shared(plate.material as THREE.Material);
    return [cyl(0.05, 0.05, 3.4, shiny('#4b5563'), x, 1.7 + KERB, z, 6), ...[0, Math.PI / 2, Math.PI, -Math.PI / 2].map((ry) => group(x, 3.3, z, turn(group(0, 0, 0.06, new THREE.Mesh(plate.geometry, plate.material)), ry)))];
  });
}

/** One baked square of town. */
export interface CityCell {
  readonly x: number;
  readonly z: number;
  /** Roads' kerbs, building shells: what the street is made of. */
  readonly core: THREE.Group;
  /** Shopfronts, signs, lamps and trees: dropped on low quality and at a distance. */
  readonly dressing: THREE.Group;
}

export interface VanCity {
  readonly root: THREE.Group;
  readonly cells: readonly CityCell[];
  /** Meshes (draw calls at most) and triangles in the whole town, for keeping an eye on its cost. */
  readonly stats: { readonly meshes: number; readonly triangles: number };
}

const cellKey = (x: number, z: number): string => `${Math.floor(x / CELL)}:${Math.floor(z / CELL)}`;

/** Sort parts into cells by where they stand. */
function byCell(parts: readonly THREE.Object3D[]): Map<string, THREE.Object3D[]> {
  const cells = new Map<string, THREE.Object3D[]>();
  for (const part of parts) {
    const key = cellKey(part.position.x, part.position.z);
    cells.set(key, [...(cells.get(key) ?? []), part]);
  }
  return cells;
}

/** Scenery neither casts nor takes shadows: the town is lit flat, and that is a whole render pass saved. */
function unshadowed<T extends THREE.Object3D>(root: T): T {
  root.traverse((node) => {
    node.castShadow = false;
    node.receiveShadow = false;
  });
  return root;
}

function count(root: THREE.Object3D): { meshes: number; triangles: number } {
  let meshes = 0;
  let triangles = 0;
  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    meshes += 1;
    const geometry = node.geometry as THREE.BufferGeometry;
    triangles += (geometry.index ? geometry.index.count : geometry.getAttribute('position').count) / 3;
  });
  return { meshes, triangles: Math.round(triangles) };
}

/**
 * What ties the drive to the places at either end of it: the tower the shuttle leaves,
 * and the riverside and truck apron the warehouse's own doors look out on.
 */
function landmarks(): THREE.Object3D[] {
  return [...towerFromStreet(TOWER_AT.x, TOWER_AT.facadeZ), ...riverside(), ...yardNeighbours()];
}

/** The same town as the backdrop of the real warehouse, which brings its own walls, yard and riverside. */
export function buildVanSurroundings(): THREE.Group {
  const { shells, fronts } = buildings();
  return unshadowed(fuse([...tarmac(), ...markings(), ...pavements(), ...shells, ...obstacles(), ...fronts, ...furniture(), ...cornerSigns(), ...towerFromStreet(TOWER_AT.x, TOWER_AT.facadeZ)]));
}

export function buildVanCity(): VanCity {
  const { shells, fronts } = buildings();
  const core = byCell([...pavements(), ...shells, ...obstacles()]);
  const dressing = byCell([...fronts, ...furniture(), ...cornerSigns()]);
  const cells: CityCell[] = [...new Set([...core.keys(), ...dressing.keys()])].map((key) => {
    const [cx, cz] = key.split(':').map(Number);
    return { x: (cx + 0.5) * CELL, z: (cz + 0.5) * CELL, core: fuse(core.get(key) ?? []), dressing: fuse(dressing.get(key) ?? []) };
  });
  // The tarmac, the paint on it and the warehouse at the end are few and large: always there.
  const base = fuse([...tarmac(), ...markings(), ...warehouse(), ...landmarks()]);
  const root = unshadowed(group(0, 0, 0, base, ...cells.flatMap((c) => [c.core, c.dressing])));
  return { root, cells, stats: count(root) };
}

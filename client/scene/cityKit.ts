import * as THREE from 'three';
import { WALL_HEIGHT } from '../../shared/world.ts';
import { box, cyl, glass, shiny, textPlane, turn } from './kit.ts';
import { facade } from './textures.ts';
import { rowHouse } from './texturesNyc.ts';

/**
 * One city, many places: every scene that shows the same thing takes it from
 * here. The Whale Jump tower is seen from its own windows and terrace, from the
 * avenue at its foot and from the shuttle pulling away; brick walk-ups line the
 * street by the flat, the view from the flat and the blocks round the warehouse.
 */
export const CITY = { asphalt: '#3a3d42', paving: '#b9bdc2', granite: '#8b8f94', paint: '#e5e7eb', yellow: '#facc15', iron: '#1c1c1e', water: '#5d8196' } as const;

const FLOOR_METERS = 3.4;
const BAY_METERS = 3;

/** A box whose side UVs repeat per floor/bay, so one facade texture fits any tower size. */
export function towerGeometry(w: number, h: number, d: number): THREE.BufferGeometry {
  const geometry = new THREE.BoxGeometry(w, h, d).toNonIndexed();
  const uv = geometry.getAttribute('uv');
  const facesPerSide = uv.count / 6;
  for (let i = 0; i < uv.count; i++) {
    const face = Math.floor(i / facesPerSide);
    const isCap = face === 2 || face === 3;
    const width = face < 2 ? d : w;
    uv.setXY(i, isCap ? 0.02 : (uv.getX(i) * width) / (BAY_METERS * 4), isCap ? 0.02 : (uv.getY(i) * h) / (FLOOR_METERS * 4));
  }
  return geometry;
}

/** The office is on the 12th floor: the street lies this far below it. */
export const OFFICE_ABOVE_STREET = 42;
export const TOWER = {
  wall: '#d9d4c7',
  glass: '#5f86a3',
  seed: 55,
  base: '#1e293b',
  navy: '#0f2a5f',
  name: 'WHALE JUMP  鲸跃科技',
  width: 38,
  depth: 28,
  /** Height of the glazed lobby storey at street level. */
  lobby: 3.4,
  /** Floors above the office: the lifts go up to 15. */
  upperFloors: 3,
} as const;
/** Rise of the storeys above the office floor's own ceiling. */
export const TOWER_UPPER = TOWER.upperFloors * FLOOR_METERS;
/** Roof of the tower above the street. */
export const TOWER_HEIGHT = OFFICE_ABOVE_STREET + WALL_HEIGHT + 0.2 + TOWER_UPPER;

const skins = new Map<string, THREE.Material>();
const skin = (key: string, make: () => THREE.Texture): THREE.Material => {
  const hit = skins.get(key);
  if (hit) return hit;
  const made = new THREE.MeshLambertMaterial({ map: make() });
  skins.set(key, made);
  return made;
};

/** The tower's curtain wall, the same from every place. */
export const towerSkin = (): THREE.Material => skin('tower', () => facade(TOWER.wall, TOWER.glass, TOWER.seed));
/** Red-brown brick walk-up with sash windows: the flat's block and its neighbours. */
export const walkUpSkin = (): THREE.Material => skin('walkUp', () => rowHouse('#8a5a45', '#d9cfbd', 57));

/** The tower's shaft above its lobby storey, for a facade facing -z at `facadeZ`. */
export function towerShaft(x: number, facadeZ: number): THREE.Mesh {
  const height = TOWER_HEIGHT - TOWER.lobby;
  const shaft = new THREE.Mesh(towerGeometry(TOWER.width, height, TOWER.depth), towerSkin());
  shaft.position.set(x, TOWER.lobby + height / 2, facadeZ + TOWER.depth / 2 + 0.2);
  return shaft;
}

/**
 * The tower as passers-by see it: shaft, dark stone base, glazed lobby front,
 * canopy and name. A light stand-in for the walk-in forecourt of rooms/plaza.ts.
 */
export function towerFromStreet(x: number, facadeZ: number): THREE.Object3D[] {
  const sign = turn(textPlane(TOWER.name, 9, 1, { bg: TOWER.navy, fg: '#ffffff' }), Math.PI);
  sign.position.set(x, 4.6, facadeZ - 0.32);
  return [
    towerShaft(x, facadeZ),
    box(TOWER.width, TOWER.lobby, TOWER.depth, shiny(TOWER.base), x, TOWER.lobby / 2, facadeZ + TOWER.depth / 2 + 0.2),
    box(24, 2.6, 0.06, glass('#9fd3ee', 0.5), x, 1.3, facadeZ + 0.12),
    box(8, 0.22, 3, shiny('#e5e7eb'), x, 3.5, facadeZ - 1.5),
    ...[-3.6, 3.6].map((o) => cyl(0.12, 0.12, 3.4, shiny('#cbd5e1'), x + o, 1.7, facadeZ - 2.7, 12)),
    sign,
  ];
}

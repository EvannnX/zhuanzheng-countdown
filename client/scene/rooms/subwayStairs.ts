import type * as THREE from 'three';
import { PLATFORM_EDGE_Z, SUBWAY_STAIRS, WALL_HEIGHT, areaById } from '../../../shared/world.ts';
import { STAFF_LOOKS, makeCharacter } from '../characters.ts';
import { ball, box, cyl, glow, shiny, turn } from '../kit.ts';
import { STEEL } from '../parts.ts';
import { tilePanel } from './subwayConcourse.ts';

/**
 * The stairs from the street, seen through the gap in the concourse's west wall.
 * They climb westwards into daylight; the gap itself is closed to walking by an unseen wall.
 */
const STATION = areaById('subway');
const WALL_X = STATION.x0;
const Z0 = SUBWAY_STAIRS.z0;
const Z1 = SUBWAY_STAIRS.z1;
const WIDTH = Z1 - Z0;
const MID_Z = (Z0 + Z1) / 2;
const OPENING_HEIGHT = 2.25;
const STEP = { rise: 0.18, run: 0.3, count: 18 } as const;
const FOOT_X = WALL_X - 0.5;
const TOP_X = FOOT_X - STEP.run * STEP.count;
const TOP_Y = STEP.rise * STEP.count;
/** The flight as the camera walks it (client/passage.ts) and the sign over its portal (client/scene/stationSigns.ts). */
export const FLIGHT = { footX: FOOT_X, topX: TOP_X, topY: TOP_Y, midZ: MID_Z, width: WIDTH } as const;
export const PORTAL_SIGN = { x: WALL_X + 0.165, y: OPENING_HEIGHT + 0.38, z: MID_Z, w: WIDTH - 0.3, h: 0.4, openingHeight: OPENING_HEIGHT } as const;
const SLOPE = Math.atan(STEP.rise / STEP.run);
const FLIGHT_LENGTH = Math.hypot(STEP.run * STEP.count, TOP_Y);
const LANDING = 1.6;
const BACK_X = TOP_X - LANDING;
const WELL_HEIGHT = TOP_Y + 4;
const RAIL_HEIGHT = 0.9;
const IRON = '#1f5c4a';
const TILE = '#d9d6cc';
const SIGN_BLACK = '#111214';
/** Step and wall tones from the lit station (bottom) to the daylight at the top. */
const STEP_TONES = ['#77797d', '#85888c', '#989b9f', '#b3b7bb', '#d3d8dc', '#f1f5f8'] as const;
const WALL_TONES = ['#a9a7a0', '#c6c5be', '#e9eae6'] as const;

const toneAt = <T,>(tones: readonly T[], share: number): T => tones[Math.min(tones.length - 1, Math.floor(share * tones.length))];

function steps(): THREE.Object3D[] {
  return Array.from({ length: STEP.count }, (_, i) => {
    const top = STEP.rise * (i + 1);
    const x = FOOT_X - STEP.run * (i + 0.5);
    return [box(STEP.run, top, WIDTH, glow(toneAt(STEP_TONES, i / STEP.count)), x, top / 2, MID_Z), box(0.05, 0.02, WIDTH, glow('#e3b21a'), x + STEP.run / 2 - 0.025, top + 0.004, MID_Z)];
  }).flat();
}

/** Side walls, sloping soffit and the landings at either end of the flight. */
function well(): THREE.Object3D[] {
  const segment = (WALL_X - BACK_X) / WALL_TONES.length;
  const sides = WALL_TONES.flatMap((tone, i) => [Z0 - 0.1, Z1 + 0.1].map((z) => box(segment, WELL_HEIGHT, 0.2, glow(tone), WALL_X - segment * (i + 0.5), WELL_HEIGHT / 2, z)));
  const soffit = turn(box(FLIGHT_LENGTH + 0.6, 0.2, WIDTH + 0.4, glow('#5a5d62')), 0, 0, -SLOPE);
  soffit.position.set((FOOT_X + TOP_X) / 2 + 0.2, TOP_Y / 2 + OPENING_HEIGHT + 0.25, MID_Z);
  return [
    box(WALL_X - FOOT_X + 0.1, 0.04, WIDTH, glow('#77797d'), (WALL_X + FOOT_X) / 2 + 0.05, -0.02, MID_Z),
    box(LANDING, TOP_Y, WIDTH, glow('#f1f5f8'), TOP_X - LANDING / 2, TOP_Y / 2, MID_Z),
    ...sides,
    soffit,
  ];
}

/** What is at the top: sky, the far side of the street, the stairwell's fence and one of its green globes. */
function daylight(): THREE.Object3D[] {
  const skyH = WELL_HEIGHT - TOP_Y;
  return [
    box(0.1, skyH, WIDTH + 0.4, glow('#d8eeff'), BACK_X, TOP_Y + skyH / 2, MID_Z),
    box(0.1, 1.5, WIDTH + 0.4, glow('#a9bccb'), BACK_X + 0.06, TOP_Y + 0.75, MID_Z),
    box(0.06, 0.06, WIDTH, glow('#123229'), BACK_X + 0.3, TOP_Y + 1.05, MID_Z),
    ...Array.from({ length: 10 }, (_, i) => box(0.03, 1, 0.03, glow('#123229'), BACK_X + 0.3, TOP_Y + 0.5, Z0 + 0.15 + (i * (WIDTH - 0.3)) / 9)),
    cyl(0.05, 0.06, 2.6, glow('#123229'), BACK_X + 0.3, TOP_Y + 1.3, Z0 + 0.2, 8),
    ball(0.2, glow('#34d399'), BACK_X + 0.3, TOP_Y + 2.75, Z0 + 0.2),
    // light pouring down the flight
    box(STEP.run * 5, 0.012, WIDTH - 0.5, glow('#9da1a5'), FOOT_X - STEP.run * 2.5 + 0.9, 0.004, MID_Z),
  ];
}

function handrails(): THREE.Object3D[] {
  const midX = (FOOT_X + TOP_X) / 2;
  const midY = TOP_Y / 2 + RAIL_HEIGHT;
  const rail = (z: number): THREE.Object3D[] => {
    const tube = turn(cyl(0.025, 0.025, FLIGHT_LENGTH + 0.5, shiny(STEEL), 0, 0, 0, 8), 0, 0, Math.PI / 2 - SLOPE);
    tube.position.set(midX, midY, z);
    const brackets = [0.15, 0.5, 0.85].map((k) => box(0.03, 0.03, 0.1, shiny(STEEL), FOOT_X - STEP.run * STEP.count * k, TOP_Y * k + RAIL_HEIGHT - 0.03, z));
    return [tube, ...brackets];
  };
  // Rails along both walls only: the middle of the flight is where you walk.
  return [...rail(Z0 + 0.08), ...rail(Z1 - 0.08)];
}

/** The frame of the gap in the station wall: iron jambs, a tiled header and the exit sign across it. */
function portal(): THREE.Object3D[] {
  const headerH = WALL_HEIGHT - OPENING_HEIGHT;
  // The sign on the black band is drawn live: where these stairs lead depends on the station.
  return [
    box(0.2, headerH, WIDTH, TILE, WALL_X, OPENING_HEIGHT + headerH / 2, MID_Z),
    box(0.06, 0.5, WIDTH - 0.2, SIGN_BLACK, WALL_X + 0.13, OPENING_HEIGHT + 0.38, MID_Z),
    box(0.08, 0.05, WIDTH, glow('#fff3c4'), WALL_X + 0.1, OPENING_HEIGHT - 0.03, MID_Z),
    ...[Z0, Z1].map((z) => box(0.3, OPENING_HEIGHT, 0.14, IRON, WALL_X, OPENING_HEIGHT / 2, z)),
    box(0.35, 0.012, WIDTH - 0.2, '#f2c230', WALL_X + 0.45, 0.007, MID_Z),
  ];
}

/** The concourse's west wall tiles, left open where the stairs come through. */
function westWallTiles(): THREE.Object3D[] {
  const x = WALL_X + 0.112;
  const h = WALL_HEIGHT - 0.12;
  const y = WALL_HEIGHT / 2 + 0.04;
  const south = PLATFORM_EDGE_Z - 0.2 - Z1;
  return [tilePanel(Z0 - STATION.z0, h, x, y, (STATION.z0 + Z0) / 2, Math.PI / 2), tilePanel(south, h, x, y, Z1 + south / 2, Math.PI / 2)];
}

/** Somebody else on their way down, keeping to the wall. */
function straggler(): THREE.Object3D {
  const stepIndex = 7;
  const person = makeCharacter(STAFF_LOOKS[4 % STAFF_LOOKS.length], '', FOOT_X - STEP.run * (stepIndex + 0.5), Z0 + 0.4, Math.PI / 2).root;
  person.position.y = STEP.rise * (stepIndex + 1);
  return person;
}

export function streetStairs(): THREE.Object3D[] {
  return [...steps(), ...well(), ...daylight(), ...handrails(), ...portal(), ...westWallTiles(), straggler()];
}

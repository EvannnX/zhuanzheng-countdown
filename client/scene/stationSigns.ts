import * as THREE from 'three';
import { STAIRS_GATE } from '../../shared/subwayGeometry.ts';
import { platformDir, stairsOpen } from '../../shared/subwayLines.ts';
import type { Dir } from '../../shared/subwayLines.ts';
import { PROPS, areaById } from '../../shared/world.ts';
import type { AreaId } from '../../shared/world.ts';
import { getLang } from '../i18n.ts';
import { LINE_COLORS, boardRows, headingLabel, stairsLabel, stopLabel } from '../subwayText.ts';
import type { BoardRow } from '../subwayText.ts';
import { box, glow, group, shiny } from './kit.ts';
import { FONT } from './kit.ts';
import { drawText, liveSign } from './liveSign.ts';
import type { Draw } from './liveSign.ts';
import { BOARD_SIZE, DEPARTURE_BOARDS, HEADING_SIGNS } from './rooms/subwayLayout.ts';
import { FAR_SIGNS, FAR_TABLETS } from './rooms/subwayFar.ts';
import { PORTAL_SIGN } from './rooms/subwayStairs.ts';

/**
 * Every station of the line shares the one modelled platform, so everything
 * that names the station or its trains is drawn here, live: wall tablets,
 * column plates, heading signs, departure boards and the sign over the stairs.
 */
const STATION = areaById('subway');
const MOSAIC = { bg: '#1f4f8f', fg: '#ffffff', border: '#c8a24a' } as const;
const BLACK = { bg: '#111214', fg: '#ffffff' } as const;
const TABLET = { w: 2.4, h: 0.5, y: 1.8, pitch: 8, firstX: STATION.x0 + 10, gap: 0.125 } as const;
const PLATE = { h: 0.34, y: 1.85, inset: 0.08, gap: 0.004 } as const;
const HEADING = { w: 2.5, h: 0.32, y: 2.5, shift: 0.5, gap: 0.032 } as const;
const FAR_HEADING_W = 2.6;
const BOARD_GAP = 0.045;
const AMBER = '#fb923c';
const BOARD_BG = '#050505';
const SHUTTER = '#6b7078';

export interface PlatformView {
  readonly stop: number;
  readonly dir: Dir;
}

export interface StationSigns {
  readonly root: THREE.Group;
  /** Redraws whatever changed for the platform being looked at; hidden anywhere but the station. */
  update(place: AreaId, platform: PlatformView, t: number): void;
}

const placed = (mesh: THREE.Mesh, x: number, y: number, z: number, ry: number): THREE.Mesh => {
  mesh.position.set(x, y, z);
  mesh.rotation.y = ry;
  return mesh;
};

/** Station name the way tablets carry it: spaced-out characters in Chinese, plain words otherwise. */
const tabletText = (station: number): string => (getLang() === 'zh' ? [...stopLabel(station)].join(' ') : stopLabel(station));
/** On the narrow column plates the name breaks into two lines. */
function plateText(station: number): string {
  const name = stopLabel(station);
  if (getLang() !== 'zh') return name.split(' ').join('\n');
  return name.length > 3 ? `${name.slice(0, 2)}\n${name.slice(2)}` : name;
}

function drawBullet(ctx: CanvasRenderingContext2D, row: BoardRow, cx: number, cy: number, r: number): void {
  ctx.fillStyle = LINE_COLORS[row.line];
  ctx.beginPath();
  // Express trains wear a diamond, like the real thing.
  if (row.express) {
    ctx.moveTo(cx, cy - r * 1.25);
    ctx.lineTo(cx + r * 1.25, cy);
    ctx.lineTo(cx, cy + r * 1.25);
    ctx.lineTo(cx - r * 1.25, cy);
  } else {
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
  }
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 ${r * 1.3}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText(row.line, cx, cy + r * 0.06);
}

/** The departure board: a header naming the platform, then one line per coming train. */
const drawBoard = (title: string, rows: readonly BoardRow[]): Draw => (ctx, w, h) => {
  const band = h / 4;
  ctx.fillStyle = BOARD_BG;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#1f2937';
  ctx.fillRect(0, 0, w, band);
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 ${band * 0.6}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText(title, w / 2, band / 2, w * 0.94);
  rows.forEach((row, i) => {
    const y = band * (i + 1.5);
    drawBullet(ctx, row, band * 0.55, y, band * 0.34);
    ctx.fillStyle = row.boarding ? '#4ade80' : AMBER;
    ctx.textAlign = 'left';
    ctx.font = `800 ${band * 0.52}px ${FONT}`;
    ctx.fillText(row.dest, band * 1.1, y, w * 0.42);
    ctx.font = `700 ${band * 0.36}px ${FONT}`;
    ctx.fillStyle = '#fca5a5';
    ctx.fillText(row.note, w * 0.5, y, w * 0.3);
    ctx.fillStyle = row.boarding ? '#4ade80' : AMBER;
    ctx.font = `800 ${band * 0.52}px ${FONT}`;
    ctx.textAlign = 'right';
    ctx.fillText(row.wait, w - band * 0.25, y, w * 0.2);
  });
};

/** A roller shutter across the stairs of a station that has no way out. */
function shutter(): THREE.Group {
  const mid = (STAIRS_GATE.z0 + STAIRS_GATE.z1) / 2;
  const width = STAIRS_GATE.z1 - STAIRS_GATE.z0;
  const slats = Array.from({ length: 11 }, (_, i) => box(0.05, 0.03, width - 0.1, shiny('#4b5057'), STATION.x0 + 0.02, 0.2 + i * 0.2, mid));
  return group(0, 0, 0, box(0.04, PORTAL_SIGN.openingHeight, width - 0.08, shiny(SHUTTER), STATION.x0, PORTAL_SIGN.openingHeight / 2, mid), ...slats, box(0.06, 0.1, width - 0.1, glow('#f2c230'), STATION.x0 + 0.02, 0.05, mid));
}

function nameSigns(): { parts: THREE.Mesh[]; show(station: number): void } {
  const tablet = liveSign(TABLET.w, TABLET.h);
  const pillars = PROPS.filter((p) => p.kind === 'pillar');
  const plateW = (pillars[0]?.w ?? 0.4) - PLATE.inset;
  const plate = liveSign(plateW, PLATE.h);
  const count = Math.floor((STATION.x1 - 2 - TABLET.firstX) / TABLET.pitch) + 1;
  const near = Array.from({ length: count }, (_, i) => placed(tablet.plane(), TABLET.firstX + i * TABLET.pitch, TABLET.y, STATION.z0 + TABLET.gap, 0));
  const far = FAR_TABLETS.xs.map((x) => placed(tablet.plane(), x, FAR_TABLETS.y, FAR_TABLETS.z, Math.PI));
  const plates = pillars.flatMap((p) => [-1, 1].map((side) => placed(plate.plane(), p.x + side * (p.w / 2 + PLATE.gap), PLATE.y, p.z, (side * Math.PI) / 2)));
  return {
    parts: [...near, ...far, ...plates],
    show(station) {
      tablet.show(tabletText(station), drawText(tabletText(station), MOSAIC));
      plate.show(plateText(station), drawText(plateText(station), BLACK));
    },
  };
}

function headingSigns(): { parts: THREE.Mesh[]; show(platform: PlatformView): void } {
  const mine = liveSign(HEADING.w, HEADING.h);
  const theirs = liveSign(FAR_HEADING_W, HEADING.h);
  const stairs = liveSign(PORTAL_SIGN.w, PORTAL_SIGN.h);
  const near = HEADING_SIGNS.flatMap((at) => [placed(mine.plane(), at.x + HEADING.shift, HEADING.y, at.z + HEADING.gap, 0), placed(mine.plane(), at.x - HEADING.shift, HEADING.y, at.z - HEADING.gap, Math.PI)]);
  const far = FAR_SIGNS.xs.map((x) => placed(theirs.plane(), x, FAR_SIGNS.y, FAR_SIGNS.z, Math.PI));
  const portal = placed(stairs.plane(), PORTAL_SIGN.x, PORTAL_SIGN.y, PORTAL_SIGN.z, Math.PI / 2);
  return {
    parts: [...near, ...far, portal],
    show({ stop, dir }) {
      const here = headingLabel(stop, dir);
      const across = headingLabel(stop, dir === 'out' ? 'back' : 'out');
      mine.show(here, drawText(here, BLACK));
      theirs.show(across, drawText(across, BLACK));
      stairs.show(stairsLabel(stop), drawText(stairsLabel(stop), BLACK));
    },
  };
}

export function makeStationSigns(): StationSigns {
  const names = nameSigns();
  const headings = headingSigns();
  const board = liveSign(BOARD_SIZE.w, BOARD_SIZE.h);
  const boards = DEPARTURE_BOARDS.flatMap((at) => [-1, 1].map((side) => placed(board.plane(), at.x + side * BOARD_GAP, BOARD_SIZE.y, at.z, (side * Math.PI) / 2)));
  const gate = shutter();
  const root = group(0, 0, 0, ...names.parts, ...headings.parts, ...boards, gate);
  root.visible = false;
  return {
    root,
    update(place, platform, t) {
      root.visible = place === 'subway';
      if (!root.visible) return;
      const side = { stop: platform.stop, dir: platformDir(platform.stop, platform.dir) };
      names.show(side.stop);
      headings.show(side);
      gate.visible = !stairsOpen(side.stop);
      const rows = boardRows(side.stop, side.dir, t);
      const title = `${stopLabel(side.stop)}｜${headingLabel(side.stop, side.dir)}`;
      board.show(`${title}|${rows.map((r) => `${r.line}${r.dest}${r.note}${r.wait}`).join('|')}`, drawBoard(title, rows));
    },
  };
}

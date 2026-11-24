import * as THREE from 'three';
import { FONT } from './kit.ts';
import type { TextStyle } from './kit.ts';

const PX_PER_METER = 180;
const BORDER_PX = 14;
const LINE_SPACING = 1.2;

export type Draw = (ctx: CanvasRenderingContext2D, w: number, h: number) => void;

/** A sign whose face is redrawn while the game runs. Any number of planes can show the same face. */
export interface LiveSign {
  /** Redraw, but only when `key` differs from what is showing. */
  show(key: string, draw: Draw): void;
  /** A new plane of the sign's size carrying its face, facing +z. */
  plane(): THREE.Mesh;
}

export function liveSign(w: number, h: number): LiveSign {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * PX_PER_METER);
  canvas.height = Math.round(h * PX_PER_METER);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas is not available');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  const material = new THREE.MeshBasicMaterial({ map: texture });
  const geometry = new THREE.PlaneGeometry(w, h);
  let shown: string | null = null;
  return {
    show(key, draw) {
      if (key === shown) return;
      shown = key;
      draw(ctx, canvas.width, canvas.height);
      texture.needsUpdate = true;
    },
    plane: () => new THREE.Mesh(geometry, material),
  };
}

/** Text size that fits `lines` into a w × h box. */
export function fitText(ctx: CanvasRenderingContext2D, lines: readonly string[], w: number, h: number, weight = 800): number {
  const probe = 100;
  ctx.font = `${weight} ${probe}px ${FONT}`;
  const widest = Math.max(1, ...lines.map((line) => ctx.measureText(line).width));
  return Math.min(h / (lines.length * LINE_SPACING), (w * probe) / widest);
}

/** The same look as the baked `textPlane` signs: centred (multi-line) text on a flat ground. */
export const drawText = (text: string, style: TextStyle = {}): Draw => (ctx, w, h) => {
  ctx.fillStyle = style.bg ?? '#ffffff';
  ctx.fillRect(0, 0, w, h);
  if (style.border) {
    ctx.strokeStyle = style.border;
    ctx.lineWidth = BORDER_PX;
    ctx.strokeRect(0, 0, w, h);
  }
  const lines = text.split('\n');
  const size = fitText(ctx, lines, w * 0.86, h * 0.86, style.weight);
  ctx.font = `${style.weight ?? 800} ${size}px ${FONT}`;
  ctx.fillStyle = style.fg ?? '#222222';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  lines.forEach((line, i) => ctx.fillText(line, w / 2, h / 2 + (i - (lines.length - 1) / 2) * size * LINE_SPACING));
};

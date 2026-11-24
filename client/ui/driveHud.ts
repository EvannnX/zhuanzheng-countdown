import { angleDiff, yawTo } from '../../shared/geometry.ts';
import type { VanView } from '../../shared/protocol.ts';
import { CROSSINGS, OBSTACLE_MARGIN, inBay, lightAt } from '../../shared/vanPhysics.ts';
import { BAY, GOAL, NODES, OBSTACLES, ROADS, navAt, nodeById, routeLine } from '../../shared/vanRoute.ts';
import type { NavFix, Turn } from '../../shared/vanRoute.ts';
import { h, setChildren } from './dom.ts';

/** What the people in the shuttle are shown: the sat-nav, the speed, the cargo and, for the navigator, the map. */
const TURN_TEXT: Record<Turn, string> = { L: '左转', S: '直行', R: '右转' };
const TURN_ARROW: Record<Turn, string> = { L: '⬅', S: '⬆', R: '➡' };
const ROLE_TEXT: Record<VanView['role'], string> = {
  driver: '🚐 司机｜W 油门 S 刹车 A / D 方向',
  navigator: '🧭 领航员｜看地图，用 ← ↑ → 报下一个路口',
  rider: '📦 乘客｜货箱要滑时按 F，嫌慢按 Q',
};
/** The built-in sat-nav only speaks up this close to a junction when a navigator is supposed to be calling it. */
const LATE_NAV_METERS = 32;
const RED_WARNING_METERS = 45;
const U_TURN_ANGLE = 2;
const KMH = 3.6;
const CARGO_WARNING = 0.5;
const MAP = { width: 230, height: 170, pad: 10 } as const;

interface Advice {
  readonly arrow: string;
  readonly text: string;
  readonly tone: '' | 'warn' | 'good';
}

/** The one line of driving advice, in order of urgency. */
function advise(van: VanView, fix: NavFix, since: number): Advice {
  if (van.parked) return { arrow: '🅿️', text: '车停好了｜走到右手边的侧门下车', tone: 'good' };
  if (van.stalled) return { arrow: '💥', text: '追尾了，对方司机正在理论…', tone: 'warn' };
  const red = CROSSINGS.find((c) => Math.abs(van.z - c.z) < 10 && c.x - van.x > 0 && c.x - van.x < RED_WARNING_METERS && lightAt(c, since) !== 'green');
  if (red) return { arrow: '🔴', text: '前方红灯，停在线后！', tone: 'warn' };
  if (fix.target.id === GOAL) return inBay({ ...van }) ? { arrow: '🅿️', text: '就是这儿：按住 S 刹停，停稳就算到', tone: 'good' } : { arrow: '⬆', text: '停进黄框里：松开 W 慢慢溜进去', tone: '' };
  if (Math.abs(angleDiff(yawTo(van, fix.target), van.heading)) > U_TURN_ANGLE) return { arrow: '↩', text: '走错了，请掉头', tone: 'warn' };
  const next = fix.next;
  if (!next) return { arrow: '⬆', text: '一直开进仓库院子', tone: '' };
  const metres = Math.max(0, Math.round(next.dist / 10) * 10);
  const called = van.call?.node === next.node ? van.call.dir : null;
  if (van.navigatorId && next.junction && van.role !== 'navigator') {
    if (called) return { arrow: TURN_ARROW[called], text: `前方 ${metres} 米｜领航员说${TURN_TEXT[called]}`, tone: '' };
    if (next.dist > LATE_NAV_METERS) return { arrow: '❓', text: `前方 ${metres} 米有路口｜等领航员报路…`, tone: 'warn' };
  }
  return { arrow: TURN_ARROW[next.dir], text: `前方 ${metres} 米｜${TURN_TEXT[next.dir]}`, tone: '' };
}

/** The navigator's phone: the streets, the proper route, the junctions and the van. */
function drawMap(ctx: CanvasRenderingContext2D, van: VanView, fix: NavFix): void {
  const xs = NODES.map((n) => n.x);
  const zs = NODES.map((n) => n.z);
  const [x0, x1, z0, z1] = [Math.min(...xs) - 12, Math.max(...xs) + 12, Math.min(...zs) - 12, Math.max(...zs) + 12];
  const scale = Math.min((MAP.width - MAP.pad * 2) / (x1 - x0), (MAP.height - MAP.pad * 2) / (z1 - z0));
  const px = (x: number): number => MAP.pad + (x - x0) * scale;
  const pz = (z: number): number => MAP.pad + (z - z0) * scale;
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, MAP.width, MAP.height);
  ctx.fillStyle = '#475569';
  for (const r of ROADS) ctx.fillRect(px(r.rect.x0), pz(r.rect.z0), (r.rect.x1 - r.rect.x0) * scale, (r.rect.z1 - r.rect.z0) * scale);
  ctx.fillStyle = '#f97316';
  for (const o of OBSTACLES) ctx.fillRect(px(o.rect.x0 - OBSTACLE_MARGIN), pz(o.rect.z0 - OBSTACLE_MARGIN), (o.rect.x1 - o.rect.x0 + OBSTACLE_MARGIN * 2) * scale, (o.rect.z1 - o.rect.z0 + OBSTACLE_MARGIN * 2) * scale);
  ctx.strokeStyle = '#22d3ee';
  ctx.lineWidth = 3;
  ctx.beginPath();
  routeLine().forEach((n, i) => (i === 0 ? ctx.moveTo(px(n.x), pz(n.z)) : ctx.lineTo(px(n.x), pz(n.z))));
  ctx.stroke();
  ctx.fillStyle = '#22c55e';
  ctx.fillRect(px(BAY.x) - 4, pz(BAY.z) - 4, 8, 8);
  if (fix.next) {
    const at = nodeById(fix.next.node);
    ctx.strokeStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(px(at.x), pz(at.z), 8, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.save();
  ctx.translate(px(van.x), pz(van.z));
  ctx.rotate(-van.heading);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(0, 8);
  ctx.lineTo(5, -6);
  ctx.lineTo(-5, -6);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function cargoRow(van: VanView): HTMLElement {
  const fill = h('i', van.cargo.slip > CARGO_WARNING ? 'low' : '');
  fill.style.width = `${Math.round(van.cargo.slip * 100)}%`;
  const left = van.cargo.total - van.cargo.dropped;
  return h('div', 'drive-cargo', h('span', '', `货箱完好 ${left}/${van.cargo.total}`), h('div', 'bar', fill), van.cargo.slip > CARGO_WARNING && van.role !== 'driver' ? h('b', '', '要倒了，按 F！') : null);
}

export interface DriveHud {
  /** `time` is the room clock. A null van hides everything. */
  update(van: VanView | null, time: number): void;
}

export function createDriveHud(parent: HTMLElement): DriveHud {
  const root = h('div', 'drive');
  root.hidden = true;
  const panel = h('div', 'drive-panel card');
  const map = document.createElement('canvas');
  map.className = 'drive-map';
  map.width = MAP.width;
  map.height = MAP.height;
  root.append(panel, map);
  parent.append(root);
  const ctx = map.getContext('2d');
  let drawn: VanView | null = null;
  let shown = '';

  return {
    update(van, time) {
      root.hidden = van === null;
      // The van only changes when a snapshot arrives: there is nothing to redraw in between.
      if (!van || van === drawn) return;
      drawn = van;
      const fix = navAt(van, van.heading);
      const advice = advise(van, fix, time - van.startedAt);
      const lines = [advice.arrow, advice.text, advice.tone, `${Math.round(Math.abs(van.speed) * KMH)} km/h`, `还剩 ${Math.round(fix.remaining / 5) * 5} 米`, String(Math.round(van.cargo.slip * 20)), String(van.cargo.dropped), String(van.auto), van.role];
      const key = lines.join('|');
      if (key !== shown) {
        shown = key;
        setChildren(panel, [
          h('div', `drive-nav ${advice.tone}`, h('b', '', advice.arrow), h('span', '', advice.text)),
          h('div', 'drive-row', h('span', 'drive-speed', lines[3]), h('span', '', lines[4])),
          cargoRow(van),
          van.auto && !van.parked ? h('div', 'drive-auto', van.role === 'driver' ? '导航代驾中｜按一下 W A S D 接管' : '司机走神了｜导航在龟速代驾') : null,
          h('small', '', ROLE_TEXT[van.role]),
        ]);
      }
      const showMap = van.role === 'navigator' && !van.parked;
      map.hidden = !showMap;
      if (showMap && ctx) drawMap(ctx, van, fix);
    },
  };
}

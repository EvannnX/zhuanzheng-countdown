import type { Snapshot } from '../../shared/protocol.ts';
import { OFFICE_STOP, rideAt } from '../../shared/subwayLines.ts';
import type { Ride } from '../../shared/subwayLines.ts';
import { LINE_COLORS, boardRows, headingLabel, stairsLabel, stopLabel, trainKind } from '../subwayText.ts';
import type { BoardRow } from '../subwayText.ts';
import { byId, h, raw, setChildren } from './dom.ts';

/**
 * The subway panel: on a platform, the departure board of that platform; aboard,
 * the strip map of the train you are on and the next-stop announcement. It only
 * repeats what the signs in the station say, where it can be read at any distance.
 */
const STYLE = `
#ride-hud { position: absolute; right: 16px; bottom: 16px; width: 340px; display: grid; gap: 6px; padding: 10px 14px; background: rgba(12, 13, 16, 0.92); color: #f8fafc; border-color: #0b0c0f; }
#ride-hud h3 { margin: 0; font-size: 15px; display: flex; justify-content: space-between; gap: 8px; }
#ride-hud h3 small { font-size: 12px; font-weight: 700; color: #cbd5e1; }
#ride-hud .dep { display: grid; grid-template-columns: 24px 1fr auto; gap: 8px; align-items: center; font-weight: 800; font-size: 14px; color: #fb923c; }
#ride-hud .dep.now { color: #4ade80; }
#ride-hud .dep small { display: block; font-size: 11px; font-weight: 700; color: #fca5a5; }
#ride-hud .bullet { width: 22px; height: 22px; border-radius: 50%; display: grid; place-items: center; color: #fff; font-size: 13px; font-weight: 900; }
#ride-hud .bullet.express { border-radius: 3px; transform: rotate(45deg) scale(0.82); }
#ride-hud .bullet.express span { transform: rotate(-45deg); }
#ride-hud .strip { display: flex; flex-wrap: wrap; gap: 4px 6px; font-size: 12px; font-weight: 800; }
#ride-hud .strip span { padding: 1px 6px; border-radius: 99px; background: #334155; }
#ride-hud .strip .here { background: #f8fafc; color: #0f172a; }
#ride-hud .strip .skip { background: none; color: #64748b; text-decoration: line-through; }
#ride-hud .strip .office { outline: 2px solid #facc15; }
#ride-hud .say { font-size: 14px; font-weight: 800; color: #fb923c; }
#ride-hud .say.open { color: #4ade80; }
#ride-hud .foot { font-size: 11px; font-weight: 700; color: #94a3b8; }
`;

export interface RideHud {
  update(snap: Snapshot | null, t: number): void;
}

function bullet(row: Pick<BoardRow, 'line' | 'express'>): HTMLElement {
  const el = h('i', row.express ? 'bullet express' : 'bullet', h('span', '', raw(row.line)));
  el.style.background = LINE_COLORS[row.line];
  return el;
}

function platformPanel(stop: number, dir: 'out' | 'back', t: number): HTMLElement[] {
  const rows = boardRows(stop, dir, t).map((row) => h('div', row.boarding ? 'dep now' : 'dep', bullet(row), h('div', '', raw(row.dest), row.note ? h('small', '', raw(row.note)) : null), raw(row.wait)));
  return [h('h3', '', raw(`🚉 ${stopLabel(stop)}`), h('small', '', raw(headingLabel(stop, dir)))), ...rows, h('div', 'foot', raw(stairsLabel(stop)))];
}

/** The stations still ahead of this train, in the order it reaches them. */
function strip(ride: Ride): HTMLElement {
  const v = ride.visit;
  const ahead = v.dir === 'out' ? v.service.path.slice(v.pos) : v.service.path.slice(0, v.pos + 1).reverse();
  return h(
    'div',
    'strip',
    ...ahead.map((station) => {
      const kinds = [station === ride.nextStop ? 'here' : '', v.service.stops.includes(station) ? '' : 'skip', station === OFFICE_STOP ? 'office' : ''];
      return h('span', kinds.filter(Boolean).join(' '), raw(stopLabel(station)));
    }),
  );
}

function trainPanel(ride: Ride): HTMLElement[] {
  const v = ride.visit;
  const head = { line: v.service.line, express: v.dir === 'out' && v.service.express };
  const name = stopLabel(ride.nextStop);
  const say = ride.doorsOpen ? h('div', 'say open', `本站 ${name}｜${Math.ceil(ride.closesIn)} 秒后关门`) : h('div', 'say', `下一站 ${name}｜${Math.ceil(ride.opensIn)} 秒后开门`);
  return [h('h3', '', bullet(head), raw(trainKind(v)), h('small', '', raw(headingLabel(v.station, v.dir)))), strip(ride), say, h('div', 'foot', '门开着时自己走出车门才算下车')];
}

export function createRideHud(): RideHud {
  const style = document.createElement('style');
  style.textContent = STYLE;
  document.head.appendChild(style);
  const root = h('div', 'card');
  root.id = 'ride-hud';
  root.hidden = true;
  byId('hud').appendChild(root);
  let shown = '';
  return {
    update(snap, t) {
      const stage = snap?.phase === 'day' ? snap.you.stage : null;
      root.hidden = stage !== 'subway' && stage !== 'train';
      if (!snap || root.hidden) return;
      const { stop, dir, run } = snap.you.metro;
      // Redrawn once a second: the countdowns are whole seconds.
      const key = `${stage}:${stop}:${dir}:${run}:${Math.floor(t)}`;
      if (key === shown) return;
      shown = key;
      setChildren(root, stage === 'subway' ? platformPanel(stop, dir, t) : trainPanel(rideAt(dir, run, t)));
    },
  };
}

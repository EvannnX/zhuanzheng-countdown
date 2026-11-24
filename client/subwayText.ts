import { TRAIN } from '../shared/hazards.ts';
import { HOME_STOP, OFFICE_STOP, STOPS, departures, destinationOf, headingOf, platformDir, stairsOpen } from '../shared/subwayLines.ts';
import type { Dir, LineId, Visit } from '../shared/subwayLines.ts';
import { tr } from './i18n.ts';

/**
 * What the subway's signs, boards and HUD panels say. The words are built here
 * once, in the game's own Chinese, and translated where they are shown.
 */
export const LINE_COLORS: Record<LineId, string> = { '7': '#b933ad', G: '#6cbe45' };

export const stopLabel = (station: number): string => tr(STOPS[station].name);

/** "鲸跃大厦方向", or "回程｜幸福里方向" on a platform whose trains run back towards home. */
export function headingLabel(station: number, dir: Dir): string {
  const towards = `${STOPS[headingOf(station, dir)].name}方向`;
  return tr(platformDir(station, dir) === 'back' ? `回程｜${towards}` : towards);
}

/** What kind of train this is, in two or three words. */
export function trainKind(v: Visit): string {
  if (v.dir === 'back') return tr('回程');
  return tr(v.service.express ? '快车' : '慢车');
}

/** The stations an express runs through on the rest of its trip, as "不停 早八路 画饼桥"; empty for a train that stops everywhere. */
export function skipNote(v: Visit): string {
  if (v.dir === 'back') return '';
  const skipped = v.service.path.slice(v.pos + 1).filter((station) => !v.service.stops.includes(station));
  return skipped.length === 0 ? '' : `${tr('不停')} ${skipped.map(stopLabel).join(' ')}`;
}

export interface BoardRow {
  readonly line: LineId;
  readonly express: boolean;
  readonly dest: string;
  readonly note: string;
  readonly wait: string;
  /** The train is at the platform with its doors open. */
  readonly boarding: boolean;
}

function waitLabel(wait: number, stops: boolean): string {
  if (!stops) return tr('通过');
  if (wait <= 0) return tr('开门中');
  return wait <= TRAIN.arrive ? tr('进站') : `${Math.ceil(wait)} ${tr('秒')}`;
}

const BOARD_ROWS = 3;

/** The departure board of one platform. */
export function boardRows(station: number, dir: Dir, t: number): BoardRow[] {
  return departures(station, dir, t, BOARD_ROWS).map(({ visit, wait }) => ({
    line: visit.service.line,
    express: visit.service.express,
    dest: `${trainKind(visit)} ${stopLabel(visit.dir === 'back' ? HOME_STOP : destinationOf(visit))}`,
    note: visit.stops ? skipNote(visit) : tr('不停本站'),
    wait: waitLabel(wait, visit.stops),
    boarding: visit.stops && wait <= 0,
  }));
}

/** The sign over the stairs at the west end: where they lead from this station. */
export function stairsLabel(station: number): string {
  if (station === OFFICE_STOP || station === HOME_STOP) return `↑ ${tr('出口')} EXIT｜${stopLabel(station)}`;
  return stairsOpen(station) ? `⇄ ${tr('去对面站台')}` : `✕ ${tr('本站出口关闭')}`;
}

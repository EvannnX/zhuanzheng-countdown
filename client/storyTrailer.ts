import type { Point, Shot } from './cutscene.ts';
import type { ActorId, Cue, Spot } from './scene/cast.ts';

/** Staged crowd scenes for the trailer (`?cine=trailer&shot=n`): never played in a real room. */
const SHOT_SECONDS = 4.5;
const NORTH = Math.PI;
const EAST = Math.PI / 2;
const RUNNERS: readonly ActorId[] = ['a', 'b', 'c', 'd', 'e', 'f'];

const staged = (from: Point, to: Point, lookFrom: Point, lookTo: Point, cast: readonly Cue[]): Shot => ({ from, to, lookFrom, lookTo, seconds: SHOT_SECONDS, text: '', cast });

/** A pack running the same way, each a little behind and beside the one before. */
const pack = (count: number, start: Spot, end: Spot, gap: Spot, extra: Partial<Cue> = {}): Cue[] =>
  RUNNERS.slice(0, count).map((who, i): Cue => ({ who, from: [start[0] + gap[0] * i, start[1] + gap[1] * i], to: [end[0] + gap[0] * i, end[1] + gap[1] * i], wait: i * 0.04, ...extra }));

export const TRAILER: readonly Shot[] = [
  // 0: pyjama race for the one sink
  staged([16.1, 2.5, 602.4], [16, 2.3, 602.8], [14.2, 1, 604.6], [14.2, 1, 604], [
    { who: 'a', from: [13.2, 607.4], to: [14.4, 602.2], pajamas: true },
    { who: 'b', from: [14.6, 608], to: [15, 603.2], pajamas: true, wait: 0.1 },
    { who: 'c', from: [15.8, 608.4], to: [13.9, 603.4], pajamas: true, wait: 0.18 },
    { who: 'd', from: [14, 608.8], to: [14.6, 604.2], pajamas: true, wait: 0.26 },
  ]),
  // 1: one brushes, the rest queue and dress
  staged([15.9, 1.9, 604.9], [15.5, 1.8, 604.5], [14.4, 1.2, 602.6], [14.4, 1.2, 602.6], [
    { who: 'a', from: [14.4, 602], yaw: EAST, status: 'wash', pajamas: true },
    { who: 'b', from: [13.9, 603.1], yaw: NORTH, status: 'dress', pajamas: true },
    { who: 'c', from: [14.9, 603.5], yaw: NORTH, status: 'eat', pajamas: true },
  ]),
  // 2: everyone sprints over the crossing
  staged([116, 3.6, 603], [116, 2.4, 607], [116, 0.8, 620], [116, 1.2, 632], pack(6, [113.6, 607], [114, 634], [1, -0.7])),
  // 3: the platform dash
  staged([207.6, 2.1, 603.6], [210, 1.8, 604], [226, 1.3, 605.6], [226, 1.4, 606], pack(5, [211, 604.2], [225, 605], [-1.3, 0.25])),
  // 4: the lobby stampede towards the gates
  staged([509.6, 2.2, 629.4], [510.6, 1.9, 630.4], [515.5, 1.2, 631], [516, 1.2, 632.6], pack(6, [514, 627], [515.2, 633.4], [0.55, -0.6])),
  // 5: the director chases a whole row of slackers down the aisle
  staged([2.4, 1.9, 7.8], [3.2, 1.75, 7.4], [12, 1.1, 5.1], [10, 1.1, 5.1], [
    ...pack(4, [18, 5], [5, 5.2], [1.4, 0.12], { carrying: 'milktea' }),
    { who: 'boss', from: [25.5, 5.1], to: [11.2, 5.1], wait: 0.08 },
  ]),
  // 6: two carry together, one walks in front with the paperwork
  staged([28.6, 1.8, 26.4], [29.4, 1.7, 26], [32.6, 1.1, 23.6], [33.2, 1.1, 24], [
    { who: 'a', from: [30, 22.2], to: [35, 24.4], carrying: 'parcel' },
    { who: 'b', from: [30.2, 23.2], to: [35.2, 25.4], carrying: 'parcel' },
    { who: 'c', from: [31.4, 22.6], to: [36.4, 24.8], carrying: 'doc' },
  ]),
  // 7: caught on the phone
  staged([8.5, 2.05, 5.6], [8.9, 1.9, 5], [11.2, 1.1, 4.3], [11.2, 1.1, 4.3], [
    { who: 'd', from: [10.6, 4.05], yaw: NORTH, status: 'phone' },
    { who: 'e', from: [13.8, 4.05], yaw: NORTH, status: 'phone' },
    { who: 'boss', from: [17.5, 5], to: [11.7, 4.8], wait: 0.1 },
  ]),
  // 8: the poster line-up in front of the tower (held still for a screenshot)
  staged([515, 0.75, 602.6], [515, 0.75, 602.6], [515, 3.3, 612], [515, 3.3, 612], [
    { who: 'a', from: [515, 605.2], yaw: NORTH, carrying: 'parcel' },
    { who: 'b', from: [513.9, 605.9], yaw: NORTH, carrying: 'coffee' },
    { who: 'c', from: [516.1, 605.9], yaw: NORTH, carrying: 'doc' },
    { who: 'd', from: [512.8, 606.7], yaw: NORTH, status: 'phone' },
    { who: 'e', from: [517.2, 606.7], yaw: NORTH, carrying: 'milktea' },
  ]),
];

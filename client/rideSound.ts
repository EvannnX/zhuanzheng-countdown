import { TRAIN } from '../shared/hazards.ts';
import { platformAt, rideAt } from '../shared/subwayLines.ts';
import type { Dir, PlatformState } from '../shared/subwayLines.ts';
import { cuesCrossed } from './soundCues.ts';
import type { Cue } from './soundCues.ts';
import type { ShotId } from './soundscapeScenes.ts';

/**
 * The rule for train sounds, in one place:
 *  - On a platform you hear the trains of that platform: the whoosh of one pulling in,
 *    pulling out or running through, and its doors. A cycle without a train is silent.
 *  - Inside a car you hear its doors and nothing else until it moves. The rumble is
 *    the train's own speed: silent at every stop, easing in after the doors shut and
 *    out again before the next station. A pass-by whoosh is never played in the car,
 *    and one that was still ringing from the platform is cut as you step aboard.
 */
/** The pass-by recording swells for about this long before it peaks. */
const PASS_LEAD = 1.5;
/** The warning beeps in the door recording end with the doors shutting this long after it starts. */
const DOOR_CLOSE_LEAD = 4.8;
const DEPART_LEAD = 0.5;
const PASS_AT = (TRAIN.arrive + TRAIN.open) / 2;

type Needs = 'stopsHere' | 'stopsNext' | 'runsThrough';
interface TrainCue extends Cue<ShotId> {
  readonly needs: Needs;
}

const PLATFORM_CUES: readonly TrainCue[] = [
  { at: TRAIN.period - PASS_LEAD, sound: 'trainPass', needs: 'stopsNext' },
  { at: TRAIN.arrive, sound: 'doorOpen', needs: 'stopsHere' },
  { at: Math.max(TRAIN.arrive, TRAIN.open - DOOR_CLOSE_LEAD), sound: 'doorClose', needs: 'stopsHere' },
  { at: TRAIN.open - DEPART_LEAD, sound: 'trainPass', needs: 'stopsHere' },
  { at: PASS_AT - PASS_LEAD, sound: 'trainPass', needs: 'runsThrough' },
];

/** The only one-shots a rider ever hears: the doors of the car they are standing in. */
export const CAR_SHOTS: readonly ShotId[] = ['doorOpen', 'doorClose'];
const CAR_CUES: readonly Cue<ShotId>[] = PLATFORM_CUES.filter((cue) => cue.needs === 'stopsHere' && CAR_SHOTS.includes(cue.sound));
/** Shots that belong to the platform and must not follow you into the car. */
export const HUSHED_ABOARD: readonly ShotId[] = ['trainPass'];

const met = (needs: Needs, p: PlatformState): boolean => {
  if (needs === 'stopsNext') return p.next?.stops === true;
  return needs === 'stopsHere' ? p.here?.stops === true : p.here !== null && !p.here.stops;
};

/** Effects due on the platform of (`stop`, `dir`) between two frames. */
export function platformShots(stop: number, dir: Dir, previous: number, now: number): ShotId[] {
  const state = platformAt(stop, dir, previous);
  return PLATFORM_CUES.filter((cue) => met(cue.needs, state) && cuesCrossed([cue], TRAIN.period, previous, now).length > 0).map((cue) => cue.sound);
}

/** Effects due inside train (`dir`, `run`) between two frames: its doors, at stations where they open. */
export function carShots(dir: Dir, run: number, previous: number, now: number): ShotId[] {
  return rideAt(dir, run, previous).visit.stops ? cuesCrossed(CAR_CUES, TRAIN.period, previous, now) : [];
}

/** Share of the running loop's volume heard in the car: nothing while it stands, all of it at speed. */
export const rumbleShare = (dir: Dir, run: number, t: number): number => rideAt(dir, run, t).speed;

import { RECRUIT_FILM_SECONDS } from '../shared/constants.ts';
import type { PlayerView, Snapshot } from '../shared/protocol.ts';
import type { Point, Shot } from './cutscene.ts';
import type { ActorId, Cue } from './scene/cast.ts';

type Person = Pick<PlayerView, 'id' | 'name' | 'look' | 'fired'>;
/** What the film needs from a snapshot: who is in the room and who was recruited overnight. */
export type RecruitNews = Pick<Snapshot, 'phase' | 'day' | 'recruits'> & { readonly players: readonly Person[] };

const SOUTH = 0;
const NORTH = Math.PI;
const EAST = Math.PI / 2;
const WEST = -Math.PI / 2;
const NAME_SEPARATOR = '、';
/** Keys of recruitment films start with this, so a new intake can forget them. */
export const RECRUIT_PREFIX = 'recruit:';

/** Body slots of the cast: recruits take the first ones, the line-up the rest. */
const SLOTS: readonly ActorId[] = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
/** Share of the film each shot gets: the office, the line-up, the stare back. */
const SHOT_SHARES = [0.36, 0.32, 0.32] as const;

/** The director's office: he and the recruits stand face to face in front of his desk. */
const BOSS_SPOT = [36.6, 4.9] as const;
const OFFICE_MARK = { x: 34.7, z: 5 };
/** Several recruits queue up one behind the other, slightly staggered so the side-on camera sees each. */
const QUEUE_GAP = 0.95;
const QUEUE_STAGGER = 0.35;
/** The 12th-floor reception: the interns in a row, their new supervisors facing them. */
const LINE_Z = 23.6;
const WATCH_Z = 20.9;
const CENTRE_X = 32.5;
const LINE_GAP = 1.15;
const WATCH_GAP = 1;
/** Every other supervisor stands half a step back, so the side-on camera sees them all. */
const WATCH_STAGGER = 0.5;

const spread = (index: number, count: number, gap: number): number => (index - (count - 1) / 2) * gap;
const played = (p: Person, slot: number): Pick<Cue, 'who' | 'look' | 'name'> => ({ who: SLOTS[slot % SLOTS.length], look: p.look, name: p.name });

/** Names the film of a morning; `null` when nobody was recruited overnight. */
export const recruitKey = (snap: RecruitNews): string | null => (snap.phase === 'day' && snap.recruits.length > 0 ? `${RECRUIT_PREFIX}${snap.day}` : null);

function officeCast(recruits: readonly Person[]): Cue[] {
  const called = recruits.map((p, i): Cue => ({ ...played(p, i), from: [OFFICE_MARK.x - i * QUEUE_GAP, OFFICE_MARK.z + (i % 2) * QUEUE_STAGGER], yaw: EAST }));
  return [{ who: 'boss', from: BOSS_SPOT, yaw: WEST, carrying: 'doc' }, ...called];
}

function receptionCast(recruits: readonly Person[], interns: readonly Person[]): Cue[] {
  const watchers = recruits.map((p, i): Cue => ({ ...played(p, i), from: [CENTRE_X + spread(i, recruits.length, WATCH_GAP), WATCH_Z - (i % 2) * WATCH_STAGGER], yaw: SOUTH, carrying: 'doc' }));
  const line = interns.map((p, i): Cue => ({ ...played(p, recruits.length + i), from: [CENTRE_X + spread(i, interns.length, LINE_GAP), LINE_Z], yaw: NORTH }));
  return [...watchers, ...line];
}

const still = (eye: Point, eyeTo: Point, look: Point, share: number, text: string, cast: readonly Cue[]): Shot => ({ from: eye, to: eyeTo, lookFrom: look, lookTo: look, seconds: RECRUIT_FILM_SECONDS * share, text, cast });

/**
 * How yesterday's sacked interns became supervisors, played by the real players:
 * the director hands over the job, then the recruits and the remaining interns face each other.
 */
export function recruitShots(snap: RecruitNews): readonly Shot[] {
  const recruits = snap.recruits.flatMap((id) => snap.players.filter((p) => p.id === id));
  if (recruits.length === 0) return [];
  const interns = snap.players.filter((p) => !p.fired);
  const names = recruits.map((p) => p.name).join(NAME_SEPARATOR);
  const reception = receptionCast(recruits, interns);
  return [
    still([35.9, 1.8, 8.8], [35.7, 1.6, 7.6], [35.65, 1.2, 4.9], SHOT_SHARES[0], `${names} 昨天被劝退了。王总监却把人叫回办公室，递来一块写着“监工”的牌子。`, officeCast(recruits)),
    still([36.8, 2, 20.5], [36.3, 1.9, 20.8], [32.6, 1.2, 22.6], SHOT_SHARES[1], `从今天起，${names} 不挣 KPI，只管盯着昔日的同事。`, reception),
    still([32.8, 2.8, 25.4], [32.6, 2.7, 24.9], [32.5, 1.1, WATCH_Z], SHOT_SHARES[2], '昨天还一起挤地铁的室友，今天隔着一块牌子对视。上班吧。', reception),
  ];
}

const DEMO_NAMES = ['Ming', 'Alex', 'Zhen', 'Zhou', 'Mia'];
/** `?cine=recruit` (one recruit) and `?cine=recruit2` (two at once): art review without a room. */
export function recruitDemo(recruited: number): RecruitNews {
  const players = DEMO_NAMES.map((name, i) => ({ id: `p${i}`, name, look: i, fired: i < recruited }));
  return { phase: 'day', day: 2, recruits: players.filter((p) => p.fired).map((p) => p.id), players };
}

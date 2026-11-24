import { describe, expect, test } from 'vitest';
import { LIFT } from '../shared/hazards.ts';
import { takeLift } from './liftWalk.ts';
import { COMMUTE_SECONDS, MAX_WARNINGS, RECRUIT_FILM_SECONDS, SUMMARY_SECONDS } from '../shared/constants.ts';
import { stationById } from '../shared/world.ts';
import { arrive } from '../server/sim/commute.ts';
import { getPrompts } from '../server/sim/prompts.ts';
import { buildSnapshots } from '../server/sim/snapshot.ts';
import { addPlayer, createGame, patchPlayer, removePlayer, warn } from '../server/sim/state.ts';
import type { GameState, Player } from '../server/sim/state.ts';
import { applyCommand, startDay, step } from '../server/sim/step.ts';

const DT = 0.05;
const NAMES = ['甲', '乙', '丙'];

function morning(players = 2): GameState {
  const lobby = NAMES.slice(0, players).reduce((s, name, i) => addPlayer(s, `p${i + 1}`, name), createGame('1234', 7));
  const started = applyCommand({ ...lobby, introShown: true }, 'p1', { t: 'start' });
  return { ...started, eventQueue: [], outbox: [] };
}

function run(s: GameState, seconds: number): GameState {
  let state = s;
  for (let t = 0; t < seconds; t += DT) state = step(state, DT);
  return state;
}

const sack = (s: GameState, pid: string): GameState => warn(s, pid, MAX_WARNINGS, '三次警告');
const at = (s: GameState, pid: string, stationId: string, patch: Partial<Player> = {}): GameState => {
  const st = stationById(stationId);
  if (!st) throw new Error(`no station ${stationId}`);
  return patchPlayer(s, pid, { x: st.x, z: st.z, movedAt: s.time, ...patch });
};
const acts = (s: GameState, pid: string): string[] => getPrompts(s, s.players[pid]).map((p) => p.act);
const heard = (s: GameState, text: string): boolean => s.outbox.some((o) => o.text.includes(text));
const snapOf = (s: GameState, pid: string) => {
  const snap = buildSnapshots(s).get(pid);
  if (!snap) throw new Error(`no snapshot for ${pid}`);
  return snap;
};

/** Day two of a room where p2 was sacked on day one. */
const dayAfterSacking = (players = 2): GameState => ({ ...startDay(sack(morning(players), 'p2'), 2), eventQueue: [], outbox: [] });

describe('a supervisor commutes like everyone else', () => {
  test('the day after being sacked starts in the shared flat, not at work', () => {
    // Arrange / Act
    const s = dayAfterSacking();

    // Assert
    expect(s.players.p2.fired).toBe(true);
    expect(s.players.p2.stage).toBe('home');
    expect(s.players.p2.x).toBe(startDay(morning(), 2).players.p2.x);
    expect(s.players.p2.clockedIn).toBe(false);
  });

  test('at home a supervisor may only leave: no sink, no wardrobe, no breakfast taken from interns', () => {
    const s = dayAfterSacking();

    expect(acts(at(s, 'p2', 'fridge'), 'p2')).toEqual([]);
    expect(acts(at(s, 'p2', 'wash0'), 'p2')).toEqual([]);
    expect(acts(at(s, 'p2', 'wardrobe'), 'p2')).toEqual([]);
    expect(acts(at(s, 'p2', 'homedoor'), 'p2')).toEqual(['exit']);
    expect(s.breakfastLeft).toBe(1);
  });

  test('walking out of the door moves the supervisor on to the street stage', () => {
    const s = at(dayAfterSacking(), 'p2', 'homedoor');

    const out = applyCommand(s, 'p2', { t: 'act', act: 'exit', target: 'homedoor' });

    expect(out.players.p2.stage).toBe('street');
    expect(acts(out, 'p2')).not.toContain('shove');
    expect(acts(out, 'p2')).not.toContain('banana');
  });

  test('the to-do list points the way and drops the intern-only chores', () => {
    const s = dayAfterSacking();

    const mine = snapOf(s, 'p2').you.tasks.map((t) => t.uid);
    const theirs = snapOf(s, 'p1').you.tasks.map((t) => t.uid);

    expect(mine).toEqual(['exit']);
    expect(snapOf(s, 'p2').you.tasks[0].target).toBe('homedoor');
    expect(theirs).toEqual(['wash', 'dress', 'eat', 'exit']);
  });

  test('the lift lets a supervisor out on the office floor, where the powers are back', () => {
    const s: GameState = { ...dayAfterSacking(), site: 'office' };
    const riding = patchPlayer(s, 'p2', { stage: 'lobby', badged: true });

    const out = takeLift(riding, 'p2', LIFT.ground, LIFT.office);

    expect(out.players.p2.stage).toBe('work');
    expect(out.players.p2.tasks).toEqual([]);
    expect(acts(out, 'p2')).toContain('summon');
  });

  test('arriving earns nothing, costs nothing when late, and leaves the first-arrival prize to an intern', () => {
    // Arrange: well past 9:00, the supervisor gets there before the intern.
    const late = run(dayAfterSacking(), RECRUIT_FILM_SECONDS + COMMUTE_SECONDS + 1);
    const kpi = late.players.p2.kpi;

    // Act
    const there = arrive({ ...late, outbox: [] }, 'p2');

    // Assert
    expect(there.players.p2.kpi).toBe(kpi);
    expect(there.players.p2.clockedIn).toBe(true);
    expect(there.arrivals).toBe(0);
    expect(heard(there, '迟到')).toBe(false);

    const groomed = patchPlayer(dayAfterSacking(), 'p1', { washed: true, dressed: true });
    const early = arrive(arrive(groomed, 'p2'), 'p1');
    expect(heard(early, '第一个到公司')).toBe(true);
    expect(early.players.p1.kpi).toBeGreaterThan(0);
  });
});

describe('the recruitment film is announced once', () => {
  test('whoever was sacked yesterday is listed for the first snapshot of the morning', () => {
    const s = dayAfterSacking();

    expect(s.recruits).toEqual(['p2']);
    expect(snapOf(s, 'p1').recruits).toEqual(['p2']);
    expect(snapOf(s, 'p2').recruits).toEqual(['p2']);
    expect(snapOf(s, 'p1').players.map((p) => p.id).sort()).toEqual(['p1', 'p2']);
  });

  test('the day clock only starts after the film, so nobody loses commute time to it', () => {
    const before = sack(morning(), 'p2');

    const s = startDay(before, 2);

    expect(s.dayStartedAt).toBe(before.time + RECRUIT_FILM_SECONDS);
    expect(snapOf(s, 'p1').workIn).toBe(COMMUTE_SECONDS);
    expect(startDay(morning(), 2).dayStartedAt).toBe(morning().time);
  });

  test('the list is cleared when the film is over and stays empty on later days', () => {
    const s = dayAfterSacking();

    expect(run(s, RECRUIT_FILM_SECONDS - 1).recruits).toEqual(['p2']);
    const after = run(s, RECRUIT_FILM_SECONDS + 0.5);
    expect(after.recruits).toEqual([]);
    expect(snapOf(after, 'p1').recruits).toEqual([]);
    expect(startDay(after, 3).recruits).toEqual([]);
  });

  test('two interns sacked on the same day share one film, in seat order', () => {
    const s = startDay(sack(sack(morning(3), 'p3'), 'p2'), 2);

    expect(s.recruits).toEqual(['p2', 'p3']);
  });

  test('a new intake forgets the old supervisors', () => {
    const final = { ...dayAfterSacking(), phase: 'final' as const };

    const again = applyCommand(applyCommand(final, 'p1', { t: 'restart' }), 'p1', { t: 'start' });

    expect(again.recruits).toEqual([]);
    expect(again.players.p2.fired).toBe(false);
    expect(startDay(again, 2).recruits).toEqual([]);
  });
});

describe('nobody left to supervise', () => {
  test('playing alone, the third strike ends the run on the final screen: no supervisor phase', () => {
    const s = sack(morning(1), 'p1');

    expect(s.phase).toBe('final');
    expect(s.players.p1.fired).toBe(true);
    expect(s.recruits).toEqual([]);
    expect(heard(s, '监工')).toBe(false);
    expect(heard(s, '实习期提前结束')).toBe(true);
    expect(getPrompts(s, s.players.p1)).toEqual([]);
    expect(snapOf(s, 'p1').ranking[0]).toMatchObject({ fired: true, promoted: false });
    expect(run(s, SUMMARY_SECONDS + 5).phase).toBe('final');
  });

  test('with company the first sacking makes a supervisor and the day goes on', () => {
    const s = sack(morning(2), 'p2');

    expect(s.phase).toBe('day');
    expect(heard(s, '返聘成了监工')).toBe(true);
    expect(run(s, 5).phase).toBe('day');
  });

  test('a room down to one intern and one supervisor keeps playing into the next day', () => {
    const s = run(dayAfterSacking(), RECRUIT_FILM_SECONDS + 5);

    expect(s.phase).toBe('day');
    expect(s.day).toBe(2);
    expect(s.players.p1.fired).toBe(false);
  });

  test('when the last intern is sacked too, the run ends', () => {
    const s = sack(dayAfterSacking(), 'p1');

    expect(s.phase).toBe('final');
    expect(heard(s, '实习期提前结束')).toBe(true);
  });

  test('when the last intern leaves the room, the supervisors are sent home', () => {
    const alone = removePlayer(dayAfterSacking(), 'p1');

    expect(step(alone, DT).phase).toBe('final');
  });
});

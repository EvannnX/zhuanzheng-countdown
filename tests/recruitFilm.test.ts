import { beforeAll, describe, expect, test } from 'vitest';
import { RECRUIT_FILM_SECONDS } from '../shared/constants.ts';
import { setLang, tr } from '../client/i18n.ts';
import { isWipedOut } from '../client/story.ts';
import { RECRUIT_PREFIX, recruitDemo, recruitKey, recruitShots } from '../client/storyRecruit.ts';
import type { RecruitNews } from '../client/storyRecruit.ts';

const CJK = /[一-鿿]/;
const news: RecruitNews = {
  phase: 'day',
  day: 3,
  recruits: ['p2'],
  players: [
    { id: 'p1', name: '小明', look: 0, fired: false },
    { id: 'p2', name: 'Alex', look: 1, fired: true },
    { id: 'p3', name: '阿珍', look: 2, fired: false },
    { id: 'p4', name: '老周', look: 3, fired: true },
  ],
};

beforeAll(() => setLang('en'));

describe('the recruitment film', () => {
  test('is only due on a morning with fresh recruits', () => {
    expect(recruitKey(news)).toBe(`${RECRUIT_PREFIX}3`);
    expect(recruitKey({ ...news, recruits: [] })).toBeNull();
    expect(recruitKey({ ...news, phase: 'summary' })).toBeNull();
    expect(recruitShots({ ...news, recruits: [] })).toEqual([]);
    expect(recruitShots({ ...news, recruits: ['gone'] })).toEqual([]);
  });

  test('lasts exactly as long as the server holds the day clock for it', () => {
    const total = recruitShots(news).reduce((sum, shot) => sum + shot.seconds, 0);

    expect(total).toBeCloseTo(RECRUIT_FILM_SECONDS, 6);
  });

  test('casts the real players: the recruit with the director, then facing the interns still in the race', () => {
    const [office, lineUp, stare] = recruitShots(news);
    const named = (cast: typeof office.cast) => (cast ?? []).map((cue) => `${cue.name ?? cue.who}:${cue.look ?? '-'}`);

    expect(named(office.cast)).toEqual(['boss:-', 'Alex:1']);
    expect(named(lineUp.cast)).toEqual(['Alex:1', '小明:0', '阿珍:2']);
    expect(stare.cast).toBe(lineUp.cast);
    // Nobody shares a body slot, and the two sides look at each other.
    const slots = (lineUp.cast ?? []).map((cue) => cue.who);
    expect(new Set(slots).size).toBe(slots.length);
    const [recruit, intern] = lineUp.cast ?? [];
    expect(Math.abs((recruit.yaw ?? 0) - (intern.yaw ?? 0))).toBeCloseTo(Math.PI, 6);
    expect(recruit.from[1]).toBeLessThan(intern.from[1]);
  });

  test('names every recruit of the night in one film, and its captions read in English', () => {
    const shots = recruitShots(recruitDemo(2));

    expect(shots[0].text).toContain('Ming、Alex');
    expect(shots[0].cast).toHaveLength(3);
    expect(shots.map((shot) => tr(shot.text)).filter((line) => CJK.test(line))).toEqual([]);
    expect(tr(shots[0].text)).toContain('Ming, Alex');
    expect(shots.every((shot) => !shot.text.includes('·'))).toBe(true);
  });
});

describe('an internship with nobody left', () => {
  test('is recognised from the ranking alone', () => {
    const row = { id: 'p1', name: 'A', kpi: 0, today: 0, warnings: 3, promoted: false };

    expect(isWipedOut({ ranking: [{ ...row, fired: true }] })).toBe(true);
    expect(isWipedOut({ ranking: [{ ...row, fired: true }, { ...row, id: 'p2', fired: false }] })).toBe(false);
    expect(isWipedOut({ ranking: [] })).toBe(false);
  });
});

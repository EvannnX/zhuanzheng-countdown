import {
  DAY_KPI_TARGET,
  DAY_SECONDS,
  ENERGY_DRAIN_PER_SECOND,
  HOME_ENERGY,
  MAX_BANANAS,
  MAX_ENERGY,
  MAX_MOVE_SPEED,
  MOVE_SLACK_METERS,
  RECRUIT_FILM_SECONDS,
  SLACK_RATE,
  SUMMARY_SECONDS,
  INTRO_SECONDS,
  promoteQuota,
  TOTAL_DAYS,
} from '../../shared/constants.ts';
import { clamp, dist } from '../../shared/geometry.ts';
import type { Site } from '../../shared/tasks.ts';
import type { Command, RankRow } from '../../shared/protocol.ts';
import { homeSpawn } from '../../shared/world.ts';
import { balanceCrate, buy, cancelBusy, finishMinigame, startAct, tickHolds } from './acts.ts';
import { driveInput } from './van.ts';
import { okrGoal, settleGoal } from './teamwork.ts';
import { newTaskTitles } from './tasks.ts';
import { tickRestroom } from './restroom.ts';
import { breakfastPortions, tickRides, tickHazards } from './commute.ts';
import { tickDetection, tickPrinterBlame } from './detection.ts';
import { scheduleEvents, tickEvents } from './events.ts';
import { tickNpcs } from './npc.ts';
import { settleRanking, tickTraps } from './rivalry.ts';
import { FRESH_TRIP, activePlayers, closeEarly, freshNpcs, isWipedOut, patchPlayer, playerList, resetStats, say } from './state.ts';
import type { GameState, Player } from './state.ts';

const mapPlayers = (s: GameState, fn: (p: Player) => Player): GameState => ({
  ...s,
  players: Object.fromEntries(playerList(s).map((p) => [p.id, fn(p)])),
});

/** Days 2 and 4 are spent on loan to the client's warehouse. */
const SITES: readonly Site[] = ['office', 'warehouse', 'office', 'warehouse', 'office'];

/** Everyone, supervisors included, wakes up in the shared flat with a clean slate. */
const wakeUp = (p: Player, time: number, day: number): Player => ({
  ...p,
  ...homeSpawn(p.deskIndex),
  movedAt: time,
  spawnSeq: p.spawnSeq + 1,
  energy: HOME_ENERGY,
  // Supervisors set out from the shared flat like everyone else.
  stage: 'home' as const,
  washed: false,
  dressed: false,
  ate: false,
  pancake: false,
  airborne: false,
  dayStartKpi: p.kpi,
  ...FRESH_TRIP,
  safeUntil: 0,
  shoveReadyAt: 0,
  // Everyone finds one free banana peel in the bin each morning.
  bananas: Math.min(MAX_BANANAS, p.bananas + 1),
  warnings: p.fired ? p.warnings : Math.max(0, p.warnings - (day > 1 ? 1 : 0)),
  carrying: null,
  busy: null,
  tasks: [],
  exposure: 0,
  immuneUntil: 0,
});

/** Whoever was sacked yesterday is introduced as a supervisor this morning, in seat order. */
const recruitsOf = (s: GameState, day: number): string[] =>
  playerList(s)
    .filter((p) => p.fired && p.firedDay > 0 && p.firedDay === day - 1)
    .sort((a, b) => a.deskIndex - b.deskIndex)
    .map((p) => p.id);

export function startDay(s: GameState, day: number): GameState {
  const site = SITES[(day - 1) % SITES.length];
  // Supervisors neither eat breakfast nor count towards the team's goal.
  const headcount = activePlayers(s).length;
  const recruits = recruitsOf(s, day);
  // The recruitment film plays before the alarm: nobody loses commute time to it.
  const startsAt = s.time + (recruits.length > 0 ? RECRUIT_FILM_SECONDS : 0);
  const fresh = mapPlayers(s, (p) => wakeUp(p, s.time, day));
  const base: GameState = {
    ...fresh,
    phase: 'day',
    day,
    phaseEndsAt: startsAt + DAY_SECONDS,
    npcs: freshNpcs(site),
    printer: { broken: false, culpritId: null },
    site,
    dayStartedAt: startsAt,
    recruits,
    breakfastLeft: breakfastPortions(headcount),
    arrivals: 0,
    traps: [],
    vans: [],
    okr: { done: 0, goal: okrGoal(day, headcount) },
  };
  const scheduled = scheduleEvents(base, s.time);
  const where = '回公司上班';
  const told = say(scheduled, 'all', `第 ${day} 天 8:00 闹钟响了！${where}，9:00 前必须到岗`, 'alert');
  const unlocked = newTaskTitles(site, day);
  return unlocked.length > 0 ? say(told, 'all', `今天新增业务：${unlocked.join('、')}`, 'info') : told;
}

export function ranking(s: GameState): RankRow[] {
  const sorted = playerList(s)
    .slice()
    .sort((a, b) => Number(a.fired) - Number(b.fired) || b.kpi - a.kpi);
  const quota = promoteQuota(sorted.length);
  return sorted.map((p, i) => ({
    id: p.id,
    name: p.name,
    kpi: p.kpi,
    today: s.phase === 'day' ? p.kpi - p.dayStartKpi : 0,
    warnings: p.warnings,
    fired: p.fired,
    promoted: s.phase === 'final' && !p.fired && i < quota,
  }));
}

function endDay(s: GameState): GameState {
  const cleared = mapPlayers({ ...s, event: null, eventQueue: [] }, (p) => ({ ...p, busy: null, carrying: null }));
  if (s.day >= TOTAL_DAYS) return say({ ...settleGoal(cleared), phase: 'final' }, 'all', '实习期结束，转正名单公布', 'alert');
  const settled = settleRanking(settleGoal(cleared));
  return say({ ...settled, phase: 'summary', phaseEndsAt: s.time + SUMMARY_SECONDS }, 'all', '18:00 下班（才怪）', 'info');
}

function tickEnergy(s: GameState, dt: number): GameState {
  return mapPlayers(s, (p) => {
    if (p.fired) return p;
    const rate = p.busy?.kind === 'slack' ? SLACK_RATE[p.busy.mode] : -ENERGY_DRAIN_PER_SECOND;
    return { ...p, energy: clamp(p.energy + rate * dt, 0, MAX_ENERGY) };
  });
}

/** Advance the simulation by dt seconds. Pure: returns a new state. */
export function step(s0: GameState, dt: number): GameState {
  const s = { ...s0, time: s0.time + dt };
  if (s.phase === 'intro') return s.time >= s.phaseEndsAt ? startDay(s, 1) : s;
  if (s.phase === 'summary') return s.time >= s.phaseEndsAt ? startDay(s, s.day + 1) : s;
  if (s.phase !== 'day') return s;
  // The last intern walked out of the room: nobody is left for the supervisors to watch.
  if (isWipedOut(s)) return closeEarly(s);
  if (s.time >= s.phaseEndsAt) return endDay(s);
  const stages = [
    (x: GameState) => tickEnergy(x, dt),
    (x: GameState) => tickHolds(x, dt),
    tickHazards,
    tickRides,
    tickRestroom,
    tickTraps,
    (x: GameState) => tickNpcs(x, dt),
    (x: GameState) => tickDetection(x, dt),
    tickPrinterBlame,
    tickEvents,
  ];
  const announced = s.recruits.length > 0 && s.time >= s.dayStartedAt ? { ...s, recruits: [] } : s;
  const next = stages.reduce((acc, stage) => stage(acc), announced);
  const winner = activePlayers(next).find((p) => p.kpi - p.dayStartKpi >= DAY_KPI_TARGET);
  return winner ? endDay(say(next, 'all', `${winner.name} 今天第一个做满 ${DAY_KPI_TARGET} KPI，全员下班！`, 'alert')) : next;
}

function move(s: GameState, pid: string, x: number, z: number, yaw: number, air: boolean): GameState {
  const p = s.players[pid];
  if (p.busy || p.seat) return patchPlayer(s, pid, { yaw, airborne: false });
  const target = { x, z };
  const allowed = MAX_MOVE_SPEED * (s.time - p.movedAt) + MOVE_SLACK_METERS;
  if (dist(p, target) > allowed) return s;
  return patchPlayer(s, pid, { ...target, yaw, airborne: air, movedAt: s.time });
}

export function applyCommand(s: GameState, pid: string, cmd: Command): GameState {
  if (!s.players[pid]) return s;
  switch (cmd.t) {
    case 'move':
      return move(s, pid, cmd.x, cmd.z, cmd.yaw, cmd.air);
    case 'act':
      return startAct(s, pid, cmd.act, cmd.target);
    case 'cancel':
      return cancelBusy(s, pid);
    case 'mg':
      return finishMinigame(s, pid, cmd.ok);
    case 'drv':
      return driveInput(s, pid, cmd);
    case 'bal':
      return balanceCrate(s, pid, cmd.dir);
    case 'buy':
      return buy(s, pid, cmd.item);
    case 'start': {
      if (pid !== s.hostId || s.phase !== 'lobby') return s;
      const fresh = mapPlayers(s, (p) => resetStats(p, s.time));
      // The opening film plays once per room; a second intake goes straight to work.
      if (s.introShown) return startDay(fresh, 1);
      return { ...fresh, phase: 'intro', introShown: true, phaseEndsAt: s.time + INTRO_SECONDS };
    }
    case 'restart': {
      if (pid !== s.hostId || s.phase !== 'final') return s;
      return { ...mapPlayers(s, (p) => resetStats(p, s.time)), phase: 'lobby', day: 0, event: null, recruits: [] };
    }
    default:
      return s;
  }
}

/** A player who joins mid-day wakes up at home like everyone else did. */
export function onJoin(s: GameState, pid: string): GameState {
  const p = s.players[pid];
  if (s.phase !== 'day' || !p) return s;
  return patchPlayer(s, pid, { ...homeSpawn(p.deskIndex), ...FRESH_TRIP, stage: 'home', energy: HOME_ENERGY, movedAt: s.time, spawnSeq: p.spawnSeq + 1 });
}

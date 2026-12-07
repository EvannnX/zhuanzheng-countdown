import { COMMUTE_SECONDS, DAY_SECONDS, SUMMARY_SECONDS } from '../../shared/constants.ts';
import type { Snapshot } from '../../shared/protocol.ts';
import { h, raw, setChildren } from './dom.ts';

const URGENT_SECONDS = 30;
const SECONDS_PER_MINUTE = 60;

const mmss = (seconds: number): string => `${Math.floor(seconds / SECONDS_PER_MINUTE)}:${String(seconds % SECONDS_PER_MINUTE).padStart(2, '0')}`;

interface Deadline {
  readonly label: string;
  readonly left: number;
  readonly total: number;
}

/** What the player is racing against right now, how long is left, and out of how much. */
function deadline(snap: Snapshot): Deadline | null {
  if (snap.phase === 'summary') return { label: '下一天开始', left: snap.timeLeft, total: SUMMARY_SECONDS };
  if (snap.phase !== 'day') return null;
  const isFired = snap.players.find((p) => p.id === snap.you.id)?.fired === true;
  if (!snap.you.clockedIn && !isFired) return { label: snap.workIn > 0 ? '距 9:00 打卡' : '已经迟到', left: snap.workIn, total: COMMUTE_SECONDS };
  return { label: '距下班', left: snap.timeLeft, total: DAY_SECONDS - COMMUTE_SECONDS };
}

export interface Countdown {
  update(snap: Snapshot): void;
}

/** A large clock-down with a draining bar, placed right after `anchor`. Turns red in the last half minute. */
export function createCountdown(anchor: HTMLElement): Countdown {
  const root = h('div', 'countdown');
  root.hidden = true;
  anchor.after(root);
  return {
    update(snap) {
      const state = deadline(snap);
      root.hidden = state === null;
      if (!state) return;
      const fill = h('i', '');
      fill.style.width = `${Math.min(1, Math.max(0, state.left / state.total)) * 100}%`;
      root.className = `countdown${state.left <= URGENT_SECONDS ? ' urgent' : ''}`;
      setChildren(root, [h('span', '', state.label), h('b', '', raw(mmss(Math.ceil(state.left)))), h('div', 'bar', fill)]);
    },
  };
}

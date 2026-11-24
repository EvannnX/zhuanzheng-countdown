import { CARRY_GRIP_LIMIT, CARRY_REACH, CARRY_SAFE } from '../../shared/constants.ts';
import type { CarryView } from '../../shared/protocol.ts';
import { stationById } from '../../shared/world.ts';
import { h, setChildren } from './dom.ts';

/**
 * The two-person carry: one slider per carrier, the strain they share and how
 * far they have got. Every number comes straight from the CarryView, which the
 * server sends to both partners unchanged, so the two screens always agree.
 */
const STRAIN_WARNING = 0.5;
const percent = (share: number): string => `${Math.round(Math.min(1, Math.max(0, share)) * 100)}%`;

/** One end of the crate: a track with the safe zone marked, and where that end is on it. */
function gripRow(label: string, pos: number, mine: boolean): HTMLElement {
  const safe = h('i', 'safe');
  safe.style.left = percent(0.5 - CARRY_SAFE / CARRY_GRIP_LIMIT / 2);
  safe.style.width = percent(CARRY_SAFE / CARRY_GRIP_LIMIT);
  const dot = h('i', `dot${Math.abs(pos) > CARRY_SAFE ? ' out' : ''}`);
  dot.style.left = percent(0.5 + pos / CARRY_GRIP_LIMIT / 2);
  return h('div', `grip${mine ? ' mine' : ''}`, h('span', '', label), h('div', 'track', safe, dot));
}

function meter(label: string, share: number, className: string): HTMLElement {
  const fill = h('i', className);
  fill.style.width = percent(share);
  return h('div', 'carry-meter', h('span', '', label), h('div', 'bar', fill));
}

function warning(carry: CarryView): string | null {
  if (carry.gap > CARRY_REACH) return '离搭档太远了，箱子要被扯掉了！';
  if (carry.strain > STRAIN_WARNING) return '要脱手了！快把滑块推回中间';
  return null;
}

export interface BalanceHud {
  update(carry: CarryView | null, meId: string): void;
}

export function createBalanceHud(parent: HTMLElement): BalanceHud {
  const root = h('div', 'carry card');
  root.hidden = true;
  parent.append(root);
  return {
    update(carry, meId) {
      root.hidden = carry === null;
      if (!carry) return;
      const mine = carry.holders[0] === meId ? 0 : 1;
      const solo = carry.holders[1] === null;
      const alert = warning(carry);
      setChildren(root, [
        h('b', 'carry-title', `合抬货箱｜送到${stationById(carry.dest)?.label ?? ''}`),
        gripRow('你这头', carry.grips[mine], true),
        solo ? null : gripRow('搭档那头', carry.grips[1 - mine], false),
        meter('脱手', carry.strain, 'strain'),
        meter('路程', carry.progress, 'way'),
        alert ? h('div', 'carry-alert', alert) : h('small', '', 'Q ◀ 推滑块 ▶ E｜两头都留在绿区里，箱子才不会掉'),
        h('small', '', `到位奖励 KPI +${carry.reward}｜X 放下`),
      ]);
    },
  };
}

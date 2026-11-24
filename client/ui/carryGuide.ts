import type { CarryView, Snapshot } from '../../shared/protocol.ts';
import { stationById } from '../../shared/world.ts';
import { h, raw, setChildren } from './dom.ts';

/**
 * The how-to for carrying a crate, shown whenever one is within reach or in
 * hand: three steps with the current one lit, and for each carrier whether
 * they are holding on and whether they are walking. Everything comes from the
 * snapshot, so both partners read the same thing.
 */
const STEPS = ['两人都按 E 抬起', '两人都按方向键走', '走到发光的货位自动放下'] as const;
const CRATE_ACTS: readonly string[] = ['unload', 'assist'];
const NEARLY_THERE = 0.8;

type Phase = 'near' | 'waiting' | 'carrying';

function phaseOf(snap: Snapshot): Phase | null {
  const { carry, busy, prompts } = snap.you;
  if (carry) return 'carrying';
  if (busy?.kind === 'hold' && busy.progress === 0 && (busy.act === 'unload' || busy.act === 'work') && busy.label.startsWith('等同事')) return 'waiting';
  return prompts.some((p) => CRATE_ACTS.includes(p.act)) ? 'near' : null;
}

/** One line of advice: what is holding the crate up right now. `pushing` is whether this player has a movement key down. */
function advice(carry: CarryView, mine: number, pushing: boolean): { text: string; ok: boolean } {
  if (carry.holders[1] === null) return { text: '按方向键，朝发光的货位走', ok: pushing };
  const partner = carry.walking[1 - mine];
  if (partner && (pushing || carry.walking[mine])) return { text: '一起走着呢：朝发光的货位去', ok: true };
  if (pushing && carry.taut) return { text: '搭档没动，箱子拉住你了：等搭档一起走', ok: false };
  if (partner) return { text: '搭档在走：你也按方向键跟上', ok: false };
  if (pushing) return { text: '走着呢，别把搭档甩在后面', ok: true };
  return { text: '两个人都按方向键走，箱子才走得动', ok: false };
}

function stepRow(active: number): HTMLElement {
  return h('div', 'guide-steps', ...STEPS.flatMap((text, i) => [h('div', `guide-step${i === active ? ' now' : i < active ? ' done' : ''}`, h('b', '', String(i + 1)), h('span', '', text)), i < STEPS.length - 1 ? h('i', 'guide-arrow', '➜') : null]));
}

/** A carrier's badge: name, and whether their feet are moving. */
function carrierChip(name: Text | string, walking: boolean, self: boolean): HTMLElement {
  return h('div', `guide-chip${walking ? ' walking' : ''}${self ? ' me' : ''}`, h('span', '', name), h('em', '', walking ? '在走 ➜➜' : '没动 ■'));
}

function carrying(snap: Snapshot, carry: CarryView, pushing: boolean): HTMLElement[] {
  const mine = carry.holders[0] === snap.you.id ? 0 : 1;
  const partnerId = carry.holders[1 - mine];
  const partner = snap.players.find((p) => p.id === partnerId);
  const tip = advice(carry, mine, pushing);
  const fill = h('i', 'way');
  fill.style.width = `${Math.round(carry.progress * 100)}%`;
  const both = pushing && (partnerId === null || carry.walking[1 - mine]);
  return [
    stepRow(carry.progress >= NEARLY_THERE ? 2 : 1),
    h('div', 'guide-pair', carrierChip('你', pushing || carry.walking[mine], true), h('b', `guide-crate${both ? ' moving' : ''}`, '📦'), partnerId ? carrierChip(raw(partner?.name ?? ''), carry.walking[1 - mine], false) : null),
    h('div', `guide-tip${tip.ok ? ' ok' : ''}`, tip.text),
    h('div', 'guide-way', h('span', '', `送到${stationById(carry.dest)?.label ?? ''}`), h('div', 'bar', fill), h('span', '', `KPI +${carry.reward}`)),
    h('small', '', 'X 放下（不扣分，再按 E 就能重新抬）'),
  ];
}

export interface CarryGuide {
  /** `pushing`: this player has a movement key down right now. */
  update(snap: Snapshot | null, pushing: boolean): void;
}

export function createCarryGuide(parent: HTMLElement): CarryGuide {
  const root = h('div', 'guide card');
  root.hidden = true;
  parent.append(root);
  let shown = '';
  return {
    update(snap, pushing) {
      const phase = snap ? phaseOf(snap) : null;
      root.hidden = phase === null;
      if (!snap || !phase) return;
      const carry = snap.you.carry;
      // Rebuilt only when something changed, so the CSS animations are not restarted ten times a second.
      const key = carry ? `${carry.holders}|${carry.walking}|${carry.taut}|${Math.round(carry.progress * 100)}|${pushing}` : phase;
      if (key === shown) return;
      shown = key;
      if (carry) return setChildren(root, carrying(snap, carry, pushing));
      setChildren(root, [stepRow(0), h('div', 'guide-tip', phase === 'waiting' ? '你已经抬住了一头：等搭档走过来按 E' : '大货箱要两个人抬：走到箱子旁各按一次 E')]);
    },
  };
}

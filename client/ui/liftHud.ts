import { LIFT, liftCallAt, liftCarAt } from '../../shared/hazards.ts';
import type { LiftCarState } from '../../shared/hazards.ts';
import type { Snapshot } from '../../shared/protocol.ts';
import { byId, h, setChildren } from './dom.ts';

/**
 * The lift panel: which car you are in, where it is and which way it is going,
 * and the one thing to remember — nobody gets you out, you walk out yourself on
 * your floor. It only repeats the indicator over the door, where it can be read
 * from the back of a full car.
 */
const STYLE = `
#lift-hud { position: absolute; right: 16px; bottom: 16px; width: 340px; display: grid; gap: 6px; padding: 10px 14px; background: rgba(12, 13, 16, 0.92); color: #f8fafc; border-color: #0b0c0f; }
#lift-hud h3 { margin: 0; font-size: 15px; display: flex; justify-content: space-between; gap: 8px; }
#lift-hud h3 b { color: #fb923c; font-size: 18px; }
#lift-hud .strip { display: flex; flex-wrap: wrap; gap: 4px 6px; font-size: 12px; font-weight: 800; }
#lift-hud .strip span { padding: 1px 8px; border-radius: 99px; background: #334155; }
#lift-hud .strip .here { background: #f8fafc; color: #0f172a; }
#lift-hud .strip .goal { outline: 2px solid #facc15; }
#lift-hud .say { font-size: 14px; font-weight: 800; color: #fb923c; }
#lift-hud .say.open { color: #4ade80; }
#lift-hud .say.wrong { color: #fca5a5; }
#lift-hud .goalLine { font-size: 13px; font-weight: 800; color: #fde047; }
`;

type Lift = NonNullable<Snapshot['you']['lift']>;

export interface LiftHud {
  update(snap: Snapshot | null, t: number): void;
}

const FLOORS: readonly number[] = [...new Set<number>(LIFT.route)].sort((a, b) => a - b);

function strip(here: number, goal: number): HTMLElement {
  return h('div', 'strip', ...FLOORS.map((floor) => h('span', [floor === here ? 'here' : '', floor === goal ? 'goal' : ''].filter(Boolean).join(' '), `${floor}F`)));
}

function ridingPanel(lift: Lift, car: LiftCarState): HTMLElement[] {
  const isMine = car.doorsOpen && car.floor === lift.goal;
  const say = car.doorsOpen
    ? h('div', isMine ? 'say open' : 'say', isMine ? `到了！${car.floor}F｜${Math.ceil(car.closesIn)} 秒后关门，快走出去` : `本层 ${car.floor}F｜${Math.ceil(car.closesIn)} 秒后关门`)
    : h('div', 'say', `下一停 ${car.nextFloor}F｜${Math.ceil(car.opensIn)} 秒后开门`);
  const heading = h('h3', '', `🛗 ${lift.car + 1} 号梯`, h('b', '', car.up ? `▲ ${car.floor}F` : `▼ ${car.floor}F`));
  return [heading, strip(car.floor, lift.goal), say, h('div', 'goalLine', `你的楼层：${lift.goal}F｜门开时自己走出去`)];
}

function strandedPanel(lift: Lift, t: number): HTMLElement[] {
  const next = liftCallAt(t, lift.floor);
  const say = next.wait === 0 ? h('div', 'say open', `${next.car + 1} 号梯开门了｜自己走进去`) : h('div', 'say', `${next.car + 1} 号梯现在 ${next.floor}F｜${Math.ceil(next.wait)} 秒后到这层`);
  return [h('h3', '', `🛗 下错了：这里是 ${lift.floor}F`), strip(lift.floor, lift.goal), say, h('div', 'goalLine', `你的楼层：${lift.goal}F｜等电梯开门自己走进去`)];
}

/** `onStop` fires each time your car opens its doors, for the arrival chime. */
export function createLiftHud(onStop: () => void): LiftHud {
  const style = document.createElement('style');
  style.textContent = STYLE;
  document.head.appendChild(style);
  const root = h('div', 'card');
  root.id = 'lift-hud';
  root.hidden = true;
  byId('hud').appendChild(root);
  let shown = '';
  let wasOpen = true;
  return {
    update(snap, t) {
      const lift = snap?.phase === 'day' ? snap.you.lift : null;
      root.hidden = lift === null || lift === undefined;
      if (!lift) return;
      const car = liftCarAt(t, lift.car);
      if (lift.floor === 0 && car.doorsOpen && !wasOpen) onStop();
      wasOpen = car.doorsOpen;
      // Redrawn once a second: the countdowns are whole seconds.
      const key = `${lift.car}:${lift.floor}:${car.stop}:${car.doorsOpen}:${Math.floor(t)}`;
      if (key === shown) return;
      shown = key;
      setChildren(root, lift.floor > 0 ? strandedPanel(lift, t) : ridingPanel(lift, car));
    },
  };
}

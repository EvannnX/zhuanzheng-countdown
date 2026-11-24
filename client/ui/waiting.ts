import { MAX_PLAYERS } from '../../shared/constants.ts';
import type { Snapshot } from '../../shared/protocol.ts';
import { byId, h, raw, setChildren } from './dom.ts';

export interface WaitingRoom {
  /** Show the room page while the room is in its lobby; hide it otherwise. */
  update(snap: Snapshot | null): void;
}

/** What the page shows; it is only rebuilt when this changes, so the button stays clickable. */
const signature = (snap: Snapshot): string => `${snap.code}|${snap.hostId}|${snap.you.id}|${snap.players.map((p) => p.name).join(',')}`;

/** The room page: the code to share, who is in, and the host's start button. */
export function createWaitingRoom(onStart: () => void, onLeave: () => void): WaitingRoom {
  const root = byId('waiting');
  let shown = '';

  const render = (snap: Snapshot): void => {
    const isHost = snap.hostId === snap.you.id;
    const start = h('button', 'start', '开始游戏') as HTMLButtonElement;
    start.type = 'button';
    start.addEventListener('click', onStart);
    const leave = h('button', 'leave', '离开房间') as HTMLButtonElement;
    leave.type = 'button';
    leave.addEventListener('click', onLeave);
    const seats = snap.players.map((p) => h('div', `seat${p.id === snap.you.id ? ' me' : ''}`, h('span', '', p.id === snap.hostId ? '👑' : '🪪'), h('b', '', raw(p.name)), h('em', '', p.id === snap.hostId ? '房主' : '已加入')));
    setChildren(root, [
      h('h2', '', '房间号'),
      h('div', 'code', snap.code),
      h('p', '', '把房间号发给同事，他们在首页输入后就会出现在下面'),
      h('h3', '', `已加入 ${snap.players.length} / ${MAX_PLAYERS}`),
      h('div', 'seats', ...seats),
      isHost ? start : h('p', 'hint', '等待房主开始游戏…'),
      ...(isHost ? [h('p', 'hint', '人到齐后再点开始，开场动画所有人一起看')] : []),
      leave,
    ]);
  };

  return {
    update(snap) {
      const waiting = snap?.phase === 'lobby';
      root.hidden = !waiting;
      document.body.dataset.lobby = waiting ? '1' : '';
      const next = waiting && snap ? signature(snap) : '';
      if (next === shown) return;
      shown = next;
      if (waiting && snap) render(snap);
    },
  };
}

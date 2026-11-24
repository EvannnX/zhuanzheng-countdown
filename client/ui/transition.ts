import type { Snapshot, Stage } from '../../shared/protocol.ts';
import { isWipedOut } from '../story.ts';
import { byId, h, setChildren } from './dom.ts';

const SHOW_MS = 6500;

interface Scene {
  readonly icon: string;
  readonly title: string;
  /** What just happened. */
  readonly what: string;
  /** What to do now, as short steps. */
  readonly next: readonly string[];
}

/** One card per place the game takes you to; `null` means nothing changed worth announcing. */
function sceneFor(snap: Snapshot): Scene | null {
  const away = snap.site === 'warehouse';
  if (snap.phase === 'intro' || snap.phase === 'lobby') return null;
  if (snap.phase === 'summary') {
    return { icon: '🌙', title: `第 ${snap.day} 天｜下班`, what: '今天的 KPI 已结算：第一名有奖，最后一名记警告。', next: ['看一眼排行榜', '警告会消掉一次', '马上开始下一天'] };
  }
  if (snap.phase === 'final' && isWipedOut(snap)) {
    return { icon: '📦', title: '实习提前结束', what: '最后一名实习生也被劝退了，没有人转正。', next: ['看看最终排名', '房主按 Enter 再来一届'] };
  }
  if (snap.phase === 'final') {
    return { icon: '📜', title: '实习期结束', what: '五天过去了，转正名单已经公布。', next: ['看看谁转正了', '房主按 Enter 再来一届'] };
  }
  return STAGE_SCENES[snap.you.stage](snap, away);
}

/** One card per stage of the day: what just happened and what to do next. */
const STAGE_SCENES: Record<Stage, (snap: Snapshot, away: boolean) => Scene> = {
  home: (snap) => ({ icon: '⏰', title: `第 ${snap.day} 天｜合租屋`, what: '闹钟响了。9:00 前必须到公司打卡。', next: ['洗漱（要排队）', '去衣柜换衣服', '抢冰箱里的早餐', '从大门出门'] }),
  street: () => ({ icon: '🚶', title: '上班路上', what: '你冲出了小区，地铁口在街道另一头。', next: ['过两条马路，车不会让你', '路中间可以买煎饼补精力', '到了地铁口直接走下楼梯，不用按键'] }),
  subway: () => ({ icon: '🚇', title: '地铁站', what: '你走下了楼梯。这条线有岔路：上车前先看屏幕。', next: ['7 号线到鲸跃大厦；G 线在摸鱼湾拐去加班大道', '快车有的站不停，有一班连鲸跃大厦都不停', '车门打开时直接走进去，坐错了要绕回来'] }),
  train: () => ({ icon: '🚋', title: '地铁车厢', what: '你走进了车厢。每站都停一会儿，没人会叫你下车。', next: ['抢个空座位回精力（按方向键起身）', '盯着下一站：到鲸跃大厦时自己走出车门', '坐过了就在下一站下车，换对面站台坐回来'] }),
  plaza: () => ({ icon: '🚥', title: '公司楼下', what: '你出了地铁口。鲸跃大厦在大街对面，中间隔着四条车道。', next: ['等行人绿灯，走斑马线过马路', '闯红灯会被撞回原地', '走进旋转门就进了大堂'] }),
  lobby: () => ({ icon: '🪪', title: '一楼大堂', what: '你穿过旋转门进了鲸跃大厦。上楼之前还有两关。', next: ['到闸机前按 E 刷工牌（可能要刷好几次）', '走到开门的那部电梯前按 E 挤进去', '满员就等下一趟，总监可能插队'] }),
  lift: () => ({ icon: '🛗', title: '电梯里', what: '你挤进了电梯。它每层都停，而且不会替你下。', next: ['盯着门上的楼层数字', '到了你的楼层，门开时自己走出去', '下错了要等下一趟，坐过站要绕一圈'] }),
  dispatch: () => ({ icon: '📋', title: '12 楼｜临时通知', what: '卡是打上了，可今天不在公司干活：全组外派去甲方仓库。', next: ['去总监办公室的办公桌领外派单', '回前台，从电梯下楼', '到楼下坐外派班车'] }),
  depart: () => ({ icon: '🚐', title: '一楼大堂｜出发', what: '你拿着外派单下了楼。班车停在大门外右手边。', next: ['穿过大堂，从旋转门出去', '到白色班车旁按 E 上车', '第一个上车的开车，第二个坐副驾领航'] }),
  van: () => ({ icon: '🚐', title: '外派班车', what: '班车坐满或者等够时间就发车。这回是真开：要有人把它一路开到甲方仓库。', next: ['司机：W 油门 S 刹车 A / D 方向，红灯要停，别蹭别撞', '副驾：地图在你手机上，用 ← ↑ → 给司机报路口', '后排：货箱要滑时按 F 扶住', '到了停进黄框，自己走下车'] }),
  work: (_snap, away) =>
    away
      ? { icon: '📦', title: '外派｜物流仓库', what: '班车停进了甲方仓库的院子，总监也跟来盯着。', next: ['先卸货：两个人各按 E 抬起车尾的大货箱，一起走', '沿绿色通道从员工小门进仓库，走到发光的货位', '再按右上角待办一步步做，过道上小心叉车'] }
      : { icon: '🏢', title: '鲸跃科技｜开工', what: '电梯终于到了 12 楼，你打上了卡。', next: ['按右上角待办一步步做', '摸鱼别被总监和 HR 看到', '和同事一起完成部门 OKR'] },
};

/** A supervisor knows the route already: only the flat and the shop floor get a card, about the new job. */
function supervisorScene(snap: Snapshot): Scene | null {
  if (snap.you.stage === 'home') {
    return { icon: '🕶️', title: `第 ${snap.day} 天｜监工上岗`, what: '你现在是王总的监工。和大家一样，从合租屋出发去公司。', next: ['不用洗漱，直接从大门出门', '老路线：地铁、过马路、刷工牌、电梯', '监工不算迟到，也拿不到 KPI'] };
  }
  if (snap.you.stage === 'work') {
    return { icon: '🕶️', title: '监工到岗', what: '实习生们开工了。你的工作是盯着他们。', next: ['走到摸鱼的人面前按 R 抓现行', '在打印机旁按 E 弄坏它', '按 Q 把王总叫到你身边'] };
  }
  return null;
}

const sceneKey = (snap: Snapshot): string => (snap.phase === 'day' ? `day:${snap.day}:${snap.you.stage}` : `${snap.phase}:${snap.day}`);

export interface Transition {
  /** Play the scene card whenever the player has been taken somewhere new. */
  update(snap: Snapshot): void;
}

/**
 * `stage` runs before the card: it gets the snapshot and a callback that drops
 * the card in, so a cutscene can play first.
 */
export function createTransition(stage: (snap: Snapshot, showCard: () => void) => void): Transition {
  const root = byId('transition');
  let lastKey = '';
  const seen = new Set<string>();
  let timer = 0;

  const play = (scene: Scene): void => {
    setChildren(root, [
      h('div', 'scene-card card', h('div', 'scene-icon', scene.icon), h('h2', '', scene.title), h('p', 'what', scene.what), h('div', 'next', h('b', '', '接下来'), ...scene.next.map((step, i) => h('span', '', `${i + 1}. ${step}`)))),
    ]);
    // Re-inserting the nodes restarts the CSS animations.
    root.hidden = false;
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      root.hidden = true;
    }, SHOW_MS);
  };

  return {
    update(snap) {
      const key = sceneKey(snap);
      if (key === lastKey) return;
      lastKey = key;
      // Platforms and trains alternate many times on one trip: each place is only introduced once a day.
      if (seen.has(key)) return;
      seen.add(key);
      const fired = snap.players.find((p) => p.id === snap.you.id)?.fired;
      const scene = fired && snap.phase === 'day' ? supervisorScene(snap) : sceneFor(snap);
      // On the stretches in between a supervisor is left alone: no card, no film.
      if (fired && !scene) return;
      stage(snap, () => {
        if (scene) play(scene);
      });
    },
  };
}

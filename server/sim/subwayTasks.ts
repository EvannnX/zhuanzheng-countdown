import type { TaskView } from '../../shared/protocol.ts';
import { BRANCH_END, STOPS } from '../../shared/subwayLines.ts';
import { STATIONS } from '../../shared/world.ts';
import type { GameState, Player } from './state.ts';
import { adviceAt, rideOf, seatTaken } from './subway.ts';

const chore = (uid: string, title: string, text: string, reward: string, target: string, done = false): TaskView => ({ uid, title, text, kpi: 0, reward, target: done ? null : target, done });

/** The arrow for anything at the west end of the platform, and for the middle door of the train. */
const STAIRS_TARGET = 'exitstairs';
const DOOR_TARGET = 'traindoor2';

/** The to-do list on a platform: it depends on which station this is and which way its trains run. */
export function platformTasks(p: Player): TaskView[] {
  const name = STOPS[p.stop].name;
  const advice = adviceAt(p.stop, p.lineDir);
  if (advice === 'leave') return [chore('leave', '出站', `${name}到了。沿站台往西走到头，上楼梯`, '必做', STAIRS_TARGET)];
  if (advice === 'cross') return [chore('cross', '去对面站台', `${name}这一侧的车开往反方向。走西头楼梯过去`, '必做', STAIRS_TARGET)];
  if (p.lineDir === 'back') {
    const plan = p.stop === BRANCH_END ? '坐回程车到摸鱼湾，换 7 号线' : '坐回程车，到鲸跃大厦下车';
    return [chore('board', `在${name}等回程车`, plan, '必做', DOOR_TARGET)];
  }
  return [
    chore('board', `在${name}等车`, '车门打开时直接走进去。先看屏幕：这班车去哪、停不停', '必做', DOOR_TARGET),
    chore('lines', '认准车次', '7 号线到鲸跃大厦｜G 线在摸鱼湾拐走｜快车有的不停', '别坐错', '', true),
  ];
}

/** The to-do list aboard: a seat if there is one, and getting off at the right stop on your own feet. */
export function trainTasks(s: GameState, p: Player): TaskView[] {
  const free = STATIONS.find((st) => st.type === 'seat' && !seatTaken(s, p, st.id));
  const ride = rideOf(s, p);
  const next = STOPS[ride.nextStop].name;
  const status = ride.doorsOpen ? `${next}到了，${Math.ceil(ride.closesIn)} 秒后关门` : `下一站${next}，${Math.ceil(ride.opensIn)} 秒后开门`;
  return [
    chore('seat', '抢座位', free ? '座位不够分，坐下能回精力' : '座位被抢光了', '+精力', free?.id ?? 'seat0', p.seatPaid),
    chore('ride', '到鲸跃大厦下车', `${status}。门开着的时候自己走出去`, '别坐过站', ''),
  ];
}

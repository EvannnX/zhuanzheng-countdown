import { LIFT_CAPACITY } from '../../shared/constants.ts';
import { LIFT, liftCallAt, liftCarAt, signalAt } from '../../shared/hazards.ts';
import type { Stage, TaskView } from '../../shared/protocol.ts';
import { washing } from './commute.ts';
import { platformTasks, trainTasks } from './subwayTasks.ts';
import type { GameState, Player } from './state.ts';
import { vanChore } from './vanRoles.ts';

const chore = (uid: string, title: string, text: string, reward: string, target: string, done: boolean): TaskView => ({
  uid,
  title,
  text,
  kpi: 0,
  reward,
  target: done ? null : target,
  done,
});


function homeTasks(s: GameState, p: Player): TaskView[] {
  return [
    chore('wash', '洗漱', '两个洗漱台，要排队', '不洗 -KPI', washing(s, 'wash0') ? 'wash1' : 'wash0', p.washed),
    chore('dress', '换衣服', '去衣柜换下睡衣', '不换 -KPI', 'wardrobe', p.dressed),
    chore('eat', '吃早餐', `冰箱里只剩 ${s.breakfastLeft} 份`, '+精力', 'fridge', p.ate),
    chore('exit', '出门', '9:00 前到岗，否则算迟到', '必做', 'homedoor', false),
  ];
}

function plazaTasks(s: GameState): TaskView[] {
  const light = signalAt(s.time);
  const text = light.walk ? `绿灯！走斑马线，还剩 ${Math.ceil(light.left)} 秒` : `红灯，${Math.ceil(light.left)} 秒后变绿（闯红灯会被撞）`;
  // The arrow hovers over the turnstiles, straight through the revolving door.
  return [chore('cross', '过马路', text, '必做', '', true), chore('door', '进鲸跃大厦', '穿过旋转门，闸机就在里面', '必做', 'badge1', false)];
}

function lobbyTasks(s: GameState, p: Player): TaskView[] {
  const lift = liftCallAt(s.time, LIFT.ground);
  const wait = lift.wait === 0 ? `${lift.car + 1} 号梯开门了，最多 ${LIFT_CAPACITY} 人` : `下一趟是 ${lift.car + 1} 号梯，现在在 ${lift.floor} 楼`;
  return [chore('badge', '刷工牌', '闸机偶尔没反应，多刷几次', '必做', 'badge1', p.badged), chore('lift', '等电梯', wait, '必做', `lift${lift.car}`, false)];
}

function dispatchTasks(s: GameState, p: Player): TaskView[] {
  const lift = liftCallAt(s.time, LIFT.office);
  const wait = lift.wait === 0 ? '电梯开门了，快进去' : `电梯在 ${lift.floor} 楼，慢慢等`;
  return [chore('slip', '领外派单', '总监办公室的办公桌上', '必做', 'bossdesk', p.hasSlip), chore('down', '坐电梯下楼', wait, '必做', 'lift12', false)];
}

/** In the lift nothing happens by itself: the chore is to walk out on the right floor, or back in after a wrong one. */
function liftTasks(s: GameState, p: Player): TaskView[] {
  const goal = p.liftDown ? LIFT.ground : LIFT.office;
  if (p.liftFloor > 0) {
    const next = liftCallAt(s.time, p.liftFloor);
    const wait = next.wait === 0 ? `${next.car + 1} 号梯开门了，快走进去` : `${next.car + 1} 号梯 ${Math.ceil(next.wait)} 秒后到，门开了自己走进去`;
    return [chore('ride', `下错楼层了：这里是 ${p.liftFloor} 楼`, wait, '必做', '', false)];
  }
  const car = liftCarAt(s.time, p.liftCar);
  const stopNote = car.doorsOpen ? `现在停在 ${car.floor} 楼` : `下一停 ${car.nextFloor} 楼`;
  return [chore('ride', p.liftDown ? '下楼' : '上 12 楼', `${stopNote}。到 ${goal} 楼门开时自己走出去`, '必做', '', false)];
}

function vanTasks(s: GameState, p: Player): TaskView[] {
  const mine = vanChore(s, p);
  return [chore('van', mine.title, mine.text, mine.reward, '', true)];
}

const SIMPLE: Partial<Record<Stage, TaskView[]>> = {
  street: [chore('gate', '去地铁口', '穿过两条马路，直接走下地铁口的楼梯', '必做', 'gate', false)],
  depart: [chore('shuttle', '上外派班车', '出旋转门右手边。第一个上车的开车，第二个坐副驾领航', '必做', 'shuttle', false)],
};

/** The to-do list shown before the intern has started work. */
export function morningTasks(s: GameState, p: Player): TaskView[] {
  switch (p.stage) {
    case 'home':
      return homeTasks(s, p);
    case 'street':
      return [chore('pancake', '煎饼果子', '两条马路中间的小摊', '+精力', 'pancake', p.pancake), ...(SIMPLE.street ?? [])];
    case 'subway':
      return platformTasks(p);
    case 'train':
      return trainTasks(s, p);
    case 'plaza':
      return plazaTasks(s);
    case 'lobby':
      return lobbyTasks(s, p);
    case 'lift':
      return liftTasks(s, p);
    case 'dispatch':
      return dispatchTasks(s, p);
    case 'van':
      return vanTasks(s, p);
    default:
      return SIMPLE[p.stage] ?? [];
  }
}

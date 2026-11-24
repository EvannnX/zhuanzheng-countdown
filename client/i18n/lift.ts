import { rule } from './rule.ts';
import type { Dictionary, Rule } from './rule.ts';

/** The lift ride: prompts, toasts, the to-do card and the panel in the corner. */
export const LIFT_EN: Dictionary = {
  '上行': 'going up',
  '下行': 'going down',
  '挤进来了。每层都停，到 1 楼门开时自己走出去': 'You are in. It stops at every floor: walk out yourself when the doors open on 1F',
  '挤进来了。每层都停，到 12 楼门开时自己走出去': 'You are in. It stops at every floor: walk out yourself when the doors open on 12F',
  '这是 12 楼，你要去的是 1 楼。再等一趟往下的电梯': 'This is 12F and you want 1F. Wait for an elevator going down',
  '又回到 1 楼了。重新等电梯，这次记得在 12 楼出去': 'Back on 1F. Wait for the elevator again, and this time get out on 12F',
  '坐过站了！电梯不等人，绕一圈才回来': 'You missed your floor! The elevator waits for nobody: it is a full lap before it comes back',
  '你挤进了电梯。它每层都停，而且不会替你下。': 'You squeezed into the elevator. It stops at every floor, and it will not get out for you.',
  '盯着门上的楼层数字': 'Watch the floor number over the door',
  '到了你的楼层，门开时自己走出去': 'On your floor, walk out yourself while the doors are open',
  '下错了要等下一趟，坐过站要绕一圈': 'Wrong floor: wait for the next car. Missed floor: ride the whole lap',
};

export const LIFT_RULES: readonly Rule[] = [
  rule(/^(\d+) 号梯在 (\d+) 楼，(上行|下行)中$/, (m, tr) => `Elevator ${m[1]} is on floor ${m[2]}, ${tr(m[3])}`),
  rule(/^(\d+) 号梯先上 15 楼再下来（(.+)）$/, (m) => `Elevator ${m[1]} goes up to 15F before coming down (${m[2]})`),
  rule(/^挤进 (\d+) 号梯（(.+)）$/, (m) => `Squeeze into elevator ${m[1]} (${m[2]})`),
  rule(/^这里是 (\d+) 楼，下错了！等电梯再开门，自己走回去$/, (m) => `This is floor ${m[1]}: wrong floor! Wait for the doors to open again and walk back in`),
  rule(/^上来了。这回看好楼层：(\d+) 楼$/, (m) => `Back in. Watch the floor this time: ${m[1]}F`),
  rule(/^(\d+) 号梯开门了，快走进去$/, (m) => `Elevator ${m[1]} is open. Walk in`),
  rule(/^(\d+) 号梯 (\d+) 秒后到，门开了自己走进去$/, (m) => `Elevator ${m[1]} arrives in ${m[2]} s. Walk in when the doors open`),
  rule(/^下错楼层了：这里是 (\d+) 楼$/, (m) => `Wrong floor: this is ${m[1]}F`),
  rule(/^现在停在 (\d+) 楼$/, (m) => `Now stopped on ${m[1]}F`),
  rule(/^下一停 (\d+) 楼$/, (m) => `Next stop ${m[1]}F`),
  rule(/^(.+)。到 (\d+) 楼门开时自己走出去$/, (m, tr) => `${tr(m[1])}. Walk out yourself when the doors open on ${m[2]}F`),
  rule(/^到了！(\d+)F｜(\d+) 秒后关门，快走出去$/, (m) => `Your floor! ${m[1]}F | doors close in ${m[2]} s, walk out`),
  rule(/^本层 (\d+)F｜(\d+) 秒后关门$/, (m) => `This floor: ${m[1]}F | doors close in ${m[2]} s`),
  rule(/^下一停 (\d+)F｜(\d+) 秒后开门$/, (m) => `Next stop: ${m[1]}F | doors open in ${m[2]} s`),
  rule(/^🛗 (\d+) 号梯$/, (m) => `🛗 Elevator ${m[1]}`),
  rule(/^你的楼层：(\d+)F｜门开时自己走出去$/, (m) => `Your floor: ${m[1]}F | walk out yourself when the doors open`),
  rule(/^(\d+) 号梯开门了｜自己走进去$/, (m) => `Elevator ${m[1]} is open | walk in`),
  rule(/^(\d+) 号梯现在 (\d+)F｜(\d+) 秒后到这层$/, (m) => `Elevator ${m[1]} is on ${m[2]}F | here in ${m[3]} s`),
  rule(/^🛗 下错了：这里是 (\d+)F$/, (m) => `🛗 Wrong floor: this is ${m[1]}F`),
  rule(/^你的楼层：(\d+)F｜等电梯开门自己走进去$/, (m) => `Your floor: ${m[1]}F | wait for the doors and walk in`),
];

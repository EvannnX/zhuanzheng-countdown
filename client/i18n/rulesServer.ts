import { capitalize, rule } from './rule.ts';
import type { Rule } from './rule.ts';

/** The server's stand-in for a player who has left; real player names are never translated. */
const UNKNOWN_PLAYER = '某人';
const player = (name: string): string => (name === UNKNOWN_PLAYER ? 'someone' : name);

/** "Head" + "KPI +5": the head keeps its own closing punctuation when it has one. */
const withKpi = (head: string, delta: string): string => (/[.!?:]$/.test(head) ? `${head} KPI ${delta}` : `${head}. KPI ${delta}`);

const LIST_SEPARATOR = '、';

/** Toasts: who did what to whom (server/sim acts, detection, npc, rivalry, events, travel, state, step, van). */
const TOAST_RULES: readonly Rule[] = [
  rule(/^(.*?)，?\s*KPI ([+-]\d+)$/, (m, tr) => withKpi(tr(m[1]), m[2])),
  rule(/^帮 (.+) 抬完了$/, (m) => `Helped ${m[1]} carry it`),
  rule(/^完成「(.+)」$/, (m, tr) => `Finished "${tr(m[1])}"`),
  rule(/^「(.+?)」((?:下一步|最后一步)：.+)$/, (m, tr) => `"${tr(m[1])}" ${tr(m[2])}`),
  rule(/^下一步：(.+)$/, (m, tr) => `next: ${tr(m[1])}`),
  rule(/^最后一步：送到(.+)$/, (m, tr) => `last step: deliver to ${tr(m[1])}`),
  rule(/^(.+)已送达$/, (m, tr) => `${capitalize(tr(m[1]))} delivered`),
  rule(/^(.+) 抢走了你的(.+)！$/, (m, tr) => `${m[1]} snatched your ${tr(m[2])}!`),
  rule(/^抢到了(.+)，送过去功劳就是你的$/, (m, tr) => `Got the ${tr(m[1])}. Deliver it and the credit is yours`),
  rule(/^锅已经甩给 (.+)$/, (m) => `Blame pinned on ${m[1]}`),
  rule(/^(.+) 被 (.+) 举报摸鱼，警告一次$/, (m) => `${m[1]} was reported for slacking by ${m[2]}. One strike`),
  rule(/^(.+) 这会儿在认真干活，没抓到$/, (m) => `${m[1]} is actually working right now. No catch`),
  rule(/^监工 (.+?) 抓到 (.+) 摸鱼，警告一次$/, (m) => `Enforcer ${m[1]} caught ${m[2]} slacking. One strike`),
  rule(/^抢修进度 (\d+\/\d+)$/, (m) => `Repair progress ${m[1]}`),
  rule(/^(.+?) 在(.+)需要人搭把手：过去按 E 帮忙$/, (m, tr) => `${m[1]} needs a hand at: ${tr(m[2])}. Go press E to help`),
  rule(/^买到了(.+)$/, (m, tr) => `Bought: ${tr(m[1])}`),
  rule(/^坐下了，精力 \+(\d+)。到站自动起身$/, (m) => `Seated. Energy +${m[1]}. You stand up on arrival`),
  rule(/^(.+) 被叉车铲飞了$/, (m) => `${m[1]} got scooped up by a forklift`),
  rule(/^(.+) 被(公交车|车)撞飞了！$/, (m, tr) => `${m[1]} got sent flying by a ${tr(m[2])}!`),
  rule(/^(.+) 偷改绩效表被(.+)抓了个正着！$/, (m, tr) => `${m[1]} was caught red-handed by ${tr(m[2])}, tampering with the performance sheet!`),
  rule(/^(.+) 摸鱼被(.+)抓了个正着！$/, (m, tr) => `${m[1]} was caught slacking red-handed by ${tr(m[2])}!`),
  rule(/^(.+)发现你在摸鱼，正朝你冲过来——快跑！$/, (m, tr) => `${tr(m[1])} spotted you slacking and is charging at you. Run!`),
  rule(/^(.+?)正在追 (.+)$/, (m, tr) => `${tr(m[1])} is chasing ${m[2]}`),
  rule(/^王总监发现打印机坏了，责任人 (.+) 被警告$/, (m) => `Director Wang found the broken printer. A strike for the person responsible: ${player(m[1])}`),
  rule(/^(.+) 开会缺席，警告一次$/, (m) => `${m[1]} skipped the meeting. One strike`),
  rule(/^(.+) 没跑掉，被(.+)当场抓获！$/, (m, tr) => `${m[1]} did not get away. Caught on the spot by ${tr(m[2])}!`),
  rule(/^(.+) 从(.+)眼皮底下溜了$/, (m, tr) => `${m[1]} slipped away right under the nose of ${tr(m[2])}`),
  rule(/^洗手台边有人小声说：「(.+) 现在 KPI 最高，王总很看好」$/, (m) => `A whisper at the sinks: "${m[1]} has the highest KPI right now. Director Wang is impressed"`),
  rule(/^(.+) 推了你一把！$/, (m) => `${m[1]} shoved you!`),
  rule(/^(.+) 踩到 (.+) 的香蕉皮，摔了个四脚朝天$/, (m) => `${m[1]} slipped on a banana peel from ${player(m[2])} and went flying`),
  rule(/^今日 KPI 冠军：(.+)，奖励 \+(\d+)$/, (m) => `Today's KPI champion: ${m[1]}. Bonus +${m[2]}`),
  rule(/^末位警告：(.+) 今天 KPI 垫底$/, (m) => `Bottom-rank strike: ${m[1]} has the lowest KPI today`),
  rule(/^(.+) 被劝退了$/, (m) => `${m[1]} was fired`),
  rule(/^(.+) 被劝退了，被王总返聘成了监工：现在轮到他抓别人摸鱼$/, (m) => `${m[1]} was fired, then rehired by Director Wang as an enforcer: now it is their turn to catch slackers`),
  rule(/^第 (\d+) 天 8:00 闹钟响了！(.+)，9:00 前必须到岗$/, (m, tr) => `Day ${m[1]}, 8:00. The alarm goes off! ${tr(m[2])} and clock in by 9:00`),
  rule(/^今天新增业务：(.+)$/, (m, tr) => `New work today: ${m[1].split(LIST_SEPARATOR).map(tr).join(', ')}`),
  rule(/^(.+) 今天第一个做满 (\d+) KPI，全员下班！$/, (m) => `${m[1]} is first to hit ${m[2]} KPI today. Everyone clocks out!`),
  rule(/^部门 OKR 没完成（(\d+\/\d+)），全员$/, (m) => `Team OKR missed (${m[1]}). Everyone:`),
  rule(/^(.+) 迟到了，扣全勤$/, (m) => `${m[1]} is late. Attendance docked:`),
  rule(/^(.+) 第一个到公司！$/, (m) => `${m[1]} is first to the office!`),
  rule(/^(.+) 穿着睡衣来上班$/, (m) => `${m[1]} came to work in pajamas`),
  rule(/^(.+) 坐上了班车驾驶位，(\d+) 秒后发车，过时不候$/, (m) => `${m[1]} took the shuttle's driver seat. Leaving in ${m[2]} s, no waiting`),
  rule(/^(.+) 抄了条近路，提前 (\d+) 秒到！$/, (m) => `${m[1]} took a shortcut. Arriving ${m[2]} s early!`),
  rule(/^司机走错路了，全车绕路 \+(\d+) 秒$/, (m) => `The driver took a wrong turn. Detour for everyone: +${m[1]} s`),
  rule(/^房间已满（最多 (\d+) 人）$/, (m) => `Room is full (max ${m[1]} players)`),
];

/** Prompt labels (server/sim prompts, commute, tower, van, rivalry). */
const PROMPT_RULES: readonly Rule[] = [
  rule(/^(.+)（手上拿着东西）$/, (m, tr) => `${tr(m[1])} (hands full)`),
  rule(/^上交(.+)$/, (m, tr) => `Hand in the ${tr(m[1])}`),
  rule(/^帮 (.+) 搭把手（KPI \+(\d+)）$/, (m) => `Help ${m[1]} carry (KPI +${m[2]})`),
  rule(/^监工：抓 (.+) 摸鱼$/, (m) => `Enforcer: catch ${m[1]} slacking`),
  rule(/^抢走 (.+) 的(.+)$/, (m, tr) => `Snatch the ${tr(m[2])} from ${m[1]}`),
  rule(/^举报 (.+) 摸鱼$/, (m) => `Report ${m[1]} for slacking`),
  rule(/^扔掉(.+)$/, (m, tr) => `Drop the ${tr(m[1])}`),
  rule(/^推开 (.+)$/, (m) => `Shove ${m[1]}`),
  rule(/^丢香蕉皮（剩 (\d+)）$/, (m) => `Drop banana peel (${m[1]} left)`),
  rule(/^吃早餐（还剩 (\d+) 份）$/, (m) => `Eat breakfast (${m[1]} left)`),
  rule(/^抢座位（精力 \+(\d+)）$/, (m) => `Grab a seat (energy +${m[1]})`),
  rule(/^电梯在 (\d+) 楼，每层都停……$/, (m) => `Elevator is on floor ${m[1]}, stopping at every floor…`),
  rule(/^开门的是 (\d+) 号梯，快过去$/, (m) => `Elevator ${m[1]} is the open one. Hurry`),
  rule(/^挤进电梯（(\d+\/\d+)）$/, (m) => `Squeeze into the elevator (${m[1]})`),
  rule(/^上车坐后排（(\d+) 秒后发车）$/, (m) => `Ride in the back (leaves in ${m[1]} s)`),
];

/** Morning chores and task lines in the to-do card (server/sim morning, tasks). */
const CHORE_RULES: readonly Rule[] = [
  rule(/^把(.+?)送到(.*)$/, (m, tr) => `Deliver the ${tr(m[1])} → ${tr(m[2])}`),
  rule(/^冰箱里只剩 (\d+) 份$/, (m) => `Only ${m[1]} left in the fridge`),
  rule(/^同车的人一起到站，还有 (\d+) 秒$/, (m) => `Everyone aboard arrives together. ${m[1]} s to go`),
  rule(/^绿灯！走斑马线，还剩 (\d+) 秒$/, (m) => `Green! Use the crosswalk. ${m[1]} s left`),
  rule(/^红灯，(\d+) 秒后变绿（闯红灯会被撞）$/, (m) => `Red. Green in ${m[1]} s (jaywalkers get hit)`),
  rule(/^(\d+) 号梯开门了，最多 (\d+) 人$/, (m) => `Elevator ${m[1]} is open. Max ${m[2]} people`),
  rule(/^下一趟是 (\d+) 号梯，现在在 (\d+) 楼$/, (m) => `Next up: elevator ${m[1]}, now on floor ${m[2]}`),
  rule(/^电梯在 (\d+) 楼，慢慢等$/, (m) => `Elevator is on floor ${m[1]}. Be patient`),
  rule(/^(跟着导航按方向键。|司机是你同事。)(.*)$/, (m, tr) => (m[2] ? `${tr(m[1])} ${tr(m[2])}` : tr(m[1]))),
  rule(/^还有 (\d+) 秒到仓库$/, (m) => `${m[1]} s to the warehouse`),
  rule(/^(\d+) 秒后发车$/, (m) => `Leaves in ${m[1]} s`),
  rule(/^每层都停，还有 (\d+) 秒$/, (m) => `Stops at every floor. ${m[1]} s to go`),
  rule(/^([A-Z]) 区货位$/, (m) => `Bay ${m[1]}`),
  rule(/^(\d+) 号电梯$/, (m) => `Elevator ${m[1]}`),
  rule(/^(\d+) 号工位$/, (m) => `Desk ${m[1]}`),
];

export const SERVER_RULES: readonly Rule[] = [...TOAST_RULES, ...PROMPT_RULES, ...CHORE_RULES];

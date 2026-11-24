import { rule } from './rule.ts';
import type { Rule } from './rule.ts';

/** Lines of the away day's drive and carry that have names, numbers or places in them. */
export const AWAY_RULES: readonly Rule[] = [
  rule(/^(.+) 抬不动大货箱：过去按 E 搭把手$/, (m) => `${m[1]} cannot lift the big crate alone. Go press E to take the other end`),
  rule(/^和搭档把货箱抬到(.*)，按 Q \/ E 稳住$/, (m, tr) => `Carry the crate with your partner to: ${tr(m[1])}. Steady it with Q / E`),
  rule(/^班车后面还有 (\d+) 箱货，找个同事一起抬进仓库$/, (m) => `${m[1]} crate(s) still behind the shuttle. Find a colleague and carry them in`),
  rule(/^抢副驾：你来领航（(\d+) 秒后发车）$/, (m) => `Grab the front seat and navigate (leaving in ${m[1]} s)`),
  rule(/^司机不见了！(.+) 接过了方向盘$/, (m) => `The driver is gone! ${m[1]} has taken the wheel`),
  rule(/^领航员 (.+) 指错了路，全车陪着绕$/, (m) => `Navigator ${m[1]} called the wrong turn. The whole van takes the long way round`),
  rule(/^(.+) 走错路了，全车陪着绕$/, (m) => `${m[1]} took a wrong turn. The whole van takes the long way round`),
  rule(/^(.+) 报对了路口$/, (m) => `${m[1]} called the junction right`),
  rule(/^(.+) 蹭到了马路牙子，全车一颠$/, (m) => `${m[1]} clipped the kerb. Everybody bounces`),
  rule(/^(.+) 闯红灯被拍了$/, (m) => `${m[1]} ran a red light, on camera`),
  rule(/^领航员 (.+) 喊：(.+)$/, (m, tr) => `Navigator ${m[1]} calls: ${tr(m[2])}`),
  rule(/^(.+) 按了喇叭：嘀——！$/, (m) => `${m[1]} honks: BEEEP!`),
  rule(/^(.+) 在后排喊：(.+)$/, (m, tr) => `${m[1]}, from the back: "${tr(m[2])}"`),
  rule(/^到甲方仓库了，路上花了 (\d+) 秒。车门已开：自己走到右手边的侧门下车$/, (m) => `Arrived at the client's warehouse after ${m[1]} s on the road. The doors are open: walk to the sliding door on your right`),
  rule(/^(.*)还剩 (\d+) 米$/, (m, tr) => `${tr(m[1])} ${m[2]} m to go`.trim()),
  rule(/^前方 (\d+) 米有路口$/, (m) => `Junction in ${m[1]} m`),
  rule(/^前方 (\d+) 米$/, (m) => `In ${m[1]} m`),
  rule(/^领航员说(.+)$/, (m, tr) => `navigator says: ${tr(m[1])}`),
  rule(/^送到(.+)$/, (m, tr) => `to ${tr(m[1])}`),
];

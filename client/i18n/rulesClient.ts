import { rule } from './rule.ts';
import type { Rule } from './rule.ts';

/** Parts of a Chinese label are joined by a full-width bar; the English uses a plain one. */
const SOURCE_SEPARATOR = '｜';
const PART_SEPARATOR = ' | ';
const LIST_SEPARATOR = '、';

/** HUD, room page and minigame lines the client builds itself (client/ui/*, client/main.ts, client/quality.ts). */
const UI_RULES: readonly Rule[] = [
  rule(/^第 (\d+) 天结算$/, (m) => `Day ${m[1]} results`),
  rule(/^第 (\d+(?:\/\d+)?) 天$/, (m) => `Day ${m[1]}`),
  rule(/^(\d+) 秒后开始下一天，警告会消掉一次$/, (m) => `Next day starts in ${m[1]} s. One strike gets cleared`),
  rule(/^只留前 (\d+) 名$/, (m) => `only the top ${m[1]} stay`),
  rule(/^下班条件：有人今天做满 (\d+) KPI$/, (m) => `Day ends when someone makes ${m[1]} KPI today`),
  rule(/^领先 (.*) (\d+)$/, (m) => `Leader: ${m[1]} ${m[2]}`),
  rule(/^距离 9:00 打卡还有 (\d+) 秒$/, (m) => `${m[1]} s until the 9:00 clock-in`),
  rule(/^已加入 (\d+) \/ (\d+)$/, (m) => `Joined ${m[1]} / ${m[2]}`),
  rule(/^画质：(.+)$/, (m, tr) => `Quality: ${tr(m[1])}`),
  rule(/^画面卡顿，已自动降到「(.+)」画质（按 P 可手动切换）$/, (m, tr) => `Low frame rate: dropped to "${tr(m[1])}" quality (press P to change)`),
  rule(/^总监：「(.+)，记住了吗？」$/, (m, tr) => `Director: "${m[1].split(LIST_SEPARATOR).map(tr).join(', ')}. Got that?"`),
  rule(/^总监：「(.+)」$/, (m, tr) => `Director: "${tr(m[1])}"`),
  rule(/^(.+)选哪个？$/, (m, tr) => `Which ${tr(m[1])}?`),
  rule(/^导航：前方路口 (\S+) (.+)$/, (m, tr) => `Sat-nav: next junction ${m[1]} ${tr(m[2])}`),
  rule(/^(\d+) \/ (\d+) 个路口$/, (m) => `${m[1]} / ${m[2]} junctions`),
];

/** Intro captions that quote the game's constants (client/storyIntro.ts). */
const STORY_RULES: readonly Rule[] = [
  rule(/^王总监只认一个数字：KPI。而实习期，只有 (\d+) 天。$/, (m) => `Director Wang believes in one number only: KPI. And the internship lasts just ${m[1]} days.`),
  rule(/^(\d+) 天后按 KPI 排名。只有前三分之一的人，能换到正式工牌。$/, (m) => `After ${m[1]} days you are ranked by KPI. Only the top third trade up to a permanent badge.`),
  rule(/^还未必撑得到那天：摸鱼被总监或 HR 抓到记警告，(\d+) 次当场劝退。$/, (m) => `You may not even last that long: get caught slacking by the director or HR and it is a strike. ${m[1]} strikes and you are out on the spot.`),
  rule(/^谁先做满 (\d+) KPI，全员立刻下班结算：第一有奖，垫底记警告。$/, (m) => `The moment someone makes ${m[1]} KPI the day ends for everyone: first place gets a bonus, last place gets a strike.`),
];

/** Recruitment film captions carry the new supervisors' names, listed as typed (client/storyRecruit.ts). */
const listed = (names: string): string => names.split(LIST_SEPARATOR).join(', ');
const RECRUIT_RULES: readonly Rule[] = [
  rule(/^(.+) 昨天被劝退了。王总监却把人叫回办公室，递来一块写着“监工”的牌子。$/, (m) => `Fired yesterday: ${listed(m[1])}. Yet Director Wang called them back into his office and held out a badge that reads "Enforcer".`),
  rule(/^从今天起，(.+) 不挣 KPI，只管盯着昔日的同事。$/, (m) => `From today there is no KPI for ${listed(m[1])}. The only job left: watching former colleagues.`),
];

/** Shapes shared by many lines; tried last, after every specific rule. */
const GENERIC_RULES: readonly Rule[] = [
  rule(/^(.+)｜(.+)$/, (m, tr) => m[0].split(SOURCE_SEPARATOR).map(tr).join(PART_SEPARATOR)),
  rule(/^(.+)…$/, (m, tr) => `${tr(m[1])}…`),
  rule(/^(.+) (\d+\/\d+)$/, (m, tr) => `${tr(m[1])} ${m[2]}`),
  rule(/^(.+) ×(\d+)$/, (m, tr) => `${tr(m[1])} ×${m[2]}`),
  rule(/^(\d+)\. (.+)$/, (m, tr) => `${m[1]}. ${tr(m[2])}`),
  rule(/^([^\p{L}\p{N}]+ )(.+)$/u, (m, tr) => `${m[1]}${tr(m[2])}`),
];

export const CLIENT_RULES: readonly Rule[] = [...UI_RULES, ...STORY_RULES, ...RECRUIT_RULES, ...GENERIC_RULES];

import { readFileSync, readdirSync } from 'node:fs';
import { beforeAll, describe, expect, test } from 'vitest';
import { DICTIONARIES, getLang, setLang, tr, trMap } from '../client/i18n.ts';
import { INTRO } from '../client/storyIntro.ts';
import { QUIZ, RECIPE_STAGES, SHOP, ITEM_NAMES, TASKS } from '../shared/tasks.ts';
import { AREAS, DOORS, NPC_NAMES, ROOMS, STATIONS } from '../shared/world.ts';

const CJK = /[一-鿿]/;
const ROOT = new URL('..', import.meta.url).pathname;
const read = (path: string): string => readFileSync(`${ROOT}${path}`, 'utf8');

/** Every line that is still (partly) Chinese after translation. */
const untranslated = (lines: readonly string[]): string[] => lines.filter((line) => CJK.test(tr(line))).map((line) => `${line} => ${tr(line)}`);

beforeAll(() => setLang('en'));

describe('language choice', () => {
  test('Chinese mode returns the text untouched', () => {
    setLang('zh');
    expect(getLang()).toBe('zh');
    expect(tr('季度报告')).toBe('季度报告');
    expect(trMap('会议室')).toBe('会议室');
    setLang('en');
    expect(getLang()).toBe('en');
    expect(tr('季度报告')).toBe('Quarterly report');
  });

  test('text without Chinese and unknown text pass through', () => {
    expect(tr('KPI 12')).toBe('KPI 12');
    expect(tr('小明')).toBe('小明');
  });

  test('no line is defined in two dictionaries', () => {
    const keys = Object.values(DICTIONARIES).flatMap((dict) => Object.keys(dict));
    const repeated = keys.filter((key, i) => keys.indexOf(key) !== i);
    expect(repeated).toEqual([]);
  });

  test('no dictionary value still contains Chinese', () => {
    const values = Object.values(DICTIONARIES).flatMap((dict) => Object.values(dict));
    expect(values.filter((value) => CJK.test(value))).toEqual([]);
  });
});

describe('shared game data in English', () => {
  test('task titles, verbs and step texts', () => {
    const lines = TASKS.flatMap((task) => [task.title, ...task.steps.flatMap((step) => [step.verb, step.text, `${step.verb}…`, `${step.verb}（手上拿着东西）`])]);
    expect(untranslated(lines)).toEqual([]);
  });

  test('items, shop, quiz and coffee order', () => {
    const lines = [
      ...Object.values(ITEM_NAMES),
      ...SHOP.flatMap((item) => [item.name, item.text, `${item.name}｜${item.text}`, `买到了${item.name}`]),
      ...QUIZ.flatMap((q) => [q.quote, ...q.options, `总监：「${q.quote}」`]),
      ...RECIPE_STAGES.flatMap((stage) => [stage.name, ...stage.options, `${stage.name}选哪个？`]),
      `总监：「${RECIPE_STAGES.map((stage) => stage.options[0]).join('、')}，记住了吗？」`,
    ];
    expect(untranslated(lines)).toEqual([]);
  });

  test('areas, rooms, doors, stations and colleagues', () => {
    const lines = [...AREAS.map((a) => a.name), ...ROOMS.map((r) => r.name), ...DOORS.flatMap((d) => (d.label ? [d.label] : [])), ...STATIONS.map((s) => s.label), ...Object.values(NPC_NAMES)];
    expect(untranslated(lines)).toEqual([]);
    expect(ROOMS.map((r) => trMap(r.name)).filter((name) => CJK.test(name))).toEqual([]);
  });

  test('every delivery line and every hand-over hint', () => {
    const lines = TASKS.flatMap((task) =>
      (task.dests ?? []).flatMap((dest) => {
        const label = STATIONS.find((s) => s.id === dest)?.label ?? '';
        const item = ITEM_NAMES[task.steps.find((s) => s.gives)?.gives ?? 'doc'];
        return [`把${item}送到${label}`, `「${task.title}」最后一步：送到${label}`, `完成「${task.title}」 KPI +${task.kpi}`, ...task.steps.map((s) => `「${task.title}」下一步：${s.text}`)];
      }),
    );
    expect(lines.length).toBeGreaterThan(0);
    expect(untranslated(lines)).toEqual([]);
  });

  test('every caption of the intro film', () => {
    expect(INTRO.length).toBeGreaterThan(0);
    expect(untranslated(INTRO.map((shot) => shot.text))).toEqual([]);
  });
});

/** What stands in for `${...}` in a template found in the source, judged by the expression. */
const PLACEHOLDERS: readonly (readonly [RegExp, string])[] = [
  [/ITEM_NAMES|item\.name/, '报告'],
  [/NPC_NAMES|^who$/, '王总监'],
  [/label/, '打印机'],
  [/title/, '季度报告'],
  [/unlocked/, '季度报告、写周报'],
  [/verb/, '打印报告'],
  [/^where$/, '回公司上班'],
  [/next\.text|item\.text/, '回自己工位写初稿'],
  [/^text$|^extra$/, ''],
  [/^hint$/, '下一步：回自己工位写初稿'],
  [/EVENT_TITLES/, '🚨 突击巡视'],
  [/SLACK_TEXT/, '睡着了'],
  [/QUALITY_LEVELS|quality\./, '低'],
  [/quote/, '形成闭环'],
  [/^wish$/, '热、双份、半糖'],
  [/stage\.name/, '温度'],
  [/arrow/, '←'],
  [/TURNS\[.*\]\.text/, '左转'],
  [/^step$/, '洗漱'],
  [/t\.done/, '✔ '],
  [/name|owner|leader/, 'Alex'],
];
/** Expressions that mean something else in one particular file. */
const FILE_PLACEHOLDERS: Readonly<Record<string, readonly (readonly [RegExp, string])[]>> = {
  'client/ui/hud.ts': [[/^where$/, '｜外派']],
};
const fill = (file: string, expr: string): string => [...(FILE_PLACEHOLDERS[file] ?? []), ...PLACEHOLDERS].find(([re]) => re.test(expr.trim()))?.[1] ?? '3';

/** String literals with Chinese in them. Templates with nested quotes are left to the hand-written samples. */
function literalsIn(file: string): string[] {
  const source = read(file);
  const plain = [...source.matchAll(/'((?:[^'\\\n]|\\.)*)'/g)].map((m) => m[1]);
  const templates = [...source.matchAll(/`((?:[^`\\]|\\.)*)`/g)].map((m) => m[1]).filter((body) => !/\$\{[^}]*['`]/.test(body)).map((body) => body.replace(/\$\{([^}]*)\}/g, (_, expr: string) => fill(file, expr)));
  return [...plain, ...templates].filter((text) => CJK.test(text));
}

const SIM_DIR = 'server/sim/';
const SCANNED_FILES = [
  ...readdirSync(`${ROOT}${SIM_DIR}`).filter((name) => name.endsWith('.ts')).map((name) => `${SIM_DIR}${name}`),
  'server/rooms.ts',
  'shared/tasks.ts',
  'shared/protocol.ts',
  'client/main.ts',
  'client/net.ts',
  'client/quality.ts',
  'client/story.ts',
  'client/storyIntro.ts',
  'client/storyRecruit.ts',
  'client/scene/cast.ts',
  'client/scene/entities.ts',
  'client/ui/hud.ts',
  'client/ui/countdown.ts',
  'client/ui/rideHud.ts',
  'client/ui/liftHud.ts',
  'client/subwayText.ts',
  'client/ui/carryGuide.ts',
  'client/ui/driveHud.ts',
  'client/ui/minigames.ts',
  'client/ui/minimap.ts',
  'client/ui/transition.ts',
  'client/ui/waiting.ts',
];

describe('every string literal in the source', () => {
  test.each(SCANNED_FILES)('%s has no line left in Chinese', (file) => {
    expect(untranslated(literalsIn(file))).toEqual([]);
  });

  test('the scan finds the lines it is meant to check', () => {
    expect(literalsIn('server/sim/acts.ts').length).toBeGreaterThan(15);
    expect(literalsIn('client/ui/hud.ts').length).toBeGreaterThan(40);
  });

  test('static text of the home page', () => {
    const html = read('client/index.html');
    const marked = [...html.matchAll(/data-i18n>([^<]+)</g)].map((m) => m[1]);
    const placeholders = [...html.matchAll(/data-i18n-placeholder="([^"]+)"/g)].map((m) => m[1]);
    expect(marked.length).toBeGreaterThanOrEqual(10);
    expect(placeholders.length).toBe(2);
    expect(untranslated([...marked, ...placeholders])).toEqual([]);
  });
});

describe('lines built from templates', () => {
  test('player names are kept as typed, translatable fragments are translated', () => {
    expect(tr('小明 抢走了你的报告！')).toBe('小明 snatched your report!');
    expect(tr('「季度报告」下一步：去打印室把报告打出来')).toBe('"Quarterly report" next: Print the report in the print room');
    expect(tr('完成「季度报告」 KPI +22')).toBe('Finished "Quarterly report". KPI +22');
    expect(tr('抢走 小明 的奶茶')).toBe('Snatch the bubble tea from 小明');
    expect(tr('王总监正在追 小明')).toBe('Director Wang is chasing 小明');
    expect(tr('把报告送到总监办公室')).toBe("Deliver the report → Director's office");
    expect(tr('举报不实，KPI -5')).toBe('False report. KPI -5');
    expect(tr('部门 OKR 达成！全员 KPI +10')).toBe('Team OKR achieved! Everyone: KPI +10');
  });

  test('clock, banner and HUD lines', () => {
    expect(tr('第 2 天｜合租屋')).toBe('Day 2 | Shared flat');
    expect(tr('第 2/5 天｜外派｜9:05')).toBe('Day 2/5 | Off-site | 9:05');
    expect(tr('⏰ 距离 9:00 打卡还有 42 秒')).toBe('⏰ 42 s until the 9:00 clock-in');
    expect(tr('🔥 服务器宕机：去打印室抢修 1/3｜12s')).toBe('🔥 Server down: fix it in the print room 1/3 | 12s');
    expect(tr('假屏幕 ×2｜静音拖鞋｜香蕉皮 ×1')).toBe('Fake screen ×2 | Silent slippers | Banana peel ×1');
    expect(tr('✔ 洗漱')).toBe('✔ Wash up');
  });

  test('toasts with names, items and numbers', () => {
    const lines = [
      '帮 Alex 抬完了 KPI +8',
      '咖啡已送达 KPI +16',
      'Alex 抢走了你的快递！',
      '抢到了奶茶，送过去功劳就是你的',
      '锅已经甩给 Alex',
      'Alex 被 Sam 举报摸鱼，警告一次',
      '举报成功 KPI +5',
      'Alex 这会儿在认真干活，没抓到',
      '监工 Sam 抓到 Alex 摸鱼，警告一次',
      '抢修进度 2/3',
      '绩效表改好了 KPI +12',
      '打印机修好了 KPI +6',
      'Alex 在外卖柜需要人搭把手：过去按 E 帮忙 KPI +8',
      'Alex 在纸箱堆需要人搭把手：过去按 E 帮忙 KPI +8',
      '买到了静音拖鞋',
      '坐下了，精力 +25。到站自动起身',
      'Alex 被叉车铲飞了 KPI -5',
      'Alex 被公交车撞飞了！',
      'Alex 被车撞飞了！',
      'Alex 偷改绩效表被王总监抓了个正着！',
      'Alex 摸鱼被HR Linda抓了个正着！',
      '王总监发现你在摸鱼，正朝你冲过来——快跑！',
      'HR Linda正在追 Alex',
      '王总监发现打印机坏了，责任人 Alex 被警告',
      '王总监发现打印机坏了，责任人 某人 被警告',
      '服务器没人修好，全员 KPI -10',
      'Alex 开会缺席，警告一次',
      '听完了总监画的饼 KPI +8',
      '演习没到场 KPI -6',
      '到达集合点 KPI +6',
      'Alex 没跑掉，被王总监当场抓获！',
      '甩掉了！心跳加速 KPI +5',
      'Alex 从王总监眼皮底下溜了',
      '水箱上放着一份没带走的《下周需求清单》，你提前看完了 KPI +6',
      '洗手台边有人小声说：「Alex 现在 KPI 最高，王总很看好」',
      'Alex 推了你一把！',
      'Alex 踩到 Sam 的香蕉皮，摔了个四脚朝天',
      'Alex 踩到 某人 的香蕉皮，摔了个四脚朝天',
      '今日 KPI 冠军：Alex，奖励 +10',
      '末位警告：Alex 今天 KPI 垫底',
      'Alex 被劝退了，被王总返聘成了监工：现在轮到他抓别人摸鱼',
      '第 3 天 8:00 闹钟响了！回公司上班，9:00 前必须到岗',
      '今天新增业务：会议纪要、版本上线',
      'Alex 今天第一个做满 60 KPI，全员下班！',
      '部门 OKR 没完成（2/5），全员 KPI -8',
      'Alex 迟到了，扣全勤 KPI -10',
      'Alex 第一个到公司！KPI +8',
      '准时打卡 KPI +4',
      'Alex 穿着睡衣来上班 KPI -5',
      '没洗漱，蓬头垢面 KPI -3',
      'Alex 坐上了班车驾驶位，20 秒后发车，过时不候',
      'Alex 抄了条近路，提前 6 秒到！',
      '司机走错路了，全车绕路 +5 秒',
      '房间已满（最多 6 人）',
      '画质：极低',
      '画面卡顿，已自动降到「低」画质（按 P 可手动切换）',
    ];
    expect(untranslated(lines)).toEqual([]);
  });

  test('prompt labels, chores and busy captions', () => {
    const lines = [
      '打印报告（手上拿着东西）',
      '上交报告',
      '帮 Alex 搭把手（KPI +8）',
      '监工：抓 Alex 摸鱼',
      '抢走 Alex 的咖啡',
      '举报 Alex 摸鱼',
      '扔掉零食',
      '推开 Alex',
      '丢香蕉皮（剩 2）',
      '吃早餐（还剩 3 份）',
      '抢座位（精力 +25）',
      '电梯在 7 楼，每层都停……',
      '开门的是 2 号梯，快过去',
      '挤进电梯（3/5）',
      '上车坐后排（12 秒后发车）',
      '把快递送到A 区货位',
      '把东西送到',
      '冰箱里只剩 2 份',
      '同车的人一起到站，还有 9 秒',
      '绿灯！走斑马线，还剩 6 秒',
      '红灯，8 秒后变绿（闯红灯会被撞）',
      '2 号梯开门了，最多 5 人',
      '下一趟是 1 号梯，现在在 9 楼',
      '电梯在 4 楼，慢慢等',
      '跟着导航按方向键。',
      '跟着导航按方向键。还有 14 秒到仓库',
      '司机是你同事。7 秒后发车',
      '每层都停，还有 11 秒',
      '3 号电梯',
      '12 号工位',
      '翻零食柜…',
      '忙碌…',
      '等同事来搭把手…（走开取消）',
      '睡着了｜精力恢复中',
    ];
    expect(untranslated(lines)).toEqual([]);
  });

  test('HUD panels, room page, transition cards and minigames', () => {
    const lines = [
      '第 4 天｜下班结算',
      '第 4 天结算',
      '15 秒后开始下一天，警告会消掉一次',
      '转正线｜只留前 2 名',
      '下班条件：有人今天做满 60 KPI｜领先 Alex 35',
      '下班条件：有人今天做满 60 KPI｜领先  0',
      '部门 OKR 2/5｜大家一起完成',
      '已加入 3 / 6',
      '第 5 天｜下班',
      '1. 洗漱（要排队）',
      '12 楼｜临时通知',
      '一楼大堂｜出发',
      '外派｜物流仓库',
      '鲸跃科技｜开工',
      '导航：前方路口 ← 左转',
      '4 / 6 个路口',
      '▼ 签字',
      '⚠️ 卡纸',
      '老张｜摸鱼小卖部',
      '🧯 消防演习：去天台｜20s',
    ];
    expect(untranslated(lines)).toEqual([]);
  });
});

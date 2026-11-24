import type { Dictionary } from './rule.ts';

/** Transition cards: what just happened and what to do next (client/ui/transition.ts). */
export const SCENES: Dictionary = {
  '接下来': 'Next',
  '出发': 'Departure',
  '开工': 'Work begins',
  '12 楼': '12F',
  '临时通知': 'Sudden notice',
  // end of day, end of game
  '今天的 KPI 已结算：第一名有奖，最后一名记警告。': "Today's KPI is settled: first place gets a bonus, last place gets a strike.",
  '看一眼排行榜': 'Check the leaderboard',
  '警告会消掉一次': 'One strike gets cleared',
  '马上开始下一天': 'The next day starts shortly',
  '五天过去了，转正名单已经公布。': 'Five days are up. The offer list is out.',
  '看看谁转正了': 'See who got hired',
  '房主按 Enter 再来一届': 'Host: press Enter for a new intake',
  '实习提前结束': 'The internship ends early',
  '最后一名实习生也被劝退了，没有人转正。': 'The last intern has been fired too. Nobody gets an offer.',
  '看看最终排名': 'See the final ranking',
  // supervisors
  '监工上岗': 'Enforcer duty',
  '你现在是王总的监工。和大家一样，从合租屋出发去公司。': "You are Director Wang's enforcer now. Like everyone else, you set out for the office from the shared flat.",
  '不用洗漱，直接从大门出门': 'No need to wash up. Leave by the front door',
  '老路线：地铁、过马路、刷工牌、电梯': 'The usual route: subway, crossing, badge, elevator',
  '监工不算迟到，也拿不到 KPI': 'An enforcer is never late, and never earns KPI',
  '监工到岗': 'Enforcer on duty',
  '实习生们开工了。你的工作是盯着他们。': 'The interns are at work. Your job is to watch them.',
  '走到摸鱼的人面前按 R 抓现行': 'Walk up to a slacker and press R to catch them',
  '在打印机旁按 E 弄坏它': 'Press E at the printer to break it',
  '按 Q 把王总叫到你身边': 'Press Q to summon Director Wang to you',
  // home
  '闹钟响了。9:00 前必须到公司打卡。': 'The alarm went off. Clock in at the office by 9:00.',
  '洗漱（要排队）': 'Wash up (there is a queue)',
  '去衣柜换衣服': 'Get dressed at the wardrobe',
  '抢冰箱里的早餐': 'Grab breakfast from the fridge',
  '从大门出门': 'Leave by the front door',
  // street
  '你冲出了小区，地铁口在街道另一头。': 'You dash out of the compound. The subway entrance is at the far end of the street.',
  '过两条马路，车不会让你': 'Cross two roads. Cars will not yield',
  '路中间可以买煎饼补精力': 'Buy a pancake midway to restore energy',
  '走到地铁口按 E 进站': 'Press E at the subway entrance to go in',
  // subway
  '你下到了站台。同一班车上车的人，会一起到站。': 'You are down on the platform. Everyone who boards the same train arrives together.',
  '穿过闸机走到站台边': 'Go through the turnstiles to the platform edge',
  '车门打开时直接走进车门': 'Walk straight in when the doors open',
  '没赶上就等下一班': 'Missed it? Wait for the next one',
  // train
  '你挤上了车。车门一关就出发，全车人一起到站。': 'You squeezed aboard. It leaves when the doors close, and everyone arrives together.',
  '抢个空座位回精力（座位不够分）': 'Grab a free seat to recover energy (not enough to go round)',
  '到站后全车一起下车': 'Everyone gets off together on arrival',
  // plaza
  '你出了地铁口。鲸跃大厦在大街对面，中间隔着四条车道。': 'You are out of the subway. Whale Jump Tower is across the avenue, four lanes away.',
  '等行人绿灯，走斑马线过马路': 'Wait for the walk signal and use the crosswalk',
  '闯红灯会被撞回原地': 'Jaywalk and you get knocked back to the start',
  '走进旋转门就进了大堂': 'The revolving door leads into the lobby',
  // tower lobby
  '你穿过旋转门进了鲸跃大厦。上楼之前还有两关。': 'You are through the revolving door into Whale Jump Tower. Two hurdles remain before you get upstairs.',
  '到闸机前按 E 刷工牌（可能要刷好几次）': 'Press E at a turnstile to swipe your badge (it may take a few tries)',
  '走到开门的那部电梯前按 E 挤进去': 'Press E at the open elevator to squeeze in',
  '满员就等下一趟，总监可能插队': 'If it is full, wait for the next. The director may cut in',
  // lift
  '你挤进了电梯。同一部电梯的人一起到。': 'You squeezed into the elevator. Everyone in the same car arrives together.',
  '站好别动': 'Stand still',
  '每层都停，忍一忍': 'It stops at every floor. Bear with it',
  '门开了自动出去': 'You step out when the doors open',
  // dispatch
  '卡是打上了，可今天不在公司干活：全组外派去甲方仓库。': "You clocked in, but there is no office work today: the whole team is sent to the client's warehouse.",
  '去总监办公室的办公桌领外派单': "Get your off-site slip from the desk in the director's office",
  '回前台，从电梯下楼': 'Go back to reception and take the elevator down',
  '到楼下坐外派班车': 'Catch the off-site shuttle downstairs',
  // depart
  '你拿着外派单下了楼。班车停在大门外右手边。': 'You are downstairs with your slip. The shuttle is parked outside the entrance, on the right.',
  '穿过大堂，从旋转门出去': 'Cross the lobby and exit by the revolving door',
  '到白色班车旁按 E 上车': 'Press E at the white shuttle to board',
  '第一个上车的人要负责开车': 'The first one aboard has to drive',
  // van
  '班车坐满或者等够时间就发车，全车一起到仓库。': 'The shuttle leaves when it is full or when time is up. Everyone arrives at the warehouse together.',
  '司机：跟着导航按方向键，别走错路': 'Driver: follow the sat-nav with the arrow keys. No wrong turns',
  '乘客：坐稳，祈祷司机认路': 'Passengers: sit tight and pray the driver knows the way',
  '到了自动下车开工': 'On arrival you get off and start work',
  // work
  '班车把你们拉到了甲方仓库，总监也跟来盯着。': "The shuttle hauled you to the client's warehouse. The director came along to watch.",
  '按右上角待办一步步做': 'Work through the to-dos at the top right',
  '过道上小心叉车': 'Mind the forklifts in the aisles',
  '和同事一起完成部门 OKR': 'Hit the team OKR together with your colleagues',
  '电梯终于到了 12 楼，你打上了卡。': 'The elevator finally reached 12F. You clocked in.',
  '摸鱼别被总监和 HR 看到': 'Do not let the director or HR see you slacking',
};

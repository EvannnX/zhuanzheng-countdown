import type { Dictionary } from './rule.ts';

/** Task chains: titles, the verb on the prompt, and the line in the to-do list (shared/tasks.ts). */
export const TASKS_EN: Dictionary = {
  // quarterly report
  '季度报告': 'Quarterly report',
  '写报告初稿': 'Draft the report',
  '回自己工位写初稿': 'Write the draft at your own desk',
  '打印报告': 'Print the report',
  '去打印室把报告打出来': 'Print the report in the print room',
  '请王总监签字': 'Get Wang to sign',
  '找到王总监本人（他在到处巡视），当面递上去签字': 'Find Director Wang in person (he is out patrolling) and get his signature',
  // coffee
  '给总监冲咖啡': "Director's coffee",
  '拿咖啡豆': 'Grab coffee beans',
  '去茶水间零食柜拿咖啡豆': 'Get coffee beans from the pantry snack cabinet',
  '冲咖啡': 'Brew coffee',
  '到咖啡机按总监的口味冲一杯': 'Brew a cup at the coffee machine, the way the director likes it',
  // weekly report
  '写周报': 'Write weekly report',
  '回自己工位写周报': 'Write the weekly report at your own desk',
  '上传内网': 'Upload to intranet',
  '去打印室的机房把周报传上内网': 'Upload it to the intranet from the server room in the print room',
  // parcel
  '代取快递': 'Parcel pickup',
  '取快递': 'Collect parcel',
  '去前台外卖柜取快递': 'Collect the parcel from the delivery lockers at reception',
  '登记签收': 'Sign it in',
  '拿到打印室的登记桌签收': 'Sign it in at the desk in the print room',
  // expenses
  '报销单': 'Expense claim',
  '取发票信封': 'Grab receipts',
  '去前台外卖柜取发票信封': 'Collect the envelope of receipts from the lockers at reception',
  '贴发票': 'Paste receipts',
  '到打印室把发票按金额贴好': 'Paste the receipts in order of amount in the print room',
  '找到王总监本人，当面签字': 'Find Director Wang in person for his signature',
  // printer paper
  '合抬打印纸': 'Carry printer paper',
  '前台到了一整箱打印纸，要两个人一起抬': 'A full crate of printer paper is at reception. It takes two to carry',
  // minutes
  '会议纪要': 'Meeting minutes',
  '听会': 'Attend meeting',
  '去会议室听领导讲话，听懂潜台词': 'Go to the meeting room, listen to the boss and decode the subtext',
  '整理纪要': 'Type up minutes',
  '回工位把纪要敲出来': 'Type up the minutes at your desk',
  '打印纪要': 'Print minutes',
  '去打印室打印': 'Print them in the print room',
  // bubble tea
  '帮总监拿奶茶': "Director's bubble tea",
  '拿奶茶': 'Grab bubble tea',
  '去前台外卖柜拿奶茶': 'Collect the bubble tea from the lockers at reception',
  '加冰': 'Add ice',
  '总监要去冰变少冰：去茶水间加冰': 'The director changed "no ice" to "less ice": add ice in the pantry',
  // release
  '版本上线': 'Release launch',
  '改最后一个 bug': 'Fix the last bug',
  '回工位改最后一个 bug': 'Fix the last bug at your desk',
  '重启服务': 'Restart service',
  '去机房重启服务（狂按 E）': 'Restart the service in the server room (mash E)',
  '上线汇报': 'Launch briefing',
  '去会议室做上线汇报': 'Give the launch briefing in the meeting room',
  '请王总监验收': 'Get Wang to sign off',
  '找到王总监本人验收签字': 'Find Director Wang in person to sign it off',
  // warehouse: sorting
  '分拣包裹': 'Sort parcels',
  '取包裹': 'Take parcel',
  '去传送带取包裹（小心叉车）': 'Take a parcel off the conveyor (mind the forklifts)',
  '扫码': 'Scan',
  '到打单台对准条码扫一下': 'Line up the barcode and scan it at the label desk',
  // warehouse: labels
  '贴面单': 'Label parcels',
  '导出订单': 'Export orders',
  '去盘点电脑导出今天的订单': "Export today's orders at the stock PC",
  '到打单台按重量排面单': 'Sort the labels by weight at the label desk',
  // warehouse: stocktake
  '盘点库存': 'Stocktake',
  '清点纸箱': 'Count boxes',
  '去西墙边的纸箱堆（📦 标记）把库存数一遍': 'Count the stock at the box pile by the west wall (📦 marker)',
  '录入库存': 'Enter stock',
  '到盘点电脑录入数字': 'Enter the numbers at the stock PC',
  // warehouse: the client
  '伺候甲方': 'Serve the client',
  '接茶': 'Pour tea',
  '去饮水机给甲方接一杯茶': 'Pour the client a cup of tea at the water dispenser',
  '听甲方提需求': 'Hear requirements',
  '端过去，顺便听王总提需求': "Take it over and hear out Mr. Wang's requirements",
  '录入需求': 'Log requirements',
  '到盘点电脑把需求录进系统': 'Log the requirements at the stock PC',
  // warehouse: bulky item
  '合抬大件': 'Carry bulky item',
  '西墙边的纸箱堆（📦 标记）有一件大货，要两个人一起抬': 'There is a bulky item at the box pile by the west wall (📦 marker). It takes two to carry',
  // warehouse: rush order
  '甲方加急单': 'Client rush order',
  '确认加急单': 'Confirm rush order',
  '去找王总确认加急单': 'Confirm the rush order with Mr. Wang',
  '截下包裹': 'Intercept parcel',
  '去传送带把那件包裹截下来': 'Intercept that parcel at the conveyor',
  '重打面单': 'Reprint label',
  '到打单台重打面单': 'Reprint the label at the label desk',
  // Old Zhang's shop
  '假屏幕': 'Fake screen',
  '在自己工位摸鱼被抓时自动挡一次': 'Blocks one catch while slacking at your own desk',
  '静音拖鞋': 'Silent slippers',
  '今天移动速度 +20%': 'Move 20% faster today',
  '香蕉皮': 'Banana peel',
  '按 V 丢在地上，同事踩到会滑倒并掉东西': 'Press V to drop it. Colleagues who step on it slip and drop what they carry',
};

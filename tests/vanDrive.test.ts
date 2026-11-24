import { describe, expect, test } from 'vitest';
import { VAN_AFK_SECONDS, VAN_BRACE_REWARD, VAN_EXIT_SECONDS, VAN_NAV_REWARD, VAN_RED_FINE, VAN_TOW_SECONDS } from '../shared/constants.ts';
import { parseClientMsg } from '../shared/protocol.ts';
import { CROSSINGS, TRAFFIC, VAN_MAX_SPEED, autoInput, drivable, driveStep, inBay, lightAt, trafficAt, trafficHit } from '../shared/vanPhysics.ts';
import type { VanInput, VanPose } from '../shared/vanPhysics.ts';
import { BAY, ROUTE_LENGTH, START_POSE, navAt, nodeById, poseAlong } from '../shared/vanRoute.ts';
import { VAN_DOORSTEP, WAREHOUSE_YARD, areaAt, stationById } from '../shared/world.ts';
import { getPrompts } from '../server/sim/prompts.ts';
import { buildSnapshots } from '../server/sim/snapshot.ts';
import { addPlayer, createGame, patchPlayer, removePlayer } from '../server/sim/state.ts';
import type { GameState, Player } from '../server/sim/state.ts';
import { applyCommand, startDay, step } from '../server/sim/step.ts';
import { patchDrive } from '../server/sim/vanCrew.ts';
import { advanceDrive, freshDrive, steerDrive } from '../server/sim/vanDrive.ts';
import type { VanDrive } from '../server/sim/vanDrive.ts';

const DT = 0.05;
const NAMES = ['甲', '乙', '丙', '丁'];
const EAST = Math.PI / 2;
const pose = (x: number, z: number, heading: number, speed = 0): VanPose => ({ x, z, heading, speed, steer: 0 });

function drive(from: VanPose, input: VanInput, seconds: number): VanPose {
  let p = from;
  for (let t = 0; t < seconds; t += DT) p = driveStep(p, input, DT).pose;
  return p;
}

/** A trip with the van put somewhere on the map, ticked with the given input. */
function trip(at: VanPose, input: VanInput, seconds: number, start: Partial<VanDrive> = {}): { d: VanDrive; kinds: string[] } {
  let d: VanDrive = { ...freshDrive(0, 2), pose: at, ...start };
  const kinds: string[] = [];
  for (let t = DT; t <= seconds; t += DT) {
    const out = advanceDrive(steerDrive(d, input, t), t, true);
    d = out.drive;
    kinds.push(...out.events.map((e) => e.kind));
  }
  return { d, kinds };
}

describe('the route', () => {
  test('the sat-nav knows the way from the kerb: straight on, then right at the first junction', () => {
    const fix = navAt(START_POSE);
    expect(fix.remaining).toBeGreaterThan(ROUTE_LENGTH - 10);
    expect(fix.next).toMatchObject({ node: 'j1', dir: 'R', junction: true });
    expect(ROUTE_LENGTH).toBeGreaterThan(500);
    expect(ROUTE_LENGTH).toBeLessThan(800);
  });

  test('after a wrong turn it re-plans, and the way round is longer', () => {
    const j1 = nodeById('j1');
    const wrong = navAt({ x: j1.x + 70, z: j1.z }, EAST);
    const right = navAt({ x: j1.x, z: j1.z + 40 });
    expect(wrong.target.id).toBe('e1');
    expect(wrong.remaining).toBeGreaterThan(right.remaining + 100);
    // Facing back the way it came, the short way is simply to return to the junction.
    expect(navAt({ x: j1.x + 70, z: j1.z }, -EAST).target.id).toBe('j1');
  });

  test('the route ends in the warehouse yard, in a bay the van can actually stand in', () => {
    expect(areaAt(BAY)).toBe('warehouse');
    expect(BAY.x).toBeGreaterThan(WAREHOUSE_YARD.x0);
    expect(drivable(BAY)).toBe(true);
    expect(poseAlong(1)).toMatchObject({ x: BAY.x, z: BAY.z });
    expect(drivable(poseAlong(0.5))).toBe(true);
  });
});

describe('the driving model', () => {
  test('throttle moves the van forward, the brake stops it, and it never exceeds its top speed', () => {
    const rolling = drive(pose(-40, 523, EAST), { steer: 0, gas: 1 }, 6);
    expect(rolling.x).toBeGreaterThan(0);
    expect(rolling.z).toBeCloseTo(523, 3);
    expect(rolling.speed).toBeCloseTo(VAN_MAX_SPEED, 3);
    expect(drive(rolling, { steer: 0, gas: -1 }, 1.2).speed).toBeLessThan(3);
    // Held past the stop, the same pedal is reverse.
    expect(drive(rolling, { steer: 0, gas: -1 }, 4).speed).toBeLessThan(0);
  });

  test('steering right turns the nose clockwise, left the other way, and a parked van does not turn', () => {
    const from = pose(-40, 520, EAST, 6);
    expect(drive(from, { steer: 1, gas: 0.3 }, 1).heading).toBeLessThan(EAST);
    expect(drive(from, { steer: -1, gas: 0.3 }, 1).heading).toBeGreaterThan(EAST);
    expect(drive(pose(-40, 520, EAST), { steer: 1, gas: 0 }, 1).heading).toBe(EAST);
  });

  test('a kerb is solid: the van scrapes along it instead of leaving the road', () => {
    const { d, kinds } = trip(pose(-40, 520, EAST - 0.6, 10), { steer: 0, gas: 1 }, 3);
    expect(drivable(d.pose)).toBe(true);
    expect(kinds).toContain('bump');
    expect(d.bumps).toBeGreaterThan(0);
  });

  test('whatever is double-parked in the lane has to be driven round', () => {
    const { d, kinds } = trip(pose(30, 523.7, EAST, 8), { steer: 0, gas: 1 }, 4);
    expect(kinds).toContain('bump');
    expect(d.pose.x).toBeLessThan(63);
  });
});

describe('incidents on the road', () => {
  test('running a red light is noticed once; a green one is not', () => {
    const x1 = CROSSINGS[0];
    expect(lightAt(x1, x1.firstRed + 1)).toBe('red');
    expect(lightAt(x1, x1.firstRed - 3)).toBe('green');
    const before = pose(x1.x - 6, 523, EAST, 12);
    const red = trip(before, { steer: 0, gas: 1 }, 1.5, { startedAt: -x1.firstRed - 0.5 });
    expect(red.kinds.filter((k) => k === 'red')).toHaveLength(1);
    expect(trip(before, { steer: 0, gas: 1 }, 1.5, { startedAt: 5 }).kinds).not.toContain('red');
  });

  test('going straight on at the first junction is a wrong turn; turning right is the right one', () => {
    const j1 = nodeById('j1');
    expect(trip(pose(j1.x + 4, j1.z + 3, EAST, 10), { steer: 0, gas: 1 }, 3).kinds).toContain('wrong');
    const south = trip(pose(j1.x - 3, j1.z + 4, 0, 10), { steer: 0, gas: 0.2 }, 3);
    expect(south.kinds).toContain('right');
    expect(south.kinds).not.toContain('wrong');
  });

  test('rear-ending the slow lorry stops the van for a while', () => {
    const lorry = TRAFFIC[0];
    const z = trafficAt(lorry, 10)[0];
    expect(trafficHit({ x: lorry.x, z }, 10)).toBe(lorry);
    const { d, kinds } = trip(pose(lorry.x, z - 9, 0, 12), { steer: 0, gas: 1 }, 1.5, { startedAt: -10 });
    expect(kinds).toContain('crash');
    expect(d.pose.speed).toBe(0);
  });

  test('hard cornering slides the cargo until a box goes over; with nobody in the back it is strapped down', () => {
    let d: VanDrive = { ...freshDrive(0, 2), pose: pose(150, 790, EAST, 12) };
    let spilled = false;
    for (let t = DT; t < 40 && !spilled; t += DT) {
      // Weave down the road: full lock one way, then the other.
      const out = advanceDrive(steerDrive(d, { steer: Math.sin(t * 2.2) > 0 ? 1 : -1, gas: 1 }, t), t, true);
      d = { ...out.drive, pose: { ...out.drive.pose, x: 150, z: 790, heading: EAST } };
      spilled = out.events.some((e) => e.kind === 'spill');
    }
    expect(spilled).toBe(true);
    expect(d.cargo.dropped).toBe(1);
    const strapped = advanceDrive({ ...freshDrive(0, 2), cargo: { ...d.cargo, slip: 0.9 } }, DT, false).drive;
    expect(strapped.cargo.slip).toBe(0);
  });
});

describe('parking', () => {
  const inYard = (z: number, speed: number): VanPose => pose(BAY.x, z, Math.PI, speed);

  test('stopping inside the bay parks the van; rolling through it or stopping short does not', () => {
    expect(trip(inYard(BAY.z, 0), { steer: 0, gas: 0 }, 1.5).kinds).toContain('parked');
    expect(trip(inYard(BAY.z + 8, 0), { steer: 0, gas: 0 }, 1.5).kinds).not.toContain('parked');
    expect(inBay(inYard(BAY.z, 0))).toBe(true);
    expect(inBay(pose(BAY.x, BAY.z, EAST))).toBe(false);
  });

  test('coming in too fast hits the yard wall before the van can settle', () => {
    const { d, kinds } = trip(inYard(BAY.z + 9, 13), { steer: 0, gas: 1 }, 1.2);
    expect(kinds).toContain('bump');
    expect(d.parkedAt).toBeNull();
  });
});

describe('nobody at the wheel', () => {
  test('the sat-nav takes over after a while and drives the whole way into the bay without a scratch', () => {
    let d = freshDrive(0, 2);
    const kinds: string[] = [];
    for (let t = DT; d.parkedAt === null && t < VAN_TOW_SECONDS; t += DT) {
      const out = advanceDrive(d, t, false);
      d = out.drive;
      kinds.push(...out.events.map((e) => e.kind));
    }
    expect(kinds[0]).toBe('autoOn');
    expect(d.parkedAt).not.toBeNull();
    expect(d.towed).toBe(false);
    expect(d.bumps).toBe(0);
    expect(d.reds).toEqual([]);
    expect(inBay(d.pose)).toBe(true);
  });

  test('touching the controls takes the van back from the sat-nav', () => {
    const idle = advanceDrive(freshDrive(0, 2), VAN_AFK_SECONDS + 0.1, false).drive;
    expect(idle.auto).toBe(true);
    expect(steerDrive(idle, { steer: 0, gas: 0 }, 9).auto).toBe(true);
    expect(steerDrive(idle, { steer: 0, gas: 1 }, 9).auto).toBe(false);
  });

  test('a van that never gets there is towed into its bay', () => {
    const stuck: VanDrive = { ...freshDrive(0, 2), activeAt: 1e9 };
    const out = advanceDrive({ ...stuck, tickedAt: VAN_TOW_SECONDS }, VAN_TOW_SECONDS + DT, false);
    expect(out.events.map((e) => e.kind)).toEqual(['towed', 'parked']);
    expect(inBay(out.drive.pose)).toBe(true);
  });

  test('the autopilot brakes for a red light', () => {
    const x1 = CROSSINGS[0];
    const waiting = autoInput(pose(x1.x - 8, 520, EAST, 6), x1.firstRed + 1);
    expect(waiting.gas).toBeLessThan(0);
  });
});

// ---- the whole thing, through the room's reducer ----

function awayDay(players: number): GameState {
  const lobby = NAMES.slice(0, players).reduce((s, name, i) => addPlayer(s, `p${i + 1}`, name), createGame('1234', 7));
  const started = startDay(applyCommand({ ...lobby, introShown: true }, 'p1', { t: 'start' }), 2);
  const shuttle = stationById('shuttle') as { x: number; z: number };
  const atKerb = Object.keys(started.players).reduce((s, id) => patchPlayer(s, id, { x: shuttle.x, z: shuttle.z, stage: 'depart', clockedIn: true, hasSlip: true, movedAt: s.time }), started);
  return { ...atKerb, eventQueue: [], outbox: [] };
}

const press = (s: GameState, pid: string, act: string, target = ''): GameState => applyCommand(s, pid, { t: 'act', act: act as never, target });
const run = (s: GameState, seconds: number): GameState => {
  let state = s;
  for (let t = 0; t < seconds; t += DT) state = step(state, DT);
  return state;
};
const heard = (s: GameState, text: string, to?: string): boolean => s.outbox.some((o) => o.text.includes(text) && (to === undefined || o.to === to));
const snapOf = (s: GameState, pid: string) => buildSnapshots(s).get(pid);

/** p1 at the wheel, the rest aboard in order, already pulled away. */
function rolling(players: number): GameState {
  const boarded = NAMES.slice(1, players).reduce((s, _, i) => press(s, `p${i + 2}`, 'ride', 'shuttle'), press(awayDay(players), 'p1', 'drive', 'shuttle'));
  // With everyone aboard the van does not wait.
  return { ...run(boarded, 0.2), outbox: [] };
}

const putVan = (s: GameState, at: VanPose, extra: Partial<VanDrive> = {}): GameState => patchDrive(s, s.vans[0].trip, { pose: at, ...extra });

describe('the shuttle crew', () => {
  test('the first aboard drives, the second gets the front seat and the map, the rest mind the cargo', () => {
    const s = rolling(3);
    expect([snapOf(s, 'p1')?.you.van?.role, snapOf(s, 'p2')?.you.van?.role, snapOf(s, 'p3')?.you.van?.role]).toEqual(['driver', 'navigator', 'rider']);
    expect(getPrompts(s, s.players.p1).map((q) => q.act)).toEqual(['honk']);
    expect(getPrompts(s, s.players.p2).map((q) => q.act)).toEqual(['navcall', 'navcall', 'navcall', 'brace', 'nag']);
    expect(getPrompts(s, s.players.p3).map((q) => q.act)).toEqual(['brace', 'nag']);
  });

  test("the driver's input moves the van, and every rider is sent the very same van", () => {
    let s = rolling(3);
    for (let t = 0; t < 3; t += DT) s = step(applyCommand(s, 'p1', { t: 'drv', steer: 0, gas: 1 }), DT);
    const views = ['p1', 'p2', 'p3'].map((id) => snapOf(s, id)?.you.van);
    expect(views[0]?.x).toBeGreaterThan(START_POSE.x + 10);
    expect(views[0]?.speed).toBeGreaterThan(8);
    const shared = views.map((v) => v && { x: v.x, z: v.z, heading: v.heading, speed: v.speed, steer: v.steer, parked: v.parked, cargo: v.cargo });
    expect(shared[1]).toEqual(shared[0]);
    expect(shared[2]).toEqual(shared[0]);
  });

  test("a passenger cannot steer, and the driver's messages are validated", () => {
    const s = rolling(2);
    const tried = run(applyCommand(s, 'p2', { t: 'drv', steer: 0, gas: 1 }), 1);
    expect(tried.vans[0].drive?.pose.x).toBeCloseTo(START_POSE.x, 5);
    expect(parseClientMsg(JSON.stringify({ t: 'drv', steer: 9, gas: -9 }))).toEqual({ t: 'drv', steer: 1, gas: -1 });
    expect(parseClientMsg(JSON.stringify({ t: 'drv', steer: 'x', gas: 0 }))).toBeNull();
    expect(parseClientMsg(JSON.stringify({ t: 'bal', dir: 2 }))).toBeNull();
  });

  test('a right call at the junction pays the navigator; a wrong one is blamed on them', () => {
    const j1 = nodeById('j1');
    const called = press(putVan(rolling(2), pose(j1.x - 30, j1.z + 3, EAST, 8)), 'p2', 'navcall', 'R');
    expect(snapOf(called, 'p1')?.you.van?.call).toEqual({ node: 'j1', dir: 'R' });
    const before = called.players.p2.kpi;
    const turned = run(putVan(called, pose(j1.x - 3, j1.z + 13, 0, 6)), 0.5);
    expect(turned.players.p2.kpi).toBe(before + VAN_NAV_REWARD);

    const misled = press(putVan(rolling(2), pose(j1.x - 30, j1.z + 3, EAST, 8)), 'p2', 'navcall', 'S');
    const lost = run(putVan(misled, pose(j1.x + 13, j1.z + 3, EAST, 6)), 0.5);
    expect(heard(lost, '领航员 乙 指错了路')).toBe(true);
    expect(lost.players.p2.kpi).toBe(before);
  });

  test('a shove from the back seat catches sliding boxes, and an intact load pays whoever held it', () => {
    const sliding = putVan(rolling(3), pose(BAY.x, BAY.z + 12, Math.PI, 0), { cargo: { total: 2, slip: 0.8, dropped: 0, saves: {}, pushedAt: {} } });
    const braced = press(sliding, 'p3', 'brace');
    expect(braced.vans[0].drive?.cargo.slip).toBeLessThan(0.8);
    expect(braced.vans[0].drive?.cargo.saves).toEqual({ p3: 1 });
    const before = braced.players.p3.kpi;
    const parked = run(putVan(braced, pose(BAY.x, BAY.z, Math.PI, 0)), 1.2);
    expect(parked.players.p3.kpi).toBe(before + VAN_BRACE_REWARD);
  });

  test('honking and nagging are heard by the whole van, but not twice in a row', () => {
    const s = press(press(rolling(2), 'p1', 'honk'), 'p1', 'honk');
    expect(s.outbox.filter((o) => o.text.includes('按了喇叭'))).toHaveLength(2);
    expect(heard(press(rolling(2), 'p2', 'nag'), '在后排喊', 'p1')).toBe(true);
  });

  test('running a red light costs the driver KPI', () => {
    const x1 = CROSSINGS[0];
    const s0 = patchPlayer(rolling(2), 'p1', { kpi: 10 });
    let s = putVan(s0, pose(x1.x - 5, 523, EAST, 12), { startedAt: s0.time - x1.firstRed - 0.5 });
    for (let t = 0; t < 1.2; t += DT) s = step(applyCommand(s, 'p1', { t: 'drv', steer: 0, gas: 1 }), DT);
    expect(s.players.p1.kpi).toBe(10 - VAN_RED_FINE);
    expect(heard(s, '闯红灯')).toBe(true);
  });
});

describe('arriving', () => {
  const atBay = (players: number): GameState => run(putVan(rolling(players), pose(BAY.x, BAY.z, Math.PI, 0), { activeAt: 1e9 }), 1.2);

  test('parking opens the doors: riders are unbelted but still in the van, the driver is paid, the cargo is set down', () => {
    const s = atBay(2);
    expect(snapOf(s, 'p1')?.you.van?.parked).toBe(true);
    expect(s.players.p1).toMatchObject({ stage: 'van', seat: null });
    expect(snapOf(s, 'p2')?.you.seated).toBe(false);
    expect(s.players.p1.kpi).toBeGreaterThan(0);
    expect(s.crates.filter((c) => c.kind === 'unload')).toHaveLength(1);
    expect(getPrompts(s, s.players.p2).map((q) => q.act)).toEqual(['getout']);
  });

  test('nobody is teleported: you leave by walking to the sliding door (or pressing E), and land in the yard', () => {
    const s = atBay(2);
    const door = { x: (VAN_DOORSTEP.x0 + VAN_DOORSTEP.x1) / 2, z: (VAN_DOORSTEP.z0 + VAN_DOORSTEP.z1) / 2 };
    const walked = run(patchPlayer(s, 'p2', { ...door }), 0.1);
    expect(walked.players.p2.stage).toBe('work');
    expect(walked.players.p1.stage).toBe('van');
    expect(areaAt(walked.players.p2)).toBe('warehouse');
    expect(walked.players.p2.x).toBeLessThan(WAREHOUSE_YARD.x1);
    expect(walked.players.p2.tasks.length).toBeGreaterThan(0);
    expect(press(walked, 'p1', 'getout').players.p1.stage).toBe('work');
  });

  test('whoever never gets up is walked out in the end, and the empty van is gone', () => {
    const s = run(atBay(2), VAN_EXIT_SECONDS + 0.5);
    expect([s.players.p1.stage, s.players.p2.stage]).toEqual(['work', 'work']);
    expect(s.vans).toHaveLength(0);
  });
});

describe('losing the driver', () => {
  test('when the driver disconnects for good, the navigator slides over and can drive on', () => {
    let s = run(removePlayer(rolling(3), 'p1'), 0.2);
    expect(s.vans[0].driverId).toBe('p2');
    expect(s.players.p2.seat).toBe('van0');
    expect(heard(s, '接过了方向盘')).toBe(true);
    for (let t = 0; t < 2; t += DT) s = step(applyCommand(s, 'p2', { t: 'drv', steer: 0, gas: 1 }), DT);
    expect(s.vans[0].drive?.pose.x).toBeGreaterThan(START_POSE.x + 3);
  });

  test('a driver whose connection hangs stops steering at once, then the sat-nav finishes the trip', () => {
    let s = rolling(2);
    for (let t = 0; t < 1; t += DT) s = step(applyCommand(s, 'p1', { t: 'drv', steer: 1, gas: 1 }), DT);
    const frozen = run(s, VAN_AFK_SECONDS + 1);
    expect(frozen.vans[0].drive?.auto).toBe(true);
    expect(heard(frozen, '导航接管')).toBe(true);
    const done = run(frozen, VAN_TOW_SECONDS + VAN_EXIT_SECONDS);
    expect((Object.values(done.players) as Player[]).map((p) => p.stage)).toEqual(['work', 'work']);
  });

  test('a van everybody has left is taken off the road', () => {
    const s = run(removePlayer(removePlayer(rolling(2), 'p1'), 'p2'), 0.2);
    expect(s.vans).toHaveLength(0);
  });
});

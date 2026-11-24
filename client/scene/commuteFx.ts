import * as THREE from 'three';
import { LIFT_BOSS_EVERY, LIFT_RIDE_SECONDS } from '../../shared/constants.ts';
import { AVENUE, CROSSWALK, LIFT, liftAt, liftCarAt, signalAt } from '../../shared/hazards.ts';
import { LOBBY_BANK, OFFICE_BANK } from '../../shared/liftDoors.ts';
import { LIFT_CARS, LIFT_DOOR_XS, TOWER_DOOR, TOWER_FACADE_Z, TOWER_LOBBY } from '../../shared/world.ts';
import type { AreaId } from '../../shared/world.ts';
import { NPC_LOOKS, STAFF_LOOKS, makeCharacter } from './characters.ts';
import { box, cyl, glass, glow, group, shiny, textPlane, turn } from './kit.ts';
import { gateFx } from './gateFx.ts';
import type { GateWalker } from '../../shared/gates.ts';
import { RIDER_LOOK, liftBankFx, slidingDoor } from './liftCar.ts';
import { carLandings } from './liftLandings.ts';
import { CAR_DOOR } from './rooms/elevator.ts';
import type { VanView } from '../../shared/protocol.ts';
import { makeVanDrive } from './vanDrive.ts';

const DOOR_SPIN = 0.7;
const YELLOW_SECONDS = 2;
/** Below this the lift doors still hide what is behind them. */
const DOOR_AJAR = 0.01;
/** `?liftT=seconds` freezes the lift timetable at that moment (art preview with `?view=`). */
const LIFT_PREVIEW = ((raw: string | null): number | null => (raw !== null && Number.isFinite(Number(raw)) ? Number(raw) : null))(new URLSearchParams(location.search).get('liftT'));
const DIGITS = { bg: '#050505', fg: '#fb923c' };

export interface CommuteFx {
  readonly root: THREE.Group;
  /** `t` is the shared room clock; `van` is the shuttle you ride, as the server reports it (null when you are not on the road). */
  update(t: number, place: AreaId, van: VanView | null, walkers?: readonly GateWalker[]): void;
  /** How far the shuttle is leaning in its corner, for the camera. */
  vanLean(): number;
}

/** A floor indicator: one plane whose face is swapped between pre-drawn numbers. */
function indicator(w: number, h: number): { mesh: THREE.Mesh; show(floor: number): void } {
  const faces = Array.from({ length: LIFT.floors }, (_, i) => textPlane(`${i + 1}`, w, h, DIGITS).material);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), faces[0]);
  return { mesh, show: (floor) => void (mesh.material = faces[Math.max(1, Math.min(LIFT.floors, floor)) - 1]) };
}

/** Avenue lights and the revolving door. */
function plazaFx(): { root: THREE.Group; update(t: number): void } {
  const doorX = (TOWER_DOOR.from + TOWER_DOOR.to) / 2;
  const wings = group(doorX, 0, TOWER_FACADE_Z, cyl(0.06, 0.06, 2.54, shiny('#94a3b8'), 0, 1.27, 0, 10), ...[0, 1, 2, 3].map((i) => turn(group(0, 0, 0, box(1.4, 2.4, 0.03, glass('#e0f2fe', 0.4), 0.74, 1.25, 0), box(0.04, 2.5, 0.05, shiny('#94a3b8'), 1.44, 1.25, 0)), (i * Math.PI) / 2)));
  const face = (text: string, fg: string, x: number, z: number, ry: number): THREE.Mesh => {
    const m = turn(textPlane(text, 0.38, 0.42, { bg: '#0a0a0a', fg }), ry);
    m.position.set(x, 2.75, z + Math.cos(ry) * 0.155);
    return m;
  };
  const poles = [{ x: CROSSWALK.x0 - 0.5, z: AVENUE.z0 - 0.6 }, { x: CROSSWALK.x1 + 0.5, z: AVENUE.z1 + 0.6 }];
  const walk = poles.flatMap((p) => [0, Math.PI].map((ry) => face('WALK', '#f8fafc', p.x, p.z, ry)));
  const stop = poles.flatMap((p) => [0, Math.PI].map((ry) => face('DONT\nWALK', '#f97316', p.x, p.z, ry)));
  const lamp = (color: string, y: number, z: number): THREE.Mesh => turn(cyl(0.12, 0.12, 0.03, new THREE.MeshBasicMaterial({ color }), CROSSWALK.x0 - 1.6 - 0.18, 5.55 + y, AVENUE.z1 + 0.8 + z, 14), 0, 0, Math.PI / 2);
  const heads = [-2.4, -5.4, -8].map((z) => ({ red: lamp('#ef4444', 0.34, z), amber: lamp('#facc15', 0, z), green: lamp('#22c55e', -0.34, z) }));
  const lit = (mesh: THREE.Mesh, on: boolean, color: string): void => void (mesh.material as THREE.MeshBasicMaterial).color.set(on ? color : '#1c1c1e');
  return {
    root: group(0, 0, 0, wings, ...walk, ...stop, ...heads.flatMap((h) => [h.red, h.amber, h.green])),
    update(t) {
      wings.rotation.y = -t * DOOR_SPIN;
      const light = signalAt(t);
      for (const m of walk) m.visible = light.walk;
      for (const m of stop) m.visible = !light.walk;
      for (const h of heads) {
        lit(h.red, light.walk, '#ef4444');
        lit(h.amber, !light.walk && light.left <= YELLOW_SECONDS, '#facc15');
        lit(h.green, !light.walk && light.left > YELLOW_SECONDS, '#22c55e');
      }
    },
  };
}

const bossAboard = (cycle: number): boolean => cycle % LIFT_BOSS_EVERY === LIFT_BOSS_EVERY - 1;
const BRASS = '#b8902f';
const RIDE_SAMPLES = 200;

/** Floors a car stops at on the way, read off the timetable itself. */
function stopFloors(down: boolean): number[] {
  const start = LIFT.open - (down ? LIFT.period / 2 : 0);
  const ride = Array.from({ length: RIDE_SAMPLES }, (_, i) => liftCarAt(start + (i / RIDE_SAMPLES) * LIFT_RIDE_SECONDS, LIFT_RIDE_SECONDS, down));
  return [...new Set(ride.filter((state) => state.crowd).map((state) => state.floor))];
}

/** Chevron inlays on the 12th floor's brass doors. */
function chevrons(leaf: THREE.Mesh): void {
  const marks = [0.5, 0.95, 1.4, 1.85].flatMap((y) => [-1, 1].map((s) => turn(box(0.3, 0.02, 0.006, shiny('#7a5f1e'), s * 0.12, y - OFFICE_BANK.height / 2, -0.018), 0, 0, s * 0.5)));
  leaf.add(...marks);
}

/** The 12th-floor lifts: brass doors that open, one car at a time, for the ride back down. */
function officeFx(): { root: THREE.Group; update(t: number): void } {
  const bank = liftBankFx(OFFICE_BANK, '12', shiny(BRASS), chevrons);
  return {
    root: bank.root,
    update(t) {
      const lift = liftAt(t, true);
      bank.update(lift.doorsOpen ? lift.cycle % OFFICE_BANK.xs.length : -1, false);
    },
  };
}

/** The ground-floor lift bank: doors that open in turn and indicators that crawl down floor by floor. */
function bankFx(): { root: THREE.Group; update(t: number): void } {
  const z = TOWER_LOBBY.z1 - 0.11;
  const bank = liftBankFx(LOBBY_BANK, '1');
  const signs = LIFT_DOOR_XS.map((x) => {
    const sign = indicator(0.6, 0.24);
    sign.mesh.rotation.y = Math.PI;
    sign.mesh.position.set(x, 2.46, z - 0.08);
    return sign;
  });
  return {
    root: group(0, 0, 0, bank.root, ...signs.map((s) => s.mesh)),
    update(t) {
      const lift = liftAt(t);
      bank.update(lift.doorsOpen ? lift.door : -1, bossAboard(lift.cycle));
      signs.forEach((sign, i) => {
        // Cars that are not next in line are further up the building.
        const turnsAway = (i - lift.door + LIFT.doors) % LIFT.doors;
        const wait = lift.opensIn + turnsAway * LIFT.period;
        sign.show(1 + Math.min(LIFT.floors - 1, Math.ceil(wait / LIFT.floorSeconds)));
      });
    },
  };
}

/** Inside the two lift cars: doors, the floor counter, the crowd outside, and the director when he cuts in. */
function carsFx(): { root: THREE.Group; update(t: number): void } {
  const cars = LIFT_CARS.map((c, i) => {
    const cx = (c.x0 + c.x1) / 2;
    const door = slidingDoor(cx, c.z0 + 0.04, CAR_DOOR.width, CAR_DOOR.height);
    const sign = indicator(0.56, 0.22);
    sign.mesh.position.set(cx, CAR_DOOR.height + 0.25, c.z0 + 0.102);
    const crowd = group(0, 0, 0, ...[-0.78, -0.26, 0.26, 0.78].map((o, k) => makeCharacter(STAFF_LOOKS[(k + i * 2) % STAFF_LOOKS.length], '', cx + o, c.z0 - 0.5 - (k % 2) * 0.35, 0).root));
    const down = i === 1;
    const landings = carLandings(cx, c.z0, LIFT.floors, stopFloors(down));
    const regular = makeCharacter(RIDER_LOOK, '', c.x0 + 0.55, c.z1 - 0.45, Math.PI).root;
    return { door, sign, crowd, down, landings, regular, landing: 1 };
  });
  const up = LIFT_CARS[0];
  const vips = group(0, 0, 0, makeCharacter(NPC_LOOKS.boss, '', up.x0 + 0.55, up.z1 - 0.45, Math.PI).root, makeCharacter(STAFF_LOOKS[2], '', up.x1 - 0.55, up.z1 - 0.45, Math.PI).root);
  return {
    root: group(0, 0, 0, vips, ...cars.flatMap((c) => [...c.door.leaves, c.sign.mesh, c.crowd, c.landings.root, c.regular])),
    update(t) {
      // The car serving cycle c is in use from the moment its doors open until the next car's do.
      vips.visible = bossAboard(Math.floor((t - LIFT.arrive) / LIFT.period));
      for (const car of cars) {
        const state = liftCarAt(t, LIFT_RIDE_SECONDS, car.down);
        const ajar = car.door.set(state.doorsOpen ? 1 : 0) > DOOR_AJAR;
        car.sign.show(state.floor);
        car.crowd.visible = state.crowd;
        // Whatever floor the car has stopped at stays outside until the doors have shut on it.
        if (state.doorsOpen) car.landing = state.floor;
        car.landings.show(car.landing, ajar);
        car.regular.visible = car.down || !vips.visible;
      }
    },
  };
}

/** Everything on the way to work that moves on the room clock: lights, doors, lift counters, the view from the van. */
export function makeCommuteFx(): CommuteFx {
  const plaza = plazaFx();
  const bank = bankFx();
  const cars = carsFx();
  const shuttle = makeVanDrive();
  const office = officeFx();
  const gates = gateFx();
  const plazaRoot = group(0, 0, 0, plaza.root, bank.root, gates.root);
  return {
    root: group(0, 0, 0, plazaRoot, cars.root, shuttle.root, office.root),
    vanLean: () => shuttle.lean(),
    update(t, place, van, walkers = []) {
      plazaRoot.visible = place === 'plaza';
      cars.root.visible = place === 'lift';
      shuttle.root.visible = place === 'van';
      office.root.visible = place === 'office';
      const liftClock = LIFT_PREVIEW ?? t;
      if (office.root.visible) office.update(liftClock);
      if (plazaRoot.visible) {
        plaza.update(t);
        bank.update(liftClock);
        gates.update(t, walkers);
      }
      if (cars.root.visible) cars.update(liftClock);
      if (shuttle.root.visible) shuttle.update(t, van);
    },
  };
}

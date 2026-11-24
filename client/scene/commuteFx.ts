import * as THREE from 'three';
import { AVENUE, CROSSWALK, LIFT, liftBossAboard, liftCarAt, signalAt } from '../../shared/hazards.ts';
import type { LiftCarState } from '../../shared/hazards.ts';
import { LOBBY_BANK, OFFICE_BANK } from '../../shared/liftDoors.ts';
import type { LiftBank, LiftSpot } from '../../shared/liftDoors.ts';
import { LIFT_CARS, TOWER_DOOR, TOWER_FACADE_Z, carDoorX } from '../../shared/world.ts';
import type { AreaId } from '../../shared/world.ts';
import { NPC_LOOKS, STAFF_LOOKS, makeCharacter } from './characters.ts';
import { box, cyl, glass, glow, group, shiny, textPlane, turn } from './kit.ts';
import { gateFx } from './gateFx.ts';
import type { GateWalker } from '../../shared/gates.ts';
import { RIDER_LOOK, floorIndicator, liftBankFx, slidingDoor } from './liftCar.ts';
import { carLandings } from './liftLandings.ts';
import { CAR_DOOR } from './rooms/elevator.ts';
import type { VanView } from '../../shared/protocol.ts';
import type { VanInput } from '../../shared/vanPhysics.ts';
import { makeVanDrive } from './vanDrive.ts';

const DOOR_SPIN = 0.7;
const YELLOW_SECONDS = 2;
/** Below this the lift doors still hide what is behind them. */
const DOOR_AJAR = 0.01;
/** `?liftT=seconds` freezes the lift timetable at that moment (art preview with `?view=`). */
const LIFT_PREVIEW = ((raw: string | null): number | null => (raw !== null && Number.isFinite(Number(raw)) ? Number(raw) : null))(new URLSearchParams(location.search).get('liftT'));

/** `?liftSpot=car,floor` stands you on a landing (floor 0: in the car) for art preview. */
const SPOT_PREVIEW = ((raw: string | null): LiftSpot | null => {
  const [car, floor] = (raw ?? '').split(',').map(Number);
  return raw !== null && Number.isInteger(car) && Number.isInteger(floor) ? { car, floor } : null;
})(new URLSearchParams(location.search).get('liftSpot'));

export interface CommuteFx {
  readonly root: THREE.Group;
  /** `t` is the shared room clock; `van` is the shuttle you ride, as the server reports it (null when you are not on the road). */
  update(t: number, place: AreaId, van: VanView | null, walkers?: readonly GateWalker[], wheel?: VanInput | null): void;
  /** Low quality drops the dressing of the street the shuttle drives down. */
  setDetail(on: boolean): void;
  /** Where you are in the lift area (null elsewhere), so the right floor is drawn outside your car. */
  setLift(spot: LiftSpot | null): void;
  /** How far the shuttle is leaning in its corner, for the camera. */
  vanLean(): number;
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

const WALL_FACE = 0.11;
const carStates = (t: number): LiftCarState[] => LIFT_CARS.map((_, car) => liftCarAt(t, car));

/** One floor's lift bank (lobby or 12th floor): the doors, their indicators and the cars seen through them. */
function bankFx(bank: LiftBank, floor: number): { root: THREE.Group; update(t: number): void } {
  const fx = liftBankFx(bank, bank.z - WALL_FACE, `${floor}`);
  return { root: fx.root, update: (t) => fx.update(carStates(t), floor, liftBossAboard) };
}

/** Inside the lift cars: doors, the floor counter, whoever else is riding, and whichever landing is outside. */
function carsFx(): { root: THREE.Group; update(t: number, me: LiftSpot | null): void } {
  const cars = LIFT_CARS.map((c, i) => {
    const cx = carDoorX(i);
    const door = slidingDoor(cx, c.z0 + 0.04, CAR_DOOR.width, CAR_DOOR.height);
    const sign = floorIndicator(0.56, 0.22);
    sign.mesh.position.set(cx, CAR_DOOR.height + 0.25, c.z0 + 0.102);
    const crowd = group(0, 0, 0, ...[-0.78, -0.26, 0.26, 0.78].map((o, k) => makeCharacter(STAFF_LOOKS[(k + i * 2) % STAFF_LOOKS.length], '', cx + o, c.z0 - 0.5 - (k % 2) * 0.35, 0).root));
    const regular = makeCharacter(RIDER_LOOK, '', c.x0 + 0.55, c.z1 - 0.45, Math.PI).root;
    const vips = group(0, 0, 0, makeCharacter(NPC_LOOKS.boss, '', c.x0 + 0.55, c.z1 - 0.45, Math.PI).root, makeCharacter(STAFF_LOOKS[2], '', c.x1 - 0.55, c.z1 - 0.45, Math.PI).root);
    return { index: i, door, sign, crowd, landings: carLandings(i), regular, vips, landing: LIFT.ground as number };
  });
  return {
    root: group(0, 0, 0, ...cars.flatMap((c) => [...c.door.leaves, c.sign.mesh, c.crowd, c.landings.root, c.regular, c.vips])),
    update(t, me) {
      const states = carStates(t);
      for (const car of cars) {
        const state = states[car.index];
        // Standing on a landing, that floor is all there is: the doors only open when the car stops at it.
        const mine = me && me.car === car.index && me.floor > 0 ? me.floor : 0;
        const isOpen = state.doorsOpen && (mine === 0 || LIFT.route[state.stop] === mine);
        const ajar = car.door.set(isOpen ? 1 : 0) > DOOR_AJAR;
        car.sign.show(state.floor);
        car.crowd.visible = state.crowd && mine === 0;
        // Whatever floor the car has stopped at stays outside until the doors have shut on it.
        if (state.doorsOpen) car.landing = LIFT.route[state.stop];
        car.landings.show(mine || car.landing, ajar || mine > 0, states, liftBossAboard);
        car.vips.visible = liftBossAboard(state);
        car.regular.visible = !car.vips.visible;
      }
    },
  };
}

/** Everything on the way to work that moves on the room clock: lights, doors, lift counters, the view from the van. */
export function makeCommuteFx(): CommuteFx {
  const plaza = plazaFx();
  const bank = bankFx(LOBBY_BANK, LIFT.ground);
  const cars = carsFx();
  const shuttle = makeVanDrive();
  const office = bankFx(OFFICE_BANK, LIFT.office);
  const gates = gateFx();
  const plazaRoot = group(0, 0, 0, plaza.root, bank.root, gates.root);
  let lift: LiftSpot | null = null;
  return {
    root: group(0, 0, 0, plazaRoot, cars.root, shuttle.root, office.root),
    vanLean: () => shuttle.lean(),
    setDetail: (on) => shuttle.setDetail(on),
    setLift(spot) {
      lift = spot ?? SPOT_PREVIEW;
    },
    update(t, place, van, walkers = [], wheel = null) {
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
      if (cars.root.visible) cars.update(liftClock, lift);
      if (shuttle.root.visible) shuttle.update(t, van, wheel);
    },
  };
}

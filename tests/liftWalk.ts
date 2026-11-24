import { LIFT, liftCallAt, liftCarAt } from '../shared/hazards.ts';
import { carDoorX, carSillZ, stationById } from '../shared/world.ts';
import { patchPlayer } from '../server/sim/state.ts';
import type { GameState } from '../server/sim/state.ts';
import { applyCommand, step } from '../server/sim/step.ts';

/** Helpers that take an intern through the lifts the way a player does: press at the call station, then walk out on foot. */
const DT = 0.05;
const STEP_OUT = 0.6;
const MAX_TICKS = 4000;

const place = (s: GameState, pid: string, x: number, z: number): GameState => patchPlayer(s, pid, { x, z, movedAt: s.time });

/** Stand at the call station and keep pressing until a car with room takes you. */
export function boardLift(s0: GameState, pid: string, floor: number = LIFT.ground): GameState {
  let s = s0;
  for (let i = 0; i < MAX_TICKS && s.players[pid].stage !== 'lift'; i++) {
    const target = floor === LIFT.ground ? `lift${liftCallAt(s.time, floor).car}` : 'lift12';
    const st = stationById(target);
    if (!st) throw new Error(`no station ${target}`);
    s = step(applyCommand(place(s, pid, st.x, st.z), pid, { t: 'act', act: 'lift', target }), DT);
  }
  return s;
}

/** Stay put until the car you are in (or wait for) stands open at `floor`, with time left to walk. */
export function rideUntilOpenAt(s0: GameState, pid: string, floor: number): GameState {
  let s = s0;
  for (let i = 0; i < MAX_TICKS; i++) {
    const car = liftCarAt(s.time, s.players[pid].liftCar);
    if (car.doorsOpen && LIFT.route[car.stop] === floor && car.closesIn > 1) return s;
    s = step(s, DT);
  }
  throw new Error(`the lift never opened at floor ${floor}`);
}

/** One stride across the sill of your car, in either direction. */
export function crossSill(s: GameState, pid: string, outwards: boolean): GameState {
  const car = s.players[pid].liftCar;
  return step(place(s, pid, carDoorX(car), carSillZ(car) + (outwards ? -STEP_OUT : STEP_OUT)), DT);
}

/** Board on `from`, ride to `to` and walk out there. */
export function takeLift(s: GameState, pid: string, from: number, to: number): GameState {
  return crossSill(rideUntilOpenAt(boardLift(s, pid, from), pid, to), pid, true);
}

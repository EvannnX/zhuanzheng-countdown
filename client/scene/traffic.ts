import * as THREE from 'three';
import { LANES, vehiclesAt } from '../../shared/hazards.ts';
import type { Lane } from '../../shared/hazards.ts';
import { makeForklift } from './forklift.ts';
import type { AreaId } from '../../shared/world.ts';
import { group, pick } from './kit.ts';
import { makeMetro } from './metro.ts';
import type { PlatformView } from './stationSigns.ts';
import { CAB_YELLOW, makeBus, makeCar } from './vehicles.ts';

const CAR_COLORS = [CAB_YELLOW, CAB_YELLOW, '#111827', CAB_YELLOW, '#f8fafc', CAB_YELLOW, '#94a3b8'];

/** All vehicle models face +x. */
function model(lane: Lane, k: number): THREE.Group {
  const seed = k * 3 + lane.z;
  const body = lane.kind === 'bus' ? makeBus() : lane.kind === 'forklift' ? makeForklift(k + Math.floor(lane.z)) : makeCar(pick(CAR_COLORS, seed), seed);
  // Set all three angles: a clone of a model that was turned round comes back as (π, 0, π), not (0, π, 0).
  body.rotation.set(0, lane.dir === 1 ? 0 : Math.PI, 0);
  return body;
}

export interface Traffic {
  readonly root: THREE.Group;
  /** Move everything in `place` to where it is at room time `t`; traffic elsewhere is hidden. */
  update(t: number, place: AreaId, platform: PlatformView): void;
}

export function makeTraffic(): Traffic {
  const fleets = LANES.map((lane) => ({ lane, bodies: Array.from({ length: lane.count }, (_, k) => model(lane, k)) }));
  for (const fleet of fleets) for (const body of fleet.bodies) body.position.z = fleet.lane.z;
  const metro = makeMetro();
  return {
    root: group(0, 0, 0, ...fleets.flatMap((f) => f.bodies), metro.root),
    update(t, place, platform) {
      // Traffic only exists where you are: other places share coordinates with tunnels and must stay empty.
      metro.root.visible = place === 'subway';
      for (const { lane, bodies } of fleets) {
        const here = lane.area === place;
        for (const body of bodies) body.visible = here;
        if (!here) continue;
        vehiclesAt(lane, t).forEach((x, k) => {
          bodies[k].position.x = x;
        });
      }
      if (metro.root.visible) metro.update(t, platform);
    },
  };
}

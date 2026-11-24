import type * as THREE from 'three';
import { CARRY_LINK } from '../shared/constants.ts';
import type { Command, Snapshot } from '../shared/protocol.ts';
import type { VanInput } from '../shared/vanPhysics.ts';
import { makeCrates } from './scene/crates.ts';
import { createCarryGuide } from './ui/carryGuide.ts';
import { byId } from './ui/dom.ts';
import { createDriveHud } from './ui/driveHud.ts';

/**
 * Client side of the away day's two hands-on jobs: driving the shuttle and
 * carrying a crate together. It turns held keys into the driver's wheel and
 * pedals, keeps a carrier within reach of their partner, and keeps the HUDs
 * and the crates in step with the server.
 */
const SEND_INTERVAL = 1 / 30;

export interface AwayKeys {
  /** -1..1 on each axis from WASD / arrow keys. */
  axes(): { forward: number; right: number };
}

export interface Standing {
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
}

export interface AwayDay {
  readonly root: THREE.Group;
  sync(snap: Snapshot): void;
  update(dt: number, snap: Snapshot | null, keys: AwayKeys, send: (cmd: Command) => void, time: number, self: Standing): void;
  /** The driver's wheel and pedals this frame; null for everybody who is not driving right now. */
  wheel(snap: Snapshot | null, keys: AwayKeys): VanInput | null;
  /** Carrying: the crate ties you to your partner. Where a step to `to` actually ends up. */
  tether(snap: Snapshot, to: { x: number; z: number }): { x: number; z: number };
}

export function createAwayDay(): AwayDay {
  const hud = byId('hud');
  const driveHud = createDriveHud(hud);
  const guide = createCarryGuide(hud);
  const crates = makeCrates();
  let driveClock = 0;

  const wheel = (snap: Snapshot | null, keys: AwayKeys): VanInput | null => {
    const van = snap?.phase === 'day' ? snap.you.van : null;
    if (!van || van.role !== 'driver' || van.parked) return null;
    const { forward, right } = keys.axes();
    return { steer: right, gas: forward };
  };

  return {
    root: crates.root,
    sync: (snap) => crates.sync(snap),
    wheel,
    tether(snap, to) {
      const carry = snap.you.carry;
      const partnerId = carry?.holders.find((id) => id !== null && id !== snap.you.id);
      const partner = partnerId ? snap.players.find((p) => p.id === partnerId) : undefined;
      if (!partner) return to;
      const gap = Math.hypot(to.x - partner.x, to.z - partner.z);
      if (gap <= CARRY_LINK) return to;
      // At the end of the link you can still swing round your partner, just not get further away.
      const k = CARRY_LINK / gap;
      return { x: partner.x + (to.x - partner.x) * k, z: partner.z + (to.z - partner.z) * k };
    },
    update(dt, snap, keys, send, time, self) {
      const playing = snap?.phase === 'day' ? snap : null;
      const { forward, right } = keys.axes();
      driveHud.update(playing?.you.van ?? null, time);
      guide.update(playing, forward !== 0 || right !== 0);
      crates.root.visible = playing !== null;
      crates.update(dt, time, self);
      const input = wheel(playing, keys);
      driveClock -= dt;
      if (!input || driveClock > 0) return;
      driveClock = SEND_INTERVAL;
      send({ t: 'drv', ...input });
    },
  };
}

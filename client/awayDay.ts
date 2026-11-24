import type * as THREE from 'three';
import type { Command, Snapshot } from '../shared/protocol.ts';
import { makeCrates } from './scene/crates.ts';
import { createBalanceHud } from './ui/balance.ts';
import { byId } from './ui/dom.ts';
import { createDriveHud } from './ui/driveHud.ts';

/**
 * Client side of the away day's two hands-on jobs: driving the shuttle and
 * carrying a crate together. It turns held keys into the driver's wheel and
 * pedals and the carrier's balance pushes, and keeps their HUDs and the crates
 * in step with the server.
 */
const SEND_INTERVAL = 1 / 15;
const RESEND_INTERVAL = 0.5;

export interface AwayKeys {
  /** -1..1 on each axis from WASD / arrow keys. */
  axes(): { forward: number; right: number };
  isDown(code: string): boolean;
}

export interface AwayDay {
  readonly root: THREE.Group;
  sync(snap: Snapshot): void;
  update(dt: number, snap: Snapshot | null, keys: AwayKeys, send: (cmd: Command) => void, time: number, self: { x: number; z: number }): void;
}

export function createAwayDay(): AwayDay {
  const hud = byId('hud');
  const driveHud = createDriveHud(hud);
  const balanceHud = createBalanceHud(hud);
  const crates = makeCrates();
  let driveClock = 0;
  let balanceClock = 0;
  let lastPush: -1 | 0 | 1 = 0;

  function drive(dt: number, snap: Snapshot, keys: AwayKeys, send: (cmd: Command) => void): void {
    const van = snap.you.van;
    if (!van || van.role !== 'driver' || van.parked) return;
    driveClock -= dt;
    if (driveClock > 0) return;
    driveClock = SEND_INTERVAL;
    const { forward, right } = keys.axes();
    send({ t: 'drv', steer: right, gas: forward });
  }

  function balance(dt: number, snap: Snapshot, keys: AwayKeys, send: (cmd: Command) => void): void {
    if (!snap.you.carry) {
      lastPush = 0;
      return;
    }
    const push = (Number(keys.isDown('KeyE')) - Number(keys.isDown('KeyQ'))) as -1 | 0 | 1;
    balanceClock -= dt;
    // Sent on every change, and again now and then in case one got lost.
    if (push === lastPush && balanceClock > 0) return;
    lastPush = push;
    balanceClock = RESEND_INTERVAL;
    send({ t: 'bal', dir: push });
  }

  return {
    root: crates.root,
    sync: (snap) => crates.sync(snap),
    update(dt, snap, keys, send, time, self) {
      const playing = snap?.phase === 'day' ? snap : null;
      driveHud.update(playing?.you.van ?? null, time);
      balanceHud.update(playing?.you.carry ?? null, playing?.you.id ?? '');
      crates.root.visible = playing !== null;
      crates.update(dt, playing ? self : null);
      if (!playing) return;
      drive(dt, playing, keys, send);
      balance(dt, playing, keys, send);
    },
  };
}

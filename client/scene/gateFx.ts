import * as THREE from 'three';
import { GATE, GATE_LANE_XS, closedLanes, laneDenied, laneOpener } from '../../shared/gates.ts';
import type { GateWalker } from '../../shared/gates.ts';
import type { Rect, Vec } from '../../shared/geometry.ts';
import type { Snapshot } from '../../shared/protocol.ts';
import { LOBBY_GATE_Z } from '../../shared/world.ts';
import { box, glass, group, shiny, textPlane, turn } from './kit.ts';

const WING = { length: 0.6, height: 0.78, y: 0.62, thickness: 0.03 } as const;
const OPEN_ANGLE = 1.45;
const SWING_RATE = 9;
const SHAKE = { angle: 0.11, hertz: 34, blinkHertz: 9 } as const;
const LIGHT = { idle: '#b45309', open: '#22c55e', denied: '#ef4444', off: '#3f0d0d' } as const;
const SIGN_SIZE = 0.2;
/** Length of a pedestal along the walking direction (matches the `badgeGate` prop). */
const PEDESTAL_DEPTH = 1.3;
const MAX_STEP = 0.1;
/** `?gate=pass|deny` (with `?view=`) plays the turnstile without a game: a ghost walks lane 2, or its card is refused. */
const DEMO = { lane: 1, loop: 6, span: 5, denyEvery: 2 } as const;

/** Everyone the turnstiles react to; your own position is the one on screen, not the server's echo of it. */
export function gateWalkers(snap: Snapshot | null, self: Vec): GateWalker[] {
  if (!snap) return [];
  return snap.players.filter((p) => !p.fired).map((p) => ({ x: p.id === snap.you.id ? self.x : p.x, z: p.id === snap.you.id ? self.z : p.z, badged: p.badged, deniedAt: p.badgeDeniedAt }));
}

/** The shut flaps you cannot walk through yet (empty once you have swiped, or when the gates are not your business). */
export function gateBars(snap: Snapshot | null, self: Vec): Rect[] {
  const me = snap?.players.find((p) => p.id === snap.you.id);
  if (!snap || !me || snap.you.stage !== 'lobby' || me.badged || me.fired) return [];
  return closedLanes(gateWalkers(snap, self));
}

function demoWalkers(t: number): GateWalker[] {
  const mode = new URLSearchParams(location.search).get('gate');
  const x = GATE_LANE_XS[DEMO.lane];
  if (mode === 'pass') return [{ x, z: LOBBY_GATE_Z - DEMO.span / 2 + ((t % DEMO.loop) / DEMO.loop) * DEMO.span, badged: true, deniedAt: 0 }];
  if (mode === 'deny') return [{ x, z: LOBBY_GATE_Z - 0.9, badged: false, deniedAt: Math.max(0.001, Math.floor(t / DEMO.denyEvery) * DEMO.denyEvery) }];
  return [];
}

/** One glass wing hinged on a pedestal face; `side` -1 hangs on the west pedestal, +1 on the east. */
function wing(laneX: number, side: number): THREE.Group {
  const pane = box(WING.length, WING.height, WING.thickness, glass('#9bd4ee', 0.55), (-side * WING.length) / 2, 0, 0);
  const rim = box(WING.length, 0.035, WING.thickness + 0.012, shiny('#c5cad0'), (-side * WING.length) / 2, WING.height / 2, 0);
  const post = box(0.05, WING.height + 0.06, 0.06, shiny('#8d949c'), 0, 0, 0);
  return group(laneX + side * GATE.laneHalf, WING.y, LOBBY_GATE_Z, pane, rim, post);
}

interface Lane {
  readonly wings: readonly THREE.Group[];
  readonly light: THREE.MeshBasicMaterial;
  readonly go: readonly THREE.Mesh[];
  readonly stop: readonly THREE.Mesh[];
  readonly parts: readonly THREE.Object3D[];
}

function lane(x: number): Lane {
  const light = new THREE.MeshBasicMaterial({ color: LIGHT.idle });
  const wings = [wing(x, -1), wing(x, 1)];
  const strips = [-1, 1].map((side) => box(0.012, 0.05, PEDESTAL_DEPTH - 0.24, light, x + side * (GATE.laneHalf - 0.004), 0.93, LOBBY_GATE_Z));
  // A little arrow / cross screen on each end of the right-hand pedestal, one for each direction of travel.
  const sign = (text: string, fg: string, end: number): THREE.Mesh => {
    const m = turn(textPlane(text, SIGN_SIZE, SIGN_SIZE, { bg: '#050505', fg }), end < 0 ? Math.PI : 0);
    m.position.set(x - GATE.laneHalf - 0.15, 0.78, LOBBY_GATE_Z + end * (PEDESTAL_DEPTH / 2 + 0.004));
    return m;
  };
  const go = [-1, 1].map((end) => sign('↑', LIGHT.open, end));
  const stop = [-1, 1].map((end) => sign('✕', LIGHT.denied, end));
  return { wings, light, go, stop, parts: [...wings, ...strips, ...go, ...stop] };
}

/** The turnstile flaps: shut by default, a red buzz for a refused card, green and swinging open for whoever got through. */
export function gateFx(): { root: THREE.Group; update(t: number, walkers: readonly GateWalker[]): void } {
  const lanes = GATE_LANE_XS.map(lane);
  // Per lane: how far open (0..1) and which way the wings swing (+1 into the building).
  const swing = lanes.map(() => ({ open: 0, dir: 1 }));
  let last = 0;
  return {
    root: group(0, 0, 0, ...lanes.flatMap((l) => l.parts)),
    update(t, live) {
      const dt = Math.min(MAX_STEP, Math.max(0, t - last));
      last = t;
      const walkers = live.length > 0 ? live : demoWalkers(t);
      lanes.forEach((l, i) => {
        const opener = laneOpener(i, walkers);
        const denied = !opener && laneDenied(i, walkers, t);
        const state = swing[i];
        // Wings swing away from whoever walks up to them; the direction is only chosen while they are shut.
        if (opener && state.open < 0.05) state.dir = opener.z <= LOBBY_GATE_Z ? 1 : -1;
        state.open += ((opener ? 1 : 0) - state.open) * Math.min(1, dt * SWING_RATE);
        const shake = denied ? Math.sin(t * SHAKE.hertz) * SHAKE.angle : 0;
        const angle = state.open * OPEN_ANGLE * state.dir + shake;
        l.wings[0].rotation.y = -angle;
        l.wings[1].rotation.y = angle;
        const blinkOn = Math.sin(t * SHAKE.blinkHertz * Math.PI * 2) > 0;
        l.light.color.set(opener ? LIGHT.open : denied ? (blinkOn ? LIGHT.denied : LIGHT.off) : LIGHT.idle);
        for (const m of l.go) m.visible = opener !== undefined;
        for (const m of l.stop) m.visible = !opener && (!denied || blinkOn);
      });
    },
  };
}

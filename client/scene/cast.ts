import * as THREE from 'three';
import type { PlayerStatus } from '../../shared/protocol.ts';
import type { ItemKind } from '../../shared/tasks.ts';
import { tr } from '../i18n.ts';
import { NPC_LOOKS, PLAYER_LOOKS, makeCharacter } from './characters.ts';
import type { Character, Look } from './characters.ts';

export type Spot = readonly [x: number, z: number];

/** Where one actor stands or walks during a cutscene shot. */
export interface Cue {
  readonly who: ActorId;
  readonly from: Spot;
  /** Walk here over the shot; omitted for an actor who stays put. */
  readonly to?: Spot;
  /** Facing when standing still (0 looks towards +z). Walkers face where they go. */
  readonly yaw?: number;
  /** Fraction of the shot that passes before the actor sets off. */
  readonly wait?: number;
  readonly status?: PlayerStatus;
  readonly carrying?: ItemKind;
  readonly pajamas?: boolean;
  /** Play a real player: their look (index into the intern looks) and the name on their tag, shown as typed. */
  readonly look?: number;
  readonly name?: string;
}

const INTERN_IDS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
export type ActorId = (typeof INTERN_IDS)[number] | 'boss' | 'hr';

const ROLES: Record<ActorId, { look: Look; name: string; intern: boolean }> = {
  ...(Object.fromEntries(INTERN_IDS.map((id, i) => [id, { look: PLAYER_LOOKS[i % PLAYER_LOOKS.length], name: '实习生', intern: true }])) as Record<(typeof INTERN_IDS)[number], { look: Look; name: string; intern: boolean }>),
  boss: { look: NPC_LOOKS.boss, name: '王总监', intern: false },
  hr: { look: NPC_LOOKS.hr, name: 'HR', intern: false },
};

export interface Cast {
  readonly root: THREE.Group;
  /** Pose the actors for a shot at progress `t` (0..1); `null` clears the stage. */
  direct(cues: readonly Cue[] | null, t: number, dt: number): void;
}

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Scripted extras for cutscenes: they exist only on this client and only while a film plays. */
export function makeCast(): Cast {
  const root = new THREE.Group();
  root.visible = false;
  const actors = new Map<ActorId, { readonly part: string; readonly character: Character }>();
  let current: readonly Cue[] | null = null;

  /** One body per slot, rebuilt when a cue casts somebody else in it. */
  const actor = (cue: Cue): Character => {
    const part = `${cue.look ?? ''}|${cue.name ?? ''}`;
    const existing = actors.get(cue.who);
    if (existing?.part === part) return existing.character;
    if (existing) root.remove(existing.character.root);
    const role = ROLES[cue.who];
    const look = cue.look === undefined ? role.look : PLAYER_LOOKS[cue.look % PLAYER_LOOKS.length];
    const character = makeCharacter(look, cue.name ?? tr(role.name), 0, 0, 0, role.intern);
    actors.set(cue.who, { part, character });
    root.add(character.root);
    return character;
  };

  const place = (cue: Cue, t: number): { x: number; z: number; yaw: number } => {
    const to = cue.to ?? cue.from;
    const wait = cue.wait ?? 0;
    const k = THREE.MathUtils.clamp((t - wait) / Math.max(1e-3, 1 - wait), 0, 1);
    const heading = cue.to ? Math.atan2(to[0] - cue.from[0], to[1] - cue.from[1]) : 0;
    return { x: mix(cue.from[0], to[0], k), z: mix(cue.from[1], to[1], k), yaw: cue.yaw ?? heading };
  };

  return {
    root,
    direct(cues, t, dt) {
      root.visible = cues !== null;
      const isNewShot = cues !== current;
      current = cues;
      if (!cues) return;
      for (const [id, { character }] of actors) character.root.visible = cues.some((c) => c.who === id);
      for (const cue of cues) {
        const character = actor(cue);
        const spot = place(cue, t);
        if (isNewShot) {
          // Cut, do not glide, to the opening mark of a new shot.
          character.root.visible = true;
          character.root.position.set(spot.x, 0, spot.z);
          character.root.rotation.y = spot.yaw;
          character.setStatus(cue.status ?? 'idle', cue.carrying ?? null, false);
          if (ROLES[cue.who].intern) character.setOutfit(cue.pajamas === true);
        }
        character.moveTo(spot.x, spot.z, spot.yaw);
        character.update(dt);
      }
    },
  };
}

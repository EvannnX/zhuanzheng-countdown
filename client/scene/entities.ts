import * as THREE from 'three';
import type { PlayerStatus, Snapshot } from '../../shared/protocol.ts';
import { NPC_NAMES, STATIONS } from '../../shared/world.ts';
import { tr } from '../i18n.ts';
import { NPC_LOOKS, PLAYER_LOOKS, makeCharacter } from './characters.ts';
import type { Character } from './characters.ts';
import { ball, group, labelSprite, rbox, turn } from './kit.ts';

const ICON_Y = 2.25;
const ARROW_Y = 2.75;
const CROWN_Y = 2.55;
const ALERT_Y = 1.7;
const STALL_SIGN = { x: 18.6, y: 2.5, z: 10.5 };

/** The labels that are words rather than emoji; they are painted in the language in use. */
interface WordLabels {
  /** Drawn over everything, so the director can be tracked down through walls. */
  readonly npcArrow: THREE.Sprite;
  readonly alert: THREE.Sprite;
  readonly stall: THREE.Sprite;
}

function makeWordLabels(): WordLabels {
  const npcArrow = labelSprite(tr('▼ 签字'), 0.34, { fg: '#fde047' });
  npcArrow.material.depthTest = false;
  npcArrow.renderOrder = 10;
  npcArrow.visible = false;
  const alert = labelSprite(tr('⚠️ 卡纸'), 0.36, { bg: '#dc2626', fg: '#ffffff' });
  const printer = STATIONS.find((s) => s.type === 'printer');
  if (printer) alert.position.set(printer.ax, ALERT_Y, printer.az);
  alert.visible = false;
  const stall = labelSprite(tr('老张｜摸鱼小卖部'), 0.3, { bg: '#b45309', fg: '#fff7d6' });
  stall.position.set(STALL_SIGN.x, STALL_SIGN.y, STALL_SIGN.z);
  return { npcArrow, alert, stall };
}

function disposeSprite(sprite: THREE.Sprite): void {
  sprite.removeFromParent();
  sprite.material.map?.dispose();
  sprite.material.dispose();
}

/** A banana peel: three flaps around a stub. */
function peel(): THREE.Group {
  const flaps = [0, 1, 2].map((i) => turn(group(0, 0, 0, turn(rbox(0.07, 0.015, 0.26, '#fde047', 0, 0.02, 0.13, 0.006), 0, 0.12)), (i * Math.PI * 2) / 3));
  return group(0, 0, 0, ...flaps, ball(0.04, '#a16207', 0, 0.05, 0));
}

export interface Entities {
  readonly root: THREE.Group;
  sync(snap: Snapshot): void;
  /** Repaint the word labels after the language has changed. */
  relabel(): void;
  /** Put the player's own body (seen only in mirrors) where the camera is. */
  placeSelf(x: number, y: number, z: number, yaw: number): void;
  /** Force a routine on the player's own body (`?act=` art preview). */
  poseSelf(status: PlayerStatus, pajamas: boolean): void;
  /** Show or hide the player's own body. */
  showSelf(on: boolean): void;
  update(dt: number, time: number): void;
}

/** Keeps the 3D characters and station markers in step with server snapshots. */
export function makeEntities(): Entities {
  const root = new THREE.Group();
  const characters = new Map<string, Character>();
  const peels = new Map<string, THREE.Group>();
  const crown = labelSprite('👑', 0.36);
  crown.visible = false;
  let leaderId = '';
  let words = makeWordLabels();
  let wantedNpc = '';
  let self: Character | null = null;
  let selfLook = -1;
  let selfName = '';
  let selfAt = { x: 0, y: 0, z: 0, yaw: 0 };
  /** Your own body carries your name too: it is what the others (and the films) see. */
  const ensureSelf = (lookIndex: number, name = selfName): Character => {
    if (self && selfLook === lookIndex && selfName === name) return self;
    self?.dispose();
    selfLook = lookIndex;
    selfName = name;
    self = makeCharacter(PLAYER_LOOKS[lookIndex % PLAYER_LOOKS.length], name, 0, 0, 0, true);
    self.root.visible = false;
    root.add(self.root);
    return self;
  };

  const markers = new Map(
    STATIONS.filter((s) => s.type !== 'desk' && s.type !== 'shop').map((s) => {
      const icon = labelSprite(s.icon, 0.34);
      icon.position.set(s.ax, ICON_Y, s.az);
      return [s.id, icon] as const;
    }),
  );
  const arrows = new Map(
    STATIONS.map((s) => {
      const arrow = labelSprite('▼', 0.42, { fg: '#fde047' });
      arrow.position.set(s.ax, ARROW_Y, s.az);
      arrow.visible = false;
      return [s.id, arrow] as const;
    }),
  );
  root.add(...markers.values(), ...arrows.values(), ...Object.values(words), crown);

  const ensure = (id: string, make: () => Character): Character => {
    const existing = characters.get(id);
    if (existing) return existing;
    const created = make();
    characters.set(id, created);
    root.add(created.root);
    return created;
  };

  return {
    root,
    sync(snap) {
      const alive = new Set<string>();
      for (const p of snap.players) {
        if (p.id === snap.you.id) {
          const body = ensureSelf(p.look, p.name);
          body.setStatus(p.status, p.carrying, p.fired);
          body.setOutfit(p.pajamas);
          continue;
        }
        alive.add(p.id);
        const look = PLAYER_LOOKS[p.look % PLAYER_LOOKS.length];
        const character = ensure(p.id, () => makeCharacter(look, p.name, p.x, p.z, p.yaw, true));
        character.moveTo(p.x, p.z, p.yaw, p.air);
        character.setStatus(p.status, p.carrying, p.fired);
        character.setOutfit(p.pajamas);
      }
      for (const n of snap.npcs) {
        alive.add(n.id);
        ensure(n.id, () => makeCharacter(NPC_LOOKS[n.id], tr(NPC_NAMES[n.id]), n.x, n.z, n.yaw)).moveTo(n.x, n.z, n.yaw);
      }
      for (const [id, character] of characters) {
        if (alive.has(id)) continue;
        character.dispose();
        characters.delete(id);
      }
      const targets = new Set(snap.you.tasks.map((t) => t.target));
      for (const [id, arrow] of arrows) arrow.visible = snap.phase === 'day' && targets.has(id);
      words.alert.visible = snap.printerBroken;
      wantedNpc = (snap.phase === 'day' && snap.you.tasks.find((t) => t.targetNpc)?.targetNpc) || '';

      const seen = new Set(snap.traps.map((t) => t.id));
      for (const t of snap.traps) {
        if (peels.has(t.id)) continue;
        const mesh = peel();
        mesh.position.set(t.x, 0.01, t.z);
        peels.set(t.id, mesh);
        root.add(mesh);
      }
      for (const [id, mesh] of peels) {
        if (seen.has(id)) continue;
        mesh.removeFromParent();
        peels.delete(id);
      }
      // The KPI leader wears a crown, so everyone knows who to go after.
      const leader = snap.ranking[0];
      leaderId = snap.players.length > 1 && leader && leader.kpi > 0 && !leader.fired ? leader.id : '';
    },
    relabel() {
      const next = makeWordLabels();
      next.alert.visible = words.alert.visible;
      Object.values(words).forEach(disposeSprite);
      words = next;
      root.add(...Object.values(words));
    },
    placeSelf(x, y, z, yaw) {
      selfAt = { x, y, z, yaw };
      if (!self) ensureSelf(0);
    },
    poseSelf(status, pajamas) {
      const body = self ?? ensureSelf(0);
      body.setStatus(status, null, false);
      body.setOutfit(pajamas);
    },
    showSelf(on) {
      if (self) self.root.visible = on;
    },
    update(dt, time) {
      for (const character of characters.values()) character.update(dt);
      if (self) {
        // Run the pose animation, then pin the body exactly where the camera stands.
        self.moveTo(selfAt.x, selfAt.z, selfAt.yaw);
        self.update(dt);
        self.root.position.set(selfAt.x, selfAt.y, selfAt.z);
        self.root.rotation.y = selfAt.yaw;
      }
      const wearer = characters.get(leaderId);
      crown.visible = wearer !== undefined;
      if (wearer) crown.position.set(wearer.root.position.x, CROWN_Y + Math.sin(time * 3) * 0.04, wearer.root.position.z);
      const bounce = Math.sin(time * 4) * 0.08;
      const wanted = characters.get(wantedNpc);
      words.npcArrow.visible = wanted !== undefined;
      if (wanted) words.npcArrow.position.set(wanted.root.position.x, ARROW_Y + 0.1 + bounce, wanted.root.position.z);
      for (const arrow of arrows.values()) if (arrow.visible) arrow.position.y = ARROW_Y + bounce;
    },
  };
}

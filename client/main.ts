import * as THREE from 'three';
import { EYE_HEIGHT, GRAVITY, JUMP_SPEED, PLAYER_RADIUS, PLAYER_SPEED } from '../shared/constants.ts';
import { angleDiff, resolveCircle } from '../shared/geometry.ts';
import type { PromptKey, ServerMsg, Snapshot } from '../shared/protocol.ts';
import { SHOP } from '../shared/tasks.ts';
import { COLLIDERS, areaAt, nearestArea } from '../shared/world.ts';
import { pickActionSpot } from './actionSpot.ts';
import type { ActionSpot } from './actionSpot.ts';
import { chime } from './audio.ts';
import { createAwayDay } from './awayDay.ts';
import { createCutscene } from './cutscene.ts';
import { tr } from './i18n.ts';
import { createInput } from './input.ts';
import { createQuality } from './quality.ts';
import { createSoundscape } from './soundscape.ts';
import { demoShots, storyKey, storyShots } from './story.ts';
import { RECRUIT_PREFIX, recruitKey, recruitShots } from './storyRecruit.ts';
import { createLighting } from './lighting.ts';
import { connect } from './net.ts';
import type { Net } from './net.ts';
import { makeCast } from './scene/cast.ts';
import { makeEntities } from './scene/entities.ts';
import { buildExterior, buildSky } from './scene/exterior.ts';
import { makeHands } from './scene/hands.ts';
import { makeMirrors } from './scene/mirrors.ts';
import { group, mergeStatic } from './scene/kit.ts';
import { buildProps } from './scene/props.ts';
import { buildShell } from './scene/shell.ts';
import { makeCommuteFx } from './scene/commuteFx.ts';
import { gateBars, gateWalkers } from './scene/gateFx.ts';
import { makeTrainRide, stationOutside } from './scene/trainRide.ts';
import { capJump, jumpLimit } from './headroom.ts';
import { makeStationSigns } from './scene/stationSigns.ts';
import { createPassages } from './passage.ts';
import { platformDir, rideAt } from '../shared/subwayLines.ts';
import type { Ride } from '../shared/subwayLines.ts';
import { createRideHud } from './ui/rideHud.ts';
import { createLiftHud } from './ui/liftHud.ts';
import { liftBars } from '../shared/liftDoors.ts';
import { makeTraffic } from './scene/traffic.ts';
import { byId } from './ui/dom.ts';
import { createHud } from './ui/hud.ts';
import { initLanguageSwitch } from './ui/localize.ts';
import { createMinigames } from './ui/minigames.ts';
import { createMinimap } from './ui/minimap.ts';
import { createTransition } from './ui/transition.ts';
import { createWaitingRoom } from './ui/waiting.ts';

const SEND_INTERVAL = 1 / 15;
const CANCEL_INTERVAL = 0.3;
const MAX_FRAME_SECONDS = 0.05;
const SEATED_DROP = 0.45;
const MENU_VIEW = { x: 30.5, z: 24.5, yaw: -Math.PI / 4 };
const EXPOSURE = 0.95;
const MAX_PIXEL_RATIO = 1.5;

const KEY_TO_PROMPT: Record<string, PromptKey> = { KeyE: 'E', KeyF: 'F', KeyR: 'R', KeyQ: 'Q', KeyG: 'G', KeyX: 'X', KeyC: 'C', KeyV: 'V', ArrowLeft: '←', ArrowUp: '↑', ArrowRight: '→' };
const MOVE_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];

// ---------- scene ----------
const canvas = byId<HTMLCanvasElement>('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = EXPOSURE;
const scene = new THREE.Scene();
scene.background = new THREE.Color('#bfe0f5');
scene.fog = new THREE.Fog('#cfe3ee', 140, 520);
const camera = new THREE.PerspectiveCamera(75, 1, 0.08, 1200);
camera.rotation.order = 'YXZ';

const lighting = createLighting();
const sky = buildSky();
const traffic = makeTraffic();
const commuteFx = makeCommuteFx();
const awayDay = createAwayDay();
const trainRide = makeTrainRide();
const props = buildProps();
const entities = makeEntities();
const cast = makeCast();
const hands = makeHands();
camera.add(hands.root);
let handsShown = false;
const mirrors = makeMirrors((inMirror) => {
  entities.showSelf(inMirror || thirdPerson());
  hands.root.visible = !inMirror && handsShown;
});
const world = mergeStatic(group(0, 0, 0, ...buildShell(), ...buildExterior(), ...props.statics), (x, z) => nearestArea({ x, z }));
scene.add(camera, ...lighting.objects, world, sky, traffic.root, commuteFx.root, awayDay.root, props.dynamic, entities.root, cast.root, mirrors.root);

function resize(): void {
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

// ---------- session state (the client's single mutable cell) ----------
const session = {
  net: null as Net | null,
  snap: null as Snapshot | null,
  pos: { x: MENU_VIEW.x, z: MENU_VIEW.z },
  spawnSeq: -1,
  minigameToken: -1,
  shopOpen: false,
  sendClock: 0,
  cancelClock: 0,
  walking: false,
  /** Height above the floor and vertical speed of the current jump. */
  jump: { y: 0, speed: 0 },
  eye: EYE_HEIGHT,
  /** Offset between the server's room clock and this browser's clock. */
  clockOffset: 0,
  /** Single-player: the room starts itself as soon as it exists. */
  solo: false,
};

const roomTime = (): number => performance.now() / 1000 + session.clockOffset;

const hud = createHud();
const minimap = createMinimap();
const cutscene = createCutscene(cast.direct);
/** Films already watched: a place is only introduced the first time you get there. */
const watched = new Set<string>();
const NOWHERE = { x: -1e6, z: -1e6 };
let mirrorsOn = true;
const quality = createQuality(
  (level) => {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, level.pixelRatio));
    resize();
    commuteFx.setDetail(level.shadows);
    lighting.setShadows(level.shadows);
    mirrorsOn = level.mirrors;
  },
  (text) => hud.toast(text, 'info'),
);
const soundscape = createSoundscape();

/** Routines you watch yourself do from over the shoulder. */
const DAY_SKY = { tint: '#ffffff', fog: '#cfe3ee' };
const NIGHT_SKY = { tint: '#232c52', fog: '#10162a' };
let isNight = false;

function setNight(on: boolean): void {
  if (on === isNight) return;
  isNight = on;
  const look = on ? NIGHT_SKY : DAY_SKY;
  sky.traverse((node) => {
    if (node instanceof THREE.Mesh) (node.material as THREE.MeshBasicMaterial).color.set(look.tint);
  });
  (scene.fog as THREE.Fog).color.set(look.fog);
  (scene.background as THREE.Color).set(look.fog);
}

const stationSigns = makeStationSigns();
const passages = createPassages();
const rideHud = createRideHud();
const liftHud = createLiftHud(() => chime('info'));
scene.add(trainRide.root, stationSigns.root);
/** Stages reached on foot, by a walk the camera makes itself: no film cuts in. */
const WALKED_INTO: readonly string[] = ['subway', 'train', 'plaza'];
const PASSAGE_TURN_RATE = 9;
const RIDE_SWAY = 0.012;
const RIDE_RATTLE = 0.01;
/** The shuttle rattles in proportion to its speed, up to this many m/s. */
const VAN_SWAY_SPEED = 12;
const CUTSCENE_EXPOSURE = 1.2;
const WATCHED_ACTS: readonly string[] = ['wash', 'dress', 'breakfast', 'pancake', 'eat'];
const ACTION_CAM = { lookHeight: 1.2, blendRate: 5 };
let actionBlend = 0;
/** Chosen once per routine and then held, so the view never flips half-way through. */
let actionSpot: ActionSpot | null = null;
let wasWatching = false;

const thirdPerson = (): boolean => cutscene.isPlaying() || actionBlend > 0.5;

function isWatching(snap: Snapshot | null): boolean {
  const busy = snap?.you.busy;
  return busy?.kind === 'hold' && WATCHED_ACTS.includes(busy.act);
}

/** Swing the camera out to a three-quarter view of the player while a routine plays. */
function actionCamera(dt: number, watching: boolean): void {
  actionBlend += ((watching ? 1 : 0) - actionBlend) * Math.min(1, dt * ACTION_CAM.blendRate);
  if (watching && !wasWatching) actionSpot = null;
  wasWatching = watching;
  if (actionBlend < 0.01) return;
  actionSpot ??= pickActionSpot(session.pos, input.look.yaw);
  const spot = actionSpot;
  const first = camera.position.clone();
  const firstTurn = camera.quaternion.clone();
  camera.position.set(spot.x, spot.height, spot.z);
  camera.lookAt(session.pos.x, ACTION_CAM.lookHeight, session.pos.z);
  camera.position.lerpVectors(first, camera.position, actionBlend);
  camera.quaternion.slerpQuaternions(firstTurn, camera.quaternion.clone(), actionBlend);
}
const transition = createTransition((snap, showCard) => {
  // A new intake starts with nothing recruited: its mornings may show the film again.
  if (snap.phase === 'lobby') for (const seen of [...watched]) if (seen.startsWith(RECRUIT_PREFIX)) watched.delete(seen);
  const walkedIn = snap.phase === 'day' && WALKED_INTO.includes(snap.you.stage);
  const due = [recruitKey(snap), walkedIn ? null : storyKey(snap)].filter((key): key is string => key !== null && !watched.has(key));
  for (const key of due) watched.add(key);
  // News first (who was made supervisor overnight), then the place itself.
  cutscene.play(due.flatMap((key) => (key.startsWith(RECRUIT_PREFIX) ? recruitShots(snap) : storyShots(snap))), showCard);
});
const minigames = createMinigames();
const waitingRoom = createWaitingRoom(
  () => session.net?.send({ t: 'start' }),
  () => location.assign(location.pathname),
);
/** The mouse is only captured while actually playing: menus, the room page and the final ranking need the cursor. */
const isPlaying = (): boolean => session.snap !== null && session.snap.phase !== 'lobby' && session.snap.phase !== 'final' && byId('menu').hidden === true;
const input = createInput(canvas, onKey, isPlaying);
input.look.yaw = MENU_VIEW.yaw;

// ---------- input ----------
function startJump(snap: Snapshot): void {
  if (session.jump.y > 0 || passages.isActive() || snap.you.busy || snap.you.seated || snap.phase === 'summary' || snap.phase === 'final') return;
  session.jump = { y: 0, speed: JUMP_SPEED };
}

/** Ballistic hop; returns the state for the next frame. */
function stepJump(jump: { y: number; speed: number }, dt: number): { y: number; speed: number } {
  if (jump.y <= 0 && jump.speed <= 0) return jump;
  const y = jump.y + jump.speed * dt;
  return y <= 0 ? { y: 0, speed: 0 } : { y, speed: jump.speed - GRAVITY * dt };
}

function onKey(code: string): void {
  const { snap, net } = session;
  if (!snap || !net) return;
  if (code === 'KeyP') return hud.toast(`画质：${quality.cycle()}`, 'info');
  if (code === 'KeyM') return hud.toast(soundscape.toggleMute() ? '已静音（M 恢复）' : '声音已打开', 'info');
  if (cutscene.isPlaying()) {
    // Nobody may skip: everyone loses the same few seconds, so nobody gets a head start.
    return;
  }
  if (minigames.isOpen()) return minigames.key(code);

  const isHost = snap.hostId === snap.you.id;
  if (snap.phase === 'lobby') {
    if (code === 'Enter' && isHost) net.send({ t: 'start' });
    return;
  }
  if (code === 'Enter' && isHost && snap.phase === 'final') return net.send({ t: 'restart' });

  if (code === 'Space') return startJump(snap);

  if (session.shopOpen) {
    const item = SHOP[Number(code.replace(/^(Digit|Numpad)/, '')) - 1];
    if (item) return net.send({ t: 'buy', item: item.id });
  }
  if (snap.you.busy) {
    if (MOVE_KEYS.includes(code)) net.send({ t: 'cancel' });
    return;
  }
  const key = KEY_TO_PROMPT[code];
  const prompt = key ? snap.you.prompts.find((p) => p.key === key) : undefined;
  if (!prompt || prompt.disabled) return;
  if (prompt.act === 'shop') {
    session.shopOpen = !session.shopOpen;
    return;
  }
  net.send({ t: 'act', act: prompt.act, target: prompt.target });
}

// ---------- network ----------
function onSnapshot(snap: Snapshot): void {
  session.snap = snap;
  session.clockOffset = snap.time - performance.now() / 1000;
  const { spawn, busy, prompts } = snap.you;
  if (spawn.seq !== session.spawnSeq) {
    session.spawnSeq = spawn.seq;
    // Through a train door the camera is carried across and keeps looking where it looked.
    const keepsHeading = passages.arrive(session.pos, spawn);
    session.pos = { x: spawn.x, z: spawn.z };
    if (!keepsHeading) {
      input.look.yaw = spawn.yaw - Math.PI;
      input.look.pitch = passages.isActive() ? input.look.pitch : 0;
    }
  }
  if (busy?.kind === 'minigame' && busy.token !== session.minigameToken) {
    session.minigameToken = busy.token;
    minigames.open(busy.game, (ok) => session.net?.send({ t: 'mg', ok }), busy.label || undefined);
  }
  if (busy?.kind !== 'minigame' && minigames.isOpen()) minigames.abort();
  if (!prompts.some((p) => p.act === 'shop')) session.shopOpen = false;
  entities.sync(snap);
  awayDay.sync(snap);
}

function onMessage(msg: ServerMsg): void {
  switch (msg.t) {
    case 'snap':
      return onSnapshot(msg);
    case 'joined':
      byId('menu').hidden = true;
      hud.show();
      if (session.solo) {
        session.solo = false;
        session.net?.send({ t: 'start' });
      } else {
        history.replaceState(null, '', `?room=${msg.code}`);
      }
      return;
    case 'toast':
      hud.toast(msg.text, msg.tone);
      chime(msg.tone);
      return;
    case 'error':
      return showMenuError(msg.text);
    default:
      return;
  }
}

// ---------- menu ----------
const menu = byId<HTMLFormElement>('menu');
const nameInput = byId<HTMLInputElement>('name');
const codeInput = byId<HTMLInputElement>('code');
const buttons = [byId<HTMLButtonElement>('create'), byId<HTMLButtonElement>('join'), byId<HTMLButtonElement>('solo')];

/** The name the server would give an intern who left the badge blank, in the language in use. */
const DEFAULT_NAME = '实习生';

function showMenuError(text: string): void {
  byId('menu-error').textContent = tr(text);
  for (const b of buttons) b.disabled = false;
  menu.hidden = false;
}

async function enter(mode: 'create' | 'join' | 'solo'): Promise<void> {
  const code = codeInput.value.trim();
  if (mode === 'join' && !/^\d{4}$/.test(code)) return showMenuError('房间号是 4 位数字');
  byId('menu-error').textContent = '';
  for (const b of buttons) b.disabled = true;
  try {
    session.net ??= await connect(onMessage, (reason) => {
      session.net = null;
      session.snap = null;
      showMenuError(reason);
    }, (status) => hud.toast(status, 'alert'));
    const name = nameInput.value.trim() || tr(DEFAULT_NAME);
    session.solo = mode === 'solo';
    session.net.send(mode === 'join' ? { t: 'join', name, code } : { t: 'create', name });
  } catch (err) {
    showMenuError(err instanceof Error ? err.message : '连接失败');
  }
}

menu.addEventListener('submit', (event) => {
  event.preventDefault();
  void enter(codeInput.value.trim() ? 'join' : 'create');
});
byId('join').addEventListener('click', () => void enter('join'));
byId('solo').addEventListener('click', () => void enter('solo'));
initLanguageSwitch(() => {
  byId('menu-error').textContent = '';
  entities.relabel();
});
const invited = new URLSearchParams(location.search).get('room');
if (invited && /^\d{4}$/.test(invited)) codeInput.value = invited;

/** `?view=x,z,yawDegrees,pitchDegrees[,eyeHeight]` parks the camera for art review without joining a room. */
function parseView(): { x: number; z: number; yaw: number; pitch: number; eye: number } | null {
  const raw = new URLSearchParams(location.search).get('view');
  const [x, z, yaw = 0, pitch = 0, eye = EYE_HEIGHT] = (raw ?? '').split(',').map(Number);
  if (!raw || !Number.isFinite(x) || !Number.isFinite(z)) return null;
  return { x, z, yaw: THREE.MathUtils.degToRad(yaw), pitch: THREE.MathUtils.degToRad(pitch), eye: Number.isFinite(eye) ? eye : EYE_HEIGHT };
}
const parkedView = parseView();
if (parkedView) menu.hidden = true;
/** `?view=...&act=wash|dress|eat` previews a routine from the action camera. */
const actDemo = new URLSearchParams(location.search).get('act');
/**
 * Subway previews with `?view=`: `&stop=3&dir=back` picks the platform, `&run=5` the train ridden,
 * and `&ride=seconds` (or `&clock=`) freezes the timetable at that moment.
 */
const demo = new URLSearchParams(location.search);
const demoNumber = (name: string): number | null => (demo.get(name) !== null && Number.isFinite(Number(demo.get(name))) ? Number(demo.get(name)) : null);
const DEMO_METRO = { stop: demoNumber('stop') ?? 0, dir: demo.get('dir') === 'back' ? ('back' as const) : ('out' as const), run: demoNumber('run') ?? 0 };
const DEMO_CLOCK = demoNumber('ride') ?? demoNumber('clock');
const metroNow = (): { stop: number; dir: 'out' | 'back'; run: number } => session.snap?.you.metro ?? DEMO_METRO;
const subwayClock = (): number => (session.snap ? roomTime() : (DEMO_CLOCK ?? roomTime()));
/** The timetable's word on the train being ridden, when the car is the place on screen. */
const carRide = (): Ride | null => (nearestArea(camera.position) === 'train' ? rideAt(metroNow().dir, metroNow().run, subwayClock()) : null);
if (actDemo === 'wash' || actDemo === 'dress' || actDemo === 'eat') entities.poseSelf(actDemo, actDemo !== 'eat');
const cineDemo = new URLSearchParams(location.search).get('cine');
if (cineDemo) {
  menu.hidden = true;
  // `&shot=n` holds on a single shot of the sequence.
  const only = Number(new URLSearchParams(location.search).get('shot') ?? NaN);
  const shots = demoShots(cineDemo);
  cutscene.play(Number.isInteger(only) ? shots.slice(only, only + 1) : shots, () => undefined);
}

// ---------- frame loop ----------
function moveSelf(snap: Snapshot, dt: number): void {
  const { forward, right } = input.axes();
  const wants = forward !== 0 || right !== 0;
  session.walking = false;
  if (snap.you.seated && snap.you.stage !== 'train') return;
  if (snap.you.seated || snap.you.busy || minigames.isOpen()) {
    // Any movement key drops what you are doing (the fastest way to look busy).
    session.cancelClock -= dt;
    if (wants && snap.you.busy?.kind !== 'minigame' && session.cancelClock <= 0) {
      session.cancelClock = CANCEL_INTERVAL;
      session.net?.send({ t: 'cancel' });
    }
    return;
  }
  if (!wants) return;
  const length = Math.hypot(forward, right);
  const sin = Math.sin(input.look.yaw);
  const cos = Math.cos(input.look.yaw);
  const stride = (PLAYER_SPEED * snap.you.speedFactor * dt) / length;
  const next = {
    x: session.pos.x + (-sin * forward + cos * right) * stride,
    z: session.pos.z + (-cos * forward - sin * right) * stride,
  };
  // Shut turnstile flaps are solid for whoever has not swiped a badge yet.
  const bars = [...gateBars(snap, session.pos), ...passages.bars(snap.you.stage, snap.you.metro.stop), ...liftBars(roomTime(), snap.you.lift)];
  // Carrying a crate ties you to your partner: the step is cut short at the end of the link.
  session.pos = resolveCircle(resolveCircle(awayDay.tether(snap, next), PLAYER_RADIUS, COLLIDERS), PLAYER_RADIUS, bars);
  session.walking = true;
}

/** The sky travels with the camera and the lighting re-aims at whichever place we are in. */
function followPlace(dt: number): void {
  sky.position.set(camera.position.x, 0, camera.position.z);
  const place = nearestArea(camera.position);
  const night = session.snap?.phase === 'summary' || session.snap?.phase === 'final' || cineDemo === 'night';
  lighting.follow(place, night);
  soundscape.update(dt, place, night, { x: session.pos.x, z: session.pos.z, time: roomTime(), airborne: session.jump.y > 0, motion: carRide()?.speed ?? 0, platform: metroNow(), car: metroNow() });
  setNight(night);
  // Only the place you are in is drawn; everything else is a hundred metres away behind fog.
  // From inside the train the station is drawn too: the real one, moved to stand (or slide by) outside the car.
  const ride = carRide();
  const outside = ride ? stationOutside(ride) : STATION_AT_HOME;
  for (const cell of world.children) {
    cell.visible = cell.name === place || (ride !== null && cell.name === STATION_CELL);
    if (cell.name === STATION_CELL) cell.position.set(outside.x, outside.y, outside.z);
  }
  stationSigns.root.position.set(outside.x, outside.y, outside.z);
  const signsFor = ride ? { stop: ride.near, dir: platformDir(ride.near, ride.visit.dir) } : metroNow();
  stationSigns.update(ride ? STATION_CELL : place, signsFor, subwayClock());
}
const STATION_CELL = 'subway';
const STATION_AT_HOME = { x: 0, y: 0, z: 0 };

function frame(dt: number, time: number): void {
  const snap = session.snap;
  const inRoomPage = snap?.phase === 'lobby';
  waitingRoom.update(snap);
  if (!snap && parkedView) {
    session.pos = { x: parkedView.x, z: parkedView.z };
    input.look.yaw = parkedView.yaw;
    input.look.pitch = parkedView.pitch;
  } else if (!snap || inRoomPage) {
    // Menu and room page: nobody walks around yet, the camera just idles over the office.
    session.pos = { x: MENU_VIEW.x, z: MENU_VIEW.z };
    input.look.yaw = MENU_VIEW.yaw + Math.sin(time * 0.15) * 0.5;
    input.look.pitch = 0;
  } else {
    if (snap.phase === 'day') passages.watch(session.pos, snap.you.stage, snap.you.metro.stop);
    if (!cutscene.isPlaying() && !passages.isActive()) moveSelf(snap, dt);
    // Low ceilings and hanging signs cut a jump short.
    session.jump = capJump(stepJump(session.jump, dt), jumpLimit(session.pos));
    session.sendClock -= dt;
    if (session.sendClock <= 0) {
      session.sendClock = SEND_INTERVAL;
      session.net?.send({ t: 'move', x: session.pos.x, z: session.pos.z, yaw: input.look.yaw + Math.PI, air: session.jump.y > 0 });
    }
    const me = snap.players.find((p) => p.id === snap.you.id);
    const busy = snap.you.busy;
    hands.update(dt, session.walking, me?.carrying ?? null, busy);
    props.setServerDown(snap.event?.type === 'serverDown', time);
    transition.update(snap);
    hud.update(snap, { showScores: input.isDown('Tab'), shopOpen: session.shopOpen, locked: input.isLocked() });
    minimap.draw(snap, { ...session.pos, yaw: input.look.yaw + Math.PI }, roomTime());
    const seated = (busy?.kind === 'slack' && busy.mode !== 'phone') || snap.you.seated;
    const eye = seated ? EYE_HEIGHT - SEATED_DROP : EYE_HEIGHT;
    session.eye += (eye - session.eye) * Math.min(1, dt * 8);
    camera.position.y = session.eye + session.jump.y;
  }
  if (!snap || inRoomPage) camera.position.y = snap ? EYE_HEIGHT : (parkedView?.eye ?? EYE_HEIGHT);
  if (cutscene.isPlaying()) {
    cutscene.update(dt, camera);
  } else {
    camera.position.x = session.pos.x;
    camera.position.z = session.pos.z;
    // The train only sways once it has pulled out, and harder as it picks up speed.
    const riding = areaAt(session.pos) === 'train' ? (carRide()?.speed ?? 0) : areaAt(session.pos) === 'van' ? Math.min(1, Math.abs(snap?.you.van?.speed ?? 0) / VAN_SWAY_SPEED) : 0;
    const walk = passages.frame(dt);
    if (walk) {
      camera.position.set(walk.x, camera.position.y + walk.lift, walk.z);
      if (walk.yaw !== undefined) input.look.yaw += angleDiff(walk.yaw, input.look.yaw) * Math.min(1, dt * PASSAGE_TURN_RATE);
      if (walk.pitch !== undefined) input.look.pitch += (walk.pitch - input.look.pitch) * Math.min(1, dt * PASSAGE_TURN_RATE);
    }
    camera.rotation.set(input.look.pitch, input.look.yaw, Math.sin(time * 1.7) * RIDE_SWAY * riding + (areaAt(session.pos) === 'van' ? commuteFx.vanLean() : 0));
    camera.position.y += Math.sin(time * 9) * RIDE_RATTLE * riding;
    actionCamera(dt, isWatching(snap) || (snap === null && actDemo !== null));
  }
  hands.root.visible = hands.root.visible && snap !== null && !inRoomPage && !thirdPerson();
  entities.showSelf(thirdPerson());
  entities.root.visible = !cutscene.isStaged();
  handsShown = hands.root.visible;
  entities.placeSelf(session.pos.x, session.jump.y, session.pos.z, input.look.yaw + Math.PI);
  mirrors.update(mirrorsOn ? camera.position : NOWHERE);
  entities.update(dt, time);
  traffic.update(subwayClock(), nearestArea(camera.position), metroNow());
  rideHud.update(session.snap, roomTime());
  liftHud.update(session.snap, roomTime());
  commuteFx.setLift(session.snap?.you.lift ?? null);
  commuteFx.update(roomTime(), nearestArea(camera.position), session.snap?.you.van ?? null, gateWalkers(session.snap, session.pos), awayDay.wheel(session.snap, input));
  awayDay.update(dt, session.snap, input, (cmd) => session.net?.send(cmd), roomTime(), { ...session.pos, yaw: input.look.yaw + Math.PI });
  trainRide.update(carRide());
  followPlace(dt);
  quality.update(dt);
  renderer.toneMappingExposure = cutscene.isPlaying() ? CUTSCENE_EXPOSURE : EXPOSURE;
  renderer.render(scene, camera);
}

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(MAX_FRAME_SECONDS, clock.getDelta());
  frame(dt, clock.elapsedTime);
});

import * as THREE from 'three';
import { areaById, vanSeat } from '../../../shared/world.ts';
import { ball, box, cyl, glass, glow, group, paintTexture, rbox, shiny, textPlane, turn } from '../kit.ts';

/** The shuttle's fittings: cockpit, seats and everything bolted to the nose. The van faces -z. */
const V = areaById('van');
const W = V.x1 - V.x0;
const CX = (V.x0 + V.x1) / 2;
const NOSE = V.z0;
const DASH = '#1b2230';
const DASH_DARK = '#0b0f17';
const TRIM = '#374151';
const FABRIC = '#1e3a8a';
const FABRIC_DARK = '#172554';
const CHROME = '#cbd5e1';
const BRAND = '#ff7a2f';
const PAINT = '#f4f6f8';
/** Top of the dashboard: the windscreen starts here, well below a seated driver's eyes. */
export const DASH_TOP = 0.83;
const FRONT_SEATS = 2;
const DRIVER = vanSeat(0);
/** Hub of the steering wheel, and how far its axis leans back from horizontal. */
export const WHEEL_HUB = { x: DRIVER.x, y: 0.74, z: NOSE + 0.66 } as const;
export const WHEEL_RAKE = 0.5;
const WHEEL_RADIUS = 0.17;

/** One seat: cushion with bolsters, reclined back, headrest on posts, plinth, aisle armrest and a grab bar for the row behind. */
export function seat(index: number): THREE.Object3D[] {
  const s = vanSeat(index);
  const aisle = s.x < CX ? 1 : -1;
  const cloth = index < FRONT_SEATS ? '#111827' : FABRIC;
  return [
    rbox(0.5, 0.13, 0.5, cloth, s.x, 0.4, s.z + 0.03, 0.05),
    ...[-1, 1].map((side) => rbox(0.07, 0.08, 0.46, FABRIC_DARK, s.x + side * 0.225, 0.45, s.z + 0.03, 0.03)),
    turn(rbox(0.46, 0.5, 0.1, cloth, s.x, 0.71, s.z + 0.32, 0.05), 0, 0.1),
    turn(box(0.2, 0.38, 0.012, BRAND, s.x, 0.72, s.z + 0.268), 0, 0.1),
    turn(rbox(0.44, 0.4, 0.03, TRIM, s.x, 0.68, s.z + 0.38, 0.012), 0, 0.1),
    // slim headrest on tall posts: the row behind looks at the road through the gap under it
    ...[-0.06, 0.06].map((o) => cyl(0.008, 0.008, 0.2, shiny(CHROME), s.x + o, 1.04, s.z + 0.36, 6)),
    rbox(0.2, 0.13, 0.07, cloth, s.x, 1.2, s.z + 0.365, 0.03),
    box(0.4, 0.3, 0.36, DASH_DARK, s.x, 0.17, s.z + 0.05),
    rbox(0.05, 0.04, 0.34, TRIM, s.x + aisle * 0.27, 0.62, s.z + 0.08, 0.015),
    box(0.03, 0.2, 0.03, TRIM, s.x + aisle * 0.27, 0.52, s.z + 0.22),
    box(0.3, 0.02, 0.02, shiny(CHROME), s.x, 0.9, s.z + 0.42),
    box(0.3, 0.14, 0.014, DASH_DARK, s.x, 0.58, s.z + 0.4),
  ];
}

/** Speedometer and rev counter behind the wheel. */
function clusterFace(w: number, h: number): THREE.Mesh {
  const map = paintTexture(420, 120, (ctx, cw, ch) => {
    ctx.fillStyle = '#05070b';
    ctx.fillRect(0, 0, cw, ch);
    const dial = (cx: number, needle: number, label: string): void => {
      ctx.strokeStyle = '#e5e7eb';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(cx, ch * 0.62, ch * 0.5, Math.PI * 0.9, Math.PI * 2.1);
      ctx.stroke();
      ctx.strokeStyle = '#f97316';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(cx, ch * 0.62);
      ctx.lineTo(cx + Math.cos(needle) * ch * 0.44, ch * 0.62 + Math.sin(needle) * ch * 0.44);
      ctx.stroke();
      ctx.fillStyle = '#9ca3af';
      ctx.font = '700 20px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(label, cx, ch * 0.95);
    };
    dial(cw * 0.22, Math.PI * 1.55, 'km/h');
    dial(cw * 0.78, Math.PI * 1.2, 'x1000');
    ctx.fillStyle = '#22d3ee';
    ctx.font = '800 26px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('KPI ▼', cw / 2, ch * 0.45);
    ctx.fillStyle = '#facc15';
    ctx.fillText('⛽ ¼', cw / 2, ch * 0.8);
  });
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map }));
}

/** The client's sat-nav: a street grid, the route, and an instruction nobody wants. */
function navFace(w: number, h: number): THREE.Mesh {
  const map = paintTexture(360, 200, (ctx, cw, ch) => {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, cw, ch);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 10;
    for (let i = 1; i < 5; i++) {
      ctx.beginPath();
      ctx.moveTo((i * cw) / 5, 34);
      ctx.lineTo((i * cw) / 5, ch);
      ctx.moveTo(0, 34 + (i * (ch - 34)) / 4.4);
      ctx.lineTo(cw, 34 + (i * (ch - 34)) / 4.4);
      ctx.stroke();
    }
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(cw * 0.4, ch);
    ctx.lineTo(cw * 0.4, ch * 0.55);
    ctx.lineTo(cw * 0.8, ch * 0.55);
    ctx.lineTo(cw * 0.8, ch * 0.3);
    ctx.stroke();
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.moveTo(cw * 0.4, ch * 0.7);
    ctx.lineTo(cw * 0.35, ch * 0.84);
    ctx.lineTo(cw * 0.45, ch * 0.84);
    ctx.fill();
    ctx.fillStyle = '#0b1220';
    ctx.fillRect(0, 0, cw, 34);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '800 22px "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('导航 → 甲方仓库 · 前方掉头', cw / 2, 25);
  });
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map }));
}

/** Dashboard body, instrument binnacle, steering column and the stalks. */
function dashboard(): THREE.Object3D[] {
  const cluster = turn(clusterFace(0.4, 0.115), 0, -0.25);
  cluster.position.set(DRIVER.x, 0.89, NOSE + 0.512);
  const lean = Math.PI / 2 - WHEEL_RAKE;
  return [
    rbox(W - 0.1, 0.36, 0.52, DASH, CX, DASH_TOP - 0.18, NOSE + 0.3, 0.07),
    rbox(W - 0.16, 0.03, 0.4, '#273042', CX, DASH_TOP - 0.008, NOSE + 0.27, 0.012),
    box(W - 0.1, 0.48, 0.26, DASH_DARK, CX, 0.24, NOSE + 0.17),
    // demister vents along the base of the glass
    ...[-0.7, -0.25, 0.25, 0.7].map((o) => box(0.3, 0.008, 0.04, DASH_DARK, CX + o, DASH_TOP + 0.009, NOSE + 0.12)),
    rbox(0.5, 0.13, 0.22, DASH_DARK, DRIVER.x, 0.89, NOSE + 0.4, 0.04),
    rbox(0.54, 0.022, 0.26, DASH, DRIVER.x, 0.962, NOSE + 0.42, 0.01),
    cluster,
    turn(cyl(0.032, 0.032, 0.3, DASH_DARK, WHEEL_HUB.x, WHEEL_HUB.y - 0.07, WHEEL_HUB.z - 0.13, 10), 0, lean),
    ...[-1, 1].map((side) => turn(box(0.2, 0.016, 0.022, DASH_DARK, WHEEL_HUB.x + side * 0.14, WHEEL_HUB.y - 0.02, WHEEL_HUB.z - 0.07), 0, 0, side * 0.2)),
  ];
}

/** Centre stack: sat-nav on its bracket, radio, heater knobs, vents and the dash-mounted gear lever. */
function centreStack(): THREE.Object3D[] {
  const face = NOSE + 0.562;
  const radio = textPlane('FM 99.6  福报之声', 0.3, 0.055, { bg: '#052e2b', fg: '#5eead4' });
  radio.position.set(CX, 0.73, face + 0.012);
  const nav = turn(group(CX, 0.955, NOSE + 0.43, rbox(0.4, 0.24, 0.03, DASH_DARK, 0, 0, 0, 0.015), group(0, 0, 0.017, navFace(0.37, 0.205))), -0.32, -0.16);
  return [
    nav,
    box(0.05, 0.1, 0.05, DASH_DARK, CX, 0.85, NOSE + 0.4),
    box(0.52, 0.26, 0.016, DASH_DARK, CX, 0.66, face),
    radio,
    ...[-0.16, 0, 0.16].map((o) => turn(cyl(0.028, 0.028, 0.03, shiny(TRIM), CX + o, 0.61, face + 0.02, 12), 0, Math.PI / 2)),
    ...[-0.16, 0, 0.16].map((o) => box(0.006, 0.02, 0.004, BRAND, CX + o, 0.63, face + 0.036)),
    ...[-0.78, 0.78].flatMap((o) => [box(0.22, 0.07, 0.016, DASH_DARK, CX + o, 0.75, face), ...[-0.02, 0, 0.02].map((y) => box(0.2, 0.006, 0.02, TRIM, CX + o, 0.75 + y, face + 0.002))]),
    turn(cyl(0.012, 0.012, 0.2, shiny(CHROME), CX - 0.2, 0.66, NOSE + 0.64, 8), 0, 0.9),
    ball(0.032, DASH_DARK, CX - 0.2, 0.72, NOSE + 0.72),
    // glovebox seam and handle on the passenger side
    box(0.6, 0.006, 0.006, TRIM, CX + 0.55, 0.62, face + 0.004),
    box(0.1, 0.02, 0.012, shiny(CHROME), CX + 0.55, 0.59, face + 0.006),
  ];
}

/** Windscreen, its frame, the visors, the rear-view mirror and the banner over it. */
function windscreen(roof: number): THREE.Object3D[] {
  const head = roof - 0.22;
  const tag = textPlane('外派专线 · 车费从 KPI 里扣', 1.3, 0.13, { bg: BRAND, fg: '#ffffff' });
  tag.position.set(CX, roof - 0.11, NOSE + 0.085);
  const charm = textPlane('KPI', 0.07, 0.09, { bg: BRAND, fg: '#ffffff' });
  charm.position.set(CX, 1.33, NOSE + 0.24);
  return [
    box(W - 0.2, head - DASH_TOP, 0.02, glass('#cfe9f6', 0.1), CX, (head + DASH_TOP) / 2, NOSE + 0.02),
    box(W, roof - head, 0.08, PAINT, CX, (roof + head) / 2, NOSE + 0.04),
    box(W, DASH_TOP, 0.06, DASH_DARK, CX, DASH_TOP / 2, NOSE + 0.03),
    ...[V.x0 + 0.06, V.x1 - 0.06].map((x) => box(0.07, roof - DASH_TOP, 0.08, TRIM, x, (roof + DASH_TOP) / 2, NOSE + 0.04)),
    ...[DRIVER.x, vanSeat(1).x].map((x) => rbox(0.46, 0.02, 0.12, '#cbd5e1', x, head - 0.012, NOSE + 0.14, 0.008)),
    box(0.03, 0.1, 0.03, TRIM, CX, head - 0.04, NOSE + 0.12),
    rbox(0.28, 0.085, 0.03, TRIM, CX, head - 0.11, NOSE + 0.2, 0.012),
    box(0.25, 0.062, 0.006, shiny('#b6c3cf'), CX, head - 0.11, NOSE + 0.217),
    box(0.004, 0.1, 0.004, DASH_DARK, CX, 1.42, NOSE + 0.24),
    charm,
    tag,
  ];
}

/** What the driver sees of the van itself beyond the glass: bonnet, wipers and the door mirrors. */
function outside(): THREE.Object3D[] {
  const mirror = (x: number, out: number): THREE.Object3D[] => [
    box(0.2, 0.04, 0.04, TRIM, x + out * 0.1, 1.08, NOSE + 0.3),
    rbox(0.17, 0.32, 0.09, TRIM, x + out * 0.24, 1.12, NOSE + 0.3, 0.03),
    box(0.14, 0.27, 0.006, shiny('#b6c3cf'), x + out * 0.24, 1.12, NOSE + 0.348),
  ];
  return [
    turn(rbox(W - 0.08, 0.5, 0.95, shiny(PAINT), CX, 0.5, NOSE - 0.5, 0.1), 0, -0.08),
    ...[-0.45, 0.5].map((o) => turn(box(0.62, 0.016, 0.02, DASH_DARK, CX + o, DASH_TOP + 0.045, NOSE - 0.012), 0, 0, 0.1)),
    ...mirror(V.x0, -1),
    ...mirror(V.x1, 1),
  ];
}

/** Console between the front seats (cup holders, the dispatch slip) and the mascot on the dash. */
function clutter(): THREE.Object3D[] {
  const slip = textPlane('外派单\n甲方仓库', 0.16, 0.2, { bg: '#fef3c7', fg: '#92400e', lit: false });
  slip.rotation.x = -Math.PI / 2;
  slip.position.set(CX, 0.377, NOSE + 1.12);
  return [
    rbox(0.3, 0.37, 0.62, DASH, CX, 0.185, NOSE + 0.98, 0.03),
    ...[-0.07, 0.07].map((o) => cyl(0.045, 0.045, 0.012, DASH_DARK, CX + o, 0.376, NOSE + 0.82, 12)),
    cyl(0.038, 0.032, 0.12, '#fafafa', CX - 0.07, 0.43, NOSE + 0.82, 10),
    cyl(0.04, 0.04, 0.012, '#7c2d12', CX - 0.07, 0.495, NOSE + 0.82, 10),
    slip,
    // whale mascot nodding on the dash
    ball(0.05, shiny('#2f6f73'), CX + 0.62, DASH_TOP + 0.06, NOSE + 0.26),
    turn(box(0.09, 0.012, 0.04, shiny('#2f6f73'), CX + 0.69, DASH_TOP + 0.09, NOSE + 0.26), 0, 0, 0.6),
    box(0.012, 0.012, 0.012, glow('#ffffff'), CX + 0.6, DASH_TOP + 0.075, NOSE + 0.305),
  ];
}

export function cockpit(roof: number): THREE.Object3D[] {
  return [...dashboard(), ...centreStack(), ...windscreen(roof), ...outside(), ...clutter()];
}

/** The wheel itself is built apart from the static cabin so the view can turn it. `spin` rotates about the column. */
export function steeringWheel(): { root: THREE.Group; spin: THREE.Group } {
  const dark = shiny('#111827');
  const rim = new THREE.Mesh(new THREE.TorusGeometry(WHEEL_RADIUS, 0.019, 10, 28), dark);
  const spin = group(
    0, 0, 0,
    rim,
    turn(cyl(0.055, 0.055, 0.05, dark, 0, 0, -0.005, 16), 0, Math.PI / 2),
    box(WHEEL_RADIUS * 2, 0.034, 0.016, dark, 0, 0, -0.004),
    box(0.034, WHEEL_RADIUS, 0.016, dark, 0, -WHEEL_RADIUS / 2, -0.004),
    turn(cyl(0.028, 0.028, 0.012, BRAND, 0, 0, 0.022, 14), 0, Math.PI / 2),
  );
  const root = group(WHEEL_HUB.x, WHEEL_HUB.y, WHEEL_HUB.z, spin);
  root.rotation.x = -WHEEL_RAKE;
  return { root, spin };
}

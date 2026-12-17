import * as THREE from 'three';
import { Frame, World } from './World';
import type { Mats } from './Materials';
import type { HideSpot } from './Entities';

let hideId = 0;
type Ctx = { w: World; m: Mats; scene: THREE.Scene; hides: HideSpot[]; dyn: THREE.Object3D[] };

/** Rotate a local offset by frame rotation, return world vector at height y. */
function wpos(f: Frame, lx: number, y: number, lz: number) { const [x, z] = f.p(lx, lz); return new THREE.Vector3(x, y, z); }

export function bed(c: Ctx, x: number, z: number, rot: number, duvet: THREE.Material) {
  const f = new Frame(c.w, x, z, rot), m = c.m;
  const W = 1.7, L = 2.1;
  // legs (leave a 0.32 m gap under the frame to crawl into)
  for (const [lx, lz] of [[-W / 2 + 0.06, -L / 2 + 0.06], [W / 2 - 0.06, -L / 2 + 0.06], [-W / 2 + 0.06, L / 2 - 0.06], [W / 2 - 0.06, L / 2 - 0.06]])
    f.box(m.woodDark, lx, 0.17, lz, 0.08, 0.34, 0.08);
  f.box(m.woodDark, 0, 0.4, 0, W, 0.12, L);
  f.box(m.sheet, 0, 0.56, 0.05, W - 0.06, 0.22, L - 0.1);
  f.box(duvet, 0, 0.7, 0.35, W - 0.02, 0.1, L - 0.75);
  f.box(m.sheet, -0.4, 0.72, -L / 2 + 0.3, 0.6, 0.14, 0.38);
  f.box(m.sheet, 0.4, 0.72, -L / 2 + 0.3, 0.6, 0.14, 0.38);
  f.box(m.woodDark, 0, 0.75, -L / 2 - 0.04, W + 0.06, 1.1, 0.08);
  // collider: low, so it blocks walking but not much sight
  const [cw, cd] = f.dims(W, L + 0.1);
  const [cx, cz] = f.p(0, 0);
  c.w.addCollider(cx - cw / 2, cx + cw / 2, cz - cd / 2, cz + cd / 2, 0.8);
  // nightstands + lamps
  for (const s of [-1, 1]) {
    f.box(m.white, s * (W / 2 + 0.3), 0.28, -L / 2 + 0.25, 0.45, 0.56, 0.4, true);
    f.box(m.lampOff, s * (W / 2 + 0.3), 0.72, -L / 2 + 0.25, 0.22, 0.3, 0.22);
  }
  // hide spot: approach from the side (+x local), camera under the bed looking out
  const side = W / 2 + 0.6;
  const ap = wpos(f, side, 0, 0.2);
  c.hides.push({ id: hideId++, kind: 'bed', x: ap.x, z: ap.z, cam: wpos(f, 0.25, 0.2, 0.2), yaw: f.yaw() - Math.PI / 2, doors: [], occupied: false });
}

export function wardrobe(c: Ctx, x: number, z: number, rot: number, mat: THREE.Material) {
  const f = new Frame(c.w, x, z, rot), m = c.m;
  const W = 1.3, D = 0.65, H = 2.25;
  f.box(mat, 0, H / 2, -D / 2 + 0.03, W, H, 0.06);       // back
  f.box(mat, -W / 2 + 0.03, H / 2, 0, 0.06, H, D);         // sides
  f.box(mat, W / 2 - 0.03, H / 2, 0, 0.06, H, D);
  f.box(mat, 0, H - 0.03, 0, W, 0.06, D);                  // top
  f.box(mat, 0, 0.05, 0, W, 0.1, D);                       // base
  f.box(m.metal, 0, H - 0.25, 0, W - 0.1, 0.03, 0.03);     // rail
  const [cw, cd] = f.dims(W, D); const [cx, cz] = f.p(0, 0);
  c.w.addCollider(cx - cw / 2, cx + cw / 2, cz - cd / 2, cz + cd / 2, H);
  // two hinged doors (dynamic)
  const doors: HideSpot['doors'] = [];
  for (const s of [-1, 1]) {
    const pivot = new THREE.Object3D();
    pivot.position.copy(wpos(f, s * W / 2, 0, D / 2));
    pivot.rotation.y = f.yaw();
    const panel = new THREE.Mesh(new THREE.BoxGeometry(W / 2 - 0.01, H - 0.1, 0.03), mat);
    panel.position.set(-s * (W / 4), H / 2, 0.015);
    panel.castShadow = true;
    const knob = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.18, 0.03), m.metal);
    knob.position.set(-s * (W / 2 - 0.07), H / 2 + 0.05, 0.05);
    pivot.add(panel, knob);
    c.scene.add(pivot); c.dyn.push(pivot);
    const base = pivot.rotation.y;
    doors.push({ obj: pivot, closed: base, open: base + s * 1.7 });
  }
  const ap = wpos(f, 0, 0, D / 2 + 0.75);
  c.hides.push({ id: hideId++, kind: 'wardrobe', x: ap.x, z: ap.z, cam: wpos(f, 0, 1.55, 0.02), yaw: f.yaw() + Math.PI, doors, occupied: false });
}

export function locker(c: Ctx, x: number, z: number, rot: number, hide: boolean) {
  const f = new Frame(c.w, x, z, rot), m = c.m;
  const W = 0.6, D = 0.55, H = 1.95;
  f.box(m.metal, 0, H / 2, -D / 2 + 0.02, W, H, 0.04);
  f.box(m.metal, -W / 2 + 0.02, H / 2, 0, 0.04, H, D);
  f.box(m.metal, W / 2 - 0.02, H / 2, 0, 0.04, H, D);
  f.box(m.metal, 0, H - 0.02, 0, W, 0.04, D);
  f.box(m.metal, 0, 0.02, 0, W, 0.04, D);
  const [cw, cd] = f.dims(W, D); const [cx, cz] = f.p(0, 0);
  c.w.addCollider(cx - cw / 2, cx + cw / 2, cz - cd / 2, cz + cd / 2, H);
  const pivot = new THREE.Object3D();
  pivot.position.copy(wpos(f, -W / 2, 0, D / 2)); pivot.rotation.y = f.yaw();
  const panel = new THREE.Mesh(new THREE.BoxGeometry(W - 0.02, H - 0.06, 0.03), m.rack);
  panel.position.set(W / 2, H / 2, 0.015);
  for (let i = 0; i < 4; i++) { const slit = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.015, 0.035), m.black); slit.position.set(W / 2, H - 0.25 - i * 0.05, 0.02); pivot.add(slit); }
  pivot.add(panel); c.scene.add(pivot); c.dyn.push(pivot);
  if (hide) {
    const ap = wpos(f, 0, 0, D / 2 + 0.7);
    c.hides.push({ id: hideId++, kind: 'locker', x: ap.x, z: ap.z, cam: wpos(f, 0, 1.6, 0), yaw: f.yaw() + Math.PI, doors: [{ obj: pivot, closed: pivot.rotation.y, open: pivot.rotation.y - 1.8 }], occupied: false });
  }
}

export function sofa(c: Ctx, x: number, z: number, rot: number, mat: THREE.Material, len = 2.2) {
  const f = new Frame(c.w, x, z, rot);
  f.box(mat, 0, 0.25, 0.05, len, 0.3, 0.85, true, 0.85);
  f.box(mat, 0, 0.47, 0.1, len - 0.3, 0.14, 0.7);
  f.box(mat, 0, 0.62, -0.36, len, 0.6, 0.22);
  f.box(mat, -len / 2 + 0.1, 0.42, 0.05, 0.2, 0.36, 0.85);
  f.box(mat, len / 2 - 0.1, 0.42, 0.05, 0.2, 0.36, 0.85);
}

export function armchair(c: Ctx, x: number, z: number, rot: number, mat: THREE.Material) { sofa(c, x, z, rot, mat, 0.95); }

export function coffeeTable(c: Ctx, x: number, z: number, rot: number) {
  const f = new Frame(c.w, x, z, rot), m = c.m;
  f.box(m.woodLight, 0, 0.42, 0, 1.2, 0.05, 0.6, true, 0.45);
  for (const [a, b] of [[-0.55, -0.25], [0.55, -0.25], [-0.55, 0.25], [0.55, 0.25]]) f.box(m.woodLight, a, 0.2, b, 0.05, 0.4, 0.05);
  f.box(m.paper, 0.2, 0.46, 0, 0.25, 0.03, 0.18);
}

export function rug(c: Ctx, x: number, z: number, w: number, d: number, mat: THREE.Material) { c.w.box(mat, x, 0.006, z, w, 0.012, d); }

export function bookshelf(c: Ctx, x: number, z: number, rot: number, tall = 2.0) {
  const f = new Frame(c.w, x, z, rot), m = c.m;
  const W = 1.6, D = 0.4;
  f.box(m.white, 0, tall / 2, -D / 2 + 0.02, W, tall, 0.03);
  f.box(m.white, -W / 2, tall / 2, 0, 0.04, tall, D); f.box(m.white, W / 2, tall / 2, 0, 0.04, tall, D);
  const [cw, cd] = f.dims(W, D); const [cx, cz] = f.p(0, 0);
  c.w.addCollider(cx - cw / 2, cx + cw / 2, cz - cd / 2, cz + cd / 2, tall);
  const cols = [m.red, m.fabricBlue, m.yellow, m.black, m.white, m.fabricGreen];
  for (let s = 0; s < 5; s++) {
    const y = 0.05 + s * (tall / 5);
    f.box(m.white, 0, y, 0, W, 0.03, D);
    let bx = -W / 2 + 0.08;
    while (bx < W / 2 - 0.15) {
      const bw = 0.04 + Math.random() * 0.06, bh = 0.18 + Math.random() * 0.12;
      if (Math.random() < 0.85) f.box(cols[(Math.random() * cols.length) | 0], bx, y + bh / 2 + 0.02, 0.02, bw, bh, 0.22);
      bx += bw + 0.01 + (Math.random() < 0.1 ? 0.2 : 0);
    }
  }
}

export function tvUnit(c: Ctx, x: number, z: number, rot: number) {
  const f = new Frame(c.w, x, z, rot), m = c.m;
  f.box(m.woodDark, 0, 0.25, 0, 1.8, 0.5, 0.45, true);
  f.box(m.black, 0, 1.05, -0.05, 1.3, 0.75, 0.06);
  f.box(m.black, 0, 0.6, -0.05, 0.3, 0.2, 0.15);
}

export function floorLamp(c: Ctx, x: number, z: number) {
  c.w.cyl(c.m.metal, x, 0.8, z, 0.02, 1.6, 6);
  c.w.cyl(c.m.metal, x, 0.02, z, 0.18, 0.04, 10);
  c.w.cyl(c.m.lampOff, x, 1.65, z, 0.22, 0.3, 12);
}

export function diningTable(c: Ctx, x: number, z: number, rot: number, hide: boolean) {
  const f = new Frame(c.w, x, z, rot), m = c.m;
  const W = 1.8, D = 0.95;
  f.box(m.woodLight, 0, 0.74, 0, W, 0.05, D);
  for (const [a, b] of [[-W / 2 + 0.06, -D / 2 + 0.06], [W / 2 - 0.06, -D / 2 + 0.06], [-W / 2 + 0.06, D / 2 - 0.06], [W / 2 - 0.06, D / 2 - 0.06]]) {
    f.box(m.woodLight, a, 0.36, b, 0.06, 0.72, 0.06);
    const [lx, lz] = f.p(a, b); c.w.addCollider(lx - 0.05, lx + 0.05, lz - 0.05, lz + 0.05, 0.75);
  }
  // table top blocks walking across but not crawling underneath: collider on the frame ring only
  const [cw, cd] = f.dims(W, D); const [cx, cz] = f.p(0, 0);
  c.w.addCollider(cx - cw / 2, cx + cw / 2, cz - cd / 2, cz + cd / 2, 0.78);
  for (const s of [-1, 1]) for (const t of [-0.45, 0.45]) chair(c, ...f.p(t, s * (D / 2 + 0.35)), s > 0 ? (rot + 2) % 4 : rot);
  if (hide) {
    const ap = wpos(f, 0, 0, D / 2 + 0.9);
    c.hides.push({ id: hideId++, kind: 'table', x: ap.x, z: ap.z, cam: wpos(f, 0, 0.42, 0), yaw: f.yaw() + Math.PI, doors: [], occupied: false });
  }
}

export function chair(c: Ctx, x: number, z: number, rot: number) {
  const f = new Frame(c.w, x, z, rot), m = c.m;
  f.box(m.woodLight, 0, 0.45, 0, 0.42, 0.04, 0.42);
  f.box(m.woodLight, 0, 0.7, 0.19, 0.42, 0.5, 0.04);
  for (const [a, b] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) f.box(m.woodLight, a, 0.22, b, 0.03, 0.44, 0.03);
  const [cw, cd] = f.dims(0.42, 0.42); const [cx, cz] = f.p(0, 0); c.w.addCollider(cx - cw / 2, cx + cw / 2, cz - cd / 2, cz + cd / 2, 0.9);
}

export function kitchenRun(c: Ctx, x: number, z: number, rot: number, len: number, front: THREE.Material) {
  const f = new Frame(c.w, x, z, rot), m = c.m;
  f.box(front, 0, 0.45, 0, len, 0.86, 0.6, true, 0.92);
  f.box(m.counter, 0, 0.9, 0.02, len + 0.04, 0.04, 0.64);
  for (let i = 0; i < Math.floor(len / 0.6); i++) f.box(m.metal, -len / 2 + 0.3 + i * 0.6, 0.78, 0.31, 0.2, 0.02, 0.02);
  f.box(front, 0, 1.85, -0.12, len, 0.7, 0.35);       // wall cabinets
  f.box(m.wall, 0, 1.3, -0.29, len, 1.9, 0.02);       // splashback panel
  f.box(m.metal, len / 2 - 0.5, 0.93, 0.02, 0.5, 0.02, 0.4); // sink
  f.box(m.metal, len / 2 - 0.5, 1.1, -0.2, 0.03, 0.35, 0.03);
}

export function fridge(c: Ctx, x: number, z: number, rot: number) {
  const f = new Frame(c.w, x, z, rot), m = c.m;
  f.box(m.white, 0, 0.95, 0, 0.7, 1.9, 0.7, true);
  f.box(m.metal, 0.28, 1.2, 0.36, 0.03, 0.5, 0.03);
}

export function island(c: Ctx, x: number, z: number, rot: number, front: THREE.Material) {
  const f = new Frame(c.w, x, z, rot), m = c.m;
  f.box(front, 0, 0.45, 0, 2.4, 0.86, 0.9, true, 0.94);
  f.box(m.counter, 0, 0.9, 0, 2.5, 0.05, 1.0);
}

export function rack(c: Ctx, x: number, z: number, rot: number, len: number) {
  const f = new Frame(c.w, x, z, rot), m = c.m;
  const D = 1.1, H = 4.0, bays = Math.round(len / 2.7);
  for (let i = 0; i <= bays; i++) {
    const lx = -len / 2 + (i * len) / bays;
    f.box(m.rack, lx, H / 2, -D / 2, 0.08, H, 0.08); f.box(m.rack, lx, H / 2, D / 2, 0.08, H, 0.08);
  }
  for (const y of [0.15, 1.35, 2.55, 3.75]) {
    f.box(m.rackBeam, 0, y, -D / 2, len, 0.12, 0.06); f.box(m.rackBeam, 0, y, D / 2, len, 0.12, 0.06);
    f.box(m.woodDark, 0, y + 0.07, 0, len, 0.03, D);
    // boxes
    let bx = -len / 2 + 0.2;
    while (bx < len / 2 - 0.5) {
      const bw = 0.5 + Math.random() * 0.7, bh = 0.35 + Math.random() * 0.6, bd = 0.6 + Math.random() * 0.4;
      if (Math.random() < 0.8) f.box(c.m.cardboard, bx + bw / 2, y + 0.09 + bh / 2, (Math.random() - 0.5) * 0.15, bw, bh, bd);
      bx += bw + 0.05 + Math.random() * 0.3;
    }
  }
  const [cw, cd] = f.dims(len, D + 0.1); const [cx, cz] = f.p(0, 0);
  // the bottom shelf is open below 1.2 m, so a crouching player is partly hidden: LOS height ~ full
  c.w.addCollider(cx - cw / 2, cx + cw / 2, cz - cd / 2, cz + cd / 2, H);
}

export function pallet(c: Ctx, x: number, z: number, stack = 1) {
  const m = c.m;
  c.w.box(m.woodDark, x, 0.07, z, 1.2, 0.14, 1.0, true, 0.15);
  for (let i = 0; i < stack; i++) c.w.box(m.cardboard, x + (Math.random() - 0.5) * 0.1, 0.14 + 0.35 + i * 0.7, z, 1.1, 0.68, 0.95, true, 0.14 + (i + 1) * 0.7);
}

export function desk(c: Ctx, x: number, z: number, rot: number, monitors: number) {
  const f = new Frame(c.w, x, z, rot), m = c.m;
  f.box(m.woodLight, 0, 0.74, 0, 1.6, 0.04, 0.75, true, 0.78);
  f.box(m.metal, -0.75, 0.36, 0, 0.04, 0.72, 0.7); f.box(m.metal, 0.75, 0.36, 0, 0.04, 0.72, 0.7);
  for (let i = 0; i < monitors; i++) {
    const lx = (i - (monitors - 1) / 2) * 0.55;
    f.box(m.black, lx, 1.05, -0.2, 0.5, 0.33, 0.04);
    f.box(m.screen, lx, 1.05, -0.177, 0.46, 0.29, 0.005);
    f.box(m.black, lx, 0.82, -0.2, 0.05, 0.12, 0.05);
  }
  f.box(m.black, 0, 0.77, 0.1, 0.45, 0.02, 0.15);
  chair(c, ...f.p(0, 0.65), rot);
}

export function counterDesk(c: Ctx, x: number, z: number, rot: number, len: number) {
  const f = new Frame(c.w, x, z, rot), m = c.m;
  f.box(m.yellow, 0, 0.55, 0, len, 1.1, 0.7, true);
  f.box(m.counter, 0, 1.12, 0, len + 0.1, 0.05, 0.8);
  f.box(m.black, len / 2 - 0.5, 1.3, 0, 0.35, 0.3, 0.05);
}

export function cartStatic(c: Ctx, x: number, z: number, rot: number) {
  const g = makeCart(c.m); const [rx, rz] = [x, z];
  g.position.set(rx, 0, rz); g.rotation.y = rot * Math.PI / 2; c.scene.add(g);
  c.w.addCollider(x - 0.45, x + 0.45, z - 0.45, z + 0.45, 1.0);
  return g;
}

export function makeCart(m: Mats) {
  const g = new THREE.Group();
  const add = (w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material = m.metal) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); b.position.set(x, y, z); b.castShadow = true; g.add(b); };
  add(0.55, 0.02, 0.85, 0, 0.45, 0); add(0.02, 0.4, 0.85, -0.27, 0.65, 0); add(0.02, 0.4, 0.85, 0.27, 0.65, 0);
  add(0.55, 0.4, 0.02, 0, 0.65, -0.42); add(0.55, 0.4, 0.02, 0, 0.65, 0.42); add(0.6, 0.03, 0.03, 0, 1.0, 0.5, m.red);
  for (const [a, b] of [[-0.22, -0.35], [0.22, -0.35], [-0.22, 0.35], [0.22, 0.35]]) { add(0.03, 0.4, 0.03, a, 0.25, b); add(0.05, 0.08, 0.08, a, 0.04, b, m.black); }
  return g;
}

/** Hanging section sign with canvas text: navigation landmarks. */
export function sign(c: Ctx, x: number, y: number, z: number, yaw: number, text: string, sub: string, color = '#f1c40f') {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 160;
  const g = cv.getContext('2d')!;
  g.fillStyle = '#163b6e'; g.fillRect(0, 0, 512, 160);
  g.fillStyle = color; g.fillRect(0, 140, 512, 20);
  g.fillStyle = '#fff'; g.font = 'bold 64px Arial, sans-serif'; g.textAlign = 'center'; g.fillText(text, 256, 82);
  g.font = '28px Arial, sans-serif'; g.fillStyle = '#cfd8e6'; g.fillText(sub, 256, 124);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.25, roughness: 0.8 });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.75, 0.06), mat);
  mesh.position.set(x, y, z); mesh.rotation.y = yaw; c.scene.add(mesh);
}

export function wallText(c: Ctx, x: number, y: number, z: number, yaw: number, lines: string[], w = 1.4, h = 0.6, bg = '#d8d0b8', fg = '#5a1010') {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = Math.round(512 * h / w);
  const g = cv.getContext('2d')!; g.fillStyle = bg; g.fillRect(0, 0, cv.width, cv.height);
  g.fillStyle = fg; g.font = `bold ${Math.round(cv.height / (lines.length + 1.2))}px Georgia, serif`; g.textAlign = 'center';
  lines.forEach((l, i) => g.fillText(l, 256, (i + 1) * cv.height / (lines.length + 0.6)));
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, roughness: 1, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.08 }));
  mesh.position.set(x, y, z); mesh.rotation.y = yaw; c.scene.add(mesh);
  return mesh;
}

export type { Ctx };

/** Red paint / blood graffiti on a wall: transparent, dripping, hand-lettered. */
export function graffiti(c: Ctx, x: number, y: number, z: number, yaw: number, lines: string[], w: number, h: number, kind: 'text' | 'smiley' | 'hand' = 'text') {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = Math.round(512 * h / w);
  const g = cv.getContext('2d')!; const H = cv.height;
  g.fillStyle = g.strokeStyle = 'rgba(120,8,8,0.92)';
  const drip = (dx: number, dy: number) => { const len = 10 + Math.random() * H * 0.35; g.fillRect(dx, dy, 3 + Math.random() * 3, len); g.beginPath(); g.arc(dx + 2.5, dy + len, 3.5, 0, 7); g.fill(); };
  if (kind === 'text') {
    const fs = Math.round(H / (lines.length + 0.4));
    g.font = `${fs}px "Permanent Marker", "Comic Sans MS", cursive`; g.textAlign = 'center';
    lines.forEach((l, i) => {
      const ty = (i + 0.85) * H / (lines.length + 0.25);
      g.save(); g.translate(256, ty); g.rotate((Math.random() - 0.5) * 0.12); g.fillText(l, 0, 0); g.restore();
      for (let k = 0; k < l.length * 1.5; k++) if (Math.random() < 0.55) drip(256 - g.measureText(l).width / 2 + Math.random() * g.measureText(l).width, ty - fs * 0.1);
    });
  } else if (kind === 'smiley') {
    g.lineWidth = 14; g.beginPath(); g.arc(256, H / 2, H * 0.36, 0, 7); g.stroke();
    g.beginPath(); g.arc(256, H / 2 + 10, H * 0.2, 0.2, Math.PI - 0.2); g.stroke();
    g.fillRect(256 - 60, H / 2 - 60, 22, 40); g.fillRect(256 + 40, H / 2 - 60, 22, 40);
    for (let k = 0; k < 10; k++) drip(256 - H * 0.36 + Math.random() * H * 0.72, H / 2 + Math.random() * H * 0.3);
  } else {
    for (let n = 0; n < 2; n++) { // two smeared handprints
      const ox = 150 + n * 210, oy = H * 0.45 + n * 30;
      g.beginPath(); g.ellipse(ox, oy, 55, 65, 0, 0, 7); g.fill();
      for (let f = 0; f < 4; f++) { g.save(); g.translate(ox - 45 + f * 30, oy - 70); g.rotate((f - 1.5) * 0.15); g.fillRect(-11, -70, 22, 80); g.restore(); }
      g.save(); g.translate(ox + 60, oy - 10); g.rotate(-0.8); g.fillRect(-10, -55, 20, 60); g.restore();
      for (let k = 0; k < 6; k++) drip(ox - 50 + Math.random() * 100, oy + 40);
    }
  }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.35, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  mesh.position.set(x, y, z); mesh.rotation.y = yaw; c.scene.add(mesh);
}

/** Dark, glossy blood pool / smear on the floor. */
export function bloodDecal(c: Ctx, x: number, z: number, size: number, smear = false) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 256; const g = cv.getContext('2d')!;
  g.fillStyle = 'rgba(70,4,4,0.95)';
  const blob = (bx: number, by: number, r: number) => { g.beginPath(); for (let a = 0; a < 7; a += 0.4) { const rr = r * (0.75 + Math.random() * 0.4); g.lineTo(bx + Math.cos(a) * rr, by + Math.sin(a) * rr); } g.fill(); };
  if (smear) { for (let i = 0; i < 40; i++) blob(40 + i * 4.5, 128 + Math.sin(i * 0.3) * 12, 14 - i * 0.25); }
  else { blob(128, 128, 60); for (let i = 0; i < 18; i++) { const a = Math.random() * 7, d = 70 + Math.random() * 50; blob(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, 3 + Math.random() * 9); } }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.15, metalness: 0.2, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  m.rotation.x = -Math.PI / 2; m.rotation.z = Math.random() * 6; m.position.set(x, 0.012, z); c.scene.add(m);
}

/** Blue hanging wayfinding sign with arrows. */
export function wayfinding(c: Ctx, x: number, y: number, z: number, yaw: number, rows: string[]) {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 90 + rows.length * 70; const g = cv.getContext('2d')!;
  g.fillStyle = '#1d3557'; g.fillRect(0, 0, cv.width, cv.height); g.strokeStyle = '#e8e4da'; g.lineWidth = 6; g.strokeRect(8, 8, cv.width - 16, cv.height - 16);
  g.fillStyle = '#e8e4da'; g.font = '44px Arial, sans-serif';
  rows.forEach((r, i) => { const ty = 80 + i * 70; g.fillText(r, 40, ty); g.fillText('→', 420, ty); });
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.15 });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.8 * cv.height / 512, 0.05), mat); mesh.position.set(x, y, z); mesh.rotation.y = yaw; c.scene.add(mesh);
}

/** Dark roots / veins creeping over a surface: branching, tapering, glossy where they are thick. */
function veinTexture(w: number, h: number, fromEdge: 'bottom' | 'center') {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = Math.round(512 * h / w); const g = cv.getContext('2d')!; const H = cv.height;
  g.lineCap = 'round';
  const branch = (x: number, y: number, a: number, width: number, depth: number) => {
    let len = 0; g.beginPath(); g.moveTo(x, y);
    while (width > 0.6 && len < 400) {
      a += (Math.random() - 0.5) * 0.5; const st = 6 + Math.random() * 8;
      const nx = x + Math.cos(a) * st, ny = y + Math.sin(a) * st;
      g.strokeStyle = `rgba(${18 + Math.random() * 10},${8 + Math.random() * 6},${8},${0.75 + Math.random() * 0.2})`; g.lineWidth = width;
      g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); g.stroke();
      if (width > 3) { g.strokeStyle = 'rgba(120,70,60,0.25)'; g.lineWidth = width * 0.25; g.beginPath(); g.moveTo(x - 1, y - 1); g.lineTo(nx - 1, ny - 1); g.stroke(); } // wet highlight
      x = nx; y = ny; len += st; width *= 0.965;
      if (depth < 4 && Math.random() < 0.09) branch(x, y, a + (Math.random() < 0.5 ? -1 : 1) * (0.4 + Math.random() * 0.7), width * 0.7, depth + 1);
    }
  };
  // stain under the growth
  const grd = g.createRadialGradient(256, fromEdge === 'bottom' ? H : H / 2, 0, 256, fromEdge === 'bottom' ? H : H / 2, H * 0.7);
  grd.addColorStop(0, 'rgba(30,18,12,0.45)'); grd.addColorStop(1, 'rgba(30,18,12,0)'); g.fillStyle = grd; g.fillRect(0, 0, 512, H);
  const n = 5 + ((Math.random() * 4) | 0);
  for (let i = 0; i < n; i++) {
    if (fromEdge === 'bottom') branch(80 + Math.random() * 350, H + 4, -Math.PI / 2 + (Math.random() - 0.5) * 0.9, 9 + Math.random() * 7, 0);
    else branch(256 + (Math.random() - 0.5) * 60, H / 2 + (Math.random() - 0.5) * 60, Math.random() * 7, 10 + Math.random() * 6, 0);
  }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; return tex;
}
export function veins(c: Ctx, x: number, y: number, z: number, yaw: number, w: number, h: number) {
  const tex = veinTexture(w, h, 'bottom');
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, bumpMap: tex, bumpScale: 3, transparent: true, roughness: 0.25, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  mesh.position.set(x, y, z); mesh.rotation.y = yaw; c.scene.add(mesh);
}
export function floorVeins(c: Ctx, x: number, z: number, size: number) {
  const tex = veinTexture(size, size, 'center');
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshStandardMaterial({ map: tex, bumpMap: tex, bumpScale: 3, transparent: true, roughness: 0.2, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  mesh.rotation.x = -Math.PI / 2; mesh.rotation.z = Math.random() * 6; mesh.position.set(x, 0.013, z); c.scene.add(mesh);
}
/** Exposed ceiling pipes along a corridor, with brackets. */
export function pipes(c: Ctx, x0: number, z0: number, x1: number, z1: number, runs: [number, number, number][]) {
  const len = Math.hypot(x1 - x0, z1 - z0), yaw = Math.atan2(x1 - x0, z1 - z0), mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
  const nx = Math.cos(yaw), nz = -Math.sin(yaw); // sideways
  const pm = new THREE.MeshStandardMaterial({ color: 0x5b5f60, roughness: 0.45, metalness: 0.7 });
  const rust = new THREE.MeshStandardMaterial({ color: 0x5a3a26, roughness: 0.8, metalness: 0.3 });
  for (const [off, y, r] of runs) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 12, 1, true), Math.random() < 0.4 ? rust : pm);
    p.rotation.set(Math.PI / 2, 0, 0); const holder = new THREE.Object3D(); holder.add(p); holder.rotation.y = yaw;
    holder.position.set(mx + nx * off, y, mz + nz * off); p.castShadow = false; c.scene.add(holder);
  }
  for (let d = 1; d < len; d += 3) {
    const bx = x0 + (x1 - x0) * d / len, bz = z0 + (z1 - z0) * d / len;
    const br = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.04, 0.05), pm); br.position.set(bx, Math.max(...runs.map((r) => r[1])) + 0.12, bz); br.rotation.y = yaw + Math.PI / 2; c.scene.add(br);
  }
}

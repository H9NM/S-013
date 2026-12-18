import * as THREE from 'three';
import * as F from './Furniture';
import { Frame } from './World';
import { WALL_H } from './MapData';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/**
 * The far east wing, reached through the cafeteria kitchen (and the manager's office):
 * children's department, bathrooms, lighting, home office and the market hall.
 */
export interface Wing {
  patrol: THREE.Vector3[];
  lamps: [number, number, number, number, string][];
  spawns: { battery: THREE.Vector3[]; medkit: THREE.Vector3[]; gun: THREE.Vector3[]; ammo: THREE.Vector3[]; fuse: THREE.Vector3[]; note: THREE.Vector3[]; tape: THREE.Vector3[] };
  /** Pendant shades in the lighting department: they sway and flicker. */
  pendants: THREE.InstancedMesh;
}

const col = (c: number, rough = 0.7, emissive = 0, ei = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: rough, emissive, emissiveIntensity: ei });

/** How to get there, for hints: the wing is reached from the cafeteria kitchen, or by the keycard door in the manager's office. */
export const WING_WAY = 'the new east wing';
export const WING_ROUTE = "Get there through the cafeteria kitchen, or the keycard door in the manager's office.";

export function buildWing(c: F.Ctx): Wing {
  const { w, m, scene } = c;
  // own fixed sequence: the wing looks the same every night and for every co-op player
  const rnd = (() => { let s = 1337; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); })();
  const toyMats = [col(0xc0392b), col(0x2e86c1), col(0xf1c40f), col(0x27ae60), col(0xe67e22), col(0x8e44ad)];
  const tile = col(0xdfe6e4, 0.35);

  // ---------- floors ----------
  w.box(m.carpet, 107, -0.05, 9, 22, 0.1, 14);          // children's
  w.box(tile, 131, -0.05, 9, 22, 0.1, 14);              // bathrooms
  w.box(m.floorShow, 119, -0.05, 9, 2, 0.1, 14);        // partition line
  w.box(m.floorShow, 119, -0.05, 23.5, 46, 0.1, 13);    // lighting + office band
  w.box(m.floorShow, 119, -0.05, 16.75, 46, 0.1, 0.5);
  w.box(m.floorWare, 119, -0.05, 39, 46, 0.1, 14);      // market hall
  for (const [x, z] of [[95, 9], [95, 23], [104, 31], [134, 31]]) w.box(m.floorShow, x, -0.05, z, x === 95 ? 2 : 4, 0.1, 2);
  F.rug(c, 128, 24, 9, 6, m.fabricGrey);

  // ---------- signs ----------
  F.sign(c, 107, 3.3, 9.2, 0, "CHILDREN'S WORLD", 'Section 5 · play area', '#e67e22');
  F.sign(c, 131, 3.3, 9.2, 0, 'BATHROOMS', 'Section 6');
  F.sign(c, 107, 3.4, 23.5, 0, 'LIGHTING', 'Section 7 · every lamp on display');
  F.sign(c, 131, 3.3, 23.5, 0, 'HOME OFFICE', 'Section 8');
  F.sign(c, 119, 3.3, 34.5, 0, 'MARKET HALL', 'Section 9 · textiles · kitchenware · decoration');
  F.wayfinding(c, 96.03, 2.3, 12.5, Math.PI / 2, ['◀ RESTAURANT', '▼ LIGHTING · OFFICE', '▼▼ MARKET HALL']);

  // =====================================================================
  // CHILDREN'S DEPARTMENT  (x 96–118, z 2–16)
  // =====================================================================
  for (const [x, duvet] of [[100.5, m.fabricBlue], [112.5, toyMats[0]]] as const) {
    F.bed(c, x, 3.9, 0, duvet);
    // the bunk above: posts, slats, mattress, a ladder
    const f = new Frame(w, x, 3.9, 0);
    for (const [lx, lz] of [[-0.85, -1.05], [0.85, -1.05], [-0.85, 1.05], [0.85, 1.05]]) f.box(m.white, lx, 1.05, lz, 0.08, 2.1, 0.08);
    f.box(m.white, 0, 1.55, 0, 1.75, 0.08, 2.15); f.box(duvet, 0, 1.72, 0.1, 1.68, 0.22, 1.95);
    f.box(m.white, 0, 1.95, 1.05, 1.75, 0.25, 0.05); f.box(m.white, 0.95, 1.2, 0.9, 0.05, 1.5, 0.05);
    for (let i = 0; i < 4; i++) f.box(m.white, 0.95, 0.5 + i * 0.32, 0.75, 0.05, 0.04, 0.3);
  }
  for (const z of [4.0, 14.2]) F.bookshelf(c, 96.25, z, 1, 1.7);
  F.bookshelf(c, 106, 2.25, 0, 1.7);
  // ball pit
  w.box(toyMats[1], 106, 0.28, 11.2, 6.2, 0.56, 0.2, true, 0.6); w.box(toyMats[1], 106, 0.28, 15.0, 6.2, 0.56, 0.2, true, 0.6);
  w.box(toyMats[2], 103, 0.28, 13.1, 0.2, 0.56, 3.6, true, 0.6); w.box(toyMats[2], 109, 0.28, 13.1, 0.2, 0.56, 3.6, true, 0.6);
  w.addCollider(103, 109, 11.2, 15.0, 0.55);
  const balls = new THREE.InstancedMesh(new THREE.SphereGeometry(0.11, 6, 4), new THREE.MeshStandardMaterial({ roughness: 0.4 }), 170);
  const mtx = new THREE.Matrix4(), cc = new THREE.Color(), palette = [0xc0392b, 0x2e86c1, 0xf1c40f, 0x27ae60, 0xe67e22];
  for (let i = 0; i < 170; i++) {
    mtx.makeTranslation(103.25 + rnd() * 5.5, 0.36 + rnd() * 0.08, 11.45 + rnd() * 3.3); balls.setMatrixAt(i, mtx);
    balls.setColorAt(i, cc.setHex(palette[i % palette.length]).multiplyScalar(0.75));
  }
  scene.add(balls);
  w.box(col(0x8a5a8a, 0.6), 106, 0.2, 13.1, 5.8, 0.4, 3.6); // the pit is full below the top layer
  // a few balls rolled out across the floor
  for (let i = 0; i < 14; i++) { const b = new THREE.Mesh(balls.geometry, toyMats[i % 5]); b.position.set(101 + rnd() * 12, 0.09, 9 + rnd() * 3); scene.add(b); }
  // kids' table, tiny chairs
  w.box(m.woodLight, 114, 0.5, 12.6, 1.4, 0.05, 1.0, true, 0.55);
  for (const [a, b] of [[-0.6, -0.4], [0.6, -0.4], [-0.6, 0.4], [0.6, 0.4]]) w.box(m.woodLight, 114 + a, 0.24, 12.6 + b, 0.05, 0.48, 0.05);
  for (const [a, b] of [[-1.0, 0], [1.0, 0], [0, -0.85], [0, 0.85]]) { w.box(toyMats[(a + b + 3) | 0], 114 + a, 0.28, 12.6 + b, 0.32, 0.04, 0.32, true, 0.5); }
  // a play tent
  const tent = new THREE.Mesh(new THREE.ConeGeometry(1.0, 1.9, 4, 1, true), new THREE.MeshStandardMaterial({ color: 0xe8d9b0, roughness: 0.95, side: THREE.DoubleSide }));
  tent.position.set(115.8, 0.95, 4.2); tent.rotation.y = Math.PI / 4; scene.add(tent); w.addCollider(115.1, 116.5, 3.5, 4.9, 1.6);
  // plush toys, all turned to face the aisle
  const plush = (x: number, y: number, z: number, s: number, mat: THREE.Material, yaw: number) => {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.2 * s, 8, 6), mat); body.scale.y = 1.15; body.position.y = 0.22 * s;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.15 * s, 8, 6), mat); head.position.y = 0.5 * s;
    for (const e of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.055 * s, 5, 4), mat); ear.position.set(e * 0.11 * s, 0.63 * s, 0); g.add(ear);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.02 * s, 4, 3), m.black); eye.position.set(e * 0.05 * s, 0.52 * s, 0.135 * s); g.add(eye);
    }
    g.add(body, head); g.position.set(x, y, z); g.rotation.y = yaw; g.traverse((o) => ((o as THREE.Mesh).castShadow = true)); scene.add(g);
  };
  const brown = col(0x7a5230, 0.95), cream = col(0xd8c8a8, 0.95);
  for (let i = 0; i < 6; i++) plush(96.45, 0.43 + (i % 3) * 0.34, 3.4 + (i >> 1) * 0.5, 0.7, i % 2 ? brown : cream, Math.PI / 2);
  for (let i = 0; i < 4; i++) plush(105 + i * 0.45, 0, 2.85, 0.7, i % 2 ? cream : brown, 0);
  plush(116.8, 0, 11.4, 2.6, brown, -Math.PI / 2); // the big one, watching the gap
  w.addCollider(116.3, 117.3, 10.9, 11.9, 1.2);
  F.wardrobe(c, 118.5, 13.6, 3, m.white);
  F.graffiti(c, 96.03, 1.5, 7.0, Math.PI / 2, ['PLAY WITH US'], 2.2, 0.9);
  F.bloodDecal(c, 110, 9.4, 0.9);

  // =====================================================================
  // BATHROOMS  (x 120–142, z 2–16)
  // =====================================================================
  const porcelain = col(0xf4f4f0, 0.2);
  const bathtub = (x: number, z: number, blood = false) => {
    w.box(porcelain, x, 0.3, z, 1.75, 0.6, 0.8, true, 0.6);
    w.box(blood ? col(0x3a0606, 0.15) : col(0xb8c4c8, 0.1), x, 0.58, z, 1.55, 0.03, 0.6);
    w.box(m.metal, x - 0.7, 0.85, z - 0.32, 0.05, 0.5, 0.05);
  };
  const toilet = (x: number, z: number, rot: number) => {
    const f = new Frame(w, x, z, rot);
    f.box(porcelain, 0, 0.2, 0.05, 0.38, 0.4, 0.5, true, 0.45); f.box(porcelain, 0, 0.42, 0.08, 0.4, 0.04, 0.48); f.box(porcelain, 0, 0.6, -0.2, 0.42, 0.45, 0.18, true, 0.85);
  };
  const vanity = (x: number, z: number, rot: number) => {
    const f = new Frame(w, x, z, rot);
    f.box(m.woodLight, 0, 0.42, 0, 1.0, 0.84, 0.48, true, 0.9); f.box(porcelain, 0, 0.87, 0.02, 1.02, 0.06, 0.5); f.box(m.metal, 0, 1.0, -0.17, 0.04, 0.2, 0.04);
    f.box(m.glass, 0, 1.55, -0.23, 0.8, 0.8, 0.02); f.box(m.black, 0, 1.55, -0.245, 0.86, 0.86, 0.01);
  };
  // booths along the north wall, each with tub + toilet + sink
  for (const bx of [124, 131, 138]) {
    bathtub(bx - 1.5, 2.55, bx === 131); toilet(bx + 1.0, 2.35, 0); vanity(bx + 2.2, 2.3, 0);
    if (bx < 138) w.box(m.partition, bx + 3.2, 1.1, 3.4, 0.12, 2.2, 2.6, true);
  }
  // shower cabins (glass) on the east wall
  for (const z of [7.2, 10.4]) {
    w.box(m.glass, 141.2, 1.1, z - 0.8, 1.4, 2.2, 0.04, true); w.box(m.glass, 140.5, 1.1, z, 0.04, 2.2, 1.6, true);
    w.box(m.metal, 141.2, 2.22, z, 1.5, 0.04, 1.7); w.box(porcelain, 141.2, 0.04, z, 1.4, 0.08, 1.6);
    w.box(m.metal, 141.85, 1.9, z, 0.05, 0.05, 0.3);
  }
  // back-to-back vanities in the middle, a towel rack, tall cabinets you can hide in
  vanity(128, 9.2, 0); vanity(128, 10.2, 2); vanity(134, 9.2, 0); vanity(134, 10.2, 2);
  for (let i = 0; i < 4; i++) w.box(toyMats[i], 131, 0.6 + i * 0.35, 13.5, 1.4, 0.06, 0.3);
  w.box(m.metal, 131, 1.0, 13.5, 1.5, 2.0, 0.04, true);
  F.wardrobe(c, 141.5, 14.0, 3, m.white);
  F.wardrobe(c, 120.6, 14.0, 1, m.woodLight);
  F.graffiti(c, 141.97, 2.5, 4.5, -Math.PI / 2, ['IT WATCHES', 'FROM THE MIRRORS'], 2.2, 1.1);
  F.bloodDecal(c, 131, 4.3, 1.1, true);

  // =====================================================================
  // LIGHTING  (x 96–118, z 18–30)
  // =====================================================================
  // display tables with table lamps
  const shadeMats = [col(0xf2e6c8, 0.9, 0xffd890, 0), col(0xd9d4c4, 0.9), col(0x2c2c2c, 0.6), col(0xc9a26b, 0.7)];
  for (const [x, z] of [[102, 21], [110, 21], [102, 27], [110, 27]]) {
    w.box(m.white, x, 0.4, z, 3.6, 0.8, 1.2, true, 0.85);
    for (let i = 0; i < 4; i++) {
      const lx = x - 1.35 + i * 0.9, sm = shadeMats[(i + (x | 0)) % shadeMats.length];
      w.cyl(m.metal, lx, 0.82, z, 0.09, 0.04, 10); w.cyl(m.metal, lx, 1.0, z, 0.015, 0.36, 6);
      const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.17, 0.2, 12, 1, true), sm); sh.position.set(lx, 1.22, z); scene.add(sh);
    }
  }
  for (let i = 0; i < 5; i++) F.floorLamp(c, 97 + i * 1.1, 29.2);
  for (let i = 0; i < 4; i++) F.floorLamp(c, 117.2, 19.5 + i * 1.3);
  // a forest of pendants hanging from the ceiling
  const N = 48;
  const pendants = new THREE.InstancedMesh(new THREE.SphereGeometry(0.22, 10, 5, 0, Math.PI * 2, 0, Math.PI * 0.55), col(0xf6ecd0, 0.5, 0xffd890, 0.15), N);
  const cord = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.006, 0.006, 1, 4), m.black, N);
  let k = 0;
  for (let gx = 0; gx < 8; gx++) for (let gz = 0; gz < 6; gz++) {
    const x = 98 + gx * 2.6 + (rnd() - 0.5) * 0.5, z = 18.8 + gz * 2.0 + (rnd() - 0.5) * 0.4, y = 2.45 + rnd() * 0.7;
    mtx.makeTranslation(x, y, z); pendants.setMatrixAt(k, mtx);
    const len = WALL_H - y; mtx.compose(V(x, y + len / 2, z), new THREE.Quaternion(), V(1, len, 1)); cord.setMatrixAt(k, mtx); k++;
  }
  scene.add(pendants, cord);
  F.graffiti(c, 96.03, 1.6, 25.5, Math.PI / 2, ['LIGHTS OFF = SAFE?'], 2.2, 0.8);

  // =====================================================================
  // HOME OFFICE  (x 120–142, z 18–30)
  // =====================================================================
  F.desk(c, 124, 20, 0, 2); F.desk(c, 128, 20, 0, 1); F.desk(c, 136, 20, 0, 2);
  F.desk(c, 124, 26, 2, 1); F.desk(c, 136, 26, 2, 1);
  F.diningTable(c, 130.5, 26.8, 0, true); // meeting table
  for (const z of [19.5, 21.5, 23.5]) F.bookshelf(c, 141.75, z, 3, 2.0);
  F.locker(c, 141.6, 27.8, 3, true); F.locker(c, 141.6, 28.5, 3, false);
  F.sofa(c, 121.0, 27.6, 1, m.fabricGrey, 2.0);
  w.box(m.white, 138.5, 0.35, 28.9, 1.2, 0.7, 0.5, true); // printer
  w.box(m.screen, 138.5, 0.72, 28.9, 0.5, 0.04, 0.3);
  F.wallText(c, 133, 2.3, 29.97, Math.PI, ['WORK FROM HOME', 'you will never leave'], 2.0, 0.5, '#d8d0b8', '#5a1010');

  // =====================================================================
  // MARKET HALL  (x 96–142, z 32–46)
  // =====================================================================
  const plate = col(0xeeeeea, 0.3), glassware = new THREE.MeshStandardMaterial({ color: 0xa8c8d0, roughness: 0.1, transparent: true, opacity: 0.5 });
  const candle = col(0xf0e4c8, 0.8), frame = col(0x222222, 0.5);
  const gondola = (x: number, z: number, len: number) => {
    w.box(m.white, x, 0.75, z, len, 1.5, 0.16, true, 1.5);
    for (const s of [-1, 1]) for (const y of [0.15, 0.6, 1.05]) {
      w.box(m.white, x, y, z + s * 0.36, len, 0.03, 0.56);
      let bx = x - len / 2 + 0.15;
      while (bx < x + len / 2 - 0.3) {
        const r = rnd();
        // kept low-poly: every shelf item is part of one merged mesh that is drawn every frame
        if (r < 0.22) { w.cyl(plate, bx + 0.12, y + 0.08, z + s * 0.36, 0.12, 0.13, 10); bx += 0.3; }
        else if (r < 0.4) { for (let j = 0; j < 2; j++) w.cyl(glassware, bx + 0.07 + j * 0.12, y + 0.08, z + s * (0.28 + j * 0.16), 0.045, 0.14, 6); bx += 0.32; }
        else if (r < 0.55) { for (let j = 0; j < 3; j++) w.cyl(candle, bx + 0.05 + j * 0.09, y + 0.06 + (j % 2) * 0.03, z + s * 0.36, 0.032, 0.12 + (j % 2) * 0.06, 6); bx += 0.33; }
        else { const bw = 0.25 + rnd() * 0.3; w.box(toyMats[(rnd() * 6) | 0], bx + bw / 2, y + 0.12, z + s * 0.36, bw, 0.22, 0.4); bx += bw + 0.05; }
      }
    }
  };
  for (const z of [35.5, 40.5]) { gondola(103, z, 7); gondola(119, z, 9); gondola(135, z, 7); }
  // rug rolls in a big bin
  w.box(m.cardboard, 112, 0.35, 44.4, 3.0, 0.7, 1.6, true, 0.7);
  const rugMats = [m.rugRed, m.fabricBlue, m.fabricBeige, m.fabricGreen];
  for (let i = 0; i < 9; i++) { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 1.8, 10), rugMats[i % 4]); r.position.set(110.9 + (i % 5) * 0.5, 0.95 + (i % 2) * 0.1, 44.4 + ((i >> 1) % 2 - 0.5) * 0.5); r.rotation.x = 0.25 * ((i % 3) - 1); r.castShadow = true; scene.add(r); }
  // picture frames leaning against the wall
  for (let i = 0; i < 6; i++) { const f = new THREE.Mesh(new THREE.BoxGeometry(0.8 + (i % 3) * 0.25, 0.6 + (i % 2) * 0.4, 0.04), frame); f.position.set(124 + i * 1.1, 0.45, 45.75); f.rotation.x = -0.12; scene.add(f); }
  w.addCollider(123.4, 130.6, 45.5, 46, 1.0);
  // potted plants
  const leaf = col(0x2f5a2a, 0.8), pot = col(0x8a4a2a, 0.9);
  for (const [x, z] of [[97.5, 33], [97.5, 45], [141, 33], [141, 45], [119, 44.8], [119, 38]]) {
    w.cyl(pot, x, 0.25, z, 0.25, 0.5, 10); w.addCollider(x - 0.3, x + 0.3, z - 0.3, z + 0.3, 0.5);
    for (let j = 0; j < 4; j++) { const l = new THREE.Mesh(new THREE.SphereGeometry(0.3, 6, 4), leaf); l.position.set(x + (rnd() - 0.5) * 0.3, 0.75 + j * 0.25, z + (rnd() - 0.5) * 0.3); l.scale.set(1, 0.7, 1); scene.add(l); }
  }
  // bulk bins and pallets
  for (const [x, z] of [[99, 38], [139, 38]]) { w.box(m.yellow, x, 0.4, z, 1.6, 0.8, 1.2, true, 0.8); for (let j = 0; j < 12; j++) w.box(toyMats[j % 6], x - 0.6 + (j % 4) * 0.4, 0.85, z - 0.4 + (j >> 2) * 0.4, 0.3, 0.12, 0.3); }
  F.pallet(c, 141, 41.5, 2); F.pallet(c, 97.5, 41.5, 1);
  F.cartStatic(c, 115.5, 38.2, 1); F.cartStatic(c, 116, 43, 2);
  F.wardrobe(c, 107.5, 45.6, 2, m.woodDark); F.wardrobe(c, 132, 45.6, 2, m.white);
  F.diningTable(c, 127.5, 42.6, 0, true);
  F.graffiti(c, 141.97, 1.7, 41.5, -Math.PI / 2, ['NO WAY OUT', 'THIS SIDE'], 2.4, 1.1);
  F.bloodDecal(c, 125, 39, 1.8, true); F.floorVeins(c, 136, 43, 2.2);

  return {
    pendants,
    patrol: [V(100, 0, 8.5), V(108, 0, 9.5), V(116, 0, 7), V(124, 0, 7), V(132, 0, 6.5), V(137, 0, 12),
      V(99, 0, 24), V(106, 0, 24), V(114, 0, 24), V(123, 0, 23), V(133, 0, 23), V(139, 0, 28.5),
      V(104, 0, 33.5), V(119, 0, 33.5), V(134, 0, 33.5), V(103, 0, 38), V(127, 0, 38), V(110, 0, 43), V(137, 0, 43)],
    lamps: [
      // only three real lights out here (each light costs every pixel on screen); the rest is dark
      [110, 9, 0xffe0b0, 1, "Children's"], [106, 24, 0xffd890, 1, 'Lighting'], [124, 39, 0xffe8c0, 1, 'Market'],
    ],
    spawns: {
      battery: [V(102, 0.84, 21), V(110, 0.84, 27), V(128, 0.92, 9.2), V(124, 0.78, 20.1), V(114, 0.53, 12.6), V(119, 0.05, 41.5)],
      medkit: [V(134, 0.92, 10.2), V(136, 0.78, 26.1), V(99, 0.82, 38), V(141, 0.05, 34.5)],
      gun: [V(138.5, 0.73, 28.9), V(110, 0.84, 21), V(122.5, 0.05, 12.5), V(102, 0.84, 27), V(130.5, 0.78, 26.8), V(117, 0.05, 33)],
      ammo: [V(136, 0.78, 20.3), V(128, 0.78, 20.3), V(139, 0.82, 38), V(97, 0.05, 16), V(112, 0.05, 6.5), V(135, 0.05, 15)],
      // each way out needs one thing from out here: the spare fuse, half of the safe code, a tape
      fuse: [V(102, 0.84, 21.35), V(110, 0.84, 26.65), V(127.6, 0.78, 20.2), V(124.3, 0.78, 25.9), V(114.4, 0.55, 12.9), V(134.2, 0.92, 9.2)],
      note: [V(123.4, 0.77, 19.9), V(114.0, 0.54, 12.1), V(110.6, 0.83, 21.3)],
      tape: [V(101.4, 0.84, 26.7), V(128.4, 0.92, 10.2), V(113.4, 0.55, 13.0), V(124.4, 0.78, 26.2)],
    },
  };
}

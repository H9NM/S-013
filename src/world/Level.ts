import * as THREE from 'three';
import { MAP, CELL, WALL_H, PART_H, COLS, ROWS, cellAt, WORLD_W, WORLD_D } from './MapData';
import { World, NAV_RES, NAV_W } from './World';
import type { Mats } from './Materials';
import { Door, DoorKind, HideSpot, Note } from './Entities';
import * as F from './Furniture';
import { buildEast, East } from './EastWing';
import { buildWing, Wing } from './NewWing';

export interface Lamp { light: THREE.PointLight; base: number; fixture: THREE.Mesh; area: string; flicker: number; }
export interface Level {
  world: World;
  doors: Door[];
  hides: HideSpot[];
  lamps: Lamp[];
  notes: Note[];
  spawns: { keycard: THREE.Vector3[]; fuse: THREE.Vector3[]; battery: THREE.Vector3[]; medkit: THREE.Vector3[] };
  patrol: THREE.Vector3[];
  staffPatrol: THREE.Vector3[];
  fuseBox: THREE.Vector3; breaker: THREE.Object3D; fuseSlot: THREE.Mesh; exitDoor: THREE.Vector3; exitLight: THREE.Mesh;
  playerStart: THREE.Vector3; monsterStart: THREE.Vector3;
  creepyCart: THREE.Object3D;
  staffLights: Lamp[];
  east: East;
  wing: Wing;
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export function buildLevel(scene: THREE.Scene, m: Mats, quality: number): Level {
  const w = new World(scene);
  const hides: HideSpot[] = []; const dyn: THREE.Object3D[] = [];
  const ctx: F.Ctx = { w, m, scene, hides, dyn };
  const doors: Door[] = [];
  const isStaff = (c: number) => c >= 22 && c <= 31;

  // ---------- floors & ceiling ----------
  w.box(m.floorWare, 22, -0.05, 9, 40, 0.1, 14);          // warehouse
  w.box(m.floorShow, 22, -0.05, 31, 40, 0.1, 30);         // showroom
  w.box(m.floorShow, 22, -0.05, 17, 40, 0.1, 2);          // doorway strip row 8
  w.box(m.floorStaff, 54, -0.05, 24, 20, 0.1, 44);        // staff wing
  w.box(m.ceiling, WORLD_W / 2, WALL_H + 0.05, WORLD_D / 2, WORLD_W, 0.1, WORLD_D);
  // outside: car park seen through the glass
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(120, 40), new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.position.set(32, -0.02, 68); scene.add(ground);
  for (let i = 0; i < 10; i++) { const line = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 4), new THREE.MeshBasicMaterial({ color: 0x55554a })); line.rotation.x = -Math.PI / 2; line.position.set(-4 + i * 3.2, 0, 56); scene.add(line); }
  for (const x of [-2, 20]) {
    w.cyl(m.metal, x, 3, 60, 0.08, 6, 8);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.15, 0.4), new THREE.MeshBasicMaterial({ color: 0xffb060 })); head.position.set(x, 6, 59.6); scene.add(head);
    const sl = new THREE.SpotLight(0xffa040, 40, 22, 0.7, 0.6, 1.5); sl.position.set(x, 6, 59.6); sl.target.position.set(x, 0, 57); scene.add(sl, sl.target);
  }

  // ---------- walls (row runs merged) ----------
  for (let r = 0; r < ROWS; r++) {
    let c = 0;
    while (c < COLS) {
      if (MAP[r][c] !== '#') { c++; continue; }
      let e = c; while (e + 1 < COLS && MAP[r][e + 1] === '#') e++;
      const x0 = c * CELL, x1 = (e + 1) * CELL, z0 = r * CELL;
      const mat = isStaff(c) && isStaff(e) ? m.wallStaff : m.wall;
      w.box(mat, (x0 + x1) / 2, WALL_H / 2, z0 + 1, x1 - x0, WALL_H, CELL, true, WALL_H + 2);
      c = e + 1;
    }
  }
  // partitions: thin display walls
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    if (MAP[r][c] !== 'p') continue;
    const horiz = cellAt(c - 1, r) === 'p' || cellAt(c + 1, r) === 'p';
    const cx = c * CELL + 1, cz = r * CELL + 1;
    if (horiz) w.box(m.partition, cx, PART_H / 2, cz, CELL, PART_H, 0.25, true);
    else w.box(m.partition, cx, PART_H / 2, cz, 0.25, PART_H, CELL, true);
  }
  // glass entrance
  for (let c = 0; c < COLS; c++) if (MAP[ROWS - 1][c] === 'G') {
    const cx = c * CELL + 1, z = (ROWS - 1) * CELL + 0.3;
    const glass = new THREE.Mesh(new THREE.BoxGeometry(CELL, 3, 0.05), m.glass); glass.position.set(cx, 1.5, z); scene.add(glass);
    w.box(m.black, c * CELL + 0.05, 1.5, z, 0.1, 3, 0.15);
    w.box(m.black, cx, 3.05, z, CELL, 0.12, 0.15);
    w.box(m.black, cx, WALL_H / 2 + 1.55, z, CELL, WALL_H - 3.1, 0.3);
    w.addCollider(c * CELL, c * CELL + CELL, (ROWS - 1) * CELL, ROWS * CELL, 0.35);
  }
  // chain on the glass doors
  w.box(m.metal, 7.5, 1.1, 46.2, 3.5, 0.06, 0.05);
  w.box(m.metal, 7.5, 1.0, 46.25, 0.2, 0.3, 0.12);

  // ---------- doors ----------
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const ch = MAP[r][c];
    if (ch !== 'D' && ch !== 'K' && ch !== 'H') continue;
    const kind: DoorKind = ch === 'K' ? 'key' : ch === 'H' ? 'secret' : 'normal';
    const axis: 'x' | 'z' = cellAt(c - 1, r) !== '#' && cellAt(c + 1, r) !== '#' ? 'x' : 'z';
    const cx = c * CELL + 1, cz = r * CELL + 1, half = 0.7, DH = 2.4;
    const wm = isStaff(c) ? m.wallStaff : m.wall;
    let pivot: THREE.Object3D, col;
    const panelMat = kind === 'key' ? m.metal : kind === 'secret' ? m.wallStaff : m.white;
    if (axis === 'x') {
      w.box(wm, cx, WALL_H / 2, cz - 1 + (1 - half) / 2, CELL, WALL_H, 1 - half, true, WALL_H + 2);
      w.box(wm, cx, WALL_H / 2, cz + 1 - (1 - half) / 2, CELL, WALL_H, 1 - half, true, WALL_H + 2);
      w.box(wm, cx, (WALL_H + DH) / 2, cz, CELL, WALL_H - DH, half * 2);
      pivot = new THREE.Object3D(); pivot.position.set(cx, 0, cz - half);
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.06, DH - 0.02, half * 2 - 0.02), panelMat); p.position.set(0, DH / 2, half); p.castShadow = true; pivot.add(p);
      const h = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.04, 0.12), m.metal); h.position.set(0, 1.0, half * 2 - 0.15); pivot.add(h);
      col = w.addCollider(cx - 0.08, cx + 0.08, cz - half, cz + half, DH, 'door', false);
    } else {
      w.box(wm, cx - 1 + (1 - half) / 2, WALL_H / 2, cz, 1 - half, WALL_H, CELL, true, WALL_H + 2);
      w.box(wm, cx + 1 - (1 - half) / 2, WALL_H / 2, cz, 1 - half, WALL_H, CELL, true, WALL_H + 2);
      w.box(wm, cx, (WALL_H + DH) / 2, cz, half * 2, WALL_H - DH, CELL);
      pivot = new THREE.Object3D(); pivot.position.set(cx - half, 0, cz);
      const p = new THREE.Mesh(new THREE.BoxGeometry(half * 2 - 0.02, DH - 0.02, 0.06), panelMat); p.position.set(half, DH / 2, 0); p.castShadow = true; pivot.add(p);
      const h = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.04, 0.16), m.metal); h.position.set(half * 2 - 0.15, 1.0, 0); pivot.add(h);
      col = w.addCollider(cx - half, cx + half, cz - 0.08, cz + 0.08, DH, 'door', false);
    }
    scene.add(pivot);
    let led: THREE.Mesh | undefined;
    if (kind === 'key') {
      // card readers on both faces
      led = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.12), m.redLamp.clone());
      const rd = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.22, 0.14), m.black);
      if (axis === 'x') { rd.position.set(cx, 1.3, cz + 0.85); led.position.set(cx, 1.48, cz + 0.85); }
      else { rd.position.set(cx + 0.85, 1.3, cz); led.position.set(cx + 0.85, 1.48, cz); }
      scene.add(rd, led);
      F.wallText(ctx, cx + (axis === 'x' ? -1.01 : 0), 2.0, cz + (axis === 'z' ? 1.01 : 0), axis === 'x' ? -Math.PI / 2 : 0, ['STAFF ONLY', 'keycard required'], 1.1, 0.4, '#b01818', '#ffffff');
    }
    const d = new Door(doors.length, kind, pivot, col, cx, cz, axis, led);
    // doorway nav cells (the strip between the side walls)
    const x0 = axis === 'x' ? cx - 1 : cx - half, x1 = axis === 'x' ? cx + 1 : cx + half;
    const z0 = axis === 'x' ? cz - half : cz - 1, z1 = axis === 'x' ? cz + half : cz + 1;
    for (let z = z0; z < z1 - 1e-6; z += NAV_RES) for (let x = x0; x < x1 - 1e-6; x += NAV_RES) {
      const i = w.navIndex(x + 0.01, z + 0.01); if (i >= 0 && w.height[i] < 0.3) { d.cells.push(i); w.doorCell[i] = d.id + 1; }
    }
    doors.push(d);
  }

  // ---------- emergency exit (south wall of the loading corridor) ----------
  const exitDoorMesh = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.3, 0.08), m.red); exitDoorMesh.position.set(57, 1.15, 45.97); scene.add(exitDoorMesh);
  w.box(m.metal, 57, 1.05, 45.9, 1.2, 0.06, 0.12);
  const exitLight = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.1), m.redLamp.clone()); exitLight.position.set(58.0, 1.5, 45.94); scene.add(exitLight);
  const es = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.3, 0.06), m.exitSign); es.position.set(57, 2.7, 45.95); scene.add(es);

  // ---------- section signs (landmarks) ----------
  F.sign(ctx, 11, 3.3, 19.5, 0, 'BEDROOMS', 'Section 2');
  F.sign(ctx, 32, 3.3, 19.5, 0, 'LIVING ROOMS', 'Section 3');
  F.sign(ctx, 29, 3.3, 31, 0, 'KITCHENS', 'Section 4');
  F.wallText(ctx, 59.6, 1.7, 45.94, Math.PI, ['EMERGENCY EXIT — NO KEY', 'opens when the east circuit has power', 'fuse panel + main breaker: electrical room'], 1.5, 0.5, '#f1f1e8', '#8b0f0f');
  F.sign(ctx, 8, 3.3, 37, 0, 'EXIT  /  TILLS', 'Main entrance — closed', '#c0392b');
  F.sign(ctx, 8, 3.3, 15, 0, 'WAREHOUSE', 'Aisles 1–6 · self serve');
  F.sign(ctx, 36, 3.3, 15, 0, 'WAREHOUSE', 'Aisles 7–12');
  F.wallText(ctx, 7.9, 2.6, 34.0 + 2.01, 0, ['S-013', 'welcome'], 2.2, 0.9, '#163b6e', '#f1c40f');
  // exit signs above showroom gaps
  for (const [x, z] of [[8, 16.95], [36, 16.95], [8, 36.95]] as const) { const e = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.28, 0.05), m.exitSign); e.position.set(x, 3.0, z); scene.add(e); }

  // ---------- graffiti, blood, signs of what happened here ----------
  F.graffiti(ctx, 4, 1.9, 36.03, 0, ['STAY', 'AWAY'], 2.4, 1.9);
  F.graffiti(ctx, 44.03, 1.8, 24, Math.PI / 2, ['GOOD', 'NIGHT...'], 2.6, 1.7);
  F.graffiti(ctx, 44.03, 2.0, 12, Math.PI / 2, [], 1.5, 1.5, 'smiley');
  F.graffiti(ctx, 2.03, 1.3, 40.5, Math.PI / 2, [], 1.6, 1.0, 'hand');
  F.graffiti(ctx, 28, 2.9, 18.03, 0, ["DON'T RUN"], 3.2, 0.9);
  F.graffiti(ctx, 42.0 - 0.03, 1.6, 26.6, -Math.PI / 2, ['IT HEARS YOU'], 1.9, 0.8);
  F.graffiti(ctx, 12, 1.4, 34.0 - 0.03 + 2.06, 0, [], 1.4, 0.9, 'hand');
  F.bloodDecal(ctx, 9, 38.5, 1.6); F.bloodDecal(ctx, 27.5, 31.4, 2.2, true); F.bloodDecal(ctx, 21, 13, 1.8);
  // roots creeping out of the staff corridor walls and floor
  for (const z of [4, 18, 27.5, 40]) F.veins(ctx, 44.03, 1.9, z, Math.PI / 2, 2.6, 3.8);
  for (const z of [12, 25, 40]) F.veins(ctx, 47.97, 1.9, z, -Math.PI / 2, 2.6, 3.8);
  F.floorVeins(ctx, 46, 16, 3.2); F.floorVeins(ctx, 46, 36, 3.6); F.floorVeins(ctx, 46, 44, 2.6);
  F.veins(ctx, 20, 1.9, 2.03, 0, 3.0, 3.8); F.veins(ctx, 38, 1.9, 2.03, 0, 2.6, 3.8); F.veins(ctx, 2.03, 1.9, 4.5, Math.PI / 2, 2.4, 3.8);
  // exposed pipes along the staff corridor and the warehouse ceiling
  F.pipes(ctx, 46, 2, 46, 46, [[-1.5, 3.75, 0.09], [-1.15, 3.9, 0.06], [1.55, 3.82, 0.12]]);
  F.pipes(ctx, 2, 2.8, 42, 2.8, [[0, 3.85, 0.14], [0.35, 3.98, 0.07]]);
  F.bloodDecal(ctx, 46, 29, 1.4); F.bloodDecal(ctx, 13, 42.5, 1.3); F.bloodDecal(ctx, 34, 31, 1.2);
  F.wayfinding(ctx, 34.0, 3.0, 26.4, Math.PI / 2, ['Showroom', 'Self-service', 'Check-outs']);
  { // a shopping cart on its side by the tills
    const tc = F.makeCart(m); tc.position.set(12.6, 0.3, 42.3); tc.rotation.set(0, 0.5, Math.PI / 2); scene.add(tc);
    w.addCollider(11.9, 13.3, 41.8, 42.8, 0.6);
  }

  // ---------- bedrooms ----------
  F.rug(ctx, 6, 22.5, 3.6, 3.4, m.carpet); F.rug(ctx, 14, 22.5, 3.6, 3.4, m.rugRed); F.rug(ctx, 4.5, 30.5, 3.4, 3.6, m.carpet); F.rug(ctx, 15, 31, 3.4, 3.4, m.carpet);
  F.bed(ctx, 6, 22, 0, m.fabricBlue);
  F.wardrobe(ctx, 2.4, 25.3, 1, m.woodLight);
  F.bed(ctx, 14, 22, 0, m.fabricBeige);
  F.wardrobe(ctx, 20.5, 25.0, 3, m.white);
  F.bed(ctx, 3.25, 30.5, 1, m.fabricGreen);
  F.wardrobe(ctx, 12, 33.6, 2, m.woodDark);
  F.bed(ctx, 15.5, 30.6, 0, m.fabricGrey);
  w.box(m.partition, 10, PART_H / 2, 22, 0.15, PART_H, 8, true);      // set dividers
  w.box(m.partition, 5.5, PART_H / 2, 27.6, 7, PART_H, 0.15, true);
  w.box(m.partition, 15.5, PART_H / 2, 29.1, 5, PART_H, 0.15, true);
  w.box(m.white, 8.3, 0.5, 26.5, 1.2, 1.0, 0.5, true);                 // dressers
  w.box(m.woodLight, 18.6, 0.45, 33.6, 1.6, 0.9, 0.5, true);
  F.floorLamp(ctx, 9.3, 31.5);

  // ---------- living rooms ----------
  F.rug(ctx, 27, 21.3, 4.4, 3.4, m.rugRed); F.rug(ctx, 37, 21.3, 4.2, 3.4, m.carpet); F.rug(ctx, 27, 25.8, 4, 2.8, m.carpet);
  F.sofa(ctx, 27, 19.0, 0, m.fabricGrey, 2.4); F.coffeeTable(ctx, 27, 20.9, 0); F.tvUnit(ctx, 27, 23.4, 2);
  F.armchair(ctx, 24.0, 21.2, 1, m.fabricBeige); F.floorLamp(ctx, 23.0, 18.8); F.bookshelf(ctx, 31.6, 18.25, 0);
  F.sofa(ctx, 37, 19.0, 0, m.fabricGreen, 2.2); F.coffeeTable(ctx, 37, 20.9, 0); F.armchair(ctx, 40.6, 21.2, 3, m.fabricGrey);
  F.bookshelf(ctx, 41.75, 24.5, 3); F.bookshelf(ctx, 33.5, 23.0, 1, 2.1);
  F.sofa(ctx, 27, 27.4, 2, m.fabricBlue, 2.4); F.coffeeTable(ctx, 27, 25.5, 0); F.floorLamp(ctx, 30, 27.5);

  // ---------- kitchens ----------
  F.kitchenRun(ctx, 24, 45.65, 2, 4.2, m.white); F.kitchenRun(ctx, 34, 45.65, 2, 4.2, m.woodLight);
  F.kitchenRun(ctx, 41.65, 38.5, 3, 4.2, m.fabricGreen);
  F.fridge(ctx, 19.4, 45.6, 2); F.fridge(ctx, 41.6, 42.6, 3);
  F.island(ctx, 29, 40.5, 0, m.woodDark); F.island(ctx, 37, 34.5, 1, m.white);
  F.diningTable(ctx, 22, 39, 0, true); F.diningTable(ctx, 31, 33, 0, true);
  w.box(m.partition, 22, PART_H / 2, 35.5, 8, PART_H, 0.15, true);

  // ---------- entrance & tills ----------
  F.counterDesk(ctx, 5.5, 40.5, 0, 3); F.counterDesk(ctx, 11, 40.5, 0, 3);
  F.cartStatic(ctx, 3.2, 44.6, 0); F.cartStatic(ctx, 3.9, 44.6, 0); F.cartStatic(ctx, 12.8, 44.3, 1);
  const creepyCart = F.makeCart(m); creepyCart.position.set(10, 0, 37.8); creepyCart.rotation.y = 0.6; scene.add(creepyCart);

  // ---------- warehouse ----------
  for (const z of [3.0, 7.5, 12.0]) { F.rack(ctx, 12, z, 0, 16); F.rack(ctx, 32, z, 0, 16); }
  F.pallet(ctx, 21.6, 9.8, 2); F.pallet(ctx, 40.8, 14.6, 1); F.pallet(ctx, 3.0, 9.8, 2); F.pallet(ctx, 22.4, 13.6, 1);
  F.cartStatic(ctx, 3.0, 14.8, 1);
  F.wallText(ctx, 2.02, 1.6, 6.0, Math.PI / 2, ['IT CANNOT SEE YOU IN THE DARK', 'IF YOU DO NOT SHOW IT A LIGHT'], 2.6, 0.6, '#5d5a52', '#2a0505');

  // ---------- staff: security office ----------
  F.desk(ctx, 61.2, 7, 3, 3);
  F.locker(ctx, 52.4, 2.35, 0, false); F.locker(ctx, 53.05, 2.35, 0, true); F.locker(ctx, 53.7, 2.35, 0, false);
  w.box(m.metal, 61.6, 0.65, 3.2, 0.7, 1.3, 1.6, true);
  w.box(m.screen, 61.98, 2.2, 7, 0.02, 0.9, 2.6);
  // ---------- electrical room ----------
  w.box(m.metal, 54, 1.0, 16.2, 3, 2.0, 1.6, true); w.box(m.metal, 54, 1.0, 24.0, 3, 2.0, 1.6, true);
  w.box(m.yellow, 54, 2.05, 16.2, 3.02, 0.1, 1.62); w.box(m.yellow, 54, 2.05, 24.0, 3.02, 0.1, 1.62);
  w.box(m.black, 61.7, 1.5, 20, 0.3, 1.4, 1.0, true);                // fuse panel
  const fuseSlot = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.12, 0.3), m.redLamp.clone()); fuseSlot.position.set(61.53, 1.5, 19.8); scene.add(fuseSlot);
  const breaker = new THREE.Object3D(); breaker.position.set(61.5, 1.5, 20.3);
  const lever = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.4, 0.06), m.red); lever.position.y = 0.18; breaker.add(lever); breaker.rotation.z = 0.7; scene.add(breaker);
  F.wallText(ctx, 61.54, 2.45, 20, -Math.PI / 2, ['MAIN BREAKER — EAST CIRCUIT', 'emergency exit maglock'], 1.4, 0.32, '#e0c020', '#111');
  F.locker(ctx, 50.35, 21.5, 1, true);
  // ---------- break room ----------
  F.diningTable(ctx, 56, 33, 0, true);
  F.fridge(ctx, 61.6, 29.2, 3);
  w.box(m.vending, 61.55, 0.95, 36.4, 0.85, 1.9, 1.0, true);
  F.locker(ctx, 50.35, 30.0, 1, true); F.locker(ctx, 50.35, 30.65, 1, false); F.locker(ctx, 50.35, 31.3, 1, false);
  F.armchair(ctx, 52.5, 36.8, 2, m.fabricBlue);
  // ---------- loading corridor ----------
  F.pallet(ctx, 52, 45, 2); F.pallet(ctx, 55, 41, 1); F.pallet(ctx, 45.5, 45.0, 1);

  const wing = buildWing(ctx);

  // ---------- lights ----------
  const lampDefs: [number, number, number, number, string][] = [
    [12, 9.5, 0xffd9a0, 1, 'Warehouse'], [32, 9.5, 0xffd9a0, 0, 'Warehouse'],
    [8, 22, 0xfff0d0, 1, 'Bedrooms'], [15, 30, 0xfff0d0, 0, 'Bedrooms'],
    [32, 22, 0xfff0d0, 1, 'Living rooms'], [28, 38, 0xfff0d0, 1, 'Kitchens'], [8, 41, 0xa0c0ff, 0, 'Entrance'],
    [46, 10, 0xcfe4ff, 1, 'Staff'], [46, 32, 0xcfe4ff, 0, 'Staff'], [46, 21, 0xcfe4ff, 0, 'Staff'], [56, 7, 0x80ffb0, 1, 'Staff'], [56, 20, 0xff3010, 1, 'Staff'],
    [56, 33, 0x9fb0ff, 0, 'Staff'], [54, 43, 0xe0ffe0, 1, 'Staff'],
    [69, 8, 0xffd9a0, 1, 'Restaurant'], [80, 13, 0xffd9a0, 0, 'Restaurant'], [90, 9, 0xd8ecff, 1, 'Kitchen'],
    [71, 25, 0xcfe4ff, 1, 'Corridor'], [88, 25, 0xffe2b0, 0, 'Office'],
    ...wing.lamps,
  ];
  const lamps: Lamp[] = [];
  for (const [x, z, col, prio, area] of lampDefs) {
    if (quality === 0 && prio === 0) continue;
    const fixture = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.06, 0.3), m.lampOn.clone());
    fixture.position.set(x, WALL_H - 0.05, z); scene.add(fixture);
    const light = new THREE.PointLight(col, 9, 15, 1.7); light.position.set(x, WALL_H - 0.4, z); scene.add(light);
    lamps.push({ light, base: light.intensity, fixture, area, flicker: 0 });
  }
  // warm display lamps left switched on in the room sets
  for (const [x, z] of [[30, 27.5], [9.3, 31.5], [23.0, 18.8]] as const) {
    if (quality === 0 && x !== 30) continue;
    const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.3, 12), new THREE.MeshStandardMaterial({ color: 0xffe2b0, emissive: 0xffb860, emissiveIntensity: 1.4 }));
    shade.position.set(x, 1.65, z); scene.add(shade);
    const light = new THREE.PointLight(0xffa050, 3.5, 8, 1.6); light.position.set(x, 1.5, z); scene.add(light);
    lamps.push({ light, base: light.intensity, fixture: shade, area: 'lamp', flicker: 0 });
  }
  // dead fluorescent fixtures for ceiling detail
  for (let x = 6; x < 42; x += 8) for (let z = 4; z < 46; z += 8) w.box(m.lampOff, x, WALL_H - 0.04, z, 1.2, 0.05, 0.3);

  const notes: Note[] = [
    { x: 5.0, y: 1.16, z: 40.5, title: 'Memo taped to the till', text: 'NIGHT CREW — Doors lock at 23:45. If you are still inside when the lights go out: do NOT run. It hears running. Day crew keeps leaving the staff keycard out on the shop floor again.' },
    { x: 8.3, y: 1.01, z: 26.5, title: 'Customer feedback card', text: '"There was a very tall man standing perfectly still inside the wardrobe display. Staff said nobody works that section. He did not blink." — Table 4, 19:52' },
    { x: 61.0, y: 0.78, z: 7.4, title: 'Security log', text: '22:10 — east circuit breaker blew. Emergency exit maglock has no power, exit stays sealed. Spare fuses are kept in security or the break room. WARNING: the breaker is LOUD when you throw it.' },
    { x: 56.3, y: 0.79, z: 33.1, title: 'Scratched into the table', text: 'IF IT SEES YOU GET IN, IT REMEMBERS WHERE. NEVER THE SAME HIDING PLACE TWICE. 6 AM. JUST MAKE IT TO 6 AM.' },
  ];
  for (const n of notes) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.01, 0.3), m.paper); p.position.set(n.x, n.y, n.z); p.rotation.y = 0.3; scene.add(p); }

  const spawns = {
    // the keycard lies out in the open, at about table height, somewhere in the showroom or warehouse
    keycard: [V(7.05, 0.58, 21.35), V(27.3, 0.47, 20.9), V(24.5, 0.94, 45.4), V(10, 0.27, 7.5), V(37.0, 0.95, 34.5), V(37.2, 0.47, 20.7), V(29, 0.95, 40.6), V(26, 0.27, 7.5), V(35.5, 0.27, 12)],
    fuse: [V(60.95, 0.78, 6.3), V(55.6, 0.79, 32.8), V(30, 0.27, 12.0), V(6.2, 1.17, 40.5), V(52, 1.56, 45)],
    battery: [V(15.05, 0.58, 21.35), V(37.2, 0.47, 20.7), V(29, 0.95, 40.6), V(18, 0.27, 3.0), V(26, 0.27, 7.5), V(21.6, 1.56, 9.8), V(46, 0.05, 20),
      V(61.4, 1.32, 3.2), V(41.4, 0.94, 37.5), V(9.4, 0.05, 44), V(3, 0.05, 36.5), V(35.5, 0.27, 12), V(16.4, 0.05, 28.2), V(60.6, 0.05, 29.4)],
    medkit: [V(61.5, 1.32, 2.7), V(18.6, 0.92, 33.6), V(56.4, 0.79, 33.3), V(21.6, 0.05, 14.8), V(36.9, 0.95, 34.0)],
  };
  const patrol = [V(8, 0, 5.2), V(30, 0, 5.2), V(22, 0, 9.5), V(8, 0, 14.3), V(38, 0, 14.3), V(5, 0, 19.5), V(12, 0, 25.8),
    V(18, 0, 28.0), V(8, 0, 33.5), V(25, 0, 30.5), V(35, 0, 24.5), V(39, 0, 30.0), V(24, 0, 42.5), V(35, 0, 41.5), V(8, 0, 38.5), V(12, 0, 44)];
  const staffPatrol = [V(46, 0, 4), V(46, 0, 20), V(46, 0, 37), V(56, 0, 10), V(57, 0, 20), V(58, 0, 31), V(54, 0, 43), ...wing.patrol];

  const east = buildEast(ctx);
  w.finalize();
  return {
    world: w, doors, hides, lamps, notes, spawns, patrol, staffPatrol,
    fuseBox: V(61.2, 1.5, 19.9), breaker, fuseSlot, exitDoor: V(57, 1.2, 45.5), exitLight, east, wing,
    playerStart: V(7.5, 0, 43.5), monsterStart: V(36, 0, 5.2), creepyCart,
    staffLights: lamps.filter((l) => l.area === 'Staff'),
  };
}
export { NAV_W };

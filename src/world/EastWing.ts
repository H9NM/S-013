import * as THREE from 'three';
import * as F from './Furniture';
import { WALL_H } from './MapData';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Everything the gameplay needs to know about the east wing and the underground level. */
export interface East {
  stairsDown: THREE.Vector3; stairsUp: THREE.Vector3;
  /** Where you arrive downstairs / upstairs. */
  arriveDown: THREE.Vector3; arriveUp: THREE.Vector3;
  safe: THREE.Vector3; safeDoor: THREE.Object3D;
  generator: THREE.Vector3; genLight: THREE.Mesh;
  car: THREE.Vector3; carMesh: THREE.Object3D; gate: THREE.Vector3; gateMesh: THREE.Object3D;
  timeClocks: THREE.Vector3[];
  vcr: THREE.Vector3; vcrScreen: THREE.Mesh;
  chair: THREE.Vector3; secretTv: THREE.Mesh;
  /** Lights that only come on once the generator runs. */
  basementLights: THREE.PointLight[]; basementFixtures: THREE.Mesh[];
  eastPatrol: THREE.Vector3[]; underPatrol: THREE.Vector3[];
  spawns: { battery: THREE.Vector3[]; medkit: THREE.Vector3[]; fuel: THREE.Vector3[]; tape: THREE.Vector3[]; codeNote: THREE.Vector3[] };
}

export function buildEast(c: F.Ctx): East {
  const { w, m, scene } = c;
  // ---------- floors / underground ceiling ----------
  w.box(m.carpet, 74, -0.05, 10, 20, 0.1, 16);          // restaurant
  w.box(m.floorStaff, 90, -0.05, 10, 8, 0.1, 16);       // cafeteria kitchen
  w.box(m.floorShow, 71, -0.05, 25, 14, 0.1, 10);       // back corridor
  w.box(m.carpet, 87, -0.05, 25, 14, 0.1, 10);          // manager's office
  w.box(m.floorWare, 79, -0.05, 39, 30, 0.1, 14);       // underground
  w.box(m.ceiling, 79, 3.05, 39, 30, 0.1, 14);          // low concrete ceiling downstairs
  for (const [x, z] of [[73, 19], [85, 9], [79, 25]]) w.box(m.floorShow, x, -0.05, z, 2, 0.1, 2); // doorway strips

  // ---------- restaurant ----------
  F.sign(c, 74, 3.3, 2.6, 0, 'RESTAURANT', 'Meatballs · hot dogs · coffee', '#f1c40f');
  let t = 0;
  for (const z of [5.5, 10.5, 15.2]) for (const x of [69, 75, 81]) { F.diningTable(c, x, z, 0, t % 3 === 1); t++; }
  F.counterDesk(c, 82.6, 4.8, 1, 5); // self-service line
  w.box(m.metal, 83.4, 1.6, 13.5, 0.6, 3.2, 4, true);                          // tray return rack
  for (let i = 0; i < 6; i++) w.box(m.white, 83.4, 0.5 + i * 0.45, 13.5, 0.55, 0.03, 3.8);
  F.graffiti(c, 64.03, 1.9, 14, Math.PI / 2, ['TABLE FOR', 'ONE?'], 2.4, 1.5);
  F.bloodDecal(c, 75, 8, 1.6, true); F.bloodDecal(c, 70, 13, 1.1);
  F.wallText(c, 74, 2.2, 17.97, Math.PI, ['TODAY: 13 SWEDISH-STYLE MEATBALLS', 'free refill · no staff on duty'], 2.6, 0.5, '#1d3557', '#f1c40f');
  // ---------- cafeteria kitchen ----------
  F.kitchenRun(c, 93.65, 5.5, 3, 4.2, m.metal); F.kitchenRun(c, 93.65, 12.5, 3, 4.2, m.metal);
  F.island(c, 89.5, 7, 1, m.metal); F.fridge(c, 93.6, 16.5, 3); F.fridge(c, 93.6, 2.6, 3);
  F.locker(c, 86.35, 15.5, 1, true); F.locker(c, 86.35, 2.8, 1, true);
  w.box(m.metal, 89.5, 3.6, 7, 2.2, 0.6, 1.2); // extractor hood
  F.floorVeins(c, 90, 12, 2.6);

  // ---------- back corridor + stairs down ----------
  const stairsDown = V(67, 0, 27);
  w.box(m.black, 67, -0.04, 27, 2, 0.04, 2);                             // the hole
  for (let i = 0; i < 6; i++) w.box(m.floorWare, 67, -0.2 - i * 0.3, 26.2 + i * 0.3, 1.6, 0.3, 0.3);
  w.box(m.metal, 66, 0.55, 27, 0.05, 1.1, 2); w.box(m.metal, 68, 0.55, 27, 0.05, 1.1, 2); w.box(m.metal, 67, 1.1, 28, 2, 0.05, 0.05);
  w.addCollider(65.9, 68.1, 26, 28.1, 1.1);
  F.wallText(c, 64.03, 2.2, 27, Math.PI / 2, ['▼ UNDERGROUND STORAGE', 'parking · deliveries'], 1.6, 0.45, '#222', '#e0c020');
  w.box(m.vending, 77.55, 0.95, 21.2, 0.85, 1.9, 1.0, true);
  F.locker(c, 77.65, 28.6, 3, true);
  F.pipes(c, 64, 21, 78, 21, [[0, 3.8, 0.1], [0.3, 3.95, 0.06]]);
  F.veins(c, 71, 1.9, 29.97, Math.PI, 2.6, 3.8);
  // ---------- manager's office ----------
  F.desk(c, 88, 22.6, 0, 1);
  F.bookshelf(c, 84, 29.7, 2); F.bookshelf(c, 91, 29.7, 2);
  F.wardrobe(c, 93.3, 21.8, 3, m.woodDark);
  F.sofa(c, 82, 28.6, 2, m.fabricGrey, 2.0);
  F.wallText(c, 87, 2.4, 20.03, 0, ['MANAGER', 'S-013'], 1.4, 0.5, '#d8d0b8', '#5a1010');
  // the safe (door hinges open on the left)
  const safe = V(93.4, 0.6, 26.5);
  w.box(m.black, 93.5, 0.6, 26.5, 0.9, 1.2, 0.9, true);
  const safeDoor = new THREE.Object3D(); safeDoor.position.set(93.03, 0.6, 26.95);
  const sd = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.0, 0.8), m.metal); sd.position.set(0, 0, -0.4); safeDoor.add(sd);
  const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.04, 16), m.yellow); dial.rotation.z = Math.PI / 2; dial.position.set(-0.04, 0.15, -0.4); safeDoor.add(dial);
  scene.add(safeDoor);

  // ---------- underground storage ----------
  const stairsUp = V(67, 0, 33);
  for (let i = 0; i < 5; i++) w.box(m.floorWare, 67, 0.15 + i * 0.3, 33.6 - i * 0.3, 1.6, 0.3, 0.3);
  w.box(m.metal, 66, 0.9, 33, 0.05, 1.8, 2); w.box(m.metal, 68, 0.9, 33, 0.05, 1.8, 2);
  w.addCollider(65.9, 68.1, 32, 34, 1.8);
  F.rack(c, 75, 35.4, 0, 6); F.rack(c, 85.5, 33.2, 0, 3);
  F.pallet(c, 71, 37.2, 2); F.pallet(c, 78.6, 37.3, 1); F.pallet(c, 76.5, 41, 2);
  F.locker(c, 64.35, 36.8, 1, true);
  F.pipes(c, 64, 33, 94, 33, [[0, 2.75, 0.12], [0.35, 2.85, 0.07]]);
  F.pipes(c, 78, 32, 78, 46, [[0.6, 2.8, 0.09]]);
  for (const [x, z, yw] of [[64.03, 41, Math.PI / 2], [79.97, 44, -Math.PI / 2], [86, 32.03, 0], [93.97, 35, -Math.PI / 2]] as const) F.veins(c, x, 1.5, z, yw, 2.8, 3);
  F.floorVeins(c, 72, 35, 3.4); F.floorVeins(c, 86, 44, 3); F.floorVeins(c, 79, 40, 2.4);
  F.graffiti(c, 76.03, 1.5, 43, Math.PI / 2, ['IT LIVES', 'DOWN HERE'], 2.4, 1.4);
  F.graffiti(c, 92, 1.6, 45.97, Math.PI, ['KEEP', 'THE LIGHT', 'ON IT'], 2.2, 1.6);
  // generator
  const generator = V(78.6, 0.6, 44.6);
  w.box(m.yellow, 78.6, 0.55, 44.8, 1.6, 1.1, 0.9, true);
  w.box(m.black, 78.6, 1.15, 44.8, 1.0, 0.12, 0.6); w.box(m.metal, 77.9, 0.7, 44.33, 0.3, 0.3, 0.05);
  const genLight = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.04), m.redLamp.clone()); genLight.position.set(79.2, 0.85, 44.33); scene.add(genLight);
  F.wallText(c, 78.6, 1.9, 45.97, Math.PI, ['GENERATOR — PARKING CIRCUIT', 'diesel · pull to start'], 1.6, 0.4, '#e0c020', '#111');
  // ---------- parking garage ----------
  for (const x of [84, 90]) for (const z of [36, 42.5]) w.box(m.floorWare, x, 1.5, z, 0.6, 3, 0.6, true);
  for (let i = 0; i < 4; i++) { const ln = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 4), new THREE.MeshBasicMaterial({ color: 0x8a8460 })); ln.rotation.x = -Math.PI / 2; ln.position.set(82 + i * 3.6, 0.01, 44); scene.add(ln); }
  // the manager's car, nose to the gate
  const car = V(87.2, 0, 39.2);
  const carMesh = new THREE.Group(); carMesh.position.copy(car);
  const paint = new THREE.MeshStandardMaterial({ color: 0x3a4a52, roughness: 0.35, metalness: 0.6 });
  const glassM = new THREE.MeshStandardMaterial({ color: 0x0b0f12, roughness: 0.05, metalness: 0.4 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.7, 1.8), paint); body.position.y = 0.6; carMesh.add(body);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.6, 1.6), glassM); cab.position.set(-0.2, 1.2, 0); carMesh.add(cab);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.06, 1.62), paint); roof.position.set(-0.2, 1.52, 0); carMesh.add(roof);
  for (const [x, z] of [[1.4, 0.85], [-1.4, 0.85], [1.4, -0.85], [-1.4, -0.85]]) { const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.25, 14), m.black); wh.rotation.x = Math.PI / 2; wh.position.set(x, 0.34, z); carMesh.add(wh); }
  for (const z of [0.6, -0.6]) { const hl = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.14, 0.35), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff2cc, emissiveIntensity: 0 })); hl.position.set(2.11, 0.68, z); hl.name = 'headlight'; carMesh.add(hl); }
  body.castShadow = cab.castShadow = true;
  scene.add(carMesh); w.addCollider(car.x - 2.1, car.x + 2.1, car.z - 0.9, car.z + 0.9, 1.55);
  // roller gate on the east wall
  const gate = V(93.6, 1.4, 39.2);
  const gateMesh = new THREE.Group();
  for (let i = 0; i < 14; i++) { const s = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.2, 3.6), m.metal); s.position.y = 0.1 + i * 0.2; gateMesh.add(s); }
  gateMesh.position.set(93.95, 0, 39.2); scene.add(gateMesh);
  F.wallText(c, 93.94, 3.0, 36.6, -Math.PI / 2, ['EXIT ▶', 'gate runs on the generator'], 1.4, 0.4, '#0a3', '#fff');
  // dark until the generator runs
  const basementLights: THREE.PointLight[] = [], basementFixtures: THREE.Mesh[] = [];
  for (const [x, z] of [[87, 39], [72, 35], [72, 44]] as const) {
    const fx = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.05, 0.25), Object.assign(m.lampOn.clone(), { emissiveIntensity: 0 })); fx.position.set(x, 2.98, z); scene.add(fx);
    const l = new THREE.PointLight(0xd8ecff, 7, 14, 1.7); l.position.set(x, 2.6, z); l.visible = false; scene.add(l);
    basementLights.push(l); basementFixtures.push(fx);
  }
  { const red = new THREE.PointLight(0xff2010, 1.4, 6, 1.8); red.position.set(67.2, 2.6, 34.5); scene.add(red);
    const rb = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.12, 0.1), m.redLamp); rb.position.set(67.2, 2.9, 32.08); scene.add(rb); }

  // ---------- the secret room ----------
  const chair = V(69, 0, 43.4);
  w.box(m.woodDark, 69, 0.45, 43.6, 0.5, 0.05, 0.5); w.box(m.woodDark, 69, 0.75, 43.85, 0.5, 0.6, 0.05);
  for (const [a, b] of [[-0.22, -0.22], [0.22, -0.22], [-0.22, 0.22], [0.22, 0.22]]) w.box(m.woodDark, 69 + a, 0.22, 43.6 + b, 0.04, 0.44, 0.04);
  w.box(m.black, 69, 0.4, 41.2, 0.8, 0.8, 0.6, true);
  const secretTv = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.45), new THREE.MeshStandardMaterial({ color: 0x111, emissive: 0x99aabb, emissiveIntensity: 0.6, map: staticTex() }));
  secretTv.position.set(69, 0.5, 41.51); scene.add(secretTv);
  { const l = new THREE.PointLight(0x9fb8d0, 1.6, 5, 1.6); l.position.set(69, 0.9, 42); scene.add(l); }
  F.wallText(c, 69, 1.9, 40.03, 0, ['WELCOME BACK', 'YOUR SHIFT STARTS NOW'], 2.0, 0.5, '#111', '#c8c8c8');

  // ---------- security office VCR ----------
  const vcr = V(61.2, 0.95, 6.3);
  w.box(m.black, 61.25, 0.82, 6.3, 0.42, 0.1, 0.32);
  const vcrScreen = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 0.85), new THREE.MeshStandardMaterial({ color: 0x050505, emissive: 0xffffff, emissiveIntensity: 0, map: staticTex() }));
  vcrScreen.position.set(61.96, 2.2, 7); vcrScreen.rotation.y = -Math.PI / 2; scene.add(vcrScreen);

  // ---------- time clocks (save points) ----------
  const clockAt = (x: number, z: number, yaw: number) => {
    const g = new THREE.Group(); g.position.set(x, 1.4, z); g.rotation.y = yaw;
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.46, 0.14), new THREE.MeshStandardMaterial({ color: 0x8a8070, roughness: 0.6 })); g.add(b);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.12), new THREE.MeshStandardMaterial({ color: 0x050505, emissive: 0x30ff70, emissiveIntensity: 0.9 })); face.position.set(0, 0.1, 0.071); g.add(face);
    const slot = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.02, 0.02), m.black); slot.position.set(0, -0.08, 0.071); g.add(slot);
    scene.add(g); return V(x, 1.4, z);
  };
  const timeClocks = [clockAt(50.08, 35.2, Math.PI / 2), clockAt(64.08, 23.2, Math.PI / 2), clockAt(71, 32.08, 0)];

  return {
    stairsDown, stairsUp, arriveDown: V(67, 0, 35.4), arriveUp: V(67, 0, 24.6),
    safe, safeDoor, generator, genLight, car, carMesh, gate, gateMesh, timeClocks, vcr, vcrScreen, chair, secretTv,
    basementLights, basementFixtures,
    eastPatrol: [V(70, 0, 8), V(80, 0, 12.5), V(72, 0, 17), V(90, 0, 10), V(70, 0, 22), V(75, 0, 29), V(86, 0, 26)],
    underPatrol: [V(70, 0, 35), V(79, 0, 36), V(79, 0, 42), V(85, 0, 34.5), V(92, 0, 44), V(83, 0, 40), V(92, 0, 34)],
    spawns: {
      battery: [V(69.4, 0.8, 5.4), V(89.5, 0.97, 7.6), V(77.4, 0.05, 25), V(88.3, 0.79, 22.5), V(71, 0.33, 37.2), V(92, 0.05, 35)],
      medkit: [V(81, 0.8, 15.3), V(93.5, 0.97, 12.8), V(85.5, 1.3, 33.2)],
      fuel: [V(91, 0.05, 17), V(83.2, 0.05, 45), V(71, 0.33, 37.2), V(76.5, 0.48, 41), V(56, 0.05, 44.5), V(40, 0.27, 12)],
      tape: [V(75.4, 0.8, 10.8), V(88.6, 0.79, 22.3), V(52.4, 0.05, 2.9), V(14.3, 0.47, 22.3), V(36.6, 0.95, 34.6), V(92.6, 0.05, 44.8), V(18, 0.27, 7.5), V(56.4, 0.79, 33.1)],
      codeNote: [V(81.2, 0.79, 10.4), V(61.4, 0.78, 3.6), V(27.3, 0.47, 20.6), V(89.1, 0.97, 7.4), V(53.6, 0.79, 32.6), V(9.6, 0.58, 21.4), V(70.4, 0.33, 37.4)],
    },
  };
}

function staticTex() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 96; const g = c.getContext('2d')!;
  for (let y = 0; y < 96; y += 2) for (let x = 0; x < 128; x += 2) { const v = Math.random() * 200; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, y, 2, 2); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
export { WALL_H };

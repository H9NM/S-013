import * as THREE from 'three';

/**
 * Shared pieces for the creatures: realistic flesh materials, organic geometry and a
 * stop-motion animation core (poses are held for whole frames, the body only moves
 * between frames, every frame is slightly "off", and joints occasionally snap).
 */

let cache: { skin: THREE.MeshStandardMaterial; dark: THREE.MeshBasicMaterial; tooth: THREE.MeshStandardMaterial; nail: THREE.MeshStandardMaterial } | null = null;

/** Wet, wrinkled, bloodless skin: mottled colour map + wrinkle bump map, slightly glossy. */
export function fleshMaterials() {
  if (cache) return cache;
  const S = 512;
  const col = document.createElement('canvas'); col.width = col.height = S; const g = col.getContext('2d')!;
  const bmp = document.createElement('canvas'); bmp.width = bmp.height = S; const b = bmp.getContext('2d')!;
  g.fillStyle = '#a69d95'; g.fillRect(0, 0, S, S);
  b.fillStyle = '#808080'; b.fillRect(0, 0, S, S);
  // mottling: bruised purples, jaundiced yellows, grey dead patches
  const blot = (x: number, y: number, r: number, c: string) => { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, c); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); };
  for (let i = 0; i < 90; i++) {
    const x = Math.random() * S, y = Math.random() * S, r = 10 + Math.random() * 60, k = Math.random();
    blot(x, y, r, k < 0.35 ? `rgba(90,50,70,${0.12 + Math.random() * 0.2})` : k < 0.6 ? `rgba(150,135,80,${0.1 + Math.random() * 0.15})` : k < 0.85 ? `rgba(60,55,55,${0.1 + Math.random() * 0.2})` : `rgba(110,30,25,${0.1 + Math.random() * 0.15})`);
  }
  for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(${40 + Math.random() * 60},${30 + Math.random() * 40},${30 + Math.random() * 40},${Math.random() * 0.12})`; g.fillRect(Math.random() * S, Math.random() * S, 1.5, 1.5); }
  // wrinkles: wavy horizontal creases, dark in colour, deep in the bump map
  for (let i = 0; i < 420; i++) {
    let x = Math.random() * S, y = Math.random() * S; const len = 6 + Math.random() * 28, a = (Math.random() - 0.5) * 1.6;
    g.strokeStyle = `rgba(50,38,36,${0.04 + Math.random() * 0.08})`; g.lineWidth = 0.6 + Math.random() * 0.6;
    b.strokeStyle = `rgba(20,20,20,${0.35 + Math.random() * 0.4})`; b.lineWidth = 1 + Math.random() * 1.6;
    g.beginPath(); b.beginPath(); g.moveTo(x, y); b.moveTo(x, y);
    for (let k = 0; k < 6; k++) { x += Math.cos(a) * len / 6; y += Math.sin(a) * len / 6 + (Math.random() - 0.5) * 3; g.lineTo(x, y); b.lineTo(x, y); }
    g.stroke(); b.stroke();
  }
  // veins
  for (let i = 0; i < 30; i++) {
    let x = Math.random() * S, y = Math.random() * S;
    g.strokeStyle = 'rgba(70,50,95,0.35)'; g.lineWidth = 1.2; b.strokeStyle = 'rgba(230,230,230,0.5)'; b.lineWidth = 2;
    g.beginPath(); b.beginPath(); g.moveTo(x, y); b.moveTo(x, y);
    for (let k = 0; k < 12; k++) { x += (Math.random() - 0.5) * 18; y += 4 + Math.random() * 10; g.lineTo(x, y); b.lineTo(x, y); }
    g.stroke(); b.stroke();
  }
  // pores / bumps
  for (let i = 0; i < 6000; i++) { b.fillStyle = Math.random() < 0.5 ? 'rgba(0,0,0,0.15)' : 'rgba(255,255,255,0.15)'; b.fillRect(Math.random() * S, Math.random() * S, 1.5, 1.5); }
  const tex = (c: HTMLCanvasElement, srgb: boolean) => { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1.5, 1.5); t.anisotropy = 4; return t; };
  const skin = new THREE.MeshStandardMaterial({ map: tex(col, true), bumpMap: tex(bmp, false), bumpScale: 2.2, roughness: 0.48, metalness: 0, color: 0xcfc9c3 });
  const dark = new THREE.MeshBasicMaterial({ color: 0x030202 });
  const tooth = new THREE.MeshStandardMaterial({ color: 0xb9ad8a, roughness: 0.35 });
  const nail = new THREE.MeshStandardMaterial({ color: 0x2a2018, roughness: 0.4 });
  cache = { skin, dark, tooth, nail };
  return cache;
}

/** Displaces vertices by a hash of their position: seams stay closed, every shape is lumpy and organic. */
export function lumpy<G extends THREE.BufferGeometry>(g: G, amt: number): G {
  const p = g.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3();
  const h = (x: number, y: number, z: number) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
  const k = (x: number) => Math.round(x * 1000) / 1000;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = h(k(v.x), k(v.y), k(v.z)) - 0.5, n2 = h(k(v.y), k(v.z), k(v.x)) - 0.5, n3 = h(k(v.z), k(v.x), k(v.y)) - 0.5;
    p.setXYZ(i, v.x + n * amt * 2, v.y + n2 * amt, v.z + n3 * amt * 2);
  }
  g.computeVertexNormals(); return g;
}

export const capsule = (r: number, l: number, mat: THREE.Material, lump = 0.22) => {
  const m = new THREE.Mesh(lumpy(new THREE.CapsuleGeometry(r, l, 4, 10), r * lump), mat); m.castShadow = true; return m;
};
export const blob = (r: number, mat: THREE.Material, lump = 0.2) => {
  const m = new THREE.Mesh(lumpy(new THREE.SphereGeometry(r, 14, 10), r * lump), mat); m.castShadow = true; return m;
};

type Spike = { j: THREE.Object3D; ax: 'x' | 'y' | 'z'; v: number; t: number };

/** Base for both creatures: animation state the AI drives, plus stop-motion stepping. */
export abstract class StopMotionModel {
  root = new THREE.Group();
  head = new THREE.Object3D(); jaw = new THREE.Object3D();
  phase = 0; run = 0; search = 0; attack = 0; duck = 0; jawOpen = 0; t = 0;
  headYaw = 0; headPitch = 0; targetHeadYaw = 0; targetHeadPitch = 0;
  /** Movement multiplier read by the AI: 0 while frozen mid-pose, >1 when it lurches to catch up. */
  speedMul = 1;
  /** Set when a bone-crack twitch happens (the AI plays the sound). */
  cracked = false;
  abstract readonly eyeH: number;
  abstract readonly headH: number;
  glowMat: THREE.SpriteMaterial;
  protected joints: THREE.Object3D[] = [];
  private held: number[] = []; private holdT = 0;
  private spike: Spike | null = null; private spikeCD = 2; private lurchT = 0;
  private placePos = new THREE.Vector3(); private placeYaw = 0; private placed = false;

  constructor() {
    const gc = document.createElement('canvas'); gc.width = gc.height = 64; const gx = gc.getContext('2d')!;
    const grd = gx.createRadialGradient(32, 32, 0, 32, 32, 32); grd.addColorStop(0, 'rgba(255,240,210,1)'); grd.addColorStop(0.15, 'rgba(255,210,150,0.6)'); grd.addColorStop(1, 'rgba(255,140,60,0)');
    gx.fillStyle = grd; gx.fillRect(0, 0, 64, 64);
    this.glowMat = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(gc), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false });
  }

  /** Where the AI says the body is; shown only on stop-motion frames. */
  place(pos: THREE.Vector3, yaw: number) {
    this.placePos.copy(pos); this.placeYaw = yaw;
    if (!this.placed) { this.placed = true; this.root.position.copy(pos); this.root.rotation.y = yaw; }
  }

  /** Joints that can snap to impossible angles: [joint, axis, value]. */
  protected abstract spikeOptions(): [THREE.Object3D, 'x' | 'y' | 'z', number][];
  /** Extra per-frame value to hold (e.g. body height). */
  protected abstract heldExtra(set?: number): number;

  protected stopMotion(dt: number) {
    const J = this.joints;
    this.holdT -= dt;
    if (this.holdT > 0 && this.held.length) {
      let k = 0; for (const j of J) j.rotation.set(this.held[k++], this.held[k++], this.held[k++]);
      this.heldExtra(this.held[k]);
    } else {
      // a new frame: the puppet has been moved by hand, never quite exactly
      const amp = 0.03 + this.attack * 0.04;
      this.held.length = 0;
      for (const j of J) {
        j.rotation.x += (Math.random() - 0.5) * amp; j.rotation.y += (Math.random() - 0.5) * amp; j.rotation.z += (Math.random() - 0.5) * amp;
        this.held.push(j.rotation.x, j.rotation.y, j.rotation.z);
      }
      this.held.push(this.heldExtra());
      // shot "on twos" at 12 fps, sometimes a frame is held longer
      this.holdT = (1 / (this.attack > 0.5 ? 15 : 12)) * (Math.random() < 0.18 ? 2 : 1);
      if (this.placed) { this.root.position.copy(this.placePos); this.root.rotation.y = this.placeYaw + (Math.random() - 0.5) * 0.04; }
      // sometimes it simply stops, mid-step, then lurches on
      const freezeChance = (0.035 + this.search * 0.05) * (1 - this.attack) * (this.run > 0.5 ? 0.5 : 1);
      if (Math.random() < freezeChance) { this.holdT = 0.25 + Math.random() * 0.75; this.speedMul = 0; this.lurchT = 0.35 + this.holdT * 0.5; }
      else if (this.speedMul === 0) this.speedMul = 1.7;
    }
    if (this.holdT <= 0 || this.speedMul !== 0) { this.lurchT -= dt; if (this.lurchT <= 0 && this.speedMul > 1) this.speedMul = 1; }
    // twitches: a joint snaps to an impossible angle for a moment
    this.spikeCD -= dt;
    if (!this.spike && this.spikeCD <= 0) {
      this.spikeCD = (0.6 + Math.random() * 3.2) / (1 + this.run * 1.5 + this.search);
      const opts = this.spikeOptions();
      const [j, ax, v] = opts[(Math.random() * opts.length) | 0];
      this.spike = { j, ax, v, t: 0.06 + Math.random() * (Math.random() < 0.3 ? 0.9 : 0.18) };
      this.cracked = Math.abs(v) > 0.8;
    }
    if (this.spike) { this.spike.j.rotation[this.spike.ax] += this.spike.v; this.spike.t -= dt; if (this.spike.t <= 0) this.spike = null; }
  }

  protected trackHead(dt: number) {
    this.headYaw += (this.targetHeadYaw - this.headYaw) * Math.min(1, dt * 4);
    this.headPitch += (this.targetHeadPitch - this.headPitch) * Math.min(1, dt * 4);
  }

  /** Eyes: shut and dark while it wanders, opening (and catching light) when it hunts. */
  protected eyeGlow() {
    this.glowMat.opacity = Math.min(1, 0.22 + this.run * 0.6 + this.attack * 0.4 + this.search * 0.15) * (Math.sin(this.t * 0.7) > 0.97 ? 0.2 : 1);
  }

  abstract update(dt: number, speed: number): void;
}

export const rnd = (a: number, b: number) => a + Math.random() * (b - a);
export const sign = () => (Math.random() < 0.5 ? -1 : 1);

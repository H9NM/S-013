import * as THREE from 'three';
import { StopMotionModel, fleshMaterials, capsule, blob, rnd, sign } from './Flesh';
import { TallManModel } from './TallManModel';

/**
 * THE NIGHT EMPLOYEE: the same starved grey flesh, shrunk to human height and stuffed into
 * a torn yellow staff polo and work trousers. A name tag that reads "HELLO, MY NAME IS ____".
 * It carries a flashlight — you see it coming, and it sees you.
 */
export class EmployeeModel extends TallManModel {
  readonly S = 0.64;
  light: THREE.SpotLight;
  lens: THREE.Mesh;
  get eyeH() { return (this.hipH + 1.15 - this.duck * 0.6) * this.S; }
  get headH() { return (2.9 - this.duck * 0.7) * this.S; }
  constructor() {
    super();
    this.root.scale.setScalar(this.S);
    const shirt = new THREE.MeshStandardMaterial({ color: 0xc9a313, roughness: 0.85, map: dirt('#c9a313') });
    const pants = new THREE.MeshStandardMaterial({ color: 0x1c2030, roughness: 0.9 });
    // polo shirt: loose shells over the chest and belly, short sleeves
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.62, 4, 12), shirt); torso.position.set(0, 0.5, -0.01); torso.scale.set(1.1, 1, 0.68); torso.castShadow = true; this.spine.add(torso);
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.02, 6, 12), shirt); collar.rotation.x = Math.PI / 2 + 0.3; collar.position.set(0.02, 0.92, 0.02); this.spine.add(collar);
    for (const sh of this.shoulders) { const sl = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.065, 0.3, 10), shirt); sl.position.y = -0.12; sh.add(sl); }
    const tag = new THREE.Mesh(new THREE.PlaneGeometry(0.11, 0.05), new THREE.MeshStandardMaterial({ map: nameTag(), roughness: 0.5 })); tag.position.set(0.08, 0.68, 0.13); tag.rotation.x = -0.15; this.spine.add(tag);
    // trousers
    const seat = new THREE.Mesh(new THREE.SphereGeometry(0.19, 12, 8), pants); seat.scale.set(1.1, 0.7, 0.85); this.hips.add(seat);
    for (const t of this.thighs) { const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.075, 0.92, 10), pants); leg.position.y = -0.47; t.add(leg); }
    for (const s of this.shins) { const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.86, 10), pants); leg.position.y = -0.47; s.add(leg); }
    // flashlight in the right hand
    const hand = this.elbows[1];
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.03, 0.3, 10), new THREE.MeshStandardMaterial({ color: 0x111111, metalness: 0.6, roughness: 0.4 }));
    body.position.set(0, -0.72, 0.1); body.rotation.x = Math.PI / 2; hand.add(body);
    this.lens = new THREE.Mesh(new THREE.CircleGeometry(0.034, 12), new THREE.MeshBasicMaterial({ color: 0xfff4d8 })); this.lens.position.set(0, -0.72, 0.255); hand.add(this.lens);
    this.light = new THREE.SpotLight(0xfff0d0, 40, 22, 0.42, 0.55, 1.6);
    this.light.position.set(0, -0.72, 0.26); hand.add(this.light);
    const tgt = new THREE.Object3D(); tgt.position.set(0, -0.9, 3); hand.add(tgt); this.light.target = tgt;
  }
  update(dt: number, speed: number) {
    super.update(dt, speed);
    // the arm with the light is held out in front, sweeping
    const sw = Math.sin(this.t * 0.9) * 0.25 * (1 - this.attack);
    this.shoulders[1].rotation.x = -1.25 + this.run * 0.25 + this.search * 0.15; this.shoulders[1].rotation.y = sw;
    this.elbows[1].rotation.x = -0.25;
    // cheap bulb: it stutters
    this.light.intensity = Math.random() < 0.015 ? 4 : 40;
  }
}

/**
 * THE CUSTOMER: a showroom mannequin. Glossy, jointed, faceless. It only moves when nobody is
 * looking. Each time you look back it is closer, and in a slightly different pose.
 */
export class MannequinModel extends StopMotionModel {
  readonly eyeH = 1.68; readonly headH = 1.72;
  hips = new THREE.Object3D(); chest = new THREE.Object3D(); neck = new THREE.Object3D();
  arms: THREE.Object3D[] = []; fore: THREE.Object3D[] = []; legs: THREE.Object3D[] = []; shins: THREE.Object3D[] = [];
  private posed = -1;
  constructor() {
    super();
    const pl = new THREE.MeshStandardMaterial({ color: 0x9c958b, roughness: 0.38, metalness: 0.0, map: dirt('#d8d0c2', true) });
    const joint = new THREE.MeshStandardMaterial({ color: 0x8c8378, roughness: 0.4, metalness: 0.3 });
    const { dark, tooth } = fleshMaterials();
    const seg = (r0: number, r1: number, l: number) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, l, 16), pl); m.castShadow = true; return m; };
    const ball = (r: number) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), joint); return m; };
    this.root.add(this.hips); this.hips.position.y = 0.98;
    const pelvis = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 12), pl); pelvis.scale.set(1.05, 0.62, 0.72); this.hips.add(pelvis);
    for (const s of [-1, 1]) {
      const leg = new THREE.Object3D(); leg.position.set(s * 0.09, -0.04, 0); this.hips.add(leg); leg.add(ball(0.06));
      const th = seg(0.075, 0.055, 0.44); th.position.y = -0.24; leg.add(th);
      const sh = new THREE.Object3D(); sh.position.y = -0.47; leg.add(sh); sh.add(ball(0.05));
      const cf = seg(0.05, 0.035, 0.42); cf.position.y = -0.23; sh.add(cf);
      const ft = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, 0.22), pl); ft.position.set(0, -0.45, 0.06); sh.add(ft);
      this.legs.push(leg); this.shins.push(sh);
    }
    this.hips.add(this.chest); this.chest.position.y = 0.08;
    const waist = seg(0.11, 0.14, 0.22); waist.position.y = 0.12; this.chest.add(waist);
    const ribs = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 12), pl); ribs.scale.set(1.1, 1.25, 0.72); ribs.position.y = 0.38; this.chest.add(ribs);
    // a crack across the chest, dark inside
    const crack = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.006), dark); crack.position.set(0.04, 0.42, 0.125); crack.rotation.z = -0.6; this.chest.add(crack);
    for (const s of [-1, 1]) {
      const a = new THREE.Object3D(); a.position.set(s * 0.21, 0.52, 0); this.chest.add(a); a.add(ball(0.05));
      const up = seg(0.045, 0.038, 0.3); up.position.y = -0.17; a.add(up);
      const el = new THREE.Object3D(); el.position.y = -0.33; a.add(el); el.add(ball(0.038));
      const lo = seg(0.036, 0.028, 0.28); lo.position.y = -0.16; el.add(lo);
      const hand = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.15, 0.025), pl); hand.position.y = -0.37; el.add(hand);
      for (let f = 0; f < 4; f++) { const fg = seg(0.007, 0.006, 0.08); fg.position.set((f - 1.5) * 0.014, -0.47, 0); el.add(fg); }
      this.arms.push(a); this.fore.push(el);
    }
    this.neck.position.y = 0.62; this.chest.add(this.neck);
    const nk = seg(0.04, 0.045, 0.12); nk.position.y = 0.05; this.neck.add(nk);
    this.head.position.y = 0.12; this.neck.add(this.head);
    // a smooth egg with no face... until the lower half drops open
    const top = new THREE.Mesh(new THREE.SphereGeometry(0.11, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.62), pl); top.scale.set(0.9, 1.25, 1); top.position.y = 0.1; this.head.add(top);
    const inner = new THREE.Mesh(new THREE.SphereGeometry(0.095, 12, 10), dark); inner.scale.set(0.85, 1.15, 0.9); inner.position.y = 0.08; this.head.add(inner);
    for (let i = 0; i < 18; i++) { const t = new THREE.Mesh(new THREE.ConeGeometry(0.006, rnd(0.02, 0.035), 4), tooth); const a = (i / 17 - 0.5) * 2.4; t.position.set(Math.sin(a) * 0.088, 0.03, Math.cos(a) * 0.088); t.rotation.x = Math.PI; this.head.add(t); }
    this.jaw.position.set(0, 0.04, -0.03); this.head.add(this.jaw);
    const lower = new THREE.Mesh(new THREE.SphereGeometry(0.11, 20, 10, 0, Math.PI * 2, Math.PI * 0.62, Math.PI * 0.38), pl); lower.scale.set(0.9, 1.25, 1); lower.position.set(0, 0.06, 0.03); this.jaw.add(lower);
    for (let i = 0; i < 18; i++) { const t = new THREE.Mesh(new THREE.ConeGeometry(0.006, rnd(0.02, 0.035), 4), tooth); const a = (i / 17 - 0.5) * 2.4; t.position.set(Math.sin(a) * 0.085, 0.0, Math.cos(a) * 0.085 + 0.03); this.jaw.add(t); }
    for (const s of [-1, 1]) { const e = new THREE.Sprite(this.glowMat); e.scale.setScalar(0.04); e.position.set(s * 0.035, 0.12, 0.1); this.head.add(e); }
    this.joints = [this.hips, this.chest, this.neck, this.head, this.jaw, ...this.arms, ...this.fore, ...this.legs, ...this.shins];
  }
  protected heldExtra(set?: number) { if (set !== undefined) this.hips.position.y = set; return this.hips.position.y; }
  protected spikeOptions(): [THREE.Object3D, 'x' | 'y' | 'z', number][] { return [[this.head, 'z', sign() * rnd(0.6, 1.2)], [this.neck, 'y', sign() * rnd(1.5, 2.6)]]; }
  /** A new frozen pose: reaching, tilted, mid-stride. Never the same twice. */
  pose(reach: number) {
    const r = () => (Math.random() - 0.5);
    this.hips.position.y = 0.98 - Math.random() * 0.06;
    this.chest.rotation.set(0.1 + r() * 0.3 + reach * 0.25, r() * 0.5, r() * 0.25);
    this.neck.rotation.set(r() * 0.4, r() * 0.8, r() * 0.9);
    this.head.rotation.set(r() * 0.4, r() * 0.6, r() * 1.4);
    for (let i = 0; i < 2; i++) {
      this.arms[i].rotation.set(-0.2 - Math.random() * 1.2 - reach * 1.1, r() * 0.4, (i ? -1 : 1) * (0.1 + Math.random() * 0.4));
      this.fore[i].rotation.set(-Math.random() * 0.9, 0, 0);
      const st = r() * 0.9; this.legs[i].rotation.set(i ? st : -st, 0, 0); this.shins[i].rotation.set(Math.random() * 0.5, 0, 0);
    }
    this.jaw.rotation.x = this.jawOpen * 0.9;
  }
  /** Only animates when frozen=false (it is never seen moving). */
  frozen = true;
  update(dt: number, speed: number) {
    this.t += dt;
    if (this.attack > 0.5) {
      // mouth splits open, arms out
      this.jaw.rotation.x = this.jawOpen * 0.9;
      for (const a of this.arms) a.rotation.x = -1.5; this.head.rotation.x = -0.2;
      if (Math.random() < dt * 14) this.head.rotation.z = (Math.random() - 0.5) * 0.6;
      this.root.position.copy((this as any).placePos ?? this.root.position);
    } else if (!this.frozen) {
      const step = Math.floor(this.t * 6);
      if (step !== this.posed) { this.posed = step; this.pose(Math.min(1, speed / 3)); }
      this.root.position.copy((this as any).placePos); this.root.rotation.y = (this as any).placeYaw;
    }
    this.glowMat.opacity = this.attack > 0.5 ? 1 : 0;
  }
}

/**
 * THE UNKNOWN: nothing but a shape where the dark is thicker. A tall outline with two
 * pinpoints for eyes. It hates light.
 */
export class UnknownModel extends TallManModel {
  shade: THREE.MeshBasicMaterial;
  constructor() {
    super();
    this.root.scale.setScalar(0.82);
    this.shade = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.85, depthWrite: true });
    this.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && !this.eyes.includes(m)) { m.material = this.shade; m.castShadow = false; }
    });
    this.eyeMat.color.setHex(0xffffff); this.eyeMat.emissive.setHex(0xffffff);
    for (const e of this.eyes) e.scale.setScalar(1.6);
    this.glowMat.color.setHex(0xdfe8ff);
  }
  get eyeH() { return (this.hipH + 1.15 - this.duck * 0.6) * 0.82; }
  get headH() { return (2.9 - this.duck * 0.7) * 0.82; }
  update(dt: number, speed: number) {
    super.update(dt, speed);
    this.eyeMat.emissiveIntensity = 2.5; this.glowMat.opacity = 0.9;
  }
}

function dirt(base: string, plastic = false) {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d')!;
  g.fillStyle = base; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 40; i++) {
    const x = Math.random() * 256, y = Math.random() * 256, r = 6 + Math.random() * 40;
    const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, plastic ? 'rgba(80,70,60,0.25)' : `rgba(${Math.random() < 0.4 ? '90,20,15' : '40,30,20'},0.35)`); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  if (plastic) for (let i = 0; i < 25; i++) { g.strokeStyle = 'rgba(40,35,30,0.4)'; g.lineWidth = 0.7; g.beginPath(); let x = Math.random() * 256, y = Math.random() * 256; g.moveTo(x, y); for (let k = 0; k < 5; k++) { x += (Math.random() - 0.5) * 20; y += (Math.random() - 0.5) * 20; g.lineTo(x, y); } g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function nameTag() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 58; const g = c.getContext('2d')!;
  g.fillStyle = '#f4f1e8'; g.fillRect(0, 0, 128, 58); g.fillStyle = '#1d3557'; g.fillRect(0, 0, 128, 18);
  g.fillStyle = '#fff'; g.font = 'bold 11px sans-serif'; g.fillText('HELLO, MY NAME IS', 6, 13);
  g.strokeStyle = '#222'; g.lineWidth = 2; g.beginPath(); g.moveTo(10, 44); g.lineTo(118, 44); g.stroke();
  g.fillStyle = '#7a1010'; g.font = 'italic 16px serif'; g.fillText('you', 50, 40);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

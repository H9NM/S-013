import * as THREE from 'three';
import { StopMotionModel, fleshMaterials, capsule, blob, lumpy, rnd, sign } from './Flesh';

/**
 * "The Tall Man" (~3.1 m): naked, starved, grey wrinkled flesh. Bones push through the skin,
 * one arm is far too long and bends twice, the head is lopsided with sunken eyes and a grin
 * that splits the face. Animated like a stop-motion puppet.
 */
export class TallManModel extends StopMotionModel {
  hips = new THREE.Object3D(); spine = new THREE.Object3D(); neck = new THREE.Object3D();
  thighs: THREE.Object3D[] = []; shins: THREE.Object3D[] = [];
  shoulders: THREE.Object3D[] = []; elbows: THREE.Object3D[] = []; fingers: THREE.Object3D[][] = [];
  /** Extra joint on the over-long left arm (a second elbow). */
  wrist2 = new THREE.Object3D();
  eyes: THREE.Mesh[] = [];
  eyeMat: THREE.MeshStandardMaterial;
  twitch = 0; calm = 1;
  readonly hipH = 1.92;
  get eyeH() { return this.hipH + 1.15 - this.duck * 0.6; }
  get headH() { return 2.9 - this.duck * 0.7; }

  constructor() {
    super();
    const { skin, dark, tooth, nail } = fleshMaterials();
    this.eyeMat = new THREE.MeshStandardMaterial({ color: 0xd8d0b8, emissive: 0xfff0d0, emissiveIntensity: 0.6, roughness: 0.1 });

    this.root.add(this.hips); this.hips.position.y = this.hipH;
    const pelvis = blob(0.15, skin); pelvis.scale.set(1.25, 0.7, 0.75); this.hips.add(pelvis);
    for (const s of [-1, 1]) { const crest = blob(0.05, skin); crest.position.set(s * 0.15, 0.06, 0.04); this.hips.add(crest); } // hip bones
    // legs: impossibly long and thin, one shorter so it lists
    for (const s of [-1, 1]) {
      const short = s < 0 ? 0.06 : 0;
      const thigh = new THREE.Object3D(); thigh.position.set(s * 0.12, -0.04, 0); this.hips.add(thigh);
      const tm = capsule(0.055, 0.82 - short, skin, 0.3); tm.position.y = -0.47; thigh.add(tm);
      const quad = blob(0.07, skin, 0.15); quad.scale.set(0.9, 3.2, 1); quad.position.set(0, -0.32, 0.01); thigh.add(quad);
      const shin = new THREE.Object3D(); shin.position.y = -0.94 + short; thigh.add(shin);
      const sm = capsule(0.034, 0.82, skin, 0.35); sm.position.y = -0.47; shin.add(sm);
      const calf = blob(0.048, skin, 0.15); calf.scale.set(0.9, 3, 1); calf.position.set(0, -0.3, -0.015); shin.add(calf);
      const knee = blob(0.065, skin); knee.scale.set(1, 1.25, 1.15); shin.add(knee);
      const foot = new THREE.Mesh(lumpy(new THREE.BoxGeometry(0.08, 0.045, 0.36, 2, 1, 4), 0.012), skin); foot.position.set(0, -0.95, 0.12); foot.castShadow = true; shin.add(foot);
      for (let k = 0; k < 4; k++) { const toe = capsule(0.01, 0.09 + Math.random() * 0.04, skin); toe.rotation.x = Math.PI / 2 + 0.2; toe.position.set((k - 1.5) * 0.022, -0.965, 0.33); shin.add(toe); }
      this.thighs.push(thigh); this.shins.push(shin);
    }
    // torso: belly sucked in under the ribs, every rib visible, vertebrae down the back, a hunch
    this.hips.add(this.spine); this.spine.position.y = 0.05;
    const belly = capsule(0.085, 0.32, skin, 0.3); belly.position.y = 0.25; belly.scale.set(1, 1, 0.55); this.spine.add(belly);
    const chest = capsule(0.14, 0.32, skin, 0.15); chest.position.set(0, 0.64, -0.02); chest.scale.set(1.05, 1, 0.5); this.spine.add(chest);
    for (let i = 0; i < 7; i++) {
      const rib = new THREE.Mesh(new THREE.TorusGeometry(0.15 - i * 0.004, 0.012, 5, 14, Math.PI * 1.05), skin);
      rib.position.set(0, 0.46 + i * 0.065, 0.025); rib.rotation.set(-0.32, 0, -Math.PI * 0.025); rib.scale.set(1.15, 0.5, 0.85); rib.castShadow = true;
      this.spine.add(rib);
    }
    for (let i = 0; i < 11; i++) { const v = blob(0.022, skin); v.position.set(0, 0.12 + i * 0.08, -0.085 - Math.sin(i / 10 * Math.PI) * 0.03); v.scale.set(1, 0.7, 1); this.spine.add(v); }
    const hump = blob(0.15, skin); hump.position.set(0.05, 0.86, -0.12); hump.scale.set(1.2, 0.9, 0.8); this.spine.add(hump);
    for (const s of [-1, 1]) { const clav = capsule(0.016, 0.2, skin); clav.rotation.z = Math.PI / 2 + s * 0.15; clav.position.set(s * 0.13, 0.86, 0.07); this.spine.add(clav); }
    // arms: the left one is far too long and bends in a place an arm should not
    for (const s of [-1, 1]) {
      const left = s < 0, L = left ? 1.18 : 0.92;
      const sh = new THREE.Object3D(); sh.position.set(s * 0.26, left ? 0.8 : 0.9, 0); this.spine.add(sh);
      sh.add(blob(0.062, skin));
      const um = capsule(0.034, 0.78 * L, skin, 0.3); um.position.y = -0.43 * L; sh.add(um);
      const bic = blob(0.045, skin, 0.15); bic.scale.set(0.9, 3.4, 0.9); bic.position.y = -0.25 * L; sh.add(bic);
      const el = new THREE.Object3D(); el.position.y = -0.86 * L; sh.add(el);
      el.add(blob(0.045, skin));
      const fm = capsule(0.027, 0.74 * L, skin, 0.3); fm.position.y = -0.41 * L; el.add(fm);
      let handParent: THREE.Object3D = el, handY = -0.8 * L;
      if (left) {
        this.wrist2.position.y = -0.8 * L; el.add(this.wrist2);
        this.wrist2.add(blob(0.038, skin));
        const seg = capsule(0.023, 0.34, skin); seg.position.y = -0.2; this.wrist2.add(seg);
        handParent = this.wrist2; handY = -0.4;
      }
      const hand = new THREE.Object3D(); hand.position.y = handY; handParent.add(hand);
      const palm = new THREE.Mesh(lumpy(new THREE.BoxGeometry(0.08, 0.14, 0.028, 2, 3, 1), 0.008), skin); palm.position.y = -0.05; palm.castShadow = true; hand.add(palm);
      const fl: THREE.Object3D[] = [];
      const nf = left ? 5 : 4; // an extra finger on one hand
      for (let f = 0; f < nf; f++) {
        const fj = new THREE.Object3D(); fj.position.set((f - (nf - 1) / 2) * 0.019, -0.11, 0); hand.add(fj);
        const len = 0.28 + (f === 1 || f === 2 ? 0.08 : 0) + Math.random() * 0.06;
        const fg = capsule(0.0085, len, skin, 0.3); fg.position.y = -len / 2 - 0.02; fj.add(fg);
        for (let k = 1; k < 3; k++) { const kn = blob(0.012, skin); kn.position.y = -len * k / 3; fj.add(kn); } // knuckles
        const n = new THREE.Mesh(new THREE.ConeGeometry(0.009, 0.055, 5), nail); n.position.y = -len - 0.045; n.rotation.x = Math.PI; fj.add(n);
        fl.push(fj);
      }
      this.shoulders.push(sh); this.elbows.push(el); this.fingers.push(fl);
    }
    // neck: too long, stringy tendons, bent forward so the head hangs off it
    this.neck.position.set(0.02, 0.95, 0.03); this.spine.add(this.neck);
    const nm = capsule(0.038, 0.32, skin, 0.35); nm.position.set(0, 0.17, 0.03); nm.rotation.x = 0.2; this.neck.add(nm);
    for (const s of [-1, 1]) { const ten = capsule(0.011, 0.3, skin); ten.position.set(s * 0.028, 0.16, 0.055); ten.rotation.set(0.25, 0, s * 0.2); this.neck.add(ten); }
    this.head.position.set(0, 0.34, 0.07); this.neck.add(this.head);
    // head: long lopsided skull, hollow cheeks, sunken sockets (one larger and lower)
    const skull = new THREE.Mesh(lumpy(new THREE.SphereGeometry(0.15, 24, 18), 0.018), skin); skull.scale.set(0.8, 1.5, 0.95); skull.position.y = 0.14; skull.rotation.z = 0.08; skull.castShadow = true; this.head.add(skull);
    const brow = blob(0.06, skin); brow.scale.set(1.9, 0.5, 0.8); brow.position.set(0, 0.215, 0.1); this.head.add(brow);
    for (const s of [-1, 1]) {
      const cheek = blob(0.03, skin); cheek.scale.set(1, 1.6, 0.7); cheek.position.set(s * 0.085, 0.1, 0.095); this.head.add(cheek);
      const big = s < 0, sy = big ? 0.155 : 0.185, ss = big ? 1.35 : 0.95;
      const socket = new THREE.Mesh(new THREE.SphereGeometry(0.04 * ss, 10, 8), dark); socket.position.set(s * 0.05, sy, 0.108); socket.scale.set(1, 1.25, 0.6); this.head.add(socket);
      // the eyes are tiny wet pinpoints deep in the sockets
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.0075 * ss, 8, 8), this.eyeMat); eye.position.set(s * 0.05, sy - 0.006, 0.128); this.head.add(eye); this.eyes.push(eye);
      const glow = new THREE.Sprite(this.glowMat); glow.scale.setScalar(0.09 * ss); glow.position.set(s * 0.05, sy - 0.006, 0.14); this.head.add(glow);
    }
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), dark); nose.scale.set(1.2, 0.8, 0.6); nose.position.set(0, 0.11, 0.135); this.head.add(nose);
    // jaw hinged under the cheekbones; opens far too wide
    this.jaw.position.set(0, 0.04, 0.02); this.head.add(this.jaw);
    const jm = new THREE.Mesh(lumpy(new THREE.SphereGeometry(0.1, 12, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), 0.006), skin); jm.scale.set(0.92, 1.9, 1.0); jm.position.set(0, 0.0, 0.03); jm.castShadow = true; this.jaw.add(jm);
    const inner = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), dark); inner.position.set(0, -0.02, 0.055); inner.scale.set(1, 1.15, 0.7); this.head.add(inner);
    // teeth: too many, crooked, a full row top and bottom (a permanent grin)
    for (let i = 0; i < 15; i++) { const t = new THREE.Mesh(new THREE.ConeGeometry(0.0055, rnd(0.022, 0.045), 4), tooth); const a = (i - 7) / 7; t.position.set(a * 0.075, 0.012, 0.112 - a * a * 0.035); t.rotation.set(Math.PI + rnd(-0.3, 0.3), 0, rnd(-0.3, 0.3)); this.jaw.add(t); }
    for (let i = 0; i < 15; i++) { const t = new THREE.Mesh(new THREE.ConeGeometry(0.0055, rnd(0.02, 0.04), 4), tooth); const a = (i - 7) / 7; t.position.set(a * 0.075, 0.045, 0.11 - a * a * 0.035); t.rotation.z = rnd(-0.3, 0.3); this.head.add(t); }
    this.joints = [this.hips, this.spine, this.neck, this.head, this.jaw, this.wrist2, ...this.thighs, ...this.shins, ...this.shoulders, ...this.elbows, ...this.fingers.flat()];
  }

  protected heldExtra(set?: number) { if (set !== undefined) this.hips.position.y = set; return this.hips.position.y; }
  protected spikeOptions(): [THREE.Object3D, 'x' | 'y' | 'z', number][] {
    return [
      [this.head, 'z', sign() * rnd(0.9, 1.6)], [this.head, 'y', sign() * rnd(1.2, 2.0)], [this.neck, 'x', -rnd(0.7, 1.2)],
      [this.shoulders[Math.random() < 0.5 ? 0 : 1], 'z', sign() * rnd(0.9, 1.7)], [this.elbows[Math.random() < 0.5 ? 0 : 1], 'x', rnd(0.7, 1.3)],
      [this.spine, 'z', rnd(-0.35, 0.35)], [this.jaw, 'x', rnd(0.9, 1.2)],
    ];
  }

  /** speed: current ground speed (m/s). Drives the procedural gait. */
  update(dt: number, speed: number) {
    this.t += dt;
    const stride = 1.35 + this.run * 0.9;
    this.phase += (speed / stride) * Math.PI * dt;
    const moving = Math.min(1, speed / 1.2);
    const ph = this.phase, R = this.run, S = this.search, A = this.attack, D = this.duck;
    const swing = (0.42 + R * 0.35) * moving;
    for (let i = 0; i < 2; i++) {
      const p = ph + i * Math.PI;
      this.thighs[i].rotation.x = -Math.sin(p) * swing - D * 0.5;
      this.shins[i].rotation.x = Math.max(0, Math.sin(p - Math.PI / 2)) * (0.6 + R * 0.6) * moving + D * 0.9;
    }
    this.hips.position.y = this.hipH - Math.abs(Math.cos(ph)) * 0.06 * moving - D * 0.3;
    this.spine.rotation.x = 0.14 + R * 0.45 + S * 0.25 + D * 0.55 + A * 0.25 + Math.sin(this.t * 1.3) * 0.015;
    this.spine.rotation.z = Math.sin(ph) * 0.04 * moving + Math.sin(this.t * 0.7) * 0.02 + 0.05;
    for (let i = 0; i < 2; i++) {
      const s = i === 0 ? -1 : 1, p = ph + i * Math.PI;
      const walkSwing = Math.sin(p + Math.PI) * 0.3 * moving;
      const runReach = -0.7 - Math.sin(p) * 0.4;
      let sx = walkSwing * (1 - R) + runReach * R * moving + 0.08;
      sx = sx * (1 - A) + -1.55 * A;
      if (S > 0 && i === 1) sx = sx * (1 - S) + (-0.9 + Math.sin(this.t * 2) * 0.2) * S;
      this.shoulders[i].rotation.x = sx;
      this.shoulders[i].rotation.z = s * (0.12 + R * 0.2 + A * 0.15);
      this.elbows[i].rotation.x = -(0.15 + R * 0.6 + A * 0.2 + Math.sin(this.t * 3 + i) * 0.03);
      if (i === 0) { this.wrist2.rotation.x = 0.55 + R * 0.3 - A * 1.1 + Math.sin(this.t * 1.7) * 0.12; this.wrist2.rotation.z = 0.25 - A * 0.2; }
      for (const f of this.fingers[i]) f.rotation.x = -0.2 - A * 0.6 + Math.sin(this.t * 6 + i * 2 + f.position.x * 50) * 0.08 * (1 + A * 3);
    }
    this.twitch -= dt;
    if (this.twitch < -2 - Math.random() * 4) this.twitch = 0.12;
    const tw = this.twitch > 0 ? 0.5 : 0;
    this.trackHead(dt);
    this.neck.rotation.set(-this.spine.rotation.x * 0.7 + this.headPitch * 0.4, this.headYaw * 0.4, 0);
    this.head.rotation.set(this.headPitch * 0.6, this.headYaw * 0.6, tw * 0.6 + Math.sin(this.t * 0.5) * 0.06 + S * 0.25);
    this.jaw.rotation.x = this.jawOpen * 0.9 + Math.sin(this.t * 2.2) * 0.02;
    this.stopMotion(dt);
    this.eyeMat.emissiveIntensity = 0.4 + R * 1.2 + A * 1.6;
    this.eyeGlow();
  }
}

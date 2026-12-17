import * as THREE from 'three';
import { StopMotionModel, fleshMaterials, capsule, blob, lumpy, rnd, sign } from './Flesh';

/**
 * "The Crawler": a starved thing on all fours. Its arms are longer than its body and fold
 * up above it like a spider's legs; the head is far too big, wrinkled, eyes sewn-shut slits
 * over a wide wet grin. It moves low and fast, in the same stop-motion stutter.
 */
export class CrawlerModel extends StopMotionModel {
  body = new THREE.Object3D(); neck = new THREE.Object3D();
  shoulders: THREE.Object3D[] = []; elbows: THREE.Object3D[] = [];
  hipsJ: THREE.Object3D[] = []; knees: THREE.Object3D[] = [];
  readonly bodyH = 0.72;
  get eyeH() { return 1.0 + this.attack * 0.35; }
  get headH() { return 1.05 + this.attack * 0.35; }

  constructor() {
    super();
    const { skin, dark, tooth, nail } = fleshMaterials();
    this.root.add(this.body); this.body.position.y = this.bodyH;
    // torso: horizontal, sagging belly, spine ridge and ribs showing on the sides
    const torso = capsule(0.17, 0.7, skin, 0.2); torso.rotation.x = Math.PI / 2 - 0.25; torso.position.set(0, 0.1, -0.05); torso.scale.set(1.1, 1, 0.8); this.body.add(torso);
    const pelvis = blob(0.16, skin); pelvis.scale.set(1.2, 0.8, 1); pelvis.position.set(0, -0.02, -0.5); this.body.add(pelvis);
    for (let i = 0; i < 12; i++) { const v = blob(0.025, skin); v.position.set(0, 0.03 + i * 0.03 + 0.16, -0.5 + i * 0.085); this.body.add(v); }
    for (let i = 0; i < 6; i++) for (const s of [-1, 1]) {
      const rib = capsule(0.012, 0.22, skin); rib.position.set(s * 0.17, 0.12 + i * 0.018, -0.12 + i * 0.075); rib.rotation.set(0.1, 0, s * 0.35); this.body.add(rib);
    }
    // arms (front): up and out from the shoulders, elbows high above the back, hands on the floor ahead
    for (const s of [-1, 1]) {
      const sh = new THREE.Object3D(); sh.position.set(s * 0.2, 0.22, 0.32); this.body.add(sh);
      sh.add(blob(0.07, skin));
      const up = capsule(0.04, 0.55, skin, 0.3); up.position.y = -0.32; sh.add(up);
      const el = new THREE.Object3D(); el.position.y = -0.64; sh.add(el);
      el.add(blob(0.05, skin));
      const fo = capsule(0.032, 1.15, skin, 0.3); fo.position.y = -0.62; el.add(fo);
      const hand = new THREE.Object3D(); hand.position.y = -1.22; el.add(hand);
      const palm = new THREE.Mesh(lumpy(new THREE.BoxGeometry(0.09, 0.03, 0.12, 2, 1, 2), 0.01), skin); palm.castShadow = true; hand.add(palm);
      for (let f = 0; f < 4; f++) { // long fingers splayed on the floor
        const len = rnd(0.16, 0.24), fg = capsule(0.009, len, skin); fg.rotation.x = Math.PI / 2; fg.rotation.z = (f - 1.5) * 0.35; fg.position.set((f - 1.5) * 0.035, -0.01, 0.06 + len / 2); hand.add(fg);
        const n = new THREE.Mesh(new THREE.ConeGeometry(0.008, 0.04, 4), nail); n.rotation.x = Math.PI / 2; n.position.set((f - 1.5) * 0.035 + Math.sin((f - 1.5) * 0.35) * len, -0.012, 0.08 + len); hand.add(n);
      }
      this.shoulders.push(sh); this.elbows.push(el);
    }
    // legs (rear): folded like a frog's, knees up above the body
    for (const s of [-1, 1]) {
      const hp = new THREE.Object3D(); hp.position.set(s * 0.15, 0, -0.55); this.body.add(hp);
      const th = capsule(0.05, 0.5, skin, 0.3); th.position.y = -0.3; hp.add(th);
      const kn = new THREE.Object3D(); kn.position.y = -0.6; hp.add(kn);
      kn.add(blob(0.055, skin));
      const sh = capsule(0.035, 0.78, skin, 0.3); sh.position.y = -0.42; kn.add(sh);
      const foot = new THREE.Mesh(lumpy(new THREE.BoxGeometry(0.08, 0.04, 0.26, 2, 1, 3), 0.01), skin); foot.position.set(0, -0.84, 0.08); foot.castShadow = true; kn.add(foot);
      this.hipsJ.push(hp); this.knees.push(kn);
    }
    // neck and the head: huge, bald, deeply wrinkled, eyes shut, grinning
    this.neck.position.set(0, 0.2, 0.48); this.body.add(this.neck);
    const nm = capsule(0.07, 0.18, skin, 0.3); nm.rotation.x = 1.0; nm.position.set(0, 0.07, 0.08); this.neck.add(nm);
    this.head.position.set(0, 0.16, 0.2); this.neck.add(this.head);
    const skull = new THREE.Mesh(lumpy(new THREE.SphereGeometry(0.2, 26, 20), 0.03), skin); skull.scale.set(1.0, 1.05, 0.95); skull.position.set(0, 0.1, -0.02); skull.castShadow = true; this.head.add(skull);
    const brow = blob(0.08, skin); brow.scale.set(2.1, 0.55, 0.9); brow.position.set(0, 0.13, 0.14); this.head.add(brow);
    for (const s of [-1, 1]) {
      // shut eyes: swollen lids pressed together over hollow sockets
      const socket = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), dark); socket.scale.set(1.2, 0.8, 0.5); socket.position.set(s * 0.075, 0.07, 0.165); this.head.add(socket);
      const lid = blob(0.042, skin, 0.15); lid.scale.set(1.25, 0.65, 0.55); lid.position.set(s * 0.075, 0.072, 0.172); this.head.add(lid);
      const slit = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.004, 0.01), dark); slit.position.set(s * 0.075, 0.068, 0.195); slit.rotation.z = s * 0.15; this.head.add(slit);
      const glow = new THREE.Sprite(this.glowMat); glow.scale.setScalar(0.06); glow.position.set(s * 0.075, 0.068, 0.2); this.head.add(glow); // a glint when the lids part
      const cheek = blob(0.05, skin); cheek.scale.set(1, 1.4, 0.8); cheek.position.set(s * 0.13, -0.03, 0.12); this.head.add(cheek);
      const ear = blob(0.03, skin); ear.scale.set(0.5, 1.4, 1); ear.position.set(s * 0.2, 0.06, 0); this.head.add(ear);
    }
    const nose = blob(0.035, skin); nose.scale.set(0.9, 1.4, 0.8); nose.position.set(0, 0.0, 0.2); this.head.add(nose);
    for (const s of [-1, 1]) { const nos = new THREE.Mesh(new THREE.SphereGeometry(0.008, 6, 4), dark); nos.position.set(s * 0.012, -0.035, 0.215); this.head.add(nos); }
    // a wide grin that runs almost ear to ear
    this.jaw.position.set(0, -0.07, 0.04); this.head.add(this.jaw);
    const jm = new THREE.Mesh(lumpy(new THREE.SphereGeometry(0.15, 14, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), 0.01), skin); jm.scale.set(1.05, 0.9, 1.0); jm.castShadow = true; this.jaw.add(jm);
    const mouth = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 6), dark); mouth.scale.set(1.15, 0.35, 0.7); mouth.position.set(0, -0.075, 0.07); this.head.add(mouth);
    for (let i = 0; i < 22; i++) {
      const a = (i - 10.5) / 10.5, x = a * 0.13, z = 0.155 - a * a * 0.07;
      const top = new THREE.Mesh(new THREE.ConeGeometry(0.007, rnd(0.025, 0.04), 4), tooth); top.position.set(x, -0.07, z); top.rotation.set(Math.PI + rnd(-0.2, 0.2), 0, rnd(-0.2, 0.2)); this.head.add(top);
      const bot = new THREE.Mesh(new THREE.ConeGeometry(0.007, rnd(0.022, 0.04), 4), tooth); bot.position.set(x, 0.0, z - 0.04); bot.rotation.z = rnd(-0.2, 0.2); this.jaw.add(bot);
    }
    // the grin's corners pull up into the cheeks
    for (const s of [-1, 1]) { const c = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.008, 0.02), dark); c.position.set(s * 0.15, -0.05, 0.1); c.rotation.set(0, s * 0.8, s * 0.5); this.head.add(c); }
    this.joints = [this.body, this.neck, this.head, this.jaw, ...this.shoulders, ...this.elbows, ...this.hipsJ, ...this.knees];
  }

  protected heldExtra(set?: number) { if (set !== undefined) this.body.position.y = set; return this.body.position.y; }
  protected spikeOptions(): [THREE.Object3D, 'x' | 'y' | 'z', number][] {
    return [
      [this.head, 'z', sign() * rnd(1.0, 2.2)], [this.head, 'y', sign() * rnd(0.8, 1.4)], [this.neck, 'x', rnd(-0.9, 0.6)],
      [this.elbows[Math.random() < 0.5 ? 0 : 1], 'z', sign() * rnd(0.8, 1.4)], [this.body, 'z', rnd(-0.4, 0.4)], [this.jaw, 'x', rnd(0.7, 1.0)],
    ];
  }

  update(dt: number, speed: number) {
    this.t += dt;
    const stride = 0.9 + this.run * 0.5;
    this.phase += (speed / stride) * Math.PI * dt;
    const moving = Math.min(1, speed / 0.8);
    const ph = this.phase, R = this.run, S = this.search, A = this.attack;
    // body: low and level, dropping lower when it runs; it rears up to attack
    this.body.position.y = this.bodyH - R * 0.12 + A * 0.35 + Math.abs(Math.sin(ph)) * 0.04 * moving;
    this.body.rotation.x = -A * 0.6 + S * 0.1 + Math.sin(this.t * 1.1) * 0.02;
    this.body.rotation.z = Math.sin(ph) * 0.06 * moving;
    // arms: diagonal gait (left arm with right leg), elbows folding up high on every lift
    for (let i = 0; i < 2; i++) {
      const s = i === 0 ? -1 : 1, p = ph + i * Math.PI, lift = Math.max(0, Math.sin(p + Math.PI / 2)) * moving;
      this.shoulders[i].rotation.set(-0.3 + Math.sin(p) * 0.4 * moving - A * 0.9, 0, s * (2.25 + lift * 0.25) + A * s * -0.3);
      this.elbows[i].rotation.set(0, 0, -s * (1.95 + lift * 0.35) + A * s * 0.6);
    }
    for (let i = 0; i < 2; i++) {
      const s = i === 0 ? -1 : 1, p = ph + (1 - i) * Math.PI, lift = Math.max(0, Math.sin(p + Math.PI / 2)) * moving;
      this.hipsJ[i].rotation.set(0.5 + Math.sin(p) * 0.35 * moving + A * 0.5, 0, s * (1.95 + lift * 0.2));
      this.knees[i].rotation.set(0, 0, -s * (1.75 + lift * 0.3));
    }
    // head: held up, looking ahead; when it searches it sweeps low over the floor
    this.trackHead(dt);
    this.neck.rotation.set(-0.15 + A * 0.5 + S * 0.25 + this.headPitch * 0.3, this.headYaw * 0.5, 0);
    this.head.rotation.set(this.headPitch * 0.5 - S * 0.1, this.headYaw * 0.5, Math.sin(this.t * 0.6) * 0.15 + S * 0.35);
    this.jaw.rotation.x = 0.05 + this.jawOpen * 0.75 + Math.sin(this.t * 2.6) * 0.02;
    this.stopMotion(dt);
    this.eyeGlow();
    this.glowMat.opacity *= R > 0.4 || A > 0.3 ? 1 : 0.15; // the lids only part when it hunts
  }
}

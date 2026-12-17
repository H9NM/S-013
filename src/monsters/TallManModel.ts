import * as THREE from 'three';

/** Procedural, articulated 3D model for "The Tall Man" (~3.1 m tall, emaciated, too-long arms). */
export class TallManModel {
  root = new THREE.Group();
  hips = new THREE.Object3D(); spine = new THREE.Object3D(); neck = new THREE.Object3D(); head = new THREE.Object3D(); jaw = new THREE.Object3D();
  thighs: THREE.Object3D[] = []; shins: THREE.Object3D[] = [];
  shoulders: THREE.Object3D[] = []; elbows: THREE.Object3D[] = []; fingers: THREE.Object3D[][] = [];
  eyes: THREE.Mesh[] = [];
  eyeMat: THREE.MeshStandardMaterial;
  glowMat: THREE.SpriteMaterial;
  // animation state
  phase = 0; run = 0; search = 0; attack = 0; duck = 0; jawOpen = 0; twitch = 0; t = 0;
  headYaw = 0; headPitch = 0; targetHeadYaw = 0; targetHeadPitch = 0;
  readonly hipH = 1.92;
  // jerky, unpredictable animation: poses are held and snapped, with random twitches
  private joints: THREE.Object3D[] = []; private held: number[] = []; private holdT = 0;
  private spike: { j: THREE.Object3D; ax: 'x' | 'y' | 'z'; v: number; t: number } | null = null;
  private spikeCD = 2; private lurchT = 0;
  /** Movement multiplier read by the AI: 0 while frozen mid-pose, >1 when it lurches to catch up. */
  speedMul = 1;
  /** Set when a bone-crack twitch happens (the AI plays the sound). */
  cracked = false;
  calm = 1;

  constructor() {
    const skinTex = skinTexture();
    const skin = new THREE.MeshStandardMaterial({ map: skinTex, color: 0xb8b2a8, roughness: 0.75, metalness: 0, flatShading: true });
    const cloth = new THREE.MeshStandardMaterial({ color: 0x1c1b1e, roughness: 0.95, flatShading: true });
    const dark = new THREE.MeshStandardMaterial({ color: 0x050404, roughness: 1 });
    this.eyeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff4d8, emissiveIntensity: 1.6 });
    const gc = document.createElement('canvas'); gc.width = gc.height = 64; const gx = gc.getContext('2d')!;
    const grd = gx.createRadialGradient(32, 32, 0, 32, 32, 32); grd.addColorStop(0, 'rgba(255,240,200,1)'); grd.addColorStop(0.15, 'rgba(255,200,120,0.7)'); grd.addColorStop(1, 'rgba(255,120,40,0)');
    gx.fillStyle = grd; gx.fillRect(0, 0, 64, 64);
    this.glowMat = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(gc), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false });
    const cap = (r: number, l: number, mat: THREE.Material) => { const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, l, 1, 5), mat); m.castShadow = true; return m; };

    this.root.add(this.hips); this.hips.position.y = this.hipH;
    const pelvis = cap(0.13, 0.18, cloth); pelvis.rotation.z = Math.PI / 2; this.hips.add(pelvis);
    // legs
    for (const s of [-1, 1]) {
      const thigh = new THREE.Object3D(); thigh.position.set(s * 0.12, -0.02, 0); this.hips.add(thigh);
      const tm = cap(0.06, 0.82, cloth); tm.position.y = -0.47; thigh.add(tm);
      const shin = new THREE.Object3D(); shin.position.y = -0.94; thigh.add(shin);
      const sm = cap(0.045, 0.82, skin); sm.position.y = -0.47; shin.add(sm);
      const knee = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 4), skin); shin.add(knee);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.05, 0.34), skin); foot.position.set(0, -0.95, 0.1); foot.castShadow = true; shin.add(foot);
      this.thighs.push(thigh); this.shins.push(shin);
    }
    // torso: ribcage + concave belly
    this.hips.add(this.spine); this.spine.position.y = 0.05;
    const belly = cap(0.1, 0.3, skin); belly.position.y = 0.25; belly.scale.set(1, 1, 0.7); this.spine.add(belly);
    const chest = cap(0.17, 0.35, skin); chest.position.y = 0.62; chest.scale.set(1.15, 1, 0.62); this.spine.add(chest);
    const coat = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 1.35, 6, 1, true), new THREE.MeshStandardMaterial({ color: 0x141316, roughness: 1, side: THREE.DoubleSide, flatShading: true }));
    coat.position.y = 0.3; coat.scale.z = 0.7; coat.castShadow = true; this.spine.add(coat);
    // arms
    for (const s of [-1, 1]) {
      const sh = new THREE.Object3D(); sh.position.set(s * 0.27, 0.86, 0); this.spine.add(sh);
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 4), skin); sh.add(ball);
      const um = cap(0.04, 0.78, skin); um.position.y = -0.43; sh.add(um);
      const el = new THREE.Object3D(); el.position.y = -0.86; sh.add(el);
      const fm = cap(0.034, 0.74, skin); fm.position.y = -0.41; el.add(fm);
      const hand = new THREE.Object3D(); hand.position.y = -0.8; el.add(hand);
      const palm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.13, 0.03), skin); palm.position.y = -0.05; hand.add(palm);
      const fl: THREE.Object3D[] = [];
      for (let f = 0; f < 4; f++) {
        const fj = new THREE.Object3D(); fj.position.set((f - 1.5) * 0.022, -0.11, 0); hand.add(fj);
        const fg = cap(0.009, 0.22 + (f === 1 || f === 2 ? 0.05 : 0), skin); fg.position.y = -0.13; fj.add(fg);
        const nail = new THREE.Mesh(new THREE.ConeGeometry(0.01, 0.05, 5), dark); nail.position.y = -0.28; nail.rotation.x = Math.PI; fj.add(nail);
        fl.push(fj);
      }
      this.shoulders.push(sh); this.elbows.push(el); this.fingers.push(fl);
    }
    // neck + elongated head
    this.neck.position.y = 0.98; this.spine.add(this.neck);
    const nm = cap(0.045, 0.2, skin); nm.position.y = 0.1; this.neck.add(nm);
    this.head.position.y = 0.24; this.neck.add(this.head);
    const skull = new THREE.Mesh(new THREE.IcosahedronGeometry(0.15, 1), skin); skull.scale.set(0.82, 1.45, 0.95); skull.position.y = 0.12; skull.castShadow = true; this.head.add(skull);
    for (const s of [-1, 1]) {
      const socket = new THREE.Mesh(new THREE.SphereGeometry(0.042, 6, 4), dark); socket.position.set(s * 0.05, 0.17, 0.115); socket.scale.set(1, 1.3, 0.6); this.head.add(socket);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.008, 6, 6), this.eyeMat); eye.position.set(s * 0.05, 0.165, 0.14); this.head.add(eye); this.eyes.push(eye);
      const glow = new THREE.Sprite(this.glowMat); glow.scale.setScalar(0.13); glow.position.set(s * 0.05, 0.165, 0.15); this.head.add(glow);
    }
    // jaw hinged under the cheekbones; opens far too wide
    this.jaw.position.set(0, 0.04, 0.02); this.head.add(this.jaw);
    const jm = new THREE.Mesh(new THREE.SphereGeometry(0.1, 7, 3, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), skin); jm.scale.set(0.95, 1.6, 1.0); jm.position.set(0, 0.0, 0.03); this.jaw.add(jm);
    const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.012, 0.04), dark); mouth.position.set(0, 0.0, 0.11); this.jaw.add(mouth);
    const inner = new THREE.Mesh(new THREE.SphereGeometry(0.075, 6, 4), dark); inner.position.set(0, -0.02, 0.06); inner.scale.set(1, 0.9, 0.7); this.head.add(inner);
    for (let i = 0; i < 9; i++) { const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.006, 0.03, 4), new THREE.MeshStandardMaterial({ color: 0xd8d0b0 })); tooth.position.set((i - 4) * 0.011, 0.01, 0.115); tooth.rotation.x = Math.PI; this.jaw.add(tooth); }
  }

  /**
   * speed: current ground speed (m/s). Drives procedural gait.
   */
  update(dt: number, speed: number) {
    this.t += dt;
    const stride = 1.35 + this.run * 0.9;
    this.phase += (speed / stride) * Math.PI * dt;
    const moving = Math.min(1, speed / 1.2);
    const ph = this.phase, R = this.run, S = this.search, A = this.attack, D = this.duck;

    // legs
    const swing = (0.42 + R * 0.35) * moving;
    for (let i = 0; i < 2; i++) {
      const p = ph + i * Math.PI;
      this.thighs[i].rotation.x = -Math.sin(p) * swing - D * 0.5;
      this.shins[i].rotation.x = Math.max(0, Math.sin(p - Math.PI / 2)) * (0.6 + R * 0.6) * moving + D * 0.9;
    }
    // body bob & lean
    this.hips.position.y = this.hipH - Math.abs(Math.cos(ph)) * 0.06 * moving - D * 0.3;
    this.spine.rotation.x = 0.12 + R * 0.45 + S * 0.25 + D * 0.55 + A * 0.25 + Math.sin(this.t * 1.3) * 0.015;
    this.spine.rotation.z = Math.sin(ph) * 0.04 * moving + Math.sin(this.t * 0.7) * 0.02;
    // arms: dangle when walking, flail forward when running, reach when attacking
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
      for (const f of this.fingers[i]) f.rotation.x = -0.2 - A * 0.6 + Math.sin(this.t * 6 + i * 2 + f.position.x * 50) * 0.08 * (1 + A * 3);
    }
    // head: tracks targets, with unnatural twitches
    this.twitch -= dt;
    if (this.twitch < -2 - Math.random() * 4) this.twitch = 0.12;
    const tw = this.twitch > 0 ? 0.5 : 0;
    this.headYaw += (this.targetHeadYaw - this.headYaw) * Math.min(1, dt * 4);
    this.headPitch += (this.targetHeadPitch - this.headPitch) * Math.min(1, dt * 4);
    this.neck.rotation.set(-this.spine.rotation.x * 0.7 + this.headPitch * 0.4, this.headYaw * 0.4, 0);
    this.head.rotation.set(this.headPitch * 0.6, this.headYaw * 0.6, tw * 0.6 + Math.sin(this.t * 0.5) * 0.06 + S * 0.25);
    this.jaw.rotation.x = this.jawOpen * 0.9 + Math.sin(this.t * 2.2) * 0.02;
    this.jerk(dt);
    this.eyeMat.emissiveIntensity = 1.2 + R * 1.5 + A * 2;
    this.glowMat.opacity = Math.min(1, 0.55 + R * 0.3 + A * 0.3 + (Math.sin(this.t * 0.7) > 0.97 ? -0.5 : 0));
  }
  private jerk(dt: number) {
    if (!this.joints.length) this.joints = [this.hips, this.spine, this.neck, this.head, this.jaw, ...this.thighs, ...this.shins, ...this.shoulders, ...this.elbows, ...this.fingers.flat()];
    const J = this.joints;
    this.holdT -= dt;
    if (this.holdT > 0 && this.held.length) {
      // hold the previous pose: the body snaps between poses instead of moving smoothly
      let k = 0; for (const j of J) { j.rotation.set(this.held[k++], this.held[k++], this.held[k++]); }
      this.hips.position.y = this.held[k];
    } else {
      this.held.length = 0; for (const j of J) this.held.push(j.rotation.x, j.rotation.y, j.rotation.z); this.held.push(this.hips.position.y);
      const fps = 7 + this.run * 8 + this.attack * 10;
      this.holdT = (1 / fps) * (0.6 + Math.random() * 0.9);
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
      const opts: [THREE.Object3D, 'x' | 'y' | 'z', number][] = [
        [this.head, 'z', (Math.random() < 0.5 ? -1 : 1) * (0.9 + Math.random() * 0.7)],
        [this.head, 'y', (Math.random() < 0.5 ? -1 : 1) * (1.2 + Math.random() * 0.8)],
        [this.neck, 'x', -0.7 - Math.random() * 0.5],
        [this.shoulders[Math.random() < 0.5 ? 0 : 1], 'z', (Math.random() < 0.5 ? -1 : 1) * (0.9 + Math.random() * 0.8)],
        [this.elbows[Math.random() < 0.5 ? 0 : 1], 'x', 0.7 + Math.random() * 0.6],
        [this.spine, 'z', (Math.random() - 0.5) * 0.7],
        [this.jaw, 'x', 0.9 + Math.random() * 0.3],
      ];
      const [j, ax, v] = opts[(Math.random() * opts.length) | 0];
      this.spike = { j, ax, v, t: 0.06 + Math.random() * (Math.random() < 0.3 ? 0.9 : 0.18) };
      this.cracked = Math.abs(v) > 0.8;
    }
    if (this.spike) { this.spike.j.rotation[this.spike.ax] += this.spike.v; this.spike.t -= dt; if (this.spike.t <= 0) this.spike = null; }
  }
}

function skinTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!; g.scale(0.25, 0.25);
  g.fillStyle = '#cfc8bd'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 5000; i++) { g.fillStyle = `rgba(${80 + Math.random() * 60},${60 + Math.random() * 40},${70 + Math.random() * 40},${Math.random() * 0.1})`; g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2); }
  g.strokeStyle = 'rgba(90,70,110,0.25)';
  for (let i = 0; i < 25; i++) { // veins
    g.beginPath(); let x = Math.random() * 256, y = Math.random() * 256; g.moveTo(x, y);
    for (let k = 0; k < 8; k++) { x += (Math.random() - 0.5) * 30; y += Math.random() * 20; g.lineTo(x, y); } g.stroke();
  }
  for (let i = 0; i < 12; i++) { g.fillStyle = `rgba(60,30,30,${Math.random() * 0.2})`; g.beginPath(); g.arc(Math.random() * 256, Math.random() * 256, 3 + Math.random() * 10, 0, 7); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; return t;
}

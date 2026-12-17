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
  // stop-motion animation: poses are held for whole frames and snapped, with random twitches
  private joints: THREE.Object3D[] = []; private held: number[] = []; private holdT = 0;
  private spike: { j: THREE.Object3D; ax: 'x' | 'y' | 'z'; v: number; t: number } | null = null;
  private spikeCD = 2; private lurchT = 0;
  /** Movement multiplier read by the AI: 0 while frozen mid-pose, >1 when it lurches to catch up. */
  speedMul = 1;
  /** Set when a bone-crack twitch happens (the AI plays the sound). */
  cracked = false;
  calm = 1;

  /** Extra joint on the over-long left arm (a second elbow). */
  wrist2 = new THREE.Object3D();
  /** Stop-motion: the root only moves on animation frames. */
  private placePos = new THREE.Vector3(); private placeYaw = 0; private placed = false;
  private boil: number[] = [];

  constructor() {
    const skinTex = skinTexture();
    // hand-drawn look: flat toon bands + screen-space ink hatching + wobbling ink outlines
    const skin = inkMaterial(new THREE.MeshToonMaterial({ map: skinTex, color: 0xc4bcae, gradientMap: TOON }));
    const cloth = inkMaterial(new THREE.MeshToonMaterial({ color: 0x24222a, gradientMap: TOON }));
    const dark = new THREE.MeshBasicMaterial({ color: 0x050404 });
    this.eyeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff4d8, emissiveIntensity: 1.6 });
    const gc = document.createElement('canvas'); gc.width = gc.height = 64; const gx = gc.getContext('2d')!;
    const grd = gx.createRadialGradient(32, 32, 0, 32, 32, 32); grd.addColorStop(0, 'rgba(255,240,200,1)'); grd.addColorStop(0.15, 'rgba(255,200,120,0.7)'); grd.addColorStop(1, 'rgba(255,120,40,0)');
    gx.fillStyle = grd; gx.fillRect(0, 0, 64, 64);
    this.glowMat = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(gc), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false });
    // every limb is lumpy and uneven, as if sculpted badly by hand
    const cap = (r: number, l: number, mat: THREE.Material, lump = 0.25) => { const m = new THREE.Mesh(lumpy(new THREE.CapsuleGeometry(r, l, 3, 7), r * lump), mat); m.castShadow = true; return m; };
    const ball = (r: number, mat: THREE.Material) => { const m = new THREE.Mesh(lumpy(new THREE.IcosahedronGeometry(r, 1), r * 0.2), mat); m.castShadow = true; return m; };

    this.root.add(this.hips); this.hips.position.y = this.hipH;
    const pelvis = cap(0.13, 0.18, cloth); pelvis.rotation.z = Math.PI / 2; this.hips.add(pelvis);
    // legs: one is shorter, so it lists to one side
    for (const s of [-1, 1]) {
      const short = s < 0 ? 0.06 : 0;
      const thigh = new THREE.Object3D(); thigh.position.set(s * 0.12, -0.02, 0); this.hips.add(thigh);
      const tm = cap(0.055, 0.82 - short, cloth); tm.position.y = -0.47; thigh.add(tm);
      const shin = new THREE.Object3D(); shin.position.y = -0.94 + short; thigh.add(shin);
      const sm = cap(0.04, 0.82, skin, 0.4); sm.position.y = -0.47; shin.add(sm);
      const knee = ball(0.075, skin); knee.scale.set(1, 1.2, 1.1); shin.add(knee);
      const foot = new THREE.Mesh(lumpy(new THREE.BoxGeometry(0.09, 0.05, 0.38, 2, 1, 3), 0.015), skin); foot.position.set(0, -0.95, 0.12); foot.castShadow = true; shin.add(foot);
      // toes: long and splayed
      for (let k = 0; k < 3; k++) { const toe = cap(0.012, 0.1, skin); toe.rotation.x = Math.PI / 2; toe.position.set((k - 1) * 0.03, -0.96, 0.33 + (k === 1 ? 0.03 : 0)); shin.add(toe); }
      this.thighs.push(thigh); this.shins.push(shin);
    }
    // torso: caved-in belly, exposed ribcage, a hunch growing out of the back
    this.hips.add(this.spine); this.spine.position.y = 0.05;
    const belly = cap(0.09, 0.3, skin, 0.35); belly.position.y = 0.25; belly.scale.set(1, 1, 0.6); this.spine.add(belly);
    const chest = cap(0.17, 0.35, skin); chest.position.y = 0.62; chest.scale.set(1.12, 1, 0.6); this.spine.add(chest);
    for (let i = 0; i < 6; i++) { // ribs pushing through the skin, drawn like scratches
      const rib = new THREE.Mesh(new THREE.TorusGeometry(0.155 - i * 0.006, 0.011, 4, 10, Math.PI * 0.95), skin);
      rib.position.set(0, 0.48 + i * 0.075, 0.02); rib.rotation.set(-0.35, 0, Math.PI * 0.025 + (i % 2 ? 0.08 : -0.06)); rib.scale.set(1.15, 0.55, 0.85);
      this.spine.add(rib);
    }
    const hump = ball(0.16, skin); hump.position.set(0.05, 0.86, -0.13); hump.scale.set(1.2, 0.9, 0.8); this.spine.add(hump);
    const coat = new THREE.Mesh(lumpy(new THREE.CylinderGeometry(0.22, 0.32, 1.35, 7, 3, true), 0.03), inkMaterial(new THREE.MeshToonMaterial({ color: 0x18171b, side: THREE.DoubleSide, gradientMap: TOON })));
    coat.position.set(0, 0.3, -0.04); coat.scale.z = 0.7; coat.castShadow = true; this.spine.add(coat);
    // arms: the left one is far too long and bends in a place an arm should not
    for (const s of [-1, 1]) {
      const left = s < 0, L = left ? 1.18 : 0.92;
      const sh = new THREE.Object3D(); sh.position.set(s * 0.27, left ? 0.8 : 0.9, 0); this.spine.add(sh);
      const b = ball(0.075, skin); sh.add(b);
      const um = cap(0.038, 0.78 * L, skin); um.position.y = -0.43 * L; sh.add(um);
      const el = new THREE.Object3D(); el.position.y = -0.86 * L; sh.add(el);
      const eb = ball(0.05, skin); el.add(eb);
      const fm = cap(0.031, 0.74 * L, skin); fm.position.y = -0.41 * L; el.add(fm);
      let handParent: THREE.Object3D = el; let handY = -0.8 * L;
      if (left) {
        this.wrist2.position.y = -0.8 * L; el.add(this.wrist2);
        const j2 = ball(0.042, skin); this.wrist2.add(j2);
        const seg = cap(0.026, 0.34, skin); seg.position.y = -0.2; this.wrist2.add(seg);
        handParent = this.wrist2; handY = -0.4;
      }
      const hand = new THREE.Object3D(); hand.position.y = handY; handParent.add(hand);
      const palm = new THREE.Mesh(lumpy(new THREE.BoxGeometry(0.085, 0.14, 0.03, 2, 2, 1), 0.01), skin); palm.position.y = -0.05; hand.add(palm);
      const fl: THREE.Object3D[] = [];
      const nf = left ? 5 : 4; // it has an extra finger on one hand
      for (let f = 0; f < nf; f++) {
        const fj = new THREE.Object3D(); fj.position.set((f - (nf - 1) / 2) * 0.02, -0.11, 0); hand.add(fj);
        const len = 0.28 + (f === 1 || f === 2 ? 0.08 : 0) + Math.random() * 0.06;
        const fg = cap(0.009, len, skin, 0.3); fg.position.y = -len / 2 - 0.02; fj.add(fg);
        const nail = new THREE.Mesh(new THREE.ConeGeometry(0.011, 0.06, 4), dark); nail.position.y = -len - 0.05; nail.rotation.x = Math.PI; fj.add(nail);
        fl.push(fj);
      }
      this.shoulders.push(sh); this.elbows.push(el); this.fingers.push(fl);
    }
    // neck: too long, bent forward, the head hangs off it
    this.neck.position.set(0.02, 0.95, 0.03); this.spine.add(this.neck);
    const nm = cap(0.042, 0.32, skin, 0.4); nm.position.set(0, 0.17, 0.03); nm.rotation.x = 0.2; this.neck.add(nm);
    this.head.position.set(0, 0.34, 0.07); this.neck.add(this.head);
    // head: long, lopsided skull; one socket bigger and lower than the other
    const skull = new THREE.Mesh(lumpy(new THREE.IcosahedronGeometry(0.15, 2), 0.025), skin); skull.scale.set(0.8, 1.55, 0.95); skull.position.y = 0.13; skull.rotation.z = 0.08; skull.castShadow = true; this.head.add(skull);
    for (const s of [-1, 1]) {
      const big = s < 0, sy = big ? 0.15 : 0.185, ss = big ? 1.45 : 0.9;
      const socket = new THREE.Mesh(new THREE.SphereGeometry(0.042 * ss, 7, 5), dark); socket.position.set(s * 0.052, sy, 0.112); socket.scale.set(1, 1.35, 0.6); this.head.add(socket);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.008 * ss, 6, 6), this.eyeMat); eye.position.set(s * 0.052, sy - 0.005, 0.14); this.head.add(eye); this.eyes.push(eye);
      const glow = new THREE.Sprite(this.glowMat); glow.scale.setScalar(0.12 * ss); glow.position.set(s * 0.052, sy - 0.005, 0.15); this.head.add(glow);
    }
    // jaw hinged under the cheekbones; opens far too wide, the mouth splits up the face
    this.jaw.position.set(0, 0.04, 0.02); this.head.add(this.jaw);
    const jm = new THREE.Mesh(new THREE.SphereGeometry(0.1, 7, 3, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), skin); jm.scale.set(0.95, 1.9, 1.0); jm.position.set(0, 0.0, 0.03); this.jaw.add(jm);
    const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.012, 0.04), dark); mouth.position.set(0, 0.0, 0.11); this.jaw.add(mouth);
    const gash = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.09, 0.02), dark); gash.position.set(0.012, 0.06, 0.135); gash.rotation.z = 0.15; this.head.add(gash);
    const inner = new THREE.Mesh(new THREE.SphereGeometry(0.078, 6, 4), dark); inner.position.set(0, -0.02, 0.06); inner.scale.set(1, 1.1, 0.7); this.head.add(inner);
    const toothMat = new THREE.MeshBasicMaterial({ color: 0xcfc6a4 });
    for (let i = 0; i < 13; i++) { const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.006, 0.025 + Math.random() * 0.03, 3), toothMat); tooth.position.set((i - 6) * 0.009, 0.01, 0.115); tooth.rotation.set(Math.PI + (Math.random() - 0.5) * 0.5, 0, (Math.random() - 0.5) * 0.4); this.jaw.add(tooth); }
    for (let i = 0; i < 9; i++) { const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.006, 0.02 + Math.random() * 0.02, 3), toothMat); tooth.position.set((i - 4) * 0.011, 0.035, 0.112); tooth.rotation.z = (Math.random() - 0.5) * 0.4; this.head.add(tooth); }
    addOutlines(this.root);
  }

  /** Where the AI says the body is; shown only on stop-motion frames. */
  place(pos: THREE.Vector3, yaw: number) {
    this.placePos.copy(pos); this.placeYaw = yaw;
    if (!this.placed) { this.placed = true; this.root.position.copy(pos); this.root.rotation.y = yaw; }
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
      if (i === 0) { this.wrist2.rotation.x = 0.55 + R * 0.3 - A * 1.1 + Math.sin(this.t * 1.7) * 0.12; this.wrist2.rotation.z = 0.25 - A * 0.2; }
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
    if (!this.joints.length) this.joints = [this.hips, this.spine, this.neck, this.head, this.jaw, this.wrist2, ...this.thighs, ...this.shins, ...this.shoulders, ...this.elbows, ...this.fingers.flat()];
    const J = this.joints;
    this.holdT -= dt;
    if (this.holdT > 0 && this.held.length) {
      // stop-motion: hold the last photographed pose until the next frame
      let k = 0; for (const j of J) { j.rotation.set(this.held[k++], this.held[k++], this.held[k++]); }
      this.hips.position.y = this.held[k];
    } else {
      // a new "frame": the puppet has been moved by hand, never quite exactly (boil)
      const amp = 0.035 + this.attack * 0.04;
      this.held.length = 0;
      for (const j of J) {
        j.rotation.x += (Math.random() - 0.5) * amp; j.rotation.y += (Math.random() - 0.5) * amp; j.rotation.z += (Math.random() - 0.5) * amp;
        this.held.push(j.rotation.x, j.rotation.y, j.rotation.z);
      }
      this.held.push(this.hips.position.y);
      // shot "on twos" at 12 fps, sometimes a frame is held longer
      const fps = this.attack > 0.5 ? 15 : 12;
      this.holdT = (1 / fps) * (Math.random() < 0.18 ? 2 : 1);
      // the body is only moved between frames too
      if (this.placed) { this.root.position.copy(this.placePos); this.root.rotation.y = this.placeYaw + (Math.random() - 0.5) * 0.04; }
      inkUniforms.uBoil.value = Math.random() * 100;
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

/** Shared by every hand-drawn material: changes each stop-motion frame so lines "boil". */
export const inkUniforms = { uBoil: { value: 0 }, uPx: { value: 1 } };

const TOON = (() => {
  const t = new THREE.DataTexture(new Uint8Array([18, 70, 150, 255]), 4, 1, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t;
})();

/** Adds screen-space pen hatching to a toon material: cross-hatched where it is dark, pale scratches in deep shadow. */
function inkMaterial<T extends THREE.Material>(m: T): T {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uBoil = inkUniforms.uBoil; sh.uniforms.uPx = inkUniforms.uPx;
    sh.fragmentShader = 'uniform float uBoil; uniform float uPx;\nfloat inkH(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }\n' + sh.fragmentShader.replace('#include <dithering_fragment>', `#include <dithering_fragment>
    {
      vec2 sp = gl_FragCoord.xy / uPx;
      float lum = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
      float jit = inkH(floor(sp / 7.0) + uBoil) * 0.35;
      float d1 = abs(fract((sp.x + sp.y) / 5.0 + jit + uBoil * 0.13) - 0.5);
      float d2 = abs(fract((sp.x - sp.y) / 6.0 + jit * 0.7 + uBoil * 0.29) - 0.5);
      float l1 = 1.0 - smoothstep(0.1, 0.2, d1);
      float l2 = 1.0 - smoothstep(0.1, 0.2, d2);
      float ink = l1 * smoothstep(0.32, 0.1, lum) + l2 * smoothstep(0.16, 0.03, lum);
      gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.02, 0.015, 0.02), clamp(ink, 0.0, 1.0) * 0.85);
      float ff = 0.0;
      #ifdef USE_FOG
        ff = fogFactor;
      #endif
      // in near-darkness the drawing still shows as faint chalk scratches
      float chalk = (1.0 - smoothstep(0.08, 0.17, d2)) * smoothstep(0.03, 0.0, lum) * step(0.35, inkH(floor(sp / 4.0) + uBoil));
      gl_FragColor.rgb += vec3(0.05, 0.048, 0.045) * chalk * (1.0 - ff);
    }`);
  };
  m.customProgramCacheKey = () => 'ink';
  return m;
}

/** Displaces vertices by a hash of their position, so seams stay closed but every shape is lumpy. */
function lumpy<G extends THREE.BufferGeometry>(g: G, amt: number): G {
  const p = g.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3();
  const h = (x: number, y: number, z: number) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const k = (x: number) => Math.round(x * 1000) / 1000;
    const n = h(k(v.x), k(v.y), k(v.z)) - 0.5, n2 = h(k(v.y), k(v.z), k(v.x)) - 0.5, n3 = h(k(v.z), k(v.x), k(v.y)) - 0.5;
    p.setXYZ(i, v.x + n * amt * 2, v.y + n2 * amt, v.z + n3 * amt * 2);
  }
  g.computeVertexNormals(); return g;
}

/** Thick, uneven ink outline: an inverted hull pushed out along the normals with a wobbling width. */
const outlineMat = (() => {
  const m = new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.BackSide });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uBoil = inkUniforms.uBoil;
    sh.vertexShader = 'uniform float uBoil;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      float w = 0.6 + 0.8 * fract(sin(dot(position * 23.0 + uBoil, vec3(12.9898, 78.233, 45.164))) * 43758.5453);
      transformed += normal * 0.011 * w;`);
  };
  m.customProgramCacheKey = () => 'inkline';
  return m;
})();
function addOutlines(root: THREE.Object3D) {
  const meshes: THREE.Mesh[] = [];
  root.traverse((o) => { if ((o as THREE.Mesh).isMesh && !((o as THREE.Mesh).material instanceof THREE.MeshBasicMaterial) && !((o as THREE.Mesh).material as THREE.MeshStandardMaterial).emissiveMap && (o as THREE.Mesh).material !== undefined) meshes.push(o as THREE.Mesh); });
  for (const m of meshes) {
    if ((m.material as THREE.MeshStandardMaterial).emissive && (m.material as any).emissiveIntensity > 1) continue; // eyes
    const o = new THREE.Mesh(m.geometry, outlineMat); o.castShadow = false; o.renderOrder = -1; m.add(o);
  }
}

/** Pencil-on-paper skin: pale wash, scribbled shading strokes, smudges and veins drawn in ink. */
function skinTexture() {
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d')!;
  g.fillStyle = '#d6cfc2'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 900; i++) { // scribbled pencil strokes in loose diagonal bundles
    const x = Math.random() * S, y = Math.random() * S, a = (Math.random() < 0.7 ? -0.8 : 0.6) + (Math.random() - 0.5) * 0.4, l = 6 + Math.random() * 18;
    g.strokeStyle = `rgba(40,32,36,${0.05 + Math.random() * 0.12})`; g.lineWidth = 0.6 + Math.random() * 0.8;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  for (let i = 0; i < 14; i++) { // smudges
    const x = Math.random() * S, y = Math.random() * S, r = 8 + Math.random() * 26;
    const grd = g.createRadialGradient(x, y, 0, x, y, r); grd.addColorStop(0, `rgba(70,40,40,${0.1 + Math.random() * 0.15})`); grd.addColorStop(1, 'rgba(70,40,40,0)');
    g.fillStyle = grd; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  g.strokeStyle = 'rgba(30,20,40,0.35)'; g.lineWidth = 1.1;
  for (let i = 0; i < 18; i++) { // veins, inked
    g.beginPath(); let x = Math.random() * S, y = Math.random() * S; g.moveTo(x, y);
    for (let k = 0; k < 9; k++) { x += (Math.random() - 0.5) * 22; y += Math.random() * 16; g.lineTo(x, y); } g.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 2);
  return t;
}

import * as THREE from 'three';

/**
 * Fully procedural audio (no sound files). Positional sources use HRTF panners driven
 * by the camera as listener, so players can locate monsters by ear.
 */
export class Audio {
  ctx: AudioContext | null = null;
  master!: GainNode; sfx!: GainNode; amb!: GainNode; muffle!: BiquadFilterNode;
  private noiseBuf!: AudioBuffer;
  private humGain!: GainNode;
  private heart = 0; private heartRate = 0;
  volume = 0.8; sfxVolume = 1; ambVolume = 0.7;

  init() {
    if (this.ctx) { this.ctx.resume(); return; }
    const AC = window.AudioContext || (window as any).webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.master = ctx.createGain(); this.master.gain.value = this.volume;
    this.muffle = ctx.createBiquadFilter(); this.muffle.type = 'lowpass'; this.muffle.frequency.value = 20000;
    this.muffle.connect(this.master); this.master.connect(ctx.destination);
    this.sfx = ctx.createGain(); this.sfx.gain.value = this.sfxVolume; this.sfx.connect(this.muffle);
    // big hollow store: a generated room impulse (long, dark tail) on a send from the effects bus
    this.verb = ctx.createConvolver(); this.verb.buffer = this.impulse(2.6, 2.2);
    const vf = ctx.createBiquadFilter(); vf.type = 'lowpass'; vf.frequency.value = 3200;
    this.verbSend = ctx.createGain(); this.verbSend.gain.value = 0.22;
    this.sfx.connect(this.verbSend).connect(this.verb).connect(vf).connect(this.muffle);
    this.amb = ctx.createGain(); this.amb.gain.value = this.ambVolume; this.amb.connect(this.muffle);
    const len = ctx.sampleRate * 2; this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.startAmbience();
  }

  private verb!: ConvolverNode; private verbSend!: GainNode;
  private impulse(sec: number, decay: number) {
    const ctx = this.ctx!, n = Math.floor(ctx.sampleRate * sec), b = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, decay) * (i < ctx.sampleRate * 0.012 ? 0.2 : 1); }
    return b;
  }
  /** More echo in the concrete basement and big halls, less in small rooms. */
  setRoom(wet: number) { if (this.verbSend) this.verbSend.gain.setTargetAtTime(wet, this.ctx!.currentTime, 0.5); }

  setVolumes(master: number, sfx: number, amb: number) {
    this.volume = master; this.sfxVolume = sfx; this.ambVolume = amb;
    if (!this.ctx) return;
    this.master.gain.value = master; this.sfx.gain.value = sfx; this.amb.gain.value = amb;
  }

  private startAmbience() {
    const ctx = this.ctx!;
    // building hum: 50 Hz mains + filtered rumble
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 50;
    const of = ctx.createBiquadFilter(); of.type = 'lowpass'; of.frequency.value = 160;
    this.humGain = ctx.createGain(); this.humGain.gain.value = 0.05;
    o.connect(of).connect(this.humGain).connect(this.amb); o.start();
    const n = this.noiseSrc(true); const nf = ctx.createBiquadFilter(); nf.type = 'lowpass'; nf.frequency.value = 220;
    const ng = ctx.createGain(); ng.gain.value = 0.18; n.connect(nf).connect(ng).connect(this.humGain); n.start();
    // slow drone that wavers
    const d1 = ctx.createOscillator(); d1.frequency.value = 55; const d2 = ctx.createOscillator(); d2.frequency.value = 55.7;
    const dg = ctx.createGain(); dg.gain.value = 0.025; d1.connect(dg); d2.connect(dg); dg.connect(this.amb); d1.start(); d2.start();
  }

  /** "Sudden silence" horror beat: ambience drops out, then returns. */
  silence(sec: number) {
    if (!this.ctx) return; const t = this.ctx.currentTime;
    this.amb.gain.cancelScheduledValues(t); this.amb.gain.setValueAtTime(this.amb.gain.value, t);
    this.amb.gain.linearRampToValueAtTime(0.0001, t + 0.4); this.amb.gain.setValueAtTime(0.0001, t + sec);
    this.amb.gain.linearRampToValueAtTime(this.ambVolume, t + sec + 3);
  }

  setHidden(hidden: boolean) {
    if (!this.ctx) return; this.muffle.frequency.setTargetAtTime(hidden ? 900 : 20000, this.ctx.currentTime, 0.2);
  }

  noiseSrc(loop = false) { const s = this.ctx!.createBufferSource(); s.buffer = this.noiseBuf; s.loop = loop; s.loopStart = Math.random(); return s; }

  /** A positional emitter at a world point (one-shot). */
  panner(pos: THREE.Vector3, refDist = 2, rolloff = 1.2): PannerNode {
    const p = this.ctx!.createPanner();
    p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = refDist; p.rolloffFactor = rolloff; p.maxDistance = 80;
    p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z;
    p.connect(this.sfx); return p;
  }

  updateListener(cam: THREE.Camera) {
    if (!this.ctx) return;
    const l = this.ctx.listener, p = cam.position, t = this.ctx.currentTime;
    const f = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion), u = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
    if (l.positionX) {
      l.positionX.setValueAtTime(p.x, t); l.positionY.setValueAtTime(p.y, t); l.positionZ.setValueAtTime(p.z, t);
      l.forwardX.setValueAtTime(f.x, t); l.forwardY.setValueAtTime(f.y, t); l.forwardZ.setValueAtTime(f.z, t);
      l.upX.setValueAtTime(u.x, t); l.upY.setValueAtTime(u.y, t); l.upZ.setValueAtTime(u.z, t);
    } else { (l as any).setPosition(p.x, p.y, p.z); (l as any).setOrientation(f.x, f.y, f.z, u.x, u.y, u.z); }
  }

  private env(g: GainNode, a: number, peak: number, dec: number) {
    const t = this.ctx!.currentTime; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec);
  }

  /** Short filtered noise burst. */
  burst(out: AudioNode, freq: number, q: number, peak: number, dec: number, type: BiquadFilterType = 'bandpass', delay = 0) {
    const ctx = this.ctx!; const s = this.noiseSrc(); const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); s.connect(f).connect(g).connect(out);
    const t = ctx.currentTime + delay; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + dec);
    s.start(t, Math.random()); s.stop(t + dec + 0.05);
  }

  tone(out: AudioNode, f0: number, f1: number, dur: number, peak: number, type: OscillatorType = 'sine', delay = 0) {
    const ctx = this.ctx!; const o = ctx.createOscillator(); o.type = type; const g = ctx.createGain();
    const t = ctx.currentTime + delay;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out); o.start(t); o.stop(t + dur + 0.05);
  }

  // ---------- player sounds (non-positional) ----------
  footstep(kind: 'walk' | 'run' | 'crouch', surface: 'tile' | 'concrete') {
    if (!this.ctx) return;
    const v = kind === 'run' ? 0.5 : kind === 'walk' ? 0.25 : 0.08;
    this.burst(this.sfx, surface === 'tile' ? 1800 : 900, 1.2, v, 0.09, 'bandpass');
    this.burst(this.sfx, 140, 1, v * 0.8, 0.12, 'lowpass');
  }
  click() { if (this.ctx) { this.burst(this.sfx, 3500, 4, 0.25, 0.03); this.burst(this.sfx, 2200, 4, 0.15, 0.03, 'bandpass', 0.04); } }
  pickup() { if (this.ctx) { this.tone(this.sfx, 600, 900, 0.12, 0.08, 'triangle'); this.burst(this.sfx, 2500, 2, 0.1, 0.06); } }
  denied() { if (this.ctx) { this.tone(this.sfx, 220, 180, 0.25, 0.12, 'square'); this.tone(this.sfx, 220, 180, 0.25, 0.12, 'square', 0.3); } }
  beepOk() { if (this.ctx) { this.tone(this.sfx, 880, 880, 0.12, 0.1, 'square'); this.tone(this.sfx, 1320, 1320, 0.15, 0.1, 'square', 0.13); } }
  breath(intensity: number) { if (this.ctx) this.burst(this.sfx, 700 + intensity * 400, 0.8, 0.05 + intensity * 0.12, 0.5 + intensity * 0.2); }

  heartbeat(dt: number, fear: number) {
    if (!this.ctx || fear < 0.15) { this.heart = 0; return; }
    this.heartRate = 0.9 - fear * 0.5; this.heart -= dt;
    if (this.heart <= 0) {
      this.heart = this.heartRate;
      this.tone(this.sfx, 70, 40, 0.14, 0.25 * fear, 'sine'); this.tone(this.sfx, 62, 38, 0.12, 0.18 * fear, 'sine', 0.16);
    }
  }

  // ---------- positional world sounds ----------
  doorSound(pos: THREE.Vector3, open: boolean) {
    if (!this.ctx) return; const p = this.panner(pos, 2.5);
    if (open) { this.tone(p, 320, 180, 0.7, 0.07, 'sawtooth'); this.burst(p, 400, 2, 0.15, 0.2); }
    else { this.burst(p, 180, 1, 0.6, 0.25, 'lowpass'); this.burst(p, 1200, 2, 0.2, 0.08); }
  }
  thud(pos: THREE.Vector3, vol = 1, ref = 3) {
    if (!this.ctx) return; const p = this.panner(pos, ref, 1);
    this.burst(p, 90, 1, 0.9 * vol, 0.28, 'lowpass'); this.burst(p, 600, 1, 0.12 * vol, 0.08, 'bandpass');
  }
  clatter(pos: THREE.Vector3) {
    if (!this.ctx) return; const p = this.panner(pos, 3);
    for (let i = 0; i < 4; i++) this.burst(p, 2000 + Math.random() * 2000, 3, 0.35 / (i + 1), 0.07, 'bandpass', i * 0.07 + Math.random() * 0.03);
  }
  crash(pos: THREE.Vector3) {
    if (!this.ctx) return; const p = this.panner(pos, 6, 0.8);
    this.burst(p, 100, 0.7, 1, 0.6, 'lowpass');
    for (let i = 0; i < 10; i++) this.burst(p, 800 + Math.random() * 4000, 2, 0.4 * Math.random(), 0.15, 'bandpass', Math.random() * 0.5);
  }
  rattle(pos: THREE.Vector3) {
    if (!this.ctx) return; const p = this.panner(pos, 3);
    for (let i = 0; i < 14; i++) this.burst(p, 1500 + Math.random() * 1500, 6, 0.12, 0.04, 'bandpass', i * 0.05);
  }
  cartRoll(pos: THREE.Vector3) {
    if (!this.ctx) return; const p = this.panner(pos, 3);
    for (let i = 0; i < 18; i++) this.burst(p, 2600 + Math.random() * 600, 8, 0.05, 0.05, 'bandpass', i * 0.08);
  }
  breaker(pos: THREE.Vector3) {
    if (!this.ctx) return; const p = this.panner(pos, 8, 0.5);
    this.burst(p, 120, 0.7, 1, 0.5, 'lowpass'); this.tone(p, 60, 60, 2.5, 0.25, 'sawtooth', 0.1);
    for (let k = 0; k < 6; k++) this.tone(p, 950, 950, 0.35, 0.12, 'square', 0.5 + k * 0.7);
  }
  announcement() {
    if (!this.ctx) return;
    const out = this.amb; [523, 659, 784, 1046].forEach((f, i) => this.tone(out, f, f, 0.5, 0.06, 'sine', i * 0.28));
    // garbled voice: formant-filtered noise bursts
    for (let i = 0; i < 16; i++) this.burst(out, 400 + Math.random() * 900, 6, 0.05, 0.14, 'bandpass', 1.4 + i * 0.16);
  }
  distantScream(pos: THREE.Vector3) {
    if (!this.ctx) return; const p = this.panner(pos, 8, 0.6);
    this.tone(p, 900, 500, 1.6, 0.12, 'sawtooth'); this.tone(p, 950, 470, 1.5, 0.08, 'sawtooth', 0.05);
  }

  // ---------- monster voice ----------
  monsterStep(pos: THREE.Vector3, run: boolean) {
    if (!this.ctx) return; const p = this.panner(pos, run ? 4 : 3, 1.1);
    this.burst(p, 70, 1, run ? 1 : 0.75, 0.35, 'lowpass'); this.burst(p, 350, 1.5, 0.15, 0.12, 'bandpass');
  }
  monsterBreath(pos: THREE.Vector3, chase: boolean) {
    if (!this.ctx) return; const p = this.panner(pos, 1.5, 1.4);
    this.burst(p, chase ? 500 : 300, 3, chase ? 0.5 : 0.25, chase ? 0.7 : 1.4, 'bandpass');
    this.tone(p, chase ? 95 : 70, chase ? 80 : 55, chase ? 0.6 : 1.2, chase ? 0.12 : 0.06, 'sawtooth');
  }
  monsterClick(pos: THREE.Vector3) { // throat clicks while searching
    if (!this.ctx) return; const p = this.panner(pos, 2, 1.3);
    for (let i = 0; i < 5; i++) this.burst(p, 1200 + i * 90, 12, 0.3, 0.03, 'bandpass', i * 0.09);
  }
  /** The Crawler: quick wet slaps of palms and knuckles on tile. */
  crawlStep(pos: THREE.Vector3, run: boolean) {
    if (!this.ctx) return; const p = this.panner(pos, run ? 3 : 2, 1.2);
    for (let i = 0; i < 2; i++) { this.burst(p, 900 + Math.random() * 500, 2, run ? 0.5 : 0.3, 0.05, 'bandpass', i * (0.07 + Math.random() * 0.05)); this.burst(p, 160, 1, run ? 0.4 : 0.25, 0.08, 'lowpass', i * 0.08); }
    if (Math.random() < 0.3) this.burst(p, 2600, 6, 0.12, 0.03, 'bandpass', 0.15); // nails
  }
  /** The Night Employee: a sharp two-tone whistle that carries through the whole store. */
  whistle(pos: THREE.Vector3) {
    if (!this.ctx) return; const p = this.panner(pos, 10, 0.4);
    this.tone(p, 2600, 3100, 0.28, 0.3, 'sine'); this.tone(p, 3100, 2300, 0.5, 0.3, 'sine', 0.32); this.burst(p, 3000, 4, 0.08, 0.7, 'bandpass');
  }
  /** Shuffling shoes and a jangling key ring. */
  employeeStep(pos: THREE.Vector3, run: boolean) {
    if (!this.ctx) return; const p = this.panner(pos, run ? 3 : 2, 1.2);
    this.burst(p, 600, 1.2, run ? 0.45 : 0.25, 0.1, 'bandpass'); this.burst(p, 120, 1, run ? 0.4 : 0.2, 0.1, 'lowpass');
    if (Math.random() < 0.5) for (let i = 0; i < 3; i++) this.burst(p, 4200 + Math.random() * 1500, 9, 0.06, 0.04, 'bandpass', 0.03 + i * 0.05);
  }
  /** Stun gun: a capacitor whine, a sharp crack, then crackling. */
  zap() {
    if (!this.ctx) return;
    this.tone(this.sfx, 1800, 6000, 0.12, 0.08, 'sine');
    this.burst(this.sfx, 3000, 0.8, 0.9, 0.12, 'highpass', 0.1); this.burst(this.sfx, 180, 1, 0.6, 0.15, 'lowpass', 0.1);
    for (let i = 0; i < 10; i++) this.burst(this.sfx, 2500 + Math.random() * 4000, 6, 0.25, 0.03, 'bandpass', 0.15 + i * 0.04 + Math.random() * 0.03);
  }
  /** Taser: a sharp snap and a short buzz. */
  taser() {
    if (!this.ctx) return;
    this.burst(this.sfx, 3500, 1, 0.7, 0.05, 'highpass');
    for (let i = 0; i < 8; i++) this.burst(this.sfx, 3000 + Math.random() * 3000, 6, 0.22, 0.025, 'bandpass', 0.04 + i * 0.035);
  }
  /** Flare gun: a hollow pop, then a fizz. */
  flarePop() {
    if (!this.ctx) return;
    this.burst(this.sfx, 140, 1, 1, 0.18, 'lowpass'); this.tone(this.sfx, 300, 90, 0.15, 0.2, 'triangle');
    this.burst(this.sfx, 5000, 0.5, 0.3, 0.6, 'highpass', 0.05);
  }
  /** A flare landing and burning. */
  flareBurn(pos: THREE.Vector3) {
    if (!this.ctx) return; const p = this.panner(pos, 4, 1);
    this.burst(p, 1800, 3, 0.4, 0.08, 'bandpass'); this.burst(p, 6000, 0.4, 0.25, 2.5, 'highpass', 0.05);
  }
  /** Empty gun: a dry click. */
  dryClick() { if (this.ctx) this.burst(this.sfx, 2500, 4, 0.3, 0.03, 'bandpass'); }
  /** Electric crackle on a stunned creature. */
  sparks(pos: THREE.Vector3) {
    if (!this.ctx) return; const p = this.panner(pos, 3, 1);
    for (let i = 0; i < 16; i++) this.burst(p, 2000 + Math.random() * 5000, 5, 0.3, 0.025, 'bandpass', i * 0.07 + Math.random() * 0.05);
  }
  /** The Customer: hollow plastic creaking, a joint popping back into place. */
  plastic(pos: THREE.Vector3, vol = 1) {
    if (!this.ctx) return; const p = this.panner(pos, 2.5, 1.1);
    for (let i = 0; i < 3; i++) this.burst(p, 700 + Math.random() * 600, 7, 0.25 * vol, 0.06, 'bandpass', i * (0.05 + Math.random() * 0.05));
    this.burst(p, 2200, 3, 0.18 * vol, 0.03, 'bandpass', 0.2);
  }
  /** The Unknown: a whisper right next to your ear. */
  whisper(pos: THREE.Vector3) {
    if (!this.ctx) return; const p = this.panner(pos, 1, 1.6);
    for (let i = 0; i < 9; i++) this.burst(p, 2500 + Math.random() * 3500, 5, 0.09, 0.12, 'bandpass', i * 0.11 + Math.random() * 0.04);
  }
  /** A deep sub-bass swell under everything when the Unknown is close. */
  drone(level: number) {
    if (!this.ctx) return;
    if (!this.droneO) {
      const o = this.ctx.createOscillator(), o2 = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = 'sine'; o.frequency.value = 38; o2.type = 'sawtooth'; o2.frequency.value = 38.7;
      const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 120;
      g.gain.value = 0; o.connect(g); o2.connect(f).connect(g); g.connect(this.sfx); o.start(); o2.start();
      this.droneO = o; this.droneG = g;
    }
    this.droneG!.gain.setTargetAtTime(level * 0.35, this.ctx.currentTime, 0.3);
  }
  private droneO: OscillatorNode | null = null; private droneG: GainNode | null = null;
  crack(pos: THREE.Vector3) { // bones snapping
    if (!this.ctx) return; const p = this.panner(pos, 2, 1.2);
    for (let i = 0; i < 3 + ((Math.random() * 3) | 0); i++) this.burst(p, 1800 + Math.random() * 2500, 3, 0.45, 0.025, 'bandpass', i * (0.03 + Math.random() * 0.05));
    this.burst(p, 200, 1, 0.3, 0.06, 'lowpass');
  }
  monsterScreech(pos: THREE.Vector3) {
    if (!this.ctx) return; const p = this.panner(pos, 6, 0.6);
    this.tone(p, 340, 1200, 0.5, 0.25, 'sawtooth'); this.tone(p, 355, 1150, 0.55, 0.2, 'square', 0.02);
    this.tone(p, 1200, 400, 1.0, 0.2, 'sawtooth', 0.5); this.burst(p, 2500, 1, 0.5, 1.2, 'bandpass');
  }
  jumpscare() {
    if (!this.ctx) return;
    this.tone(this.sfx, 180, 1400, 0.4, 0.6, 'sawtooth'); this.tone(this.sfx, 190, 1300, 0.45, 0.5, 'square');
    this.burst(this.sfx, 3000, 0.5, 1, 1.0, 'bandpass'); this.burst(this.sfx, 80, 0.7, 1, 1.0, 'lowpass');
  }
  sting() { // chase start
    if (!this.ctx) return;
    for (const f of [110, 116.5, 155]) this.tone(this.sfx, f, f * 0.98, 2.2, 0.09, 'sawtooth');
    this.burst(this.sfx, 4000, 1, 0.25, 1.0, 'highpass');
  }

  private drive?: WaveShaperNode;
  /** Hard-clipping distortion bus for the loudest scares. */
  private dist(): AudioNode {
    if (this.drive) return this.drive;
    const ctx = this.ctx!, ws = ctx.createWaveShaper(), n = 1024, curve = new Float32Array(n);
    for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; curve[i] = Math.tanh(x * 6); }
    ws.curve = curve; const g = ctx.createGain(); g.gain.value = 0.55; ws.connect(g).connect(this.master);
    this.drive = ws; return ws;
  }
  /** Tape static: white noise with a crackle, for signal interference. */
  staticBurst(dur: number, vol = 0.35) {
    if (!this.ctx) return;
    this.burst(this.sfx, 5000, 0.4, vol, dur, 'highpass');
    for (let i = 0; i < 6; i++) this.burst(this.sfx, 1000 + Math.random() * 6000, 2, vol * 0.8, 0.03, 'bandpass', Math.random() * dur);
  }
  /** Aggressive jumpscare stinger: distorted screech, impact and static, all at once. */
  scareHit(level = 1) {
    if (!this.ctx) return;
    const d = this.dist();
    this.tone(d, 420, 2400, 0.35, 0.8 * level, 'sawtooth'); this.tone(d, 433, 2300, 0.4, 0.7 * level, 'square');
    this.tone(d, 2400, 300, 0.9, 0.6 * level, 'sawtooth', 0.3);
    this.tone(d, 61, 30, 0.9, 1 * level, 'sine');
    this.burst(d, 90, 0.7, 1 * level, 0.7, 'lowpass');
    this.burst(d, 3500, 0.6, 0.9 * level, 0.8, 'bandpass');
    this.staticBurst(0.6, 0.5 * level);
  }
  /** The kill: a longer, uglier version that cuts into dead air. */
  deathScare() {
    if (!this.ctx) return;
    this.scareHit(1.1);
    const d = this.dist();
    for (let i = 0; i < 4; i++) this.tone(d, 300 + i * 37, 1900 - i * 120, 0.5, 0.5, 'sawtooth', 0.45 + i * 0.12);
    this.burst(d, 70, 0.7, 1, 0.5, 'lowpass', 0.9);
    this.staticBurst(1.2, 0.6);
  }
}

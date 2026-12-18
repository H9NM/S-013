import * as THREE from 'three';
import { TallManModel } from './TallManModel';
import type { StopMotionModel } from './Flesh';
import type { Nav } from '../ai/Nav';
import type { World } from '../world/World';
import type { Door, HideSpot } from '../world/Entities';
import type { Audio } from '../systems/Audio';
import type { DiffParams, NoiseEvent, PlayerView } from '../core/Types';
import { WORLD_W, WORLD_D } from '../world/MapData';
import { NAV_W, NAV_RES } from '../world/World';
import type { Monster } from './Monster';

export type MState = 'stunned' | 'idle' | 'patrol' | 'watch' | 'suspicious' | 'investigate' | 'search' | 'hunt' | 'chase' | 'attack' | 'lost' | 'return' | 'checkHide';

export interface MonsterCtx {
  nav: Nav; world: World; hides: HideSpot[]; audio: Audio; diff: DiffParams;
  player: PlayerView; noises: NoiseEvent[];
  time(): number; hour(): number;
  patrol: THREE.Vector3[]; staffPatrol: THREE.Vector3[];
  lightAt(x: number, z: number): number;
  attackPlayer(dmg: number, from: HideSpot | null): void;
  emitNoise(x: number, z: number, radius: number, kind: string): void;
}

const ZX = 8, ZW = Math.ceil(WORLD_W / ZX), ZH = Math.ceil(WORLD_D / ZX);

/**
 * THE TALL MAN — slow showroom stalker. Watches from a distance, investigates sounds,
 * remembers hiding places it has seen used, and becomes more aggressive each hour.
 */
export class TallMan implements Monster {
  model: StopMotionModel;
  /** Movement speed relative to the Tall Man. */
  speedScale = 1;
  kind: 'tall' | 'crawler' | 'employee' = 'tall';
  /** Own patrol route (the Night Employee walks the staff areas). */
  patrolPts: THREE.Vector3[] | null = null;
  dmgMul = 1; sightMul = 1;
  pos = new THREE.Vector3(); yaw = 0; speed = 0;
  state: MState = 'idle'; stateT = 0;
  awareness = 0;
  lastKnown = new THREE.Vector3(); lastSeenT = -99; lastSeenVel = new THREE.Vector3();
  seesPlayer = false;
  private path: THREE.Vector3[] = []; private pathI = 0; private goal = new THREE.Vector3(); private repathT = 0;
  private stuckT = 0; lastPos = new THREE.Vector3();
  private perceiveT = 0; private lastNoiseT = 0;
  private stepPhase = 0; private breathT = 2; private clickT = 4; private screechT = -99;
  private doorWait = 0;
  private searchQueue: HideSpot[] = []; private checking: HideSpot | null = null;
  private recentPatrol: number[] = [];
  /** Memory: hiding spots it has seen used (id -> times). */
  knownSpots = new Map<number, number>();
  heat = new Float32Array(ZW * ZH);
  runMul = 1;
  private huntT = 60;
  private sawHide: HideSpot | null = null;
  private attackHit = false;
  stats = { spotted: 0 };

  constructor(public ctx: MonsterCtx, start: THREE.Vector3, model?: StopMotionModel, kind: 'tall' | 'crawler' | 'employee' = 'tall') {
    this.model = model ?? new TallManModel(); this.kind = kind;
    // the Crawler: fast for its size, but weaker and short-sighted
    if (kind === 'crawler') { this.speedScale = 0.9; this.sightMul = 0.8; this.dmgMul = 0.6; }
    if (kind === 'employee') { this.speedScale = 0.95; this.sightMul = 1.25; this.dmgMul = 0.5; }
    this.pos.copy(start); this.lastPos.copy(start);
    this.model.root.position.copy(start);
    this.stateT = ctx.diff.grace; // dormant at the start of the night
  }

  get aggression() { return Math.min(1, this.ctx.hour() / 5); }

  private set(s: MState, t = 0) {
    this.state = s; this.stateT = t; this.path = []; this.repathT = 0;
  }

  private canOpen = (d: Door) => {
    if (d.kind === 'normal') return true;
    if (d.kind === 'key') return this.kind === 'employee' || this.ctx.hour() >= this.ctx.diff.keyDoorsHour;
    return false;
  };

  private zone(x: number, z: number) { return Math.min(ZH - 1, Math.max(0, Math.floor(z / ZX))) * ZW + Math.min(ZW - 1, Math.max(0, Math.floor(x / ZX))); }
  private addHeat(x: number, z: number, v: number) { this.heat[this.zone(x, z)] += v; }

  // ------------------------------------------------------------------ perception
  private perceive(dt: number) {
    const c = this.ctx, p = c.player, d = c.diff;
    const eye = new THREE.Vector3(this.pos.x, this.model.eyeH, this.pos.z);
    this.seesPlayer = false;
    if (p.alive && !p.hidden) {
      const dx = p.pos.x - this.pos.x, dz = p.pos.z - this.pos.z, dist = Math.hypot(dx, dz);
      const facing = Math.sin(this.yaw) * dx + Math.cos(this.yaw) * dz;
      const inFov = dist < 2.2 || facing / Math.max(dist, 0.01) > Math.cos(1.1);
      const light = c.lightAt(p.pos.x, p.pos.z);
      let range = this.sightMul * d.sight * (0.55 + light * 0.6) * (1 + this.aggression * 0.25);
      if (p.crouch) range *= 0.6; if (p.prone) range *= 0.4;
      // a flashlight is visible from far away, especially if pointed at it
      let beam = false;
      if (p.flashlightOn) {
        range = Math.max(range, d.sight * 1.5);
        const toM = new THREE.Vector3(-dx, 0, -dz).normalize();
        beam = toM.dot(new THREE.Vector3(p.forward.x, 0, p.forward.z).normalize()) > 0.93 && dist < 38;
      }
      const chest = p.pos.y + (p.prone ? 0.3 : p.crouch ? 0.8 : 1.3);
      if ((inFov || beam) && (dist < range || beam) && c.nav.los(this.pos.x, eye.y, this.pos.z, p.pos.x, chest, p.pos.z)) {
        this.seesPlayer = true;
        const rate = d.awareRate * (1 + this.aggression * 0.6) * (beam ? 2.5 : 1) * Math.max(0.15, 1.6 - dist / range) * (p.sprinting ? 1.5 : 1);
        this.awareness = Math.min(1.5, this.awareness + rate * dt);
        this.lastKnown.copy(p.pos); this.lastSeenT = c.time(); this.lastSeenVel.copy(p.vel);
        this.addHeat(p.pos.x, p.pos.z, dt * 0.5);
      }
    } else if (p.hidden && p.alive) {
      // did it watch the player climb in?
      const sp = p.hidden;
      if (c.time() - p.hiddenAt < 0.5 && c.time() - this.lastSeenT < 0.8 && Math.hypot(sp.x - this.pos.x, sp.z - this.pos.z) < 18) {
        this.sawHide = sp;
        this.knownSpots.set(sp.id, (this.knownSpots.get(sp.id) ?? 0) + 2);
      }
    }
    if (!this.seesPlayer) this.awareness = Math.max(0, this.awareness - dt * (this.state === 'chase' ? 0.05 : 0.12));

    // hearing
    for (const n of c.noises) {
      if (n.t <= this.lastNoiseT) continue;
      let r = n.radius * d.hearing * (1 + this.aggression * 0.3);
      if (n.kind === 'run') r *= this.runMul;
      r *= c.nav.occlusion(n.x, n.z, this.pos.x, this.pos.z);
      const dist = Math.hypot(n.x - this.pos.x, n.z - this.pos.z);
      if (dist < r) this.onHear(n, dist);
    }
    if (c.noises.length) this.lastNoiseT = c.noises[c.noises.length - 1].t;
  }

  private onHear(n: NoiseEvent, dist: number) {
    if (n.fromPlayer) { this.addHeat(n.x, n.z, 0.6); if (n.kind === 'run') this.runMul = Math.min(1.5, this.runMul + 0.015); }
    if (this.state === 'chase' || this.state === 'attack' || this.state === 'checkHide') return;
    const jitter = Math.min(4, dist * 0.12);
    const tx = n.x + (Math.random() - 0.5) * jitter, tz = n.z + (Math.random() - 0.5) * jitter;
    this.lastKnown.set(tx, 0, tz);
    if (this.state === 'idle' && this.stateT > 0) this.stateT = 0; // wake early
    if (n.kind === 'alarm' || n.radius > 20) { this.set('investigate'); this.investigateRun = true; return; }
    if (this.state === 'investigate' || this.state === 'search') { this.set('investigate'); return; }
    this.set('suspicious', 0.8 + Math.random() * 0.6);
    this.investigateRun = false;
  }
  private investigateRun = false;

  // ------------------------------------------------------------------ movement
  private moveTo(target: THREE.Vector3, speed: number, dt: number): boolean {
    const c = this.ctx;
    if (this.doorWait > 0) { this.doorWait -= dt; this.speed = 0; return false; }
    this.repathT -= dt;
    if (!this.path.length || this.repathT <= 0 || this.goal.distanceToSquared(target) > 1.5) {
      this.goal.copy(target);
      this.path = c.nav.findPath(this.pos.x, this.pos.z, target.x, target.z, this.canOpen) ?? [];
      this.pathI = 0; this.repathT = this.state === 'chase' ? 0.35 : 2;
      if (!this.path.length) { this.speed = 0; return Math.hypot(target.x - this.pos.x, target.z - this.pos.z) < 1.2; }
    }
    let wp = this.path[this.pathI];
    while (wp && Math.hypot(wp.x - this.pos.x, wp.z - this.pos.z) < 0.45) { this.pathI++; wp = this.path[this.pathI]; }
    if (!wp) { this.speed = 0; return true; }
    // doors ahead?
    const dx = wp.x - this.pos.x, dz = wp.z - this.pos.z, L = Math.hypot(dx, dz);
    let duckNear = 0;
    for (let s = 0.4; s <= 1.6; s += 0.3) {
      const k = Math.min(1, s / L);
      const i = c.world.navIndex(this.pos.x + dx * k, this.pos.z + dz * k);
      const d = c.nav.doorAt(i);
      if (d) {
        duckNear = 1;
        if (!d.open) {
          if (this.canOpen(d)) {
            d.open = true; d.lastToggle = c.time(); this.doorWait = 0.5;
            c.audio.doorSound(new THREE.Vector3(d.x, 1.2, d.z), true);
            if (d.kind === 'key' && d.light) (d.light.material as THREE.MeshStandardMaterial).emissive.setHex(0xffaa00);
            return false;
          } else { this.path = []; this.repathT = 0; return false; }
        }
      }
    }
    this.model.duck += ((duckNear ? 1 : 0) - this.model.duck) * Math.min(1, dt * 5);
    const want = Math.atan2(dx, dz);
    let dy = want - this.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
    const turnRate = speed > 3 ? 7 : 3.2;
    this.yaw += Math.sign(dy) * Math.min(Math.abs(dy), turnRate * dt);
    const align = Math.max(0.15, Math.cos(Math.min(Math.abs(dy), Math.PI / 2)));
    const v = speed * align * (1 - this.model.duck * 0.35) * this.model.speedMul * this.speedScale;
    this.speed += (v - this.speed) * Math.min(1, dt * 4);
    this.pos.x += Math.sin(this.yaw) * this.speed * dt;
    this.pos.z += Math.cos(this.yaw) * this.speed * dt;
    this.collide();
    return false;
  }

  private collide() {
    const r = 0.32;
    for (const c of this.ctx.world.near(this.pos.x, this.pos.z, 1)) {
      if (!c.enabled || c.h < 0.3) continue;
      const nx = Math.max(c.minX, Math.min(this.pos.x, c.maxX)), nz = Math.max(c.minZ, Math.min(this.pos.z, c.maxZ));
      const dx = this.pos.x - nx, dz = this.pos.z - nz, d2 = dx * dx + dz * dz;
      if (d2 < r * r) {
        if (d2 > 1e-8) { const d = Math.sqrt(d2); this.pos.x += (dx / d) * (r - d); this.pos.z += (dz / d) * (r - d); }
        else this.pos.x += r;
      }
    }
  }

  private faceTowards(x: number, z: number, dt: number, rate = 3) {
    const want = Math.atan2(x - this.pos.x, z - this.pos.z);
    let dy = want - this.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
    this.yaw += Math.sign(dy) * Math.min(Math.abs(dy), rate * dt);
  }

  // ------------------------------------------------------------------ decisions
  private pickPatrol(): THREE.Vector3 {
    const c = this.ctx;
    const pts = this.patrolPts ?? [...c.patrol, ...(c.hour() >= c.diff.keyDoorsHour ? c.staffPatrol : [])];
    let total = 0; const w = pts.map((p, i) => {
      if (this.recentPatrol.includes(i)) return 0;
      const v = 1 + this.heat[this.zone(p.x, p.z)] * (0.5 + this.aggression);
      total += v; return v;
    });
    let r = Math.random() * total, idx = 0;
    for (; idx < w.length - 1; idx++) { r -= w[idx]; if (r <= 0) break; }
    this.recentPatrol.push(idx); if (this.recentPatrol.length > 4) this.recentPatrol.shift();
    return pts[idx].clone();
  }

  private buildSearch(cx: number, cz: number) {
    const c = this.ctx;
    const check = c.diff.hideCheck + this.aggression * 0.15;
    this.searchQueue = c.hides
      .filter((h) => Math.hypot(h.x - cx, h.z - cz) < 7.5)
      .filter((h) => this.knownSpots.has(h.id) ? Math.random() < 0.55 + 0.15 * (this.knownSpots.get(h.id)! ) : Math.random() < check)
      .sort((a, b) => Math.hypot(a.x - this.pos.x, a.z - this.pos.z) - Math.hypot(b.x - this.pos.x, b.z - this.pos.z))
      .slice(0, 3);
  }

  private stunT = 0;
  /** Knocked down by a stun gun: it convulses on the spot, then gets up having lost you. */
  stun(sec: number) {
    this.stunT = sec; this.set('stunned', sec); this.awareness = 0; this.sawHide = null; this.checking = null; this.searchQueue = [];
    this.ctx.audio.monsterScreech(this.headPos());
  }

  update(dt: number) {
    const c = this.ctx, p = c.player, d = c.diff;
    if (this.stunT > 0) {
      this.stunT -= dt; this.speed = 0;
      const m = this.model;
      m.run = 0; m.search = 0; m.attack = 0; m.jawOpen = 0.9 + Math.random() * 0.3;
      m.duck = Math.min(1, m.duck + dt * 3); m.targetHeadPitch = 0.9; m.targetHeadYaw = Math.sin(c.time() * 23) * 0.8;
      m.update(dt, 0); m.place(this.pos, this.yaw + (Math.random() - 0.5) * 0.3);
      if (this.stunT <= 0) { this.awareness = 0.3; this.set('lost', 1.5); }
      return;
    }
    this.stateT -= dt;
    this.perceiveT -= dt;
    if (this.perceiveT <= 0) { this.perceive(0.1); this.perceiveT = 0.1; }
    for (let i = 0; i < this.heat.length; i++) this.heat[i] *= 1 - dt * 0.004;

    const walk = 1.35 * d.speed * (1 + this.aggression * 0.25);
    const fast = 2.3 * d.speed * (1 + this.aggression * 0.2);
    const run = (4.35 + this.aggression * 0.45) * d.speed;
    const distP = Math.hypot(p.pos.x - this.pos.x, p.pos.z - this.pos.z);
    let targetRun = 0, targetSearch = 0, targetAttack = 0, jaw = 0.05;

    // seen climbing into a hiding place -> go straight there
    if (this.sawHide && this.state !== 'checkHide' && this.state !== 'attack') {
      this.checking = this.sawHide; this.sawHide = null; this.set('checkHide', 1.6); this.rushHide = true; this.checkT = 0;
    }
    // full recognition -> chase
    if (this.awareness >= 1 && this.seesPlayer && !['chase', 'attack', 'checkHide', 'lost'].includes(this.state)) {
      this.set('chase');
      if (c.time() - this.screechT > 15) {
        if (this.kind === 'employee') {
          // it reports you: the whistle carries through the whole store and brings the others
          c.audio.whistle(this.headPos()); c.audio.sting(); c.emitNoise(p.pos.x, p.pos.z, 60, 'whistle');
        } else c.audio.monsterScreech(this.headPos());
        if (this.kind !== 'employee') c.audio.sting();
        this.screechT = c.time();
      }
      this.stats.spotted++;
    }

    switch (this.state) {
      case 'idle': {
        this.speed = 0; this.model.targetHeadYaw = Math.sin(c.time() * 0.4) * 0.8;
        if (this.stateT <= 0) this.set('patrol');
        if (this.seesPlayer && distP > 10) this.set('watch', 2.5 + Math.random() * 2.5);
        break;
      }
      case 'patrol': {
        if (this.patrolTarget === null) this.patrolTarget = this.pickPatrol();
        if (this.moveTo(this.patrolTarget, walk, dt)) { this.patrolTarget = null; this.set('idle', 1.5 + Math.random() * 3); }
        this.model.targetHeadYaw = Math.sin(c.time() * 0.6) * 0.5;
        if (this.seesPlayer && this.awareness < 1) this.set(distP > 11 ? 'watch' : 'suspicious', distP > 11 ? 2.5 + Math.random() * 3 : 0.7);
        // late night: hunts the area the player has been active in
        this.huntT -= dt;
        if (c.hour() >= 3 && this.huntT <= 0) { this.huntT = 70 - this.aggression * 35; this.startHunt(); }
        break;
      }
      case 'watch': { // stands perfectly still and stares
        this.speed = 0; this.faceTowards(p.pos.x, p.pos.z, dt, 1.2);
        this.lookAt(p.eye); jaw = 0.25;
        if (this.stateT <= 0) {
          if (this.awareness >= 0.6 || Math.random() < 0.5 + this.aggression * 0.4) { this.set('investigate'); this.investigateRun = false; }
          else { this.patrolTarget = this.pickPatrol(); this.set('patrol'); }
        }
        break;
      }
      case 'suspicious': {
        this.speed = 0; this.faceTowards(this.lastKnown.x, this.lastKnown.z, dt, 2.5); this.lookAt(new THREE.Vector3(this.lastKnown.x, 1, this.lastKnown.z));
        if (this.stateT <= 0) this.set('investigate');
        break;
      }
      case 'investigate': case 'hunt': {
        targetRun = this.investigateRun ? 0.6 : 0;
        if (this.moveTo(this.lastKnown, this.investigateRun ? run * 0.8 : fast, dt) || this.stuck(dt)) {
          this.buildSearch(this.lastKnown.x, this.lastKnown.z); this.set('search', 4 + Math.random() * 3);
        }
        this.model.targetHeadYaw = Math.sin(c.time() * 1.3) * 0.6;
        break;
      }
      case 'search': {
        targetSearch = 1;
        if (this.searchQueue.length && !this.checking) { this.checking = this.searchQueue.shift()!; this.set('checkHide', 1.8); this.rushHide = false; this.checkT = 0; break; }
        this.speed = 0; this.model.targetHeadYaw = Math.sin(c.time() * 1.7) * 1.1; this.model.targetHeadPitch = Math.sin(c.time() * 0.9) * 0.3;
        this.clickT -= dt; if (this.clickT <= 0) { c.audio.monsterClick(this.headPos()); this.clickT = 1.5 + Math.random() * 2; }
        if (this.stateT <= 0) this.set('lost', 2);
        break;
      }
      case 'checkHide': {
        const h = this.checking!;
        targetSearch = 0.6;
        const arrived = this.moveTo(new THREE.Vector3(h.x, 0, h.z), this.rushHide ? run * 0.8 : fast, dt) || Math.hypot(h.x - this.pos.x, h.z - this.pos.z) < 0.7 || this.stuck(dt);
        if (arrived) {
          this.speed = 0; this.faceTowards(h.cam.x, h.cam.z, dt, 4); this.lookAt(h.cam); targetSearch = 1;
          this.model.duck = Math.min(1, this.model.duck + dt * (h.kind === 'bed' || h.kind === 'table' ? 2 : 0.6));
          for (const dd of h.doors) dd.obj.rotation.y += (dd.open - dd.obj.rotation.y) * Math.min(1, dt * 6);
          this.checkT += dt;
          if (this.checkT > 0.9) {
            if (p.hidden === h && p.alive) {
              this.knownSpots.set(h.id, (this.knownSpots.get(h.id) ?? 0) + 2);
              c.attackPlayer(Math.round(d.damage * this.dmgMul), h); this.attackHit = true; jaw = 1;
              this.checkT = 0; this.checking = null; this.closeLater = h; this.set('lost', 2.5);
            } else if (this.checkT > 1.8) {
              this.checkT = 0; this.closeLater = h; this.checking = null;
              if (this.searchQueue.length) { this.checking = this.searchQueue.shift()!; }
              else this.set('search', 3);
            }
          }
        }
        break;
      }
      case 'chase': {
        targetRun = 1; jaw = 0.75;
        if (this.seesPlayer) this.lastKnown.copy(p.pos);
        const lost = c.time() - this.lastSeenT;
        // predict a little along the last seen direction once out of sight
        const tgt = lost > 0.3 ? this.lastKnown.clone().addScaledVector(this.lastSeenVel, Math.min(1.5, lost)) : p.pos;
        this.moveTo(tgt, run, dt); this.lookAt(p.eye);
        if (this.seesPlayer && distP < 1.7) { this.set('attack', 0.55); this.attackHit = false; }
        else if (lost > d.memory + this.aggression * 2 || (lost > 0.6 && this.stuck(dt))) {
          this.awareness = 0.5; this.buildSearch(this.lastKnown.x, this.lastKnown.z); this.set('search', 5 + this.aggression * 4);
        }
        break;
      }
      case 'attack': {
        targetAttack = 1; jaw = 1; this.speed *= 0.9;
        this.faceTowards(p.pos.x, p.pos.z, dt, 8); this.lookAt(p.eye);
        this.pos.x += Math.sin(this.yaw) * 1.2 * dt; this.pos.z += Math.cos(this.yaw) * 1.2 * dt; this.collide();
        if (this.stateT <= 0 && !this.attackHit) {
          this.attackHit = true;
          if (distP < 2.2 && !p.hidden && p.alive && c.nav.los(this.pos.x, 2.5, this.pos.z, p.pos.x, p.eye.y, p.pos.z)) c.attackPlayer(Math.round(d.damage * this.dmgMul), null);
          this.set('lost', 2.2);
        }
        break;
      }
      case 'lost': {
        this.speed = 0; jaw = 0.4; this.model.targetHeadYaw = Math.sin(c.time() * 2.5) * 0.9;
        if (this.stateT <= 0) {
          if (this.seesPlayer && p.alive) this.set('chase');
          else { this.set('return'); this.patrolTarget = this.pickPatrol(); }
        }
        break;
      }
      case 'return': {
        if (!this.patrolTarget) this.patrolTarget = this.pickPatrol();
        if (this.moveTo(this.patrolTarget, walk, dt) || this.stuck(dt)) { this.patrolTarget = null; this.set('idle', 2); }
        if (this.seesPlayer && this.awareness < 1) this.set('suspicious', 0.6);
        break;
      }
    }
    // close doors of a hiding place after inspecting it
    if (this.closeLater && this.closeLater !== this.checking) {
      let done = true;
      for (const dd of this.closeLater.doors) { dd.obj.rotation.y += (dd.closed - dd.obj.rotation.y) * Math.min(1, dt * 3); if (Math.abs(dd.closed - dd.obj.rotation.y) > 0.02) done = false; }
      if (done) this.closeLater = null;
    }
    if (this.state !== 'checkHide' && !this.isAtDoor()) this.model.duck += (0 - this.model.duck) * Math.min(1, dt * 3);
    if (!['watch', 'suspicious', 'chase', 'attack', 'checkHide'].includes(this.state)) this.model.targetHeadPitch *= 0.95;

    // animation blend
    const m = this.model;
    m.run += (targetRun - m.run) * Math.min(1, dt * 3);
    m.search += (targetSearch - m.search) * Math.min(1, dt * 3);
    m.attack += (targetAttack - m.attack) * Math.min(1, dt * 8);
    m.jawOpen += (jaw - m.jawOpen) * Math.min(1, dt * 6);
    m.update(dt, Math.abs(this.speed));
    m.place(this.pos, this.yaw);

    if (m.cracked) { m.cracked = false; if (Math.hypot(p.pos.x - this.pos.x, p.pos.z - this.pos.z) < 22) c.audio.crack(this.headPos()); }
    // sounds: footsteps on each foot plant, breathing, clicks
    const ph = Math.floor(m.phase / Math.PI);
    if (ph !== this.stepPhase) { this.stepPhase = ph; if (this.speed > 0.3) { if (this.kind === 'crawler') c.audio.crawlStep(this.pos.clone().setY(0.1), m.run > 0.5); else if (this.kind === 'employee') c.audio.employeeStep(this.pos.clone().setY(0.1), m.run > 0.5); else c.audio.monsterStep(this.pos.clone().setY(0.1), m.run > 0.5); } }
    this.breathT -= dt;
    if (this.breathT <= 0 && this.kind !== 'employee') { c.audio.monsterBreath(this.headPos(), this.state === 'chase'); this.breathT = this.state === 'chase' ? 1.1 : 3 + Math.random() * 3; }
  }
  private patrolTarget: THREE.Vector3 | null = null;
  private checkT = 0; private rushHide = false;
  private startHunt() {
    // rough knowledge only: the hottest zone or the player's general area, never an exact position
    const p = this.ctx.player, hot = this.hottestZone();
    const useP = Math.random() < 0.35 + this.aggression * 0.3;
    const bx = useP ? p.pos.x : hot.x, bz = useP ? p.pos.z : hot.z;
    const t = this.ctx.nav.snap(bx + (Math.random() - 0.5) * 14, bz + (Math.random() - 0.5) * 14, this.canOpen);
    if (t < 0) return;
    this.lastKnown.set(((t % NAV_W) + 0.5) * NAV_RES, 0, (Math.floor(t / NAV_W) + 0.5) * NAV_RES);
    this.set('hunt'); this.investigateRun = false;
  }
  private closeLater: HideSpot | null = null;

  private isAtDoor() {
    const i = this.ctx.world.navIndex(this.pos.x, this.pos.z); return !!this.ctx.nav.doorAt(i);
  }
  private stuck(dt: number) {
    if (this.speed < 0.05 && this.doorWait <= 0) this.stuckT += dt; else if (this.pos.distanceTo(this.lastPos) > 0.02) this.stuckT = 0;
    this.lastPos.copy(this.pos);
    if (this.stuckT > 2.5) { this.stuckT = 0; return true; }
    return false;
  }
  private hottestZone() {
    let best = 0, bi = -1;
    for (let i = 0; i < this.heat.length; i++) if (this.heat[i] > best) { best = this.heat[i]; bi = i; }
    if (bi < 0) return this.pickPatrol();
    return new THREE.Vector3((bi % ZW) * ZX + ZX / 2, 0, Math.floor(bi / ZW) * ZX + ZX / 2);
  }
  headPos() { return new THREE.Vector3(this.pos.x, this.model.headH, this.pos.z); }
  private lookAt(t: THREE.Vector3) {
    const h = this.headPos();
    const want = Math.atan2(t.x - h.x, t.z - h.z);
    let dy = want - this.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
    this.model.targetHeadYaw = Math.max(-1.3, Math.min(1.3, dy));
    this.model.targetHeadPitch = Math.max(-0.4, Math.min(1.1, Math.atan2(h.y - t.y, Math.hypot(t.x - h.x, t.z - h.z))));
  }
}

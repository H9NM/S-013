import * as THREE from 'three';
import type { StopMotionModel } from './Flesh';
import type { MonsterCtx } from './TallMan';
import type { Door } from '../world/Entities';

export type MonsterKind = 'tall' | 'crawler' | 'employee' | 'customer' | 'unknown';

/** What the game needs from any creature. */
export interface Monster {
  kind: MonsterKind;
  pos: THREE.Vector3; yaw: number;
  state: string;
  model: StopMotionModel;
  update(dt: number): void;
  headPos(): THREE.Vector3;
  /** Hit by a stun gun. */
  stun(sec: number): void;
}

/** Path-following and collision for the simpler creatures. */
export abstract class Walker implements Monster {
  abstract kind: MonsterKind;
  pos = new THREE.Vector3(); yaw = 0; speed = 0;
  state = 'idle'; stateT = 0;
  protected path: THREE.Vector3[] = []; protected pathI = 0; protected repathT = 0; protected goal = new THREE.Vector3();
  constructor(public ctx: MonsterCtx, public model: StopMotionModel, start: THREE.Vector3) {
    this.pos.copy(start); model.root.position.copy(start);
  }
  abstract update(dt: number): void;
  abstract stun(sec: number): void;
  headPos() { return new THREE.Vector3(this.pos.x, this.model.headH, this.pos.z); }
  protected canOpen = (d: Door) => d.kind === 'normal';
  protected distP() { const p = this.ctx.player.pos; return Math.hypot(p.x - this.pos.x, p.z - this.pos.z); }

  /** Walk towards a target along the nav grid; true when arrived (or no path). */
  protected moveTo(target: THREE.Vector3, speed: number, dt: number, turn = 8): boolean {
    const c = this.ctx;
    this.repathT -= dt;
    if (!this.path.length || this.repathT <= 0 || this.goal.distanceToSquared(target) > 1.5) {
      this.goal.copy(target);
      this.path = c.nav.findPath(this.pos.x, this.pos.z, target.x, target.z, this.canOpen) ?? [];
      this.pathI = 0; this.repathT = 0.5;
      if (!this.path.length) { this.speed = 0; return true; }
    }
    let wp = this.path[this.pathI];
    while (wp && Math.hypot(wp.x - this.pos.x, wp.z - this.pos.z) < 0.45) { this.pathI++; wp = this.path[this.pathI]; }
    if (!wp) { this.speed = 0; return true; }
    const dx = wp.x - this.pos.x, dz = wp.z - this.pos.z;
    // open ordinary doors on the way
    const L = Math.hypot(dx, dz);
    for (let s = 0.4; s <= 1.2; s += 0.4) {
      const k = Math.min(1, s / L), d = c.nav.doorAt(c.world.navIndex(this.pos.x + dx * k, this.pos.z + dz * k));
      if (d && !d.open) { if (this.canOpen(d)) { d.open = true; d.lastToggle = c.time(); c.audio.doorSound(new THREE.Vector3(d.x, 1.2, d.z), true); } else { this.path = []; return false; } }
    }
    const want = Math.atan2(dx, dz);
    let dy = want - this.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
    this.yaw += Math.sign(dy) * Math.min(Math.abs(dy), turn * dt);
    this.speed += (speed - this.speed) * Math.min(1, dt * 6);
    this.pos.x += Math.sin(this.yaw) * this.speed * dt; this.pos.z += Math.cos(this.yaw) * this.speed * dt;
    this.collide();
    return false;
  }
  protected collide() {
    const r = 0.3;
    for (const c of this.ctx.world.near(this.pos.x, this.pos.z, 1)) {
      if (!c.enabled || c.h < 0.3) continue;
      const nx = Math.max(c.minX, Math.min(this.pos.x, c.maxX)), nz = Math.max(c.minZ, Math.min(this.pos.z, c.maxZ));
      const dx = this.pos.x - nx, dz = this.pos.z - nz, d2 = dx * dx + dz * dz;
      if (d2 < r * r) { if (d2 > 1e-8) { const d = Math.sqrt(d2); this.pos.x += (dx / d) * (r - d); this.pos.z += (dz / d) * (r - d); } else this.pos.x += r; }
    }
  }
  protected face(x: number, z: number) { this.yaw = Math.atan2(x - this.pos.x, z - this.pos.z); }
  /** Point farthest from the player in a list (not too close to where it is now). */
  protected farFrom(pts: THREE.Vector3[]) {
    const p = this.ctx.player.pos; let best = pts[0], bd = -1;
    for (const q of pts) { const d = q.distanceTo(p) + Math.random() * 6; if (d > bd) { bd = d; best = q; } }
    return best.clone();
  }
}

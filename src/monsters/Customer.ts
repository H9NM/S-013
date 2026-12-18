import * as THREE from 'three';
import { Walker } from './Monster';
import { MannequinModel } from './OtherModels';
import type { MonsterCtx } from './TallMan';

/**
 * THE CUSTOMER — a mannequin that walks the showroom. It cannot move while it is seen:
 * looked at, in the light, with nothing in between. Look away (or let your light die)
 * and it closes the distance fast. It never chases; it is simply nearer every time.
 */
export class Customer extends Walker {
  kind = 'customer' as const;
  declare model: MannequinModel;
  seen = false;
  private creakT = 1; private wasSeen = true; private moved = 0; private attackT = 0;
  constructor(ctx: MonsterCtx, start: THREE.Vector3, private spots: THREE.Vector3[]) {
    super(ctx, new MannequinModel(), start);
    this.model.pose(0); this.state = 'frozen';
  }

  /** In view, close enough to make out, lit, and not behind anything. */
  private isSeen() {
    const c = this.ctx, p = c.player;
    if (!p.alive || p.hidden) return false;
    const dx = this.pos.x - p.eye.x, dz = this.pos.z - p.eye.z, d = Math.hypot(dx, dz);
    if (d > 32) return false;
    const fx = p.forward.x, fz = p.forward.z, fl = Math.hypot(fx, fz) || 1;
    const cos = (dx * fx + dz * fz) / (d * fl || 1);
    if (cos < 0.62) return false; // outside the field of view
    const lit = d < 3.5 || c.lightAt(this.pos.x, this.pos.z) > 0.18 || (p.flashlightOn && cos > 0.9 && d < 20);
    if (!lit) return false;
    return c.nav.los(p.eye.x, p.eye.y, p.eye.z, this.pos.x, 1.3, this.pos.z) || c.nav.los(p.eye.x, p.eye.y, p.eye.z, this.pos.x, 0.5, this.pos.z);
  }

  private stunT = 0;
  stun(sec: number) { if (this.state === 'gone') return; this.stunT = sec * 1.3; this.state = 'stunned'; this.speed = 0; this.model.frozen = true; this.ctx.audio.plastic(this.headPos(), 1.5); }

  update(dt: number) {
    const c = this.ctx, p = c.player, m = this.model;
    this.stateT -= dt;
    const distP = this.distP();
    if (this.stunT > 0) { this.stunT -= dt; if (this.stunT <= 0) this.state = 'frozen'; m.update(dt, 0); return; }
    if (this.state === 'gone') {
      m.root.visible = false;
      if (this.stateT <= 0) { this.pos.copy(this.farFrom(this.spots)); m.root.visible = true; m.place(this.pos, this.yaw); m.root.position.copy(this.pos); this.state = 'frozen'; }
      return;
    }
    if (this.state === 'attack') {
      m.attack = 1; m.jawOpen = Math.min(1.4, m.jawOpen + dt * 8); this.face(p.pos.x, p.pos.z); m.place(this.pos, this.yaw); m.update(dt, 0);
      m.root.position.copy(this.pos); m.root.rotation.y = this.yaw;
      this.attackT -= dt;
      if (this.attackT <= 0) {
        if (distP < 2 && p.alive && !p.hidden) c.attackPlayer(Math.round(c.diff.damage * 0.6), null);
        if (p.alive) { m.attack = 0; m.jawOpen = 0; this.state = 'gone'; this.stateT = 25 + Math.random() * 20; c.audio.staticBurst(0.4, 0.3); }
      }
      return;
    }
    this.seen = this.isSeen();
    m.frozen = this.seen;
    if (this.seen) {
      this.speed = 0;
      if (!this.wasSeen && this.moved > 1.5 && distP < 12) { c.audio.plastic(this.headPos(), 0.6); }
      this.moved = 0; this.state = 'frozen';
    } else if (p.alive && !p.hidden) {
      this.state = 'stalk';
      const sp = (3.4 + c.hour() * 0.15) * c.diff.speed;
      const before = this.pos.clone();
      this.moveTo(p.pos, sp, dt, 20);
      this.moved += before.distanceTo(this.pos);
      if (distP < 1.35) { this.state = 'attack'; this.attackT = 0.35; this.face(p.pos.x, p.pos.z); c.audio.plastic(this.headPos(), 1.4); }
      this.creakT -= dt;
      if (this.creakT <= 0 && distP < 16) { this.creakT = 1.2 + Math.random() * 2; c.audio.plastic(this.pos.clone().setY(1), 0.35); }
    } else {
      // can't find what it can't see: drift between the showroom sets
      this.state = 'idle';
      if (!this.wander || this.moveTo(this.wander, 1.4, dt)) this.wander = this.spots[(Math.random() * this.spots.length) | 0].clone();
    }
    this.wasSeen = this.seen;
    // it always faces you when you look back
    if (!this.seen) this.face(p.pos.x, p.pos.z);
    m.place(this.pos, this.yaw);
    m.update(dt, this.speed);
  }
  private wander: THREE.Vector3 | null = null;
}

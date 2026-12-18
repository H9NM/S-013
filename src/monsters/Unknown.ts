import * as THREE from 'three';
import { Walker } from './Monster';
import { UnknownModel } from './OtherModels';
import type { MonsterCtx } from './TallMan';

const inBasement = (x: number, z: number) => x > 64 && z > 32;

/**
 * THE UNKNOWN — lives in the underground storage and never leaves it. In the dark it is
 * almost invisible and it comes straight for you, slowly. Hold your light on it and it
 * comes apart and is somewhere else. The parking lights (once the generator runs) push it
 * back into the corners, but not all the way.
 */
export class Unknown extends Walker {
  kind = 'unknown' as const;
  declare model: UnknownModel;
  private whisperT = 3; private burnT = 0; private attackT = 0;
  drone = 0;
  constructor(ctx: MonsterCtx, start: THREE.Vector3, private spots: THREE.Vector3[]) {
    super(ctx, new UnknownModel(), start);
    this.state = 'lurk';
  }

  private inBeam() {
    const p = this.ctx.player;
    if (!p.flashlightOn) return false;
    const dx = this.pos.x - p.eye.x, dz = this.pos.z - p.eye.z, d = Math.hypot(dx, dz);
    if (d > 16) return false;
    const fl = Math.hypot(p.forward.x, p.forward.z) || 1, cos = (dx * p.forward.x + dz * p.forward.z) / (d * fl);
    return cos > (d < 3 ? 0.8 : 0.93) && this.ctx.nav.los(p.eye.x, p.eye.y, p.eye.z, this.pos.x, 1.2, this.pos.z);
  }

  update(dt: number) {
    const c = this.ctx, p = c.player, m = this.model;
    this.stateT -= dt;
    const distP = this.distP(), here = inBasement(p.pos.x, p.pos.z) && p.alive;
    this.drone = here && this.state !== 'gone' ? Math.max(0, 1 - distP / 14) : 0;
    let vis = 0.0;
    switch (this.state) {
      case 'gone':
        if (this.stateT <= 0) { this.pos.copy(this.farFrom(this.spots)); this.state = 'lurk'; m.place(this.pos, this.yaw); }
        break;
      case 'lurk':
        this.speed = 0; this.face(p.pos.x, p.pos.z);
        if (here && !p.hidden && this.stateT <= 0) this.state = 'approach';
        break;
      case 'approach': {
        if (!here || p.hidden) { this.state = 'lurk'; this.stateT = 2; break; }
        const lit = c.lightAt(this.pos.x, this.pos.z);
        const sp = (1.25 + c.hour() * 0.12) * c.diff.speed * (lit > 0.3 ? 0.45 : 1) * (distP < 6 ? 1.6 : 1);
        this.moveTo(p.pos, sp, dt, 4);
        if (this.inBeam()) { this.burnT += dt; vis = 0.6; if (this.burnT > 0.35) this.dissolve(); }
        else this.burnT = Math.max(0, this.burnT - dt);
        if (distP < 1.2) { this.state = 'attack'; this.attackT = 0.3; m.attack = 1; m.jawOpen = 1.2; c.audio.scareHit(0.7); }
        this.whisperT -= dt;
        if (this.whisperT <= 0 && distP < 12) { this.whisperT = 2.5 + Math.random() * 3; c.audio.whisper(this.headPos()); }
        break;
      }
      case 'attack':
        this.face(p.pos.x, p.pos.z); vis = 1; this.attackT -= dt;
        if (this.attackT <= 0) {
          if (distP < 2 && p.alive) c.attackPlayer(Math.round(c.diff.damage * 0.8), null);
          if (p.alive) { m.attack = 0; m.jawOpen = 0; this.state = 'gone'; this.stateT = 18 + Math.random() * 14; }
        }
        break;
    }
    m.root.visible = this.state !== 'gone';
    // almost invisible; a little more solid in the light or right up close
    m.shade.opacity = Math.min(0.97, 0.35 + vis * 0.6 + Math.max(0, 1 - distP / 5) * 0.5);
    m.run = this.state === 'approach' && distP < 6 ? 0.7 : 0; m.attack += ((this.state === 'attack' ? 1 : 0) - m.attack) * Math.min(1, dt * 8);
    m.targetHeadPitch = -0.1; m.targetHeadYaw = 0;
    m.update(dt, this.speed);
    m.place(this.pos, this.yaw);
  }

  stun(_sec: number) { if (this.state !== 'gone') this.dissolve(); }

  /** The beam tears it apart: static, a gasp, and it is elsewhere. */
  private dissolve() {
    const c = this.ctx; this.burnT = 0;
    c.audio.staticBurst(0.5, 0.5); c.audio.whisper(this.headPos());
    this.state = 'gone'; this.stateT = 6 + Math.random() * 8;
    this.path = [];
  }
}

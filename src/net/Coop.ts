import * as THREE from 'three';
import type { Game } from '../core/Game';
import type { Net, Msg } from './Net';
import { Avatar } from './Avatar';
import type { PlayerView, EndKind } from '../core/Types';
import type { Monster, MonsterKind } from '../monsters/Monster';
import type { StopMotionModel } from '../monsters/Flesh';
import { TallManModel } from '../monsters/TallManModel';
import { CrawlerModel } from '../monsters/CrawlerModel';
import { EmployeeModel, MannequinModel, UnknownModel } from '../monsters/OtherModels';
import type { ItemKind } from '../world/Entities';
import type { Audio } from '../systems/Audio';

/** A guest as the host's simulation sees them. */
export class Remote {
  avatar: Avatar;
  view: PlayerView;
  pos = new THREE.Vector3(); eye = new THREE.Vector3(); vel = new THREE.Vector3(); forward = new THREE.Vector3(0, 0, -1);
  crouch = false; prone = false; sprinting = false; flashlightOn = false;
  hideId = -1; hiddenAt = -99; alive = true; health = 100;
  constructor(public id: string, public name: string, idx: number, game: Game) {
    this.avatar = new Avatar(name, idx);
    const r = this;
    this.view = {
      get pos() { return r.pos; }, get eye() { return r.eye; }, get vel() { return r.vel; },
      get crouch() { return r.crouch; }, get prone() { return r.prone; }, get sprinting() { return r.sprinting; },
      get flashlightOn() { return r.flashlightOn; }, get hidden() { return r.hideId >= 0 ? game.level.hides[r.hideId] ?? null : null; },
      get hiddenAt() { return r.hiddenAt; }, get alive() { return r.alive; }, get forward() { return r.forward; },
    };
  }
  apply(m: Msg, now: number) {
    const [x, y, z, yaw, pitch] = m.p as number[];
    this.vel.set((x - this.pos.x) * 15, 0, (z - this.pos.z) * 15);
    this.pos.set(x, y, z);
    this.crouch = !!m.cr; this.prone = !!m.pr; this.sprinting = !!m.sp; this.flashlightOn = !!m.fl;
    const eh = this.prone ? 0.4 : this.crouch ? 1.0 : 1.62;
    this.eye.set(x, y + eh, z);
    this.forward.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
    if (m.h !== this.hideId) { this.hideId = m.h; if (m.h >= 0) this.hiddenAt = now; }
    this.alive = !!m.al;
    const a = this.avatar; a.set(x, y, z, yaw, pitch); a.crouch = this.crouch; a.prone = this.prone; a.fl = this.flashlightOn; a.hidden = this.hideId >= 0; a.alive = this.alive;
  }
}

/** Client side: a creature drawn where the host says it is. */
class Puppet implements Monster {
  pos = new THREE.Vector3(); yaw = 0; state = 'patrol'; speed = 0;
  private tpos = new THREE.Vector3(); private tyaw = 0; private first = true;
  anim = { run: 0, atk: 0, jaw: 0, vis: 1 };
  private stepPh = 0; private lastState = ''; private sndT = 2;
  constructor(public kind: MonsterKind, public model: StopMotionModel, private audio: Audio) {}
  set(m: number[], st: string) {
    this.tpos.set(m[1], 0, m[2]); this.tyaw = m[3]; this.state = st;
    this.anim.run = m[4]; this.anim.atk = m[5]; this.anim.jaw = m[6]; this.anim.vis = m[7];
    if (this.first) { this.first = false; this.pos.copy(this.tpos); this.yaw = this.tyaw; this.model.root.position.copy(this.pos); }
  }
  update(dt: number) {
    const before = this.pos.clone();
    this.pos.lerp(this.tpos, Math.min(1, dt * 10));
    let dy = this.tyaw - this.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
    this.yaw += dy * Math.min(1, dt * 10);
    this.speed = before.distanceTo(this.pos) / Math.max(dt, 1e-3);
    const m = this.model;
    m.run = this.anim.run; m.attack = this.anim.atk; m.jawOpen = this.anim.jaw;
    if (m instanceof MannequinModel) m.frozen = this.state === 'frozen' || this.state === 'stunned' || this.state === 'idle' && this.speed < 0.05;
    if (m instanceof UnknownModel) m.shade.opacity = this.anim.vis;
    m.root.visible = this.state !== 'gone';
    m.update(dt, this.speed);
    m.place(this.pos, this.yaw);
    // the guest hears it too
    const a = this.audio, at = this.pos.clone().setY(0.1), run = m.run > 0.5;
    const ph = Math.floor(m.phase / Math.PI);
    if (ph !== this.stepPh) { this.stepPh = ph; if (this.speed > 0.3) { if (this.kind === 'crawler') a.crawlStep(at, run); else if (this.kind === 'employee') a.employeeStep(at, run); else if (this.kind === 'tall') a.monsterStep(at, run); } }
    this.sndT -= dt;
    if (this.sndT <= 0) {
      this.sndT = 1.5 + Math.random() * 2;
      if (this.kind === 'customer' && this.speed > 0.4) a.plastic(at.setY(1), 0.4);
      else if (this.kind === 'unknown' && this.state === 'approach') a.whisper(this.headPos());
      else if ((this.kind === 'tall' || this.kind === 'crawler') && this.state !== 'gone') a.monsterBreath(this.headPos(), this.state === 'chase');
    }
    if (this.state !== this.lastState) {
      if (this.state === 'chase') { if (this.kind === 'employee') a.whistle(this.headPos()); else a.monsterScreech(this.headPos()); a.sting(); }
      this.lastState = this.state;
    }
  }
  headPos() { return new THREE.Vector3(this.pos.x, this.model.headH, this.pos.z); }
  stun() { /* the host decides */ }
}

const makeModel = (k: MonsterKind): StopMotionModel =>
  k === 'crawler' ? new CrawlerModel() : k === 'employee' ? new EmployeeModel() : k === 'customer' ? new MannequinModel() : k === 'unknown' ? new UnknownModel() : new TallManModel();

/**
 * Co-op glue. The host runs the whole night and sends a snapshot ~15 times a second;
 * guests run their own movement, draw the creatures where the host puts them, and send
 * the host what they do (doors, pickups, puzzles, noise).
 */
export class Coop {
  remotes = new Map<string, Remote>();
  /** Client: creatures, by host index. */
  puppets: (Puppet | undefined)[] = [];
  /** Client: every other player (host included), keyed by id. */
  others = new Map<string, Avatar>();
  /** Last known pose of every player (both sides), for spectating. */
  poses = new Map<string, { name: string; p: number[]; al: boolean }>();
  private sendT = 0; private itemT = 0; private lastDoors = '';
  private doorLocalT = new Map<number, number>();
  spectating = '';

  constructor(public game: Game, public net: Net) {
    net.onMsg = (from, m) => this.onMsg(from, m);
    net.onClose = (why) => { game.ui.toast(why, 6); setTimeout(() => game.netLeft(why), 1500); };
  }
  get host() { return this.net.role === 'host'; }

  /** Host: after the night is built, make every guest's stand-in. */
  setupHost() {
    let i = 1;
    for (const p of this.net.players) if (p.id !== this.net.myId) {
      const r = new Remote(p.id, p.name, i++, this.game);
      const s = this.game.level.playerStart;
      r.pos.set(s.x + i * 0.8, 0, s.z); r.avatar.set(r.pos.x, 0, r.pos.z, Math.PI, 0);
      this.remotes.set(p.id, r); this.game.scene.add(r.avatar.root);
    }
  }
  /** Client: build avatars for everyone else. */
  setupClient() {
    let i = 0;
    for (const p of this.net.players) { if (p.id !== this.net.myId) { const a = new Avatar(p.name, i); this.others.set(p.id, a); this.game.scene.add(a.root); } i++; }
  }

  /** All players the creatures can go after (host side). */
  targets(): { id: string; view: PlayerView }[] {
    const out = [{ id: this.net.myId, view: this.game.pv }];
    for (const r of this.remotes.values()) if (r.alive) out.push({ id: r.id, view: r.view });
    return out;
  }
  anyAlive() { return this.game.player.alive || [...this.remotes.values()].some((r) => r.alive); }

  // ------------------------------------------------------------------ messages
  private onMsg(from: string, m: Msg) {
    const g = this.game;
    if (this.host) {
      const r = this.remotes.get(from);
      switch (m.t) {
        case 'me': if (r) r.apply(m, g.time); break;
        case 'noise': g.emitNoise(m.x, m.z, m.r, m.k, true); break;
        case 'act': g.remoteAct(from, m); break;
        case 'left': if (r) { g.scene.remove(r.avatar.root); this.remotes.delete(from); g.ui.toast(`${r.name} left the night.`, 4); } this.checkAllDead(); break;
        case 'dead': if (r) { r.alive = false; r.health = 0; g.ui.toast(`${r.name} did not make it.`, 5); } this.checkAllDead(); break;
      }
      return;
    }
    switch (m.t) {
      case 'snap': this.applySnap(m); break;
      case 'items': g.syncItems(m.list); break;
      case 'grant': g.granted(m.kind as ItemKind); break;
      case 'hit': g.remoteHit(m.dmg, m.hide, m.by); break;
      case 'toast': g.ui.toast(m.text, m.sec ?? 3); break;
      case 'end': g.end(m.kind as EndKind, true); break;
      // the host started another night for the group
      case 'start': g.startClient(this.net, m); break;
      case 'sfx': g.remoteSfx(m); break;
      case 'cp': g.markCheckpoint(); break;
    }
  }

  /** Host: does a monster's hit on a guest. */
  hit(id: string, dmg: number, hideId: number, by: number) {
    const r = this.remotes.get(id); if (!r) return;
    r.health -= dmg; if (r.health <= 0) r.alive = false;
    this.net.sendTo(id, { t: 'hit', dmg, hide: hideId, by });
  }
  checkAllDead() {
    if (this.host && this.game.mode !== 'over' && !this.anyAlive()) this.endAll('dead');
  }
  endAll(kind: EndKind) {
    this.net.broadcast({ t: 'end', kind });
  }
  toastAll(text: string, sec = 3) { this.net.broadcast({ t: 'toast', text, sec }); }

  // ------------------------------------------------------------------ per frame
  update(dt: number) {
    const g = this.game, p = g.player;
    for (const r of this.remotes.values()) r.avatar.update(dt);
    for (const a of this.others.values()) a.update(dt);
    for (const pu of this.puppets) pu?.update(dt);
    this.sendT -= dt; this.itemT -= dt;
    if (this.sendT > 0) return;
    this.sendT = 1 / 15;
    const me = [+p.pos.x.toFixed(2), +p.pos.y.toFixed(2), +p.pos.z.toFixed(2), +p.yaw.toFixed(3), +p.pitch.toFixed(3)];
    if (!this.host) {
      this.net.send({ t: 'me', p: me, cr: p.crouch ? 1 : 0, pr: p.prone ? 1 : 0, sp: p.sprinting ? 1 : 0, fl: p.flashlightOn ? 1 : 0, h: p.hidden ? g.level.hides.indexOf(p.hidden) : -1, al: p.alive ? 1 : 0 });
      return;
    }
    // host snapshot
    const mons = g.allMonsters().map((m) => {
      if (!m) return null;
      const mm = m.model, vis = m.kind === 'unknown' ? (mm as UnknownModel).shade.opacity : 1;
      return { k: m.kind, s: m.state, v: [0, +m.pos.x.toFixed(2), +m.pos.z.toFixed(2), +m.yaw.toFixed(3), +mm.run.toFixed(2), +mm.attack.toFixed(2), +mm.jawOpen.toFixed(2), +vis.toFixed(2)] };
    });
    const players: Record<string, any> = { [this.net.myId]: { n: this.net.name, p: me, cr: p.crouch ? 1 : 0, pr: p.prone ? 1 : 0, fl: p.flashlightOn ? 1 : 0, h: p.hidden ? 1 : 0, al: p.alive ? 1 : 0 } };
    for (const r of this.remotes.values()) {
      const a = r.avatar; players[r.id] = { n: r.name, p: [r.pos.x, r.pos.y, r.pos.z, a.yaw - 0, a.pitch], cr: r.crouch ? 1 : 0, pr: r.prone ? 1 : 0, fl: r.flashlightOn ? 1 : 0, h: r.hideId >= 0 ? 1 : 0, al: r.alive ? 1 : 0 };
    }
    const doors = g.level.doors.map((d) => (d.open ? 1 : 0) + (d.locked ? 2 : 0)).join('');
    this.net.broadcast({ t: 'snap', time: +g.time.toFixed(2), mons, players, doors, fuse: g.fuseIn ? 1 : 0, power: g.power ? 1 : 0, story: g.story.s });
    for (const [id, pl] of Object.entries(players)) this.poses.set(id, { name: pl.n, p: pl.p, al: !!pl.al });
    if (this.itemT <= 0) { this.itemT = 0.5; this.net.broadcast({ t: 'items', list: g.itemList() }); }
  }

  private applySnap(m: Msg) {
    const g = this.game;
    g.time = m.time;
    // creatures
    m.mons.forEach((mo: any, i: number) => {
      let pu = this.puppets[i];
      if (!mo) { if (pu) { g.scene.remove(pu.model.root); this.puppets[i] = undefined; } return; }
      if (!pu || pu.kind !== mo.k) {
        if (pu) g.scene.remove(pu.model.root);
        pu = new Puppet(mo.k, makeModel(mo.k), g.audio); this.puppets[i] = pu; g.scene.add(pu.model.root);
      }
      pu.set(mo.v, mo.s);
    });
    // players
    for (const [id, pl] of Object.entries(m.players as Record<string, any>)) {
      this.poses.set(id, { name: pl.n, p: pl.p, al: !!pl.al });
      const a = this.others.get(id); if (!a) continue;
      a.set(pl.p[0], pl.p[1], pl.p[2], pl.p[3], pl.p[4]); a.crouch = !!pl.cr; a.prone = !!pl.pr; a.fl = !!pl.fl; a.hidden = !!pl.h; a.alive = !!pl.al;
    }
    // doors (ignore ones this player just used, until the host has caught up)
    if (m.doors !== this.lastDoors) {
      this.lastDoors = m.doors;
      g.level.doors.forEach((d, i) => {
        const v = +m.doors[i], open = !!(v & 1), locked = !!(v & 2);
        if ((this.doorLocalT.get(i) ?? -9) > g.time - 1) return;
        if (d.open !== open) { d.open = open; g.audio.doorSound(new THREE.Vector3(d.x, 1.2, d.z), open); }
        if (d.locked !== locked) { d.locked = locked; if (!locked && d.light) (d.light.material as THREE.MeshStandardMaterial).emissive.setHex(0x22ff55); }
      });
    }
    g.syncFlags(!!m.fuse, !!m.power);
    g.story.sync(m.story);
  }
  /** Client: it was this player who moved that door. */
  touchedDoor(i: number) { this.doorLocalT.set(i, this.game.time); }

  /** Next living player to watch after dying. */
  nextSpectate() {
    const ids = [...this.poses.entries()].filter(([id, v]) => v.al && id !== this.net.myId).map(([id]) => id);
    if (!ids.length) return '';
    const i = ids.indexOf(this.spectating);
    this.spectating = ids[(i + 1) % ids.length];
    return this.spectating;
  }

  dispose() {
    for (const r of this.remotes.values()) this.game.scene.remove(r.avatar.root);
    for (const a of this.others.values()) this.game.scene.remove(a.root);
    for (const p of this.puppets) if (p) this.game.scene.remove(p.model.root);
    this.remotes.clear(); this.others.clear(); this.puppets = [];
  }
}

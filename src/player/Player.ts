import * as THREE from 'three';
import type { World } from '../world/World';
import type { HideSpot, ItemKind } from '../world/Entities';
import type { Input } from '../core/Input';
import type { Audio } from '../systems/Audio';
import type { DiffParams } from '../core/Types';
import { areaAt } from '../world/MapData';

const EYE = { stand: 1.62, crouch: 1.0, prone: 0.42 };
const SPEED = { walk: 2.7, sprint: 5.0, crouch: 1.35, prone: 0.7 };

/** First-person controller: movement, stamina, health, flashlight, hiding, inventory. */
export class Player {
  pos = new THREE.Vector3(); vel = new THREE.Vector3(); vy = 0; onGround = true;
  yaw = 0; pitch = 0; eyeH = EYE.stand;
  crouch = false; prone = false; sprinting = false;
  stamina = 1; exhausted = false; staminaDelay = 0;
  health = 100; alive = true; adrenaline = 0; hurtFlash = 0; shake = 0;
  battery = 100; flashlightOn = false; flicker = 0;
  inv: (ItemKind | null)[] = [null, null, null, null]; selected = 0;
  /** Shots left for the reusable guns. */
  ammo = { taser: 0, flare: 0, stun: 0 };
  hidden: HideSpot | null = null; hiddenAt = -99; hideT = 0; hideDir = 0; hideYaw = 0;
  private hideFrom = new THREE.Vector3();
  private stepDist = 0; private bob = 0; private breathT = 0;
  readonly forward = new THREE.Vector3();
  light: THREE.SpotLight;
  sensitivity = 1; invertY = false; touchSens = 1;
  stats = { hides: 0, items: 0 };

  constructor(public cam: THREE.PerspectiveCamera, private world: World, private audio: Audio, private diff: DiffParams,
    private emit: (x: number, z: number, r: number, kind: string) => void, shadows: boolean) {
    this.light = new THREE.SpotLight(0xfff1d6, 30, 26, 0.48, 0.45, 1.6);
    this.light.castShadow = shadows;
    this.light.shadow.mapSize.set(1024, 1024); this.light.shadow.camera.near = 0.2; this.light.shadow.bias = -0.0008;
    this.light.position.set(0.18, -0.2, 0.1);
    this.light.target.position.set(0, -0.3, -5);
    cam.add(this.light, this.light.target);
    this.light.visible = false;
  }

  get eye() { return this.cam.position; }

  spawn(p: THREE.Vector3, yaw: number) {
    this.pos.copy(p); this.yaw = yaw; this.pitch = 0; this.health = 100; this.alive = true; this.stamina = 1; this.battery = 100;
    this.hidden = null; this.crouch = this.prone = false; this.inv = [null, null, null, null]; this.flashlightOn = false; this.ammo = { taser: 0, flare: 0, stun: 0 };
  }

  addItem(k: ItemKind): boolean {
    const i = this.inv.indexOf(null); if (i < 0) return false;
    this.inv[i] = k; this.selected = i; this.stats.items++; return true;
  }
  has(k: ItemKind) { return this.inv.includes(k); }
  remove(k: ItemKind) { const i = this.inv.indexOf(k); if (i >= 0) this.inv[i] = null; }

  useSlot(i: number): string | null {
    const k = this.inv[i]; this.selected = i;
    if (k === 'battery') { if (this.battery > 95) return 'Flashlight is already full.'; this.battery = Math.min(100, this.battery + 65); this.inv[i] = null; this.audio.click(); return 'Replaced the flashlight battery.'; }
    if (k === 'medkit') { if (this.health >= 100) return 'You are not hurt.'; this.health = Math.min(100, this.health + 60); this.inv[i] = null; this.audio.pickup(); return 'Bandaged the wound. Health restored.'; }
    return null;
  }

  enterHide(h: HideSpot, now: number) {
    this.hidden = h; h.occupied = true; this.hiddenAt = now; this.hideT = 0; this.hideDir = 1;
    this.hideFrom.copy(this.cam.position); this.hideYaw = 0; this.flashlightOn = false; this.light.visible = false;
    this.audio.setHidden(true); this.stats.hides++;
    if (h.doors.length) this.audio.doorSound(h.cam, true);
  }
  exitHide(force = false) {
    const h = this.hidden; if (!h) return;
    h.occupied = false; this.hidden = null; this.hideDir = 0;
    this.pos.set(h.x, 0, h.z); this.yaw = h.yaw; this.pitch = 0;
    this.crouch = h.kind === 'bed' || h.kind === 'table'; this.prone = false;
    for (const d of h.doors) d.obj.rotation.y = force ? d.open : d.closed;
    this.audio.setHidden(false);
    if (!force && h.doors.length) this.audio.doorSound(h.cam, false);
  }

  hurt(dmg: number) {
    this.health -= dmg; this.hurtFlash = 1; this.shake = 0.6;
    if (this.health <= 0) { this.health = 0; this.alive = false; }
    else this.adrenaline = 4;
  }

  update(dt: number, input: Input, now: number) {
    // look
    const lookScale = 0.0022 * this.sensitivity;
    this.yaw -= input.lookX * lookScale;
    this.pitch -= input.lookY * lookScale * (this.invertY ? -1 : 1);
    this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch));

    if (this.hidden) { this.updateHidden(dt); return; }
    if (!this.alive) return;

    // stance toggles
    if (input.wasPressed('crouch')) { this.crouch = !this.crouch; this.prone = false; }
    if (input.wasPressed('prone')) { this.prone = !this.prone; this.crouch = false; }
    if (input.wasPressed('jump') && this.onGround) {
      if (this.prone || this.crouch) { this.prone = false; this.crouch = false; }
      else if (this.stamina > 0.1) { this.vy = 4.0; this.onGround = false; this.stamina -= 0.08; }
    }
    const [ax, ay] = input.moveAxes();
    const moving = Math.hypot(ax, ay) > 0.1;
    this.sprinting = input.isDown('sprint') && moving && ay > -0.2 && !this.crouch && !this.prone && (!this.exhausted || this.adrenaline > 0);
    let speed = this.prone ? SPEED.prone : this.crouch ? SPEED.crouch : this.sprinting ? SPEED.sprint : SPEED.walk;
    if (this.health < 50) speed *= 0.85;                  // injured: limping
    if (this.adrenaline > 0) speed *= 1.12;
    // stamina
    if (this.sprinting) {
      if (this.adrenaline <= 0) this.stamina -= dt / 6.5;
      this.staminaDelay = 1.0;
      if (this.stamina <= 0) { this.stamina = 0; this.exhausted = true; }
    } else {
      this.staminaDelay -= dt;
      if (this.staminaDelay <= 0) this.stamina = Math.min(1, this.stamina + dt * (this.crouch || !moving ? 0.2 : 0.13));
      if (this.stamina > 0.35) this.exhausted = false;
    }
    if (this.exhausted) { this.breathT -= dt; if (this.breathT <= 0) { this.audio.breath(1 - this.stamina); this.emit(this.pos.x, this.pos.z, 3.5, 'breath'); this.breathT = 0.9; } }
    this.adrenaline = Math.max(0, this.adrenaline - dt);

    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    const fx = -sin, fz = -cos, rx = cos, rz = -sin;
    const tx = (fx * ay + rx * ax) * speed, tz = (fz * ay + rz * ax) * speed;
    const accel = this.onGround ? 12 : 3;
    this.vel.x += (tx - this.vel.x) * Math.min(1, dt * accel);
    this.vel.z += (tz - this.vel.z) * Math.min(1, dt * accel);
    const ox = this.pos.x, oz = this.pos.z;
    this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt;
    this.collide();
    // vertical
    this.vy -= 13 * dt; this.pos.y += this.vy * dt;
    if (this.pos.y <= 0) {
      if (!this.onGround && this.vy < -3) { this.emit(this.pos.x, this.pos.z, 8, 'land'); this.audio.footstep('run', 'tile'); }
      this.pos.y = 0; this.vy = 0; this.onGround = true;
    }
    // footsteps -> sound + noise events monsters can hear
    const moved = Math.hypot(this.pos.x - ox, this.pos.z - oz);
    this.stepDist += moved;
    const stride = this.sprinting ? 1.6 : this.prone ? 0.9 : this.crouch ? 0.9 : 1.25;
    if (this.stepDist > stride && this.onGround) {
      this.stepDist = 0;
      const kind = this.sprinting ? 'run' : this.crouch || this.prone ? 'crouch' : 'walk';
      const surf = areaAt(this.pos.x, this.pos.z).match(/Warehouse|Staff|Security|Electrical|Break|Loading/) ? 'concrete' : 'tile';
      this.audio.footstep(kind, surf);
      const r = this.sprinting ? 15 : this.prone ? 0.6 : this.crouch ? 1.8 : 6;
      this.emit(this.pos.x, this.pos.z, r, kind === 'run' ? 'run' : 'step');
    }
    // camera
    const targetEye = this.prone ? EYE.prone : this.crouch ? EYE.crouch : EYE.stand;
    this.eyeH += (targetEye - this.eyeH) * Math.min(1, dt * 8);
    this.bob += moved * (this.sprinting ? 4.2 : 5.5);
    const bobAmt = this.sprinting ? 0.055 : this.crouch || this.prone ? 0.015 : 0.03;
    this.cam.position.set(this.pos.x, this.pos.y + this.eyeH + Math.sin(this.bob) * bobAmt, this.pos.z);
    this.applyShake(dt);
    this.cam.rotation.set(this.pitch, this.yaw, Math.sin(this.bob * 0.5) * bobAmt * 0.3, 'YXZ');
    this.updateLight(dt);
  }

  private applyShake(dt: number) {
    if (this.shake > 0) { this.shake -= dt; const s = this.shake * 0.08; this.cam.position.x += (Math.random() - 0.5) * s; this.cam.position.y += (Math.random() - 0.5) * s; }
    this.hurtFlash = Math.max(0, this.hurtFlash - dt * 0.8);
  }

  private updateHidden(dt: number) {
    const h = this.hidden!;
    this.hideT = Math.min(1, this.hideT + dt * 2.2);
    const k = this.hideT * this.hideT * (3 - 2 * this.hideT);
    this.cam.position.lerpVectors(this.hideFrom, h.cam, k);
    // doors: open while climbing in, then pulled shut
    for (const d of h.doors) {
      const target = this.hideT < 0.7 ? d.open : d.closed;
      d.obj.rotation.y += (target - d.obj.rotation.y) * Math.min(1, dt * 9);
    }
    // limited look around inside the hiding place
    let dy = this.yaw - h.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
    dy = Math.max(-0.9, Math.min(0.9, dy)); this.yaw = h.yaw + dy;
    this.pitch = Math.max(h.kind === 'bed' ? -0.15 : -0.6, Math.min(h.kind === 'bed' ? 0.2 : 0.5, this.pitch));
    this.applyShake(dt);
    this.cam.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
    this.light.visible = false;
    this.stamina = Math.min(1, this.stamina + dt * 0.2);
  }

  private updateLight(dt: number) {
    if (this.flashlightOn) {
      this.battery = Math.max(0, this.battery - dt * this.diff.drain);
      if (this.battery <= 0) { this.flashlightOn = false; }
    }
    let inten = 30;
    if (this.battery < 15) { this.flicker -= dt; if (this.flicker < 0) this.flicker = Math.random() * 0.6; inten *= this.flicker < 0.08 ? 0.1 : 0.4 + this.battery / 25; }
    this.light.intensity = inten;
    this.light.visible = this.flashlightOn;
    this.cam.getWorldDirection(this.forward);
  }

  toggleFlashlight(): string | null {
    if (this.hidden) return 'Not in here — the light would give you away.';
    if (this.battery <= 0) { this.audio.click(); return 'The flashlight is dead. Find a battery.'; }
    this.flashlightOn = !this.flashlightOn; this.audio.click(); return null;
  }

  private collide() {
    const r = 0.3;
    for (let pass = 0; pass < 2; pass++)
      for (const c of this.world.near(this.pos.x, this.pos.z, 1)) {
        if (!c.enabled || c.h < 0.3 || c.h < this.pos.y + 0.25) continue;
        const nx = Math.max(c.minX, Math.min(this.pos.x, c.maxX)), nz = Math.max(c.minZ, Math.min(this.pos.z, c.maxZ));
        const dx = this.pos.x - nx, dz = this.pos.z - nz, d2 = dx * dx + dz * dz;
        if (d2 < r * r) {
          if (d2 > 1e-8) { const d = Math.sqrt(d2); this.pos.x += (dx / d) * (r - d); this.pos.z += (dz / d) * (r - d); }
          else {
            // centre inside box: push out along the shallowest axis
            const px = Math.min(this.pos.x - c.minX, c.maxX - this.pos.x), pz = Math.min(this.pos.z - c.minZ, c.maxZ - this.pos.z);
            if (px < pz) this.pos.x = this.pos.x - c.minX < c.maxX - this.pos.x ? c.minX - r : c.maxX + r;
            else this.pos.z = this.pos.z - c.minZ < c.maxZ - this.pos.z ? c.minZ - r : c.maxZ + r;
          }
        }
      }
  }
}

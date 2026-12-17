import * as THREE from 'three';
import { makeMaterials } from '../world/Materials';
import { buildLevel, Level } from '../world/Level';
import { Nav } from '../ai/Nav';
import { TallMan } from '../monsters/TallMan';
import { Player } from '../player/Player';
import { Audio } from '../systems/Audio';
import { Input } from './Input';
import { DIFFS, Difficulty, DiffParams, NoiseEvent, PlayerView, EndKind } from './Types';
import { Story } from './Story';
import { ITEM_NAMES, ItemKind, WorldItem, HideSpot, Door } from '../world/Entities';
import { areaAt } from '../world/MapData';
import type { UI } from '../ui/UI';
import type { Settings } from './Settings';
import { SaveData, writeSave, clearSave } from '../systems/Save';
import { Analog } from '../systems/Analog';
import { TallManModel } from '../monsters/TallManModel';
import { CrawlerModel } from '../monsters/CrawlerModel';
import { EmployeeModel } from '../monsters/OtherModels';
import { Customer } from '../monsters/Customer';
import { Unknown } from '../monsters/Unknown';
import type { Monster } from '../monsters/Monster';
import type { MonsterCtx } from '../monsters/TallMan';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

type Mode = 'menu' | 'playing' | 'paused' | 'dying' | 'over';
interface Focus { label: string; use: () => void; ok: boolean; }

export class Game {
  renderer: THREE.WebGLRenderer;
  scene!: THREE.Scene; cam: THREE.PerspectiveCamera;
  audio = new Audio(); input: Input;
  level!: Level; nav!: Nav; player!: Player; monster!: TallMan;
  /** Second creature: arrives at 3:00 AM. */
  crawler: TallMan | null = null; crawlerEnabled = true;
  /** The Customer (1 AM), the Night Employee (2 AM) and the Unknown (underground, all night). */
  customer: Customer | null = null; employee: TallMan | null = null; unknown: Unknown | null = null;
  /** Off in automated tests that only exercise the Tall Man. */
  extraMonsters = true;
  private killer: Monster | null = null; private mctx!: (who: () => Monster) => MonsterCtx;
  diff!: DiffParams; diffKey: Difficulty = 'normal';
  mode: Mode = 'menu';
  time = 0; private last = 0;
  items: WorldItem[] = []; noises: NoiseEvent[] = [];
  focus: Focus | null = null;
  fuseIn = false; power = false; seenNotes = new Set<number>();
  private hourShown = 0; private eventT = 30; private dyingT = 0;
  private itemId = 0; private powerFlickerDone = false;
  private builtQuality = -1;
  stats = { start: 0 };
  story = new Story(this);
  analog: Analog;
  private envMap: THREE.Texture | null = null;
  // jumpscares: rare, sudden, aggressive
  /** Off in automated tests. */
  scares = true;
  private scareT = 200; private scaresLeft = 2; private ghost: TallManModel | null = null; private ghostT = 0;
  private shake = 0; private fovKick = 0; private ghostAt = new THREE.Vector3();
  /** Automated tests step the simulation themselves. */
  manual = false;

  constructor(private canvas: HTMLCanvasElement, public ui: UI, public settings: Settings) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: settings.quality >= 1, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.analog = new Analog(this.renderer, settings.quality >= 1 ? 4 : 0);
    this.cam = new THREE.PerspectiveCamera(settings.fov, 1, 0.05, 120);
    this.input = new Input(canvas);
    this.input.onPauseRequest = () => { if (this.mode === 'playing') this.pause(); };
    addEventListener('resize', () => this.resize()); this.resize();
    this.applySettings();
    requestAnimationFrame((t) => this.frame(t));
    (window as any).__game = this; // used by automated tests
  }

  applySettings() {
    const s = this.settings;
    this.renderer.toneMappingExposure = 0.55 + s.brightness * 0.9;
    // retro mode renders at low resolution and scales up with hard pixels (PS1-era horror look)
    this.renderer.setPixelRatio(s.retro ? 0.42 : Math.min(devicePixelRatio, [0.75, 1.25, 2][s.quality]));
    this.canvas.style.imageRendering = s.retro ? 'pixelated' : '';
    this.analog.enabled = s.vhs;
    document.body.classList.toggle('vhs', s.vhs);
    this.renderer.shadowMap.enabled = s.quality >= 1;
    this.cam.fov = s.fov; this.cam.updateProjectionMatrix();
    this.audio.setVolumes(s.master, s.sfx, s.amb);
    this.input.bindings = { ...s.bindings };
    if (this.player) { this.player.sensitivity = s.sens; this.player.invertY = s.invertY; }
    this.resize();
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
  }

  // ------------------------------------------------------------------ setup
  /** Builds a fresh store, player and monster. */
  private build(diff: Difficulty) {
    this.diffKey = diff; this.diff = DIFFS[diff];
    if (this.scene) this.dispose();
    const scene = (this.scene = new THREE.Scene());
    scene.background = new THREE.Color(0x020203);
    scene.fog = new THREE.FogExp2(0x030304, 0.05);
    scene.add(new THREE.HemisphereLight(0x4a5470, 0x0a0806, 0.34));
    // faint image-based lighting: gives tiles, metal and glass believable reflections
    if (!this.envMap) { const pm = new THREE.PMREMGenerator(this.renderer); this.envMap = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose(); }
    scene.environment = this.envMap; scene.environmentIntensity = 0.09;
    scene.add(this.cam);
    const mats = makeMaterials(this.settings.quality);
    this.level = buildLevel(scene, mats, this.settings.quality);
    this.builtQuality = this.settings.quality;
    this.nav = new Nav(this.level.world, this.level.doors);
    this.player = new Player(this.cam, this.level.world, this.audio, this.diff, (x, z, r, k) => this.emitNoise(x, z, r, k, true), this.settings.quality >= 1);
    this.player.sensitivity = this.settings.sens; this.player.invertY = this.settings.invertY;
    this.player.spawn(this.level.playerStart, Math.PI);
    this.cam.position.set(this.player.pos.x, 1.62, this.player.pos.z);

    const pv: PlayerView = {
      get pos() { return game.player.pos; }, get eye() { return game.cam.position; }, get vel() { return game.player.vel; },
      get crouch() { return game.player.crouch; }, get prone() { return game.player.prone; }, get sprinting() { return game.player.sprinting; },
      get flashlightOn() { return game.player.flashlightOn; }, get hidden() { return game.player.hidden; }, get hiddenAt() { return game.player.hiddenAt; },
      get alive() { return game.player.alive; }, get forward() { return game.player.forward; },
    };
    const game = this;
    this.mctx = (who) => ({
      nav: this.nav, world: this.level.world, hides: this.level.hides, audio: this.audio, diff: this.diff,
      player: pv, noises: this.noises, time: () => this.time, hour: () => this.hour,
      patrol: this.level.patrol, staffPatrol: this.level.staffPatrol,
      lightAt: (x, z) => this.lightAt(x, z),
      attackPlayer: (dmg, from) => { this.killer = who(); this.onAttacked(dmg, from); },
      emitNoise: (x, z, r, k) => this.emitNoise(x, z, r, k, false),
    });
    this.monster = new TallMan(this.mctx(() => this.monster), this.level.monsterStart);
    this.crawler = null; this.killer = null; this.customer = null; this.employee = null; this.unknown = null;
    scene.add(this.monster.model.root);
    this.time = 0; this.noises.length = 0; this.fuseIn = false; this.power = false; this.seenNotes.clear();
    this.hourShown = 0; this.eventT = 25; this.powerFlickerDone = false; this.saveT = 15;
    this.ghost = null; this.ghostT = 0; this.shake = 0; this.fovKick = 0;
    this.scaresLeft = diff === 'normal' ? 2 : 3; this.scareT = 150 + Math.random() * 170;
  }

  /** Start a new night, or resume one from an autosave. */
  start(diff: Difficulty, save?: SaveData) {
    this.audio.init();
    this.build(save ? save.diff : diff);
    if (save) this.restore(save); else { this.spawnItems(); this.story.setup(); }
    this.mode = 'playing';
    this.ui.showHud(true);
    if (save) {
      this.story.refreshObjective();
      this.ui.toast(`${fmtClock(Math.floor(this.hour * 60))} — you are back where you last felt safe.`, 4);
    } else {
      this.ui.objective('Survive until 6:00 AM — or find a way out of S-013.');
      this.ui.toast('12:00 AM — the store is closed. You are not alone.', 5);
      this.autosave();
    }
    this.input.enabled = true; this.input.clear();
    this.input.requestLock();
  }

  // ------------------------------------------------------------------ menu backdrop
  private menuT = 0;
  /** The main menu is drawn over the live 3D store: a slow drift down an aisle, with something standing at the end of it. */
  showMenuScene() {
    this.build('normal');
    this.mode = 'menu'; this.menuT = 0; this.audio.ctx?.resume();
    this.player.flashlightOn = false;
    const m = this.monster;
    m.pos.set(MENU.monster[0], 0, MENU.monster[1]); m.yaw = MENU.monsterYaw;
    m.model.root.position.copy(m.pos); m.model.root.rotation.y = m.yaw;
    // a cold pool of light for it to stand in
    const sl = new THREE.SpotLight(0x9fb2ff, 16, 9, 0.38, 0.9, 1.6);
    sl.position.set(m.pos.x + 0.6, 4.1, m.pos.z - 0.4); sl.target.position.set(m.pos.x, 0, m.pos.z);
    this.scene.add(sl, sl.target);
  }
  private tickMenu(dt: number) {
    this.menuT += dt;
    const t = this.menuT, [x, y, z] = MENU.cam;
    this.cam.position.set(x + Math.sin(t * 0.13) * 0.35, y + Math.sin(t * 0.21) * 0.05, z + Math.sin(t * 0.09) * 0.25);
    this.cam.rotation.set(MENU.pitch + Math.sin(t * 0.17) * 0.01, MENU.yaw + Math.sin(t * 0.11) * 0.03, 0, 'YXZ');
    const mm = this.monster.model;
    mm.targetHeadYaw = Math.sin(t * 0.3) * 0.15; mm.targetHeadPitch = -0.05; mm.jawOpen = 0.15 + Math.max(0, Math.sin(t * 0.4)) * 0.15;
    mm.update(dt, 0);
    for (const lp of this.level.lamps) {
      if (Math.random() < dt * 0.15) lp.flicker = 0.3 + Math.random() * 0.5;
      if (lp.flicker > 0) { lp.flicker -= dt; lp.light.intensity = Math.random() < 0.5 ? lp.base * 0.15 : lp.base; } else lp.light.intensity = lp.base;
      (lp.fixture.material as THREE.MeshStandardMaterial).emissiveIntensity = 1.2 * lp.light.intensity / lp.base;
    }
  }

  // ------------------------------------------------------------------ save / load
  private saveT = 15;
  autosave(force = false) {
    if ((this.mode !== 'playing' && !force) || !this.player.alive) return;
    const p = this.player, m = this.monster;
    writeSave({
      v: 2, diff: this.diffKey, time: this.time, savedAt: Date.now(),
      player: { x: p.pos.x, z: p.pos.z, yaw: p.yaw, health: p.health, battery: p.battery, inv: p.inv.slice(), selected: p.selected },
      items: this.items.filter((i) => !i.vel).map((i) => ({ k: i.kind, p: [i.pos.x, i.pos.y, i.pos.z], taken: i.taken })),
      doors: this.level.doors.map((d) => ({ open: d.open, locked: d.locked })),
      fuseIn: this.fuseIn, power: this.power, notes: [...this.seenNotes],
      monster: { x: m.pos.x, z: m.pos.z, known: [...m.knownSpots], heat: [...m.heat], runMul: m.runMul },
      stats: { hides: p.stats.hides, items: p.stats.items, spotted: m.stats.spotted },
      story: { ...this.story.s },
    });
  }
  private restore(s: SaveData) {
    const p = this.player, m = this.monster, L = this.level;
    this.time = s.time; this.hourShown = Math.floor(this.hour); this.powerFlickerDone = this.hour >= 3;
    p.pos.set(s.player.x, 0, s.player.z); p.yaw = s.player.yaw; p.health = s.player.health; p.battery = s.player.battery;
    p.inv = s.player.inv.slice(); p.selected = s.player.selected; p.stats.hides = s.stats.hides; p.stats.items = s.stats.items;
    for (const it of s.items) {
      if (it.taken) continue;
      const mesh = makeItemMesh(it.k); const pos = new THREE.Vector3(...it.p); mesh.position.copy(pos); this.scene.add(mesh);
      this.items.push({ id: this.itemId++, kind: it.k, mesh, pos, taken: false });
    }
    s.doors.forEach((d, i) => {
      const door = L.doors[i]; if (!door) return;
      door.open = d.open; door.angle = d.open ? 1.45 : 0; door.update(0); door.locked = d.locked;
      if (door.kind === 'key' && !d.locked) (door.light!.material as THREE.MeshStandardMaterial).emissive.setHex(0x22ff55);
    });
    this.story.restore(s.story);
    s.notes.forEach((n) => this.seenNotes.add(n));
    if (s.fuseIn) { this.fuseIn = true; (L.fuseSlot.material as THREE.MeshStandardMaterial).emissive.setHex(0xffaa00); }
    if (s.power) {
      this.power = true; L.breaker.rotation.z = -0.7;
      (L.exitLight.material as THREE.MeshStandardMaterial).emissive.setHex(0x22ff55);
      for (const l of L.staffLights) l.light.color.setHex(0xff2a10);
    }
    m.pos.set(s.monster.x, 0, s.monster.z); m.lastPos.copy(m.pos); m.state = 'patrol'; m.stateT = 0;
    s.monster.known.forEach(([k, v]) => m.knownSpots.set(k, v));
    s.monster.heat.forEach((v, i) => (m.heat[i] = v)); m.runMul = s.monster.runMul; m.stats.spotted = s.stats.spotted;
    // never wake up right next to it
    if (Math.hypot(m.pos.x - p.pos.x, m.pos.z - p.pos.z) < 20) { const far = L.patrol.reduce((a, b) => (b.distanceTo(p.pos) > a.distanceTo(p.pos) ? b : a)); m.pos.copy(far); }
    this.cam.position.set(p.pos.x, 1.62, p.pos.z);
  }

  private dispose() {
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      if (mat) (Array.isArray(mat) ? mat : [mat]).forEach((x) => { const mm = x as THREE.MeshStandardMaterial; mm.map?.dispose(); mm.dispose(); });
    });
    this.scene.remove(this.cam);
    this.items = [];
  }

  spawnItem(k: ItemKind, p: THREE.Vector3) {
    const mesh = makeItemMesh(k); mesh.position.copy(p); this.scene.add(mesh);
    this.items.push({ id: this.itemId++, kind: k, mesh, pos: p.clone(), taken: false });
  }
  private spawnItems() {
    const sp = this.level.spawns, ea = this.level.east.spawns, pick = <T>(a: T[], n: number) => [...a].sort(() => Math.random() - 0.5).slice(0, n);
    const add = (k: ItemKind, p: THREE.Vector3) => this.spawnItem(k, p);
    add('keycard', pick(sp.keycard, 1)[0]);
    add('fuse', pick(sp.fuse, 1)[0]);
    pick([...sp.battery, ...ea.battery], this.diff.batteries + 2).forEach((p) => add('battery', p));
    pick([...sp.medkit, ...ea.medkit], this.diff.medkits + 1).forEach((p) => add('medkit', p));
  }

  // ------------------------------------------------------------------ helpers
  get hour() { return this.time / this.diff.hourSeconds; }

  emitNoise(x: number, z: number, radius: number, kind: string, fromPlayer: boolean) {
    this.noises.push({ x, z, radius, kind, t: this.time + Math.random() * 1e-4, fromPlayer });
  }

  lightAt(x: number, z: number) {
    let l = 0;
    for (const lp of this.level.lamps) {
      const d = Math.hypot(lp.light.position.x - x, lp.light.position.z - z);
      l += (lp.light.intensity / lp.base) * Math.max(0, 1 - d / 11);
    }
    return Math.min(1, l);
  }

  pause() {
    if (this.mode !== 'playing') return;
    if (this.monster.state !== 'chase' && this.monster.state !== 'attack') this.autosave();
    this.mode = 'paused'; this.input.releaseLock(); this.input.enabled = false; this.ui.showPause(true);
    this.audio.ctx?.suspend();
  }
  resume() {
    if (this.mode !== 'paused') return;
    this.ui.showPause(false); this.mode = 'playing'; this.input.enabled = true; this.input.clear();
    this.audio.ctx?.resume(); this.input.requestLock();
  }
  quitToMenu() {
    this.input.enabled = false; this.input.releaseLock(); this.ui.showHud(false);
    this.showMenuScene();
  }

  private onAttacked(dmg: number, from: HideSpot | null) {
    const p = this.player;
    if (from && p.hidden === from) p.exitHide(true);
    p.hurt(dmg);
    if (!p.alive) {
      this.mode = 'dying'; this.dyingT = 0; this.input.enabled = false;
      this.audio.deathScare(); this.analog.kick(0.7, 1); this.shake = 1; this.fovKick = -22;
    } else {
      this.audio.jumpscare(); this.audio.staticBurst(0.4); this.analog.kick(0.9, 0.7); this.shake = 0.7; this.fovKick = -10;
      this.ui.toast(from ? 'It found you. RUN.' : 'You are hurt — get away and find somewhere to hide.', 3);
    }
  }

  // ------------------------------------------------------------------ interaction
  private computeFocus(): Focus | null {
    const p = this.player, eye = this.cam.position, fwd = p.forward;
    let best: Focus | null = null, bestScore = Infinity;
    const consider = (pt: THREE.Vector3, range: number, f: () => Focus | null) => {
      const v = pt.clone().sub(eye), d = v.length(); if (d > range) return;
      const dot = v.dot(fwd) / Math.max(d, 0.001); if (dot < (d < 1.0 ? 0.55 : 0.8)) return;
      const s = d * (2.2 - dot); if (s < bestScore) { const r = f(); if (r) { best = r; bestScore = s; } }
    };
    if (p.hidden) {
      const h = p.hidden;
      return { label: `Leave the ${h.kind === 'bed' ? 'bed' : h.kind === 'table' ? 'table' : h.kind}`, ok: true, use: () => p.exitHide() };
    }
    for (const it of this.items) if (!it.taken) consider(it.pos, 2.3, () => ({
      label: it.kind === 'tape' || p.inv.includes(null) ? `Pick up ${ITEM_NAMES[it.kind]}` : 'Inventory full (G to throw something)', ok: it.kind === 'tape' || p.inv.includes(null),
      use: () => this.pickup(it),
    }));
    for (const d of this.level.doors) consider(new THREE.Vector3(d.x, 1.1, d.z), 2.3, () => this.doorFocus(d));
    for (const h of this.level.hides) if (!h.occupied) consider(h.kind === 'bed' || h.kind === 'table' ? h.cam.clone().setY(0.5) : h.cam.clone().setY(1.2), 2.2, () => ({
      label: { wardrobe: 'Hide in the wardrobe', bed: 'Crawl under the bed', locker: 'Hide in the locker', table: 'Hide under the table' }[h.kind], ok: true,
      use: () => p.enterHide(h, this.time),
    }));
    this.level.notes.forEach((n, i) => consider(new THREE.Vector3(n.x, n.y, n.z), 2.0, () => ({ label: `Read: ${n.title}`, ok: true, use: () => { this.seenNotes.add(i); this.ui.note(n.title, n.text); } })));
    const L = this.level;
    consider(L.fuseBox, 2.2, () => this.fuseIn ? null : p.has('fuse')
      ? { label: 'Insert the spare fuse', ok: true, use: () => { p.remove('fuse'); this.fuseIn = true; (L.fuseSlot.material as THREE.MeshStandardMaterial).emissive.setHex(0xffaa00); this.audio.click(); this.story.refreshObjective(); } }
      : { label: 'Fuse panel — one fuse is missing', ok: false, use: () => this.audio.denied() });
    consider(L.breaker.position, 2.2, () => this.power ? null : this.fuseIn
      ? { label: 'Throw the main breaker (LOUD)', ok: true, use: () => this.throwBreaker() }
      : { label: 'Main breaker — it needs a working fuse first', ok: false, use: () => this.audio.denied() });
    this.story.focus(consider);
    consider(L.exitDoor, 2.4, () => this.power
      ? { label: 'Push through the emergency exit', ok: true, use: () => this.end('escape') }
      : { label: 'Emergency exit — maglock has no power', ok: false, use: () => { this.audio.denied(); this.ui.toast('The exit is sealed. Something must power the maglock.', 3); } });
    return best;
  }

  private doorFocus(d: Door): Focus {
    const p = this.player;
    if (d.kind === 'key' && d.locked && !d.open) {
      return p.has('keycard')
        ? { label: 'Swipe the staff keycard', ok: true, use: () => { d.locked = false; (d.light!.material as THREE.MeshStandardMaterial).emissive.setHex(0x22ff55); this.audio.beepOk(); this.toggleDoor(d); } }
        : { label: 'STAFF ONLY — keycard required', ok: false, use: () => this.audio.denied() };
    }
    return { label: d.open ? 'Close the door' : 'Open the door', ok: true, use: () => this.toggleDoor(d) };
  }

  private toggleDoor(d: Door) {
    if (this.time - d.lastToggle < 0.4) return;
    d.open = !d.open; d.lastToggle = this.time;
    this.audio.doorSound(new THREE.Vector3(d.x, 1.2, d.z), d.open);
    this.emitNoise(d.x, d.z, this.player.crouch ? 5 : 8, 'door', true);
  }

  private pickup(it: WorldItem) {
    if (it.kind === 'tape') { it.taken = true; this.scene.remove(it.mesh); this.player.stats.items++; this.story.takeTape(); this.autosave(); return; }
    if (!this.player.addItem(it.kind)) return;
    it.taken = true; this.scene.remove(it.mesh); this.audio.pickup();
    const hints: Partial<Record<ItemKind, string>> = {
      keycard: 'Staff keycard — opens the STAFF ONLY doors.', fuse: 'Spare fuse — the electrical room breaker needs one.',
      battery: 'Battery — press its number to swap it into the flashlight.', medkit: 'First aid kit — press its number to heal.',
      fuel: 'Diesel can — the generator in the underground storage needs it.', carkeys: 'Manager\'s car keys — the car is in the underground parking.',
    };
    this.ui.toast(hints[it.kind]!, 3.5);
    if (this.monster.state !== 'chase') this.autosave();
    if (it.kind === 'keycard' && !this.fuseIn) this.ui.objective('Use the keycard on a STAFF ONLY door. Find the electrical room.');
    if (it.kind === 'fuse' && !this.fuseIn) this.ui.objective('Insert the fuse in the electrical room panel (staff wing).');
    if (it.kind === 'carkeys') this.story.refreshObjective();
  }

  private throwItem() {
    const p = this.player, k = p.inv[p.selected];
    if (!k) { this.ui.toast('Select an item (1–4) to throw it as a distraction.', 2.5); return; }
    p.inv[p.selected] = null;
    const mesh = makeItemMesh(k); const pos = this.cam.position.clone().addScaledVector(p.forward, 0.4);
    mesh.position.copy(pos); this.scene.add(mesh);
    const vel = p.forward.clone().multiplyScalar(9).add(new THREE.Vector3(0, 2.5, 0));
    this.items.push({ id: this.itemId++, kind: k, mesh, pos, vel, taken: false });
  }

  private throwBreaker() {
    const L = this.level; this.power = true;
    L.breaker.rotation.z = -0.7;
    this.audio.breaker(L.breaker.position);
    this.emitNoise(L.breaker.position.x, L.breaker.position.z, 70, 'alarm', true);
    (L.exitLight.material as THREE.MeshStandardMaterial).emissive.setHex(0x22ff55);
    for (const l of L.staffLights) { l.light.color.setHex(0xff2a10); l.flicker = 3; }
    this.ui.objective('The exit has power. Get to the emergency exit — south wall of the loading corridor. RUN.');
    this.ui.toast('The alarm is screaming through the whole store.', 4);
  }

  private updateItems(dt: number) {
    const w = this.level.world;
    for (const it of this.items) {
      if (it.taken) continue;
      if (it.vel) {
        it.vel.y -= 13 * dt;
        const nx = it.pos.x + it.vel.x * dt, nz = it.pos.z + it.vel.z * dt;
        let hit = false;
        for (const c of w.near(nx, nz, 0.5)) if (c.enabled && c.h > it.pos.y && nx > c.minX && nx < c.maxX && nz > c.minZ && nz < c.maxZ) { hit = true; break; }
        if (hit) { it.vel.x *= -0.25; it.vel.z *= -0.25; } else { it.pos.x = nx; it.pos.z = nz; }
        it.pos.y += it.vel.y * dt;
        if (it.pos.y <= 0.05) {
          it.pos.y = 0.05; this.audio.clatter(it.pos.clone()); this.emitNoise(it.pos.x, it.pos.z, 14, 'throw', false);
          it.vel = undefined;
        }
        it.mesh.position.copy(it.pos); it.mesh.rotation.x += dt * 8;
      } else {
        const glow = (it.mesh.userData.glow as THREE.MeshStandardMaterial | undefined);
        if (glow) glow.emissiveIntensity = 0.35 + Math.sin(this.time * 3 + it.id) * 0.25;
      }
    }
  }

  // ------------------------------------------------------------------ horror direction
  private updateEvents(dt: number) {
    const L = this.level, p = this.player, m = this.monster;
    // lamps: flicker near the monster (electrical interference) and from events
    for (const lp of L.lamps) {
      let md = Infinity; for (const mo of this.monsters) md = Math.min(md, Math.hypot(lp.light.position.x - mo.pos.x, lp.light.position.z - mo.pos.z));
      if (md < 8 && Math.random() < dt * 0.8) lp.flicker = Math.max(lp.flicker, 0.4 + Math.random() * 0.8);
      const base = lp.base * (this.hour >= 3 && !this.power ? 0.55 : 1);
      if (lp.flicker > 0) { lp.flicker -= dt; lp.light.intensity = Math.random() < 0.5 ? base * Math.random() * 0.3 : base; }
      else lp.light.intensity += (base - lp.light.intensity) * Math.min(1, dt * 5);
      (lp.fixture.material as THREE.MeshStandardMaterial).emissiveIntensity = 1.2 * lp.light.intensity / lp.base;
    }
    // hourly escalation
    const h = Math.floor(this.hour);
    if (h > this.hourShown && h < 6) {
      this.hourShown = h;
      const msgs = ['', this.extraMonsters ? '' : '1:00 AM — something is walking the showroom.', this.extraMonsters ? '' : '2:00 AM — it is learning where you go.', '', '4:00 AM — it is getting impatient.', '5:00 AM — one more hour. It knows that too.'];
      if (msgs[h]) this.ui.toast(msgs[h], 5);
      if (h === 3 && !this.powerFlickerDone) { this.powerFlickerDone = true; for (const lp of L.lamps) lp.flicker = 2 + Math.random() * 2; this.audio.silence(4); }
      if (h === 5) this.audio.announcement();
    }
    // scripted-random scares, rarer early, more frequent later
    this.eventT -= dt;
    if (this.eventT <= 0) {
      this.eventT = 28 + Math.random() * 30 - this.hour * 3;
      const far = (min: number) => { for (let i = 0; i < 20; i++) { const q = L.patrol[(Math.random() * L.patrol.length) | 0]; if (q.distanceTo(p.pos) > min) return q; } return L.patrol[0]; };
      const r = Math.random();
      if (r < 0.2) { const q = far(18); this.audio.crash(q.clone().setY(1)); this.emitNoise(q.x, q.z, 30, 'crash', false); }
      else if (r < 0.35) { this.audio.announcement(); }
      else if (r < 0.5) { this.audio.silence(5); setTimeout(() => this.mode === 'playing' && this.audio.thud(this.cam.position.clone().addScaledVector(p.forward, -4), 0.8), 4200); }
      else if (r < 0.65) { this.moveCart(); }
      else if (r < 0.8) { this.creepDoor(); }
      else if (r < 0.9) { const q = far(25); this.audio.distantScream(q.clone().setY(2)); }
      else { const q = far(12); this.audio.rattle(q.clone().setY(2)); }
    }
  }

  /** Objects that move when nobody is looking. */
  private moveCart() {
    const cart = this.level.creepyCart, p = this.player;
    const v = cart.position.clone().setY(1).sub(this.cam.position);
    if (v.length() < 6 || v.normalize().dot(p.forward) > 0.3) return;
    const toP = p.pos.clone().sub(cart.position).setY(0); const d = toP.length(); if (d < 8) return;
    toP.normalize().multiplyScalar(Math.min(3, d - 6));
    const np = cart.position.clone().add(toP);
    if (this.nav.walkable(this.level.world.navIndex(np.x, np.z), () => false)) {
      cart.position.copy(np); cart.rotation.y = Math.atan2(toP.x, toP.z);
      this.audio.cartRoll(cart.position.clone().setY(0.5));
    }
  }
  private creepDoor() {
    const p = this.player;
    const ds = this.level.doors.filter((d) => d.kind === 'normal' && !d.open && Math.hypot(d.x - p.pos.x, d.z - p.pos.z) > 7 && Math.hypot(d.x - p.pos.x, d.z - p.pos.z) < 22);
    const d = ds[(Math.random() * ds.length) | 0]; if (!d) return;
    d.open = true; d.lastToggle = this.time; this.audio.doorSound(new THREE.Vector3(d.x, 1.2, d.z), true);
  }

  // ------------------------------------------------------------------ main loop
  private frame(t: number) {
    requestAnimationFrame((tt) => this.frame(tt));
    const dt = Math.min(0.05, (t - this.last) / 1000 || 0.016); this.last = t;
    if (!this.scene) return;
    if (this.mode === 'menu') { this.tickMenu(dt); this.analog.interference = 0.04; }
    else if (this.mode === 'playing' && !this.manual) this.tick(dt);
    else if (this.mode === 'dying') this.tickDying(dt);
    this.render(dt);
  }

  get monsters(): Monster[] {
    const out: Monster[] = [this.monster];
    for (const m of [this.crawler, this.employee, this.customer, this.unknown]) if (m && m.state !== 'gone') out.push(m);
    return out;
  }
  /** New creatures through the night. */
  private spawnExtras() {
    const L = this.level, E = L.east, p = this.player;
    if (!this.unknown) {
      this.unknown = new Unknown(this.mctx(() => this.unknown!), E.underPatrol[3].clone(), E.underPatrol);
      this.scene.add(this.unknown.model.root);
    }
    if (!this.customer && this.hour >= 1) {
      const pts = L.patrol.filter((q) => q.distanceTo(p.pos) > 18);
      const at = (pts.length ? pts : L.patrol)[(Math.random() * (pts.length || L.patrol.length)) | 0];
      this.customer = new Customer(this.mctx(() => this.customer!), at.clone(), L.patrol);
      this.scene.add(this.customer.model.root);
      this.ui.toast('1:00 AM — one of the showroom mannequins is not where it was. Don\'t take your eyes off it.', 6);
    }
    if (!this.employee && this.hour >= 2) {
      const route = [...L.staffPatrol, ...E.eastPatrol];
      let far = route[0], fd = -1; for (const q of route) { const d = q.distanceTo(p.pos); if (d > fd) { fd = d; far = q; } }
      this.employee = new TallMan(this.mctx(() => this.employee!), far.clone(), new EmployeeModel(), 'employee');
      this.employee.patrolPts = route; this.employee.stateT = 3;
      this.scene.add(this.employee.model.root);
      this.ui.toast('2:00 AM — someone is still on shift. You can see their flashlight. If they see you, they will call the others.', 7);
    }
  }
  /** Nearest creature to the player (and its distance). */
  private nearest() {
    let best: Monster = this.monster, bd = Infinity;
    for (const m of this.monsters) { const d = Math.hypot(m.pos.x - this.player.pos.x, m.pos.z - this.player.pos.z); if (d < bd) { bd = d; best = m; } }
    return { m: best, d: bd };
  }
  /** The Crawler gets in at 3 AM, as far from the player as it can. */
  private spawnCrawler() {
    const p = this.player; let far = this.level.patrol[0], fd = -1;
    for (const q of this.level.patrol) { const d = q.distanceTo(p.pos) - (this.monster.pos.distanceTo(q) < 10 ? 30 : 0); if (d > fd) { fd = d; far = q; } }
    this.crawler = new TallMan(this.mctx(() => this.crawler!), far.clone(), new CrawlerModel(), 'crawler');
    this.crawler.stateT = 4;
    this.scene.add(this.crawler.model.root);
    this.ui.toast('3:00 AM — the power is failing, and something else got in. It stays low. Listen for it on the floor.', 7);
  }

  /** Draws the frame through the analog filter, with camera shake and zoom punches on top. */
  private render(dt: number) {
    const c = this.cam;
    this.shake = Math.max(0, this.shake - dt * 1.8); this.fovKick *= Math.max(0, 1 - dt * 4);
    const fov = this.settings.fov + this.fovKick;
    if (Math.abs(c.fov - fov) > 0.01) { c.fov = fov; c.updateProjectionMatrix(); }
    const sh = this.shake * this.shake, px = c.position.x, py = c.position.y, rz = c.rotation.z;
    if (sh > 0.001) { c.position.x += (Math.random() - 0.5) * 0.12 * sh; c.position.y += (Math.random() - 0.5) * 0.12 * sh; c.rotation.z += (Math.random() - 0.5) * 0.12 * sh; }
    this.analog.render(this.scene, c, dt);
    c.position.x = px; c.position.y = py; c.rotation.z = rz;
  }

  /**
   * Folds the body forward so the face is pushed right up to a point (the player's eyes),
   * then moves the whole body so the face lands exactly there.
   */
  private lungePose(g: TallManModel, faceAt: THREE.Vector3, _fold: number) {
    const face = new THREE.Vector3(), base = [g.spine.rotation.x, g.neck.rotation.x, g.head.rotation.x];
    const pose = (f: number) => {
      g.spine.rotation.x = base[0] + f; g.neck.rotation.x = base[1] - f * 0.8; g.head.rotation.x = base[2] - f * 0.25;
      g.root.position.y = 0; g.root.updateMatrixWorld(true); return g.head.localToWorld(face.set(0, 0.15, 0.13));
    };
    // bend until the face is at eye height
    let lo = 0, hi = 1.6;
    for (let i = 0; i < 10; i++) { const m = (lo + hi) / 2; if (pose(m).y > faceAt.y) lo = m; else hi = m; }
    pose(lo);
    g.root.position.x += faceAt.x - face.x; g.root.position.z += faceAt.z - face.z;
    g.root.updateMatrixWorld(true);
  }

  /**
   * Rare apparition: for half a second the thing is right in front of you, then it is not.
   * At most two or three a night, never while it is actually hunting you.
   */
  private updateScares(dt: number, md: number) {
    const p = this.player, m = this.monster;
    if (this.ghost && this.ghostT > 0) {
      this.ghostT -= dt;
      const g = this.ghost; g.attack = 1; g.jawOpen = 1; g.run = 1; g.duck = 0.7;
      const head = g.head.getWorldPosition(new THREE.Vector3()), e = this.cam.position;
      g.targetHeadYaw = 0; g.targetHeadPitch = Math.atan2(head.y - e.y, Math.hypot(head.x - e.x, head.z - e.z)) * 0.8;
      g.update(dt, 0); this.lungePose(g, this.ghostAt, 0.95);
      if (this.ghostT <= 0) { g.root.visible = false; this.analog.kick(0.8); this.audio.staticBurst(0.5, 0.4); }
      return;
    }
    if (!this.scares || this.scaresLeft <= 0) return;
    if (p.hidden || this.monsters.some((x) => ['chase', 'attack', 'checkHide', 'hunt'].includes(x.state)) || md < 14) return;
    this.scareT -= dt; if (this.scareT > 0) return;
    // it appears in front of you, in your light, close enough to touch
    const f = new THREE.Vector3(p.forward.x, 0, p.forward.z).normalize(), e = this.cam.position;
    const d = 1.7 + Math.random() * 0.6, x = e.x + f.x * d, z = e.z + f.z * d;
    const ok = this.nav.walkable(this.level.world.navIndex(x, z), () => false) && this.nav.los(e.x, 1.6, e.z, x, 1.6, z) && (p.flashlightOn || this.lightAt(x, z) > 0.3); // it has to be seen
    if (!ok) { this.scareT = 2; return; }
    if (!this.ghost) { this.ghost = new TallManModel(); this.scene.add(this.ghost.root); }
    const g = this.ghost; g.root.visible = true;
    g.root.position.set(x, 0, z); g.root.rotation.y = Math.atan2(e.x - x, e.z - z);
    g.attack = 1; g.jawOpen = 1; g.update(0.016, 0);
    this.ghostAt.set(e.x + f.x * 1.15, e.y - 0.05, e.z + f.z * 1.15); this.lungePose(g, this.ghostAt, 0.95);
    if (!this.nav.walkable(this.level.world.navIndex(g.root.position.x, g.root.position.z), () => false)) { g.root.visible = false; this.scareT = 2; return; }
    this.ghostT = 0.42 + Math.random() * 0.2; this.scaresLeft--; this.scareT = 200 + Math.random() * 220;
    this.audio.scareHit(); this.analog.kick(1, 1); this.shake = 0.9; this.fovKick = -14;
    if (p.flashlightOn) p.flicker = 0.5;
    for (const lp of this.level.lamps) if (Math.hypot(lp.light.position.x - x, lp.light.position.z - z) < 14) lp.flicker = 0.8 + Math.random();
  }

  /** One simulation step (also driven directly by tests). */
  tick(dt: number) {
    const p = this.player, inp = this.input;
    this.time += dt;
    // input actions
    if (inp.wasPressed('flashlight')) { const msg = p.toggleFlashlight(); if (msg) this.ui.toast(msg, 2.5); }
    if (inp.wasPressed('inventory')) this.ui.toggleInventory();
    for (let i = 0; i < 4; i++) if (inp.codePressed('Digit' + (i + 1))) this.useSlot(i);
    if (inp.wasPressed('throw')) this.throwItem();
    if (inp.wasPressed('interact') && this.focus) this.focus.use();

    p.update(dt, inp, this.time);
    this.monster.update(dt);
    if (!this.crawler && this.crawlerEnabled && this.hour >= 3) this.spawnCrawler();
    this.crawler?.update(dt);
    if (this.extraMonsters) {
      this.spawnExtras();
      this.employee?.update(dt); this.customer?.update(dt); this.unknown?.update(dt);
      this.audio.drone(this.unknown?.drone ?? 0);
    }
    for (const d of this.level.doors) { d.update(dt); d.collider.enabled = !d.open && d.angle < 0.5; }
    this.updateItems(dt);
    this.updateEvents(dt);
    this.story.update(dt);
    while (this.noises.length && this.noises[0].t < this.time - 3) this.noises.shift();
    this.focus = this.computeFocus();
    this.audio.updateListener(this.cam);

    // fear: proximity + state of the monster
    const { m, d: md } = this.nearest();
    const chased = this.monsters.some((x) => x.state === 'chase' || x.state === 'attack');
    let fear = Math.max(0, 1 - md / 18);
    if (chased) fear = Math.max(fear, 0.85);
    if (p.hidden && md < 8) fear = Math.max(fear, 0.7);
    this.audio.heartbeat(dt, fear);
    // the tape picks up interference when it is near — the closer, the worse the signal
    this.analog.interference = Math.max(0, 1 - md / 11) * 0.38 + (chased ? 0.08 : 0);
    this.updateScares(dt, md);
    this.saveT -= dt;
    if (this.saveT <= 0 && !p.hidden && !chased && m.state !== 'checkHide' && md > 12) { this.saveT = 20; this.autosave(); }
    this.ui.updateHud(this, fear);
    if (this.hour >= 6 && p.alive) this.end('survive');
    inp.endFrame();
  }

  useSlot(i: number) {
    const msg = this.player.useSlot(i);
    if (msg) this.ui.toast(msg, 2.5);
    else if (this.player.inv[i]) this.ui.toast(`${ITEM_NAMES[this.player.inv[i]!]} selected — G to throw it.`, 2);
  }

  private tickDying(dt: number) {
    const first = this.dyingT === 0;
    this.dyingT += dt;
    const m = this.killer ?? this.monster, mm = m.model, crawl = m.kind === 'crawler' || m.kind === 'customer';
    mm.attack = 1; mm.jawOpen = crawl ? 1.3 : 1.55; mm.targetHeadPitch = -0.2; mm.update(dt, 0);
    // no slow turn: the face is simply there, filling the screen
    mm.root.updateMatrixWorld(true);
    const head = mm.head.localToWorld(crawl ? new THREE.Vector3(0, 0.02, 0.1) : new THREE.Vector3(0, 0.14, 0.05));
    const faceDir = new THREE.Vector3(0, 0, 1).transformDirection(mm.head.matrixWorld); faceDir.y = Math.max(-0.2, Math.min(0.2, faceDir.y)); faceDir.normalize();
    const close = (this.dyingT < 0.85 ? 0.62 : 0.4) + (crawl ? 0.22 : 0); // second lunge
    const target = head.clone().addScaledVector(faceDir, close);
    if (first) this.cam.position.copy(target); else this.cam.position.lerp(target, Math.min(1, dt * 18));
    const look = new THREE.Vector3().subVectors(head, this.cam.position);
    this.player.yaw = Math.atan2(-look.x, -look.z); this.player.pitch = Math.atan2(look.y, Math.hypot(look.x, look.z));
    this.cam.rotation.set(this.player.pitch, this.player.yaw, (Math.random() - 0.5) * 0.25, 'YXZ');
    this.shake = Math.max(this.shake, 0.55); this.analog.interference = 0.12;
    this.player.light.intensity = 2.2; // light the face, don't blow it out
    if (this.dyingT > 0.85 && this.dyingT - dt <= 0.85) { this.analog.kick(0.6, 0.8); this.fovKick = -26; this.audio.scareHit(0.9); }
    this.ui.updateHud(this, 1);
    if (this.dyingT > 1.35) { (document.getElementById('fx-black') as HTMLElement).style.transition = 'none'; this.end('dead'); }
  }

  /** First trip downstairs. */
  onEnterBasement() { this.audio.silence(3); }

  end(kind: EndKind) {
    if (this.mode === 'over') return;
    this.mode = 'over'; this.input.enabled = false; this.input.releaseLock(); this.player.flashlightOn = false;
    // a finished night (or a hardcore death) ends the save; an ordinary death keeps the last checkpoint
    if (kind !== 'dead' || this.diffKey === 'hardcore') clearSave();
    const mins = Math.floor(this.hour * 60);
    const clock = fmtClock(mins);
    this.ui.ending(kind, {
      difficulty: this.diff.label, clock, spotted: this.monster.stats.spotted, hides: this.player.stats.hides,
      items: this.player.stats.items, notes: this.seenNotes.size, hardcore: this.diffKey === 'hardcore',
    });
    setTimeout(() => this.audio.ctx?.suspend(), 2500);
  }

  get area() { return areaAt(this.player.pos.x, this.player.pos.z); }
}

/** Menu backdrop shot: looking west down the main showroom aisle. */
const MENU = { cam: [41.2, 1.55, 31.2], yaw: Math.PI / 2 - 0.04, pitch: 0.03, monster: [32.6, 38.2], monsterYaw: Math.atan2(8.6, -7.0) };

export function fmtClock(mins: number) {
  const h = Math.floor(mins / 60), mm = mins % 60;
  return `${h === 0 ? 12 : h}:${String(mm).padStart(2, '0')} AM`;
}

function makeItemMesh(k: ItemKind): THREE.Object3D {
  const g = new THREE.Group();
  const glow = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffe9a0, emissiveIntensity: 0.4 });
  const mk = (geo: THREE.BufferGeometry, mat: THREE.Material, y = 0) => { const m = new THREE.Mesh(geo, mat); m.position.y = y; m.castShadow = true; g.add(m); return m; };
  if (k === 'battery') {
    mk(new THREE.CylinderGeometry(0.035, 0.035, 0.12, 12), new THREE.MeshStandardMaterial({ color: 0x1b1b1b, metalness: 0.4, roughness: 0.4 }), 0.06);
    mk(new THREE.CylinderGeometry(0.036, 0.036, 0.04, 12), new THREE.MeshStandardMaterial({ color: 0xc9a100, emissive: 0x6b5200, emissiveIntensity: 0.4 }), 0.1);
    mk(new THREE.CylinderGeometry(0.012, 0.012, 0.015, 8), glow, 0.128);
    g.rotation.z = Math.PI / 2; g.position.y = 0.04;
  } else if (k === 'keycard') {
    const card = mk(new THREE.BoxGeometry(0.086, 0.004, 0.054), new THREE.MeshStandardMaterial({ color: 0x1f4fa0, emissive: 0x10306a, emissiveIntensity: 0.6 }), 0.003);
    mk(new THREE.BoxGeometry(0.086, 0.005, 0.01), glow, 0.004).position.z = 0.015; card.rotation.y = 0.4;
  } else if (k === 'fuse') {
    mk(new THREE.CylinderGeometry(0.025, 0.025, 0.1, 12), new THREE.MeshStandardMaterial({ color: 0xe8e2d0, roughness: 0.6 }), 0.025).rotation.z = Math.PI / 2;
    for (const s of [-1, 1]) mk(new THREE.CylinderGeometry(0.027, 0.027, 0.02, 12), glow, 0.025).position.x = s * 0.055;
    g.children.slice(1).forEach((c) => (c.rotation.z = Math.PI / 2));
  } else if (k === 'fuel') {
    const red = new THREE.MeshStandardMaterial({ color: 0x9a1a12, roughness: 0.45, metalness: 0.3 });
    mk(new THREE.BoxGeometry(0.3, 0.36, 0.16), red, 0.18);
    mk(new THREE.BoxGeometry(0.2, 0.04, 0.04), red, 0.39);
    mk(new THREE.CylinderGeometry(0.025, 0.025, 0.08, 10), glow, 0.38).position.x = 0.11;
  } else if (k === 'carkeys') {
    const metal = new THREE.MeshStandardMaterial({ color: 0xcfd3d6, metalness: 0.9, roughness: 0.25 });
    mk(new THREE.BoxGeometry(0.05, 0.016, 0.09), new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.5 }), 0.01);
    mk(new THREE.BoxGeometry(0.014, 0.005, 0.07), metal, 0.01).position.z = 0.075;
    mk(new THREE.TorusGeometry(0.025, 0.005, 6, 16), glow, 0.01).rotation.x = Math.PI / 2;
  } else if (k === 'tape') {
    const c = document.createElement('canvas'); c.width = 128; c.height = 64; const x = c.getContext('2d')!;
    x.fillStyle = '#151515'; x.fillRect(0, 0, 128, 64); x.fillStyle = '#e8e2cf'; x.fillRect(10, 8, 108, 22);
    x.fillStyle = '#333'; x.font = 'bold 14px monospace'; x.fillText('S-013', 16, 24); x.fillStyle = '#000'; x.fillRect(30, 38, 68, 18);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const top = new THREE.MeshStandardMaterial({ map: t, emissive: 0x222222, emissiveMap: t, emissiveIntensity: 0.5, roughness: 0.6 });
    const side = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.5 });
    mk(new THREE.BoxGeometry(0.188, 0.025, 0.104), [side, side, top, side, glow, side] as unknown as THREE.Material, 0.013).rotation.y = 0.3;
  } else {
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d')!;
    x.fillStyle = '#eeeeee'; x.fillRect(0, 0, 64, 64); x.fillStyle = '#c0141a'; x.fillRect(26, 12, 12, 40); x.fillRect(12, 26, 40, 12);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    mk(new THREE.BoxGeometry(0.24, 0.08, 0.16), new THREE.MeshStandardMaterial({ map: t, emissive: 0x332222, emissiveMap: t, emissiveIntensity: 0.4 }), 0.04);
    g.userData.glow = undefined;
  }
  if (!g.userData.glow && k !== 'medkit') g.userData.glow = glow;
  return g;
}

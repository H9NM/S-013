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
import { ITEM_NAMES, ItemKind, WorldItem, HideSpot, Door, AMMO_KINDS } from '../world/Entities';
import { areaAt } from '../world/MapData';
import { WING_WAY, WING_ROUTE } from '../world/NewWing';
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
import type { Net, Msg } from '../net/Net';
import { Coop } from '../net/Coop';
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
  fuseIn = false; power = false; sawExit = false; seenNotes = new Set<number>();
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
  /** Co-op session (null in single player). */
  net: Net | null = null; coop: Coop | null = null;
  pv!: PlayerView;
  /** Dead in co-op: watching another player. */
  spectating = false;
  private targetOf = new WeakMap<object, { id: string; view: PlayerView }>();
  get client() { return !!this.coop && !this.coop.host; }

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
  private build(diff: Difficulty, seed = (Math.random() * 2 ** 31) | 0) {
    this.diffKey = diff; this.diff = DIFFS[diff]; this.deathShotT = -1; this.deathLight = null;
    if (this.scene) this.dispose();
    const scene = (this.scene = new THREE.Scene());
    scene.background = new THREE.Color(0x020203);
    scene.fog = new THREE.FogExp2(0x030304, 0.05);
    scene.add(new THREE.HemisphereLight(0x4a5470, 0x0a0806, 0.34));
    // faint image-based lighting: gives tiles, metal and glass believable reflections
    if (!this.envMap) { const pm = new THREE.PMREMGenerator(this.renderer); this.envMap = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose(); }
    scene.environment = this.envMap; scene.environmentIntensity = 0.09;
    scene.add(this.cam);
    // the store is built from a seed, so every co-op player gets exactly the same one
    const rnd = Math.random; Math.random = mulberry32(seed);
    try {
      const mats = makeMaterials(this.settings.quality);
      this.level = buildLevel(scene, mats, this.settings.quality);
    } finally { Math.random = rnd; }
    scene.add(this.fxLight); this.fxLight.intensity = 0; this.flashT = 0;
    this.buildViewmodels();
    this.seed = seed;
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
    const game = this; this.pv = pv;
    this.mctx = (who) => ({
      nav: this.nav, world: this.level.world, hides: this.level.hides, audio: this.audio, diff: this.diff,
      get player() { return game.targetFor(who()).view; }, noises: this.noises, time: () => this.time, hour: () => this.hour,
      patrol: this.level.patrol, staffPatrol: this.level.staffPatrol,
      lightAt: (x, z) => this.lightAt(x, z),
      attackPlayer: (dmg, from) => {
        const t = this.targetFor(who());
        if (this.coop && t.id !== this.net!.myId) { this.coop.hit(t.id, dmg, from ? this.level.hides.indexOf(from) : -1, this.allMonsters().indexOf(who())); return; }
        this.killer = who(); this.onAttacked(dmg, from);
      },
      emitNoise: (x, z, r, k) => this.emitNoise(x, z, r, k, false),
    });
    this.monster = new TallMan(this.mctx(() => this.monster), this.level.monsterStart);
    this.crawler = null; this.killer = null; this.customer = null; this.employee = null; this.unknown = null;
    scene.add(this.monster.model.root);
    this.time = 0; this.noises.length = 0; this.fuseIn = false; this.power = false; this.sawExit = false; this.seenNotes.clear();
    this.hourShown = 0; this.eventT = 25; this.powerFlickerDone = false; this.saveT = 15;
    this.ghost = null; this.ghostT = 0; this.shake = 0; this.fovKick = 0;
    this.scaresLeft = diff === 'normal' ? 2 : 3; this.scareT = 150 + Math.random() * 170;
  }

  /** Start a new night, or resume one from an autosave. */
  start(diff: Difficulty, save?: SaveData, coop = false, seed?: number) {
    if (!coop) this.leaveNet();
    this.audio.init();
    this.build(save ? save.diff : diff, seed);
    if (save) this.restore(save); else { this.spawnItems(); this.story.setup(); }
    this.prewarm();
    this.mode = 'playing';
    this.ui.showHud(true);
    if (save) {
      this.story.refreshObjective();
      this.ui.toast(`${fmtClock(Math.floor(this.hour * 60))} — you are back where you last felt safe.`, 4);
    } else {
      this.story.refreshObjective();
      this.ui.toast('12:00 AM — the store is closed. You are not alone.', 5);
      if (!coop) this.autosave();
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
  /** Co-op (host): the group's last checkpoint, kept in memory for this session. */
  coopCP: { save: SaveData; seed: number } | null = null;
  /** Co-op (guest): this player's own state at the host's last checkpoint. */
  private myCP: { player: SaveData['player']; hides: number; items: number } | null = null;
  /** Save a checkpoint. Solo: to this device. Co-op: the host keeps one for the whole group (only while everyone is alive). */
  autosave(force = false): boolean {
    if ((this.mode !== 'playing' && !force) || !this.player.alive) return false;
    if (this.net) {
      if (this.client || this.diffKey === 'hardcore' || !this.coop) return false;
      if ([...this.coop.remotes.values()].some((r) => !r.alive)) return false;
      this.coopCP = { save: this.snapshot(), seed: this.seed };
      this.net.broadcast({ t: 'cp' });
      return true;
    }
    writeSave(this.snapshot()); return true;
  }
  /** Guest: the host just made a checkpoint, remember where I am and what I carry. */
  markCheckpoint() {
    const p = this.player; if (!p.alive) return;
    this.myCP = { player: this.playerState(), hides: p.stats.hides, items: p.stats.items };
  }
  private playerState(): SaveData['player'] {
    const p = this.player;
    return { x: p.pos.x, z: p.pos.z, yaw: p.yaw, health: p.health, battery: p.battery, inv: p.inv.slice(), selected: p.selected, ammo: { ...p.ammo } };
  }
  private snapshot(): SaveData {
    const p = this.player, m = this.monster;
    return {
      v: 3, diff: this.diffKey, time: this.time, savedAt: Date.now(),
      player: this.playerState(),
      items: this.items.filter((i) => !i.vel).map((i) => ({ k: i.kind, p: [i.pos.x, i.pos.y, i.pos.z], taken: i.taken })),
      doors: this.level.doors.map((d) => ({ open: d.open, locked: d.locked })),
      fuseIn: this.fuseIn, power: this.power, notes: [...this.seenNotes],
      monster: { x: m.pos.x, z: m.pos.z, known: [...m.knownSpots], heat: [...m.heat], runMul: m.runMul },
      stats: { hides: p.stats.hides, items: p.stats.items, spotted: m.stats.spotted },
      story: { ...this.story.s },
    };
  }
  private restore(s: SaveData) {
    const p = this.player, m = this.monster, L = this.level;
    this.time = s.time; this.hourShown = Math.floor(this.hour); this.powerFlickerDone = this.hour >= 3;
    p.pos.set(s.player.x, 0, s.player.z); p.yaw = s.player.yaw; p.health = s.player.health; p.battery = s.player.battery;
    p.inv = s.player.inv.slice(); p.selected = s.player.selected; p.ammo = { taser: 0, flare: 0, stun: 0, ...(s.player.ammo ?? {}) }; if (p.has('stungun') && !p.ammo.stun) p.ammo.stun = 2; p.stats.hides = s.stats.hides; p.stats.items = s.stats.items;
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
    this.items = []; this.flares = [];
  }

  spawnItem(k: ItemKind, p: THREE.Vector3) {
    const mesh = makeItemMesh(k); mesh.position.copy(p); this.scene.add(mesh);
    this.items.push({ id: this.itemId++, kind: k, mesh, pos: p.clone(), taken: false });
  }
  private spawnItems() {
    const sp = this.level.spawns, ea = this.level.east.spawns, pick = <T>(a: T[], n: number) => [...a].sort(() => Math.random() - 0.5).slice(0, n);
    const add = (k: ItemKind, p: THREE.Vector3) => this.spawnItem(k, p);
    add('keycard', pick(sp.keycard, 1)[0]);
    const wg = this.level.wing.spawns;
    // the spare fuse is always out in the new wing: the escape goes through it
    add('fuse', pick(wg.fuse, 1)[0]);
    // everything else goes on spots no other item is using
    const free = (a: THREE.Vector3[]) => a.filter((v) => !this.items.some((i) => i.pos.distanceTo(v) < 0.3));
    // batteries and first aid share one big pool of spots, so a night rarely looks like the last one
    const small = [...sp.battery, ...ea.battery, ...wg.battery, ...sp.medkit, ...ea.medkit, ...wg.medkit];
    pick(free(small), this.diff.batteries + 3).forEach((p) => add('battery', p));
    pick(free(small), this.diff.medkits + 1).forEach((p) => add('medkit', p));
    pick(free([...sp.battery, ...ea.battery, ...sp.medkit, ...ea.medkit, ...wg.gun]), this.diff.stunGuns).forEach((p) => add('stungun', p));
    // the reusable guns: a taser somewhere in the store, the flare gun out in the new wing
    add('taser', pick(free([...sp.battery, ...ea.battery, ...wg.gun]), 1)[0]);
    add('flaregun', pick(free(wg.gun), 1)[0]);
    pick(free([...wg.ammo, ...sp.medkit, ...ea.medkit, ...sp.battery]), this.diff.stunGuns).forEach((p) => add('cartridges', p));
    pick(free([...wg.ammo, ...ea.battery, ...wg.battery]), Math.max(1, this.diff.stunGuns - 1)).forEach((p) => add('flares', p));
  }

  // ------------------------------------------------------------------ helpers
  get hour() { return this.time / this.diff.hourSeconds; }

  emitNoise(x: number, z: number, radius: number, kind: string, fromPlayer: boolean) {
    if (this.client) { if (fromPlayer) this.net!.send({ t: 'noise', x, z, r: radius, k: kind }); return; }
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
    if (this.net) { this.input.releaseLock(); this.input.enabled = false; this.ui.showPause(true); this.netPaused = true; return; }
    if (this.monster.state !== 'chase' && this.monster.state !== 'attack') this.autosave();
    this.mode = 'paused'; this.input.releaseLock(); this.input.enabled = false; this.ui.showPause(true);
    this.audio.ctx?.suspend();
  }
  private netPaused = false;
  resume() {
    if (this.netPaused) { this.netPaused = false; this.ui.showPause(false); this.input.enabled = true; this.input.clear(); this.input.requestLock(); return; }
    if (this.mode !== 'paused') return;
    this.ui.showPause(false); this.mode = 'playing'; this.input.enabled = true; this.input.clear();
    this.audio.ctx?.resume(); this.input.requestLock();
  }
  quitToMenu() {
    this.netPaused = false; this.leaveNet();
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
    this.level.notes.forEach((n, i) => consider(new THREE.Vector3(n.x, n.y, n.z), 2.4, () => ({ label: `Read: ${n.title}`, ok: true, use: () => { this.seenNotes.add(i); this.ui.note(n.title, n.text); this.story.refreshObjective(); } })));
    const L = this.level;
    consider(L.fuseBox, 2.2, () => this.fuseIn ? null : p.has('fuse')
      ? { label: 'Insert the spare fuse', ok: true, use: () => { p.remove('fuse'); this.insertFuse(false); } }
      : { label: 'Fuse panel — one fuse is missing', ok: false, use: () => { this.audio.denied(); this.ui.toast('One fuse is missing. The spare is out in ' + WING_WAY + ' (it glows faintly). ' + WING_ROUTE, 6); } });
    consider(L.breaker.position, 2.2, () => this.power ? null : this.fuseIn
      ? { label: 'Throw the main breaker (LOUD)', ok: true, use: () => this.client ? this.net!.send({ t: 'act', a: 'breaker' }) : this.throwBreaker() }
      : { label: 'Main breaker — it needs a working fuse first', ok: false, use: () => this.audio.denied() });
    this.story.focus(consider);
    consider(L.exitDoor, 2.4, () => this.power
      ? { label: 'Push through the emergency exit', ok: true, use: () => this.end('escape') }
      : { label: 'Emergency exit — no power (it has no key)', ok: false, use: () => { this.audio.denied(); this.sawExit = true; this.ui.toast('No key opens this door — a magnetic lock holds it shut until the power is back. 1) Find the spare fuse, out in ' + WING_WAY + ' (through the cafeteria kitchen). 2) Put it in the fuse panel in the electrical room (STAFF ONLY door — needs the keycard). 3) Throw the main breaker.', 8); this.story.refreshObjective(); } });
    return best;
  }

  /** Fuse into the panel (host side; a guest asks the host). */
  insertFuse(remote: boolean) {
    if (this.client) { this.net!.send({ t: 'act', a: 'fuse' }); }
    if (this.fuseIn) return;
    this.fuseIn = true; (this.level.fuseSlot.material as THREE.MeshStandardMaterial).emissive.setHex(0xffaa00);
    if (!remote) this.audio.click();
    this.story.refreshObjective();
  }
  private doorFocus(d: Door): Focus {
    const p = this.player;
    if (d.kind === 'key' && d.locked && !d.open) {
      return p.has('keycard')
        ? { label: 'Swipe the staff keycard', ok: true, use: () => { d.locked = false; if (this.client) this.net!.send({ t: 'act', a: 'unlock', i: this.level.doors.indexOf(d) }); (d.light!.material as THREE.MeshStandardMaterial).emissive.setHex(0x22ff55); this.audio.beepOk(); this.toggleDoor(d); } }
        : { label: 'STAFF ONLY — keycard required', ok: false, use: () => this.audio.denied() };
    }
    return { label: d.open ? 'Close the door' : 'Open the door', ok: true, use: () => this.toggleDoor(d) };
  }

  private toggleDoor(d: Door) {
    if (this.time - d.lastToggle < 0.4) return;
    d.open = !d.open; d.lastToggle = this.time;
    if (this.client) { const i = this.level.doors.indexOf(d); this.coop!.touchedDoor(i); this.net!.send({ t: 'act', a: 'door', i, open: d.open }); }
    this.audio.doorSound(new THREE.Vector3(d.x, 1.2, d.z), d.open);
    this.emitNoise(d.x, d.z, this.player.crouch ? 5 : 8, 'door', true);
  }

  private pickup(it: WorldItem) {
    if (this.client) {
      // ask the host; it confirms (first come, first served)
      if (it.kind !== 'tape' && !this.player.inv.includes(null) && !AMMO_KINDS.includes(it.kind) && !this.player.has(it.kind)) return;
      it.taken = true; this.scene.remove(it.mesh); this.net!.send({ t: 'act', a: 'take', id: it.id });
      return;
    }
    if (it.kind === 'tape') { it.taken = true; this.scene.remove(it.mesh); this.player.stats.items++; this.story.takeTape(); this.autosave(); return; }
    if (!this.stow(it.kind)) return;
    it.taken = true; this.scene.remove(it.mesh); this.audio.pickup();
    const hints: Partial<Record<ItemKind, string>> = {
      keycard: 'Staff keycard — opens the STAFF ONLY doors.', fuse: 'Spare fuse — the electrical room breaker needs one.',
      battery: 'Battery — press its number to swap it into the flashlight.', medkit: 'First aid kit — press its number to heal.',
      stungun: `Stun gun (${this.player.ammo.stun} shots) — in your hand now. Press Use (E / click) to fire.`,
      taser: `Taser (${this.player.ammo.taser} cartridges) — in your hand now. Press Use (E / click) to fire. Short range.`,
      flaregun: `Flare gun (${this.player.ammo.flare} flares) — in your hand now. Press Use (E / click) to fire. Even a miss draws them to the flare.`,
      cartridges: `+3 taser cartridges (${this.player.ammo.taser}).`, flares: `+2 flares (${this.player.ammo.flare}).`,
      fuel: 'Diesel can — the generator in the underground storage needs it.', carkeys: 'Manager\'s car keys — the car is in the underground parking.',
    };
    this.ui.toast(hints[it.kind]!, 3.5);
    if (this.monster.state !== 'chase') this.autosave();
    if (it.kind === 'keycard' && !this.fuseIn) this.ui.objective('Use the keycard on a STAFF ONLY door. Find the electrical room.');
    if (it.kind === 'fuse' && !this.fuseIn) this.ui.objective('Insert the fuse in the electrical room panel (staff wing, back in the main store).');
    if (it.kind === 'carkeys') this.story.refreshObjective();
  }

  /** Put a picked-up item where it belongs: ammo into the pools, a second copy of a gun becomes ammo. */
  private stow(k: ItemKind): boolean {
    const p = this.player;
    if (k === 'cartridges') { p.ammo.taser += 3; p.stats.items++; return true; }
    if (k === 'flares') { p.ammo.flare += 2; p.stats.items++; return true; }
    if (k === 'taser' || k === 'flaregun' || k === 'stungun') {
      if (p.has(k)) p.stats.items++; else if (!p.addItem(k)) return false;
      if (k === 'taser') p.ammo.taser += 3; else if (k === 'flaregun') p.ammo.flare += 2; else p.ammo.stun += 2;
      return true;
    }
    return p.addItem(k);
  }

  private throwItem() {
    const p = this.player, k = p.inv[p.selected];
    if (!k) { this.ui.toast('Select an item (1–4) to throw it as a distraction.', 2.5); return; }
    if (k === 'taser' || k === 'flaregun' || k === 'stungun') { this.ui.toast('You keep the gun. Press Use to fire it.', 2.5); return; }
    p.inv[p.selected] = null;
    if (this.client) {
      const pos = this.cam.position.clone().addScaledVector(p.forward, 0.4), vel = p.forward.clone().multiplyScalar(9).add(new THREE.Vector3(0, 2.5, 0));
      this.net!.send({ t: 'act', a: 'throw', k, p: pos.toArray(), v: vel.toArray() }); return;
    }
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
        const halo = it.mesh.userData.halo as THREE.SpriteMaterial | undefined;
        if (halo) halo.opacity = 0.32 + Math.max(0, Math.sin(this.time * 2.2 + it.id)) * 0.4;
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
      const msgs = ['', '1:00 AM — something is walking the showroom.', '2:00 AM — it is learning where you go.', '3:00 AM — the power is failing.', '4:00 AM — it is getting impatient.', '5:00 AM — one more hour. It knows that too.'];
      // an arrival has its own message that hour
      const D = this.diff, arrives = (this.extraMonsters && (D.customerHour === h || D.employeeHour === h)) || (this.crawlerEnabled && D.crawlerHour === h);
      if (msgs[h] && !arrives) this.ui.toast(msgs[h], 5);
      if (h === 3 && !this.powerFlickerDone) { this.powerFlickerDone = true; for (const lp of L.lamps) lp.flicker = 2 + Math.random() * 2; this.audio.silence(4); }
      if (h === 5) this.audio.announcement();
    }
    // scripted-random scares, rarer early, more frequent later
    if (!this.client) this.eventT -= dt;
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
    else if (this.mode === 'over' && this.deathShotT >= 0) this.tickDeathShot(dt);
    this.render(dt);
  }

  /** Which player a creature is after: keeps its current one unless someone else is much closer. */
  targetFor(m: Monster): { id: string; view: PlayerView } {
    if (!this.coop) return { id: '', view: this.pv };
    const ts = this.coop.targets().filter((t) => t.view.alive);
    if (!ts.length) return { id: this.net!.myId, view: this.pv };
    const d = (t: { view: PlayerView }) => Math.hypot(t.view.pos.x - m.pos.x, t.view.pos.z - m.pos.z);
    let cur = this.targetOf.get(m);
    if (cur && !ts.some((t) => t.id === cur!.id)) cur = undefined;
    let best = ts[0]; for (const t of ts) if (d(t) < d(best)) best = t;
    if (!cur || (d(best) < d(cur) * 0.5 && m.state !== 'chase' && m.state !== 'attack' && m.state !== 'checkHide')) { cur = best; this.targetOf.set(m, cur); }
    return cur;
  }
  /** Fixed slots (host): Tall Man, Crawler, Employee, Customer, Unknown. */
  allMonsters(): (Monster | null)[] { return [this.monster, this.crawler, this.employee, this.customer, this.unknown]; }
  get monsters(): Monster[] {
    if (this.client) return this.coop!.puppets.filter((x) => x && x.state !== 'gone') as Monster[];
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
    const D = this.diff;
    if (!this.customer && D.customerHour !== null && this.hour >= D.customerHour) {
      const pts = L.patrol.filter((q) => q.distanceTo(p.pos) > 18);
      const at = (pts.length ? pts : L.patrol)[(Math.random() * (pts.length || L.patrol.length)) | 0];
      this.customer = new Customer(this.mctx(() => this.customer!), at.clone(), L.patrol);
      this.scene.add(this.customer.model.root);
      this.ui.toast(`${D.customerHour}:00 AM — one of the showroom mannequins is not where it was. Don't take your eyes off it.`, 6);
    }
    if (!this.employee && D.employeeHour !== null && this.hour >= D.employeeHour) {
      const route = [...L.staffPatrol, ...E.eastPatrol];
      let far = route[0], fd = -1; for (const q of route) { const d = q.distanceTo(p.pos); if (d > fd) { fd = d; far = q; } }
      this.employee = new TallMan(this.mctx(() => this.employee!), far.clone(), new EmployeeModel(), 'employee');
      this.employee.patrolPts = route; this.employee.stateT = 3;
      this.scene.add(this.employee.model.root);
      this.ui.toast(`${D.employeeHour}:00 AM — someone is still on shift. You can see their flashlight. If they see you, they will call the others.`, 7);
    }
  }
  /** Fire the stun gun in slot i: one shot, then it's spent. */
  private fireStun(i: number) {
    const p = this.player, eye = this.cam.position.clone(), fwd = p.forward.clone();
    p.ammo.stun = Math.max(0, p.ammo.stun - 1);
    if (p.ammo.stun <= 0) p.inv[i] = null;
    this.recoil = 1;
    this.audio.zap(); this.analog.kick(0.35, 0.5); this.shake = Math.max(this.shake, 0.3); this.fovKick = -4;
    if (this.client) { this.net!.send({ t: 'act', a: 'stun', e: eye.toArray(), f: fwd.toArray() }); }
    const hit = this.client ? this.aimAt(eye, fwd) : this.stunRay(eye, fwd);
    this.beam(eye, fwd, hit ? hit.d : 14);
    if (!this.client) this.emitNoise(eye.x, eye.z, 10, 'zap', true);
    const left = p.ammo.stun > 0 ? `${p.ammo.stun} shot left.` : 'The stun gun is spent.';
    this.ui.toast(hit ? `Direct hit — it is down. It will not stay down for long. Go! (${left})` : `Missed. ${left}`, 3.5);
  }
  /** The creature the shot would hit: within 14 m, close to the line of fire, nothing in between. */
  private aimAt(eye: THREE.Vector3, fwd: THREE.Vector3, range = 14) {
    let best: { m: Monster; d: number } | null = null;
    for (const m of this.monsters) {
      if (m.state === 'gone' || m.state === 'stunned') continue;
      const c = new THREE.Vector3(m.pos.x, Math.min(1.3, m.model.headH * 0.7), m.pos.z), v = c.clone().sub(eye), d = v.dot(fwd);
      if (d < 0.3 || d > range) continue;
      const off = v.addScaledVector(fwd, -d).length();
      if (off > 0.65 + d * 0.03) continue;
      if (!this.nav.los(eye.x, eye.y, eye.z, c.x, c.y, c.z) && d > 1.5) continue;
      if (!best || d < best.d) best = { m, d };
    }
    return best;
  }
  /** Host: apply a shot (also guests' shots). */
  stunRay(eye: THREE.Vector3, fwd: THREE.Vector3, range = 14, base = 6, spread = 2) {
    const hit = this.aimAt(eye, fwd, range);
    if (hit) { hit.m.stun(base + Math.random() * spread); this.audio.sparks(hit.m.headPos()); }
    return hit;
  }

  /** Fire the taser or the flare gun in a slot (ammo is per player). */
  private fireGun(k: 'taser' | 'flaregun') {
    const p = this.player, pool = k === 'taser' ? 'taser' : 'flare';
    if (p.ammo[pool] <= 0) { this.audio.dryClick(); this.ui.toast(k === 'taser' ? 'Out of cartridges. Look for yellow boxes on shelves and desks.' : 'No flares left. Look for a red pack.', 3); return; }
    p.ammo[pool]--; this.recoil = 1;
    const eye = this.cam.position.clone(), fwd = p.forward.clone();
    this.shake = Math.max(this.shake, 0.25); this.fovKick = -3;
    if (k === 'taser') {
      this.audio.taser(); this.analog.kick(0.25, 0.4);
      if (this.client) this.net!.send({ t: 'act', a: 'stun', e: eye.toArray(), f: fwd.toArray(), r: 9, s: 4.5 });
      const hit = this.client ? this.aimAt(eye, fwd, 9) : this.stunRay(eye, fwd, 9, 4.5, 1);
      this.beam(eye, fwd, hit ? hit.d : 9);
      if (!this.client) this.emitNoise(eye.x, eye.z, 8, 'zap', true);
      this.ui.toast(hit ? `Hit — it is down for a few seconds. (${p.ammo.taser} left)` : `Missed. (${p.ammo.taser} cartridges left)`, 2.5);
    } else {
      this.audio.flarePop(); this.analog.kick(0.3, 0.4);
      if (this.client) this.net!.send({ t: 'act', a: 'flare', e: eye.toArray(), f: fwd.toArray() });
      const hit = this.flareShot(eye, fwd, this.client);
      if (!this.client) this.emitNoise(eye.x, eye.z, 6, 'zap', true);
      this.ui.toast(hit ? `Direct hit — it is down. (${p.ammo.flare} flares left)` : `The flare is burning over there — they will go and look. (${p.ammo.flare} flares left)`, 3);
    }
  }

  /** One light shared by the gun flash and the newest burning flare: a fixed light count means no shader recompiles (no stutter) when firing. */
  private fxLight = new THREE.PointLight(0xff2a10, 0, 16, 1.5); private flashT = 0;
  private flares: { g: THREE.Object3D; light: number; from: THREE.Vector3; to: THREE.Vector3; t: number; fly: number; burn: number; ping: number; landed: boolean; live: boolean }[] = [];
  /** A flare: hits a creature in the line of fire (knocked down ~10 s), or lands and burns, drawing them to it.
   *  `cosmetic` (a guest's own view): only the visuals, the host does the rest. */
  flareShot(eye: THREE.Vector3, fwd: THREE.Vector3, cosmetic: boolean) {
    const hit = this.aimAt(eye, fwd, 25);
    let land: THREE.Vector3;
    if (hit) {
      land = new THREE.Vector3(hit.m.pos.x, 0.05, hit.m.pos.z).addScaledVector(fwd, -0.6);
      if (!cosmetic) { hit.m.stun(9 + Math.random() * 2); this.audio.sparks(hit.m.headPos()); }
    } else {
      let last = eye.clone();
      for (let d = 0.5; d <= 25; d += 0.3) {
        const q = eye.clone().addScaledVector(fwd, d);
        if (q.y <= 0.1 || !this.nav.los(eye.x, eye.y, eye.z, q.x, Math.max(0.1, q.y), q.z)) break;
        last = q;
      }
      land = last.addScaledVector(fwd, -0.3); land.y = 0.05;
    }
    const from = eye.clone().add(new THREE.Vector3(0, -0.15, 0)).addScaledVector(fwd, 0.4);
    const g = new THREE.Group();
    const stick = new THREE.Mesh(FX.stickGeo, FX.stick);
    stick.rotation.z = Math.PI / 2; g.add(stick);
    const glow = new THREE.Sprite(FX.glow());
    glow.scale.setScalar(0.9); g.add(glow);
    g.position.copy(from); this.scene.add(g);
    this.flares.push({ g, light: 0, from, to: land, t: 0, fly: Math.max(0.12, from.distanceTo(land) / 38), burn: 25, ping: 0, landed: false, live: !cosmetic && !this.client });
    return hit;
  }
  private updateFlares(dt: number) {
    for (const f of this.flares) {
      if (!f.landed) {
        f.t += dt; const k = Math.min(1, f.t / f.fly);
        f.g.position.lerpVectors(f.from, f.to, k); f.g.position.y += Math.sin(k * Math.PI) * 0.3;
        if (k >= 1) { f.landed = true; this.audio.flareBurn(f.to.clone()); }
        continue;
      }
      f.burn -= dt; f.ping -= dt;
      f.light = (18 + Math.random() * 10) * Math.min(1, f.burn / 3);
      if (!f.live) continue;
      // the light and the hiss pull them in; the Unknown cannot stand it
      if (f.ping <= 0 && f.burn > 8) { this.emitNoise(f.to.x, f.to.z, f.burn > 24 ? 28 : 14, 'flare', false); f.ping = 6; }
      const u = this.unknown; if (u && u.state !== 'gone' && Math.hypot(u.pos.x - f.to.x, u.pos.z - f.to.z) < 5) u.stun(1);
    }
    this.flares = this.flares.filter((f) => { if (f.burn > 0) return true; this.scene.remove(f.g); return false; });
    const fx = this.fxLight, last = this.flares[this.flares.length - 1];
    if (this.flashT > 0) { this.flashT -= dt; fx.intensity = 30 * Math.max(0, this.flashT / 0.14); }
    else if (last) { fx.color.setHex(0xff2a10); fx.position.copy(last.g.position).setY(last.g.position.y + 0.25); fx.intensity = last.landed ? last.light : 14; }
    else fx.intensity = 0;
  }
  /** A short-lived electric arc from the gun. */
  private beam(eye: THREE.Vector3, fwd: THREE.Vector3, len: number) {
    const start = eye.clone().add(new THREE.Vector3(0, -0.15, 0)).addScaledVector(fwd, 0.3);
    const pts: THREE.Vector3[] = [];
    for (let k = 0; k <= 12; k++) { const q = start.clone().addScaledVector(fwd, (len - 0.3) * k / 12); if (k > 0 && k < 12) q.add(new THREE.Vector3((Math.random() - 0.5) * 0.12, (Math.random() - 0.5) * 0.12, (Math.random() - 0.5) * 0.12)); pts.push(q); }
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), FX.beam);
    this.flashT = 0.14; this.fxLight.color.setHex(0x9fd8ff); this.fxLight.position.copy(start);
    this.scene.add(line);
    let t = 0; const tick = () => { t += 1; (line.material as THREE.LineBasicMaterial).opacity = 1 - t / 8; if (t < 8) requestAnimationFrame(tick); else { this.scene.remove(line); line.geometry.dispose(); } };
    requestAnimationFrame(tick);
  }

  /** Nearest creature to the player (and its distance). */
  private nearest() {
    let best: Monster = this.monster, bd = Infinity;
    for (const m of this.monsters) { const d = Math.hypot(m.pos.x - this.player.pos.x, m.pos.z - this.player.pos.z); if (d < bd) { bd = d; best = m; } }
    return { m: best, d: bd };
  }
  /** The Crawler gets in at 4 AM, as far from the player as it can. */
  private spawnCrawler() {
    const p = this.player; let far = this.level.patrol[0], fd = -1;
    for (const q of this.level.patrol) { const d = q.distanceTo(p.pos) - (this.monster.pos.distanceTo(q) < 10 ? 30 : 0); if (d > fd) { fd = d; far = q; } }
    this.crawler = new TallMan(this.mctx(() => this.crawler!), far.clone(), new CrawlerModel(), 'crawler');
    this.crawler.stateT = 4;
    this.scene.add(this.crawler.model.root);
    this.ui.toast(`${this.diff.crawlerHour}:00 AM — something else got in. It stays low. Listen for it on the floor.`, 7);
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
    if (this.spectating) {
      if (inp.wasPressed('interact') || inp.wasPressed('flashlight')) this.spectateNext();
      this.followSpectated();
    } else {
      if (inp.wasPressed('flashlight')) { const msg = p.toggleFlashlight(); if (msg) this.ui.toast(msg, 2.5); }
      if (inp.wasPressed('inventory')) this.ui.toggleInventory();
      for (let i = 0; i < 4; i++) if (inp.codePressed('Digit' + (i + 1))) this.useSlot(i);
      if (inp.wasPressed('throw')) this.throwItem();
      const gun = this.gunInHand();
      if (inp.wasPressed('interact')) {
        // with a gun in hand, Use fires — unless you are looking at something to use and nothing is in the line of fire
        if (gun && !p.hidden && (!this.focus || this.aimAt(this.cam.position, p.forward, gun === 'taser' ? 9 : gun === 'flaregun' ? 25 : 14))) this.fireSelected();
        else if (this.focus) this.focus.use();
      }
      if (inp.codePressed('Mouse0') && gun && !p.hidden) this.fireSelected();
      if (inp.wasPressed('map')) this.ui.toggleMap();
      p.update(dt, inp, this.time);
    }
    this.coop?.update(dt);
    if (!this.client) this.simulateMonsters(dt);
    for (const d of this.level.doors) { d.update(dt); d.collider.enabled = !d.open && d.angle < 0.5; }
    this.updateItems(dt);
    this.updateFlares(dt);
    this.updateViewmodel(dt);
    this.updateEvents(dt);
    this.story.update(dt);
    this.afterTick(dt);
    inp.endFrame();
  }

  private simulateMonsters(dt: number) {
    this.monster.update(dt);
    if (!this.crawler && this.crawlerEnabled && this.hour >= this.diff.crawlerHour) this.spawnCrawler();
    this.crawler?.update(dt);
    if (this.extraMonsters) {
      this.spawnExtras();
      this.employee?.update(dt); this.customer?.update(dt); this.unknown?.update(dt);
      this.audio.drone(this.unknown?.drone ?? 0);
    }
  }

  private afterTick(dt: number) {
    const p = this.player, inp = this.input;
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
    const ar = this.area;
    this.audio.setRoom(this.story.inBasement ? 0.42 : /Warehouse|Restaurant|Parking/.test(ar) ? 0.3 : /office|corridor|room|Kitchen/i.test(ar) ? 0.12 : 0.22);
    if (this.client) { const u = this.monsters.find((x) => x.kind === 'unknown'); this.audio.drone(u && this.story.inBasement ? Math.max(0, 1 - Math.hypot(u.pos.x - p.pos.x, u.pos.z - p.pos.z) / 14) : 0); }
    this.saveT -= dt;
    if (this.saveT <= 0 && !p.hidden && !chased && m.state !== 'checkHide' && md > 12) { this.saveT = 20; this.autosave(); }
    this.ui.updateHud(this, fear);
    if (this.hour >= 6 && !this.client && (p.alive || this.coop?.anyAlive())) this.end('survive');
    void inp;
  }

  // ------------------------------------------------------------------ gun in hand
  private recoil = 0; private vmShow = 0;
  private vms: Partial<Record<'stungun' | 'taser' | 'flaregun', THREE.Object3D>> = {};
  private vmRoot = new THREE.Group();
  private buildViewmodels() {
    this.cam.remove(this.vmRoot); this.vmRoot = new THREE.Group(); this.vms = {};
    for (const k of ['stungun', 'taser', 'flaregun'] as const) {
      const g = makeItemMesh(k); g.rotation.set(0, Math.PI / 2 + 0.12, 0); g.position.set(0, -0.08, 0); g.scale.setScalar(0.85);
      g.traverse((o) => { if ((o as THREE.Sprite).isSprite) o.visible = false; (o as THREE.Mesh).castShadow = false; });
      g.visible = false; this.vms[k] = g; this.vmRoot.add(g);
    }
    this.vmRoot.position.set(0.17, -0.15, -0.36); this.cam.add(this.vmRoot);
  }
  /** Compile every shader the night needs up front (loading screen), so nothing stutters later — firing included. */
  private prewarm() {
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]), FX.beam);
    const fl = new THREE.Group(); fl.add(new THREE.Mesh(FX.stickGeo, FX.stick), new THREE.Sprite(FX.glow()));
    const items = (['battery', 'keycard', 'fuse', 'medkit', 'fuel', 'carkeys', 'tape', 'cartridges', 'flares'] as ItemKind[]).map((k) => makeItemMesh(k));
    const extra = [line, fl, ...items];
    for (const o of extra) { o.position.copy(this.cam.position).add(new THREE.Vector3(0, 0, -2)); this.scene.add(o); }
    for (const v of Object.values(this.vms)) v!.visible = true;
    try { this.renderer.compile(this.scene, this.cam); } catch { /* compiling early is only an optimisation */ }
    for (const o of extra) this.scene.remove(o);
    for (const v of Object.values(this.vms)) v!.visible = false;
  }
  private updateViewmodel(dt: number) {
    const k = this.gunInHand(), p = this.player;
    const want = k && !p.hidden && this.mode === 'playing' ? 1 : 0;
    this.vmShow += (want - this.vmShow) * Math.min(1, dt * 10);
    for (const [kk, v] of Object.entries(this.vms)) v!.visible = this.vmShow > 0.02 && kk === k;
    this.recoil = Math.max(0, this.recoil - dt * 6);
    const sp = p.vel ? Math.hypot(p.vel.x, p.vel.z) : 0, bob = Math.sin(this.time * 9) * 0.008 * Math.min(1, sp / 3);
    this.vmRoot.position.set(0.17, -0.15 - (1 - this.vmShow) * 0.25 + bob, -0.36 + this.recoil * 0.05);
    this.vmRoot.rotation.set(this.recoil * 0.35, 0, 0);
  }

  /** The gun in the selected slot, if any. */
  gunInHand(): 'stungun' | 'taser' | 'flaregun' | null {
    if (this.spectating || !this.player.alive) return null;
    const k = this.player.inv[this.player.selected];
    return isGun(k) ? k : null;
  }
  private fireSelected() {
    const k = this.gunInHand(); if (!k) return;
    if (k === 'stungun') this.fireStun(this.player.selected); else this.fireGun(k);
  }

  useSlot(i: number) {
    const k = this.player.inv[i];
    if (isGun(k)) {
      this.player.selected = i;
      const n = k === 'stungun' ? this.player.ammo.stun : k === 'taser' ? this.player.ammo.taser : this.player.ammo.flare;
      this.ui.toast(`${ITEM_NAMES[k!]} in hand (${n} left) — press Use to fire.`, 2.5);
      return;
    }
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
    if (this.dyingT > 1.35) { (document.getElementById('fx-black') as HTMLElement).style.transition = 'none'; this.finishDeath(); }
  }

  /** First trip downstairs. */
  onEnterBasement() { this.audio.silence(3); }

  end(kind: EndKind, fromNet = false) {
    if (this.mode === 'over') return;
    if (this.coop && !fromNet) {
      // guests ask the host; the host ends the night for everyone
      if (this.client) { if (kind !== 'dead') this.net!.send({ t: 'act', a: 'end', kind }); return; }
      this.coop.endAll(kind);
    }
    this.mode = 'over'; this.input.enabled = false; this.input.releaseLock(); this.player.flashlightOn = false;
    this.spectating = false;
    // a finished night (or a hardcore death) ends the save; an ordinary death keeps the last checkpoint
    if (!this.net && (kind !== 'dead' || this.diffKey === 'hardcore')) clearSave();
    const mins = Math.floor(this.hour * 60);
    const clock = fmtClock(mins);
    this.ui.ending(kind, {
      difficulty: this.diff.label, clock, spotted: this.monster.stats.spotted, hides: this.player.stats.hides,
      items: this.player.stats.items, notes: this.seenNotes.size, hardcore: this.diffKey === 'hardcore',
    });
    setTimeout(() => { if (this.mode === 'over') this.audio.ctx?.suspend(); }, 2500);
    this.ui.toggleMap(false);
    if (kind === 'dead') this.setupDeathShot();
  }

  get area() { return areaAt(this.player.pos.x, this.player.pos.z); }

  // ------------------------------------------------------------------ co-op
  seed = 0;
  /** Host: everyone is in the lobby, start the night. */
  startHost(net: Net, diff: Difficulty) {
    this.coop?.dispose(); this.coop = null;
    net.open = false;
    this.start(diff, undefined, true);
    this.net = net;
    this.coop = new Coop(this, net); this.coop.setupHost();
    net.broadcast({ t: 'start', diff, seed: this.seed, story: this.story.s, items: this.itemList(), players: net.players });
    this.ui.toast(`Co-op night with ${net.players.map((p) => p.name).join(', ')}.`, 5);
    this.coopCP = null; this.autosave(true);
  }
  /** Host, after everyone died: the whole group goes back to the last checkpoint together. */
  loadCoopCheckpoint() {
    const net = this.net, cp = this.coopCP; if (!net || net.role !== 'host' || !cp) return;
    this.coop?.dispose(); this.coop = null; this.ui.toggleMap(false);
    this.start(cp.save.diff, cp.save, true, cp.seed);
    this.net = net;
    this.coop = new Coop(this, net); this.coop.setupHost();
    net.broadcast({ t: 'start', diff: this.diffKey, seed: this.seed, story: this.story.s, items: this.itemList(), players: net.players, cp: 1, time: this.time });
    this.ui.toast(`${fmtClock(Math.floor(this.hour * 60))} — back at the last checkpoint, all of you.`, 5);
  }
  /** Guest: build the same store from the host's seed and state. */
  startClient(net: Net, m: Msg) {
    this.coop?.dispose(); this.coop = null; this.ui.toggleMap(false);
    if (m.players) net.players = m.players;
    this.net = net;
    this.audio.init();
    this.build(m.diff, m.seed);
    this.coop = new Coop(this, net);
    this.story.restore(m.story);
    this.syncItems(m.items);
    this.monster.model.root.visible = false;
    this.prewarm();
    const idx = Math.max(0, net.players.findIndex((p) => p.id === net.myId));
    const st = this.level.playerStart; this.player.spawn(new THREE.Vector3(st.x + idx * 0.8, 0, st.z), Math.PI);
    if (m.cp) { this.time = m.time ?? 0; this.hourShown = Math.floor(this.hour); }
    if (m.cp && this.myCP) {
      const p = this.player, s = this.myCP.player;
      p.pos.set(s.x, 0, s.z); p.yaw = s.yaw; p.health = s.health; p.battery = s.battery; p.inv = s.inv.slice(); p.selected = s.selected;
      p.ammo = { taser: 0, flare: 0, stun: 0, ...(s.ammo ?? {}) }; p.stats.hides = this.myCP.hides; p.stats.items = this.myCP.items;
      this.cam.position.set(p.pos.x, 1.62, p.pos.z);
    }
    // the night's first checkpoint (or the one just loaded) is where this player is standing now
    this.markCheckpoint();
    this.coop.setupClient();
    this.mode = 'playing'; this.ui.showHud(true);
    this.story.refreshObjective();
    this.ui.toast(m.cp ? `${fmtClock(Math.floor(this.hour * 60))} — back at the last checkpoint, all of you.` : `Co-op night hosted by ${net.nameOf(net.players[0]?.id)}.`, 5);
    this.input.enabled = true; this.input.clear(); this.input.requestLock();
  }
  /** Host, from the ending screen: a new night for the same group (guests follow automatically). */
  againCoop() {
    const net = this.net; if (!net || net.role !== 'host') return;
    if (!net.players.some((p) => p.id !== net.myId)) this.ui.toast('Everyone else has left — you are on your own tonight.', 5);
    this.startHost(net, this.diffKey);
  }
  /** The connection is gone: back to the menu. */
  netLeft(_why: string) {
    if (!this.net) return;
    this.leaveNet();
    this.input.enabled = false; this.input.releaseLock(); this.ui.showHud(false); this.ui.showPause(false);
    document.getElementById('ending')!.hidden = true;
    this.showMenuScene(); this.ui.toMenu();
  }
  leaveNet() {
    this.coop?.dispose(); this.coop = null; this.coopCP = null; this.myCP = null;
    this.net?.close(); this.net = null; this.spectating = false;
  }

  /** Where the staff keycard is lying, by department ('' once someone has picked it up). */
  keycardArea() {
    const k = this.items.find((i) => i.kind === 'keycard' && !i.taken);
    return k ? areaAt(k.pos.x, k.pos.z) : '';
  }
  /** A time clock was punched (solo, or anyone in co-op: the host saves for the whole group). */
  punchClock() {
    if (this.client) { this.net!.send({ t: 'act', a: 'cp' }); return; }
    const ok = this.autosave(true);
    const text = !this.net ? 'Shift time recorded — your night is saved here.' : ok ? 'Shift time recorded — checkpoint saved for the whole group.' : this.diffKey === 'hardcore' ? 'No checkpoints on Hardcore.' : 'Not while a teammate is down — the clock will not take it.';
    this.coop?.toastAll(text, 4); this.ui.toast(text, 4);
    this.audio.click();
  }

  /** Host: apply something a guest did. */
  remoteAct(from: string, m: Msg) {
    const L = this.level, net = this.net!;
    switch (m.a) {
      case 'cp': this.punchClock(); break;
      case 'door': { const d = L.doors[m.i]; if (!d || d.open === m.open) return; d.open = m.open; d.lastToggle = this.time; this.audio.doorSound(new THREE.Vector3(d.x, 1.2, d.z), d.open); this.emitNoise(d.x, d.z, 8, 'door', true); break; }
      case 'unlock': { const d = L.doors[m.i]; if (!d) return; d.locked = false; if (d.light) (d.light.material as THREE.MeshStandardMaterial).emissive.setHex(0x22ff55); break; }
      case 'take': {
        const it = this.items.find((x) => x.id === m.id && !x.taken); if (!it) return;
        it.taken = true; this.scene.remove(it.mesh);
        if (it.kind === 'tape') { this.story.s.tapes++; this.story.refreshObjective(); }
        net.sendTo(from, { t: 'grant', kind: it.kind, tapes: this.story.s.tapes });
        break;
      }
      case 'throw': {
        const mesh = makeItemMesh(m.k); const pos = new THREE.Vector3(...(m.p as [number, number, number])); mesh.position.copy(pos); this.scene.add(mesh);
        this.items.push({ id: this.itemId++, kind: m.k, mesh, pos, vel: new THREE.Vector3(...(m.v as [number, number, number])), taken: false });
        break;
      }
      case 'stun': this.stunRay(new THREE.Vector3(...(m.e as [number, number, number])), new THREE.Vector3(...(m.f as [number, number, number])), m.r ?? 14, m.s ?? 6, m.s ? 1 : 2); break;
      case 'flare': this.flareShot(new THREE.Vector3(...(m.e as [number, number, number])), new THREE.Vector3(...(m.f as [number, number, number])), false); break;
      case 'fuse': this.insertFuse(true); break;
      case 'breaker': if (this.fuseIn && !this.power) this.throwBreaker(); break;
      case 'fuel': this.story.s.fuelIn = true; break;
      case 'gen': if (this.story.s.fuelIn && !this.story.s.genOn) this.story.startGenerator(); break;
      case 'code': this.story.tryCode(m.code, from); break;
      case 'play': this.story.playTape(); break;
      case 'end': {
        let kind = m.kind as EndKind;
        if (kind === 'drive' && this.story.chasedAtCar()) kind = 'bad';
        if (kind === 'escape' && !this.power) return;
        this.end(kind);
        break;
      }
    }
  }
  /** Host: item list for guests. */
  itemList() { return this.items.filter((i) => !i.taken).map((i) => [i.id, i.kind, +i.pos.x.toFixed(2), +i.pos.y.toFixed(2), +i.pos.z.toFixed(2)]); }
  /** Guest: make the items match the host's list. */
  syncItems(list: [number, ItemKind, number, number, number][]) {
    const ids = new Set(list.map((l) => l[0]));
    for (const it of this.items) if (!ids.has(it.id) && !it.taken) { it.taken = true; this.scene.remove(it.mesh); }
    this.items = this.items.filter((i) => !i.taken);
    for (const [id, k, x, y, z] of list) {
      const it = this.items.find((i) => i.id === id);
      if (it) { it.pos.set(x, y, z); it.mesh.position.copy(it.pos); continue; }
      const mesh = makeItemMesh(k); const pos = new THREE.Vector3(x, y, z); mesh.position.copy(pos); this.scene.add(mesh);
      this.items.push({ id, kind: k, mesh, pos, taken: false });
    }
  }
  /** Guest: the host says the item is ours. */
  granted(kind: ItemKind) {
    const p = this.player;
    if (kind === 'tape') { this.audio.pickup(); this.ui.toast('VHS tape — play it on the VCR in the security office.', 4); return; }
    p.stats.items--; // addItem counts it
    if (!this.stow(kind)) { this.ui.toast('Your hands are full — it fell back on the floor.', 3); this.net!.send({ t: 'act', a: 'throw', k: kind, p: [p.pos.x, 0.3, p.pos.z], v: [0, 0, 0] }); return; }
    p.stats.items++;
    this.audio.pickup(); this.ui.toast(`${ITEM_NAMES[kind]}.`, 2.5);
    this.story.refreshObjective();
  }
  /** Guest: a creature hit this player. */
  remoteHit(dmg: number, hideId: number, by: number) {
    if (!this.player.alive || this.spectating) return;
    this.killer = this.coop!.puppets[by] ?? this.killer;
    this.onAttacked(dmg, hideId >= 0 ? this.level.hides[hideId] ?? null : null);
  }
  /** Guest: fuse / power state from the host. */
  syncFlags(fuse: boolean, power: boolean) {
    const L = this.level;
    if (fuse && !this.fuseIn) { this.fuseIn = true; (L.fuseSlot.material as THREE.MeshStandardMaterial).emissive.setHex(0xffaa00); this.story.refreshObjective(); }
    if (power && !this.power) this.throwBreaker();
  }
  remoteSfx(_m: Msg) { /* reserved */ }

  // ------------------------------------------------------------------ death screen backdrop
  private deathShotT = -1; private deathLight: THREE.PointLight | null = null; private deathBase = 0;
  /** Behind the death screen: a slow drift down a dark warehouse aisle. It is standing at the end of it, waiting. */
  private setupDeathShot() {
    this.deathShotT = 0;
    const m = this.monster, mm = m.model;
    for (const o of [this.crawler, this.employee, this.customer, this.unknown, ...(this.coop?.puppets ?? [])]) if (o) o.model.root.visible = false;
    for (const r of this.coop?.remotes.values() ?? []) r.avatar.root.visible = false;
    for (const a of this.coop?.others.values() ?? []) a.root.visible = false;
    this.player.flashlightOn = false; this.player.light.visible = false; this.vmRoot.visible = false;
    mm.root.visible = true; m.pos.set(DEATH.monster[0], 0, DEATH.monster[1]); m.yaw = Math.atan2(DEATH.cam[0] - DEATH.monster[0], DEATH.cam[2] - DEATH.monster[1]);
    mm.root.position.copy(m.pos); mm.root.rotation.y = m.yaw;
    mm.attack = 0; mm.run = 0; mm.jawOpen = 0.2; mm.duck = 0;
    // two pinpoints where its eyes are
    for (const s of [-1, 1]) { const e = new THREE.Sprite(FX.eyes()); e.scale.setScalar(0.14); e.position.set(s * 0.05, -0.005, 0.14); mm.head.add(e); }
    // the toppled cart, and what is left on the floor
    const cart = this.level.creepyCart; cart.position.set(38.4, 0.28, 8.7); cart.rotation.set(0, 0.9, 1.45);
    const pool = new THREE.Mesh(new THREE.CircleGeometry(1, 28), new THREE.MeshStandardMaterial({ color: 0x5a0707, emissive: 0x1c0202, roughness: 0.08, metalness: 0.2, transparent: true, opacity: 0.94 }));
    pool.rotation.x = -Math.PI / 2; pool.scale.set(1.3, 0.8, 1); pool.position.set(37.6, 0.012, 9.6); this.scene.add(pool);
    for (const lp of this.level.lamps) { lp.light.intensity = lp.area === 'Warehouse' ? lp.base * 0.6 : 0; }
    // a cold light over it: borrow the nearest warehouse lamp (a new light would recompile every shader and stutter)
    const near = (l: { light: THREE.PointLight }) => Math.hypot(l.light.position.x - DEATH.monster[0], l.light.position.z - DEATH.monster[1]);
    const lamp = this.level.lamps.filter((l) => l.area === 'Warehouse').sort((a, b) => near(a) - near(b))[0];
    if (lamp) {
      const L = lamp.light; L.color.set(0x9fb2ff); L.position.set(DEATH.monster[0] + 0.6, 3.6, DEATH.monster[1] - 0.2); L.distance = 6.5; L.intensity = 5;
      this.deathLight = L; this.deathBase = 5;
    }
    this.tickDeathShot(0);
  }
  private tickDeathShot(dt: number) {
    this.deathShotT += dt; const t = this.deathShotT, [x, y, z] = DEATH.cam;
    this.cam.position.set(x - Math.min(t, 40) * 0.035 + Math.sin(t * 0.21) * 0.08, y + Math.sin(t * 0.33) * 0.03, z + Math.sin(t * 0.13) * 0.12);
    this.cam.rotation.set(DEATH.pitch + Math.sin(t * 0.17) * 0.008, DEATH.yaw + Math.sin(t * 0.11) * 0.02, Math.sin(t * 0.07) * 0.01, 'YXZ');
    const mm = this.monster.model;
    mm.targetHeadYaw = Math.sin(t * 0.25) * 0.08; mm.targetHeadPitch = -0.08 + Math.sin(t * 0.4) * 0.03; mm.jawOpen = 0.18 + Math.max(0, Math.sin(t * 0.35)) * 0.2;
    mm.place(this.monster.pos, this.monster.yaw); mm.update(dt, 0);
    if (this.deathLight) this.deathLight.intensity = Math.random() < dt * 0.6 ? this.deathBase * 0.2 : this.deathBase;
    this.analog.interference = 0.06;
  }

  /** After the death scene in co-op: watch the others (or the night ends if nobody is left). */
  private finishDeath() {
    if (!this.coop) { this.end('dead'); return; }
    if (this.client) this.net!.send({ t: 'dead' });
    const others = this.coop.host ? [...this.coop.remotes.values()].some((r) => r.alive) : [...this.coop.poses.entries()].some(([id, v]) => v.al && id !== this.net!.myId);
    if (!others) { if (this.coop.host) this.end('dead'); else this.end('dead', true); return; }
    this.mode = 'playing'; this.spectating = true; this.player.alive = false; this.player.flashlightOn = false;
    (document.getElementById('fx-black') as HTMLElement).style.opacity = '0';
    this.input.enabled = true;
    this.spectateNext();
  }
  private spectateNext() {
    const id = this.coop?.nextSpectate();
    if (!id) return;
    this.ui.toast(`You did not make it. Watching ${this.coop!.poses.get(id)?.name} — press E for the next player.`, 5);
  }
  private followSpectated() {
    const v = this.coop?.poses.get(this.coop.spectating);
    if (!v) return;
    if (!v.al) { this.spectateNext(); return; }
    const [x, y, z, yaw, pitch] = v.p;
    this.cam.position.set(x + Math.sin(yaw) * 1.8, y + 2.2, z + Math.cos(yaw) * 1.8);
    this.cam.rotation.set(Math.max(-0.6, pitch - 0.35), yaw, 0, 'YXZ');
  }
}

/** Menu backdrop shot: looking west down the main showroom aisle. */
/** Death screen shot: down the middle warehouse aisle, toward the pallets. */
const DEATH = { cam: [40.6, 1.45, 8.7], yaw: Math.PI / 2 + 0.62, pitch: 0.03, monster: [34.4, 8.85] };
const MENU = { cam: [41.2, 1.55, 31.2], yaw: Math.PI / 2 - 0.04, pitch: 0.03, monster: [32.6, 38.2], monsterYaw: Math.atan2(8.6, -7.0) };

let haloT: THREE.Texture | null = null;
function haloTex() {
  if (haloT) return haloT;
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64); haloT = new THREE.CanvasTexture(c); return haloT;
}

function mulberry32(a: number) {
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Shared materials for gun effects: created once, so firing never compiles a new shader. */
const FX = {
  beam: new THREE.LineBasicMaterial({ color: 0xbfe8ff, transparent: true, opacity: 1, fog: false }),
  stick: new THREE.MeshStandardMaterial({ color: 0x9a1010, emissive: 0xff3a1a, emissiveIntensity: 2 }),
  stickGeo: new THREE.CylinderGeometry(0.025, 0.025, 0.18, 8),
  glowMat: null as THREE.SpriteMaterial | null,
  eyeMat: null as THREE.SpriteMaterial | null,
  eyes() { return (this.eyeMat ??= new THREE.SpriteMaterial({ map: haloTex(), color: 0xfff2b0, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false })); },
  glow() { return (this.glowMat ??= new THREE.SpriteMaterial({ map: haloTex(), color: 0xff5a2a, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false })); },
};

const isGun = (k: ItemKind | null | undefined): k is 'stungun' | 'taser' | 'flaregun' => k === 'stungun' || k === 'taser' || k === 'flaregun';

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
  } else if (k === 'stungun') {
    const yel = new THREE.MeshStandardMaterial({ color: 0xd9a90f, roughness: 0.5, emissive: 0x3a2a00, emissiveIntensity: 0.5 });
    const blk = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.6 });
    mk(new THREE.BoxGeometry(0.22, 0.07, 0.05), yel, 0.08);
    mk(new THREE.BoxGeometry(0.06, 0.12, 0.045), blk, 0.03).position.x = -0.07;
    for (const z of [-0.012, 0.012]) { const pr = mk(new THREE.BoxGeometry(0.02, 0.01, 0.006), glow, 0.08); pr.position.set(0.12, 0.08, z); }
    g.rotation.y = 0.6;
  } else if (k === 'taser') {
    const blk = new THREE.MeshStandardMaterial({ color: 0x1b1b1b, roughness: 0.5 }), yel = new THREE.MeshStandardMaterial({ color: 0xd9a90f, roughness: 0.5, emissive: 0x3a2a00, emissiveIntensity: 0.5 });
    mk(new THREE.BoxGeometry(0.2, 0.06, 0.045), blk, 0.08); mk(new THREE.BoxGeometry(0.06, 0.12, 0.04), yel, 0.03).position.x = -0.06;
    mk(new THREE.BoxGeometry(0.04, 0.05, 0.05), yel, 0.08).position.x = 0.1;
    g.rotation.y = -0.5;
  } else if (k === 'flaregun') {
    const org = new THREE.MeshStandardMaterial({ color: 0xe8641a, roughness: 0.45, emissive: 0x3a1500, emissiveIntensity: 0.5 });
    mk(new THREE.CylinderGeometry(0.03, 0.03, 0.2, 12), org, 0.09).rotation.z = Math.PI / 2;
    mk(new THREE.BoxGeometry(0.05, 0.13, 0.04), org, 0.03).position.x = -0.08;
    mk(new THREE.CylinderGeometry(0.022, 0.022, 0.01, 10), glow, 0.09).position.x = 0.1; g.children[2].rotation.z = Math.PI / 2;
    g.rotation.y = 0.9;
  } else if (k === 'cartridges') {
    mk(new THREE.BoxGeometry(0.14, 0.07, 0.09), new THREE.MeshStandardMaterial({ color: 0xd9a90f, roughness: 0.6, emissive: 0x3a2a00, emissiveIntensity: 0.4 }), 0.035);
    mk(new THREE.BoxGeometry(0.1, 0.005, 0.05), glow, 0.072);
  } else if (k === 'flares') {
    const red = new THREE.MeshStandardMaterial({ color: 0xb01414, roughness: 0.5, emissive: 0x300000, emissiveIntensity: 0.5 });
    for (const z of [-0.03, 0.03]) { const t = mk(new THREE.CylinderGeometry(0.022, 0.022, 0.16, 10), red, 0.022); t.rotation.z = Math.PI / 2; t.position.z = z; const cap = mk(new THREE.CylinderGeometry(0.023, 0.023, 0.03, 10), glow, 0.022); cap.rotation.z = Math.PI / 2; cap.position.set(0.08, 0.022, z); }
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
  // the items that unlock a way out shimmer faintly, so they can be spotted from across a dark room
  if (k === 'keycard' || k === 'fuse' || k === 'carkeys' || k === 'fuel' || k === 'tape' || k === 'stungun' || k === 'taser' || k === 'flaregun' || k === 'cartridges' || k === 'flares') {
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex(), color: k === 'stungun' || k === 'taser' || k === 'cartridges' ? 0x9fd8ff : k === 'flaregun' || k === 'flares' ? 0xff8a5a : 0xffe2a0, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.5 }));
    halo.scale.setScalar(k === 'keycard' ? 1.6 : 0.8); halo.position.y = 0.06; g.add(halo); g.userData.halo = halo.material;
  }
  return g;
}

import * as THREE from 'three';
import type { Game } from './Game';
import type { Note } from '../world/Entities';
import { WING_WAY, WING_ROUTE } from '../world/NewWing';

/** The new east wing starts at x = 96. */
const inWing = (x: number) => x > 95;

type Consider = (pt: THREE.Vector3, range: number, f: () => { label: string; ok: boolean; use: () => void } | null) => void;

export interface StoryState {
  code: string; notePos: [number, number, number][]; tapes: number; played: number;
  fuelIn: boolean; genOn: boolean; safeOpen: boolean; secretOpen: boolean;
}

const TAPES: [string, string][] = [
  ['TAPE 1 — "STORE 13: OPENING DAY"', 'Camcorder footage, 1994. Balloons, a ribbon, smiling staff in yellow shirts. In every shot, at the very back of the showroom, a very tall man stands perfectly still between the wardrobes. Nobody in the video ever looks at him. In the last shot he is standing behind the cameraman.'],
  ['TAPE 2 — "NIGHT SHIFT INDUCTION"', '"If you hear something crawling, do not shine your light under the beds. Do not answer if it says your name. It learns voices." The trainer smiles for far too long. The tape skips. When the picture returns, the trainer is much closer to the camera and is no longer smiling.'],
  ['TAPE 3 — "SECURITY CAM 4 — 03:00"', 'The power fails. In the green emergency light, the mannequins in the showroom have all turned to face the camera. When the lights come back, one of them is gone. The timestamp keeps running. The tape is 6 hours long and nobody walks into frame again.'],
  ['TAPE 4 — (no label)', 'A small room under the store. A wooden chair facing a television full of static. A voice, very calm: "Every night someone new takes the shift. Every night the store keeps them. You found all the tapes, so you found the door. Come down. Sit."'],
];

/**
 * The night's puzzles: a randomised safe code split across two notes, a diesel can for the
 * generator, the manager's car in the underground parking, four VHS tapes and a hidden room,
 * plus time-clock save points and the stairs between the floors.
 */
export class Story {
  s: StoryState = { code: '0000', notePos: [], tapes: 0, played: 0, fuelIn: false, genOn: false, safeOpen: false, secretOpen: false };
  /** Index in level.notes of the first code note. */
  private noteBase = 0;
  private vcrT = 0; private safeOpenT = 0;
  constructor(private g: Game) {}

  get east() { return this.g.level.east; }
  get inBasement() { const p = this.g.player.pos; return p.x > 64 && p.z > 32; }

  /** Fresh night: roll the code, place its notes, the tapes and the diesel can. */
  setup() {
    const sp = this.east.spawns, pick = <T>(a: T[], n: number) => [...a].sort(() => Math.random() - 0.5).slice(0, n);
    const code = String(Math.floor(Math.random() * 10000)).padStart(4, '0');
    // one half of the code is always out in the new wing, the other back in the store
    const wing = this.g.level.wing.spawns, halves = pick([pick(sp.codeNote, 1)[0], pick(wing.note, 1)[0]], 2);
    this.s = { code, notePos: halves.map((v) => [v.x, v.y, v.z]), tapes: 0, played: 0, fuelIn: false, genOn: false, safeOpen: false, secretOpen: false };
    this.placeNotes();
    // never on a spot another item already sits on
    const free = (a: THREE.Vector3[]) => { const f = a.filter((v) => !this.g.items.some((i) => i.pos.distanceTo(v) < 0.3)); return f.length ? f : a; };
    // three tapes in the store, the fourth somewhere out in the new wing
    [...pick(free(sp.tape), 3), pick(free(wing.tape), 1)[0]].forEach((p) => this.g.spawnItem('tape', p));
    this.g.spawnItem('fuel', pick(free(sp.fuel), 1)[0]);
  }
  restore(st: StoryState) {
    this.s = { ...st }; this.placeNotes();
    if (st.safeOpen) this.east.safeDoor.rotation.y = -1.6;
    if (st.genOn) this.powerGenerator(true);
    if (st.secretOpen) this.unlockSecret(true);
  }
  private placeNotes() {
    const L = this.g.level, c = this.s.code;
    this.noteBase = L.notes.length;
    const texts = [
      ['Sticky note — manager\'s desk drawer', `SAFE: ${c[0]} ${c[1]} _ _\nthe other half is on the other note. DO NOT keep both together. — M.`],
      ['Sticky note, torn', `_ _ ${c[2]} ${c[3]}\n(safe, office) — if you are reading this, take the car. Don't come back for me.`],
    ];
    this.s.notePos.forEach((p, i) => {
      const n: Note = { x: p[0], y: p[1], z: p[2], title: texts[i][0], text: texts[i][1] };
      L.notes.push(n);
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.01, 0.12), new THREE.MeshStandardMaterial({ color: 0xf6e27a, emissive: 0x3a3410, emissiveIntensity: 0.5 }));
      mesh.position.set(p[0], p[1], p[2]); mesh.rotation.y = Math.random() * 3; this.g.scene.add(mesh);
    });
  }

  hint(): string {
    const g = this.g, s = this.s, p = g.player;
    if (s.played >= 4 && s.secretOpen) return 'A door has opened in the underground storage.';
    if (p.has('carkeys')) return s.genOn ? 'Take the car — underground parking. The gate has power.' : 'The gate needs power: refuel and start the generator downstairs.';
    if (g.power) return 'The exit has power. Get to the emergency exit — south wall of the loading corridor.';
    if (g.fuseIn) return 'Throw the main breaker. It will be loud.';
    if (!s.safeOpen) {
      const seen = [0, 1].filter((i) => g.seenNotes.has(this.noteBase + i));
      if (seen.length === 1) {
        const other = s.notePos[1 - seen[0]];
        return "The safe in the manager's office takes a 4-digit code. You have half of it. " + (inWing(other[0]) ? `The other note is out in ${WING_WAY}. ${WING_ROUTE}` : 'The other note is back in the main store or the east wing.');
      }
      if (seen.length === 2) return "You have the whole code. Open the safe in the manager's office (east, past the restaurant).";
    }
    const ka = g.keycardArea(), kWhere = ka ? `in the ${ka}` : 'somewhere in the showroom';
    if (p.has('fuse')) return p.has('keycard') || g.level.doors.some((d) => d.kind === 'key' && !d.locked) ? 'Insert the fuse in the electrical room panel (behind a STAFF ONLY door), then throw the breaker.' : `Now find the staff keycard — it is ${kWhere}, glowing (press M for the map). The fuse panel is behind a STAFF ONLY door.`;
    if (p.has('keycard')) return `Use the keycard on a STAFF ONLY door to find the electrical room. The spare fuse is out in ${WING_WAY} (it glows faintly). ${WING_ROUTE}`;
    if (g.sawExit) return `The emergency exit has no key — it opens when the power is back. Get the staff keycard (${kWhere}) and the spare fuse (out in ${WING_WAY}); both glow faintly. ${WING_ROUTE}`;
    return `Survive until 6:00 AM — or escape: restore power to the emergency exit. Start with the staff keycard: it is ${kWhere}, glowing (press M for the map).`;
  }
  refreshObjective() { this.g.ui.objective(this.hint()); }

  /** Picking up a tape files it with the others instead of using an inventory slot. */
  takeTape() {
    this.s.tapes++; this.g.audio.pickup();
    const wingLeft = this.s.tapes < 4 && this.g.items.some((i) => i.kind === 'tape' && !i.taken && inWing(i.pos.x));
    this.g.ui.toast(`VHS tape (${this.s.tapes}/4) — play it on the VCR in the security office.` + (wingLeft && this.s.tapes >= 3 ? ` The last one is out in ${WING_WAY}. ${WING_ROUTE}` : ''), 5);
  }

  focus(consider: Consider) {
    const g = this.g, p = g.player, E = this.east, s = this.s;
    // stairs between the floors
    consider(E.stairsDown.clone().setY(0.6), 2.6, () => ({ label: 'Go down to the underground storage', ok: true, use: () => this.travel(E.arriveDown, 0) }));
    consider(E.stairsUp.clone().setY(1.0), 2.6, () => ({ label: 'Climb the stairs back up', ok: true, use: () => this.travel(E.arriveUp, Math.PI) }));
    // save points
    for (const tc of E.timeClocks) consider(tc, 2.0, () => ({ label: g.net ? 'Punch the time clock (checkpoint for the group)' : 'Punch the time clock (save)', ok: true, use: () => g.punchClock() }));
    // the safe
    consider(E.safe, 2.2, () => s.safeOpen ? null : { label: 'Open the safe (4-digit code)', ok: true, use: () => g.ui.keypad((code) => this.tryCode(code)) });
    // the generator
    consider(E.generator, 2.4, () => s.genOn ? null : s.fuelIn
      ? { label: 'Pull the starter cord (LOUD)', ok: true, use: () => this.startGenerator() }
      : p.has('fuel') ? { label: 'Pour the diesel into the generator', ok: true, use: () => { p.remove('fuel'); s.fuelIn = true; if (g.client) g.net!.send({ t: 'act', a: 'fuel' }); g.audio.clatter(E.generator.clone()); g.ui.toast('The tank is full. Starting it will be loud.', 3); g.autosave(); } }
        : { label: 'Generator — the tank is empty', ok: false, use: () => { g.audio.denied(); g.ui.toast('It needs diesel. There must be a can somewhere in the store.', 3); } });
    // the car
    consider(E.car.clone().setY(1.0).add(new THREE.Vector3(0, 0, 1.1)), 2.6, () => !p.has('carkeys')
      ? { label: 'Manager\'s car — locked', ok: false, use: () => { g.audio.denied(); g.ui.toast('Locked. The manager keeps the car keys in the office safe — the code is written on two notes somewhere in the store.', 5); } }
      : !s.genOn ? { label: 'Get in — the gate has no power', ok: false, use: () => { g.audio.denied(); g.ui.toast('The parking gate runs on the generator. It is dead.', 3); } }
        : { label: 'Get in and drive', ok: true, use: () => this.drive() });
    // the VCR
    consider(E.vcr, 2.0, () => s.tapes > s.played
      ? { label: `Play tape ${s.played + 1}`, ok: true, use: () => this.playTape() }
      : { label: s.played >= 4 ? 'The VCR hums. Nothing left to play.' : 'VCR — no tape', ok: false, use: () => g.audio.denied() });
    // the chair
    if (s.secretOpen) consider(E.chair.clone().setY(0.6), 2.0, () => ({ label: 'Sit down', ok: true, use: () => g.end('secret') }));
  }

  private travel(to: THREE.Vector3, yaw: number) {
    const g = this.g, fx = document.getElementById('fx-black')!;
    fx.style.transition = 'opacity .18s'; fx.style.opacity = '1';
    g.audio.thud(g.cam.position.clone(), 0.4);
    for (let i = 0; i < 4; i++) setTimeout(() => g.audio.footstep('walk', 'concrete'), i * 70);
    g.player.pos.copy(to); g.player.yaw = yaw; g.player.vel.set(0, 0, 0);
    setTimeout(() => { fx.style.opacity = '0'; }, 260);
    const down = to === this.east.arriveDown;
    g.ui.toast(down ? (this.s.genOn ? 'Underground storage.' : 'Underground storage. It is completely dark down here.') : 'Back upstairs.', 3);
    if (down) g.onEnterBasement();
  }

  tryCode(code: string, from = '') {
    const g = this.g, E = this.east;
    if (g.client) { g.net!.send({ t: 'act', a: 'code', code }); return; }
    const toWho = (text: string) => { if (from) g.net!.sendTo(from, { t: 'toast', text, sec: 3 }); else g.ui.toast(text, 3); };
    if (code !== this.s.code) { g.audio.denied(); g.emitNoise(E.safe.x, E.safe.z, 6, 'beep', true); toWho('Wrong code. The safe beeps loudly.'); return; }
    this.s.safeOpen = true; g.audio.beepOk(); this.safeOpenT = 1;
    if (from) g.net!.sendTo(from, { t: 'grant', kind: 'carkeys' });
    else if (!g.player.addItem('carkeys')) g.spawnItem('carkeys', E.safe.clone().add(new THREE.Vector3(-0.7, -0.55, 0)));
    toWho('The safe swings open: the manager\'s car keys.');
    this.refreshObjective(); g.autosave();
  }

  startGenerator() {
    const g = this.g, E = this.east;
    if (g.client) { g.net!.send({ t: 'act', a: 'gen' }); return; }
    g.audio.breaker(E.generator.clone());
    g.emitNoise(E.generator.x, E.generator.z, 55, 'alarm', true);
    this.powerGenerator(false);
    g.ui.toast('The generator roars. The parking lights stutter on — and everything heard it.', 4);
    this.refreshObjective(); g.autosave();
  }
  private powerGenerator(silent: boolean) {
    const g = this.g, E = this.east; this.s.genOn = true;
    (E.genLight.material as THREE.MeshStandardMaterial).emissive.setHex(0x22ff55);
    E.basementLights.forEach((l, i) => {
      l.visible = true;
      g.level.lamps.push({ light: l, base: l.intensity, fixture: E.basementFixtures[i], area: 'Underground', flicker: silent ? 0 : 1.5 });
    });
    E.carMesh.traverse((o) => { if (o.name === 'headlight') ((o as THREE.Mesh).material as THREE.MeshStandardMaterial).emissiveIntensity = 1.5; });
  }

  playTape() {
    const g = this.g, n = this.s.played;
    if (g.client) { g.ui.note(...TAPES[n]); g.net!.send({ t: 'act', a: 'play' }); return; }
    this.s.played++;
    this.vcrT = 6; g.audio.click(); g.audio.staticBurst(0.8, 0.3); g.analog.kick(0.5);
    g.ui.note(...TAPES[n]);
    if (this.s.played >= 4) this.unlockSecret(false);
    g.autosave();
  }
  private unlockSecret(silent: boolean) {
    const g = this.g; this.s.secretOpen = true;
    const d = g.level.doors.find((x) => x.kind === 'secret');
    if (d) { d.locked = false; d.kind = 'normal'; if (!silent) { d.open = true; g.audio.doorSound(new THREE.Vector3(d.x, 1.2, d.z), true); } }
    if (!silent) { g.ui.toast('Far below you, a lock clicks open.', 5); this.refreshObjective(); }
  }

  /** Anything chasing close by gets in the car with you. */
  chasedAtCar() {
    const E = this.east;
    return this.g.monsters.some((m) => (m.state === 'chase' || m.state === 'attack' || m.state === 'stalk' || m.state === 'approach') && Math.hypot(m.pos.x - E.car.x, m.pos.z - E.car.z) < (m.state === 'chase' || m.state === 'attack' ? 16 : 6));
  }
  private drive() {
    const g = this.g, E = this.east;
    g.audio.breaker(E.car.clone());
    g.end(this.chasedAtCar() ? 'bad' : 'drive');
  }

  /** Guest: puzzle state from the host. */
  sync(st: StoryState) {
    const s = this.s, E = this.east;
    if (st.tapes !== s.tapes) s.tapes = st.tapes;
    if (st.fuelIn) s.fuelIn = true;
    if (st.safeOpen && !s.safeOpen) { s.safeOpen = true; this.safeOpenT = 1; this.g.audio.beepOk(); }
    if (st.genOn && !s.genOn) { this.g.audio.breaker(E.generator.clone()); this.powerGenerator(false); this.g.ui.toast('Someone started the generator. The parking lights stutter on.', 4); }
    if (st.played > s.played) { s.played = st.played; this.vcrT = 6; }
    if (st.secretOpen && !s.secretOpen) this.unlockSecret(false);
    this.refreshObjective();
  }

  update(dt: number) {
    const E = this.east;
    this.vcrT = Math.max(0, this.vcrT - dt);
    const vm = E.vcrScreen.material as THREE.MeshStandardMaterial;
    vm.emissiveIntensity = this.vcrT > 0 ? 0.5 + Math.random() * 0.4 : 0;
    if (vm.map && this.vcrT > 0) vm.map.offset.set(Math.random(), Math.random());
    const tv = E.secretTv.material as THREE.MeshStandardMaterial; tv.map?.offset.set(Math.random(), Math.random());
    if (this.safeOpenT > 0) { this.safeOpenT = Math.max(0, this.safeOpenT - dt); E.safeDoor.rotation.y = -1.6 * (1 - this.safeOpenT); }
  }
}

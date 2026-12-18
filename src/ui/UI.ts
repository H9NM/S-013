import type { Game } from '../core/Game';
import { fmtClock } from '../core/Game';
import { ITEM_NAMES, ItemKind } from '../world/Entities';
import { ACTION_LABELS, Action, DEFAULT_BINDINGS } from '../core/Input';
import type { Settings } from '../core/Settings';
import { saveSettings } from '../core/Settings';
import { readSave } from '../systems/Save';
import { DIFFS, EndKind } from '../core/Types';
import { MAP, CELL, COLS, ROWS, AREAS, areaAt, WORLD_W, WORLD_D } from '../world/MapData';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const ICON: Record<ItemKind, string> = {
  battery: '<svg viewBox="0 0 24 24"><rect x="4" y="8" width="14" height="8" rx="1" fill="none" stroke="#f1c40f" stroke-width="2"/><rect x="18" y="10" width="2" height="4" fill="#f1c40f"/><rect x="6" y="10" width="7" height="4" fill="#f1c40f"/></svg>',
  keycard: '<svg viewBox="0 0 24 24"><rect x="3" y="6" width="18" height="12" rx="2" fill="#1f4fa0"/><rect x="3" y="9" width="18" height="2.5" fill="#e8e4da"/><rect x="5" y="14" width="6" height="2" fill="#e8e4da"/></svg>',
  fuse: '<svg viewBox="0 0 24 24"><rect x="6" y="9" width="12" height="6" rx="1" fill="#e8e2d0"/><rect x="3" y="9" width="3" height="6" fill="#bbb"/><rect x="18" y="9" width="3" height="6" fill="#bbb"/></svg>',
  medkit: '<svg viewBox="0 0 24 24"><rect x="3" y="6" width="18" height="13" rx="2" fill="#eee"/><rect x="10.5" y="8" width="3" height="9" fill="#c0141a"/><rect x="7.5" y="11" width="9" height="3" fill="#c0141a"/></svg>',
  fuel: '<svg viewBox="0 0 24 24"><path d="M6 6h9l3 3v11H6z" fill="#b8201c"/><rect x="8" y="3" width="5" height="3" fill="#333"/><rect x="9" y="11" width="6" height="5" fill="none" stroke="#f1c40f" stroke-width="1.5"/></svg>',
  carkeys: '<svg viewBox="0 0 24 24"><circle cx="8" cy="12" r="4" fill="none" stroke="#ddd" stroke-width="2"/><rect x="11" y="11" width="10" height="2" fill="#ddd"/><rect x="17" y="13" width="2" height="3" fill="#ddd"/></svg>',
  tape: '<svg viewBox="0 0 24 24"><rect x="3" y="7" width="18" height="11" rx="1" fill="#222" stroke="#666"/><circle cx="9" cy="12.5" r="2" fill="#ddd"/><circle cx="15" cy="12.5" r="2" fill="#ddd"/></svg>',
  stungun: '<svg viewBox="0 0 24 24"><path d="M3 8h14l2 2v3H11l-1 6H6l1-6H3z" fill="#f1c40f"/><path d="M19 10l3-1M19 12l3 1" stroke="#7fd4ff" stroke-width="1.5"/></svg>',
  taser: '<svg viewBox="0 0 24 24"><path d="M3 8h13l3 2v3H11l-1 6H6l1-6H3z" fill="#222" stroke="#f1c40f" stroke-width="1.2"/><path d="M19 11h3" stroke="#7fd4ff" stroke-width="2"/></svg>',
  flaregun: '<svg viewBox="0 0 24 24"><path d="M3 8h12v5H10l-1 6H5l1-6H3z" fill="#e8641a"/><rect x="15" y="7" width="6" height="6" rx="1" fill="#e8641a"/><circle cx="21" cy="10" r="1.5" fill="#ff3b1f"/></svg>',
  cartridges: '<svg viewBox="0 0 24 24"><rect x="4" y="7" width="16" height="11" rx="1" fill="#f1c40f"/><path d="M8 10v5M12 10v5M16 10v5" stroke="#222" stroke-width="2"/></svg>',
  flares: '<svg viewBox="0 0 24 24"><rect x="5" y="5" width="5" height="14" rx="2" fill="#c0141a"/><rect x="13" y="5" width="5" height="14" rx="2" fill="#c0141a"/><rect x="5" y="5" width="5" height="3" fill="#eee"/><rect x="13" y="5" width="5" height="3" fill="#eee"/></svg>',
};
const DESC: Record<ItemKind, string> = {
  battery: 'Swap into the flashlight (+65%). Or throw it as a distraction.',
  keycard: 'Opens STAFF ONLY doors.', fuse: 'Fits the breaker panel in the electrical room.', medkit: 'Restores 60 health.',
  fuel: 'Diesel for the generator in the underground storage.', carkeys: "The manager's car keys. The car is in the underground parking.", tape: 'A VHS tape. Play it in the security office.', stungun: 'Two shots. Select it (its number or tap), then press Use to fire at a creature in front of you: it drops for a few seconds.',
  taser: 'Reusable, needs cartridges. Select it, then press Use to fire (about 9 m): the creature drops for ~5 seconds.',
  flaregun: 'Select it, then press Use to fire a flare. A hit knocks a creature down for ~10 s. A miss lands and burns — the creatures go to look at it.',
  cartridges: 'Taser ammo.', flares: 'Flare gun ammo.',
};

/** Map scale: pixels per metre. */
const MAP_S = 8;

/** Small line icons for the ending stat cards. */
const STAT_ICON: Record<string, string> = {
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  hide: '<path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6 0 10 7 10 7a17 17 0 0 1-3.2 3.9M6.6 6.6C3.9 8.4 2 12 2 12s4 7 10 7a9.7 9.7 0 0 0 5.4-1.6"/>',
  box: '<path d="M3 7l9-4 9 4v10l-9 4-9-4z"/><path d="M3 7l9 4 9-4M12 11v10"/>',
  note: '<path d="M6 2h9l4 4v16H6z"/><path d="M9 10h7M9 14h7M9 18h4"/>',
  skull: '<path d="M12 2a8 8 0 0 0-8 8c0 3 1.5 4.6 3 5.5V19h10v-3.5c1.5-.9 3-2.5 3-5.5a8 8 0 0 0-8-8z"/><circle cx="9" cy="10.5" r="1.6"/><circle cx="15" cy="10.5" r="1.6"/><path d="M10 19v3M14 19v3"/>',
};

export class UI {
  game!: Game;
  private toastT = 0; private invOpen = false; private lastInvKey = '';
  private backTo: string[] = [];

  constructor(public settings: Settings) {}

  private onContinue: () => void = () => {};
  bind(game: Game, onStart: (d: string) => void, onContinue: () => void) {
    this.game = game; this.onContinue = onContinue;
    $('b-continue').onclick = () => onContinue();
    $('b-load').onclick = () => { $('ending').hidden = true; if (game.net) game.loadCoopCheckpoint(); else onContinue(); };
    $('b-quit').onclick = () => { try { if (document.fullscreenElement) document.exitFullscreen(); } catch { /* */ } show('quit', 'menu'); };
    $('b-unquit').onclick = () => { $('quit').hidden = true; this.backTo.pop(); $('menu').hidden = false; };
    this.refreshContinue();
    const show = (id: string, from: string) => { this.backTo.push(from); $(from).hidden = true; $(id).hidden = false; };
    $('b-new').onclick = () => { $('main-nav').hidden = true; $('diff-pick').hidden = false; $('overwrite').hidden = !readSave(); (document.querySelector('[data-d=normal]') as HTMLElement).focus(); };
    document.querySelectorAll<HTMLButtonElement>('[data-d]').forEach((b) => (b.onclick = () => onStart(b.dataset.d!)));
    $('b-how').onclick = () => show('how', 'menu');
    $('b-settings').onclick = () => { this.buildSettings(); show('settings', 'menu'); };
    $('b-credits').onclick = () => show('credits', 'menu');
    document.querySelectorAll<HTMLButtonElement>('[data-back]').forEach((b) => (b.onclick = () => {
      const scr = b.closest('.screen') as HTMLElement;
      if (scr.id === 'menu') { $('diff-pick').hidden = true; $('main-nav').hidden = false; return; }
      scr.hidden = true; const prev = this.backTo.pop() ?? 'menu'; $(prev).hidden = false;
    }));
    $('b-resume').onclick = () => game.resume();
    $('b-psettings').onclick = () => { this.buildSettings(); show('settings', 'pause'); };
    $('b-restart').onclick = () => { $('pause').hidden = true; onStart(game.diffKey); };
    $('b-leave').onclick = () => { $('pause').hidden = true; game.quitToMenu(); this.toMenu(); };
    $('b-again').onclick = () => {
      if (game.net) { if (game.net.role === 'host') { $('ending').hidden = true; game.againCoop(); } return; }
      $('ending').hidden = true; onStart(game.diffKey);
    };
    $('b-menu').onclick = () => { $('ending').hidden = true; game.quitToMenu(); this.toMenu(); };
    $('note-close').onclick = () => this.closeNote();
    $('b-fullscreen').onclick = () => {
      try { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {}); } catch { /* not allowed here */ }
    };
    $('b-binds-reset').onclick = () => { this.settings.bindings = { ...DEFAULT_BINDINGS }; this.saveApply(); this.buildBinds(); };
    $('slots').addEventListener('click', (e) => { const s = (e.target as HTMLElement).closest('.slot') as HTMLElement | null; if (s) game.useSlot(+s.dataset.i!); });
    $('inv-list').addEventListener('click', (e) => { const s = (e.target as HTMLElement).closest('[data-i]') as HTMLElement | null; if (s) game.useSlot(+s.dataset.i!); });
    this.bindTouch();
  }

  toMenu() { $('menu').hidden = false; $('diff-pick').hidden = true; $('coop').hidden = true; $('main-nav').hidden = false; this.showHud(false); this.refreshContinue(); }
  refreshContinue() {
    const s = readSave(); $('b-continue').hidden = !s;
    if (s) $('cont-info').textContent = `${fmtClock(Math.min(359, Math.floor((s.time / DIFFS[s.diff].hourSeconds) * 60)))} · ${DIFFS[s.diff].label}`;
  }

  showHud(on: boolean) {
    $('hud').hidden = !on;
    if (on) { $('menu').hidden = true; $('ending').hidden = true; $('fx-black').style.transition = ''; $('fx-black').style.opacity = '0'; }
    $('touch').hidden = !(on && this.game?.input.touch);
    for (const id of ['fx-hide', 'fx-fear', 'fx-hurt']) $(id).style.opacity = on ? '' : '0';
    $('fx-hide').className = 'fx';
  }
  showPause(on: boolean) { $('pause').hidden = !on; }

  objective(t: string) { $('objective').textContent = t; }
  toast(t: string, sec = 3) { const el = $('toast'); el.textContent = t; el.style.opacity = '1'; this.toastT = sec; }
  note(title: string, text: string) {
    $('note-title').textContent = title; $('note-text').textContent = text; $('note').hidden = false;
    this.game.input.ignoreUnlock = true; this.game.input.releaseLock();
  }
  /** Four-digit keypad; calls back once all four digits are in. */
  keypad(cb: (code: string) => void) {
    let code = ''; const disp = $('kp-disp'), keys = $('kp-keys');
    const show = () => { disp.textContent = (code + '____').slice(0, 4).split('').join(' '); disp.className = ''; };
    const close = () => { $('keypad').hidden = true; removeEventListener('keydown', kd, true); if (this.game.mode === 'playing') this.game.input.requestLock(); };
    const press = (d: string) => {
      if (d === 'C') { code = ''; show(); return; }
      if (d === 'OK' || code.length >= 4) return;
      code += d; show(); this.game.audio.click();
      if (code.length === 4) {
        const c = code;
        setTimeout(() => { close(); cb(c); }, 250);
      }
    };
    const kd = (e: KeyboardEvent) => {
      if (/^(Digit|Numpad)\d$/.test(e.code)) { e.preventDefault(); e.stopPropagation(); press(e.code.slice(-1)); }
      else if (e.code === 'Backspace') { e.preventDefault(); code = code.slice(0, -1); show(); }
      else if (e.code === 'Escape' || e.code === this.settings.bindings.interact) { e.preventDefault(); e.stopPropagation(); close(); }
    };
    keys.innerHTML = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', 'OK'].map((d) => `<button data-d="${d}">${d}</button>`).join('');
    keys.querySelectorAll<HTMLButtonElement>('button').forEach((b) => (b.onclick = () => press(b.dataset.d!)));
    $('kp-close').onclick = close;
    show(); $('keypad').hidden = false; addEventListener('keydown', kd, true);
    this.game.input.ignoreUnlock = true; this.game.input.releaseLock();
  }
  closeNote() { $('note').hidden = true; if (this.game.mode === 'playing') this.game.input.requestLock(); }
  // ------------------------------------------------------------------ store map
  mapOpen = false; private mapBase: HTMLCanvasElement | null = null; private mapFor: unknown = null;
  toggleMap(force?: boolean) {
    this.mapOpen = force ?? !this.mapOpen; $('map').hidden = !this.mapOpen;
    if (this.mapOpen) this.drawMap();
  }
  /** The store directory: floor plan, departments and landmarks (drawn once per night). */
  private buildMapBase() {
    const g = this.game, L = g.level, E = L.east, S = MAP_S;
    const c = document.createElement('canvas'); c.width = WORLD_W * S; c.height = WORLD_D * S;
    const x = c.getContext('2d')!;
    const under = new Set(['Underground storage', 'Parking garage', '???']);
    const tint: Record<string, string> = { Warehouse: '#3b3a36', 'Staff corridor': '#33393f', 'Security office': '#33393f', 'Electrical room': '#33393f', 'Break room': '#33393f', 'Loading corridor': '#33393f' };
    const secretOpen = g.story?.s?.secretOpen;
    for (let r = 0; r < ROWS; r++) for (let col = 0; col < COLS; col++) {
      const ch = MAP[r][col]; if (ch === '#') continue;
      const cx = col * CELL + 1, cz = r * CELL + 1, area = areaAt(cx, cz);
      if (area === '???' && !secretOpen) continue;
      if (ch === 'H' && !secretOpen) continue;
      x.fillStyle = under.has(area) ? '#262d29' : tint[area] ?? (cx > 63 ? '#3d3833' : '#46423b');
      x.fillRect(col * CELL * S, r * CELL * S, CELL * S + 0.5, CELL * S + 0.5);
      if (ch === 'p') { x.fillStyle = '#8d877a'; const horiz = MAP[r][col - 1] === 'p' || MAP[r][col + 1] === 'p'; if (horiz) x.fillRect(col * CELL * S, (cz - 0.12) * S, CELL * S, 0.24 * S + 1); else x.fillRect((cx - 0.12) * S, r * CELL * S, 0.24 * S + 1, CELL * S); }
      if (ch === 'D' || ch === 'K' || ch === 'H') { x.fillStyle = ch === 'K' ? '#c0392b' : '#b08850'; x.beginPath(); x.arc(cx * S, cz * S, 0.55 * S, 0, 7); x.fill(); }
      if (ch === 'G') { x.fillStyle = '#7fb6d8'; x.fillRect(col * CELL * S, (r * CELL + 0.2) * S, CELL * S, 0.3 * S); }
    }
    // downstairs: dashed outline
    x.setLineDash([5, 4]); x.strokeStyle = '#6f8f7a'; x.lineWidth = 1.5; x.strokeRect(64 * S, 32 * S, 30 * S, 14 * S); x.setLineDash([]);
    x.textAlign = 'center'; x.textBaseline = 'middle';
    for (const a of AREAS) {
      if (a.name === '???' && !secretOpen) continue;
      const mx = (a.x0 + a.x1) / 2, mz = (a.z0 + a.z1) / 2;
      x.font = `600 ${a.x1 - a.x0 < 10 ? 10 : 12}px Inter, system-ui, sans-serif`; x.fillStyle = 'rgba(240,232,214,.78)';
      const words = a.name.split(' '); const lines = a.x1 - a.x0 < 10 && words.length > 1 ? words : [a.name];
      lines.forEach((t, i) => x.fillText(t, mx * S, (mz + (i - (lines.length - 1) / 2) * 1.6) * S));
    }
    x.font = '600 10px Inter, system-ui, sans-serif'; x.fillStyle = '#8fb39a'; x.fillText('(downstairs)', 87 * S, 33.4 * S);
    // landmarks
    const poi = (v: { x: number; z: number }, t: string, colr: string) => {
      x.fillStyle = colr; x.beginPath(); x.arc(v.x * S, v.z * S, 3.2, 0, 7); x.fill();
      x.font = '700 9.5px Inter, system-ui, sans-serif'; x.fillStyle = colr; x.fillText(t, v.x * S, v.z * S - 8);
    };
    poi(L.exitDoor, 'EMERGENCY EXIT', '#3ddc84'); poi(L.fuseBox, 'FUSE PANEL / BREAKER', '#f1c40f');
    poi(E.safe, 'SAFE', '#e0a050'); poi(E.generator, 'GENERATOR', '#e0a050'); poi(E.car, 'CAR', '#e0a050'); poi(E.vcr, 'VCR', '#e0a050');
    poi(E.stairsDown, 'STAIRS ▼', '#9ab'); poi(E.stairsUp, 'STAIRS ▲', '#9ab');
    for (const t of E.timeClocks) poi(t, 'SAVE', '#7fd4ff');
    poi({ x: 7.5, z: 46.4 }, 'MAIN ENTRANCE (locked)', '#7fb6d8');
    this.mapBase = c; this.mapFor = L;
  }
  private drawMap() {
    const g = this.game; if (!g.level) return;
    if (!this.mapBase || this.mapFor !== g.level || this.mapSecret !== !!g.story?.s?.secretOpen) { this.mapSecret = !!g.story?.s?.secretOpen; this.buildMapBase(); }
    const cv = $('map-c') as HTMLCanvasElement, S = MAP_S;
    if (cv.width !== this.mapBase!.width) { cv.width = this.mapBase!.width; cv.height = this.mapBase!.height; }
    const x = cv.getContext('2d')!; x.clearRect(0, 0, cv.width, cv.height); x.drawImage(this.mapBase!, 0, 0);
    // the staff keycard: the department it is lying in, until someone picks it up
    const ka = g.keycardArea(), A = ka && AREAS.find((a) => a.name === ka);
    if (A) {
      const t = performance.now() / 400;
      x.save(); x.setLineDash([7, 5]); x.lineDashOffset = -t * 4; x.lineWidth = 3; x.strokeStyle = 'rgba(241,196,15,.9)';
      x.fillStyle = `rgba(241,196,15,${0.08 + Math.max(0, Math.sin(t)) * 0.08})`;
      x.fillRect(A.x0 * S, A.z0 * S, (A.x1 - A.x0) * S, (A.z1 - A.z0) * S); x.strokeRect(A.x0 * S, A.z0 * S, (A.x1 - A.x0) * S, (A.z1 - A.z0) * S);
      x.restore();
      x.font = '700 12px Inter, system-ui, sans-serif'; x.textAlign = 'center'; x.fillStyle = '#f1c40f';
      x.fillText('KEYCARD — somewhere in here', (A.x0 + A.x1) / 2 * S, A.z1 * S - 8);
    }
    // teammates
    const coop = g.coop;
    if (coop) for (const [id, pl] of coop.poses) {
      if (id === g.net?.myId) continue;
      x.fillStyle = pl.al ? '#7fd4ff' : '#777'; x.beginPath(); x.arc(pl.p[0] * S, pl.p[2] * S, 4, 0, 7); x.fill();
      x.font = '700 10px Inter, system-ui, sans-serif'; x.textAlign = 'center'; x.fillText(pl.name + (pl.al ? '' : ' †'), pl.p[0] * S, pl.p[2] * S + 12);
    }
    // you
    const p = g.player, px = p.pos.x * S, pz = p.pos.z * S, fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
    const pulse = 7 + Math.sin(performance.now() / 180) * 2;
    x.strokeStyle = 'rgba(241,196,15,.5)'; x.lineWidth = 2; x.beginPath(); x.arc(px, pz, pulse + 4, 0, 7); x.stroke();
    x.fillStyle = '#f1c40f'; x.beginPath();
    x.moveTo(px + fx * 10, pz + fz * 10); x.lineTo(px - fx * 5 + fz * 6, pz - fz * 5 - fx * 6); x.lineTo(px - fx * 5 - fz * 6, pz - fz * 5 + fx * 6); x.closePath(); x.fill();
    $('map-where').textContent = `You are in: ${g.area}`;
  }
  private mapSecret = false;

  toggleInventory() { this.invOpen = !this.invOpen; $('inventory').hidden = !this.invOpen; this.lastInvKey = ''; }

  updateHud(g: Game, fear: number) {
    const p = g.player;
    $('clock').textContent = fmtClock(Math.min(360, Math.floor(g.hour * 60)));
    $('area').textContent = g.area;
    $('bar-stam').style.width = `${p.stamina * 100}%`;
    $('bar-stam').style.background = p.exhausted ? '#ff6b5b' : '';
    $('bar-batt').style.width = `${p.battery}%`;
    const hp = $('health'); hp.textContent = p.health >= 100 ? 'Healthy' : p.health > 50 ? 'Bruised' : p.health > 0 ? 'Badly injured — limping' : 'Dead';
    hp.classList.toggle('hurt', p.health < 100);
    // slots
    const key = p.inv.join(',') + p.selected + '|' + p.ammo.taser + ',' + p.ammo.flare + ',' + p.ammo.stun;
    if (key !== this.lastInvKey) {
      this.lastInvKey = key;
      const ammo = (k: ItemKind) => k === 'taser' ? ` · ${p.ammo.taser}` : k === 'flaregun' ? ` · ${p.ammo.flare}` : k === 'stungun' ? ` · ${p.ammo.stun}` : '';
      $('slots').innerHTML = p.inv.map((k, i) => `<div class="slot${i === p.selected ? ' sel' : ''}" data-i="${i}"><em>${i + 1}</em>${k ? ICON[k] + ITEM_NAMES[k] + ammo(k) : ''}</div>`).join('');
      $('inv-list').innerHTML = p.inv.map((k, i) => k ? `<div data-i="${i}">${ICON[k]}<span><b>${i + 1} · ${ITEM_NAMES[k]}${ammo(k)}</b><br>${DESC[k]}</span></div>` : '').join('') || '<p class="dim">Empty. Look on tables, shelves and counters.</p>';
    }
    // prompt
    const f = g.focus, pr = $('prompt');
    const keyName = (this.settings.bindings.interact || 'KeyE').replace(/^Key|^Digit/, '');
    const gun = g.gunInHand();
    const shots = gun === 'stungun' ? p.ammo.stun : gun === 'taser' ? p.ammo.taser : p.ammo.flare;
    const label = f ? f.label : gun && !p.hidden ? `Fire the ${ITEM_NAMES[gun].toLowerCase()} (${shots} left)` : '';
    pr.innerHTML = label ? `<kbd>${g.input.touch ? 'Use' : keyName}</kbd>` : ''; if (label) pr.append(label);
    pr.classList.toggle('no', f ? !f.ok : !!gun && shots <= 0);
    $('crosshair').classList.toggle('on', !!f);
    $('crosshair').classList.toggle('gun', !f && !!gun);
    if (this.mapOpen) this.drawMap();
    // toast
    if (this.toastT > 0) { this.toastT -= 1 / 60; if (this.toastT <= 0) $('toast').style.opacity = '0'; }
    // effects
    $('fx-fear').style.opacity = String(0.45 + fear * 0.5);
    $('fx-hurt').style.opacity = g.spectating ? '0' : String(Math.max(p.hurtFlash, p.health < 50 && p.health > 0 ? 0.25 + Math.sin(g.time * 3) * 0.1 : 0));
    $('fx-hide').className = 'fx' + (p.hidden && p.hideT > 0.6 ? ' ' + p.hidden.kind : '');
    document.querySelector('#tbtns [data-a=flashlight]')?.classList.toggle('on', p.flashlightOn);
  }

  ending(kind: EndKind, s: { difficulty: string; clock: string; spotted: number; hides: number; items: number; notes: number; hardcore: boolean }) {
    const el = $('ending'); el.classList.toggle('dead', kind === 'dead' || kind === 'bad'); el.classList.toggle('died', kind === 'dead');
    const T = {
      survive: ['ENDING A — SURVIVED', '6:00 AM', 'The fluorescent lights stutter on, one aisle at a time. Somewhere in the warehouse, something very tall folds itself back into the dark. The day crew finds you sitting by the tills, not speaking.'],
      escape: ['ENDING B — ESCAPED', 'You got out', 'The maglock clunks open and you fall into the cold air of the car park. Behind the glass, the store is perfectly still. Then, at the far end of the kitchens, a pale shape steps into view and watches you leave.'],
      drive: ['ENDING C — DRIVEN OUT', 'Headlights', 'The gate shudders up and you floor it up the ramp, into a grey dawn that has not quite started. In the mirror the parking garage shrinks to a square of light. Nothing follows. You don\'t look again until the city.'],
      bad: ['BAD ENDING — PASSENGER', 'Not alone', 'You make it up the ramp and onto the empty road. At the first red light the rear-view mirror is full of a long, pale face, folded up on the back seat, smiling at you. It has been there since the garage.'],
      secret: ['SECRET ENDING — THE NEW SHIFT', 'Welcome back', 'You sit. The static on the little television resolves into a picture: the showroom, at night, from a camera high in the ceiling. Someone small is walking in through the glass doors with a flashlight. You know exactly what is going to happen to them. Your shift starts now.'],
      dead: [s.hardcore ? 'HARDCORE — PERMADEATH' : 'YOU DID NOT MAKE IT', 'Found', 'The night crew roster will list you as "did not clock out".'],
    }[kind];
    $('end-kicker').textContent = T[0]; $('end-title').textContent = T[1]; $('end-text').textContent = T[2];
    $('end-title').dataset.text = T[1];
    const stat = (v: string | number, l: string, i: string) => `<div><svg viewBox="0 0 24 24" aria-hidden="true">${STAT_ICON[i]}</svg><b>${v}</b><span>${l}</span></div>`;
    $('end-stats').innerHTML = stat(s.clock, 'time reached', 'clock') + stat(s.spotted, 'times spotted', 'eye') + stat(s.hides, 'times hidden', 'hide') + stat(s.items, 'items found', 'box') + stat(s.notes, 'notes read', 'note') + stat(s.difficulty, 'difficulty', 'skull');
    const net = this.game.net, again = $('b-again') as HTMLButtonElement;
    again.textContent = net ? (net.role === 'host' ? 'Play again together' : 'Waiting for the host to start again…') : kind === 'dead' && s.hardcore ? 'New hardcore night' : 'Play again';
    again.disabled = !!net && net.role !== 'host';
    $('b-menu').textContent = net ? 'Leave the group' : 'Main menu';
    const load = $('b-load');
    load.hidden = !(kind === 'dead' && !s.hardcore && (net ? net.role === 'host' && !!this.game.coopCP : !!readSave()));
    load.innerHTML = '<i class="play" aria-hidden="true"></i>' + (net ? 'Load last checkpoint (together)' : 'Load last autosave');
    $('fx-black').style.opacity = kind === 'dead' ? '0' : '0.6';
    setTimeout(() => { el.hidden = false; $('hud').hidden = true; }, kind === 'dead' ? 600 : 300);
  }

  // ---------- settings ----------
  buildSettings() {
    const s = this.settings;
    const sl = (key: keyof Settings, label: string, min: number, max: number, step: number) =>
      `<label class="set"><span>${label}</span><input type="range" id="set-${key}" min="${min}" max="${max}" step="${step}" value="${s[key]}"></label>`;
    $('set-left').innerHTML = '<h3>Display</h3>' +
      `<label class="set"><span>Graphics quality</span><select id="set-quality"><option value="0">Low (phones)</option><option value="1">Medium</option><option value="2">High</option></select></label>` +
      `<label class="set"><span>Analog VHS filter</span><input type="checkbox" id="set-vhs" ${s.vhs ? 'checked' : ''}></label>` +
      `<label class="set"><span>Low-res pixels (faster)</span><input type="checkbox" id="set-retro" ${s.retro ? 'checked' : ''}></label>` +
      sl('brightness', 'Brightness', 0, 1, 0.05) + sl('fov', 'Field of view', 55, 100, 1) +
      '<h3 style="margin-top:14px">Look</h3>' + sl('sens', 'Mouse / camera sensitivity', 0.2, 3, 0.05) + sl('touchSens', 'Touch sensitivity', 0.2, 3, 0.05) +
      `<label class="set"><span>Invert vertical look</span><input type="checkbox" id="set-invertY" ${s.invertY ? 'checked' : ''}></label>` +
      '<h3 style="margin-top:14px">Audio</h3>' + sl('master', 'Master volume', 0, 1, 0.05) + sl('sfx', 'Sound effects', 0, 1, 0.05) + sl('amb', 'Ambience / music', 0, 1, 0.05) +
      '<p class="dim">Graphics quality applies from the next night you start.</p>';
    ($('set-quality') as HTMLSelectElement).value = String(s.quality);
    $('set-left').querySelectorAll('input,select').forEach((el) => el.addEventListener('input', () => {
      const e = el as HTMLInputElement, k = e.id.slice(4) as keyof Settings;
      (s as any)[k] = e.type === 'checkbox' ? e.checked : k === 'quality' ? (+e.value as 0 | 1 | 2) : +e.value;
      this.saveApply();
    }));
    this.buildBinds();
  }
  private buildBinds() {
    const s = this.settings;
    $('binds').innerHTML = (Object.keys(ACTION_LABELS) as Action[]).filter((a) => a !== 'pause')
      .map((a) => `<div class="set"><span>${ACTION_LABELS[a]}</span><button data-bind="${a}">${s.bindings[a].replace(/^Key|^Digit/, '')}</button></div>`).join('');
    $('binds').querySelectorAll<HTMLButtonElement>('[data-bind]').forEach((b) => (b.onclick = () => {
      b.textContent = 'Press a key…'; b.classList.add('wait');
      const h = (e: KeyboardEvent) => {
        e.preventDefault(); removeEventListener('keydown', h, true);
        if (e.code !== 'Escape') s.bindings[b.dataset.bind as Action] = e.code;
        this.saveApply(); this.buildBinds();
      };
      addEventListener('keydown', h, true);
    }));
  }
  private saveApply() { saveSettings(this.settings); this.game.applySettings(); }

  // ---------- touch controls ----------
  private bindTouch() {
    const g = () => this.game;
    const joy = $('joy'), knob = $('joy-knob');
    let joyId: number | null = null, cx = 0, cy = 0;
    joy.addEventListener('touchstart', (e) => { const t = e.changedTouches[0]; joyId = t.identifier; const r = joy.getBoundingClientRect(); cx = r.left + r.width / 2; cy = r.top + r.height / 2; e.preventDefault(); }, { passive: false });
    const lookTouches = new Map<number, { x: number; y: number }>();
    addEventListener('touchmove', (e) => {
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === joyId) {
          let dx = (t.clientX - cx) / 55, dy = (t.clientY - cy) / 55; const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; }
          g().input.joyX = dx; g().input.joyY = -dy; knob.style.transform = `translate(${dx * 40}px, ${dy * 40}px)`;
        } else if (lookTouches.has(t.identifier)) {
          const p = lookTouches.get(t.identifier)!; const k = 2.2 * this.settings.touchSens;
          g().input.lookX += (t.clientX - p.x) * k; g().input.lookY += (t.clientY - p.y) * k; p.x = t.clientX; p.y = t.clientY;
        }
      }
    }, { passive: true });
    const end = (e: TouchEvent) => {
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === joyId) { joyId = null; g().input.joyX = g().input.joyY = 0; knob.style.transform = ''; }
        lookTouches.delete(t.identifier);
      }
    };
    addEventListener('touchend', end); addEventListener('touchcancel', end);
    $('c').addEventListener('touchstart', (e) => {
      for (const t of Array.from(e.changedTouches)) if (t.clientX > innerWidth * 0.35) lookTouches.set(t.identifier, { x: t.clientX, y: t.clientY });
    }, { passive: true });
    document.querySelectorAll<HTMLButtonElement>('#tbtns button').forEach((b) => {
      const a = b.dataset.a as Action;
      b.addEventListener('touchstart', (e) => { e.preventDefault(); if (a === 'sprint') { g().input.touchSprint = true; b.classList.add('on'); } else g().input.tap(a); }, { passive: false });
      b.addEventListener('touchend', (e) => { e.preventDefault(); if (a === 'sprint') { g().input.touchSprint = false; b.classList.remove('on'); } }, { passive: false });
      b.addEventListener('click', () => { if (a !== 'sprint') g().input.tap(a); });
    });
    $('t-pause').addEventListener('click', () => g().pause());
    $('t-map').addEventListener('click', () => g().input.tap('map'));
  }
}

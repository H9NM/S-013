import { Game } from './core/Game';
import { UI } from './ui/UI';
import { loadSettings } from './core/Settings';
import { readSave } from './systems/Save';
import type { Difficulty } from './core/Types';
import { setupLobby } from './net/Lobby';

const TIPS = [
  'A flashlight can be seen from much farther away than you can see with it.',
  'Running, doors and dropped items are loud. Crouching is quiet.',
  'It remembers the hiding places it has seen you use.',
  'Throw something (G) to send it the wrong way.',
  'The mannequins only move when you are not watching. Keep your light on them.',
  'If the Night Employee sees you, everything else hears about it.',
  'Downstairs, the dark is thicker. Keep the light on it.',
  'The safe code is split in two. Both halves are somewhere in the store.',
  'Starting the generator or throwing the breaker is very loud. Be ready to run.',
  'The emergency exit has no key. Keycard → spare fuse in the electrical room panel → main breaker, and it opens.',
  'The spare fuse, half of the safe code and one tape are always out in the new east wing. Go through the cafeteria kitchen.',
  'Punch a staff time clock to save your night.',
  'In co-op, the creatures go after whoever is closest.',
  'Co-op saves checkpoints while everyone is alive. If you all die, the host can load the last one for the group.',
  'Can\'t find the keycard? Press M: the map marks the department it is lying in.',
  'A stun gun has two shots. Take it in hand with its number, fire with Use.',
  'Lost? Press M (or tap Map) for the store map.',
  'A flare that misses still helps: it burns, and they go to look at it.',
  'The taser is short-range. Let it come closer than feels comfortable.',
  'Read both halves of the safe code, then find the safe in the manager\'s office.',
];
const settings = loadSettings();
const ui = new UI(settings);
const canvas = document.getElementById('c') as HTMLCanvasElement;
let game: Game;
try {
  game = new Game(canvas, ui, settings);
} catch (e) {
  document.getElementById('menu')!.innerHTML = '<div class="menu-wrap"><h1>WebGL is not available</h1><p class="tag">This game needs a browser with WebGL enabled (current Chrome, Edge, Firefox or Safari).</p></div>';
  throw e;
}
game.input.onLockFail = () => ui.toast('Mouse capture is blocked in this view: hold a mouse button and drag to look.', 6);
game.input.touch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
addEventListener('pointerdown', () => game.audio.init(), { once: true });

// Fullscreen: works in a normal browser tab; inside an embedding app it may be refused.
const fsBtn = document.getElementById('b-fs')!, fsHint = document.getElementById('fs-hint')!;
const standalone = matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches || (navigator as any).standalone === true;
if (standalone) fsBtn.hidden = true;
fsBtn.addEventListener('click', async () => {
  const el = document.documentElement as any, d = document as any;
  try {
    if (document.fullscreenElement || d.webkitFullscreenElement) { await (document.exitFullscreen?.() ?? d.webkitExitFullscreen?.()); return; }
    if (el.requestFullscreen) await el.requestFullscreen(); else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen(); else throw new Error('no api');
    fsHint.hidden = true;
  } catch {
    fsHint.textContent = 'Fullscreen is blocked in this view. For a true full-screen game, open the game\'s own web address in Safari, tap Share, then "Add to Home Screen" and launch it from there.';
    fsHint.hidden = false; setTimeout(() => (fsHint.hidden = true), 9000);
  }
});

const launch = (run: () => void) => {
  const loading = document.getElementById('loading')!;
  document.getElementById('tip')!.textContent = TIPS[(Math.random() * TIPS.length) | 0];
  loading.hidden = false;
  document.getElementById('menu')!.hidden = true;
  game.audio.init(); // must start from this click
  setTimeout(() => { run(); loading.hidden = true; }, 30);
};
ui.bind(game,
  (d) => launch(() => game.start(d as Difficulty)),
  () => { const s = readSave(); if (s) launch(() => game.start(s.diff, s)); });
setupLobby(game, launch);

// fonts are drawn into in-world textures (graffiti), so wait for them before building the store
const fontsReady = Promise.all(['400 40px "Permanent Marker"', '400 40px "Rubik Dirt"'].map((f) => document.fonts.load(f).catch(() => null)));
Promise.race([fontsReady, new Promise((r) => setTimeout(r, 2500))]).then(() => game.showMenuScene());

// VCR on-screen display: tape counter runs with the night; "REC" while something is close
{
  const osd = document.getElementById('osd')!, mode = document.getElementById('osd-mode')!, tc = document.getElementById('osd-tc')!;
  const t0 = performance.now();
  setInterval(() => {
    const g = (window as any).__game;
    const playing = g && (g.mode === 'playing' || g.mode === 'dying' || g.mode === 'paused');
    const sec = Math.floor(playing ? g.time : (performance.now() - t0) / 1000);
    tc.textContent = `SP ${Math.floor(sec / 3600)}:${String(Math.floor(sec / 60) % 60).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
    const near = playing && g.analog && g.analog.interference > 0.12;
    const label = g?.mode === 'paused' ? 'PAUSE ❚❚' : near ? '● REC' : 'PLAY ▶';
    if (mode.textContent !== label) mode.textContent = label;
    osd.classList.toggle('rec', !!near && g.mode !== 'paused');
    osd.classList.toggle('menu', !playing);
  }, 250);
}

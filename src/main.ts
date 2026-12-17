import { Game } from './core/Game';
import { UI } from './ui/UI';
import { loadSettings } from './core/Settings';
import type { Difficulty } from './core/Types';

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

ui.bind(game, (d) => {
  const loading = document.getElementById('loading')!;
  loading.hidden = false;
  document.getElementById('menu')!.hidden = true;
  game.audio.init(); // must start from this click
  setTimeout(() => {
    game.start(d as Difficulty);
    loading.hidden = true;
  }, 30);
});

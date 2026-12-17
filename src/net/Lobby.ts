import { Net } from './Net';
import type { Game } from '../core/Game';
import type { Difficulty } from '../core/Types';

const $ = (id: string) => document.getElementById(id)!;

/** Menu screen for hosting or joining a co-op night. */
export function setupLobby(game: Game, launch: (run: () => void) => void) {
  let net: Net | null = null;
  const nameIn = $('mp-name') as HTMLInputElement, codeIn = $('mp-code') as HTMLInputElement;
  nameIn.value = localStorage.getItem('s013.name') || '';
  const status = (t: string, err = false) => { $('mp-status').textContent = t; $('mp-status').classList.toggle('err', err); };
  const name = () => { const n = nameIn.value.trim() || 'Player'; localStorage.setItem('s013.name', n); return n; };
  const reset = () => {
    net?.close(); net = null;
    $('mp-choose').hidden = false; $('mp-lobby').hidden = true; nameIn.disabled = false; status('');
  };
  const list = () => {
    $('mp-players').innerHTML = (net?.players ?? []).map((p, i) => `<li>${esc(p.name)}${i === 0 ? ' <span class="dim">(host)</span>' : ''}${p.id === net!.myId ? ' <span class="dim">— you</span>' : ''}</li>`).join('');
    if (net?.role === 'host') ($('mp-start') as HTMLButtonElement).disabled = false;
  };

  $('b-coop').onclick = () => { $('main-nav').hidden = true; $('coop').hidden = false; reset(); };
  $('mp-back').onclick = () => { reset(); $('coop').hidden = true; $('main-nav').hidden = false; };

  $('mp-host').onclick = async () => {
    const diff = ($('mp-diff') as HTMLSelectElement).value as Difficulty;
    status('Opening a night…');
    net = new Net('host', name());
    net.onPlayers = list;
    try {
      const code = await net.host();
      $('mp-choose').hidden = true; $('mp-lobby').hidden = false; nameIn.disabled = true;
      $('mp-codeshow').textContent = code; $('mp-start').hidden = false; $('mp-wait').hidden = true;
      status('Send the code to your friends. Start when everyone is in (you can also start alone).');
      list();
      $('mp-start').onclick = () => {
        const n = net!; net = null; $('coop').hidden = true; $('main-nav').hidden = false;
        launch(() => game.startHost(n, diff));
      };
    } catch (e: any) { status(e.message, true); net = null; }
  };
  $('mp-copy').onclick = () => { navigator.clipboard?.writeText($('mp-codeshow').textContent || '').then(() => status('Code copied.'), () => {}); };

  const join = async () => {
    const code = codeIn.value.trim();
    if (code.length < 5) { status('The code has 5 letters.', true); return; }
    status('Connecting…');
    net = new Net('client', name());
    net.onPlayers = list;
    const n = net;
    n.onMsg = (_from, m) => {
      if (m.t !== 'start') return;
      net = null; $('coop').hidden = true; $('main-nav').hidden = false;
      if (m.players) n.players = m.players;
      launch(() => game.startClient(n, m));
    };
    n.onClose = (why) => { if (net === n) { reset(); status(why, true); } };
    try {
      await n.join(code);
      $('mp-choose').hidden = true; $('mp-lobby').hidden = false; nameIn.disabled = true;
      $('mp-codeshow').textContent = n.code; $('mp-start').hidden = true; $('mp-wait').hidden = false;
      status(''); list();
    } catch (e: any) { if (net === n) { net = null; status(e.message, true); } }
  };
  $('mp-join').onclick = join;
  codeIn.onkeydown = (e) => { if (e.key === 'Enter') join(); };
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

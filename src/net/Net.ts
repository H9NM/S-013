import Peer, { type DataConnection, type PeerOptions } from 'peerjs';

/**
 * Peer-to-peer link for co-op: one player hosts (their browser runs the night), up to five
 * others join with a 5-letter code. Only a public matchmaking server is used to introduce the
 * browsers; after that, game data goes directly between them (WebRTC).
 */
export type Msg = { t: string; [k: string]: any };
export const MAX_PLAYERS = 6;
const PREFIX = 's013-night-';
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function peerOptions(): PeerOptions {
  // ?peer=host:port lets the game use a self-hosted matchmaking server (also used by tests)
  const q = new URLSearchParams(location.search).get('peer');
  const o: PeerOptions = { debug: 0, config: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:global.stun.twilio.com:3478' }] } };
  if (q) { const [host, port] = q.split(':'); Object.assign(o, { host, port: +(port || 9000), path: '/', secure: location.protocol === 'https:' && host !== 'localhost' }); }
  return o;
}

export interface NetPlayer { id: string; name: string; }

export class Net {
  role: 'host' | 'client';
  peer!: Peer;
  code = '';
  myId = '';
  name: string;
  /** Host: one connection per guest. Client: just the host. */
  conns = new Map<string, DataConnection>();
  players: NetPlayer[] = [];
  onMsg: (from: string, m: Msg) => void = () => {};
  onPlayers: (p: NetPlayer[]) => void = () => {};
  onClose: (why: string) => void = () => {};
  /** Host: whether new guests may still join. */
  open = true;
  private closed = false;

  constructor(role: 'host' | 'client', name: string) { this.role = role; this.name = name.slice(0, 16) || 'Player'; }

  /** Host: claim a free code and wait for guests. */
  host(): Promise<string> {
    return new Promise((resolve, reject) => {
      let tries = 0;
      const attempt = () => {
        const code = Array.from({ length: 5 }, () => ALPHA[(Math.random() * ALPHA.length) | 0]).join('');
        const peer = new Peer(PREFIX + code, peerOptions());
        peer.on('open', (id) => {
          this.peer = peer; this.code = code; this.myId = id;
          this.players = [{ id, name: this.name }]; this.onPlayers(this.players);
          peer.on('connection', (c) => this.accept(c));
          peer.on('disconnected', () => { if (!this.closed) peer.reconnect(); });
          resolve(code);
        });
        peer.on('error', (e: any) => {
          if (e.type === 'unavailable-id' && tries++ < 4) { peer.destroy(); attempt(); return; }
          if (!this.peer) reject(new Error(errText(e)));
        });
      };
      attempt();
    });
  }

  private accept(c: DataConnection) {
    c.on('open', () => {
      if (!this.open || this.players.length >= MAX_PLAYERS) { c.send({ t: 'deny', why: this.open ? 'The night is full (6 players).' : 'That night has already started.' }); setTimeout(() => c.close(), 300); return; }
      this.conns.set(c.peer, c);
    });
    c.on('data', (d) => {
      const m = d as Msg;
      if (m.t === 'hello') {
        this.players.push({ id: c.peer, name: String(m.name || 'Player').slice(0, 16) });
        this.broadcast({ t: 'players', players: this.players }); this.onPlayers(this.players);
        return;
      }
      this.onMsg(c.peer, m);
    });
    const gone = () => {
      if (!this.conns.has(c.peer)) return;
      this.conns.delete(c.peer); this.players = this.players.filter((p) => p.id !== c.peer);
      this.broadcast({ t: 'players', players: this.players }); this.onPlayers(this.players);
      this.onMsg(c.peer, { t: 'left' });
    };
    c.on('close', gone); c.on('error', gone);
  }

  /** Client: connect to a host by code. */
  join(code: string): Promise<void> {
    code = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    return new Promise((resolve, reject) => {
      const peer = new Peer(peerOptions());
      const fail = (why: string) => { if (!this.closed) { this.closed = true; peer.destroy(); reject(new Error(why)); } };
      const timer = setTimeout(() => fail('No answer from that code. Check it, and that the host is still in the lobby.'), 15000);
      peer.on('error', (e: any) => { clearTimeout(timer); fail(e.type === 'peer-unavailable' ? 'No night found with that code.' : errText(e)); });
      peer.on('open', (id) => {
        this.peer = peer; this.myId = id; this.code = code;
        const c = peer.connect(PREFIX + code, { reliable: true, serialization: 'json' });
        c.on('open', () => { clearTimeout(timer); this.conns.set('host', c); c.send({ t: 'hello', name: this.name }); resolve(); });
        c.on('data', (d) => {
          const m = d as Msg;
          if (m.t === 'deny') { clearTimeout(timer); fail(m.why); return; }
          if (m.t === 'players') { this.players = m.players; this.onPlayers(this.players); return; }
          this.onMsg('host', m);
        });
        c.on('close', () => { if (!this.closed) { this.closed = true; this.onClose('The host left the night.'); } });
      });
    });
  }

  send(m: Msg) { const c = this.conns.get('host'); if (c?.open) c.send(m); }
  sendTo(id: string, m: Msg) { const c = this.conns.get(id); if (c?.open) c.send(m); }
  broadcast(m: Msg) { for (const c of this.conns.values()) if (c.open) c.send(m); }
  nameOf(id: string) { return this.players.find((p) => p.id === id)?.name ?? 'Player'; }

  close() {
    if (this.closed) return; this.closed = true;
    for (const c of this.conns.values()) try { c.close(); } catch { /* ignore */ }
    this.conns.clear(); try { this.peer?.destroy(); } catch { /* ignore */ }
  }
}

function errText(e: any) {
  switch (e?.type) {
    case 'browser-incompatible': return 'This browser does not support peer-to-peer connections (WebRTC).';
    case 'network': case 'server-error': case 'socket-error': case 'socket-closed': return 'Could not reach the matchmaking server. Check your connection and try again.';
    default: return 'Connection failed (' + (e?.type || e?.message || 'unknown') + ').';
  }
}

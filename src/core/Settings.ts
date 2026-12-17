import { DEFAULT_BINDINGS, Action } from './Input';

export interface Settings {
  sens: number; touchSens: number; invertY: boolean; fov: number;
  master: number; sfx: number; amb: number;
  brightness: number; quality: 0 | 1 | 2; retro: boolean; vhs: boolean; v?: number;
  bindings: Record<Action, string>;
}

const KEY = 's013.settings.v1';
const defaults = (): Settings => ({
  sens: 1, touchSens: 1, invertY: false, fov: 72, master: 0.8, sfx: 1, amb: 0.7, brightness: 0.5, retro: false, vhs: true, v: 2,
  quality: matchMedia('(pointer: coarse)').matches ? 0 : 1, bindings: { ...DEFAULT_BINDINGS },
});

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const saved = JSON.parse(raw);
      // v2: realistic rendering + analog filter replaced the old default low-res look
      if (!saved.v) { delete saved.retro; saved.v = 2; }
      const s = { ...defaults(), ...saved }; s.bindings = { ...DEFAULT_BINDINGS, ...s.bindings }; return s; }
  } catch { /* storage unavailable */ }
  return defaults();
}
export function saveSettings(s: Settings) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* ignore */ } }
export function resetSettings(): Settings { return defaults(); }

import type { Layout } from '../logic/game';
export interface Prefs { dark: boolean; sound: boolean; layout?: Layout; teams?: { name: string; color: string; symbol: string }[] }
const KEY = 'top10.prefs';
export function loadPrefs(): Prefs {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return { dark: !!p.dark, sound: p.sound !== false, layout: p.layout === 'board' ? 'board' : 'sequence', teams: Array.isArray(p.teams) ? p.teams : undefined };
  } catch {
    return { dark: false, sound: true };
  }
}
export function savePrefs(p: Prefs) {
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* */ }
}

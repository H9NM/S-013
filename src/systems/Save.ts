import type { Difficulty } from '../core/Types';
import type { ItemKind } from '../world/Entities';
import type { StoryState } from '../core/Story';

/** Autosave snapshot of a night in progress (one slot, stored in this browser). */
export interface SaveData {
  v: 3;
  diff: Difficulty;
  time: number;
  savedAt: number;
  player: { x: number; z: number; yaw: number; health: number; battery: number; inv: (ItemKind | null)[]; selected: number; ammo?: { taser: number; flare: number; stun?: number } };
  items: { k: ItemKind; p: [number, number, number]; taken: boolean }[];
  doors: { open: boolean; locked: boolean }[];
  fuseIn: boolean; power: boolean; notes: number[];
  monster: { x: number; z: number; known: [number, number][]; heat: number[]; runMul: number };
  stats: { hides: number; items: number; spotted: number };
  story: StoryState;
}

const KEY = 's013.save.v3';

export function readSave(): SaveData | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as SaveData;
    return s && s.v === 3 ? s : null;
  } catch { return null; }
}
export function writeSave(s: SaveData) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage unavailable */ } }
export function clearSave() { try { localStorage.removeItem(KEY); } catch { /* ignore */ } }

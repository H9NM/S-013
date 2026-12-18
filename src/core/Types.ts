import * as THREE from 'three';

export type Difficulty = 'normal' | 'hard' | 'nightmare' | 'hardcore';

/** Difficulty changes perception, memory, resources and damage, not just speed. */
export interface DiffParams {
  label: string;
  sight: number;          // base sight range (m)
  hearing: number;        // multiplier on noise radius
  awareRate: number;      // how fast it recognises a visible player
  hideCheck: number;      // base chance to check an unseen hiding spot during a search
  memory: number;         // seconds it keeps chasing after losing sight
  damage: number;         // per hit (health 100)
  speed: number;          // small speed multiplier
  batteries: number; medkits: number;
  drain: number;          // flashlight drain per second (% of battery)
  keyDoorsHour: number;   // from which hour it can open keycard doors
  hourSeconds: number;    // real seconds per in-game hour
  grace: number;          // seconds before it starts hunting
  stunGuns: number;       // stun guns hidden in the store
  /** Hour each extra creature arrives (null: not on this difficulty). */
  customerHour: number | null; employeeHour: number | null; crawlerHour: number;
}

export const DIFFS: Record<Difficulty, DiffParams> = {
  normal:    { label: 'Normal',    sight: 20, hearing: 0.85, awareRate: 0.9, hideCheck: 0.12, memory: 3.0, damage: 50,  speed: 0.95, batteries: 8, medkits: 3, drain: 0.55, keyDoorsHour: 4, hourSeconds: 80, grace: 45, stunGuns: 3, customerHour: 3, employeeHour: null, crawlerHour: 4 },
  hard:      { label: 'Hard',      sight: 24, hearing: 1.0,  awareRate: 1.2, hideCheck: 0.22, memory: 4.5, damage: 50,  speed: 1.0,  batteries: 5, medkits: 2, drain: 0.75, keyDoorsHour: 3, hourSeconds: 90, grace: 30, stunGuns: 2, customerHour: 1, employeeHour: 2, crawlerHour: 4 },
  nightmare: { label: 'Nightmare', sight: 28, hearing: 1.2,  awareRate: 1.6, hideCheck: 0.35, memory: 6.0, damage: 70,  speed: 1.05, batteries: 4, medkits: 1, drain: 0.9,  keyDoorsHour: 1, hourSeconds: 100, grace: 15, stunGuns: 2, customerHour: 1, employeeHour: 2, crawlerHour: 4 },
  hardcore:  { label: 'Hardcore',  sight: 28, hearing: 1.25, awareRate: 1.7, hideCheck: 0.4,  memory: 6.0, damage: 100, speed: 1.05, batteries: 3, medkits: 0, drain: 1.0,  keyDoorsHour: 1, hourSeconds: 100, grace: 15, stunGuns: 1, customerHour: 1, employeeHour: 2, crawlerHour: 4 },
};

export interface NoiseEvent { x: number; z: number; radius: number; kind: string; t: number; fromPlayer: boolean; }

export interface PlayerView {
  pos: THREE.Vector3;   // feet
  eye: THREE.Vector3;
  vel: THREE.Vector3;
  crouch: boolean; prone: boolean; sprinting: boolean;
  flashlightOn: boolean;
  hidden: import('../world/Entities').HideSpot | null;
  hiddenAt: number;
  alive: boolean;
  forward: THREE.Vector3;
}

export type EndKind = 'survive' | 'escape' | 'drive' | 'secret' | 'bad' | 'dead';

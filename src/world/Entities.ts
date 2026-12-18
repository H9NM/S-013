import * as THREE from 'three';
import type { Collider } from './World';

export type HideKind = 'wardrobe' | 'bed' | 'locker' | 'table';
export interface HideSpot {
  id: number;
  kind: HideKind;
  /** Approach point (where the player stands to enter, and where monsters search from). */
  x: number; z: number;
  cam: THREE.Vector3;
  yaw: number;
  /** Doors to animate open/closed when entering. */
  doors: { obj: THREE.Object3D; closed: number; open: number }[];
  occupied: boolean;
}

export type ItemKind = 'battery' | 'keycard' | 'fuse' | 'medkit' | 'fuel' | 'carkeys' | 'tape' | 'stungun' | 'taser' | 'flaregun' | 'cartridges' | 'flares';
/** Guns you keep firing (ammo is kept per player, not in a slot). */
export const GUNS = ['taser', 'flaregun'] as const;
export const AMMO_KINDS: ItemKind[] = ['cartridges', 'flares'];
export const ITEM_NAMES: Record<ItemKind, string> = {
  battery: 'Battery', keycard: 'Staff keycard', fuse: 'Spare fuse', medkit: 'First aid kit', fuel: 'Diesel can', carkeys: "Manager's car keys", tape: 'VHS tape', stungun: 'Stun gun', taser: 'Taser', flaregun: 'Flare gun', cartridges: 'Taser cartridges', flares: 'Flares',
};

export interface WorldItem { id: number; kind: ItemKind; mesh: THREE.Object3D; pos: THREE.Vector3; vel?: THREE.Vector3; taken: boolean; }

export type DoorKind = 'normal' | 'key' | 'exit' | 'secret';
export class Door {
  open = false;
  angle = 0;
  locked: boolean;
  /** Nav cell indices covered by the doorway. */
  cells: number[] = [];
  lastToggle = -99;
  constructor(
    public id: number,
    public kind: DoorKind,
    public pivot: THREE.Object3D,
    public collider: Collider,
    public x: number, public z: number,
    /** Axis the passage runs along. */
    public axis: 'x' | 'z',
    public light?: THREE.Mesh,
  ) { this.locked = kind !== 'normal'; }

  update(dt: number) {
    const target = this.open ? 1.45 : 0;
    this.angle += (target - this.angle) * Math.min(1, dt * 4);
    this.pivot.rotation.y = this.angle;
  }
}

export interface Note { x: number; y: number; z: number; title: string; text: string; }

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { WORLD_W, WORLD_D } from './MapData';

/** Axis-aligned collision box (XZ footprint + height). */
export interface Collider { minX: number; maxX: number; minZ: number; maxZ: number; h: number; enabled: boolean; tag?: string; }

export const NAV_RES = 0.5;
export const NAV_W = Math.round(WORLD_W / NAV_RES);
export const NAV_H = Math.round(WORLD_D / NAV_RES);

/**
 * Static geometry is batched per material (few draw calls), with world-space UVs
 * so textures tile at a consistent scale across all surfaces.
 */
export class World {
  readonly scene: THREE.Scene;
  private batches = new Map<THREE.Material, THREE.BufferGeometry[]>();
  colliders: Collider[] = [];
  private hash = new Map<number, Collider[]>();
  /** Per nav cell: obstacle height (0 = free). Used for pathfinding and 2.5D line of sight. */
  height = new Float32Array(NAV_W * NAV_H);
  /** Per nav cell: index into doors (+1), 0 = none. */
  doorCell = new Int16Array(NAV_W * NAV_H);

  constructor(scene: THREE.Scene) { this.scene = scene; }

  box(mat: THREE.Material, cx: number, cy: number, cz: number, w: number, h: number, d: number, collide = false, losH?: number) {
    const g = new THREE.BoxGeometry(w, h, d);
    g.translate(cx, cy, cz);
    this.push(mat, g);
    if (collide) this.addCollider(cx - w / 2, cx + w / 2, cz - d / 2, cz + d / 2, losH ?? cy + h / 2);
  }

  cyl(mat: THREE.Material, cx: number, cy: number, cz: number, r: number, h: number, seg = 10) {
    const g = new THREE.CylinderGeometry(r, r, h, seg);
    g.translate(cx, cy, cz);
    this.push(mat, g);
  }

  push(mat: THREE.Material, g: THREE.BufferGeometry) {
    const ng = g.index ? g.toNonIndexed() : g;
    worldUV(ng);
    let arr = this.batches.get(mat);
    if (!arr) { arr = []; this.batches.set(mat, arr); }
    arr.push(ng);
  }

  addCollider(minX: number, maxX: number, minZ: number, maxZ: number, h: number, tag?: string, raster = true): Collider {
    const c: Collider = { minX, maxX, minZ, maxZ, h, enabled: true, tag };
    this.colliders.push(c);
    for (let x = Math.floor(minX / 4); x <= Math.floor(maxX / 4); x++)
      for (let z = Math.floor(minZ / 4); z <= Math.floor(maxZ / 4); z++) {
        const k = x * 1000 + z; let l = this.hash.get(k); if (!l) this.hash.set(k, (l = [])); l.push(c);
      }
    if (!raster) return c;
    // rasterise into nav height field
    const x0 = Math.max(0, Math.floor(minX / NAV_RES)), x1 = Math.min(NAV_W - 1, Math.ceil(maxX / NAV_RES) - 1);
    const z0 = Math.max(0, Math.floor(minZ / NAV_RES)), z1 = Math.min(NAV_H - 1, Math.ceil(maxZ / NAV_RES) - 1);
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const i = z * NAV_W + x; if (h > this.height[i]) this.height[i] = h;
    }
    return c;
  }

  near(x: number, z: number, r: number): Collider[] {
    const out = new Set<Collider>();
    for (let gx = Math.floor((x - r) / 4); gx <= Math.floor((x + r) / 4); gx++)
      for (let gz = Math.floor((z - r) / 4); gz <= Math.floor((z + r) / 4); gz++) {
        const l = this.hash.get(gx * 1000 + gz); if (l) for (const c of l) out.add(c);
      }
    return [...out];
  }

  finalize() {
    for (const [mat, geos] of this.batches) {
      // split in chunks to keep frustum culling useful
      const chunks = new Map<string, THREE.BufferGeometry[]>();
      for (const g of geos) {
        g.computeBoundingBox();
        const c = g.boundingBox!.getCenter(new THREE.Vector3());
        const key = `${Math.floor(c.x / 16)}_${Math.floor(c.z / 16)}`;
        let a = chunks.get(key); if (!a) chunks.set(key, (a = [])); a.push(g);
      }
      for (const list of chunks.values()) {
        const merged = mergeGeometries(list, false);
        if (!merged) continue;
        const mesh = new THREE.Mesh(merged, mat);
        mesh.receiveShadow = true; mesh.castShadow = true;
        mesh.matrixAutoUpdate = false; mesh.updateMatrix();
        this.scene.add(mesh);
      }
    }
    this.batches.clear();
  }

  navIndex(x: number, z: number) {
    const cx = Math.floor(x / NAV_RES), cz = Math.floor(z / NAV_RES);
    if (cx < 0 || cz < 0 || cx >= NAV_W || cz >= NAV_H) return -1;
    return cz * NAV_W + cx;
  }
}

function worldUV(g: THREE.BufferGeometry) {
  const p = g.getAttribute('position'), n = g.getAttribute('normal');
  const uv = new Float32Array(p.count * 2);
  const S = 0.5; // one texture tile per 2 m
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    let u: number, v: number;
    if (ay >= ax && ay >= az) { u = p.getX(i); v = p.getZ(i); }
    else if (ax >= az) { u = p.getZ(i); v = p.getY(i); }
    else { u = p.getX(i); v = p.getY(i); }
    uv[i * 2] = u * S; uv[i * 2 + 1] = v * S;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

/** A local frame for building rotated furniture (rotation in quarter turns). */
export class Frame {
  constructor(public w: World, public x: number, public z: number, public rot: number) {}
  p(lx: number, lz: number): [number, number] {
    switch (((this.rot % 4) + 4) % 4) {
      case 0: return [this.x + lx, this.z + lz];
      case 1: return [this.x + lz, this.z - lx];
      case 2: return [this.x - lx, this.z - lz];
      default: return [this.x - lz, this.z + lx];
    }
  }
  dims(w: number, d: number): [number, number] { return this.rot % 2 === 0 ? [w, d] : [d, w]; }
  box(mat: THREE.Material, lx: number, ly: number, lz: number, w: number, h: number, d: number, collide = false, losH?: number) {
    const [x, z] = this.p(lx, lz); const [ww, dd] = this.dims(w, d);
    this.w.box(mat, x, ly, z, ww, h, dd, collide, losH);
  }
  /** Facing direction yaw of local +z. */
  yaw() { return [0, Math.PI / 2, Math.PI, -Math.PI / 2][((this.rot % 4) + 4) % 4]; }
}

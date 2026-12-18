import * as THREE from 'three';
import { World, NAV_RES, NAV_W, NAV_H } from '../world/World';
import type { Door } from '../world/Entities';

const BLOCK = 0.3;

/** Grid navigation (A*, 8-connected) + 2.5D line of sight over the obstacle height field. */
export class Nav {
  private near: Uint8Array;
  constructor(public w: World, public doors: Door[]) {
    // cells next to obstacles cost more, so monsters keep to aisle centres
    this.near = new Uint8Array(NAV_W * NAV_H);
    for (let z = 0; z < NAV_H; z++) for (let x = 0; x < NAV_W; x++) {
      let n = 0;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, zz = z + dz;
        if (xx < 0 || zz < 0 || xx >= NAV_W || zz >= NAV_H || w.height[zz * NAV_W + xx] > BLOCK) n++;
      }
      this.near[z * NAV_W + x] = n;
    }
  }

  doorAt(i: number): Door | null { const d = this.w.doorCell[i]; return d ? this.doors[d - 1] : null; }

  walkable(i: number, canOpen: (d: Door) => boolean): boolean {
    if (i < 0 || this.w.height[i] > BLOCK) return false;
    const d = this.doorAt(i);
    if (d && !d.open && !canOpen(d)) return false;
    return true;
  }

  /** Nearest walkable cell to a point (spiral search). */
  snap(x: number, z: number, canOpen: (d: Door) => boolean): number {
    const cx = Math.floor(x / NAV_RES), cz = Math.floor(z / NAV_RES);
    for (let r = 0; r < 8; r++)
      for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
        const xx = cx + dx, zz = cz + dz;
        if (xx < 0 || zz < 0 || xx >= NAV_W || zz >= NAV_H) continue;
        const i = zz * NAV_W + xx; if (this.walkable(i, canOpen)) return i;
      }
    return -1;
  }

  findPath(fx: number, fz: number, tx: number, tz: number, canOpen: (d: Door) => boolean): THREE.Vector3[] | null {
    const s = this.snap(fx, fz, canOpen), t = this.snap(tx, tz, canOpen);
    if (s < 0 || t < 0) return null;
    if (s === t) return [new THREE.Vector3(tx, 0, tz)];
    const N = NAV_W * NAV_H;
    const g = new Float32Array(N).fill(Infinity);
    const came = new Int32Array(N).fill(-1);
    const closed = new Uint8Array(N);
    const heap = new MinHeap();
    const tX = t % NAV_W, tZ = (t / NAV_W) | 0;
    const hfn = (i: number) => { const dx = Math.abs((i % NAV_W) - tX), dz = Math.abs(((i / NAV_W) | 0) - tZ); return (dx + dz) + (Math.SQRT2 - 2) * Math.min(dx, dz); };
    g[s] = 0; heap.push(s, hfn(s));
    let iter = 0;
    while (heap.size && iter++ < 40000) {
      const cur = heap.pop();
      if (cur === t) break;
      if (closed[cur]) continue; closed[cur] = 1;
      const cx = cur % NAV_W, cz = (cur / NAV_W) | 0;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue;
        const nx = cx + dx, nz = cz + dz;
        if (nx < 0 || nz < 0 || nx >= NAV_W || nz >= NAV_H) continue;
        const ni = nz * NAV_W + nx;
        if (closed[ni] || !this.walkable(ni, canOpen)) continue;
        if (dx && dz && (!this.walkable(cz * NAV_W + nx, canOpen) || !this.walkable(nz * NAV_W + cx, canOpen))) continue;
        const d = this.doorAt(ni);
        const cost = (dx && dz ? Math.SQRT2 : 1) + this.near[ni] * 0.35 + (d && !d.open ? 3 : 0);
        const ng = g[cur] + cost;
        if (ng < g[ni]) { g[ni] = ng; came[ni] = cur; heap.push(ni, ng + hfn(ni)); }
      }
    }
    if (came[t] < 0) return null;
    const cells: number[] = [];
    for (let c = t; c !== s && c >= 0; c = came[c]) cells.push(c);
    cells.reverse();
    const pts = cells.map((c) => new THREE.Vector3(((c % NAV_W) + 0.5) * NAV_RES, 0, (((c / NAV_W) | 0) + 0.5) * NAV_RES));
    pts[pts.length - 1].set(tx, 0, tz);
    return this.smooth(new THREE.Vector3(fx, 0, fz), pts, canOpen);
  }

  /** String-pulling: skip waypoints while a straight walk stays on free, non-hugging cells. */
  private smooth(from: THREE.Vector3, pts: THREE.Vector3[], canOpen: (d: Door) => boolean) {
    const out: THREE.Vector3[] = [];
    let a = from, i = 0;
    while (i < pts.length) {
      let j = i;
      while (j + 1 < pts.length && this.clearWalk(a, pts[j + 1], canOpen)) j++;
      out.push(pts[j]); a = pts[j]; i = j + 1;
    }
    return out;
  }

  clearWalk(a: THREE.Vector3, b: THREE.Vector3, canOpen: (d: Door) => boolean) {
    const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz), n = Math.ceil(L / 0.2);
    for (let k = 1; k <= n; k++) {
      const x = a.x + (dx * k) / n, z = a.z + (dz * k) / n;
      const i = this.w.navIndex(x, z);
      if (!this.walkable(i, canOpen) || this.near[i] > 2) return false;
    }
    return true;
  }

  /** 2.5D line of sight: the ray is blocked where an obstacle is taller than the ray at that point. */
  los(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
    const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz);
    const n = Math.ceil(L / 0.25);
    for (let k = 1; k < n; k++) {
      const t = k / n;
      if (t * L < 0.35 || (1 - t) * L < 0.45) continue;
      const i = this.w.navIndex(ax + dx * t, az + dz * t);
      if (i < 0) return false;
      let h = this.w.height[i];
      const d = this.doorAt(i); if (d && d.angle < 0.5) h = Math.max(h, 2.4);
      if (h > ay + (by - ay) * t) return false;
    }
    return true;
  }

  /** How much walls/doors muffle a sound between two points (1 = clear). */
  occlusion(ax: number, az: number, bx: number, bz: number): number {
    const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz), n = Math.ceil(L / 0.5);
    let f = 1, inWall = false;
    for (let k = 1; k < n; k++) {
      const i = this.w.navIndex(ax + (dx * k) / n, az + (dz * k) / n);
      if (i < 0) continue;
      const d = this.doorAt(i);
      const solid = this.w.height[i] > 4.1 || (!!d && !d.open);
      if (solid && !inWall) f *= d ? 0.6 : 0.45;
      inWall = solid;
    }
    return f;
  }
}

class MinHeap {
  private k: number[] = []; private p: number[] = [];
  get size() { return this.k.length; }
  push(key: number, pri: number) {
    const k = this.k, p = this.p; k.push(key); p.push(pri);
    let i = k.length - 1;
    while (i > 0) { const par = (i - 1) >> 1; if (p[par] <= p[i]) break; [k[par], k[i]] = [k[i], k[par]]; [p[par], p[i]] = [p[i], p[par]]; i = par; }
  }
  pop(): number {
    const k = this.k, p = this.p, top = k[0];
    const lk = k.pop()!, lp = p.pop()!;
    if (k.length) {
      k[0] = lk; p[0] = lp; let i = 0;
      for (;;) {
        const l = i * 2 + 1, r = l + 1; let m = i;
        if (l < k.length && p[l] < p[m]) m = l;
        if (r < k.length && p[r] < p[m]) m = r;
        if (m === i) break;
        [k[m], k[i]] = [k[i], k[m]]; [p[m], p[i]] = [p[i], p[m]]; i = m;
      }
    }
    return top;
  }
}

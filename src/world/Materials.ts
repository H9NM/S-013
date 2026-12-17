import * as THREE from 'three';

// Procedural textures: no external image files needed, still gives surfaces grain and grime.
function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function canvasTex(size: number, draw: (g: CanvasRenderingContext2D, r: () => number) => void, seed = 1, repeat = 1) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  draw(g, rng(seed));
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function noise(g: CanvasRenderingContext2D, r: () => number, n: number, a: number, dark = true) {
  const s = g.canvas.width;
  for (let i = 0; i < n; i++) {
    const v = dark ? 0 : 255;
    g.fillStyle = `rgba(${v},${v},${v},${r() * a})`;
    const w = 1 + r() * 3;
    g.fillRect(r() * s, r() * s, w, w);
  }
}

function stains(g: CanvasRenderingContext2D, r: () => number, n: number, a: number) {
  const s = g.canvas.width;
  for (let i = 0; i < n; i++) {
    const x = r() * s, y = r() * s, rad = 10 + r() * 60;
    const grd = g.createRadialGradient(x, y, 0, x, y, rad);
    grd.addColorStop(0, `rgba(40,30,20,${r() * a})`);
    grd.addColorStop(1, 'rgba(40,30,20,0)');
    g.fillStyle = grd;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
}

const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o);

export function makeMaterials(quality: number) {
  const sz = quality >= 2 ? 1024 : quality >= 1 ? 512 : 256;
  const tiles = canvasTex(sz, (g, r) => {
    g.fillStyle = '#b9b7b0'; g.fillRect(0, 0, sz, sz);
    noise(g, r, 6000, 0.08); stains(g, r, 14, 0.12);
    g.strokeStyle = 'rgba(60,60,60,0.35)'; g.lineWidth = 2;
    for (let i = 0; i <= 4; i++) { const p = (i * sz) / 4; g.beginPath(); g.moveTo(p, 0); g.lineTo(p, sz); g.moveTo(0, p); g.lineTo(sz, p); g.stroke(); }
  }, 2, 1);
  const concrete = canvasTex(sz, (g, r) => {
    g.fillStyle = '#7d7b76'; g.fillRect(0, 0, sz, sz);
    noise(g, r, 9000, 0.12); noise(g, r, 3000, 0.06, false); stains(g, r, 24, 0.22);
    g.strokeStyle = 'rgba(30,30,30,0.25)'; g.beginPath(); g.moveTo(0, sz * 0.5); g.lineTo(sz, sz * 0.5); g.stroke();
  }, 3, 1);
  const wall = canvasTex(sz, (g, r) => {
    g.fillStyle = '#d8d4c9'; g.fillRect(0, 0, sz, sz);
    noise(g, r, 4000, 0.05); stains(g, r, 10, 0.1);
    for (let i = 0; i < 6; i++) { // drips
      const x = r() * sz; const grd = g.createLinearGradient(x, sz * 0.6, x, sz);
      grd.addColorStop(0, 'rgba(50,40,30,0)'); grd.addColorStop(1, `rgba(50,40,30,${0.15 + r() * 0.15})`);
      g.fillStyle = grd; g.fillRect(x, sz * 0.6, 2 + r() * 4, sz * 0.4);
    }
    for (let i = 0; i < 7; i++) { // faint water streaks running down from the ceiling
      const x = r() * sz, wdt = 6 + r() * 24, len = sz * (0.3 + r() * 0.6);
      const grd = g.createLinearGradient(x, 0, x, len); grd.addColorStop(0, `rgba(45,38,28,${0.06 + r() * 0.08})`); grd.addColorStop(1, 'rgba(45,38,28,0)');
      g.fillStyle = grd; g.fillRect(x, 0, wdt, len);
    }
    noise(g, r, 2500, 0.08);
  }, 4, 1);
  const wood = canvasTex(sz, (g, r) => {
    g.fillStyle = '#c49a68'; g.fillRect(0, 0, sz, sz);
    for (let y = 0; y < sz; y += 2) { g.fillStyle = `rgba(90,55,25,${0.05 + 0.08 * Math.abs(Math.sin(y * 0.09 + r() * 0.4))})`; g.fillRect(0, y, sz, 1); }
    noise(g, r, 1500, 0.06);
  }, 5, 1);
  const fabric = canvasTex(256, (g, r) => {
    g.fillStyle = '#888'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 256; i += 2) { g.fillStyle = `rgba(0,0,0,${0.06 + r() * 0.05})`; g.fillRect(i, 0, 1, 256); g.fillRect(0, i, 256, 1); }
  }, 6, 2);
  const cardboard = canvasTex(256, (g, r) => {
    g.fillStyle = '#a57c4c'; g.fillRect(0, 0, 256, 256); noise(g, r, 2000, 0.08);
    g.fillStyle = 'rgba(70,45,20,0.5)'; g.fillRect(0, 118, 256, 20);
    g.fillStyle = 'rgba(20,20,20,0.6)'; g.font = 'bold 34px sans-serif'; g.fillText('S-013', 20, 80);
    g.font = '18px sans-serif'; g.fillText('FLATPACK  ⟂  2/3', 20, 210);
  }, 7, 1);
  const carpet = canvasTex(256, (g, r) => { g.fillStyle = '#5a5a5e'; g.fillRect(0, 0, 256, 256); noise(g, r, 12000, 0.15); noise(g, r, 4000, 0.06, false); }, 8, 3);

  /** Roughness maps: mostly dull, with wet puddles and streaks that mirror the lights. */
  const wet = (base: number, seed: number, puddles: number) => {
    const t = canvasTex(256, (g, r) => {
      g.fillStyle = `rgb(${base},${base},${base})`; g.fillRect(0, 0, 256, 256);
      for (let i = 0; i < puddles; i++) {
        // soft-edged puddles, kept away from the texture edges so they tile without seams
        const x = 50 + r() * 156, y = 50 + r() * 156, rad = 18 + r() * 30, sq = 0.5 + r() * 0.5;
        const grd = g.createRadialGradient(0, 0, 0, 0, 0, rad); grd.addColorStop(0, 'rgba(50,50,50,0.9)'); grd.addColorStop(0.6, 'rgba(70,70,70,0.6)'); grd.addColorStop(1, 'rgba(70,70,70,0)');
        g.save(); g.translate(x, y); g.rotate(r() * 3); g.scale(1, sq); g.fillStyle = grd; g.beginPath(); g.arc(0, 0, rad, 0, 7); g.fill(); g.restore();
      }
      for (let i = 0; i < 3000; i++) { const v = base + (r() - 0.5) * 40; g.fillStyle = `rgba(${v},${v},${v},0.3)`; g.fillRect(r() * 256, r() * 256, 2, 2); }
    }, seed, 1);
    t.colorSpace = THREE.NoColorSpace; t.repeat.set(0.3, 0.3); return t;
  };
  const wetTiles = wet(140, 21, 5), wetConcrete = wet(205, 22, 6);

  const m = {
    floorShow: std({ map: tiles, bumpMap: tiles, bumpScale: 1.2, roughnessMap: wetTiles, roughness: 1, metalness: 0.05 }),
    floorWare: std({ map: concrete, bumpMap: concrete, bumpScale: 2, roughnessMap: wetConcrete, roughness: 1 }),
    floorStaff: std({ map: concrete, bumpMap: concrete, bumpScale: 2, roughnessMap: wetConcrete, color: 0x8e8c86, roughness: 1 }),
    wall: std({ map: wall, bumpMap: wall, bumpScale: 1.5, roughness: 0.92 }),
    wallStaff: std({ map: wall, bumpMap: wall, bumpScale: 1.5, color: 0xb8c0b0, roughness: 0.92 }),
    partition: std({ map: wall, color: 0xf2efe6, roughness: 0.9 }),
    ceiling: std({ color: 0x2a2a2c, roughness: 1 }),
    wood, woodLight: std({ map: wood, bumpMap: wood, bumpScale: 0.8, roughness: 0.62 }),
    woodDark: std({ map: wood, bumpMap: wood, bumpScale: 0.8, color: 0x6b5139, roughness: 0.62 }),
    white: std({ color: 0xe9e6de, roughness: 0.6 }),
    black: std({ color: 0x1a1a1c, roughness: 0.6 }),
    metal: std({ color: 0x8a8d92, roughness: 0.4, metalness: 0.8 }),
    rack: std({ color: 0x2f5aa8, roughness: 0.5, metalness: 0.6 }),
    rackBeam: std({ color: 0xd2752a, roughness: 0.5, metalness: 0.5 }),
    cardboard: std({ map: cardboard, roughness: 0.95 }),
    fabricGrey: std({ map: fabric, bumpMap: fabric, bumpScale: 2, color: 0x7d8088, roughness: 1 }),
    fabricBlue: std({ map: fabric, bumpMap: fabric, bumpScale: 2, color: 0x3d5a80, roughness: 1 }),
    fabricBeige: std({ map: fabric, bumpMap: fabric, bumpScale: 2, color: 0xc9b99a, roughness: 1 }),
    fabricGreen: std({ map: fabric, bumpMap: fabric, bumpScale: 2, color: 0x5d6b4f, roughness: 1 }),
    sheet: std({ map: fabric, color: 0xdedbd2, roughness: 1 }),
    carpet: std({ map: carpet, bumpMap: carpet, bumpScale: 3, roughness: 1 }),
    rugRed: std({ map: carpet, bumpMap: carpet, bumpScale: 3, color: 0x8a3a32, roughness: 1 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x9fb8c0, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.25 }),
    counter: std({ color: 0x3b3b3d, roughness: 0.3, metalness: 0.2 }),
    yellow: std({ color: 0xd9b310, roughness: 0.6 }),
    red: std({ color: 0x9c1b1b, roughness: 0.6 }),
    screen: std({ color: 0x0b1a12, emissive: 0x1f5a3a, emissiveIntensity: 0.9 }),
    exitSign: std({ color: 0x0a3, emissive: 0x11ee66, emissiveIntensity: 1.6 }),
    redLamp: std({ color: 0x400, emissive: 0xff2200, emissiveIntensity: 1.2 }),
    lampOff: std({ color: 0xccccbb, emissive: 0xfff2cc, emissiveIntensity: 0.0 }),
    lampOn: std({ color: 0xffffee, emissive: 0xfff2cc, emissiveIntensity: 1.2 }),
    vending: std({ color: 0x223355, emissive: 0x334466, emissiveIntensity: 0.6 }),
    paper: std({ color: 0xf4f0e0, emissive: 0x2a2820, emissiveIntensity: 0.3, roughness: 1 }),
  };
  const repeatFor = (mat: THREE.MeshStandardMaterial, rx: number, ry: number) => {
    const c = mat.clone(); if (c.map) { const shared = c.bumpMap === mat.map; c.map = c.map.clone(); c.map.needsUpdate = true; c.map.repeat.set(rx, ry); if (shared) c.bumpMap = c.map; if (c.roughnessMap) { c.roughnessMap = c.roughnessMap.clone(); c.roughnessMap.needsUpdate = true; c.roughnessMap.repeat.set(rx, ry); } } return c;
  };
  return { ...m, repeatFor };
}
export type Mats = ReturnType<typeof makeMaterials>;

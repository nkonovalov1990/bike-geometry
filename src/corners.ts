// What the four corners of the park look like: the creek and its boulders, the painted concrete, the asphalt loop, the walkways in the wood and the arches over the ways in. Metres; built once.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { FLOOR, RAMPS, hill, length, profile, relief, skirt, type Ramp } from './park';
import { frosty, white } from './forest';
import { smooth } from './physics';
import { ARCHES, BOARD, BOWL, CREEK, PAD, PUMP, ROCKS, ROOTS, TRAIL, WALKS, WIDE, bank, creekAt, planked, pump, walked, type Beside } from './zones';

type Point = [x: number, y: number, z: number];
/** A surface over a grid of nu × nv cells. */
export function sheet(nu: number, nv: number, at: (u: number, v: number) => Point, flip = false) {
  const g = new THREE.BufferGeometry(), p = new Float32Array((nu + 1) * (nv + 1) * 3), index: number[] = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) p.set(at(i / nu, j / nv), (j * (nu + 1) + i) * 3);
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; index.push(...(flip ? [a, b, c, b, d, c] : [a, c, b, b, c, d])); }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3)).setIndex(index);
  g.computeVertexNormals();
  return g;
}
export const paint = (g: THREE.BufferGeometry, tone: (i: number) => THREE.Color, uv?: (i: number) => [number, number]) => {
  const n = g.attributes.position!.count, c = new Float32Array(n * 3), t = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { tone(i).toArray(c, i * 3); if (uv) t.set(uv(i), i * 2); }
  return g.setAttribute('color', new THREE.BufferAttribute(c, 3)).setAttribute('uv', new THREE.BufferAttribute(t, 2));
};
export const base = (x: number, z: number) => FLOOR + relief(x, z);
export const place = (r: Ramp, s: number, q: number): Point => { const x = r.x + (r.back ? -s : s), z = r.z + q, h = profile(r, s, q); return [x, (r.over ? FLOOR + hill(x, z) : base(x, z)) + h, z]; };

type Tools = {
  add: (g: THREE.BufferGeometry, mat: THREE.Material, cast?: boolean) => THREE.Mesh;
  earthy: (g: THREE.BufferGeometry, cover: (x: number, y: number, z: number) => number, tone?: number, trod?: number) => THREE.BufferGeometry;
  thing: (g: THREE.BufferGeometry, hue: string, x?: number, y?: number, z?: number) => void;
  dirt: THREE.Material; planks: THREE.Material;
};
const picture = (w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, repeat = true) => {
  const e = document.createElement('canvas');
  e.width = w; e.height = h;
  draw(e.getContext('2d')!);
  const t = new THREE.CanvasTexture(e);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
};
/** Dice that fall the same every time. */
const dice = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
/** People sweep the snow off what they ride: a low `hold`. */
const covering = (map: THREE.Texture, hold: number, roughness: number) => frosty(new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness, side: THREE.DoubleSide }), hold); // one shader for all of them

export function corners({ add, earthy, thing, dirt, planks }: Tools) {
  const r = dice(5), gone = new THREE.Color('#e8500a'), pale = new THREE.Color(0.5, 0.47, 0.42), dark = new THREE.Color(0.24, 0.21, 0.18);

  // ---------- the quarry ----------
  const long = CREEK.z0 + 1 - CREEK.z1, ford = (z: number) => smooth(z, -79, -77) * (1 - smooth(z, -75, -73));
  const bed = sheet(44, Math.ceil(long / 0.45), (u, v) => {
    const z = CREEK.z0 + 1 - v * long, x = creekAt(z) + (u - 0.5) * 16, wild = Math.sin(x * 3.1 + z * 1.7) * Math.sin(z * 2.3 - x);
    return [x, base(x, z) + 0.012 + 0.09 * wild * smooth(-relief(x, z), 0.1, 0.5), z];
  }, true);
  add(earthy(bed, (x, _, z) => { const wide = CREEK.half + 4.5 * ford(z); return (1 - smooth(Math.abs(x - creekAt(z)), wide + 2.3 - 1.5 * ford(z), wide + 3.6 - 2 * ford(z))) * smooth(-z, 61, 63.5); }, 0.8, 0.12), dirt, false);
  const ripple = picture(128, 128, (c) => {
    const p = c.createImageData(128, 128), t = (Math.PI * 2) / 128, h = (x: number, y: number) => Math.sin(x * t * 3 + 2 * Math.sin(y * t * 2)) + 0.6 * Math.sin(y * t * 5 + 1.5 * Math.sin(x * t * 4)) + 0.4 * Math.sin((x + y) * t * 7);
    for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) p.data.set([128 + 40 * (h(x + 1, y) - h(x - 1, y)) * 2, 128 + 40 * (h(x, y + 1) - h(x, y - 1)) * 2, 255, 255], (y * 128 + x) * 4);
    c.putImageData(p, 0, 0);
  });
  ripple.colorSpace = THREE.NoColorSpace;
  const water = frosty(new THREE.MeshStandardMaterial({ map: white, color: '#2c5b60', roughness: 0.07, transparent: true, opacity: 0.84, normalMap: ripple, normalScale: new THREE.Vector2(0.5, 0.5) }), 0.55);
  const pool = sheet(2, 40, (u, v) => { const z = -64 - v * 62; return [creekAt(z) + (u - 0.5) * (6 + 6 * ford(z)), FLOOR - CREEK.water + 0.06, z]; }, true), pu = new Float32Array(pool.attributes.position!.count * 2);
  for (let i = 0; i < pu.length / 2; i++) pu.set([pool.attributes.position!.getX(i) / 2.4, pool.attributes.position!.getZ(i) / 2.4], i * 2);
  add(pool.setAttribute('uv', new THREE.BufferAttribute(pu, 2)), water, false);
  /** A stone with corners knocked off. */
  const stone = (size: number, detail: number) => {
    const ball = new THREE.IcosahedronGeometry(1, detail).deleteAttribute('uv').deleteAttribute('normal'), g = mergeVertices(ball, 1e-3), p = g.attributes.position!, k = r() * 9;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), f = 0.86 + 0.16 * Math.sin(x * 2.3 + k) * Math.sin(y * 2.9 + k) + 0.1 * Math.sin(z * 4.7 + x * 3 + k); p.setXYZ(i, x * f, Math.max(-0.5, Math.min(0.62, y * f)), z * f); }
    g.scale(size, size * 0.82, size * 0.95).rotateY(r() * 6);
    g.computeVertexNormals();
    return g;
  };
  const greys = ['#77736b', '#8a857a', '#66635d', '#938b7c'];
  for (const { x, z, r: size } of ROCKS) thing(stone(size * 1.12, 3), greys[Math.floor(r() * 4)]!, x, size * 0.2, z);
  for (let i = 0; i < 150; i++) {
    const z = -64 - r() * 52, side = r() < 0.5 ? -1 : 1, x = creekAt(z) + side * (0.7 + r() * 2.6), jump = [-70, -83, -96].some((a) => Math.abs(z - a) < 2.9) || Math.abs(z + 89.8) < 1.2;
    if (Math.abs(z + 76) > 3) thing(stone(0.1 + r() ** 2 * (jump ? 0.22 : 0.5), 1), greys[i % 4]!, x, 0, z);
  }

  // ---------- take-offs and landings with nothing between them are held by planks ----------
  const boards: THREE.BufferGeometry[] = [];
  for (const w of RAMPS) if (w.gap) for (const s of [w.up, w.up + w.flat + 1e-4]) {
    const h = w.width / 2 + skirt(w), m = 24; // as wide as the heap behind them
    boards.push(paint(sheet(m, 1, (u, v) => { const [x, y, z] = place(w, s, (u * 2 - 1) * h); return [x, v ? y + 0.03 : base(x, z) - 0.3, z]; }), () => dark, (i) => [((i % (m + 1)) / m) * h / 0.6, i > m ? w.high / 1.2 : 0]));
    const [x, y, z] = place(w, s, 0);
    boards.push(paint(new THREE.BoxGeometry(0.14, 0.1, w.width).translate(x, y, z).toNonIndexed(), () => gone, () => [0.05, 0.4]));
  }

  // ---------- the trail ----------
  const at = (way: typeof TRAIL, s: number) => { // a point of the way, between two of its spots
    const { spots } = way; let i = Math.min(spots.length - 1, Math.floor((s / way.long) * spots.length));
    while (i > 0 && spots[i]!.s > s) i--;
    while (i < spots.length - 1 && spots[i + 1]!.s <= s) i++;
    const p = spots[i]!, d = s - p.s, yaw = p.yaw + p.bend * d;
    return { x: p.x + Math.cos(p.yaw + (p.bend * d) / 2) * d, z: p.z + Math.sin(p.yaw + (p.bend * d) / 2) * d, s, yaw, bend: p.bend };
  };
  const beside = (p: ReturnType<typeof at>, q: number) => [p.x - Math.sin(p.yaw) * q, p.z + Math.cos(p.yaw) * q] as const;
  const n = Math.ceil(TRAIL.long / 0.35), shade = new Map<string, number>();
  const ribbon = sheet(n, 8, (u, v) => { const p = at(TRAIL, u * TRAIL.long), q = (v * 2 - 1) * (1.25 + 0.15 * Math.sin(p.s * 1.7)), [x, z] = beside(p, q), y = base(x, z) + 0.016 - 0.03 * (1 - (v * 2 - 1) ** 2); shade.set(`${Math.fround(x)} ${Math.fround(z)}`, (1 - smooth(Math.abs(v * 2 - 1), 0.5, 1)) * smooth(u, 0, 0.01) * smooth(1 - u, 0, 0.01)); return [x, y, z]; });
  add(earthy(ribbon, (x, _, z) => shade.get(`${x} ${z}`) ?? 0, 0.95), dirt, false);
  for (const s of ROOTS) for (let k = 0; k < 2; k++) { // roots cross it at a slant
    const p = at(TRAIL, s), tilt = (r() - 0.5) * 0.5 + p.yaw, curve = new THREE.CatmullRomCurve3(Array.from({ length: 6 }, (_, i) => { const q = (i / 5 - 0.5) * (2.6 + r()), x = p.x - Math.sin(tilt) * q + k * 0.16 * Math.cos(tilt) + 0.07 * Math.sin(i * 2.4 + s), z = p.z + Math.cos(tilt) * q + k * 0.16 * Math.sin(tilt); return new THREE.Vector3(x, 0.012 - 0.05 * Math.abs(i / 5 - 0.5) * 2 + base(x, z) - base(p.x, p.z), z); }));
    thing(new THREE.TubeGeometry(curve, 14, 0.035 + 0.015 * r(), 6).translate(-p.x, 0, -p.z), k ? '#4a3524' : '#5b432d', p.x, 0, p.z);
  }
  for (const w of WALKS) {
    const all = walked(w), m = Math.ceil(all / 0.3), log = w.flat < 2, s0 = (i: number) => (i % (m + 1)) * (all / m), deck = (u: number, q: number): Point => { const p = at(TRAIL, w.s + Math.min(0.9999, Math.max(0.0001, u)) * all), [x, z] = beside(p, q); return [x, base(x, z) + planked(w, p.s) + 0.02, z]; };
    boards.push(paint(sheet(m, 1, (u, v) => deck(u, (v * 2 - 1) * BOARD)), (i) => (log && Math.abs(s0(i) - w.up - w.flat / 2) < 0.5 ? gone : pale), (i) => [s0(i) / 1.2, i > m ? 1.25 : 0]));
    for (const side of [-1, 1]) boards.push(paint(sheet(m, 1, (u, v) => { const [x, y, z] = deck(u, side * BOARD); return [x, v ? y : Math.max(base(x, z) - 0.05, y - 0.13), z]; }), () => dark, (i) => [s0(i) / 2.4, i > m ? 0.1 : 0]));
    if (log) { const p = at(TRAIL, w.s + w.up + w.flat / 2); thing(new THREE.CylinderGeometry(0.24, 0.27, 3.6, 14).rotateX(Math.PI / 2).rotateY(-p.yaw), '#6b4d33', p.x, 0.2, p.z); }
    else for (let s = w.up; s <= w.up + w.flat + 0.1; s += 2) for (const side of [-1, 1]) { const p = at(TRAIL, w.s + s), [x, z] = beside(p, side * (BOARD - 0.07)); thing(new THREE.CylinderGeometry(0.05, 0.06, w.high + 0.1, 8), '#5a4632', x, w.high / 2 - 0.08, z); }
  }
  const bridge = RAMPS.find((x) => x.over)!; // rails on both sides
  for (const side of [-1, 1]) {
    for (let s = bridge.up; s <= bridge.up + bridge.flat + 0.1; s += bridge.flat / 4) { const [x, y, z] = place(bridge, s, side * (bridge.width / 2 - 0.04)); thing(new THREE.BoxGeometry(0.08, 0.95, 0.08).translate(0, y + 0.42 - base(x, z), 0), '#5a4632', x, 0, z); }
    const [x, y, z] = place(bridge, bridge.up + bridge.flat / 2, side * (bridge.width / 2 - 0.04));
    for (const h of [0.45, 0.85]) thing(new THREE.BoxGeometry(bridge.flat, 0.07, 0.05).translate(0, y + h - base(x, z), 0), '#7a6047', x, 0, z);
  }
  add(mergeGeometries(boards.map((g) => (g.index ? g.toNonIndexed() : g)).map((g) => { g.deleteAttribute('normal'); g.computeVertexNormals(); return g; })), planks);

  // ---------- the skate park: one picture painted over the whole slab ----------
  const wide = PAD.x1 - PAD.x0, deep = PAD.z1 - PAD.z0, PX = 2048 / wide, over = (x: number, z: number): [number, number] => [(x - PAD.x0) / wide, 1 - (z - PAD.z0) / deep];
  const slab = picture(2048, 1024, (c) => {
    c.setTransform(PX, 0, 0, 1024 / deep, 0, 0);
    c.fillStyle = '#b9b7b1'; c.fillRect(0, 0, wide, deep);
    for (let i = 0; i < 900; i++) { c.fillStyle = `rgba(${r() < 0.5 ? '90,88,84' : '235,232,225'},${0.03 + r() * 0.05})`; c.beginPath(); c.ellipse(r() * wide, r() * deep, 0.3 + r() * 2.4, 0.2 + r() * 1.2, r() * 3, 0, 7); c.fill(); }
    const zm = BOWL.z - PAD.z0, x0 = BOWL.x0 - PAD.x0, x1 = BOWL.x1 - PAD.x0, ring = (k: number) => { c.beginPath(); c.arc(x0, zm, k, Math.PI / 2, -Math.PI / 2); c.arc(x1, zm, k, -Math.PI / 2, Math.PI / 2); c.closePath(); };
    for (const [k, hue] of [[14.2, '#1f6f8b'], [12.6, '#f0ede4'], [11.8, '#e8622a'], [10.2, '#f3b53a'], [9.2, '#b9b7b1']] as const) { c.save(); c.beginPath(); c.rect(x0 - 5, 0, x1 - x0 + 10, deep); c.clip(); c.globalAlpha = 0.82; ring(k); c.fillStyle = hue; c.fill(); c.restore(); }
    ring(BOWL.r); c.fillStyle = '#c9d3d3'; c.fill();
    ring(BOWL.r - BOWL.wall); c.fillStyle = '#2f8f9e'; c.fill();
    for (const [x, z, k, hue] of [[x0 + 2, zm + 1.4, 2.6, '#f3b53a'], [x1 - 3, zm - 1, 3.2, '#e8622a'], [(x0 + x1) / 2, zm + 1, 1.7, '#f0ede4']] as const) { c.save(); ring(BOWL.r - BOWL.wall); c.clip(); c.beginPath(); c.arc(x, z, k, 0, 7); c.fillStyle = hue; c.globalAlpha = 0.9; c.fill(); c.restore(); }
    c.globalAlpha = 0.85;
    for (let i = 0; i < 9; i++) { c.fillStyle = ['#e8622a', '#1f6f8b', '#f3b53a'][i % 3]!; for (const [a, s] of [[2 + i * 1.6, 1], [wide - 2 - i * 1.6, -1]] as const) { c.beginPath(); c.moveTo(a, 11 + i * 0.5); c.lineTo(a + s * 0.8, 11 + i * 0.5); c.lineTo(a + s * 5, 24 - i * 0.5); c.lineTo(a + s * 4.2, 24 - i * 0.5); c.fill(); } }
    c.globalAlpha = 1;
    c.strokeStyle = 'rgba(60,58,54,.45)'; c.lineWidth = 0.05; c.beginPath(); // joints
    for (let x = 4; x < wide; x += 4) { c.moveTo(x, 0); c.lineTo(x, deep); }
    for (let z = 4; z < deep; z += 4) { c.moveTo(0, z); c.lineTo(wide, z); }
    c.stroke();
    c.strokeStyle = 'rgba(40,38,36,.16)'; c.lineWidth = 0.06; // marks of tyres
    for (let i = 0; i < 40; i++) { const x = r() * wide, z = r() * deep; c.beginPath(); c.moveTo(x, z); c.quadraticCurveTo(x + r() * 8 - 4, z + r() * 6 - 3, x + r() * 14 - 7, z + r() * 6 - 3); c.stroke(); }
  }, false);
  const full = new THREE.Color(0.8, 0.8, 0.8), side = new THREE.Color(0.42, 0.42, 0.43), cement = covering(slab, 0.3, 0.62), solid: THREE.BufferGeometry[] = [];
  const mapped = (g: THREE.BufferGeometry, tone: (i: number) => THREE.Color) => { const p = g.attributes.position!; return paint(g, tone, (i) => over(p.getX(i), p.getZ(i))); };
  solid.push(mapped(sheet(Math.round(wide / 0.36), Math.round(deep / 0.36), (u, v) => { const x = PAD.x0 + u * wide, z = PAD.z0 + v * deep; return [x, base(x, z) + 0.015, z]; }), () => full));
  for (const w of RAMPS) if (w.stone) {
    const s = length(w) * 0.9999, m = Math.ceil(s / 0.18), h = w.width / 2, along = (i: number) => (i % (m + 1)) * (s / m), lip = (a: number) => !w.waves && (Math.abs(a - (w.down ? w.up : s)) < 0.15 || (w.both && Math.abs(a - w.up - w.flat) < 0.15));
    solid.push(mapped(sheet(m, 1, (u, v) => { const [x, y, z] = place(w, u * s, (v * 2 - 1) * h); return [x, y + 0.017, z]; }, w.back), (i) => (lip(along(i)) ? gone : full)));
    for (const k of [-1, 1]) solid.push(mapped(sheet(m, 1, (u, v) => { const [x, y, z] = place(w, u * s, k * h * 0.9999); return [x, v ? y + 0.017 : base(x, z) - 0.05, z]; }, (k > 0) !== !w.back), () => side));
    if (!w.down && !w.waves) solid.push(mapped(sheet(1, 1, (u, v) => { const [x, y, z] = place(w, s, (u * 2 - 1) * h); return [x, v ? y : base(x, z) - 0.05, z]; }), () => side));
  }
  add(mergeGeometries(solid), cement);
  const rim = new THREE.CatmullRomCurve3(Array.from({ length: 72 }, (_, i) => { // the steel edge of the bowl
    const half = Math.PI * BOWL.r, line = BOWL.x1 - BOWL.x0, s = (i / 72) * 2 * (half + line), a = (s < half ? s : s - half - line) / BOWL.r;
    return s < half ? new THREE.Vector3(BOWL.x1 + Math.sin(a) * BOWL.r, 0, BOWL.z - Math.cos(a) * BOWL.r) : s < half + line ? new THREE.Vector3(BOWL.x1 - (s - half), 0, BOWL.z + BOWL.r) : s < 2 * half + line ? new THREE.Vector3(BOWL.x0 - Math.sin(a) * BOWL.r, 0, BOWL.z + Math.cos(a) * BOWL.r) : new THREE.Vector3(BOWL.x0 + (s - 2 * half - line), 0, BOWL.z - BOWL.r);
  }), true);
  thing(new THREE.TubeGeometry(rim, 160, 0.045, 7, true).translate(-525, 0.02, -BOWL.z), '#c3c8cd', 525, -relief(525, BOWL.z), BOWL.z);
  for (const [x, z] of [[508, 100.2], [540, 100.2], [562, 77]] as const) { for (const dx of [-0.8, 0.8]) thing(new THREE.BoxGeometry(0.12, 0.42, 0.42), '#4a4d52', x + dx, 0.21, z); for (const dz of [-0.14, 0, 0.14]) thing(new THREE.BoxGeometry(2.1, 0.05, 0.12), '#a9784a', x, 0.45, z + dz); } // benches

  // ---------- the pump track ----------
  const around = PUMP.spots.length, tarmac = 14, rubber = new THREE.Color(0.2, 0.205, 0.215), curb = [new THREE.Color(0.85, 0.83, 0.78), new THREE.Color('#e8622a')];
  const loop = (u: number) => { const i = Math.round(u * around); return { p: PUMP.spots[i % around]!, i }; };
  /** Edge of the asphalt on the left (-1) or on the right (1). */
  const edge = (p: Beside | ReturnType<typeof at>, k: number) => k * (WIDE + (p.bend * k < 0 ? 1.15 * bank(p.s) : 0));
  const lay = (from: (p: ReturnType<typeof at>) => number, to: (p: ReturnType<typeof at>) => number, cells: number, up: number) => sheet(around, cells, (u, v) => { const { p } = loop(u), q = from(p) + (to(p) - from(p)) * v, [x, z] = beside(p, q); return [x, base(x, z) + pump({ ...p, q }) + up, z]; });
  const speck = picture(256, 256, (c) => { c.fillStyle = '#d9d9d9'; c.fillRect(0, 0, 256, 256); for (let i = 0; i < 9000; i++) { c.fillStyle = r() < 0.5 ? 'rgba(255,255,255,.35)' : 'rgba(60,60,60,.35)'; c.fillRect(r() * 256, r() * 256, 1.6, 1.6); } });
  const black = lay((p) => edge(p, -1), (p) => edge(p, 1), tarmac, 0.02), bp = black.attributes.position!;
  add(paint(black, (i) => { const v = Math.floor(i / (around + 1)); return v === 0 || v === tarmac ? curb[Math.floor((i % (around + 1)) / 4) % 2]! : rubber; }, (i) => [bp.getX(i) / 1.4, bp.getZ(i) / 1.4]), covering(speck, 0.3, 0.85));
  const bankside = [-1, 1].map((k) => lay((p) => (k < 0 ? edge(p, -1) * 1.35 - 0.7 : edge(p, 1)), (p) => (k < 0 ? edge(p, -1) : edge(p, 1) * 1.35 + 0.7), 5, 0.004));
  add(earthy(mergeGeometries(bankside), (x, y, z) => smooth(y - base(x, z), 0.0, 0.06), 1.05), dirt);

  // ---------- arches ----------
  const signs = picture(1024, 512, (c) => {
    ARCHES.forEach(({ name }, i) => {
      c.fillStyle = ['#6a6258', '#1f6f8b', '#2f5a3c', '#26282c'][i]!; c.fillRect(0, i * 128, 1024, 128);
      c.fillStyle = '#fff'; c.font = '800 84px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.letterSpacing = '8px';
      c.fillText(name, 512, i * 128 + 68);
    });
  }, false), faces: THREE.BufferGeometry[] = [];
  ARCHES.forEach(({ x, z, half }, i) => {
    const y = base(x, z), long = Math.min(half * 2 - 0.3, 5.2);
    for (const k of [-1, 1]) thing(new THREE.CylinderGeometry(0.11, 0.14, 4.6, 10), '#5a4632', x, 2, z + k * half);
    thing(new THREE.CylinderGeometry(0.09, 0.09, half * 2 + 0.9, 10).rotateX(Math.PI / 2), '#5a4632', x, 4, z);
    for (const k of [-1, 1]) { const g = new THREE.PlaneGeometry(long, long / 8).rotateY((k * Math.PI) / 2).translate(x + k * 0.05, y + 3.5, z); faces.push(paint(g, () => new THREE.Color(1, 1, 1), (j) => [j % 2, 1 - (i + (j > 1 ? 1 : 0)) / 4])); }
  });
  add(mergeGeometries(faces), covering(signs, 0, 0.8), false);

  return { flow(t: number) { ripple.offset.set(0.03 * Math.sin(t * 0.3), t * 0.16); } };
}

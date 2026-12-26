// The rider's body, sculpted once from smooth distance fields in a riding pose for a height of 1780 mm; every rider then bends and scales this one.
// x forward, y up, z to the right; millimetres, hip at the origin.
import * as THREE from 'three';
import { FOREARM, TORSO, UPPER_ARM } from './physics';

export const TALL = 1780;
type P3 = readonly [number, number, number];
type Limb = { a: P3; b: P3 };
const V = (p: P3) => new THREE.Vector3(...p), clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const along = (a: P3, d: P3, l: number): P3 => { const n = Math.hypot(...d); return [a[0] + (d[0] / n) * l, a[1] + (d[1] / n) * l, a[2] + (d[2] / n) * l]; };
const smoother = (x: number, a: number, b: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/** Union of two shapes with a fillet of about k. */
const melt = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
const carve = (a: number, b: number, k: number) => -melt(-a, b, k);

// ---------- the poses it is sculpted in: on the bike, and on its feet ----------
type Stance = { lean: number; round: number; low: number; head: P3; thigh: P3; calf: P3; upper: P3; fore: P3; deltoid: number; hem: number; waist: number /* of the shirt and of the shorts, shares of the back */ };
const RIDING: Stance = { lean: 0.86, round: 30, low: -15, head: [58, 112, 0], thigh: [0.84, -0.54, 0], calf: [-0.12, -1, 0], upper: [0.55, -0.8, 0.2], fore: [0.86, -0.5, 0.05], deltoid: -0.06, hem: 0.02, waist: 0.12 };
const UPRIGHT: Stance = { lean: 1.49, round: 12, low: 0, head: [33, 112, 0], thigh: [0, -1, 0.1], calf: [-0.06, -1, 0], upper: [0.05, -1, 0.45], fore: [0.3, -1, 0.35], deltoid: 0, hem: -0.015, waist: 0.035 }; // arms and legs apart, or the skin between them would weld
const BACK_LEN = TORSO * TALL, left = ({ a, b }: Limb): Limb => ({ a: [a[0], a[1], -a[2]], b: [b[0], b[1], -b[2]] });
function skeleton(o: Stance) {
  const up: P3 = [Math.cos(o.lean), Math.sin(o.lean), 0], shoulder = along([0, 0, 0], up, BACK_LEN), head: P3 = [shoulder[0] + up[0] * 88 + o.head[0], shoulder[1] + up[1] * 88 + o.head[1], 0];
  const hip: P3 = [0, o.low, 92], knee = along(hip, o.thigh, 0.245 * TALL), ankle = along(knee, o.calf, 0.246 * TALL), arm: P3 = [shoulder[0], shoulder[1], 165], elbow = along(arm, o.upper, UPPER_ARM * TALL), wrist = along(elbow, o.fore, FOREARM * TALL);
  const thigh = { a: hip, b: knee }, calf = { a: knee, b: ankle }, upper = { a: arm, b: elbow }, fore = { a: elbow, b: wrist };
  /** Bones in the order of the skin's indices: trunk, head, then right and left thigh, calf, upper arm, forearm. */
  const bones: Limb[] = [{ a: [0, 0, 0], b: shoulder }, { a: head, b: [head[0], head[1] + 1, 0] }, thigh, left(thigh), calf, left(calf), upper, left(upper), fore, left(fore)];
  return { up, shoulder, head, thigh, calf, upper, fore, bones };
}
/** On its feet the body has one bone more, the last: the pelvis, which turns against the shoulders. */
export const BONES = skeleton(RIDING).bones, FEET: Limb[] = [...skeleton(UPRIGHT).bones, { a: [0, 0, 0], b: [0, 100, 0] }];

// ---------- the naked shape ----------
type Rows = readonly (readonly number[])[];
/** A smooth curve through the rows, read from a table. */
function profile(rows: Rows, column: number) {
  const n = 96, a = rows[0]![0]!, b = rows.at(-1)![0]!, table = Array.from({ length: n + 2 }, (_, i) => {
    const t = a + ((b - a) * Math.min(i, n)) / n, k = clamp(rows.findIndex((r) => r[0]! >= t) - 1, 0, rows.length - 2), p = rows[k]!, q = rows[k + 1]!, s = smoother(t, p[0]!, q[0]!) * 0.5 + 0.5 * clamp((t - p[0]!) / (q[0]! - p[0]!));
    return p[column]! + (q[column]! - p[column]!) * s;
  });
  return (t: number) => { const x = clamp((t - a) / (b - a)) * n, i = Math.floor(x); return table[i]! + (table[i + 1]! - table[i]!) * (x - i); };
}
// share of the back's length, depth to the front, depth to the back, half width
const TRUNK: Rows = [[-0.2, 70, 92, 116], [-0.08, 96, 112, 148], [0.05, 100, 104, 150], [0.24, 96, 92, 138], [0.45, 102, 98, 148], [0.68, 108, 108, 172], [0.86, 96, 104, 172], [0.98, 74, 84, 138], [1.06, 58, 64, 84]];
const tFront = profile(TRUNK, 1), tBack = profile(TRUNK, 2), tWide = profile(TRUNK, 3);
const rThigh = profile([[0, 90], [0.3, 84], [0.65, 66], [0.88, 53], [1, 51]], 1), rCalf = profile([[0, 50], [0.1, 47], [0.3, 46], [0.55, 38], [0.8, 28], [1, 29]], 1);
const rArm = profile([[0, 54], [0.35, 45], [0.7, 39], [1, 35]], 1), rFore = profile([[0, 35], [0.22, 38], [0.55, 32], [0.85, 24], [1, 25]], 1);

const len3 = (x: number, y: number, z: number) => Math.sqrt(x * x + y * y + z * z); // many times faster than Math.hypot
let px = 0, py = 0, pz = 0; // the point asked about, mirrored to the right side
const ball = (x: number, y: number, z: number, r: number) => len3(px - x, py - y, pz - z) - r;
const egg = (x: number, y: number, z: number, a: number, b: number, c: number) => { const X = px - x, Y = py - y, Z = pz - z, k = len3(X / a, Y / b, Z / c), g = len3(X / (a * a), Y / (b * b), Z / (c * c)); return g < 1e-9 ? -Math.min(a, b, c) : (k * (k - 1)) / g; };
/** A limb as an axis with a frame: s along it (0…1 inside), back = direction away from its bend, side = outwards. */
function axis({ a, b }: Limb) {
  const y = V(b).sub(V(a)), len = y.length(); y.normalize();
  const x = y.clone().cross(new THREE.Vector3(0, 0, 1)).normalize(), z = x.clone().cross(y); // +x is the back of the leg and arm
  const at = (s: number, back: number, side: number): P3 => [a[0] + y.x * s * len + x.x * back + z.x * side, a[1] + y.y * s * len + x.y * back + z.y * side, a[2] + y.z * s * len + x.z * back + z.z * side];
  return { len, at, share: () => ((px - a[0]) * y.x + (py - a[1]) * y.y + (pz - a[2]) * y.z) / len, around: () => Math.atan2((px - a[0]) * z.x + (py - a[1]) * z.y + (pz - a[2]) * z.z, (px - a[0]) * x.x + (py - a[1]) * x.y + (pz - a[2]) * x.z), off: (s: number) => { const q = clamp(s) * len; return len3(px - a[0] - y.x * q, py - a[1] - y.y * q, pz - a[2] - y.z * q); } };
}
/** A muscle: a spindle between two places of a limb. */
function muscle(L: ReturnType<typeof axis>, s0: number, s1: number, back: number, side: number, r: number) {
  const a = L.at(s0, back, side), b = L.at(s1, back, side), dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], l2 = dx * dx + dy * dy + dz * dz;
  return () => { const t = clamp(((px - a[0]) * dx + (py - a[1]) * dy + (pz - a[2]) * dz) / l2); return len3(px - a[0] - dx * t, py - a[1] - dy * t, pz - a[2] - dz * t) - r * (0.45 + 0.55 * Math.sin(Math.PI * (0.12 + 0.76 * t))); };
}
/** Everything the fields below ask about a pose. */
function posed(o: Stance) {
  const { up: UP, shoulder, head, thigh, calf, upper, fore } = skeleton(o), FRONT: P3 = [UP[1], -UP[0], 0], ROUND = o.round;
  const THIGH = axis(thigh), CALF = axis(calf), UPPER = axis(upper), FORE = axis(fore), NECK = axis({ a: along(shoulder, UP, 10), b: head });
  /** A point of the trunk: share of the back, mm to the front. */
  const inside = (s: number, f: number) => { const q = f - ROUND * Math.sin(Math.PI * clamp(s)); return [UP[0] * s * BACK_LEN + FRONT[0] * q, UP[1] * s * BACK_LEN + FRONT[1] * q] as const; };
  return {
    HEM: o.hem, WAIST: o.waist, UP, FRONT, ROUND, THIGH, CALF, UPPER, FORE, NECK,
    LEG: [muscle(THIGH, 0.15, 0.86, -34, 22, 50), muscle(THIGH, 0.4, 0.93, -26, -26, 42), muscle(THIGH, 0.1, 0.85, 34, 6, 50)], // outer and inner quadriceps, hamstring
    SHANK: [muscle(CALF, 0.04, 0.52, 24, 15, 36), muscle(CALF, 0.04, 0.58, 24, -16, 38), muscle(CALF, 0.1, 0.8, -16, 8, 27)], // two heads of the calf, shin
    BICEPS: [muscle(UPPER, 0.25, 0.92, -18, 0, 33), muscle(UPPER, 0.12, 0.8, 18, 6, 36), muscle(UPPER, o.deltoid, 0.42, 0, 8, 50)], FOREARMS: [muscle(FORE, -0.05, 0.55, -4, 14, 30), muscle(FORE, 0, 0.6, 8, -12, 29)],
    patella: THIGH.at(0.99, -34, 0), bone: CALF.at(0.985, 0, 0), olecranon: UPPER.at(1, 14, 0),
    BLADE: inside(0.82, -44), CHEST: inside(0.74, 42), SEAT: inside(-0.08, -34), NAPE: inside(1, -18),
  };
}
const blob = (p: readonly [number, number], z: number, r: number) => ball(p[0], p[1], z, r);
let { HEM, WAIST, UP, FRONT, ROUND, THIGH, CALF, UPPER, FORE, NECK, LEG, SHANK, BICEPS, FOREARMS, patella, bone, olecranon, BLADE, CHEST, SEAT, NAPE } = posed(RIDING);
const take = (o: Stance) => { ({ HEM, WAIST, UP, FRONT, ROUND, THIGH, CALF, UPPER, FORE, NECK, LEG, SHANK, BICEPS, FOREARMS, patella, bone, olecranon, BLADE, CHEST, SEAT, NAPE } = posed(o)); };
const FAR = 170; // no muscle reaches this far from its bone

const enum Part { trunk, neck, thigh, calf, upper, fore }
let part: Part = Part.trunk, tBody = 0, fBody = 0, sThigh = 0, sCalf = 0, sUpper = 0, sFore = 0, sNeck = 0;
/** Distance to the body; also says which part is nearest and where along the parts the point is. */
function body(): number {
  const x = px, y = py;
  tBody = (x * UP[0] + y * UP[1]) / BACK_LEN;
  fBody = x * FRONT[0] + y * FRONT[1] + ROUND * Math.sin(Math.PI * clamp(tBody)); // a rounded back
  const t = clamp(tBody, -0.2, 1.06), over = (tBody - t) * BACK_LEN, w = tWide(t), depth = fBody > 0 ? tFront(t) : tBack(t), k = len3(fBody / depth, pz / w, 0), g = len3(fBody / (depth * depth), pz / (w * w), 0);
  let trunk = g < 1e-9 ? -60 : (k * (k - 1)) / g;
  if (over) trunk = Math.hypot(Math.max(trunk + 40, 0), over) - 40;
  trunk = melt(trunk, blob(BLADE, 88, 66), 30);
  trunk = melt(trunk, blob(CHEST, 78, 64), 30);
  trunk = melt(trunk, blob(SEAT, 72, 78), 40);
  trunk = carve(trunk, len3(pz, fBody + 118, 0) - 14, 40); // hollow of the spine
  sNeck = NECK.share();
  const neck = melt(NECK.off(sNeck) - 54 + 6 * clamp(sNeck), blob(NAPE, 62, 50), 60); // with the trapezius
  sThigh = THIGH.share();
  let leg = THIGH.off(sThigh) - rThigh(clamp(sThigh));
  if (leg < FAR) { for (const m of LEG) leg = melt(leg, m(), 26); leg = melt(leg, ball(patella[0], patella[1], patella[2], 27), 22); }
  sCalf = CALF.share();
  let shank = CALF.off(sCalf) - rCalf(clamp(sCalf));
  if (shank < FAR) { for (const m of SHANK) shank = melt(shank, m(), 20); shank = melt(shank, len3(px - bone[0], py - bone[1], Math.abs(pz - bone[2]) - 24) - 13, 14); } // with the ankle bones
  sUpper = UPPER.share();
  let arm = UPPER.off(sUpper) - rArm(clamp(sUpper));
  if (arm < FAR) { for (const m of BICEPS) arm = melt(arm, m(), 22); arm = melt(arm, ball(olecranon[0], olecranon[1], olecranon[2], 24), 16); }
  sFore = FORE.share();
  let low = FORE.off(sFore) - rFore(clamp(sFore));
  if (low < FAR) for (const m of FOREARMS) low = melt(low, m(), 20);
  part = Part.trunk; let least = trunk;
  if (neck < least) { least = neck; part = Part.neck; }
  if (leg < least) { least = leg; part = Part.thigh; }
  if (shank < least) { least = shank; part = Part.calf; }
  if (arm < least) { least = arm; part = Part.upper; }
  if (low < least) { least = low; part = Part.fore; }
  return Math.min(melt(melt(melt(trunk, neck, 50), arm, 46), melt(leg, shank, 24), 44), melt(arm, low, 22));
}

// ---------- clothes ----------
export const WEAR = ['skin', 'top', 'shorts', 'shoe'] as const;
const SLEEVE = 0.6, LEGS = 0.7, SOCK = 0.62;
const ripple = (x: number) => { const s = 0.5 + 0.5 * Math.sin(x); return s * s * (3 - 2 * s) - 0.5; }; // folds: narrow ridges, wide valleys
/** Distances to skin, jersey with socks, shorts and wrist straps. */
function wear(d: number, into: Float32Array, at: number, count: number) {
  const armed = part === Part.upper || part === Part.fore, legged = part === Part.thigh || part === Part.calf, s = part === Part.fore ? 1 + sFore : sUpper;
  const hidden = part === Part.trunk ? 60 : part === Part.neck ? (0.3 - sNeck) * NECK.len : part === Part.upper ? (SLEEVE - 0.12 - sUpper) * UPPER.len : part === Part.fore ? -60 : part === Part.thigh ? (LEGS - 0.1 - sThigh) * THIGH.len : (sCalf - SOCK - 0.08) * CALF.len;
  // jersey: loose at the waist and under the arms
  const trunk = part === Part.trunk || legged, waist = smoother(tBody, 0.5, 0.2) * smoother(tBody, -0.05, 0.1), pit = Math.exp(-((tBody - 0.72) ** 2) / 0.03) * smoother(pz, 90, 150), front = smoother(fBody, -30, 60);
  let loose = 7;
  if (armed) loose += 5 * ripple(s * 27 + 1.7 * Math.sin(UPPER.around() * 2 + 1)) * smoother(s, 0.02, 0.2) + 3 * smoother(s, 0.35, SLEEVE);
  else if (trunk) {
    loose += 8 * ripple((tBody * BACK_LEN) / 11 + 1.6 * Math.sin(pz / 38) + Math.sin(pz / 17 + 2)) * waist * (0.35 + 0.65 * front) + 7 * ripple((tBody * BACK_LEN - pz * 0.9) / 10 + Math.sin(fBody / 24)) * pit;
    if (fBody < 0) { // three loaded pockets on the back
      const lane = Math.abs(pz) < 33 ? pz : pz - 66, edge = smoother(Math.abs(lane), 33, 24) * smoother(tBody, 0.07, 0.1) * smoother(tBody, 0.36, 0.345);
      loose += edge * (6 + (Math.abs(pz) < 33 ? 6 : 13) * smoother(tBody, 0.36, 0.16)) * (pz < 104 ? 1 : 0);
    }
  }
  const neckline = part === Part.neck ? (sNeck - 0.42) * NECK.len : -60;
  const jersey = Math.max(d - loose, armed ? (s - SLEEVE) * UPPER.len : part === Part.calf ? 60 : Math.max((HEM - tBody) * BACK_LEN, neckline, fBody - tFront(tBody) - 26 - 400 * smoother(tBody, 0.3, 0.5)));
  const sock = part === Part.calf ? Math.max(d - 3.5 - 0.9 * Math.sin(sCalf * 190) * smoother(sCalf, 0.72, 0.75), (SOCK - sCalf) * CALF.len, (sCalf - 1.03) * CALF.len) : 60;
  const crease = part === Part.thigh || part === Part.trunk ? 4 * ripple((sThigh * THIGH.len) / 10 + 1.4 * Math.sin(THIGH.around() * 2)) * smoother(sThigh, 0.42, 0.05) * smoother(sThigh, -0.25, 0) : 0;
  const shorts = armed || part === Part.neck ? 60 : Math.max(d - 3.5 - crease, (tBody - WAIST) * BACK_LEN, ((part === Part.calf ? 1 : sThigh) - LEGS) * THIGH.len);
  const strap = part === Part.fore ? Math.max(d - 5, (0.8 - sFore) * FORE.len, (sFore - 0.9) * FORE.len) : 60;
  into[at] = Math.max(d, hidden); into[at + count] = Math.min(jersey, sock); into[at + 2 * count] = shorts; into[at + 3 * count] = strap;
}
/** For the shader, mm: how deep a point lies in a coloured stripe, plus 100; how far it is from the zip; from the seam of the sleeve. */
function marks(shorts: boolean): [number, number, number] {
  const band = (s: number, a: number, b: number, len: number) => Math.min(s - a, b - s) * len, armed = part === Part.upper || part === Part.fore;
  const stripe = armed ? band(part === Part.fore ? 1 + sFore : sUpper, SLEEVE - 0.07, 9, UPPER.len) : part === Part.neck ? band(sNeck, 0.3, 9, NECK.len) : part === Part.calf ? band(sCalf, SOCK + 0.03, SOCK + 0.085, CALF.len) : part === Part.thigh && sThigh > 0.3 ? band(sThigh, LEGS - 0.055, 9, THIGH.len) : shorts ? -90 : Math.max(band(tBody, -9, HEM + 0.03, BACK_LEN), band(tBody, 0.58, 0.67, BACK_LEN));
  return [100 + clamp(stripe, -90, 90), fBody > 0 && tBody > 0.05 && part === Part.trunk ? pz : 200, armed || part === Part.trunk ? (sUpper - 0.02) * UPPER.len + 200 * smoother(tBody, 0.6, 0.4) : 200];
}

// ---------- from fields to meshes ----------
type Mesh = { position: number[]; normal: number[]; index: number[] };
/** Surface nets over a box that is symmetric about z = 0. `sample` writes `kinds` distances for px, py, pz and returns one that bounds them all. */
function mesh(min: [number, number], max: [number, number], deep: number, cell: number, kinds: number, thick: number, sample: (into: Float32Array, at: number, count: number) => number): Mesh[] {
  const nx = Math.ceil((max[0] - min[0]) / cell / 4) * 4 + 1, ny = Math.ceil((max[1] - min[1]) / cell / 4) * 4 + 1, half = Math.ceil(deep / cell / 4) * 4, nz = 2 * half + 1, count = nx * ny * nz;
  const f = new Float32Array(count * kinds).fill(60), id = (i: number, j: number, k: number) => (k * ny + j) * nx + i, spare = new Float32Array(kinds);
  const go = (i: number, j: number, k: number) => { px = min[0] + i * cell; py = min[1] + j * cell; pz = k * cell; };
  for (let k = 0; k < half; k += 4) for (let j = 0; j < ny - 1; j += 4) for (let i = 0; i < nx - 1; i += 4) {
    go(i + 2, j + 2, k + 2); // blocks far from any surface are skipped
    if (Math.abs(sample(spare, 0, 1)) > cell * 5.6 + thick) continue;
    for (let c = k; c <= k + 4; c++) for (let b = j; b <= j + 4; b++) for (let a = i; a <= i + 4; a++) {
      const at = id(a, b, half + c);
      if (f[at] !== 60) continue;
      go(a, b, c);
      sample(f, at, count);
      if (c) for (let q = 0; q < kinds; q++) f[id(a, b, half - c) + q * count] = f[at + q * count]!;
    }
  }
  const step = [1, nx, nx * ny];
  return Array.from({ length: kinds }, (_, q) => {
    const base = q * count, out: Mesh = { position: [], normal: [], index: [] }, vertex = new Int32Array(count).fill(-1), v = new Float32Array(8);
    for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const at = id(i, j, k);
      let inside = 0;
      for (let c = 0; c < 8; c++) { v[c] = f[base + at + (c & 1) + (c & 2 ? nx : 0) + (c & 4 ? nx * ny : 0)]!; if (v[c]! < 0) inside++; }
      if (!inside || inside === 8) continue;
      let x = 0, y = 0, z = 0, n = 0;
      for (let c = 0; c < 8; c++) for (const bit of [1, 2, 4]) {
        if (c & bit || v[c]! < 0 === v[c | bit]! < 0) continue;
        const t = v[c]! / (v[c]! - v[c | bit]!);
        x += (c & 1 ? 1 : 0) + (bit === 1 ? t : 0); y += (c & 2 ? 1 : 0) + (bit === 2 ? t : 0); z += (c & 4 ? 1 : 0) + (bit === 4 ? t : 0); n++;
      }
      x /= n; y /= n; z /= n;
      const g = [0, 0, 0];
      for (let c = 0; c < 8; c++) { const X = c & 1 ? x : 1 - x, Y = c & 2 ? y : 1 - y, Z = c & 4 ? z : 1 - z; g[0]! += (c & 1 ? 1 : -1) * v[c]! * Y * Z; g[1]! += (c & 2 ? 1 : -1) * v[c]! * X * Z; g[2]! += (c & 4 ? 1 : -1) * v[c]! * X * Y; }
      const l = Math.hypot(g[0]!, g[1]!, g[2]!) || 1;
      vertex[at] = out.position.length / 3;
      out.position.push(min[0] + (i + x) * cell, min[1] + (j + y) * cell, (k - half + z) * cell);
      out.normal.push(g[0]! / l, g[1]! / l, g[2]! / l);
    }
    for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
      const at = id(i, j, k), here = f[base + at]! < 0;
      for (let d = 0; d < 3; d++) {
        if (here === f[base + at + step[d]!]! < 0) continue;
        const u = step[(d + 1) % 3]!, w = step[(d + 2) % 3]!, a = vertex[at]!, b = vertex[at - u]!, c = vertex[at - u - w]!, e = vertex[at - w]!;
        if (here) out.index.push(a, b, c, a, c, e); else out.index.push(a, c, b, a, e, c);
      }
    }
    return out;
  });
}

const geometry = (m: Mesh, scale = 34) => {
  const g = new THREE.BufferGeometry(), n = m.position.length / 3, uv = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { uv[i * 2] = m.position[i * 3 + 2]! / scale; uv[i * 2 + 1] = (m.position[i * 3 + 1]! + m.position[i * 3]! * 0.6) / scale; } // for the weave of the cloth
  g.setAttribute('position', new THREE.Float32BufferAttribute(m.position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(m.normal, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g.setIndex(m.index);
};
const marked = (g: THREE.BufferGeometry, shorts: boolean) => {
  const p = g.attributes.position!, out = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const z = p.getZ(i); px = p.getX(i); py = p.getY(i); pz = Math.abs(z); body(); const m = marks(shorts); if (m[1] < 200) m[1] = z; out.set(m, i * 3); }
  return g.setAttribute('mark', new THREE.BufferAttribute(out, 3));
};

const NEXT = [[1, 2, 3, 6, 7], [0], [0, 4], [0, 5], [2], [3], [0, 8], [0, 9], [6], [7]], THICK = [110, 60, 72, 72, 44, 44, 46, 46, 32, 32];
/** Which bones carry a vertex: the nearest one, sharing with its neighbours around the joint. */
function rig(g: THREE.BufferGeometry, bones = BONES, shirt = false) {
  const p = g.attributes.position!, n = p.count, index = new Uint16Array(n * 4), weight = new Float32Array(n * 4), far = new Float32Array(bones.length);
  const lines = bones.map(({ a, b }) => { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const; return { a, d, l2: d[0] ** 2 + d[1] ** 2 + d[2] ** 2 }; });
  for (let i = 0; i < n; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    let near = 0;
    lines.forEach(({ a, d, l2 }, k) => {
      const t = clamp(((x - a[0]) * d[0] + (y - a[1]) * d[1] + (z - a[2]) * d[2]) / l2);
      far[k] = Math.hypot(x - a[0] - d[0] * t, y - a[1] - d[1] * t, z - a[2] - d[2] * t) - THICK[k]!;
      if (far[k]! < far[near]!) near = k;
    });
    const picks = [near, ...NEXT[near]!].map((k) => [k, Math.exp((far[near]! - far[k]!) / 20) * (shirt && (k === 2 || k === 3) ? 0.15 : 1)] as const).sort((a, b) => b[1] - a[1]).slice(0, 4), sum = picks.reduce((s, [, w]) => s + w, 0);
    picks.forEach(([k, w], c) => { index[i * 4 + c] = k; weight[i * 4 + c] = w / sum; });
  }
  g.setAttribute('skinIndex', new THREE.BufferAttribute(index, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4));
  return g;
}

// ---------- the head, around its own origin ----------
function face(): number {
  let d = egg(-12, 24, 0, 95, 88, 75);
  d = melt(d, egg(26, -34, 0, 60, 74, 54), 30);
  d = melt(d, egg(32, -76, 0, 43, 24, 34), 26); // jaw
  d = melt(d, ball(68, -94, 0, 15), 22); // chin
  d = melt(d, ball(52, -24, 40, 21), 24); // cheekbone
  d = melt(d, egg(78, 14, 20, 13, 8, 24), 16); // brow
  d = carve(d, ball(93, -5, 30, 13), 12); // eye socket
  const t = clamp((6 - py) / 34); // the bridge of the nose
  d = melt(d, len3(px - 86 - 21 * t, py - 6 + 34 * t, pz) - 6.5 - 4 * t, 12);
  d = melt(d, ball(96, -29, 9, 7), 7);
  d = melt(d, egg(86, -53, 0, 8, 5, 20), 6); // lips
  d = melt(d, egg(84, -64, 0, 9, 6, 17), 6);
  d = carve(d, egg(96, -58, 0, 9, 1.6, 22), 3);
  d = melt(d, melt(d + 60, NECKLINE(), 1), 30);
  const ear = carve(egg(-6, -14, 76, 17, 29, 8), egg(-2, -12, 85, 9, 18, 7), 5);
  return melt(d, ear, 6);
}
const NECKLINE = () => { const t = clamp((-60 - py) / 60); return len3(px + 6 + 22 * t, py + 60 + 60 * t, pz) - 47; }; // the top of the neck
function helmet(): number {
  const rim = 26 + 0.16 * (px + 10) - 16 * smoother(Math.abs(px + 30), 40, 0) * smoother(pz, 40, 90); // lower at the back and over the ears
  let d = egg(-14, 30, 0, 138, 104, 98);
  d = melt(d, egg(-92, 20, 0, 58, 50, 66), 24); // tail
  for (const [z, w] of [[0, 9], [30, 10], [60, 10]] as const) { // air channels, front and rear rows
    const fall = z * 0.18;
    d = carve(d, egg(66 - fall, 104 - z * 0.62, z * 1.12, 58, 46, w), 7);
    d = carve(d, egg(-84, 100 - z * 0.62, z * 1.1, 58, 46, w), 7);
  }
  d = carve(d, egg(118, 62, 17, 34, 13, 9), 6);
  return Math.max(d, rim - py);
}
const liner = () => Math.max(egg(-14, 30, 0, 122, 90, 86), 22 + 0.16 * (px + 10) - 12 * smoother(Math.abs(px + 30), 40, 0) * smoother(pz, 40, 80) - py);
const hair = (d: number) => Math.max(d - 6 - 1.6 * Math.sin(pz / 4 + px / 9) * Math.sin(py / 11), px - 6 - 0.35 * (py + 20), -48 - py, py - 60);

type Head = 'skin' | 'top' | 'shoe' | 'hair';
export type Sculpture = { body: Record<(typeof WEAR)[number], THREE.BufferGeometry>; head: Record<Head, THREE.BufferGeometry> };
function dressed(min: [number, number], max: [number, number], deep: number, bones = BONES): Sculpture['body'] {
  const made = mesh(min, max, deep, 10, WEAR.length, 34, (into, at, count) => { const d = body(); wear(d, into, at, count); return d; });
  return Object.fromEntries(WEAR.map((name, i) => [name, rig(name === 'top' || name === 'shorts' ? marked(geometry(made[i]!), name === 'shorts') : geometry(made[i]!), bones, bones !== BONES && name === 'top')])) as Sculpture['body'];
}
/** What the trunk carries passes over to the pelvis towards the hips, in place of the bone that matters least. */
function girdle(g: THREE.BufferGeometry) {
  const { position: p, skinIndex, skinWeight } = g.attributes, index = skinIndex!.array, weight = skinWeight!.array;
  for (let i = 0; i < p!.count; i++) {
    const at = [0, 1, 2, 3].map((c) => i * 4 + c), trunk = at.find((c) => index[c] === 0 && weight[c]! > 0), share = 1 - smoother(p!.getY(i), 0.08 * BACK_LEN, 0.45 * BACK_LEN);
    if (trunk === undefined || !share) continue;
    const least = at.reduce((a, b) => (b !== trunk && (a === trunk || weight[b]! < weight[a]!) ? b : a)), rest = 1 - weight[least]!;
    weight[least] = 0;
    for (const c of at) weight[c]! /= rest;
    index[least] = FEET.length - 1;
    weight[least] = weight[trunk]! * share;
    weight[trunk]! *= 1 - share;
  }
}
/** The same body standing, `upright.bin`: bent upright by its bones alone, the riding one has cushions for shoulders and a shirt with tails. */
export function standing(): Sculpture['body'] {
  take(UPRIGHT);
  const made = dressed([-280, -960], [280, 700], 500, FEET.slice(0, -1));
  take(RIDING);
  Object.values(made).forEach(girdle);
  return made;
}
/** Two seconds of work: the site loads its result, `rider.bin`; the test of this file writes it anew when it is deleted. */
export function sculpture(): Sculpture {
  const [skin, top, shoe, tuft] = mesh([-164, -124], [140, 148], 116, 4.6, 4, 34, (into, at, count) => {
    const d = face(), h = helmet(), l = liner();
    into[at] = d; into[at + count] = h; into[at + 2 * count] = l; into[at + 3 * count] = hair(d);
    return Math.abs(d) < Math.abs(h) ? d : h;
  }) as [Mesh, Mesh, Mesh, Mesh];
  return {
    body: dressed([-190, -760], [900, 640], 300),
    head: { skin: geometry(skin), top: geometry(top), shoe: geometry(shoe), hair: geometry(tuft) },
  };
}

// ---------- the file: whole numbers, each as the difference from the vertex before, which packs well ----------
const FIELDS = [['position', 3, 32], ['normal', 3, 512], ['uv', 2, 512], ['skinIndex', 4, 1], ['skinWeight', 4, 1024], ['mark', 3, 32]] as const;
const parts = ({ body, head }: Sculpture) => [...WEAR.map((k) => body[k]), ...HEAD_PARTS.map((k) => head[k])];
const HEAD_PARTS = ['skin', 'top', 'shoe', 'hair'] as const;
export function pack(form: Sculpture | Sculpture['body']): Int16Array<ArrayBuffer> {
  const out: number[] = [];
  const put = (a: ArrayLike<number>, size: number, scale: number) => { for (let c = 0; c < size; c++) for (let i = c, last = 0; i < a.length; i += size) { const v = Math.round(Math.max(-1000, Math.min(1000, a[i]!)) * scale); out.push(v - last); last = v; } };
  for (const g of 'body' in form ? parts(form) : WEAR.map((k) => form[k])) {
    const index = g.index!.array, fields = FIELDS.filter(([name]) => g.attributes[name]);
    out.push(g.attributes.position!.count & 0xffff, index.length & 0xffff, index.length >> 16, fields.reduce((bits, f) => bits | (1 << FIELDS.indexOf(f)), 0));
    for (const [name, size, scale] of fields) put(g.attributes[name]!.array, size, scale);
    for (let c = 0; c < 3; c++) for (let i = c, last = 0; i < index.length; i += 3) { out.push(index[i]! - last); last = index[i]!; }
  }
  return Int16Array.from(out);
}
/** The standing body comes without a head: it wears the one it has. */
export function unpack(file: Int16Array): Sculpture {
  let at = 0;
  const read = () => {
    const count = file[at++]! & 0xffff, length = (file[at++]! & 0xffff) + (file[at++]! << 16), bits = file[at++]!, g = new THREE.BufferGeometry();
    FIELDS.forEach(([name, size, scale], f) => {
      if (!(bits & (1 << f))) return;
      const a = name === 'skinIndex' ? new Uint16Array(count * size) : new Float32Array(count * size);
      for (let c = 0; c < size; c++) for (let i = c, v = 0; i < a.length; i += size) { v = ((v + file[at++]!) << 16) >> 16; a[i] = v / scale; }
      g.setAttribute(name, new THREE.BufferAttribute(a, size));
    });
    const index = new Uint16Array(length);
    for (let c = 0; c < 3; c++) for (let i = c, v = 0; i < length; i += 3) index[i] = v = (v + file[at++]!) & 0xffff;
    return g.setIndex(new THREE.BufferAttribute(index, 1));
  };
  return { body: Object.fromEntries(WEAR.map((k) => [k, read()])), head: Object.fromEntries(HEAD_PARTS.filter(() => at < file.length).map((k) => [k, read()])) } as Sculpture;
}

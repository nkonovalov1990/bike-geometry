// Four corners of the park with a character of their own: a quarry with a creek, a concrete skate park with a bowl, a pump track and a trail in the wood. Metres; heights relative to the land around.
import { smooth } from './physics';

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x)), wrap = (a: number) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

// ---------- a way with rounded corners ----------
export type Spot = { x: number; z: number; s: number; yaw: number; bend: number };
/** Where a point lies beside a way: metres along it, metres to the right of it. */
export type Beside = { s: number; q: number; yaw: number; bend: number };
/** Straights through the corners x, z, joined by arcs of radius r; a spot every half metre or so. Points further than `reach` from it are none of its business. */
function way(corners: readonly (readonly [x: number, z: number])[], r: number, reach: number, closed = false) {
  const spots: Spot[] = [], straights: [number, number][] = [], n = corners.length, at = (i: number) => corners[(i + n) % n]!;
  let s = 0, [x, z] = at(0);
  const line = (x1: number, z1: number) => {
    const long = Math.hypot(x1 - x, z1 - z), yaw = Math.atan2(z1 - z, x1 - x), k = Math.max(1, Math.round(long / 0.5));
    if (long > 0.01) { for (let i = 0; i < k; i++) spots.push({ x: x + ((x1 - x) * i) / k, z: z + ((z1 - z) * i) / k, s: s + (long * i) / k, yaw, bend: 0 }); if (long > 2) straights.push([s, s + long]); }
    s += long; x = x1; z = z1;
  };
  const corner = (i: number, move = false) => {
    const [px, pz] = at(i), a = Math.atan2(pz - at(i - 1)[1], px - at(i - 1)[0]), turn = wrap(Math.atan2(at(i + 1)[1] - pz, at(i + 1)[0] - px) - a), cut = r * Math.tan(Math.abs(turn) / 2), side = Math.sign(turn), x0 = px - Math.cos(a) * cut, z0 = pz - Math.sin(a) * cut;
    if (move) { x = px + Math.cos(a + turn) * cut; z = pz + Math.sin(a + turn) * cut; return; } // a closed way begins behind its first corner
    line(x0, z0);
    const long = r * Math.abs(turn), k = Math.max(1, Math.round(long / 0.4)), cx = x0 - Math.sin(a) * side * r, cz = z0 + Math.cos(a) * side * r;
    for (let j = 0; j <= k; j++) {
      const yaw = a + (turn * j) / k;
      x = cx + Math.sin(yaw) * side * r; z = cz - Math.cos(yaw) * side * r;
      if (j < k) spots.push({ x, z, s: s + (long * j) / k, yaw, bend: side / r });
    }
    s += long;
  };
  if (closed) { corner(0, true); for (let i = 1; i <= n; i++) corner(i); } else { for (let i = 1; i < n - 1; i++) corner(i); line(...(at(n - 1) as [number, number])); }
  const cells = new Map<number, Spot[]>(), CELL = 4, key = (i: number, j: number) => i * 1000 + j;
  for (const p of spots) for (let i = Math.floor((p.x - reach) / CELL); i <= Math.floor((p.x + reach) / CELL); i++) for (let j = Math.floor((p.z - reach) / CELL); j <= Math.floor((p.z + reach) / CELL); j++) { const k = key(i, j), here = cells.get(k); if (here) here.push(p); else cells.set(k, [p]); }
  return {
    spots, straights, long: s, closed,
    /** How the way bends `d` metres further on. */
    ahead(at: number, d: number) { const to = at + d, want = closed ? ((to % s) + s) % s : clamp(to, 0, s); let i = clamp(Math.floor((want / s) * spots.length), 0, spots.length - 1); while (i > 0 && spots[i]!.s > want) i--; while (i < spots.length - 1 && spots[i + 1]!.s <= want) i++; return spots[i]!.bend; },
    beside(x: number, z: number): Beside | undefined {
      let best: Spot | undefined, near = reach * reach;
      for (const p of cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? []) { const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < near) { near = d; best = p; } }
      if (!best) return undefined;
      const dx = x - best.x, dz = z - best.z, c = Math.cos(best.yaw), n = Math.sin(best.yaw);
      return { s: clamp(best.s + dx * c + dz * n, 0, s), q: dz * c - dx * n, yaw: best.yaw, bend: best.bend };
    },
  };
}
export type Way = ReturnType<typeof way>;

// ---------- the quarry: a creek cut into the field on the left ----------
export const CREEK = { deep: 1.5, water: 1.2, half: 2.6, z0: -62, z1: -128 };
/** The middle of the creek; straight across at the jumps, z = -70, -83 and -96. */
export const creekAt = (z: number) => 522 + 0.9 * Math.sin((Math.PI * (z + 70)) / 13);
function creek(x: number, z: number) {
  if (x < 512 || x > 532 || z > CREEK.z0 || z < CREEK.z1) return 0;
  const ford = smooth(z, -79, -77) * (1 - smooth(z, -75, -73)); // a gentle way through between two of the jumps
  return -CREEK.deep * (1 - 0.18 * ford) * (1 - smooth(Math.abs(x - creekAt(z)), 0.9, CREEK.half + 4.5 * ford)) * smooth(-z, -CREEK.z0, 67) * (1 - smooth(-z, 112, -CREEK.z1));
}
/** Boulders around the creek. */
export const ROCKS: readonly { x: number; z: number; r: number }[] = [[513, -76.5, 1.3], [511.6, -78.4, 0.8], [530.6, -87.6, 0.75], [513, -92, 0.75], [509, -102, 1.6], [512, -101.4, 1], [536, -102, 1.7], [533, -101.3, 0.8], [517.6, -63, 1.1], [527, -62.6, 1.4], [498, -76.6, 1.2], [500, -77.6, 0.7]].map(([x, z, r]) => ({ x: x!, z: z!, r: r! }));

// ---------- the skate park ----------
export const PAD = { x0: 484, x1: 566, z0: 66.5, z1: 101.5 }, BOWL = { x0: 514, x1: 536, z: 83, r: 8, deep: 1.9, wall: 3 };
/** Metres inside the rim of the bowl; negative outside. */
export const inBowl = (x: number, z: number) => BOWL.r - Math.hypot(x - clamp(x, BOWL.x0, BOWL.x1), z - BOWL.z);
function bowl(x: number, z: number) {
  const t = inBowl(x, z);
  return t <= 0 ? 0 : -BOWL.deep * (t < BOWL.wall ? 1 - (1 - t / BOWL.wall) ** 2 : 1);
}
/** What is cut into the land; never above 0. */
export const pits = (x: number, z: number) => (x < 480 || x > 570 ? 0 : z < 0 ? creek(x, z) : bowl(x, z));

// ---------- the pump track: one asphalt loop of rollers and banked turns ----------
export const PUMP = way([[790, 62], [790, 73], [754, 73], [754, 84], [790, 84], [790, 95], [742, 95], [742, 62]], 5.5, 4.2, true);
export const WIDE = 1.35; // half of the asphalt
/** How far the outside of a bend is raised, 0 to 1: the bank grows out of the straight and sinks into the next one. */
export const bank = (s: number) => smooth(PUMP.straights.reduce((d, [a, b]) => (s >= a && s <= b ? 0 : Math.min(d, ...[a, b, a + PUMP.long].map((e) => Math.abs(s - e)))), 99), 0, 2.4);
/** Height of its rollers and banks. */
export function pump(p: Beside): number {
  const run = PUMP.straights.find(([a, b]) => p.s >= a && p.s <= b), long = run ? run[1] - run[0] : 0, waves = Math.round(long / 4.6), roll = run && waves ? 0.22 * (1 - Math.cos((2 * Math.PI * waves * (p.s - run[0])) / long)) : 0;
  if (p.bend) {
    const up = bank(p.s), out = -Math.sign(p.bend) * p.q;
    return (0.12 + 1.15 * up * smooth(out, -0.9, 2.3)) * (1 - smooth(out, WIDE + 1.15 * up, WIDE + 1 + 1.4 * up)) * smooth(out, -WIDE - 1, -WIDE);
  }
  return (0.12 + roll) * (1 - smooth(Math.abs(p.q), WIDE, WIDE + 1));
}

// ---------- the trail: down the shoulder of the hill and back between the pines ----------
export const TRAIL = way([[681, -54], [692, -61], [703, -75], [717, -70], [729, -85], [743, -80], [755, -95], [771, -90], [786, -98], [802, -93], [804, -79], [790, -75], [776, -83], [760, -78], [747, -70], [760, -61], [776, -68], [792, -61], [802, -52]], 4.6, 4);
/** Wooden walkways, metres along the trail; `log`: a short one that throws you over a trunk. */
export type Walk = { s: number; up: number; flat: number; down: number; high: number };
export const WALKS: readonly Walk[] = [{ s: 38, up: 2.6, flat: 12, down: 2.6, high: 0.45 }, { s: 88, up: 1.9, flat: 0.7, down: 2.6, high: 0.5 }, { s: 118, up: 2.6, flat: 16, down: 2.6, high: 0.5 }, { s: 163, up: 1.9, flat: 0.7, down: 2.6, high: 0.5 }, { s: 186, up: 2.6, flat: 9, down: 2.6, high: 0.4 }];
/** Half the width of a walkway. */
export const BOARD = 0.75;
export const walked = (w: Walk) => w.up + w.flat + w.down;
export const ROOTS: readonly number[] = [14, 16.2, 27, 28.4, 31.5, 62, 63.6, 66.8, 72, 101, 102.7, 106, 145, 147.2, 149, 155, 175, 177.4, 210, 212.5, 214]
  .filter((s) => !WALKS.some((w) => s > w.s - 1 && s < w.s + walked(w) + 1));
export const planked = (w: Walk, s: number) => { const t = s - w.s; return t <= 0 || t >= walked(w) ? 0 : w.high * (t < w.up ? smooth(t, 0, w.up) : t < w.up + w.flat ? 1 : 1 - smooth(t, w.up + w.flat, walked(w))); };
function trail(p: Beside): number {
  const q = Math.abs(p.q);
  if (q < BOARD) for (const w of WALKS) { const h = planked(w, p.s); if (h) return h; }
  if (q < 1.2) for (const s of ROOTS) { const d = Math.abs(p.s - s); if (d < 0.3) return 0.05 * Math.cos((d / 0.3) * (Math.PI / 2)) ** 2 * (1 - smooth(q, 0.8, 1.2)); }
  return 0;
}
const mine = (x: number, z: number) => (x < 676 || x > 806 || Math.abs(z) < 48 ? undefined : z > 0 ? PUMP : TRAIL);
/** The pump track or the trail, if the point is on one of them. */
export function track(x: number, z: number): (Beside & { way: Way }) | undefined {
  const way = mine(x, z), p = way?.beside(x, z);
  return way && p && { ...p, way };
}
/** What stands on the land: rollers, banks, walkways, roots. */
export function built(x: number, z: number): number {
  const way = mine(x, z), p = way?.beside(x, z);
  return !p ? 0 : way === PUMP ? pump(p) : trail(p);
}
/** Trodden or paved, 0 to 1: nothing grows there. */
export function paved(x: number, z: number): number {
  if (x > PAD.x0 - 0.3 && x < PAD.x1 + 0.3 && z > PAD.z0 - 0.3 && z < PAD.z1 + 0.3) return 1;
  if (z < CREEK.z0 && Math.abs(x - creekAt(z)) < CREEK.half + 1.2 && z > CREEK.z1) return 1;
  const p = track(x, z);
  return !p ? 0 : p.way === PUMP ? 1 - smooth(Math.abs(p.q), WIDE + 0.6, WIDE + 1) : 1 - smooth(Math.abs(p.q), 0.75, 1.15);
}
/** Where a finer mesh lies over the land, so that the land itself can be left out or sunk below it. */
export const covered = (x: number, z: number, less = 0) => (x > PAD.x0 + less * 0.4 && x < PAD.x1 - less * 0.4 && z > PAD.z0 + less && z < PAD.z1 - less) || (z < CREEK.z0 - less && z > CREEK.z1 && Math.abs(x - creekAt(z)) < CREEK.half + 2.2 - less * 0.4);
/** The pines the trail winds between, the same every time. */
export const GROVE: readonly { x: number; z: number }[] = (() => {
  const out: { x: number; z: number }[] = [];
  let seed = 11;
  const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 1600 && out.length < 120; i++) {
    const x = 682 + r() * 132, z = -102.5 + r() * 46, near = Math.min(...TRAIL.spots.map((p) => Math.hypot(p.x - x, p.z - z)));
    if (near > 2.1 && near < 11 && !out.some((t) => Math.hypot(t.x - x, t.z - z) < 3.1) && z < -57.5) out.push({ x, z });
  }
  return out;
})();
/** Arches over the ways in: x, z of the middle, half the width. */
export const ARCHES = [{ x: 465, z: -83, half: 3, name: 'КАРЬЕР' }, { x: 465, z: 83, half: 3, name: 'СКЕЙТ-ПАРК' }, { x: 685.5, z: -56.9, half: 2.4, name: 'ЛЕСНАЯ ТРОПА' }, { x: 737.5, z: 58, half: 2.6, name: 'ПАМП-ТРЕК' }] as const;

// Falling: a bike or a limp body as points held at their distances, thrown by gravity and stopped by the ground (Verlet integration). Metres, seconds.
type V3 = readonly [number, number, number];
export type Knot = { x: number; y: number; z: number; px: number; py: number; pz: number; r: number };
/** `least`: may come closer than this, down to that share of the distance; joints that bend. */
type Link = { a: Knot; b: Knot; long: number; least: boolean };
export type Heap = { knots: Knot[]; links: Link[] };
const G = 9.81, STEP = 1 / 120;

/** Joints of the rider in this order. */
export const JOINTS = ['hipR', 'hipL', 'shoulderR', 'shoulderL', 'head', 'kneeR', 'kneeL', 'ankleR', 'ankleL', 'elbowR', 'elbowL', 'wristR', 'wristL'] as const;
const BODY_R = [0.12, 0.12, 0.1, 0.1, 0.13, 0.06, 0.06, 0.08, 0.08, 0.05, 0.05, 0.05, 0.05];
const BONES: [number, number][] = [[0, 1], [2, 3], [0, 2], [1, 3], [0, 3], [1, 2], [4, 2], [4, 3], [4, 0], [4, 1], [0, 5], [1, 6], [5, 7], [6, 8], [2, 9], [3, 10], [9, 11], [10, 12]];
const BENDS: [number, number, number][] = [[0, 7, 0.45], [1, 8, 0.45], [2, 11, 0.35], [3, 12, 0.35], [5, 6, 0.2], [4, 5, 0.45], [4, 6, 0.45]]; // knees do not fold flat, nor go through the head: share of the stretched length

function heap(points: readonly V3[], radii: readonly number[], bones: readonly (readonly [number, number])[], speed: (p: V3) => V3): Heap {
  const knots = points.map((p, i): Knot => { const v = speed(p); return { x: p[0], y: p[1], z: p[2], px: p[0] - v[0] * STEP, py: p[1] - v[1] * STEP, pz: p[2] - v[2] * STEP, r: radii[i]! }; });
  return { knots, links: bones.map(([a, b]) => ({ a: knots[a]!, b: knots[b]!, long: gap(knots[a]!, knots[b]!), least: false })) };
}
const gap = (a: Knot, b: Knot) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
export function limp(points: readonly V3[], speed: (p: V3) => V3): Heap {
  const h = heap(points, BODY_R, BONES, speed), bone = (a: number, b: number) => h.links.find((l) => l.a === h.knots[a] && l.b === h.knots[b])?.long ?? 0.45;
  for (const [a, b, share] of BENDS) { const mid = a < 2 ? a + 5 : a < 4 ? a + 7 : -1; h.links.push({ a: h.knots[a]!, b: h.knots[b]!, long: share * (mid < 0 ? 0.9 : bone(a, mid) + bone(mid, b)), least: true }); }
  return h;
}
/** Hubs of both wheels and the ends of the bar. */
export const stiff = (points: readonly V3[], rear: number, front: number, speed: (p: V3) => V3): Heap => heap(points, [rear, front, 0.04, 0.04], [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]], speed);

/** One step of 1/120 s over ground of this height. */
export function tumble(h: Heap, ground: (x: number, z: number) => number) {
  for (const k of h.knots) {
    const x = k.x, y = k.y, z = k.z;
    k.x += (x - k.px) * 0.999; k.y += (y - k.py) * 0.999 - G * STEP * STEP; k.z += (z - k.pz) * 0.999;
    k.px = x; k.py = y; k.pz = z;
  }
  for (let round = 0; round < 8; round++) for (const { a, b, long, least } of h.links) {
    const d = gap(a, b) || 1e-6;
    if (least && d > long) continue;
    const s = (0.5 * (d - long)) / d, dx = (b.x - a.x) * s, dy = (b.y - a.y) * s, dz = (b.z - a.z) * s;
    a.x += dx; a.y += dy; a.z += dz;
    b.x -= dx; b.y -= dy; b.z -= dz;
  }
  let down = 0;
  for (const k of h.knots) {
    const floor = ground(k.x, k.z) + k.r;
    if (k.y >= floor) continue;
    down++;
    if (floor - k.y > 0.45) { k.x = k.px; k.z = k.pz; continue; } // the wall of a ramp
    const fell = k.py - k.y;
    k.y = floor;
    k.py = floor + Math.max(0, fell) * -0.22; // a dull bounce
    k.px += (k.x - k.px) * 0.055; k.pz += (k.z - k.pz) * 0.055; // sliding
  }
  const calm = 0.006 * down; // what lies on the ground stops rolling
  if (down) for (const k of h.knots) { k.px += (k.x - k.px) * calm; k.pz += (k.z - k.pz) * calm; }
}

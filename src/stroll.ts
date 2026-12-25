// Off the bike at the camp fire: the way from the bike to a chair, and how the body gets off, walks, sits down and drinks. Metres, seconds, radians, as in park.ts.
import * as THREE from 'three';
import { TALL } from './body';
import { joint } from './figure';
import { CHAIR, COFFEE, TABLE, TABLES, chair } from './park';
import { FOREARM, UPPER_ARM, smooth } from './physics';

type Spot = { x: number; z: number };
type Ground = (x: number, z: number) => number;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), polar = (a: number, r: number): Spot => ({ x: COFFEE.x + r * Math.cos(a), z: COFFEE.z + r * Math.sin(a) });
const near = (a: number) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

/** What moves the body; knees and elbows follow. */
export type Body = { hip: THREE.Vector3; chest: THREE.Vector3; head: THREE.Vector3; yaw: number; ankles: [THREE.Vector3, THREE.Vector3]; wrists: [THREE.Vector3, THREE.Vector3] };
export type Plan = { path: (Spot & { s: number })[]; long: number; seat: number; side: number; yaw: number; cup: THREE.Vector3; cupHand: 0 | 1 };

const OFF = 1.3, PACE = 1.3, SIT = 1.5, STEP = 0.62, GRAB = 1, HELD = 1.9; // seconds off the bike, m/s, seconds into the chair, m, seconds until the mug is reached and brought back
const RINGS = [2.65, 3.6, 4.6], INNER = 1.28; // the ways around the chairs, wider ones around a bike that stands close; and around the fire
/** Free gaps between the chairs and the chairs beside them. */
const WAYS = [0, 1, 2, 3, 4].filter((g) => !TABLES.some((t) => t === g)).flatMap((g) => [[g, g], [g, (g + 1) % 5]] as const);
export const total = (p: Plan) => OFF + p.long / PACE + SIT;
/** The end of all that has to be undone before leaving: the mug is in the hand. */
export const settled = (p: Plan) => total(p) + HELD;
export const seated = (p: Plan, u: number) => u >= total(p) - SIT / 2;
export const mounting = (u: number) => u < OFF;

/** The shortest way from a parked bike to a chair that does not lead through the bike. */
export function plan(bike: Spot & { yaw: number }, L: number): Plan {
  const c = Math.cos(bike.yaw), n = Math.sin(bike.yaw), apart = (p: Spot) => { const t = Math.min(L + 0.35, Math.max(-0.35, (p.x - bike.x) * c + (p.z - bike.z) * n)); return Math.hypot(p.x - bike.x - t * c, p.z - bike.z - t * n); };
  let best: Plan | undefined, least = Infinity;
  for (const side of [-1, 1]) for (const [gap, seat] of WAYS) for (const round of [-1, 1]) for (const ring of RINGS) {
    const from = { x: bike.x + 0.35 * L * c - side * 0.55 * n, z: bike.z + 0.35 * L * n + side * 0.55 * c }, a0 = Math.atan2(from.z - COFFEE.z, from.x - COFFEE.x), a1 = chair(gap + 0.5), a2 = a1 + near(chair(seat) - a1), short = near(a1 - a0), turn = Math.sign(short) === round || !short ? short : short + round * 2 * Math.PI;
    const spots: Spot[] = [from], arc = (a: number, b: number, r: number) => { const k = Math.ceil(Math.abs(b - a) / 0.15); for (let i = 0; i <= k; i++) spots.push(polar(a + ((b - a) * i) / Math.max(1, k), r)); };
    arc(a0, a0 + turn, ring);
    arc(a1, a2, INNER);
    let s = 0;
    const path = spots.map((p, i) => ({ ...p, s: (s += i ? Math.hypot(p.x - spots[i - 1]!.x, p.z - spots[i - 1]!.z) : 0) })), made = { path, long: s };
    let through = 0;
    for (let d = 0.5; d < s; d += 0.1) if (apart(along(made, d)) < 0.42) through++;
    const cost = s + through * 5 + (side > 0 ? 0.4 : 0); // bikes are left on the left side
    if (cost >= least) continue;
    least = cost;
    const table = TABLES.some((t) => t === seat) ? seat + 0.5 : seat - 0.5, a = chair(seat), at = polar(chair(table), TABLE.far), yaw = a + Math.PI, right = V(-Math.sin(yaw), 0, Math.cos(yaw)), to = polar(a, CHAIR), hand = (at.x - to.x) * right.x + (at.z - to.z) * right.z > 0 ? 0 : 1, close = 0.13 / Math.hypot(to.x - at.x, to.z - at.z);
    best = { ...made, seat, side, yaw: bike.yaw, cup: V(at.x + (to.x - at.x) * close, TABLE.high + 0.051, at.z + (to.z - at.z) * close), cupHand: hand };
  }
  return best!;
}
export function along({ path }: Pick<Plan, 'path'>, s: number): Spot {
  const i = Math.max(1, path.findIndex((p) => p.s >= s)), q = path[i]!, p = path[i - 1]!, t = q.s > p.s ? Math.min(1, Math.max(0, (s - p.s) / (q.s - p.s))) : 1;
  return { x: p.x + (q.x - p.x) * t, z: p.z + (q.z - p.z) * t };
}
const blend = (a: Body, b: Body, t: number): Body => {
  const mix = (p: THREE.Vector3, q: THREE.Vector3) => p.clone().lerp(q, t);
  return { hip: mix(a.hip, b.hip), chest: mix(a.chest, b.chest), head: mix(a.head, b.head), yaw: a.yaw + near(b.yaw - a.yaw) * t, ankles: [mix(a.ankles[0], b.ankles[0]), mix(a.ankles[1], b.ankles[1])], wrists: [mix(a.wrists[0], b.wrists[0]), mix(a.wrists[1], b.wrists[1])] };
};
/** Standing at a spot, or walking: `s` metres gone, `go` 0 to 1. */
function upright(at: Spot, yaw: number, s: number, go: number, H: number, ground: Ground): Body {
  const k = (H * 1000) / TALL, y = ground(at.x, at.z), low = 0.078 * k, leg = 0.491 * H * 0.975, step = STEP * go, f = V(Math.cos(yaw), 0, Math.sin(yaw)), r = V(-f.z, 0, f.x), spot = (fore: number, up: number, side: number) => V(at.x, y + up, at.z).addScaledVector(f, fore).addScaledVector(r, side);
  let stance = 0;
  const feet = [0, 0.5].map((shift) => { // on the ground a foot goes back as fast as the body goes on
    const p = (((s / (2 * STEP) + shift) % 1) + 1) % 1, swing = p > 0.5, t = swing ? smooth(p, 0.5, 1) : p * 2, fore = swing ? t - 0.5 : 0.5 - t;
    if (!swing) stance = fore * step;
    return { fore: fore * step, up: swing ? 0.11 * go * Math.sin(Math.PI * t) : 0 };
  });
  const high = low + Math.sqrt(leg ** 2 - stance ** 2), swing = (i: number) => (feet[1 - i]!.fore) * 0.75;
  return {
    hip: spot(0, high, 0), chest: spot(0.03 + 0.02 * go, high + 0.299 * H, 0), head: spot(0.07 + 0.02 * go, high + 0.299 * H + 0.2 * k, 0), yaw,
    ankles: [spot(feet[0]!.fore, low + feet[0]!.up, 0.095 * k), spot(feet[1]!.fore, low + feet[1]!.up, -0.095 * k)],
    wrists: [spot(0.06 + swing(0), high - 0.05 + 0.06 * go, 0.21 * k), spot(0.06 + swing(1), high - 0.05 + 0.06 * go, -0.21 * k)],
  };
}
/** In the chair; `t` seconds since then, `sip` 0 to 1. */
function sitting(p: Plan, t: number, sip: number, H: number, ground: Ground): Body {
  const a = chair(p.seat), yaw = a + Math.PI, y = ground(COFFEE.x, COFFEE.z), k = (H * 1000) / TALL, right = V(-Math.sin(yaw), 0, Math.cos(yaw)), spot = (r: number, up: number, side: number) => { const q = polar(a, r); return V(q.x, y + up, q.z).addScaledVector(right, side); };
  const way = p.cupHand ? -1 : 1, reach = smooth(t, 0.15, GRAB) * (1 - smooth(t, GRAB + 0.05, HELD)), have = smooth(t, GRAB + 0.05, HELD), hip = CHAIR + 0.15, back = 0.3 - 0.1 * reach, torso = 0.3 * H, chest = spot(hip + torso * Math.sin(back), 0.46 + torso * Math.cos(back), way * 0.17 * reach);
  const head = chest.clone().add(spot(hip - 0.05, 0.2 * k, 0)).sub(spot(hip, 0, 0)), rest = (side: number) => spot(CHAIR - 0.06, 0.69, side * 0.3), mug = rest(way).lerp(spot(CHAIR - 0.12, 0.8, way * 0.2), have);
  mug.lerp(V(p.cup.x, y + p.cup.y + 0.03, p.cup.z).addScaledVector(right, -way * 0.05), reach).lerp(head.clone().add(spot(hip - 0.17, -0.09, way * 0.05)).sub(spot(hip, 0, 0)), sip);
  return { hip: spot(hip, 0.46, 0), chest, head, yaw, ankles: [spot(hip - 0.5, 0.078 * k, 0.13), spot(hip - 0.62, 0.078 * k, -0.15)], wrists: way > 0 ? [mug, rest(-1)] : [rest(1), mug] };
}
/** The body `u` seconds into the visit; going back `u` runs the other way, but the walker looks ahead. */
export function body(p: Plan, u: number, back: boolean, sip: number, riding: Body, H: number, ground: Ground): Body {
  const s = Math.min(p.long, Math.max(0, (u - OFF) * PACE)), left = p.long - s, a = along(p, s - 0.22), b = along(p, s + 0.22), go = smooth(Math.min(s, left), 0, 0.35);
  let yaw = Math.atan2(b.z - a.z, b.x - a.x) + (back ? Math.PI : 0);
  yaw += near(p.yaw - yaw) * (1 - smooth(s, 0, 0.6)); // beside the bike they stand as it does
  yaw += near(chair(p.seat) + Math.PI - yaw) * (1 - smooth(left, 0, 0.5)); // and turn before the chair
  const up = upright(along(p, s), yaw, back ? left : s, go, H, ground);
  if (u >= OFF + p.long / PACE) return blend(up, sitting(p, u - total(p), sip, H, ground), smooth(u, OFF + p.long / PACE, total(p)));
  if (u >= OFF) return up;
  const t = smooth(u, 0, OFF), out = blend(riding, up, t), over = Math.sin(Math.PI * t), far = p.side > 0 ? 1 : 0, f = V(Math.cos(p.yaw), 0, Math.sin(p.yaw)); // the far leg goes over the saddle, behind the rider
  out.ankles[far].addScaledVector(f, -0.5 * over).y += 0.72 * over;
  out.ankles[1 - far as 0 | 1].y += 0.05 * over;
  out.hip.y += 0.1 * over;
  out.chest.addScaledVector(f, 0.16 * over);
  out.head.addScaledVector(f, 0.2 * over);
  return out;
}
/** Where the mug is and how far it is tipped. */
export function mug(p: Plan, u: number, b: Body, sip: number, ground: Ground): { at: THREE.Vector3; tip: number; yaw: number } {
  const lying = V(p.cup.x, p.cup.y + ground(p.cup.x, p.cup.z), p.cup.z), f = V(Math.cos(b.yaw), 0, Math.sin(b.yaw)), way = p.cupHand ? -1 : 1, right = V(-f.z, 0, f.x), t = u - total(p) - GRAB;
  return { at: t < 0 ? lying : lying.lerp(b.wrists[p.cupHand].clone().addScaledVector(right, -way * 0.045 * sip).addScaledVector(f, 0.035).add(V(0, 0.01, 0)), Math.min(1, t / 0.15)), tip: 0.9 * sip, yaw: b.yaw };
}
/** The thirteen points of JOINTS in fall.ts. */
export function joints(b: Body, H: number): THREE.Vector3[] {
  const k = (H * 1000) / TALL, f = V(Math.cos(b.yaw), 0, Math.sin(b.yaw)), r = V(-f.z, 0, f.x), pair = (at: (side: number, i: 0 | 1) => THREE.Vector3) => [at(1, 0), at(-1, 1)] as const;
  const hips = pair((s) => b.hip.clone().addScaledVector(r, s * 0.092 * k)), tops = pair((s) => b.chest.clone().addScaledVector(r, s * 0.165 * k));
  const knees = pair((s, i) => joint(hips[i], b.ankles[i], 0.245 * H, 0.246 * H, f.clone().add(V(0, 0.4, 0)).addScaledVector(r, s * 5 * Math.max(0, -b.ankles[i].clone().sub(hips[i]).dot(f) - 0.05)))) /* a leg drawn back over the saddle opens to the side */, elbows = pair((s, i) => joint(tops[i], b.wrists[i], UPPER_ARM * H, FOREARM * H, f.clone().multiplyScalar(-0.5).addScaledVector(r, s * 0.2).add(V(0, -1, 0))));
  const reach = (from: THREE.Vector3, to: THREE.Vector3, most: number) => { const d = to.clone().sub(from); return from.clone().add(d.clampLength(0, most)); }; // a hand never leaves its arm
  return [...hips, ...tops, b.head, ...knees, ...pair((_, i) => reach(hips[i], b.ankles[i], 0.491 * H)), ...elbows, ...pair((_, i) => reach(tops[i], b.wrists[i], (UPPER_ARM + FOREARM) * H))];
}
/** The body of a rider whose joints are known. */
export function known(j: readonly THREE.Vector3[], yaw: number): Body {
  const mid = (a: number, b: number) => j[a]!.clone().add(j[b]!).multiplyScalar(0.5);
  return { hip: mid(0, 1), chest: mid(2, 3), head: j[4]!.clone(), yaw, ankles: [j[7]!.clone(), j[8]!.clone()], wrists: [j[11]!.clone(), j[12]!.clone()] };
}

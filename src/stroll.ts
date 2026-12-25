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

/** What moves the body, right before left; knees and elbows follow. */
export type Body = { hip: THREE.Vector3; chest: THREE.Vector3; head: THREE.Vector3; yaw: number; ankles: [THREE.Vector3, THREE.Vector3]; wrists: [THREE.Vector3, THREE.Vector3]; toes: [THREE.Vector3, THREE.Vector3] /* where the feet point */; twist: readonly [hips: number, shoulders: number, drop: number] /* turned and tipped against `yaw` */; tall: number /* 0 bent as on the bike, 1 upright */ };
export type Plan = { path: (Spot & { s: number })[]; long: number; seat: number; side: number; yaw: number; cup: THREE.Vector3; cupHand: 0 | 1 };

const OFF = 1.3, TEMPO = 1.8, SIT = 1.5, STEP = 0.64, GRAB = 1, HELD = 1.9; // seconds off the bike, steps a second, seconds into the chair, m, seconds until the mug is reached and brought back
const RINGS = [2.65, 3.6, 4.6], INNER = 1.28; // the ways around the chairs, wider ones around a bike that stands close; and around the fire
/** Free gaps between the chairs and the chairs beside them. */
const WAYS = [0, 1, 2, 3, 4].filter((g) => !TABLES.some((t) => t === g)).flatMap((g) => [[g, g], [g, (g + 1) % 5]] as const);
/** How far they turn to the right as they set off from the bike and as they come to stand before the chair; on the way back both turns are to the same side. */
const turns = (p: Plan) => { const way = (a: number, b: number) => { const q = point(p, a), t = point(p, b); return Math.atan2(t.z - q.z, t.x - q.x); }; return [near(way(0, 0.7) - p.yaw), near(chair(p.seat) + Math.PI - way(p.long - 0.7, p.long))] as const; };
/** The foot on the side of the turn sets off first and comes to rest last, or the legs would cross: that makes the number of steps odd or even. */
const steps = (p: Plan) => { const [a, b] = turns(p), odd = a > 0 === b > 0 ? 0 : 1; return Math.max(2, 2 * Math.round((p.long / STEP - odd) / 2)) + odd; }, walked = (p: Plan) => (steps(p) + 1) / TEMPO; // one more step brings the feet together
export const total = (p: Plan) => OFF + walked(p) + SIT;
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
const point = ({ path }: Pick<Plan, 'path'>, s: number): Spot => {
  const i = Math.max(1, path.findIndex((p) => p.s >= s)), q = path[i]!, p = path[i - 1]!, t = q.s > p.s ? Math.min(1, Math.max(0, (s - p.s) / (q.s - p.s))) : 1;
  return { x: p.x + (q.x - p.x) * t, z: p.z + (q.z - p.z) * t };
};
/** A spot of the way, its corners rounded. */
export function along(p: Pick<Plan, 'path' | 'long'>, s: number): Spot {
  const w = Math.max(0, Math.min(0.55, s, p.long - s)), at = [-1, -0.5, 0, 0.5, 1].map((k) => point(p, Math.min(p.long, s + k * w)));
  return { x: at.reduce((n, q) => n + q.x, 0) / 5, z: at.reduce((n, q) => n + q.z, 0) / 5 };
}
const blend = (a: Body, b: Body, t: number): Body => {
  const mix = (p: THREE.Vector3, q: THREE.Vector3) => p.clone().lerp(q, t);
  return { hip: mix(a.hip, b.hip), chest: mix(a.chest, b.chest), head: mix(a.head, b.head), yaw: a.yaw + near(b.yaw - a.yaw) * t, ankles: [mix(a.ankles[0], b.ankles[0]), mix(a.ankles[1], b.ankles[1])], wrists: [mix(a.wrists[0], b.wrists[0]), mix(a.wrists[1], b.wrists[1])], toes: [mix(a.toes[0], b.toes[0]), mix(a.toes[1], b.toes[1])], twist: [0, 1, 2].map((i) => a.twist[i]! + (b.twist[i]! - a.twist[i]!) * t) as [number, number, number], tall: a.tall + (b.tall - a.tall) * t };
};
/** A smooth curve through [when, value] pairs. */
const curve = (at: number, rows: readonly (readonly [number, number])[]) => { const i = Math.max(1, rows.findIndex(([t]) => t >= at)), [t0, a] = rows[i - 1]!, [t1, b] = rows[i]!; return a + (b - a) * smooth(at, t0, t1); };
const LIFT = 0.62; // the part of a foot's two steps that it stays on the ground, as people do
/** Degrees the toes point up: down after the heel strikes, flat, up from the heel, swung through. The first three belong to the step that brought the foot, the rest to the one that takes it away. */
const LAND = [[0, 17], [0.07, 0], [1, 0]] as const, ROLL = [[0, 0], [0.32, 0], [0.5, -13], [LIFT, -34]] as const, SWING_OFF = [[0, -34], [0.14, -42], [0.6, 0], [1, 0]] as const, SWING_ON = [[0, 0], [0.45, 0], [0.88, 18], [1, 17]] as const;
/** `beat` steps into the walk. The feet are set on prints along the way and stay there; the body goes over them. */
function walking(p: Plan, beat: number, back: boolean, H: number, ground: Ground): Body {
  const k = (H * 1000) / TALL, n = steps(p), step = p.long / n, UP = V(0, 1, 0), hold = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
  const turned = turns(p), rest = (a: number) => (a > 0 ? Math.PI - a : -Math.PI - a), [off, on] = back ? [rest(turned[0]), -rest(turned[1])] : [-turned[0], turned[1]]; // from the way to where they face at its ends
  const where = (s: number) => { // the way back is the same way, but walked forwards
    const own = back ? p.long - s : s, left = p.long - own, a = along(p, own - 0.22), b = along(p, own + 0.22);
    const way = Math.atan2(b.z - a.z, b.x - a.x) + (back ? Math.PI : 0), to = (face: number, by: number) => by + near(face - way - by); // to the same side all along
    const yaw = way + to(p.yaw, off) * (1 - smooth(own, 0, 0.7)) + to(chair(p.seat) + Math.PI, on) * (1 - smooth(left, 0, 0.7)); // beside the bike they stand as it does, before the chair with their back to it
    const at = along(p, own);
    return { at: V(at.x, ground(at.x, at.z), at.z), yaw, f: V(Math.cos(yaw), 0, Math.sin(yaw)), r: V(-Math.sin(yaw), 0, Math.cos(yaw)) };
  };
  const gone = beat < 1 ? beat ** 2 / 2 : beat > n ? n - (n + 1 - beat) ** 2 / 2 : beat - 0.5, me = where(gone * step), full = smooth(Math.min(beat, n + 1 - beat), 0, 1);
  const right = turned[back ? 1 : 0] > 0 ? 1 : 0, swap = right ? 1 : -1, feet = [right, 1 - right].map((first, i) => {
    const j = 2 * Math.floor((beat - first) / 2) + first, cycle = (beat - j) / 2, print = (m: number) => hold(m, 0, n), long = (m: number) => (print(m) - print(m - 2)) / 2;
    const set = (m: number, pitch: number) => { // the ankle over a print, the foot rolled about its heel or its toes
      const w = where(print(m) * step), c = Math.cos(pitch), z = Math.sin(pitch), x = (pitch > 0 ? -0.045 : 0.185) * k, y = 0.078 * k, still = print(m) === 0 || print(m) === n ? 0.095 : 0.06;
      return { ankle: w.at.clone().addScaledVector(w.r, (i ? -1 : 1) * still * k).addScaledVector(w.f, x - x * c - y * z).addScaledVector(UP, y * c - x * z), yaw: w.yaw };
    };
    const rad = Math.PI / 180, toes = (yaw: number, pitch: number) => V(Math.cos(yaw) * Math.cos(pitch), Math.sin(pitch), Math.sin(yaw) * Math.cos(pitch));
    if (cycle <= LIFT) { const pitch = rad * (long(j) * curve(cycle, LAND) + long(j + 2) * curve(cycle, ROLL)), at = set(j, pitch); return { ankle: at.ankle, toes: toes(at.yaw, pitch) }; }
    const q = (cycle - LIFT) / (1 - LIFT), next = long(j + 2), from = set(j, rad * next * ROLL.at(-1)![1]), to = set(j + 2, rad * next * LAND[0][1]), pitch = rad * next * (curve(q, SWING_OFF) + curve(q, SWING_ON));
    from.ankle.lerp(to.ankle, 0.85 * smooth(q, 0, 1) + 0.15 * q).y += 0.05 * Math.sin(Math.PI * q) * smooth(next, 0, 0.5);
    return { ankle: from.ankle, toes: toes(from.yaw + near(to.yaw - from.yaw) * smooth(q, 0, 1), pitch) };
  }) as [{ ankle: THREE.Vector3; toes: THREE.Vector3 }, { ankle: THREE.Vector3; toes: THREE.Vector3 }];
  const swing = -swap * Math.cos(Math.PI * beat) * full, side = -swap * Math.sin(Math.PI * beat) * full, twist = [-0.09 * swing, 0.07 * swing, 0.05 * side] as const; // 1 as the right heel strikes, 1 over the right foot
  const base = me.at.clone().addScaledVector(me.r, 0.022 * side), leg = 0.491 * H * 0.997;
  const room = feet.map(({ ankle }, i) => { const hip = base.clone().addScaledVector(spun(me, twist[0]), (i ? -1 : 1) * 0.092 * k); return ankle.y + Math.sqrt(leg ** 2 - Math.min(leg * 0.7, Math.hypot(ankle.x - hip.x, ankle.z - hip.z)) ** 2) - base.y; });
  const high = -Math.log([...room, 0.078 * k + leg].reduce((sum, h) => sum + Math.exp(-90 * h), 0)) / 90; // as high as the legs let the hips, without a jerk where one takes over from the other
  const spot = (fore: number, up: number, out: number) => base.clone().addScaledVector(me.f, fore).addScaledVector(me.r, out).setY(base.y + up), lean = 0.03 + 0.02 * full;
  const arm = (i: 0 | 1): THREE.Vector3 => { // against the leg of its side; the elbow bends as the hand comes forward
    const out = i ? -1 : 1, fore = -out * swing, a = 0.02 + 0.24 * fore, b = a + 0.24 + 0.14 * fore * full, turn = spun(me, twist[1]).multiplyScalar(out * 0.165 * k), hang = H * 0.186 * Math.cos(a) + H * 0.197 * Math.cos(b);
    return spot(lean + H * (0.186 * Math.sin(a) + 0.197 * Math.sin(b)), high + 0.299 * H - hang, out * 0.05 * k).add(turn);
  };
  return { hip: spot(0, high, 0), chest: spot(lean, high + 0.299 * H, -0.008 * side), head: spot(lean + 0.04, high + 0.299 * H + 0.2 * k, -0.01 * side), yaw: me.yaw, ankles: [feet[0].ankle, feet[1].ankle], wrists: [arm(0), arm(1)], toes: [feet[0].toes, feet[1].toes], twist, tall: 1 };
}
/** The way to the right of a body turned by `by`. */
const spun = ({ f, r }: { f: THREE.Vector3; r: THREE.Vector3 }, by: number) => r.clone().multiplyScalar(Math.cos(by)).addScaledVector(f, -Math.sin(by));
/** In the chair; `t` seconds since then, `sip` 0 to 1. */
function sitting(p: Plan, t: number, sip: number, H: number, ground: Ground): Body {
  const a = chair(p.seat), yaw = a + Math.PI, y = ground(COFFEE.x, COFFEE.z), k = (H * 1000) / TALL, right = V(-Math.sin(yaw), 0, Math.cos(yaw)), spot = (r: number, up: number, side: number) => { const q = polar(a, r); return V(q.x, y + up, q.z).addScaledVector(right, side); };
  const way = p.cupHand ? -1 : 1, reach = smooth(t, 0.15, GRAB) * (1 - smooth(t, GRAB + 0.05, HELD)), have = smooth(t, GRAB + 0.05, HELD), hip = CHAIR + 0.15, back = 0.3 - 0.1 * reach, torso = 0.3 * H, chest = spot(hip + torso * Math.sin(back), 0.46 + torso * Math.cos(back), way * 0.17 * reach);
  const head = chest.clone().add(spot(hip - 0.05, 0.2 * k, 0)).sub(spot(hip, 0, 0)), rest = (side: number) => spot(CHAIR - 0.06, 0.69, side * 0.3), mug = rest(way).lerp(spot(CHAIR - 0.12, 0.8, way * 0.2), have);
  mug.lerp(V(p.cup.x, y + p.cup.y + 0.03, p.cup.z).addScaledVector(right, -way * 0.05), reach).lerp(head.clone().add(spot(hip - 0.17, -0.09, way * 0.05)).sub(spot(hip, 0, 0)), sip);
  return { hip: spot(hip, 0.46, 0), chest, head, yaw, ankles: [spot(hip - 0.5, 0.078 * k, 0.13), spot(hip - 0.62, 0.078 * k, -0.15)], wrists: way > 0 ? [mug, rest(-1)] : [rest(1), mug], toes: [V(Math.cos(yaw), 0, Math.sin(yaw)), V(Math.cos(yaw), 0, Math.sin(yaw))], twist: [0, 0, 0], tall: 0 };
}
/** The body `u` seconds into the visit; going back `u` runs the other way, but the walker looks ahead. */
export function body(p: Plan, u: number, back: boolean, sip: number, riding: Body, H: number, ground: Ground): Body {
  const all = steps(p) + 1, beat = Math.min(all, Math.max(0, (u - OFF) * TEMPO)), up = walking(p, back ? all - beat : beat, back, H, ground), end = OFF + walked(p);
  if (u >= end) return blend(up, sitting(p, u - total(p), sip, H, ground), smooth(u, end, total(p)));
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
  const hips = pair((s) => b.hip.clone().addScaledVector(spun({ f, r }, b.twist[0]), s * 0.092 * k).add(V(0, s * 0.092 * k * b.twist[2], 0))), tops = pair((s) => b.chest.clone().addScaledVector(spun({ f, r }, b.twist[1]), s * 0.165 * k));
  const knees = pair((s, i) => joint(hips[i], b.ankles[i], 0.245 * H, 0.246 * H, f.clone().add(V(0, 0.4, 0)).addScaledVector(r, s * 5 * Math.max(0, -b.ankles[i].clone().sub(hips[i]).dot(f) - 0.05)))) /* a leg drawn back over the saddle opens to the side */, elbows = pair((s, i) => joint(tops[i], b.wrists[i], UPPER_ARM * H, FOREARM * H, f.clone().multiplyScalar(-0.5).addScaledVector(r, s * 0.15).add(V(0, -1, 0))));
  const reach = (from: THREE.Vector3, to: THREE.Vector3, most: number) => { const d = to.clone().sub(from); return from.clone().add(d.clampLength(0, most)); }; // a hand never leaves its arm
  return [...hips, ...tops, b.head, ...knees, ...pair((_, i) => reach(hips[i], b.ankles[i], 0.491 * H)), ...elbows, ...pair((_, i) => reach(tops[i], b.wrists[i], (UPPER_ARM + FOREARM) * H))];
}
/** The body of a rider on level pedals whose joints are known. */
export function known(j: readonly THREE.Vector3[], yaw: number): Body {
  const mid = (a: number, b: number) => j[a]!.clone().add(j[b]!).multiplyScalar(0.5);
  return { hip: mid(0, 1), chest: mid(2, 3), head: j[4]!.clone(), yaw, ankles: [j[7]!.clone(), j[8]!.clone()], wrists: [j[11]!.clone(), j[12]!.clone()], toes: [V(Math.cos(yaw), 0, Math.sin(yaw)), V(Math.cos(yaw), 0, Math.sin(yaw))], twist: [0, 0, 0], tall: 0 };
}

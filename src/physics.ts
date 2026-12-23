// Riding model of the test drive. Metres, seconds, radians; x runs along the course, z to the right.
import { derived, points, type Base } from './geometry';
import { buildModel, type Cockpit } from './model3d';
import type { Rider } from './fit';

const G = 9.81, RIDER_KG = 75, BIKE_KG = 14, M = RIDER_KG + BIKE_KG;
const POWER = 900, DRAG = 0.8, ROLL = 6, GRIP = 0.85, RIPPLE = 0.6; // W, N·s²/m², N, m/s², pedalling force swings ±60 % around its mean
export const MAX_LEAN = 0.66, MAX_STEER = Math.PI / 4;
export const TORSO = 0.3, UPPER_ARM = 0.186, FOREARM = 0.197; // shares of body height
type Pt = { x: number; y: number };
const rad = (d: number) => (d * Math.PI) / 180, clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));

export type Pose = { hip: Pt; shoulder: Pt; hand: Pt & { z: number; sweep: number } };
/** Where the rider sits, mm from the bottom bracket; hand.z is half the distance between the hands, hand.sweep the grip's angle to the bike's cross axis. */
export function pose(base: Base, rider: Rider, cockpit?: Cockpit): Pose {
  const parts = buildModel(base, rider, cockpit), H = rider.height * 10;
  const saddle = parts.find((x) => x.kind === 'saddle')!, bar = parts.find((x) => x.kind === 'bar')!;
  const drop = bar.style === 'road' || bar.style === 'gravel', z = bar.width / 2 - (drop ? 0 : 65), sweep = Math.tan(rad(bar.backsweep));
  const hip = { x: saddle.top[0], y: saddle.top[1] + 90 };
  const hand = { x: bar.center[0] + (drop ? bar.reach : bar.style === 'moloko' ? 64 - sweep * (z - 191) : -sweep * (z - 60)), y: bar.center[1] + 20 + bar.rise, z, sweep: drop ? Math.PI / 2 : rad(bar.backsweep) };
  // shoulder: torso from the hip, slightly bent arms from the hands
  const torso = TORSO * H, arm = 0.94 * (UPPER_ARM + FOREARM) * H, dx = hand.x - hip.x, dy = hand.y - hip.y, reach = clamp(Math.hypot(dx, dy), Math.abs(torso - arm) + 1, torso + arm - 1);
  const k = Math.atan2(dy, dx) + Math.acos((torso ** 2 + reach ** 2 - arm ** 2) / (2 * torso * reach));
  return { hip, shoulder: { x: hip.x + torso * Math.cos(k), y: hip.y + torso * Math.sin(k) }, hand };
}

export type Spec = { L: number; trail: number; b: number; h: number; omega: number; zeta: number };
/** b, h: centre of mass of rider and bike, ahead of the rear contact and above the ground. boost 1 = the model as it is, more = differences exaggerated. */
export function spec(base: Base, boost: number, rider: Rider, cockpit?: Cockpit): Spec {
  const p = points(base), d = derived(base), { hip, shoulder, hand } = pose(base, rider, cockpit);
  const mix = (a: { x: number; y: number }, b: { x: number; y: number }, t: number) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  const mass: [number, { x: number; y: number }][] = [ // share of body mass and where it sits: trunk with head, arms, legs
    [0.58 * RIDER_KG, mix(hip, shoulder, 0.68)], [0.1 * RIDER_KG, mix(shoulder, hand, 0.45)], [0.32 * RIDER_KG, { ...mix(hip, { x: 0, y: 0 }, 0.42), x: hip.x * 0.58 + 90 }],
    [BIKE_KG, { x: (p.rearAxle.x + p.frontAxle.x) / 2, y: 150 }],
  ];
  const cg = (c: 'x' | 'y') => mass.reduce((s, [m, q]) => s + m * q[c], 0) / M;
  const L = d.wheelbase / 1000, ratio = ((1146 / d.wheelbase) * (130 / (Math.max(0, d.trail) + 60))) ** boost; // 1 for the default Kona; tyres and arms act like 60 mm of extra trail
  // odd frames and riders of the constructor must stay rideable
  return { L, trail: d.trail / 1000, b: clamp((cg('x') - p.rearAxle.x) / 1000, 0.15 * L, 0.85 * L), h: Math.max(0.5, (cg('y') - p.groundY) / 1000), omega: clamp(4.6 * ratio, 1.2, 12), zeta: clamp(0.85 * (Math.max(20, d.trail) / 70) ** (0.35 * boost), 0.45, 1.5) };
}

/** What the geometry gives, in numbers. */
export const climbLimit = (s: Spec) => s.b / (s.h * (1 + RIPPLE)); // grade at which the front wheel starts to lift
/** Hardest braking in m/s²: the tyres' grip, or less when the rear wheel would lift first. */
export const braking = (s: Spec) => G * Math.min(GRIP, 0.95 * (s.L - s.b) / s.h);
export const stopping = (s: Spec, v: number) => v ** 2 / (2 * braking(s));
export const turnRadius = (s: Spec) => s.L / Math.tan(MAX_STEER);
/** Seconds to go from 25° on one side to 25° on the other. */
export function flipTime(s: Spec): number {
  let lean = -MAX_LEAN, rate = 0, from = 0;
  for (let t = 0; t < 6; t += 0.002) {
    rate += (s.omega ** 2 * (MAX_LEAN - lean) - 2 * s.zeta * s.omega * rate) * 0.002;
    lean += rate * 0.002;
    if (!from && lean > -rad(25)) from = t;
    if (lean > rad(25)) return t - from;
  }
  return Infinity;
}

// ---------- the course ----------
export type Gate = { x: number; z: number; half: number; fast: boolean };
const SLALOM: Gate[] = Array.from({ length: 8 }, (_, i) => ({ x: 40 + i * 15, z: i % 2 ? 1.9 : -1.9, half: 1.15, fast: false }));
export const RAMP = 175, TOP = 232, DROP = 254, FOOT = 366, LINE = 396, END = 440, MAX_GRADE = 0.36;
const SWEEPS: Gate[] = Array.from({ length: 4 }, (_, i) => ({ x: 274 + i * 28, z: i % 2 ? 2.2 : -2.2, half: 1.4, fast: true }));
export const GATES = [...SLALOM, ...SWEEPS];
export const smooth = (x: number, a: number, b: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const grade = (x: number) => MAX_GRADE * smooth(x, RAMP, RAMP + 36) * (1 - smooth(x, TOP - 9, TOP)) - 0.135 * smooth(x, DROP, DROP + 12) * (1 - smooth(x, FOOT - 14, FOOT));
/** 0 on the gravel road, 1 on the footpath the slalom follows between the trees. */
export const narrow = (x: number) => smooth(x, 22, 35) * (1 - smooth(x, 148, 162));
/** Middle of the track: the path winds through the slalom gates, the road is straight. */
export function middle(x: number): number {
  const i = SLALOM.findIndex((g) => g.x > x), b = SLALOM[i] ?? { x: 160, z: 0 }, a = i < 0 ? SLALOM.at(-1)! : SLALOM[i - 1] ?? { x: 25, z: 0 };
  return a.z + (b.z - a.z) * smooth(x, a.x, b.x);
}
export const TRUNK = 0.42; // half a bar and half a trunk, m
/** A trunk in the way: the bike glances off to the nearer side and loses its speed. */
export function bump(o: State, trunks: readonly { x: number; z: number }[]) {
  for (const t of trunks) {
    const dx = o.x - t.x, dz = o.z - t.z;
    if (Math.hypot(dx, dz) >= TRUNK) continue;
    o.z = t.z + (dz < 0 ? -1 : 1) * Math.sqrt(TRUNK ** 2 - dx ** 2);
    o.v = Math.min(o.v, 2);
    o.yaw *= 0.5;
    o.lean = o.leanRate = 0;
  }
}
const STEP = 0.25, table = [0];
for (let x = 0; x < 560; x += STEP) table.push(table.at(-1)! + grade(x + STEP / 2) * STEP);
export const height = (x: number) => { const i = clamp(x / STEP, 0, table.length - 1.001), k = Math.floor(i); return table[k]! + (table[k + 1]! - table[k]!) * (i - k); };

// ---------- one bike ----------
export type Keys = { steer: number; gas: number; brake: number };
export type State = { x: number; z: number; yaw: number; v: number; lean: number; leanRate: number; steer: number; lift: number; liftRate: number; crank: number; rolled: number; front: number; dip: number };
export const start = (): State => ({ x: 4, z: 0, yaw: 0, v: 0, lean: 0, leanRate: 0, steer: 0, lift: 0, liftRate: 0, crank: 0, rolled: 0, front: 0.4, dip: 0 });

export function step(o: State, s: Spec, keys: Keys, dt: number): void {
  const slope = Math.atan(grade(o.x) * Math.cos(o.yaw)), pull = M * G * Math.sin(slope);
  // the rider pushes as hard as the hill needs plus a margin to accelerate, up to their power
  // a wheel in the air makes the rider push less, which costs speed, and lean over the bar
  const ease = clamp(1 - (o.lift - 0.06) / 0.2), forward = 0.2 * clamp((o.lift - 0.03) / 0.12);
  const force = keys.gas * ease * Math.min(POWER / Math.max(o.v, 0.8), Math.max(0, pull) + 20 + (45 + 110 * clamp(1 - o.v / 5)) * clamp(1 - grade(o.x) / 0.15));
  const drag = o.v > 0.02 ? ROLL + DRAG * o.v ** 2 + keys.brake * braking(s) * M : 0;
  o.v = Math.max(0, o.v + ((force - drag - pull) / M) * dt);
  // lean follows the command as fast as the geometry lets it; how tight the bike turns then follows from the lean
  const straighten = keys.steer ? 0 : clamp(-o.yaw * 1.6, -0.5, 0.5); // hands off: both bikes drift back to the direction of the course
  const command = (keys.steer * MAX_LEAN + straighten) * clamp(o.v / 5);
  const accel = s.omega ** 2 * (command - o.lean) - 2 * s.zeta * s.omega * o.leanRate;
  o.leanRate += accel * dt;
  o.lean += o.leanRate * dt;
  const tightest = 1 / turnRadius(s), curve = o.v < 0.1 ? 0 : clamp((G * Math.tan(o.lean)) / o.v ** 2, -tightest, tightest);
  o.yaw += curve * o.v * dt;
  o.steer = Math.atan(curve * s.L * Math.cos(o.lean)) - clamp(0.012 * o.leanRate * Math.min(o.v, 6), -0.12, 0.12); // the bar first turns the other way
  o.x += o.v * Math.cos(o.yaw) * dt;
  o.z += o.v * Math.sin(o.yaw) * dt;
  // front wheel: held down by the weight ahead of the rear contact, lifted by the push at the rear tyre
  const c = Math.cos(o.lift), n = Math.sin(o.lift), arm = s.b + forward, b = arm * c - s.h * n, h = s.h * c + arm * n;
  const push = force * (1 + RIPPLE * Math.cos(2 * o.crank)), hold = M * G * Math.cos(slope) * b;
  o.front = (hold - push * h) / (s.L * M * G);
  o.liftRate += ((push * h - hold) / (M * (s.b ** 2 + s.h ** 2) * 1.1)) * dt;
  o.lift += o.liftRate * dt;
  if (o.lift <= 0) { o.lift = 0; o.liftRate = Math.max(0, o.liftRate); }
  if (keys.gas) o.crank += 2 * Math.PI * clamp(o.v / 5, 0.5, 1.5) * dt;
  o.rolled += o.v * dt;
  // rear wheel just off the ground when it, and not the grip, limits the braking
  o.dip += ((keys.brake && o.v > 1 && braking(s) < GRIP * G ? 0.05 : 0) - o.dip) * 7 * dt;
}

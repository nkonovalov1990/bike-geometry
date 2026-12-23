// Riding model of the test drive. Metres, seconds, radians; x runs along the course, z to the right.
import { DEFAULTS, derived, points, type Base } from './geometry';
import { balance, matrices, rider as hands, type Balance, type Hands, type Matrices } from './whipple';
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

export type Spec = { L: number; trail: number; b: number; h: number; lambda: number; bike: Matrices; hands: Hands };
/** b, h: centre of mass of rider and bike, ahead of the rear contact and above the ground. boost 1 = the model as it is, more = differences exaggerated. */
export function spec(base: Base, boost: number, rider: Rider, cockpit?: Cockpit): Spec {
  const p = points(base), d = derived(base), { hip, shoulder, hand } = pose(base, rider, cockpit);
  const mix = (a: { x: number; y: number }, b: { x: number; y: number }, t: number) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  const mass: [number, { x: number; y: number }][] = [ // share of body mass and where it sits: trunk with head, arms, legs
    [0.58 * RIDER_KG, mix(hip, shoulder, 0.68)], [0.1 * RIDER_KG, mix(shoulder, hand, 0.45)], [0.32 * RIDER_KG, { ...mix(hip, { x: 0, y: 0 }, 0.42), x: hip.x * 0.58 + 90 }],
    [BIKE_KG, { x: (p.rearAxle.x + p.frontAxle.x) / 2, y: 150 }],
  ];
  const cg = (c: 'x' | 'y') => mass.reduce((s, [m, q]) => s + m * q[c], 0) / M;
  const L = d.wheelbase / 1000, usual = derived(DEFAULTS), far = (x: number, k: number, lo: number, hi: number) => clamp(k + (x - k) * boost, lo, hi); // boost stretches the distance to the default Kona
  // odd frames and riders of the constructor must stay rideable
  const b = clamp((cg('x') - p.rearAxle.x) / 1000, 0.15 * L, 0.85 * L), h = Math.max(0.5, (cg('y') - p.groundY) / 1000);
  const w = far(L, usual.wheelbase / 1000, 0.7, 2.4), lambda = far(rad(90 - base.headAngle), rad(90 - DEFAULTS.headAngle), 0.05, 0.6), wheel = (r: number) => ({ r: r / 1000, m: 2, xx: 0.8 * (r / 1000) ** 2, yy: 1.6 * (r / 1000) ** 2 });
  const fork = mix(p.steerTop, p.frontAxle, 0.35);
  const bike = matrices({
    w, c: far(d.trail / 1000, usual.trail / 1000, 0, 0.25), lambda, rear: wheel(p.rearRadius), front: wheel(p.frontRadius),
    body: { x: (b / L) * w, h, m: M - 8, xx: 9.2, xz: 2.4, zz: 2.8 }, fork: { x: w - (p.frontAxle.x - fork.x) / 1000, h: (fork.y - p.groundY) / 1000, m: 4, xx: 0.059, xz: -0.0076, zz: 0.0071 },
  });
  return { L, trail: d.trail / 1000, b, h, lambda, bike, hands: hands(bike) };
}

/** What the geometry gives, in numbers. */
export const climbLimit = (s: Spec) => s.b / (s.h * (1 + RIPPLE)); // grade at which the front wheel starts to lift
/** Hardest braking in m/s²: the tyres' grip, or less when the rear wheel would lift first. */
export const braking = (s: Spec) => G * Math.min(GRIP, 0.95 * (s.L - s.b) / s.h);
export const stopping = (s: Spec, v: number) => v ** 2 / (2 * braking(s));
export const turnRadius = (s: Spec) => s.L / Math.tan(MAX_STEER);
/** Seconds to go from 25° on one side to 25° on the other at 20 km/h. */
export function flipTime(s: Spec): number {
  const o: Balance = { lean: 0, leanRate: 0, steer: 0, steerRate: 0 }, v = 20 / 3.6;
  let from = 0;
  for (let t = 0; t < 9; t += 1 / 480) {
    balance(o, s.bike, s.hands, v, t < 3 ? -MAX_LEAN : MAX_LEAN, 1 / 480);
    if (!from && t > 3 && o.lean > -rad(25)) from = t;
    if (o.lean > rad(25)) return t - from;
  }
  return Infinity;
}

// ---------- the course ----------
export type Gate = { x: number; z: number; half: number; fast: boolean };
const SLALOM: Gate[] = Array.from({ length: 8 }, (_, i) => ({ x: 40 + i * 15, z: (i % 2 ? 1 : -1) * 1.4, half: 1.3, fast: false }));
export const RAMP = 175, TOP = 232, DROP = 254, FOOT = 366, LINE = 396, END = 440, MAX_GRADE = 0.36;
const SWEEPS: Gate[] = Array.from({ length: 4 }, (_, i) => ({ x: 274 + i * 28, z: i % 2 ? 1.6 : -1.6, half: 1.5, fast: true }));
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
const heading = (x: number) => Math.atan(middle(x + 0.5) - middle(x - 0.5));
export const TRUNK = 0.42; // half a bar and half a trunk, m
/** A trunk in the way: the bike glances off to the nearer side and loses speed. */
export function bump(o: State, trunks: readonly { x: number; z: number }[]) {
  for (const t of trunks) {
    const dx = o.x - t.x, dz = o.z - t.z;
    if (Math.hypot(dx, dz) >= TRUNK) continue;
    o.z = t.z + (dz < 0 ? -1 : 1) * Math.sqrt(TRUNK ** 2 - dx ** 2);
    o.v = Math.max(Math.min(o.v, 3), o.v * 0.97);
    o.yaw = Math.sign(dz || 1) * 0.06 + heading(o.x); // back along the path, a little away from the trunk
    o.lean = o.leanRate = o.steer = o.steerRate = 0;
  }
}
const STEP = 0.25, table = [0];
for (let x = 0; x < 560; x += STEP) table.push(table.at(-1)! + grade(x + STEP / 2) * STEP);
export const height = (x: number) => { const i = clamp(x / STEP, 0, table.length - 1.001), k = Math.floor(i); return table[k]! + (table[k + 1]! - table[k]!) * (i - k); };

// ---------- one bike ----------
export type Keys = { steer: number; gas: number; brake: number };
export type State = { x: number; z: number; yaw: number; v: number; lean: number; leanRate: number; steer: number; steerRate: number; lift: number; liftRate: number; crank: number; rolled: number; front: number; dip: number } & Flight;
/** Only the bike park uses these. mid is the height halfway between the wheels, tip how far the bike is still turned from the ground after a landing, up how far the rider is out of the saddle; off… is where the jump began. flip and spin are what a trick has added to pitch and yaw, hands how far they are off the bar, showed for how long. */
export type Flight = { y: number; mid: number; vy: number; pitch: number; tip: number; air: number; top: number; offX: number; offZ: number; up: number; upRate: number; flip: number; flipRate: number; spin: number; spinRate: number; hands: number; showed: number };
/** What an arrow key asks for grows to full in 0.2 s and lets go faster. */
export function press(asked: number, held: number, dt: number): number {
  const rate = (held ? 5 : 8) * dt;
  return asked + clamp(held - asked, -rate, rate);
}
/** The rider's own skill: arrows choose a direction to the side of the track, the rider picks the lean for it in good time and straightens up when they are let go. Returns the lean to ask for, -1 to 1. */
export function guide(o: State, asked: number): number {
  const v = Math.max(o.v, 2), soon = o.yaw + ((G * Math.tan(o.lean + o.leanRate * 0.35)) / v) * 0.6; // a bike takes most of a second to answer; without the lean rate it weaves
  const home = clamp((middle(o.x) - o.z) * 0.05, -0.08, 0.08) * (1 - Math.abs(asked)); // no key: gently towards the middle
  return clamp(Math.atan((o.v * 3 * (heading(o.x + o.v * 0.6) * 0.6 + asked * 0.2 + home - soon)) / G) / MAX_LEAN, -1, 1) || 1e-6;
}
export const start = (): State => ({ x: 4, z: 0, yaw: 0, v: 0, lean: 0, leanRate: 0, steer: 0, steerRate: 0, lift: 0, liftRate: 0, crank: 0, rolled: 0, front: 0.4, dip: 0, y: 0, mid: 0, vy: 0, pitch: 0, tip: 0, air: 0, top: 0, offX: 0, offZ: 0, up: 0, upRate: 0, flip: 0, flipRate: 0, spin: 0, spinRate: 0, hands: 0, showed: 0 });

/** `ramp`: free riding on a slope of this angle, off the course: no direction to come back to, a sprint on the flat, and a bike too slow for a ramp rolls back. */
export function step(o: State, s: Spec, keys: Keys, dt: number, ramp?: number): void {
  const free = ramp !== undefined, slope = ramp ?? Math.atan(grade(o.x) * Math.cos(o.yaw)), pull = M * G * Math.sin(slope);
  // the rider pushes as hard as the hill needs plus a margin to accelerate, up to their power
  // a wheel in the air makes the rider push less, which costs speed, and lean over the bar
  const ease = clamp(1 - (o.lift - 0.06) / 0.2), forward = 0.2 * clamp((o.lift - 0.03) / 0.12) + 0.3 * clamp((0.37 - s.b) / 0.1) * clamp(Math.tan(slope) / 0.25); // the last part: who sits right above the rear wheel climbs out of the saddle, chest over the bar
  const pace = 1 - narrow(o.x) * clamp((o.v - 6) * 2); // no faster than 23 km/h between the trees
  const force = keys.gas * pace * ease * Math.min((free ? 1350 : POWER) / Math.max(o.v, 0.8), free ? Math.min(320, Math.max(200, pull + 60)) : Math.max(0, pull) + 20 + (45 + 110 * clamp(1 - o.v / 5)) * clamp(1 - grade(o.x) / 0.15));
  const drag = Math.abs(o.v) > 0.02 ? ROLL + DRAG * o.v ** 2 + keys.brake * braking(s) * M + (o.v < 0 ? 90 : 0) : 0; // rolling back, a foot drags on the ground
  o.v = Math.max(free ? -2.5 : 0, o.v + ((force - drag * Math.sign(o.v) - pull) / M) * dt);
  // the player asks for a lean; the rider's hands bring the bike there by turning the bar, and the turn follows from the bar alone
  const aim = keys.steer || free ? 0 : clamp(-o.yaw * 0.5, -0.15, 0.15); // no key: the rider rolls out of the turn and gently looks back along the course
  const most = Math.min(MAX_LEAN, (o.v ** 2 * 0.5) / (G * s.L)); // slower than that the bar would have to turn too far
  const command = clamp(keys.steer * MAX_LEAN + aim, -most, most);
  for (let i = 0; i < 2; i++) balance(o, s.bike, s.hands, o.v, command, dt / 2);
  const tilt = Math.abs(o.lean) > 0.01 ? Math.tan(o.lean) / o.lean : 1; // the equations are for small angles: this restores tan(lean) = v² / (g · radius)
  o.yaw += (((o.v * o.steer + s.trail * o.steerRate * clamp(o.v)) * Math.cos(s.lambda)) / s.L) * tilt * dt;
  const level = free ? Math.cos(slope) : 1; // the hills of the course are gentle enough to ignore it
  o.x += o.v * level * Math.cos(o.yaw) * dt;
  o.z += o.v * level * Math.sin(o.yaw) * dt;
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

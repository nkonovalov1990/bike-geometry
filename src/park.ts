// The bike park at the end of the course: ramps, flight and landing, and the lanes other riders follow. Metres, seconds, radians, as in physics.ts.
import { MAX_LEAN, height, smooth, start, step, type Keys, type Spec, type State } from './physics';

const G = 9.81, POP = 0.8; // m/s a rider adds with the legs at the lip
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const PARK = { x0: 448, x1: 570, side: 43 }, FLOOR = height(PARK.x0);

// ---------- what stands there ----------
/** Starts at x, z and runs along the course, or against it when `back`. A rising curve, a table and a landing; `both`: the landing is a second take-off; `waves`: a row of rollers instead. */
export type Ramp = { x: number; z: number; back?: boolean; width: number; high: number; up: number; flat: number; down: number; wood?: boolean; both?: boolean; waves?: number };
const WAVE = 4.5;
const ramp = (x: number, z: number, high: number, up: number, flat: number, down: number, more: Partial<Ramp> = {}): Ramp => ({ x, z, width: 4, high, up, flat, down, ...more });
export const RAMPS: readonly Ramp[] = [
  // in the middle, straight ahead of the gate
  ramp(472, 0, 0.8, 3.2, 2.4, 4), ramp(499, 0, 1.4, 3.6, 4, 3.6, { width: 5, wood: true, both: true }),
  // inner lane: three dirt tables there, two wooden boxes back
  ramp(472, -13, 1.2, 4, 3.4, 5), ramp(493, -13, 1.6, 4.4, 4.4, 6), ramp(517, -13, 2, 4.8, 5.4, 6.8),
  ramp(533, 13, 1.4, 3.8, 4, 5, { back: true, wood: true }), ramp(507, 13, 1.8, 4.4, 5, 6, { back: true, wood: true }),
  // outer lane: rollers there, a box and the big one back
  { ...ramp(486, -27, 0.4, 0, 0, 0), waves: 9 },
  ramp(537, 27, 1.3, 3.8, 3.6, 5, { back: true, wood: true }), ramp(509, 27, 2.4, 5.4, 7, 8.5, { back: true, width: 5 }),
];
export const length = (r: Ramp) => (r.waves ? r.waves * WAVE : r.up + r.flat + r.down);
/** Width of the earth that slopes down beside a ramp; wooden ones have walls. */
export const skirt = (r: Ramp) => (r.wood ? 0 : 0.4 + r.high * 1.1);
/** Height of a ramp `s` metres from its start and `q` metres from its middle. */
export function profile(r: Ramp, s: number, q = 0): number {
  const across = Math.abs(q) - r.width / 2, all = length(r), wide = skirt(r);
  if (s <= 0 || s >= all || across > wide) return 0;
  const side = across > 0 ? 1 - smooth(across, 0, wide) : 1;
  if (r.waves) return r.high * 0.5 * (1 - Math.cos((2 * Math.PI * s) / WAVE)) * side;
  const t = (s - r.up - r.flat) / r.down;
  return r.high * side * (s < r.up ? (s / r.up) ** 2 : t <= 0 ? 1 : r.both ? (1 - t) ** 2 : 0.5 + 0.5 * Math.cos(Math.PI * t));
}

/** Two straights joined by half circles of radius r around x0 and x1. */
export type Lane = { r: number; x0: number; x1: number };
export const LANES: readonly Lane[] = [{ r: 13, x0: 466, x1: 541 }, { r: 27, x0: 478, x1: 541 }];
export const lap = (l: Lane) => 2 * (l.x1 - l.x0) + 2 * Math.PI * l.r;
export function lane({ r, x0, x1 }: Lane, at: number) {
  const straight = x1 - x0, bow = Math.PI * r, s = ((at % (2 * (straight + bow))) + 2 * (straight + bow)) % (2 * (straight + bow));
  if (s < straight) return { x: x0 + s, z: -r, yaw: 0, bend: 0 };
  if (s < straight + bow) { const a = (s - straight) / r; return { x: x1 + r * Math.sin(a), z: -r * Math.cos(a), yaw: a, bend: 1 / r }; }
  if (s < 2 * straight + bow) return { x: x1 - (s - straight - bow), z: r, yaw: Math.PI, bend: 0 };
  const a = (s - 2 * straight - bow) / r;
  return { x: x0 - r * Math.sin(a), z: r * Math.cos(a), yaw: Math.PI + a, bend: 1 / r };
}
/** Distance outside the lane's middle; negative inside the loop. */
const outside = (l: Lane, x: number, z: number) => Math.hypot(x - clamp(x, l.x0, l.x1), z) - l.r;
/** A bank of earth outside each half circle, open where the road comes in. */
export function berm(l: Lane, x: number, z: number): number {
  const past = Math.max(x - l.x1, l.x0 - x);
  if (past <= 0) return 0;
  const d = outside(l, x, z);
  return 1.2 * smooth(d, -0.2, 2.6) * (1 - smooth(d, 3, 5)) * smooth(past, 0.5, l.r * 0.5) * (x < l.x0 ? smooth(Math.abs(z), 4, 8) : 1);
}
/** How bare the earth is, 0 to 1: the lanes, the middle and the way in. */
export const bare = (x: number, z: number) => 1 - smooth(Math.min(...LANES.map((l) => Math.abs(outside(l, x, z))), Math.max(Math.abs(z) - 0.8, x - 530)), 1.5, 3.6);

const local = (r: Ramp, x: number, z: number): [number, number] => [r.back ? r.x - x : x - r.x, z - r.z];
/** Ground level in the park, metres of the world. */
export function surface(x: number, z: number): number {
  let h = 0;
  for (const r of RAMPS) h = Math.max(h, profile(r, ...local(r, x, z)));
  for (const l of LANES) h = Math.max(h, berm(l, x, z));
  return FLOOR + h;
}
/** Tents and posts: round, r metres. */
export const TENTS: readonly { x: number; z: number; hue: string }[] = [{ x: 474, z: -38, hue: '#d8352f' }, { x: 482, z: -38.5, hue: '#f0ede4' }, { x: 524, z: 38, hue: '#148a8a' }, { x: 516, z: 38.5, hue: '#e0a020' }, { x: 556, z: -37, hue: '#2b5fd9' }];
export const SOLID: readonly { x: number; z: number; r: number }[] = [...TENTS.map(({ x, z }) => ({ x, z, r: 2.6 })), { x: PARK.x0 + 3, z: 4.6, r: 0.5 }, { x: PARK.x0 + 3, z: -4.6, r: 0.5 }];

// ---------- one bike ----------
export type Jump = { time: number; far: number; high: number };
/** Puts a bike on the ground where it is. */
export function enter(o: State, L: number) {
  const rear = surface(o.x, o.z), front = surface(o.x + L * Math.cos(o.yaw), o.z + L * Math.sin(o.yaw));
  o.pitch = Math.atan2(front - rear, L);
  o.mid = (rear + front) / 2;
  o.y = rear + L * Math.sin(Math.max(0, -o.tip)); // nose down: the rear wheel hangs above the ground
}
/** The rider stands up for ramps and flight, and the legs take the landing. */
function stand(o: State, dt: number) {
  const want = o.air || Math.abs(o.pitch) > 0.1 ? 1 : 0;
  o.upRate += (110 * (want - o.up) - 15 * o.upRate) * dt;
  o.up = clamp(o.up + o.upRate * dt, 0, 1.15);
}
/** After a move on the ground: follows it, or leaves it where it falls away faster than the bike can. */
function settle(o: State, L: number, dt: number) {
  const { mid, pitch, vy } = o;
  o.tip *= Math.exp(-11 * dt);
  enter(o, L);
  const now = (o.mid - mid) / dt;
  if (now < vy - 3 * G * dt && (vy > 0.6 || mid - o.mid > 0.15)) { // legs swallow gentler crests
    o.vy = vy + (pitch > 0.25 ? POP : 0);
    o.v *= Math.cos(pitch);
    o.mid = mid + o.vy * dt;
    o.pitch = pitch + o.tip;
    o.y = o.mid - (L / 2) * Math.sin(o.pitch);
    o.tip = 0;
    o.air = dt;
    o.top = o.mid;
    o.offX = o.x;
    o.offZ = o.z;
  } else o.vy = now;
}
/** Flight: nothing but gravity moves the bike, the rider only turns it under them. Returns the jump once it has landed. */
function fly(o: State, L: number, style: number, dt: number): Jump | undefined {
  const c = Math.cos(o.yaw), n = Math.sin(o.yaw);
  o.air += dt;
  o.vy -= G * dt;
  o.mid += o.vy * dt;
  o.x += o.v * c * dt;
  o.z += o.v * n * dt;
  o.top = Math.max(o.top, o.mid);
  const below = surface(o.x, o.z), ahead = surface(o.x + L * c, o.z + L * n), landing = o.vy < 0 && (o.mid - (below + ahead) / 2) / -o.vy < 0.35;
  o.pitch += (Math.atan2(o.vy, Math.max(o.v, 3)) * 0.85 - o.pitch) * 4 * dt;
  o.lean += ((landing ? 0 : style * 0.6) - o.lean) * 9 * dt; // the bike is laid aside for show and comes back in time
  o.steer += (-o.lean * 0.7 - o.steer) * 9 * dt;
  o.leanRate = o.steerRate = 0;
  o.rolled += o.v * dt;
  const half = (L / 2) * Math.sin(o.pitch), rear = o.mid - half - below, front = o.mid + half - ahead;
  o.y = o.mid - half;
  if (Math.min(rear, front) > 0 || (o.vy > 0 && o.air < 0.2)) return undefined;
  const pitch = o.pitch, jump = { time: o.air, far: Math.hypot(o.x - o.offX, o.z - o.offZ), high: o.top - FLOOR };
  o.air = 0;
  enter(o, L);
  const hit = o.v * Math.sin(o.pitch) - o.vy * Math.cos(o.pitch); // speed into the ground
  o.v = Math.max(0, o.v * Math.cos(o.pitch) + o.vy * Math.sin(o.pitch)) * (1 - 0.5 * clamp((hit - 5) / 6)); // a flat landing costs speed
  o.tip = clamp(pitch - o.pitch, -0.6, 0.6);
  o.vy = o.v * Math.sin(o.pitch);
  o.upRate -= 1.3 * Math.max(0, hit);
  enter(o, L);
  return jump;
}
/** Turns the bike away from something whose surface faces nx, nz. */
function deflect(o: State, nx: number, nz: number) {
  const c = Math.cos(o.yaw), n = Math.sin(o.yaw), into = c * nx + n * nz;
  if (into >= 0) return;
  const turn = Math.atan2(n - 1.25 * into * nz, c - 1.25 * into * nx) - o.yaw;
  o.yaw += turn - 2 * Math.PI * Math.round(turn / (2 * Math.PI));
  o.v *= 1 + 0.6 * into;
  o.lean = o.leanRate = o.steer = o.steerRate = 0;
}
/** Keeps the bike out of round things and inside the park. */
export function fend(o: State, things: readonly { x: number; z: number; r: number }[]) {
  for (const t of things) {
    const dx = o.x - t.x, dz = o.z - t.z, d = Math.hypot(dx, dz) || 1e-6;
    if (d >= t.r) continue;
    o.x = t.x + (dx / d) * t.r;
    o.z = t.z + (dz / d) * t.r;
    deflect(o, dx / d, dz / d);
  }
  if (o.x < PARK.x0) { o.x = PARK.x0; deflect(o, 1, 0); }
  if (o.x > PARK.x1) { o.x = PARK.x1; deflect(o, -1, 0); }
  if (Math.abs(o.z) > PARK.side) { const s = Math.sign(o.z); o.z = s * PARK.side; deflect(o, 0, -s); }
}
/** Lean to ask for, -1 to 1: what the arrows say or, with none pressed, whatever brings the bike straight onto the ramp it is already heading for. */
export function line(o: State, asked: number): number {
  if (Math.abs(asked) > 0.05 || o.v < 2) return asked;
  for (const r of RAMPS) for (const back of r.both ? [false, true] : [!!r.back]) {
    const [s, q] = local(r, o.x, o.z), to = back === !!r.back ? s : length(r) - s, off = o.yaw - (back ? Math.PI : 0), yaw = off - 2 * Math.PI * Math.round(off / (2 * Math.PI)), right = back ? -q : q;
    if (to < -26 || to > length(r) || Math.abs(right) > r.width / 2 + 2 || Math.abs(yaw) > 0.45) continue;
    const soon = yaw + ((G * Math.tan(o.lean + o.leanRate * 0.35)) / o.v) * 0.6;
    return clamp(Math.atan((o.v * 2.5 * ((to > -5 ? 0 : clamp((-right * 0.9) / o.v, -0.28, 0.28)) - soon)) / G) / MAX_LEAN, -1, 1);
  }
  return 0;
}
/** One step of the player's bike. */
export function roam(o: State, s: Spec, keys: Keys, dt: number): Jump | undefined {
  stand(o, dt);
  const x = o.x, z = o.z, c = Math.cos(o.yaw), n = Math.sin(o.yaw), front = surface(x + s.L * c, z + s.L * n), rear = surface(x, z);
  let jump: Jump | undefined;
  if (o.air) {
    jump = fly(o, s.L, keys.steer, dt);
    if (o.air || Math.max(surface(o.x, o.z) - rear, surface(o.x + s.L * c, o.z + s.L * n) - front) < 0.3) return jump;
  } else {
    step(o, s, { ...keys, steer: line(o, keys.steer) }, dt, o.pitch);
    o.yaw += keys.steer * 0.7 * clamp(o.v / 3) * dt; // hips turn the bike at once, while it is still falling into the lean: a whole park asks for tighter lines than a road
  }
  if (Math.max(surface(o.x, o.z) - rear, surface(o.x + s.L * Math.cos(o.yaw), o.z + s.L * Math.sin(o.yaw)) - front) > 0.3) { // the wall of a wooden ramp
    const wall = RAMPS.find((r) => r.wood && Math.abs(z - r.z) < r.width / 2 + s.L + 0.2 && local(r, x, z)[0] > -s.L && local(r, x, z)[0] < length(r) + s.L);
    o.x = x;
    o.z = z;
    deflect(o, 0, Math.sign(z - (wall?.z ?? 0)) || 1);
    o.vy = 0;
    enter(o, s.L);
    return jump;
  }
  if (!jump) settle(o, s.L, dt);
  if (!keys.gas && Math.abs(o.pitch) > 0.1) level(o, dt);
  return jump;
}
/** Pedals come level when nobody turns them. */
function level(o: State, dt: number) {
  const a = (o.crank + Math.PI / 6) / Math.PI;
  o.crank += (Math.round(a) - a) * Math.PI * 9 * dt;
}

// ---------- the others ----------
export type Other = { o: State; L: number; lane: number; at: number; pace: number };
export function other(L: number, laneOf: number, at: number, pace: number): Other {
  const { x, z, yaw } = lane(LANES[laneOf]!, at), o: State = { ...start(), x, z, yaw, v: 6 };
  enter(o, L);
  return { o, L, lane: laneOf, at, pace };
}
/** One step along the lane: across the ground they are led, but speed, take-off and landing come from the ramps. */
export function cruise(p: Other, all: readonly Other[], me: State | undefined, dt: number) {
  const { o, L } = p, l = LANES[p.lane]!, whole = lap(l);
  stand(o, dt);
  if (o.air) { p.at += o.v * dt; fly(o, L, 0.5 * Math.sin(p.at * 0.07 + p.pace), dt); level(o, dt); return; }
  let want = p.pace;
  for (const q of all) if (q !== p && q.lane === p.lane) { const gap = (((q.at - p.at) % whole) + whole) % whole; if (gap < 9) want = Math.min(want, q.o.v * (gap / 9)); }
  if (me) { const dx = me.x - o.x, dz = me.z - o.z, ahead = dx * Math.cos(o.yaw) + dz * Math.sin(o.yaw), aside = Math.abs(dz * Math.cos(o.yaw) - dx * Math.sin(o.yaw)); if (ahead > 0 && ahead < 8 && aside < 1.2) want = Math.min(want, Math.max(0.8, me.v * 0.8)); }
  const ground = lane(l, p.at);
  if (p.lane === 1 && ground.yaw === 0) want = Math.min(want, 7.5); // rollers
  const push = clamp((want - o.v) * 1.5, -5, 2.4);
  o.v = Math.max(0.6, o.v + (push - G * Math.sin(o.pitch)) * dt);
  p.at = (p.at + o.v * Math.cos(o.pitch) * dt) % whole;
  const next = lane(l, p.at);
  o.x = next.x; o.z = next.z; o.yaw = next.yaw;
  o.lean += (Math.atan((o.v ** 2 * next.bend) / G) - o.lean) * 5 * dt;
  o.steer += (Math.atan(L * next.bend) - o.steer) * 5 * dt;
  o.rolled += o.v * dt;
  if (push > 0.2 && Math.abs(o.pitch) < 0.1) o.crank += 2 * Math.PI * clamp(o.v / 5, 0.5, 1.5) * dt; else level(o, dt);
  settle(o, L, dt);
}

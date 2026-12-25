// The bike park at the end of the course: ramps, flight and landing, and the lanes other riders follow. Metres, seconds, radians, as in physics.ts.
import { MAX_LEAN, height, smooth, start, step, type Keys, type Spec, type State } from './physics';
import { ARCHES, CREEK, GROVE, PUMP, ROCKS, built, paved, pits, track } from './zones';

const G = 9.81, POP = 0.8; // m/s a rider adds with the legs at the lip
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const PARK = { x0: 448, x1: 820, side: 104 }, FLOOR = height(PARK.x0), HILL = 13;
/** The land itself, metres above FLOOR: flat in the camp, a row of humps on each side with a field behind it, a hill at the end that is a hard climb and a fast way down, and a bowl behind the hill. */
export function hill(x: number, z: number): number {
  const a = Math.abs(z), top = smooth(x, 578, 652);
  return HILL * top * (1 - 0.78 * smooth(x, 684, 748)) * (1 - 0.3 * smooth(a, 30, 62) - 0.25 * smooth(a, 74, 104)) + 4 * smooth(x, 790, 822) + 2.2 * smooth(a, 44, 54) * (1 - smooth(a, 56, 66)) * smooth(x, 448, 462) * (1 - top) * (0.5 + 0.5 * Math.sin(x * 0.12));
}
/** The same with what is dug into it: the creek of the quarry and the bowl of the skate park. */
export const relief = (x: number, z: number) => hill(x, z) + pits(x, z);
const climb = (x: number, z: number, yaw: number) => Math.atan(hill(x + 0.5 * Math.cos(yaw), z + 0.5 * Math.sin(yaw)) - hill(x - 0.5 * Math.cos(yaw), z - 0.5 * Math.sin(yaw)));

// ---------- what stands there ----------
/** Starts at x, z and runs along the course, or against it when `back`. A rising curve, a table and a landing; `both`: the landing is a second take-off; `waves`: a row of rollers instead. Without `down` it ends in a drop; with `gap` there is nothing between take-off and landing; `over`: a bridge, level whatever is dug below it. */
export type Ramp = { x: number; z: number; back?: boolean; width: number; high: number; up: number; flat: number; down: number; wood?: boolean; stone?: boolean; gap?: boolean; over?: boolean; both?: boolean; waves?: number };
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
  // down the hill, all of them back towards the camp: the big one in the middle, a jump line, drops, rollers with a table
  ramp(625, 0, 2.8, 6.2, 9, 11, { back: true, width: 5 }),
  ramp(641, 16, 1.1, 4, 4.5, 6, { back: true }), ramp(617, 16, 1.6, 4.6, 6, 8.5, { back: true }),
  ramp(645, -38, 1.1, 4, 3, 0, { back: true, wood: true }), ramp(626, -38, 1.7, 4.5, 3, 0, { back: true, wood: true }), ramp(604, -38, 1.5, 4, 6, 7, { back: true, wood: true }),
  { ...ramp(648, 38, 0.45, 0, 0, 0, { back: true }), waves: 5 }, ramp(615, 38, 2.2, 5.4, 8, 9, { back: true, width: 5 }),
  // further out on the hill: two tables on the left, the longest flight of the park on the right
  ramp(642, -80, 1.2, 4, 4.5, 6, { back: true }), ramp(617, -80, 1.8, 4.8, 6.5, 8.5, { back: true }), ramp(628, 80, 3, 6.6, 10, 12, { back: true, width: 6 }),
  // the quarry on the left: over the creek there and back, the wide jump in the middle, a bridge beside it
  ramp(491, -96, 1.4, 4.2, 4, 5.6), ramp(514.6, -96, 1.8, 4.6, 5.4, 6.8, { gap: true }), ramp(542, -96, 1.9, 4.8, 5, 6.6),
  ramp(556, -70, 1.6, 4.4, 4.4, 6, { back: true }), ramp(529.4, -70, 1.8, 4.6, 5.4, 6.8, { back: true, gap: true }), ramp(503, -70, 1.2, 4, 3.4, 5, { back: true }),
  ramp(512.6, -83, 2.7, 6.2, 6.2, 9.5, { width: 5, gap: true }), ramp(516, -89.8, 0.35, 1.8, 8.6, 1.8, { width: 1.8, wood: true, over: true, both: true }),
  // the skate park on the right: long rollers there, boxes back, a quarter pipe at each end of the bowl
  { ...ramp(494, 70, 0.4, 0, 0, 0, { stone: true }), waves: 9 },
  ramp(556, 96, 1.4, 3.8, 4, 5, { back: true, stone: true }), ramp(532, 96, 2, 4.8, 5.6, 6.6, { back: true, stone: true, width: 5 }), ramp(505, 96, 1.2, 3.8, 3, 0, { back: true, stone: true }),
  ramp(549, 83, 1.7, 3, 2.4, 3.2, { stone: true, both: true, width: 8 }), ramp(501, 83, 1.7, 3, 2.4, 3.2, { back: true, stone: true, both: true, width: 8 }),
  // behind the hill, down into the bowl
  ramp(701, 0, 2.4, 6, 8, 10, { width: 5 }), ramp(718, -24, 1.5, 4.4, 5, 7), ramp(744, -24, 1.8, 4.6, 5, 6.6), ramp(768, 24, 1.1, 3.6, 3, 4.4, { back: true, wood: true }),
  ramp(697, -50, 1.5, 4, 3, 0, { wood: true }), ramp(716, -50, 1.3, 4, 3, 0, { wood: true }), ramp(704, 50, 2.6, 6, 9, 10, { width: 5 }),
];
export const length = (r: Ramp) => (r.waves ? r.waves * WAVE : r.up + r.flat + r.down);
/** Width of the earth that slopes down beside a ramp; wooden ones have walls. */
export const skirt = (r: Ramp) => (r.wood || r.stone ? 0 : 0.4 + r.high * 1.1);
/** Height of a ramp `s` metres from its start and `q` metres from its middle. */
export function profile(r: Ramp, s: number, q = 0): number {
  const across = Math.abs(q) - r.width / 2, all = length(r), wide = skirt(r);
  if (s <= 0 || s >= all || across > wide) return 0;
  const side = across > 0 ? 1 - smooth(across, 0, wide) : 1;
  if (r.waves) return r.high * 0.5 * (1 - Math.cos((2 * Math.PI * s) / WAVE)) * side;
  if (!r.down) return r.high * smooth(s, 0, r.up);
  const t = (s - r.up - r.flat) / r.down;
  if (r.gap && s > r.up && t < 0) return 0;
  return r.high * side * (s <= r.up ? (s / r.up) ** 2 : t <= 0 ? 1 : r.both ? (1 - t) ** 2 : 0.5 + 0.5 * Math.cos(Math.PI * t));
}

/** Two straights joined by half circles of radius r around x0 and x1, the middle of the loop at z; `rolling`: rollers on the way there. */
export type Lane = { r: number; x0: number; x1: number; z: number; rolling?: boolean };
export const LANES: readonly Lane[] = [{ r: 13, x0: 466, x1: 541, z: 0 }, { r: 27, x0: 478, x1: 541, z: 0, rolling: true }, { r: 16, x0: 594, x1: 652, z: 0 }, { r: 24, x0: 716, x1: 772, z: 0 }, { r: 13, x0: 484, x1: 566, z: -83 }, { r: 13, x0: 484, x1: 566, z: 83, rolling: true }];
export const lap = (l: Lane) => 2 * (l.x1 - l.x0) + 2 * Math.PI * l.r;
export function lane({ r, x0, x1, z }: Lane, at: number) {
  const straight = x1 - x0, bow = Math.PI * r, s = ((at % (2 * (straight + bow))) + 2 * (straight + bow)) % (2 * (straight + bow));
  if (s < straight) return { x: x0 + s, z: z - r, yaw: 0, bend: 0 };
  if (s < straight + bow) { const a = (s - straight) / r; return { x: x1 + r * Math.sin(a), z: z - r * Math.cos(a), yaw: a, bend: 1 / r }; }
  if (s < 2 * straight + bow) return { x: x1 - (s - straight - bow), z: z + r, yaw: Math.PI, bend: 0 };
  const a = (s - 2 * straight - bow) / r;
  return { x: x0 - r * Math.sin(a), z: z + r * Math.cos(a), yaw: Math.PI + a, bend: 1 / r };
}
/** Distance outside the lane's middle; negative inside the loop. */
const outside = (l: Lane, x: number, z: number) => Math.hypot(x - clamp(x, l.x0, l.x1), z - l.z) - l.r;
/** A bank of earth outside each half circle, open where the way through the middle crosses it. */
export function berm(l: Lane, x: number, z: number): number {
  const past = Math.max(x - l.x1, l.x0 - x);
  if (past <= 0) return 0;
  const d = outside(l, x, z);
  return 1.2 * smooth(d, -0.2, 2.6) * (1 - smooth(d, 3, 5)) * smooth(past, 0.5, l.r * 0.5) * smooth(Math.abs(z - l.z), 4, 8);
}
/** How worn the land is, 0 to 1: the lanes, the middle, the lines down the hill on both sides, the way across its top and the ways between the humps to the fields. */
export function worn(x: number, z: number) {
  const a = Math.abs(z), off = [...LANES.map((l) => Math.abs(outside(l, x, z))), Math.max(a - 0.8, x - 790), Math.max(Math.abs(a - 38), 574 - x, x - 662), Math.max(Math.abs(a - 80), 580 - x, x - 662), Math.max(Math.abs(a - 50), 662 - x, x - 760), Math.max(Math.abs(x - 662) - 1, a - 80), Math.max(Math.abs(x - 458), 25 - a, a - 83), Math.max(Math.abs(a - 83), 458 - x, x - 471), Math.max(Math.abs(x - 563), 27 - a, a - 70)];
  return 1 - smooth(Math.min(...off), 1.5, 3.6);
}
/** The same with everything paved: nothing grows there. */
export const bare = (x: number, z: number) => Math.max(paved(x, z), worn(x, z));

const local = (r: Ramp, x: number, z: number): [number, number] => [r.back ? r.x - x : x - r.x, z - r.z];
/** Ground level in the park, metres of the world. */
export function surface(x: number, z: number): number {
  let h = 0;
  for (const r of RAMPS) { const up = profile(r, ...local(r, x, z)); h = Math.max(h, r.over && up ? up - pits(x, z) : up); }
  for (const l of LANES) h = Math.max(h, berm(l, x, z));
  return FLOOR + relief(x, z) + Math.max(h, built(x, z));
}
/** Tents and posts: round, r metres. */
export const TENTS: readonly { x: number; z: number; hue: string }[] = [{ x: 474, z: -38, hue: '#d8352f' }, { x: 482, z: -38.5, hue: '#f0ede4' }, { x: 524, z: 38, hue: '#148a8a' }, { x: 516, z: 38.5, hue: '#e0a020' }, { x: 556, z: -37, hue: '#2b5fd9' }, { x: 549, z: -77, hue: '#e0a020' }, { x: 744, z: 3, hue: '#148a8a' }];
/** Chairs around a fire, inside the inner lane where nobody rides. */
export const COFFEE = { x: 530, z: 6.2, r: 2.5 };
/** Five chairs stand at these angles, this far from the fire; tables in the gaps after chairs 1, 2 and 4, the other two gaps are the ways in. */
export const chair = (i: number) => 0.35 + (i * 2 * Math.PI) / 5, CHAIR = 1.75, TABLES = [1, 2, 4] as const, TABLE = { far: 1.72, high: 0.4 };
/** Trees left standing between the lines of the hill and around the bowl behind it. */
const row = (z: number, k: number, n: number, x0: number, gap: number) => Array.from({ length: n }, (_, i) => ({ x: x0 + i * gap + 2.5 * Math.sin(i * 5 + k), z: z + 2.2 * Math.sin(i * 7 + k * 2) }));
export const TREES: readonly { x: number; z: number }[] = [...[-52, -27, 27, 52].flatMap((z, k) => row(z, k, 9, 588, 9)), ...[-66, 66, -94, 94].flatMap((z, k) => row(z, k, 6, 598, 13)), ...[-37, 37].flatMap((z, k) => row(z, k, 8, 694, 14)), ...[64, 82].flatMap((z, k) => row(z, k + 3, 3, 692, 14)), ...GROVE];
export const SOLID: readonly { x: number; z: number; r: number }[] = [...TREES.map((t) => ({ ...t, r: 0.55 })), ...TENTS.map(({ x, z }) => ({ x, z, r: 2.6 })), ...ROCKS, ...ARCHES.flatMap(({ x, z, half }) => [-1, 1].map((s) => ({ x, z: z + s * half, r: 0.4 }))), COFFEE, { x: PARK.x0 + 3, z: 4.6, r: 0.5 }, { x: PARK.x0 + 3, z: -4.6, r: 0.5 }];

// ---------- one bike ----------
export type Jump = { time: number; far: number; high: number; trick: string; points: number };
/** What the rider does in the air: flip 1 backwards, -1 forwards; spin 1 to the right; hands 1 off the bar. */
export type Moves = { flip: number; spin: number; hands: number };
export const REST: Moves = { flip: 0, spin: 0, hands: 0 };
/** Speed at the moment of a fall; `wall`: the bike was stopped, the rider goes on over the bar. */
export type Crash = { x: number; y: number; z: number; wall: boolean };
export type Outcome = { jump?: Jump; crash?: Crash };
const TURN = 2 * Math.PI, BODY = 0.95, wrap = (a: number) => a - TURN * Math.round(a / TURN); // BODY: height of the point a flip turns about
/** Where the wheels are: heights, and how far ahead of the middle they lie along the bike. */
function wheels(o: State, L: number) {
  const a = (L / 2) * Math.sin(o.pitch), c = Math.cos(o.flip), s = Math.sin(o.flip), at = (x: number, y: number) => ({ along: x * c - y * s, y: o.mid + BODY + x * s + y * c });
  return { rear: at(-L / 2, -a - BODY), front: at(L / 2, a - BODY), head: at(0.1, 0.75) };
}
/** The rear wheel's contact and the direction of the bike, for drawing. */
export function stance(o: State, L: number) {
  const yaw = o.yaw + o.spin, { rear } = wheels(o, L), along = o.flip ? rear.along : -L / 2;
  return { x: o.x + (L / 2) * Math.cos(o.yaw) + along * Math.cos(yaw), y: o.flip ? rear.y : o.y, z: o.z + (L / 2) * Math.sin(o.yaw) + along * Math.sin(yaw), yaw, pitch: o.pitch + o.tip + o.flip };
}
/** Turns while a key asks for it; let go, the rider finishes the turn or comes back, whichever is nearer. */
function rotate(angle: number, rate: number, asked: number, dt: number): [number, number] {
  const home = TURN * Math.round(angle / TURN + 0.1 * Math.sign(rate)) - angle, want = asked ? asked * 7.4 : clamp(home * 10, -6, 6), next = rate + clamp(want - rate, -70 * dt, 70 * dt);
  return [angle + next * dt, next];
}
/** Name and points of a landed jump. */
function judge(o: State, far: number): [string, number] {
  const flips = Math.round(o.flip / TURN), spins = Math.abs(Math.round(o.spin / TURN)), names: string[] = [];
  if (flips) names.push(`${['', '', 'Двойной ', 'Тройной '][Math.min(3, Math.abs(flips))]}${flips > 0 ? 'бэкфлип' : 'фронтфлип'}`);
  if (spins) names.push(String(spins * 360));
  if (o.showed > 0.25) names.push('без рук');
  const trick = names.join(' + '), points = Math.abs(flips) * (flips > 0 ? 500 : 600) + spins * 400 + (o.showed > 0.25 ? Math.round(o.showed * 30) * 10 : 0);
  return [trick.charAt(0).toUpperCase() + trick.slice(1), Math.round(far) * 10 + points * Math.max(1, names.length)];
}
/** Puts a bike on the ground where it is. */
export function enter(o: State, L: number) {
  const rear = surface(o.x, o.z), front = surface(o.x + L * Math.cos(o.yaw), o.z + L * Math.sin(o.yaw));
  o.pitch = Math.atan2(front - rear, L);
  o.mid = (rear + front) / 2;
  o.y = rear + L * Math.sin(Math.max(0, -o.tip)); // nose down: the rear wheel hangs above the ground
}
/** On a ramp, not merely on the slope of the hill. */
const steep = (o: State) => Math.abs(o.pitch - climb(o.x, o.z, o.yaw)) > 0.1;
/** The rider stands up for ramps and flight, and the legs take the landing. */
function stand(o: State, dt: number) {
  const want = o.air || steep(o) ? 1 : 0;
  o.upRate += (110 * (want - o.up) - 15 * o.upRate) * dt;
  o.up = clamp(o.up + o.upRate * dt, 0, 1.15);
}
/** After a move on the ground: follows it, or leaves it where it falls away faster than the bike can. */
function settle(o: State, L: number, dt: number) {
  const { mid, pitch, vy } = o;
  o.tip *= Math.exp(-11 * dt);
  o.spin *= Math.exp(-9 * dt);
  o.hands *= Math.exp(-14 * dt);
  enter(o, L);
  const most = Math.abs(o.v) * Math.sin(Math.max(Math.abs(pitch), Math.abs(o.pitch))), now = clamp((o.mid - mid) / dt, -Infinity, most); // it rises no faster than it rides up the slope: a sudden turn beside a bank moves the wheels up at once, which is no speed
  if (now < vy - 3 * G * dt && (vy > 0.6 || mid - o.mid > 0.15)) { // legs swallow gentler crests
    o.vy = vy + (pitch > 0.25 ? POP : 0);
    o.v *= Math.cos(pitch);
    o.mid = mid + o.vy * dt;
    o.pitch = pitch + o.tip;
    o.y = o.mid - (L / 2) * Math.sin(o.pitch);
    o.tip = 0;
    o.air = dt;
    o.top = o.flip = o.flipRate = o.spin = o.spinRate = o.showed = 0;
    o.offX = o.x;
    o.offZ = o.z;
  } else o.vy = now;
}
/** Flight: nothing but gravity moves the bike, the rider only turns it. Returns the jump once it has landed, or the fall. */
function fly(o: State, L: number, moves: Moves, dt: number): Outcome | undefined {
  const c = Math.cos(o.yaw), n = Math.sin(o.yaw);
  o.air += dt;
  o.vy -= G * dt;
  o.mid += o.vy * dt;
  o.x += o.v * c * dt;
  o.z += o.v * n * dt;
  const below = surface(o.x, o.z), ahead = surface(o.x + L * c, o.z + L * n), landing = o.vy < 0 && (o.mid - (below + ahead) / 2) / -o.vy < 0.35;
  o.pitch += (Math.atan2(o.vy, Math.max(o.v, 3)) * 0.85 - o.pitch) * 4 * dt;
  o.top = Math.max(o.top, o.mid - (below + ahead) / 2);
  [o.flip, o.flipRate] = rotate(o.flip, o.flipRate, moves.flip, dt);
  [o.spin, o.spinRate] = rotate(o.spin, o.spinRate, moves.spin, dt);
  o.hands += (moves.hands - o.hands) * 11 * dt;
  if (o.hands > 0.7) o.showed += dt;
  o.lean += ((landing ? 0 : clamp(o.spinRate / 7.4, -1, 1) * 0.35) - o.lean) * 9 * dt; // into the spin, and level again in time
  o.steer += (-o.lean * 0.7 - o.steer) * 9 * dt;
  o.leanRate = o.steerRate = 0;
  o.rolled += o.v * dt;
  const { rear, front, head } = wheels(o, L), mx = o.x + (L / 2) * c, mz = o.z + (L / 2) * n, dx = Math.cos(o.yaw + o.spin), dz = Math.sin(o.yaw + o.spin), above = (p: { along: number; y: number }) => p.y - surface(mx + dx * p.along, mz + dz * p.along);
  o.y = rear.y;
  if (Math.min(above(rear), above(front), above(head)) > 0 || (o.air < 0.22 && (o.vy > 0 || above(front) > 0.7))) return undefined; // the rear wheel is still leaving the edge
  const pitch = o.pitch + wrap(o.flip), far = Math.hypot(o.x - o.offX, o.z - o.offZ), askew = Math.abs(wrap(o.spin)), crash: Crash = { x: o.v * c, y: o.vy, z: o.v * n, wall: false };
  enter(o, L);
  if (Math.abs(wrap(pitch - o.pitch)) > 0.95 || askew > 0.8 || o.hands > 0.55 || o.v * Math.sin(o.pitch) - o.vy * Math.cos(o.pitch) > 12.5) return { crash };
  const [trick, points] = judge(o, far), jump = { time: o.air, far, high: o.top, trick, points };
  o.air = o.flip = o.flipRate = o.spinRate = 0;
  o.spin = wrap(o.spin);
  const hit = o.v * Math.sin(o.pitch) - o.vy * Math.cos(o.pitch); // speed into the ground
  o.v = Math.max(0, o.v * Math.cos(o.pitch) + o.vy * Math.sin(o.pitch)) * (1 - 0.5 * clamp((hit - 5) / 6)); // a flat landing costs speed
  o.tip = clamp(pitch - o.pitch, -0.6, 0.6);
  o.vy = o.v * Math.sin(o.pitch);
  o.upRate -= 1.3 * Math.max(0, hit);
  enter(o, L);
  return { jump };
}
/** Turns the bike away from something whose surface faces nx, nz. Returns the speed of the blow. */
function deflect(o: State, nx: number, nz: number): number {
  const c = Math.cos(o.yaw), n = Math.sin(o.yaw), into = c * nx + n * nz;
  if (into >= 0) return 0;
  const blow = -into * o.v;
  const turn = Math.atan2(n - 1.25 * into * nz, c - 1.25 * into * nx) - o.yaw;
  o.yaw += turn - 2 * Math.PI * Math.round(turn / (2 * Math.PI));
  o.v *= 1 + 0.6 * into;
  o.lean = o.leanRate = o.steer = o.steerRate = 0;
  return blow;
}
const HARD = 5.5; // m/s into something solid that throws the rider
/** Keeps the bike out of round things and inside the park; a hard blow is a fall. */
export function fend(o: State, things: readonly { x: number; z: number; r: number }[]): Crash | undefined {
  let crash: Crash | undefined;
  for (const t of things) {
    const dx = o.x - t.x, dz = o.z - t.z, d = Math.hypot(dx, dz) || 1e-6;
    if (d >= t.r) continue;
    o.x = t.x + (dx / d) * t.r;
    o.z = t.z + (dz / d) * t.r;
    const was = { x: o.v * Math.cos(o.yaw), y: 0, z: o.v * Math.sin(o.yaw), wall: true };
    if (deflect(o, dx / d, dz / d) > HARD) crash = was;
  }
  if (o.x < PARK.x0) { o.x = PARK.x0; deflect(o, 1, 0); }
  if (o.x > PARK.x1) { o.x = PARK.x1; deflect(o, -1, 0); }
  if (Math.abs(o.z) > PARK.side) { const s = Math.sign(o.z); o.z = s * PARK.side; deflect(o, 0, -s); }
  return crash;
}
const CLASH = 4, TOUCH = 0.55; // m/s between two bikes that throws both riders; how near the hubs of two bikes come, m
/** Two riders on the same spot: pushed apart, and on the ground if they met hard. */
export function meet(a: State, La: number, b: State, Lb: number): { a: Crash; b: Crash } | 'touch' | undefined {
  if (Math.abs(a.mid - b.mid) > 1.2 || Math.hypot(a.x - b.x, a.z - b.z) > La + Lb + TOUCH) return undefined; // over their heads is fine
  let near = TOUCH, nx = 0, nz = 0;
  for (const s of [0, 0.5, 1]) for (const t of [0, 0.5, 1]) {
    const dx = a.x + s * La * Math.cos(a.yaw) - b.x - t * Lb * Math.cos(b.yaw), dz = a.z + s * La * Math.sin(a.yaw) - b.z - t * Lb * Math.sin(b.yaw), d = Math.hypot(dx, dz);
    if (d < near) { near = d; nx = dx / (d || 1); nz = dz / (d || 1); }
  }
  if (near === TOUCH) return undefined;
  const ax = a.v * Math.cos(a.yaw), az = a.v * Math.sin(a.yaw), bx = b.v * Math.cos(b.yaw), bz = b.v * Math.sin(b.yaw), blow = (bx - ax) * nx + (bz - az) * nz;
  a.x += nx * (TOUCH - near); a.z += nz * (TOUCH - near);
  if (blow > CLASH) { // equal weights: they swap a good half of the speed they met with
    const k = blow * 0.6;
    return { a: { x: ax + nx * k, y: Math.max(0, a.vy) + 1, z: az + nz * k, wall: false }, b: { x: bx - nx * k, y: Math.max(0, b.vy) + 1, z: bz - nz * k, wall: false } };
  }
  if (blow <= 0) return undefined;
  deflect(a, nx, nz);
  b.v *= 0.85;
  b.lean += Math.sign(nx * Math.sin(b.yaw) - nz * Math.cos(b.yaw)) * 0.2; // a shove from the side
  return 'touch';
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
  const on = track(o.x, o.z);
  if (!on || Math.abs(on.q) > 1.6) return 0;
  const way = Math.cos(o.yaw - on.yaw) < 0 ? -1 : 1, bend = on.way.ahead(on.s, o.v * 0.3 * way) * way, turn = o.yaw - on.yaw - (way < 0 ? Math.PI : 0), yaw = turn - TURN * Math.round(turn / TURN);
  if (Math.abs(yaw) > 0.7 || (on.way !== PUMP && bend)) return 0; // round the pump track the banks carry you, the bends of the trail are yours
  const soon = yaw + ((G * Math.tan(o.lean + o.leanRate * 0.35)) / o.v - o.v * bend) * 0.6;
  return clamp(Math.atan((o.v * (o.v * bend + 2.5 * (clamp((-on.q * way * 0.9) / o.v, -0.28, 0.28) - soon))) / G) / MAX_LEAN, -1, 1);
}
/** Legs that push the bike down the back of every roller, and arms that pull it round the banks: speed without pedalling, up to a point. */
function pumping(o: State, dt: number) {
  const on = o.v > 1 ? track(o.x, o.z) : undefined;
  if (on?.way === PUMP && Math.abs(on.q) < 2.6) o.v += (on.bend ? 0.7 : o.pitch < -0.04 ? 3 : 0) * clamp((6.6 - o.v) / 1.5) * dt;
}
/** One step of the player's bike. */
export function roam(o: State, s: Spec, keys: Keys, dt: number, moves = REST): Outcome | undefined {
  stand(o, dt);
  const x = o.x, z = o.z, c = Math.cos(o.yaw), n = Math.sin(o.yaw), front = surface(x + s.L * c, z + s.L * n), rear = surface(x, z);
  let done: Outcome | undefined;
  if (o.air) {
    done = fly(o, s.L, moves, dt);
    if (o.air || Math.max(surface(o.x, o.z) - rear, surface(o.x + s.L * c, o.z + s.L * n) - front) < 0.3) return done;
  } else {
    const steer = line(o, keys.steer), on = track(o.x, o.z);
    step(o, s, { ...keys, steer }, dt, o.pitch);
    if (!keys.brake) pumping(o, dt);
    if (on?.way === PUMP && Math.abs(keys.steer) < 0.05 && Math.abs(on.q) < 2.4 && o.v > 0) { // banks and rollers lead the wheels of who does not steer
      const way = Math.cos(o.yaw - on.yaw) < 0 ? -1 : 1, off = on.yaw + (way < 0 ? Math.PI : 0) - clamp(on.q * way * 0.35, -0.4, 0.4) - o.yaw, turn = off - TURN * Math.round(off / TURN);
      if (Math.abs(turn) < 0.9) o.yaw += (turn * 7 + o.v * on.bend * way) * dt;
    }
    if (pits(o.x, o.z) < -CREEK.water && o.z < 0) o.v *= Math.exp(-1.3 * dt); // water up to the hubs
    o.yaw += keys.steer * 0.7 * clamp(o.v / 3) * dt; // hips turn the bike at once, while it is still falling into the lean: a whole park asks for tighter lines than a road
  }
  if (Math.max(surface(o.x, o.z) - rear, surface(o.x + s.L * Math.cos(o.yaw), o.z + s.L * Math.sin(o.yaw)) - front) > 0.3) { // the wall of a wooden ramp
    const wall = RAMPS.find((r) => (r.wood || r.stone || r.gap) && Math.abs(z - r.z) < r.width / 2 + skirt(r) + s.L + 0.2 && local(r, x, z)[0] > -s.L - 0.2 && local(r, x, z)[0] < length(r) + s.L + 0.2), was = { x: o.v * Math.cos(o.yaw), y: Math.max(0, o.vy), z: o.v * Math.sin(o.yaw), wall: true };
    o.x = x;
    o.z = z;
    const s0 = wall ? local(wall, x, z)[0] : 0, on = wall ? undefined : track(x, z), side = on ? Math.sign(on.q) || 1 : 0;
    const end = wall && Math.abs(z - wall.z) < wall.width / 2 && (wall.gap ? s0 > wall.up - s.L - 0.2 && s0 < wall.up + wall.flat + s.L + 0.2 : !wall.down && s0 > length(wall) - 0.1); // the face of a drop or of a gap, ridden into from below
    const blow = end ? deflect(o, -Math.sign(Math.cos(o.yaw)), 0) : on ? deflect(o, -Math.sin(on.yaw) * side, Math.cos(on.yaw) * side) : deflect(o, 0, Math.sign(z - (wall?.z ?? 0)) || 1);
    if (blow > HARD) return { crash: was };
    o.air = o.flip = o.flipRate = o.spin = o.spinRate = 0;
    o.vy = 0;
    enter(o, s.L);
    return done;
  }
  if (!done) settle(o, s.L, dt);
  if (!keys.gas && steep(o)) level(o, dt);
  return done;
}
/** Pedals come level when nobody turns them. */
function level(o: State, dt: number) {
  const a = (o.crank + Math.PI / 6) / Math.PI;
  o.crank += (Math.round(a) - a) * Math.PI * 9 * dt;
}

// ---------- the others ----------
export type Other = { o: State; L: number; lane: number; at: number; pace: number; jumps: number; show?: number; fell?: number; off?: { x: number; z: number } };
export function other(L: number, laneOf: number, at: number, pace: number): Other {
  const { x, z, yaw } = lane(LANES[laneOf]!, at), o: State = { ...start(), x, z, yaw, v: 6 };
  enter(o, L);
  return { o, L, lane: laneOf, at, pace, jumps: Math.round(at) };
}
/** Is there a gap to clear on the lane within `far` metres? */
const GAPS = RAMPS.filter((r) => r.gap), leap = (l: Lane, at: number, far: number) => { if (GAPS.some((r) => Math.abs(Math.abs(r.z - l.z) - l.r) < 1)) for (let d = 0; d < far; d += 2) { const q = lane(l, at + d); if (GAPS.some((r) => { const [s, a] = local(r, q.x, q.z); return Math.abs(a) < 1 && s > 0 && s < r.up; })) return true; } return false; };
/** Back on the bike after a fall that ended at x, z: on the nearest piece of the lane with a run-up to the next ramp, from where they lay. */
export function remount(p: Other, x: number, z: number) {
  const l = LANES[p.lane]!, far = (at: number) => { const q = lane(l, at); return Math.hypot(q.x - x, q.z - z); };
  let best = p.at;
  for (let d = -12; d <= 12; d += 0.5) if (far(p.at + d) < far(best)) best = p.at + d;
  const rough = (at: number) => { const q = lane(l, at); return surface(q.x, q.z) - FLOOR - relief(q.x, q.z) > 0.05; };
  for (let d = 0; d < 80 && ([0, 2, 4, 6, 8].some((ahead) => rough(best + ahead)) || leap(l, best, 18)); d += 0.5) best -= 0.5;
  const whole = lap(l), q = lane(l, (p.at = ((best % whole) + whole) % whole)), far1 = Math.max(1, Math.hypot(x - q.x, z - q.z) / 3);
  p.off = { x: (x - q.x) / far1, z: (z - q.z) / far1 };
  Object.assign(p.o, { x: q.x + p.off.x, z: q.z + p.off.z, yaw: q.yaw, v: 1 });
  enter(p.o, p.L);
}
/** One step along the lane: across the ground they are led, but speed, take-off and landing come from the ramps. */
export function cruise(p: Other, all: readonly Other[], me: State | undefined, dt: number) {
  const { o, L } = p, l = LANES[p.lane]!, whole = lap(l);
  stand(o, dt);
  if (o.air) {
    if (o.air <= dt) { p.jumps++; p.show = o.vy > 5 ? p.jumps % 4 : 0; } // time enough for a whole turn
    const turning = o.air > 0.06 && Math.max(o.flip, o.spin) < 4.2, moves = { flip: Number(p.show === 1 && turning), spin: Number(p.show === 2 && turning), hands: Number(p.show === 3 && o.air > 0.15 && o.vy > -1.5) };
    p.at += o.v * dt;
    if (fly(o, L, moves, dt)?.crash) { o.air = o.flip = o.spin = o.vy = 0; p.fell = (p.fell ?? 0) + 1; } // they know what they are doing: tests watch that this never happens
    level(o, dt);
    return;
  }
  let want = p.pace;
  for (const q of all) if (q !== p && q.lane === p.lane) { const gap = (((q.at - p.at) % whole) + whole) % whole; if (gap < 9) want = Math.min(want, q.o.v * (gap / 9)); }
  if (me) { const dx = me.x - o.x, dz = me.z - o.z, ahead = dx * Math.cos(o.yaw) + dz * Math.sin(o.yaw), aside = Math.abs(dz * Math.cos(o.yaw) - dx * Math.sin(o.yaw)); if (ahead > 0 && ahead < 8 && aside < 1.2) want = Math.min(want, Math.max(0.8, me.v * 0.8)); }
  const ground = lane(l, p.at);
  if (l.rolling && ground.yaw === 0) want = Math.min(want, 7.5); // rollers
  const gap = leap(l, p.at, 14);
  if (gap) want = Math.max(want, 9.7); // no way back now: they put everything into it
  const slope = climb(o.x, o.z, o.yaw);
  if (slope > 0.05) want = Math.min(want, 5.5);
  const push = clamp((want - o.v) * 1.5, -5, o.v < 6 || gap ? 4.5 : 2.4) + G * Math.max(0, Math.sin(slope)); // they pedal against the hill, not against a ramp
  o.v = Math.max(steep(o) ? 3 : 0.6, o.v + (push - G * Math.sin(o.pitch)) * dt);
  p.at = (p.at + o.v * Math.cos(o.pitch) * dt) % whole;
  const next = lane(l, p.at);
  o.x = next.x; o.z = next.z; o.yaw = next.yaw;
  if (p.off) { const { off } = p, k = Math.exp(-0.8 * dt); o.x += off.x *= k; o.z += off.z *= k; if (Math.hypot(off.x, off.z) < 0.02) p.off = undefined; }
  o.lean += (Math.atan((o.v ** 2 * next.bend) / G) - o.lean) * 5 * dt;
  o.steer += (Math.atan(L * next.bend) - o.steer) * 5 * dt;
  o.rolled += o.v * dt;
  if (push > 0.2 && !steep(o)) o.crank += 2 * Math.PI * clamp(o.v / 5, 0.5, 1.5) * dt; else level(o, dt);
  settle(o, L, dt);
}

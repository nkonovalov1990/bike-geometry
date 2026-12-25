import { expect, it } from 'vitest';
import { MODELS } from './catalog';
import { DEFAULTS } from './geometry';
import { FLOOR, LANES, PARK, RAMPS, SOLID, cruise, enter, fend, lane, lap, length, meet, other, remount, roam, surface, type Jump, type Moves } from './park';
import { spec, start, type Keys, type State } from './physics';
import { GROVE, PUMP, TRAIL, WALKS, creekAt, inBowl, track } from './zones';

const DT = 1 / 120, rider = { height: 178 }, kona = spec(DEFAULTS, 1, rider), GAS: Keys = { steer: 0, gas: 1, brake: 0 };
const put = (more: Partial<State>, L = kona.L) => { const o = { ...start(), ...more }; enter(o, L); return o; };
let falls = 0;
function ride(o: State, seconds: number, keys = GAS, moves?: (o: State) => Moves) {
  const jumps: Jump[] = [];
  falls = 0;
  for (let t = 0; t < seconds; t += DT) {
    const done = roam(o, kona, keys, DT, moves?.(o));
    if (done?.jump) jumps.push(done.jump);
    if (done?.crash || fend(o, SOLID)) { falls++; break; }
    if (!o.flip) expect(o.y).toBeGreaterThan(surface(o.x, o.z) - 0.35);
  }
  return jumps;
}
it('every ramp throws a fast bike into the air and lets it land and ride on', () => {
  for (const r of RAMPS) if (!r.waves) {
    const d = r.back ? -1 : 1, o = put({ x: r.x - d * 5, z: r.z, yaw: r.back ? Math.PI : 0, v: r.gap ? 10.8 : 10 }), jumps = ride(o, 3.2), best = Math.max(...jumps.map((j) => j.far)), where = `ramp at ${r.x}, ${r.z}`;
    expect(falls, where).toBe(0);
    if (r.over) continue; // a bridge
    expect(best, where).toBeGreaterThan(2.5);
    expect(best, where).toBeLessThan(length(r) + 9);
    expect(Math.max(...jumps.map((j) => j.time)), where).toBeGreaterThan(r.down ? 0.5 : 0.4);
    expect(o.v, where).toBeGreaterThan(5);
    expect(Math.abs(o.z - r.z), where).toBeLessThan(1);
  }
}, 20000);
it('faster means farther; too slow rolls back and can start again', () => {
  const far = [7, 9, 11].map((v) => Math.max(...ride(put({ x: 512, z: -13, v }), 2.5).map((j) => j.far)));
  expect(far[0]!).toBeLessThan(far[1]!);
  expect(far[1]!).toBeLessThan(far[2]!);
  const o = put({ x: 516, z: -13, v: 1.5 });
  ride(o, 6, { steer: 0, gas: 0, brake: 0 });
  expect(o.x).toBeLessThan(517.5);
  expect(Math.abs(o.v)).toBeLessThan(0.4);
  ride(o, 2);
  expect(o.v).toBeGreaterThan(1);
});
it('with no arrow pressed the bike lines itself up with the ramp ahead', () => {
  const o = put({ x: 452, z: -11.4, yaw: 0.15, v: 7 });
  while (o.x < 475) roam(o, kona, GAS, DT);
  expect(Math.abs(o.z + 13)).toBeLessThan(1);
  expect(Math.abs(o.yaw)).toBeLessThan(0.15);
});
it('at a walking pace walls, tents and the edge of the park turn the bike away', () => {
  for (const [x, z, yaw] of [[505, -5, Math.PI / 2], [505, 5, -Math.PI / 2], [474, -33, -Math.PI / 2], [816, 20, 0], [452, 0, Math.PI], [540, 101, 1.2]] as const) {
    const o = put({ x, z, yaw, v: 3 });
    ride(o, 1.6, { ...GAS, gas: 0 });
    expect(falls, `${x} ${z}`).toBe(0);
    ride(o, 2);
    expect(o.x >= PARK.x0 && o.x <= PARK.x1 && Math.abs(o.z) <= PARK.side).toBe(true);
    expect(Object.values(o).every(Number.isFinite)).toBe(true);
    expect(o.v, `${x} ${z}`).toBeGreaterThan(1);
  }
});
it('arrows steer both ways round and let go keeps the direction', () => {
  const o = put({ x: 540, z: 0, v: 5 });
  ride(o, 1.5, { ...GAS, steer: 1 });
  const yaw = o.yaw;
  expect(yaw).toBeGreaterThan(0.5);
  ride(o, 0.8, { ...GAS, gas: 0 });
  const kept = o.yaw;
  ride(o, 0.8, { ...GAS, gas: 0 });
  expect(Math.abs(o.yaw - kept)).toBeLessThan(0.1);
});
it('lanes are closed and pass over the middle of their ramps', () => {
  for (const l of LANES) for (let s = 0; s < lap(l); s += 0.5) { const a = lane(l, s), b = lane(l, s + 0.5); expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeCloseTo(0.5, 1); }
  expect(lane(LANES[0]!, lap(LANES[0]!) + 3).x).toBeCloseTo(lane(LANES[0]!, 3).x);
});
it('riders circle for minutes, jump and turn in the air on every lap, never fall and never ride into each other', () => {
  const all = [[0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [2, 0], [2, 1], [3, 0], [4, 0], [4, 1], [5, 0], [5, 1]].map(([on, k], i) => other(spec(MODELS[(i * 37) % MODELS.length]!.base, 1, rider).L, on!, (k! * lap(LANES[on!]!)) / 3, 9.4 + (i % 4) * 0.2));
  const tricks = [0, 0, 0, 0], long = lap(LANES[2]!); let laps = 0;
  let flights = 0, highest = 0, strayed = 0, closest = 99;
  for (let t = 0; t < 400; t += DT) {
    for (const p of all) { const was = p.o.air; cruise(p, all, undefined, DT); if (p.o.air && !was) flights++; if (was && !p.o.air) tricks[p.show ?? 0]!++; if (p === all[5]) laps += (p.o.v * DT) / long; highest = Math.max(highest, p.o.mid - FLOOR); if (p.o.air) strayed = Math.max(strayed, Math.abs(Math.abs(p.o.z - LANES[p.lane]!.z) - LANES[p.lane]!.r)); }
    for (let i = 0; i < all.length; i++) for (let j = 0; j < i; j++) closest = Math.min(closest, Math.hypot(all[i]!.o.x - all[j]!.o.x, all[i]!.o.z - all[j]!.o.z));
  }
  expect(strayed).toBeLessThan(0.6);
  expect(closest).toBeGreaterThan(1.9);
  expect(flights).toBeGreaterThan(250);
  expect(tricks.every((n) => n > 10), String(tricks)).toBe(true);
  expect(all.map((p) => p.fell ?? 0)).toEqual(all.map(() => 0));
  expect(laps).toBeGreaterThan(8); // the climb does not stop them
  expect(highest).toBeLessThan(20);
}, 30000);

const big = (v = 11.5) => put({ x: 512, z: -13, v }), whole = (key: 'flip' | 'spin', way: number) => (o: State): Moves => ({ flip: 0, spin: 0, hands: 0, [key]: Math.abs(o[key]) < 4.6 ? way : 0 });
it('a whole turn is landed and named, half a turn is a fall', () => {
  for (const [key, way, name] of [['flip', 1, 'Бэкфлип'], ['flip', -1, 'Фронтфлип'], ['spin', 1, '360'], ['spin', -1, '360']] as const) {
    const plain = ride(big(), 2.5)[0]!, done = ride(big(), 2.5, GAS, whole(key, way));
    expect(falls, name).toBe(0);
    expect(done[0]!.trick).toBe(name);
    expect(done[0]!.points).toBeGreaterThan(plain.points + 300);
  }
  ride(big(), 2.5, GAS, () => ({ flip: 1, spin: 0, hands: 0 })); // never lets go
  expect(falls).toBe(1);
  ride(big(), 2.5, GAS, (o) => ({ flip: Number(o.air > 0.95), spin: 0, hands: 0 })); // too late
  expect(falls).toBe(1);
});
it('hands must be back on the bar in time; two tricks in one jump count for more', () => {
  const off = ride(big(), 2.5, GAS, (o) => ({ flip: 0, spin: 0, hands: Number(o.air > 0 && o.vy > -1) }));
  expect(off[0]!.trick).toBe('Без рук');
  ride(big(), 2.5, GAS, () => ({ flip: 0, spin: 0, hands: 1 }));
  expect(falls).toBe(1);
  const both = ride(big(), 2.5, GAS, (o) => ({ flip: Number(o.flip < 4.6), spin: Number(o.spin < 4.6), hands: 0 }));
  expect(both[0]!.trick).toBe('Бэкфлип + 360');
  expect(both[0]!.points).toBeGreaterThan(1700);
});
it('the hill can be climbed from a standstill and gives speed on the way down', () => {
  const up = put({ x: 574, z: -5, v: 0 });
  ride(up, 25, GAS);
  expect(falls).toBe(0);
  expect(up.x).toBeGreaterThan(655);
  const down = put({ x: 650, z: 8, yaw: Math.PI, v: 3 });
  for (let i = 0; i < 1200 && down.x > 585; i++) roam(down, kona, GAS, DT);
  expect(down.v).toBeGreaterThan(12);
});
it('riders who meet hard both fall, a brush only pushes, and over a head is free', () => {
  const L = kona.L, me = () => put({ x: 510, z: 0, v: 9 }), against = (more: Partial<State>) => put({ x: 510 + 2 * L + 0.4, z: 0, yaw: Math.PI, v: 6, ...more });
  const head = meet(me(), L, against({}), L);
  expect(head).toBeTypeOf('object');
  if (typeof head === 'object') { expect(head.a.x).toBeLessThan(2); expect(head.b.x).toBeGreaterThan(0); }
  const own = me();
  expect(meet(own, L, put({ x: 510, z: 0.4, v: 8.5, yaw: -0.1 }), L)).toBe('touch');
  expect(own.z).toBeLessThan(-0.1);
  expect(own.v).toBeGreaterThan(5);
  expect(meet(me(), L, { ...against({}), mid: FLOOR + 2 }, L)).toBeUndefined();
  expect(meet(me(), L, put({ x: 510, z: 1, v: 0 }), L)).toBeUndefined();
});
it('a rider who fell anywhere on a lane gets up and rides on', () => {
  for (const on of LANES.keys()) for (let at = 0; at < lap(LANES[on]!); at += 7) {
    const p = other(kona.L, on, at, 9.4), { x, z } = p.o;
    remount(p, x + 1.5, z - 1);
    expect(Math.hypot(p.o.x - x, p.o.z - z), `${on} ${at}`).toBeLessThan(50); // far enough back to clear the creek
    const from = p.at;
    for (let t = 0; t < 8; t += DT) cruise(p, [p], undefined, DT);
    expect((((p.at - from) % lap(LANES[on]!)) + lap(LANES[on]!)) % lap(LANES[on]!), `${on} ${at}`).toBeGreaterThan(15);
    expect(p.fell ?? 0, `${on} ${at}`).toBe(0);
    expect(Math.hypot(p.off?.x ?? 0, p.off?.z ?? 0)).toBeLessThan(0.1);
  }
}, 20000);
it('riding hard into a tent or a wall is a fall', () => {
  for (const [x, z, yaw] of [[474, -31, -Math.PI / 2], [505, 8, -Math.PI / 2], [632, -38, 0]] as const) { ride(put({ x, z, yaw, v: 9 }), 1.6); expect(falls, `${x}`).toBe(1); }
});
it('a bike pushed into the side of a ramp from anywhere is never thrown up faster than it rode', () => {
  const k = kona.L;
  for (const r of RAMPS) for (const side of [-1, 1]) for (const turn of [0.6, 1.1, Math.PI / 2, 2.2]) for (const v of [3, 6, 9]) {
    const o = put({ x: r.x + (r.back ? -1 : 1) * length(r) * 0.4, z: r.z + side * (r.width / 2 + 4), yaw: -side * turn, v }, k);
    let fastest = v;
    for (let t = 0; t < 2; t += DT) {
      const was = o.air;
      if (roam(o, kona, GAS, DT)?.crash || fend(o, SOLID)) break;
      if (o.air && !was) expect(o.vy, `ramp at ${r.x}, ${r.z} from ${side}, ${turn}, ${v} m/s`).toBeLessThan(0.8 * fastest + 0.8);
      fastest = Math.max(fastest, o.v);
    }
  }
}, 20000);

const COAST: Keys = { steer: 0, gas: 0, brake: 0 };
it('the pump track carries a bike round without pedals and without steering', () => {
  const p = PUMP.spots[0]!, o = put({ x: p.x, z: p.z, yaw: p.yaw, v: 4 });
  let laps = 0, was = 0;
  for (let t = 0; t < 80; t += DT) {
    expect(roam(o, kona, COAST, DT)?.crash).toBeUndefined();
    const on = track(o.x, o.z)!;
    expect(Math.abs(on.q)).toBeLessThan(1);
    if (on.s < was - 50) laps++;
    was = on.s;
  }
  expect(laps).toBe(2);
  expect(o.v).toBeLessThan(8);
});
it('the trail can be ridden to its end at 18 km/h, over the walkways and between the pines', () => {
  const p = TRAIL.spots[2]!, o = put({ x: p.x, z: p.z, yaw: p.yaw, v: 3 });
  let s = 0, t = 0;
  for (; t < 90 && s < TRAIL.long - 2; t += DT) {
    const on = track(o.x, o.z)!, to = TRAIL.spots.find((q) => q.s > on.s + 1 + o.v * 0.75) ?? TRAIL.spots.at(-1)!, a = Math.atan2(to.z - o.z, to.x - o.x) - o.yaw, off = a - 2 * Math.PI * Math.round(a / 2 / Math.PI);
    s = on.s;
    expect(roam(o, kona, { steer: Math.abs(off) > 0.08 ? Math.max(-1, Math.min(1, off * 2.5)) : 0, gas: Number(o.v < 5), brake: Number(o.v > 5.8) }, DT)?.crash ?? fend(o, SOLID), `at ${s}`).toBeUndefined();
  }
  expect(t).toBeLessThan(75);
  for (const tree of GROVE) expect(Math.min(...TRAIL.spots.map((q) => Math.hypot(q.x - tree.x, q.z - tree.z)))).toBeGreaterThan(2);
  expect(WALKS.length).toBeGreaterThan(3);
});
it('the wide jump over the creek is within reach of the run-up; who falls short gets out by the ford', () => {
  const o = put({ x: 466, z: -83, v: 4 });
  const jumps = ride(o, 9);
  expect(falls).toBe(0);
  expect(Math.max(...jumps.map((j) => j.far))).toBeGreaterThan(6.2);
  const wet = put({ x: creekAt(-76), z: -76, v: 0 });
  ride(wet, 8);
  expect(wet.x).toBeGreaterThan(530);
});
it('the bowl throws a fast bike out over its rim and lets a slow one roll back', () => {
  const fast = put({ x: 520, z: 83, v: 9 }), out = ride(fast, 4);
  expect(falls).toBe(0);
  expect(out.length).toBeGreaterThan(0);
  expect(inBowl(fast.x, fast.z)).toBeLessThan(0);
  const slow = put({ x: 534, z: 83, v: 3 });
  ride(slow, 4, COAST);
  expect(inBowl(slow.x, slow.z)).toBeGreaterThan(0);
});

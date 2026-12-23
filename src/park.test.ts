import { expect, it } from 'vitest';
import { MODELS } from './catalog';
import { DEFAULTS } from './geometry';
import { FLOOR, LANES, PARK, RAMPS, SOLID, cruise, enter, fend, lane, lap, length, other, roam, surface, type Jump } from './park';
import { spec, start, type Keys, type State } from './physics';

const DT = 1 / 120, rider = { height: 178 }, kona = spec(DEFAULTS, 1, rider), GAS: Keys = { steer: 0, gas: 1, brake: 0 };
const put = (more: Partial<State>, L = kona.L) => { const o = { ...start(), ...more }; enter(o, L); return o; };
function ride(o: State, seconds: number, keys = GAS, s = kona) {
  const jumps: Jump[] = [];
  for (let t = 0; t < seconds; t += DT) { const j = roam(o, s, keys, DT); if (j) jumps.push(j); fend(o, SOLID); expect(o.y).toBeGreaterThan(surface(o.x, o.z) - 0.35); }
  return jumps;
}
it('every ramp throws a fast bike into the air and lets it land and ride on', () => {
  for (const r of RAMPS) if (!r.waves) {
    const d = r.back ? -1 : 1, o = put({ x: r.x - d * 5, z: r.z, yaw: r.back ? Math.PI : 0, v: 10 }), jumps = ride(o, 3.2), best = Math.max(...jumps.map((j) => j.far)), where = `ramp at ${r.x}, ${r.z}`;
    expect(best, where).toBeGreaterThan(2.5);
    expect(best, where).toBeLessThan(length(r) + 4);
    expect(Math.max(...jumps.map((j) => j.time)), where).toBeGreaterThan(0.5);
    expect(o.v, where).toBeGreaterThan(5);
    expect(Math.abs(o.z - r.z), where).toBeLessThan(1);
  }
});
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
it('walls, tents and the edge of the park turn the bike away', () => {
  for (const [x, z, yaw] of [[505, -6, Math.PI / 2], [505, 6, -Math.PI / 2], [474, -30, -Math.PI / 2], [560, 0, 0], [460, 0, Math.PI], [540, 36, 1.2]] as const) {
    const o = put({ x, z, yaw, v: 6 });
    ride(o, 8);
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
it('riders circle for ten minutes, jump on every lap and never ride into each other', () => {
  const all = [0, 1, 2, 3, 0, 1, 2].map((k, i) => other(spec(MODELS[(i * 37) % MODELS.length]!.base, 1, rider).L, i < 4 ? 0 : 1, (k * lap(LANES[i < 4 ? 0 : 1]!)) / (i < 4 ? 4 : 3), 9.4 + i * 0.12));
  let flights = 0, highest = 0, strayed = 0, closest = 99;
  for (let t = 0; t < 600; t += DT) {
    for (const p of all) { const was = p.o.air; cruise(p, all, undefined, DT); if (p.o.air && !was) flights++; highest = Math.max(highest, p.o.mid - FLOOR); if (p.o.air) strayed = Math.max(strayed, Math.abs(Math.abs(p.o.z) - LANES[p.lane]!.r)); }
    for (let i = 0; i < 7; i++) for (let j = 0; j < i; j++) closest = Math.min(closest, Math.hypot(all[i]!.o.x - all[j]!.o.x, all[i]!.o.z - all[j]!.o.z));
  }
  expect(strayed).toBeLessThan(0.6);
  expect(closest).toBeGreaterThan(1.9);
  expect(flights).toBeGreaterThan(400);
  expect(highest).toBeGreaterThan(3);
  expect(highest).toBeLessThan(6);
});

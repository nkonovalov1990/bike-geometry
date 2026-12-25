import { Vector3 } from 'three';
import { expect, it } from 'vitest';
import { MODELS } from './catalog';
import { joint } from './figure';
import { plants } from './forest';
import { DEFAULTS } from './geometry';
import { GATES, LINE, TOP, braking, bump, MAX_LEAN, climbLimit, flipTime, guide, middle, press, smooth, spec, start, step, turnRadius, type Keys, type State } from './physics';

const rider = { height: 178 }, bike = (n: string) => MODELS.find((m) => m.name === n)!.base;
const kona = MODELS[0]!.base;
/** Rides the course by itself. Like a person, knows where the bike will be in 0.4 s and aims from there at a smooth line through the gates, 1.2 s ahead. */
function pilot(o: State): Keys {
  const lead = 0.4, turn = ((9.81 * Math.tan(o.lean)) / Math.max(o.v, 2)) * lead, x = o.x + o.v * lead, z0 = o.z + o.v * lead * Math.sin(o.yaw + turn / 2), yaw = o.yaw + turn;
  const at = x + Math.max(4, o.v * 1.2), next = GATES.findIndex((g) => g.x > at), b = GATES[next] ?? { x: at + 20, z: 0 }, a = GATES[next - 1] ?? { x: next ? GATES.at(-1)!.x : 15, z: next ? GATES.at(-1)!.z : 0 };
  const z = a.z + (b.z - a.z) * smooth(at, a.x, b.x), dx = at - x, side = (z - z0) * Math.cos(yaw) - dx * Math.sin(yaw), lean = Math.atan((2 * side * o.v ** 2) / dx ** 2 / 9.81);
  return { steer: Math.max(-1, Math.min(1, lean / MAX_LEAN)) || 1e-6, gas: Number(o.x < LINE), brake: Number(o.x >= LINE) };
}
it('geometry moves the ride the way it should', () => {
  const pacer = spec(bike('Surly Pacer 54'), 1, rider), dummy = spec(bike('Surly Big Dummy L'), 1, rider), k = spec(kona, 1, rider), slack = spec({ ...kona, headAngle: 66 }, 1, rider);
  expect(flipTime(pacer)).toBeLessThan(flipTime(k));
  expect(flipTime(k)).toBeLessThan(flipTime(slack));
  expect(flipTime(k)).toBeLessThan(flipTime(dummy));
  expect(climbLimit(dummy)).toBeGreaterThan(1.4 * climbLimit(k)); // long stays keep the front down
  expect(turnRadius(dummy)).toBeGreaterThan(turnRadius(pacer));
  expect(braking(pacer)).toBeLessThan(braking(k)); // short front centre: the rear wheel lifts sooner
  expect(flipTime(spec({ ...kona, headAngle: 66 }, 1.8, rider)) - flipTime(spec(kona, 1.8, rider))).toBeGreaterThan(flipTime(slack) - flipTime(k));
});
it('every bike of the catalogue rides without breaking', () => {
  for (const m of MODELS) {
    const s = spec(m.base, 1.8, rider), o = start();
    for (let i = 0; i < 120 * 12; i++) step(o, s, { steer: Math.sign(Math.sin(i / 90)), gas: 1, brake: 0 }, 1 / 120);
    expect(Object.values(o).every(Number.isFinite), m.name).toBe(true);
    expect(s.b > 0.2 && s.b < s.L && s.h > 0.7 && s.h < 1.4, `${m.name} b ${s.b} h ${s.h}`).toBe(true);
    expect(Math.abs(o.lean), m.name).toBeLessThan(1);
  }
}, 20000);
it('no bike of the catalogue loops over or gets stuck on the climb', () => {
  const stuck: string[] = [];
  for (const m of MODELS) {
    const s = spec(m.base, 1, rider), o = start(); let most = 0, t = 0;
    for (; o.x < LINE && t < 120; t += 1 / 120) { step(o, s, { steer: 0, gas: 1, brake: 0 }, 1 / 120); most = Math.max(most, o.lift); }
    expect(most, m.name).toBeLessThan(0.45);
    if (o.x < LINE) stuck.push(`${m.name} ${o.x.toFixed(0)} b${s.b.toFixed(2)} h${s.h.toFixed(2)}`);
  }
  expect(stuck).toEqual([]);
}, 20000);
it('a rider can clear the slalom, and the climb lifts the short bike only', () => {
  const trunks = plants().filter((p) => p.kind === 'pine' || p.kind === 'spruce');
  const run = (b: typeof kona) => {
    const s = spec(b, 1.8, rider), o = start(); let gates = 0, lifted = 0, hits = 0;
    for (let t = 0; o.x < LINE && t < 90; t += 1 / 120) { const x = o.x; step(o, s, pilot(o), 1 / 120); const v = o.v; bump(o, trunks); if (o.v < v) hits++; if (GATES.some((g) => x < g.x && o.x >= g.x && Math.abs(o.z - g.z) < g.half)) gates++; if (o.x < TOP && o.lift > 0.02) lifted += 1 / 120; }
    return { gates, lifted, hits };
  };
  const k = run(kona), d = run(bike('Surly Big Dummy L'));
  expect(k.gates).toBe(GATES.length);
  expect(k.hits).toBe(0); // the path between the trees is wide enough
  expect(k.lifted).toBeGreaterThan(0.5);
  expect(d.lifted).toBe(0);
}, 20000);
it('arrow keys are enough for the slalom: with quick, usual and slow reactions, on a short and a long bike', () => {
  const trunks = plants().filter((p) => (p.kind === 'pine' || p.kind === 'spruce') && Math.abs(p.z) < 6.2);
  for (const b of [kona, bike('Surly Big Dummy L')]) for (const [reaction, tolerance] of [[0.2, 0.3], [0.3, 0.5], [0.42, 0.6], [0, 99]] as const) { // the last one touches nothing
    const s = spec(b, 1.8, rider), o = start(), seen: number[] = []; let gates = 0, asked = 0, hits = 0;
    for (let t = 0; o.x < 160 && t < 60; t += 1 / 120) {
      const x = o.x, off = middle(o.x + o.v * 0.3) - o.z - o.v * 0.6 * Math.sin(o.yaw - Math.atan(middle(o.x + o.v * 0.3 + 0.5) - middle(o.x + o.v * 0.3 - 0.5)));
      seen.push(off > tolerance ? 1 : off < -tolerance ? -1 : 0);
      asked = press(asked, seen[seen.length - 1 - Math.round(reaction * 120)] ?? 0, 1 / 120);
      step(o, s, { steer: guide(o, asked), gas: 1, brake: 0 }, 1 / 120);
      const v = o.v; bump(o, trunks); if (o.v < v) hits++;
      if (GATES.some((g) => x < g.x && o.x >= g.x && Math.abs(o.z - g.z) < g.half)) gates++;
    }
    expect(gates, `reaction ${reaction}`).toBeGreaterThanOrEqual(7);
    expect(hits, `reaction ${reaction}`).toBeLessThan(20);
  }
}, 20000);
it('a held arrow takes the bike aside, a released one lets it run straight again', () => {
  const s = spec(kona, 1, rider), o = { ...start(), x: 162, v: 7 }; let asked = 0;
  const ride = (held: number, seconds: number) => { for (let i = 0; i < seconds * 120; i++) { asked = press(asked, held, 1 / 120); step(o, s, { steer: guide(o, asked), gas: 1, brake: 0 }, 1 / 120); } };
  ride(1, 1.5);
  expect(o.z).toBeGreaterThan(0.6);
  ride(0, 1.5);
  expect(Math.abs(o.yaw)).toBeLessThan(0.12);
  expect(Math.abs(o.lean)).toBeLessThan(0.12);
});
it('odd frames and riders of the constructor stay rideable', () => {
  for (const height of [100, 178, 230]) for (const b of [DEFAULTS, { ...DEFAULTS, chainstay: 330 }, { ...DEFAULTS, headAngle: 60, stack: 750 }, { ...DEFAULTS, reach: 250, headAngle: 80 }]) {
    const s = spec(b, 1.8, { height }), o = start();
    expect(braking(s)).toBeGreaterThan(1);
    for (let i = 0; i < 120 * 40; i++) step(o, s, { steer: 0, gas: 1, brake: 0 }, 1 / 120);
    expect(Object.values(o).every(Number.isFinite)).toBe(true);
    expect(o.lift).toBeLessThan(0.6);
  }
});
it('a limb keeps the length of its bones', () => {
  const a = new Vector3(0, 0, 0), b = new Vector3(300, -500, 20), k = joint(a, b, 400, 420, new Vector3(1, 0.4, 0));
  expect(k.distanceTo(a)).toBeCloseTo(400, 3);
  expect(k.distanceTo(b)).toBeCloseTo(420, 3);
  expect(k.x).toBeGreaterThan(150); // bent forward
});
it('turns as a real bike does: bar the other way first, then a steady turn, then upright', () => {
  const s = spec(kona, 1, rider), o = { ...start(), v: 6 };
  let counter = 0;
  const ride = (steer: number, seconds: number) => { for (let i = 0; i < seconds * 120; i++) { step(o, s, { steer, gas: 0, brake: 0 }, 1 / 120); o.v = 6; o.x = 10; if (i < 40) counter = Math.min(counter, o.steer); } };
  ride(1, 4);
  expect(counter).toBeLessThan(-0.02); // countersteer
  expect(o.lean).toBeCloseTo(MAX_LEAN, 1);
  const before = o.yaw;
  ride(1, 0.5);
  expect((o.yaw - before) / 0.5).toBeCloseTo((9.81 * Math.tan(o.lean)) / 6, 0); // the steady turn of a leaning bike
  ride(0, 1.5);
  expect(Math.abs(o.lean)).toBeLessThan(0.2); // key released: the bike rolls upright
});

import { expect, it } from 'vitest';
import { curve } from './figure';
import { ground, half, plants } from './forest';
import { FLOOR, LANES, PARK, RAMPS, SOLID, TREES, lane, lap, length, relief, surface } from './park';
import { GATES, bump, height, middle, narrow, start } from './physics';

it('nothing grows on the course or where the camera moves', () => {
  const all = plants();
  expect(all.length).toBeGreaterThan(2000);
  for (const p of all) if (p.x < PARK.x0 - 4) {
    const off = Math.abs(p.z - middle(p.x)), tree = ['spruce', 'pine', 'birch'].includes(p.kind) && p.size > 0.4, where = `${p.kind} at ${p.x}, ${p.z}`;
    expect(off, where).toBeGreaterThan(half(p.x));
    if (tree && p.x > 30 && p.x < 155) expect(off, where).toBeGreaterThan(p.kind === 'pine' ? 1.5 : 4.9); // the camera follows the path under the pines
    else if (tree) expect(p.z < -10 || p.z > 12.9, where).toBe(true);
  }
  expect(JSON.stringify(plants()) === JSON.stringify(all)).toBe(true); // the same forest every time
}, 20000);
it('the park is an open clearing that follows its hill: nothing grows on its ramps and lanes', () => {
  const inside = plants().filter((p) => p.x > PARK.x0 && p.x < PARK.x1 && Math.abs(p.z) < PARK.side), way = LANES.flatMap((l) => Array.from({ length: Math.ceil(lap(l)) }, (_, i) => lane(l, i)));
  expect(inside.length).toBeGreaterThan(1000);
  expect(inside.filter((p) => p.kind === 'pine').length).toBe(TREES.length);
  for (const t of TREES) {
    for (const r of RAMPS) expect(Math.abs(t.z - r.z) - r.width / 2 > 4 || Math.abs(t.x - r.x) > length(r) + 6).toBe(true);
    for (const w of way) expect(Math.hypot(w.x - t.x, w.z - t.z)).toBeGreaterThan(3);
  }
  for (const p of inside) if (p.kind !== 'pine') {
    expect(['grass', 'fern', 'flower']).toContain(p.kind);
    expect(surface(p.x, p.z)).toBe(FLOOR + relief(p.x, p.z));
    expect(Math.min(...way.map((w) => Math.hypot(w.x - p.x, w.z - p.z)))).toBeGreaterThan(1.2);
    expect(Math.min(...SOLID.map((t) => Math.hypot(p.x - t.x, p.z - t.z) - t.r))).toBeGreaterThan(0);
  }
  for (let x = PARK.x0; x < PARK.x1; x += 7) for (let z = -PARK.side; z <= PARK.side; z += 7) expect(ground(x, z)).toBeCloseTo(FLOOR + relief(x, z));
}, 30000);
it('the ground meets the road without a step', () => {
  for (const x of [0, 200, 300]) for (const z of [-9, -4.6, 0, 4.6, 9]) expect(ground(x, z)).toBe(height(x));
});
it('a profile passes through its points and stays between its ends', () => {
  const rows = [[0, 10], [0.5, 20], [1, 12]];
  expect([0, 0.5, 1, -1, 2].map((t) => curve(rows, t)[0])).toEqual([10, 20, 12, 10, 12]);
});
it('the path goes through every slalom gate and joins the road', () => {
  for (const g of GATES) if (!g.fast) { expect(middle(g.x)).toBeCloseTo(g.z); expect(narrow(g.x)).toBe(1); }
  for (const x of [0, 20, 165, 300]) { expect(middle(x)).toBeCloseTo(0); expect(narrow(x)).toBe(0); }
});
it('a trunk slows the bike, turns it aside and lets it go on', () => {
  const o = { ...start(), x: 9.7, z: 0.1, v: 8, lean: 0.4 };
  bump(o, [{ x: 10, z: 0 }]);
  expect(o.v).toBeLessThan(8);
  expect(o.yaw).toBeGreaterThan(0);
  expect(Math.hypot(o.x - 10, o.z)).toBeCloseTo(0.42);
  const free = { ...start(), x: 9, z: 0, v: 8 };
  bump(free, [{ x: 10, z: 0 }]);
  expect(free.v).toBe(8);
});

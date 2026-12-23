import { expect, it } from 'vitest';
import { JOINTS, limp, stiff, tumble, type Heap } from './fall';

const body = [[0, 1, 0.1], [0, 1, -0.1], [0.3, 1.45, 0.17], [0.3, 1.45, -0.17], [0.42, 1.7, 0], [0.35, 0.8, 0.1], [0.35, 0.8, -0.1], [0.1, 0.4, 0.1], [0.1, 0.4, -0.1], [0.45, 1.2, 0.25], [0.45, 1.2, -0.25], [0.7, 1.1, 0.3], [0.7, 1.1, -0.3]] as const;
const bike = [[0, 0.35, 0], [1.1, 0.35, 0], [0.8, 1.05, 0.3], [0.8, 1.05, -0.3]] as const;
const speed = (h: Heap) => Math.max(...h.knots.map((k) => Math.hypot(k.x - k.px, k.y - k.py, k.z - k.pz) * 120));
it('a fallen body and bike keep their bones, stay above the ground and come to rest', () => {
  expect(body.length).toBe(JOINTS.length);
  for (const v of [2, 8, 14]) for (const slope of [0, -0.25]) for (const h of [limp(body, () => [v, 3, 0.5]), stiff(bike, 0.35, 0.35, ([, y]) => [v, 2, (y - 0.9) * 4])]) {
    const ground = (x: number) => slope * Math.min(x, 25), from = h.knots[0]!.x;
    for (let t = 0; t < 120 * 5; t++) tumble(h, ground);
    for (const k of h.knots) { expect([k.x, k.y, k.z].every(Number.isFinite)).toBe(true); expect(k.y).toBeGreaterThan(ground(k.x)); }
    for (const l of h.links) if (!l.least) expect(Math.abs(Math.hypot(l.a.x - l.b.x, l.a.y - l.b.y, l.a.z - l.b.z) - l.long)).toBeLessThan(0.06);
    expect(h.knots[0]!.x - from).toBeGreaterThan(v * 0.15);
    expect(h.knots[0]!.x - from).toBeLessThan(45);
    expect(speed(h), `${v} ${slope} ${h.knots.length}`).toBeLessThan(1);
    expect(Math.max(...h.knots.map((k) => k.y - ground(k.x)))).toBeLessThan(1.2); // nobody lies in the air
  }
});

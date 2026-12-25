import { expect, it } from 'vitest';
import { CHAIR, COFFEE, TABLE, TABLES, chair, surface } from './park';
import { along, body, joints, known, plan, settled, total } from './stroll';

const L = 1.05, H = 1.78, DT = 1 / 60, at = (a: number, r: number) => ({ x: COFFEE.x + r * Math.cos(a), z: COFFEE.z + r * Math.sin(a) });
const bikes = Array.from({ length: 144 }, (_, i) => ({ ...at(i * 0.7, 2.6 + (i % 9) * 0.6), yaw: i * 1.3 })).filter((b) => [0, L].every((s) => { const x = b.x + s * Math.cos(b.yaw), z = b.z + s * Math.sin(b.yaw); return surface(x, z) === surface(COFFEE.x, COFFEE.z) && Math.hypot(x - COFFEE.x, z - COFFEE.z) > 2.5; }));

it('from wherever the bike stands the way leads to a chair, past the fire, the tables, the other chairs and the bike', () => {
  expect(bikes.length).toBeGreaterThan(80);
  for (const b of bikes) {
    const p = plan(b, L), end = along(p, p.long), c = Math.cos(b.yaw), n = Math.sin(b.yaw), where = JSON.stringify(b);
    expect(Math.hypot(end.x - at(chair(p.seat), 1.28).x, end.z - at(chair(p.seat), 1.28).z), where).toBeLessThan(0.01);
    expect(p.long, where).toBeLessThan(17);
    let room = 9; // metres left beyond what each thing needs
    for (let s = 0; s <= p.long; s += 0.05) {
      const q = along(p, s), far = (o: { x: number; z: number }) => Math.hypot(q.x - o.x, q.z - o.z), t = Math.min(L, Math.max(0, (q.x - b.x) * c + (q.z - b.z) * n));
      room = Math.min(room, far(COFFEE) - 1.2, ...TABLES.map((k) => far(at(chair(k + 0.5), TABLE.far)) - 0.44), ...[0, 1, 2, 3, 4].map((k) => far(at(chair(k), CHAIR)) - 0.44), s > 0.6 ? far({ x: b.x + t * c, z: b.z + t * n }) - 0.3 : 9);
    }
    expect(room, where).toBeGreaterThan(0);
  }
});
it('the body stays whole on the way there and back, no foot goes into the ground, nothing jumps', () => {
  const b = bikes[5]!, p = plan(b, L), ground = surface(COFFEE.x, COFFEE.z), f = [Math.cos(b.yaw), Math.sin(b.yaw)] as const, put = (along: number, up: number, side: number) => { const q = body(p, total(p), false, 0, undefined!, H, surface).hip.clone(); return q.set(b.x + along * f[0] - side * f[1], ground + up, b.z + along * f[1] + side * f[0]); };
  const riding = known([put(0.25, 0.95, 0.09), put(0.25, 0.95, -0.09), put(0.6, 1.35, 0.16), put(0.6, 1.35, -0.16), put(0.7, 1.55, 0), put(0, 0, 0), put(0, 0, 0), put(0.4, 0.35, 0.12), put(0.5, 0.5, -0.12), put(0, 0, 0), put(0, 0, 0), put(0.9, 1, 0.3), put(0.9, 1, -0.3)], b.yaw);
  for (const back of [false, true]) {
    let was: ReturnType<typeof joints> | undefined;
    for (let u = 0; u < settled(p) + (back ? 0 : 12); u += DT) {
      const now = body(p, u, back, 0, riding, H, surface), j = joints(now, H), long = (a: number, c: number) => j[a]!.distanceTo(j[c]!);
      for (const i of [0, 1]) {
        expect(long(i, 5 + i), `thigh ${u}`).toBeCloseTo(0.245 * H, 2);
        expect(long(2 + i, 9 + i), `arm ${u}`).toBeCloseTo(0.186 * H, 2);
        expect(long(5 + i, 7 + i), `shin ${u}`).toBeCloseTo(0.246 * H, 1);
        expect(long(9 + i, 11 + i), `forearm ${u}`).toBeCloseTo(0.197 * H, 1);
        expect(j[7 + i]!.y - ground, `foot ${u}`).toBeGreaterThan(0.07);
      }
      if (was) for (let i = 0; i < 13; i++) expect(j[i]!.distanceTo(was[i]!), `${back} joint ${i} at ${u} of ${total(p)}`).toBeLessThan(0.14);
      was = j;
    }
  }
});

import { expect, it } from 'vitest';
import { CHAIR, COFFEE, TABLE, TABLES, chair, surface } from './park';
import { along, body, joints, known, plan, settled, total } from './stroll';

const L = 1.05, H = 1.78, DT = 1 / 60, at = (a: number, r: number) => ({ x: COFFEE.x + r * Math.cos(a), z: COFFEE.z + r * Math.sin(a) });
const bikes = Array.from({ length: 144 }, (_, i) => ({ ...at(i * 0.7, 2.6 + (i % 9) * 0.6), yaw: i * 1.3 })).filter((b) => [0, L].every((s) => { const x = b.x + s * Math.cos(b.yaw), z = b.z + s * Math.sin(b.yaw); return surface(x, z) === surface(COFFEE.x, COFFEE.z) && Math.hypot(x - COFFEE.x, z - COFFEE.z) > 2.5; }));

it('from wherever the bike stands the way leads to a chair, past the fire, the tables, the other chairs and the bike', () => {
  const wound: number[] = [];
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
    for (const back of [false, true]) for (const beat of [0.6, total(p) - 3.4]) { // setting off and coming to stand the legs do not cross, wherever the turn leads
      const b = body(p, 1.3 + beat, back, 0, undefined!, H, () => 0), out = b.ankles[0].clone().sub(b.ankles[1]);
      expect(out.z * Math.cos(b.yaw) - out.x * Math.sin(b.yaw), `${where} ${back} ${beat}`).toBeGreaterThan(-0.12);
    }
    for (let u = 1.3, end = total(p) - 1.5; u < end; u += 0.2) for (const back of [false, true]) { // no leg is wound up: a foot never points far from where the body faces
      const b = body(p, u, back, 0, undefined!, H, () => 0);
      for (const t of b.toes) if (Math.hypot(t.x, t.z) > 0.7) wound.push(Math.acos(Math.min(1, (t.x * Math.cos(b.yaw) + t.z * Math.sin(b.yaw)) / Math.hypot(t.x, t.z))));
    }
  }
  wound.sort((a, b) => a - b);
  expect(wound[Math.floor(wound.length * 0.99)]! * 57.3).toBeLessThan(70);
}, 20000);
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
}, 20000);
it('they walk as people do: planted feet stay put, the knee is bent when the toes leave the ground, folds in the air and never goes aside, the hips rise and fall a little', () => {
  const way = { ...plan(bikes[5]!, L), path: Array.from({ length: 41 }, (_, i) => ({ x: i * 0.21, z: 0, s: i * 0.21 })), long: 8.4 }, flat = () => 0;
  for (const back of [false, true]) {
    const bend: number[] = [], hips: number[] = [], jerks: number[] = [];
    let slip = 0, both = 0, aside = 0, low = 1, off: number[] = [], n = 0, was: ReturnType<typeof body>[] = [];
    for (let u = 3.5; u < 6; u += DT) {
      const b = body(way, u, back, 0, undefined!, H, flat), j = joints(b, H), down = [0, 1].filter((i) => Math.abs(b.toes[i]!.y) < 1e-3 && b.ankles[i]!.y < 0.0781);
      for (const i of [0, 1]) bend.push(180 - (j[i]!.clone().sub(j[5 + i]!).angleTo(j[7 + i]!.clone().sub(j[5 + i]!)) * 180) / Math.PI);
      for (const i of [0, 1]) {
        const [hip, knee, ankle] = [j[i]!, j[5 + i]!, j[7 + i]!], t = 0.5, toe = b.ankles[i]!.y + 0.2 * b.toes[i]!.y - 0.078 * Math.hypot(b.toes[i]!.x, b.toes[i]!.z);
        aside = Math.max(aside, Math.abs(knee.z - hip.z - (ankle.z - hip.z) * t));
        low = Math.min(low, toe);
        if (b.toes[i]!.y < Math.sin((-50 * Math.PI) / 180) && b.ankles[i]!.y < 0.205) off.push(bend.at(i - 2)!); // up on the toes, about to leave
      }
      hips.push(b.hip.y);
      if (was[1]) for (const i of down) if (Math.abs(was[1].toes[i]!.y) < 1e-3) slip = Math.max(slip, b.ankles[i]!.distanceTo(was[1].ankles[i]!));
      if (was[1]) jerks.push(...[b.hip, ...b.ankles, ...b.wrists].map((p, k) => { const q = [was[1]!.hip, ...was[1]!.ankles, ...was[1]!.wrists][k]!, r = [was[0]!.hip, ...was[0]!.ankles, ...was[0]!.wrists][k]!; return p.clone().add(r).addScaledVector(q, -2).length() / DT ** 2; }));
      if (b.ankles.every((a, i) => a.y < 0.17 && (j[7 + i]!.x - b.hip.x) ** 2 > 0.04)) both++;
      n++; was = [...was, b].slice(-2);
    }
    const seen = JSON.stringify({ aside, low, off: Math.min(...off), slip, bend: [Math.min(...bend), Math.max(...bend)], hips: Math.max(...hips) - Math.min(...hips), high: Math.max(...hips), jerk: Math.max(...jerks), both: both / n });
    expect(slip, seen).toBeLessThan(0.001);
    expect(aside, seen).toBeLessThan(0.02);
    expect(low, seen).toBeGreaterThan(-0.008);
    expect(Math.min(...off), seen).toBeGreaterThan(35);
    expect(Math.min(...bend), seen).toBeLessThan(14);
    expect(Math.max(...bend), seen).toBeGreaterThan(50);
    expect(Math.max(...bend), seen).toBeLessThan(75);
    expect(Math.max(...hips) - Math.min(...hips), seen).toBeGreaterThan(0.015);
    expect(Math.max(...hips) - Math.min(...hips), seen).toBeLessThan(0.055);
    expect(Math.max(...jerks), seen).toBeLessThan(80);
  }
}, 20000);

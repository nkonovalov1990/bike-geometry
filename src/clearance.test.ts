import { CatmullRomCurve3, LineCurve3, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { conflicts } from './fit';
import { MODELS } from './catalog';
import { isValid, type Base } from './geometry';
import { buildModel, type Part } from './model3d';
import { randomBike } from './random';
import { ROAD } from './testing';
import { decode, encode } from './url';

type Tube = Extract<Part, { kind: 'tube' }>;
type Wheel = Extract<Part, { kind: 'wheel' }>;

/** Smallest gap (mm) between a tube's surface and a tyre, sampled along the same curve the 3D view draws. */
function gap(t: Tube, w: Wheel): number {
  const pts = t.path.map((p) => new Vector3(...p));
  const curve = pts.length === 2 ? new LineCurve3(pts[0]!, pts[1]!) : new CatmullRomCurve3(pts, false, 'centripetal');
  let min = Infinity;
  for (let i = 0; i <= 400; i++) {
    const q = curve.getPointAt(i / 400);
    const rho = Math.hypot(q.x - w.center[0], q.y - w.center[1]);
    const r = t.r[0] + (t.r[1] - t.r[0]) * (i / 400);
    min = Math.min(min, Math.hypot(rho - w.rim / 2 - w.tire / 2, q.z) - w.tire / 2 - r);
  }
  return min;
}

const bikes: [string, Base][] = [['road', ROAD], ...MODELS.map((m): [string, Base] => [m.name, m.base]),
  ['Kona on 60 mm tyres', { ...MODELS[0]!.base, tireFront: 60, tireRear: 60 }],
  ['Strida on 20 × 2.4″', { ...MODELS.at(-1)!.base, rimFront: 406, rimRear: 406, tireFront: 60, tireRear: 60 }],
  ['Krampus on 26 × 4.3″', { ...MODELS[1]!.base, rimFront: 559, rimRear: 559, tireFront: 110, tireRear: 110 }]];
const expectClear = (b: Base) => {
  const parts = buildModel(b);
  const wheel = (id: string) => parts.find((p) => p.id === id) as Wheel;
  const gaps = (ids: string[], w: Wheel) => Object.fromEntries(ids.filter((id) => parts.some((p) => p.id === id)).map((id) => [id, +gap(parts.find((p) => p.id === id) as Tube, w).toFixed(1)]));
  const all = { ...gaps(['chainstayR', 'chainstayL', 'seatstayR', 'seatstayL', 'seatTube', 'rearTube', 'bottomTube'], wheel('rearWheel')), ...gaps(['forkR', 'forkL', 'downTube', 'forkTube', 'bottomTube'], wheel('frontWheel')) };
  expect(Object.keys(all).length).toBeGreaterThan(2);
  for (const [id, g] of Object.entries(all)) expect(g, `${id} ${JSON.stringify(all)}`).toBeGreaterThan(1);
};
it.each(bikes)('%s: tyres clear the frame and fork', (_, b) => expectClear(b));

let seed = 1;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; // repeatable
it('random bikes are valid, fit the rider, survive the URL and clear their tyres', () => {
  for (let i = 0; i < 300; i++) {
    const rider = { height: 160 + (i % 35) };
    const { base, cockpit, color } = randomBike(rider, rnd);
    expect(isValid(base)).toBe(true);
    expect([...conflicts(base, rider).values()]).toEqual([]);
    expect(decode(encode({ base, cockpit, color, locks: new Set() }))).toEqual({ base, cockpit, color, locks: new Set() });
    expectClear(base);
  }
});
it.each([100, 230])('a %i cm rider still gets a valid bike', (height) => {
  for (let i = 0; i < 20; i++) expect(isValid(randomBike({ height }, rnd).base)).toBe(true);
});

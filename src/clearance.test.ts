import { CatmullRomCurve3, LineCurve3, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { MODELS, type Base } from './geometry';
import { buildModel, type Part } from './model3d';
import { ROAD } from './testing';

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
  ['Krampus on 26 × 4.3″', { ...MODELS[1]!.base, rimFront: 559, rimRear: 559, tireFront: 110, tireRear: 110 }]];
it.each(bikes)('%s: tyres clear the frame and fork', (_, b) => {
  const parts = buildModel(b);
  const wheel = (id: string) => parts.find((p) => p.id === id) as Wheel;
  const gaps = (ids: string[], w: Wheel) => Object.fromEntries(ids.map((id) => [id, +gap(parts.find((p) => p.id === id) as Tube, w).toFixed(1)]));
  const all = { ...gaps(['chainstayR', 'chainstayL', 'seatstayR', 'seatstayL', 'seatTube'], wheel('rearWheel')), ...gaps(['forkR', 'forkL', 'downTube'], wheel('frontWheel')) };
  for (const [id, g] of Object.entries(all)) expect(g, `${id} ${JSON.stringify(all)}`).toBeGreaterThan(1);
});

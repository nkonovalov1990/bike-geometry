import { expect, it } from 'vitest';
import { accelerate, matrices, type Balance } from './whipple';

// the benchmark bicycle of Meijaard et al. (2007) and its published coefficients
const m = matrices({
  w: 1.02, c: 0.08, lambda: Math.PI / 10, rear: { r: 0.3, m: 2, xx: 0.0603, yy: 0.12 }, front: { r: 0.35, m: 3, xx: 0.1405, yy: 0.28 },
  body: { x: 0.3, h: 0.9, m: 85, xx: 9.2, xz: 2.4, zz: 2.8 }, fork: { x: 0.9, h: 0.7, m: 4, xx: 0.05892, xz: -0.00756, zz: 0.00708 },
});
it('matches the published benchmark', () => {
  const near = (got: readonly number[], want: number[]) => want.forEach((x, i) => expect(got[i]).toBeCloseTo(x, 5));
  near(m.M, [80.81722, 2.31941332208709, 2.31941332208709, 0.29784188199686]);
  near(m.C, [0, 33.86641391492494, -0.85035641456978, 1.6854039739756]);
  near(m.K0, [-80.95, -2.59951685249872, -2.59951685249872, -0.80329488458618]);
  near(m.K2, [0, 76.59734589573222, 0, 2.65431523794604]);
});
it('without hands it rights itself between 4.3 and 6.0 m/s only', () => {
  const left = (v: number) => {
    const o: Balance = { lean: 0.05, leanRate: 0, steer: 0, steerRate: 0 };
    let most = 0;
    for (let t = 0; t < 40; t += 1 / 2000) {
      const [a, b] = accelerate(m, o, v, 0, 0);
      o.leanRate += a / 2000; o.steerRate += b / 2000; o.lean += o.leanRate / 2000; o.steer += o.steerRate / 2000;
      if (t > 38) most = Math.max(most, Math.abs(o.lean));
    }
    return most;
  };
  expect(left(5)).toBeLessThan(0.005);
  expect(left(4)).toBeGreaterThan(0.1);
  expect(left(8)).toBeGreaterThan(0.1);
});

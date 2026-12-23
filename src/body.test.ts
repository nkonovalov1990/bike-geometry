import { expect, it } from 'vitest';
import { WEAR, sculpture } from './body';
it('the sculpted rider is closed, dressed and tied to the bones', () => {
  const { body, head } = sculpture();
  for (const g of [...WEAR.map((name) => body[name]), ...Object.values(head)]) expect(g.index!.count).toBeGreaterThan(300);
  for (const name of WEAR) {
    const { skinWeight: w, position: p, normal: n } = body[name].attributes;
    for (let i = 0; i < p!.count; i += 7) {
      expect(w!.getX(i) + w!.getY(i) + w!.getZ(i) + w!.getW(i)).toBeCloseTo(1, 4);
      expect(Number.isFinite(p!.getX(i) + p!.getY(i) + p!.getZ(i) + n!.getX(i))).toBe(true);
    }
  }
  expect(body.top.attributes.mark).toBeDefined(); // stripes, zip and seams
});

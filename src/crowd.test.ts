import * as THREE from 'three';
import { expect, it } from 'vitest';
import { coarse } from './coarse';
import { pick, tallFor } from './crowd';

it('the crowd rides seven different bikes of several brands, never yours', () => {
  let seed = 1;
  for (let i = 0; i < 50; i++) {
    const all = pick(7, 'Kona Dew Deluxe L', () => (seed = (seed * 16807) % 2147483647) / 2147483647);
    expect(new Set(all.map((m) => m.bike)).size).toBe(7);
    expect(new Set(all.map((m) => m.bike.split(' ')[0])).size).toBeGreaterThan(4);
    expect(all.some((m) => m.name === 'Kona Dew Deluxe L')).toBe(false);
    for (const m of all) expect(tallFor(m)).toBeGreaterThan(120);
  }
});
it('a coarser body keeps its size, its outside and its other corner data', () => {
  const g = new THREE.SphereGeometry(100, 48, 32), n = g.attributes.position!.count;
  g.setAttribute('mark', new THREE.BufferAttribute(new Float32Array(n).fill(7), 1));
  const c = coarse(g, 25), p = c.attributes.position!, i = c.index!, v = (k: number) => new THREE.Vector3().fromBufferAttribute(p, i.getX(k));
  c.computeBoundingSphere();
  expect(i.count).toBeLessThan(g.index!.count / 2);
  expect(c.boundingSphere!.radius).toBeGreaterThan(90);
  expect(c.attributes.mark!.getX(3)).toBe(7);
  let out = 0;
  for (let k = 0; k < i.count; k += 3) if (v(k + 1).sub(v(k)).cross(v(k + 2).sub(v(k))).dot(v(k)) > 0) out++;
  expect(out / (i.count / 3)).toBeGreaterThan(0.95);
});

import { expect, it } from 'vitest';
// @ts-expect-error the site itself has no use for Node's types
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
// @ts-expect-error same
import { gunzipSync, gzipSync } from 'node:zlib';
import { WEAR, pack, sculpture, standing, unpack, type Sculpture } from './body';

const form = sculpture();
it('the sculpted rider is closed, dressed and tied to the bones', () => {
  const { body, head } = form;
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

it('the file the site loads is this very rider', () => {
  const file = new URL('./textures/rider.bin', import.meta.url), packed = pack(form);
  if (!existsSync(file)) writeFileSync(file, gzipSync(new Uint8Array(packed.buffer), { level: 9 }));
  const bytes = gunzipSync(readFileSync(file)) as Uint8Array, saved = new Int16Array(new Uint8Array(bytes).buffer);
  expect(saved.length).toBe(packed.length);
  expect(saved.every((v, i) => Math.abs(v - packed[i]!) <= 1), 'sculpture changed: delete rider.bin and run the tests').toBe(true);
  const back = unpack(saved);
  const all = ({ body, head }: Sculpture) => [...WEAR.map((k) => body[k]), ...Object.values(head)];
  all(form).forEach((a, k) => {
    const b = all(back)[k]!;
    expect(b.index!.array.length).toBe(a.index!.array.length);
    expect(b.index!.array.every((v, i) => v === a.index!.array[i])).toBe(true);
    for (const name of ['position', 'normal', 'uv', 'skinIndex', 'skinWeight']) {
      const x = a.attributes[name], y = b.attributes[name];
      let off = 0;
      if (x) for (let i = 0; i < x.array.length; i++) off = Math.max(off, Math.abs(x.array[i]! - y!.array[i]!));
      expect(off, name).toBeLessThan(0.02);
    }
  });
});

it('so is the standing one: closed, dressed and tied to the bones', () => {
  const up = standing(), file = new URL('./textures/upright.bin', import.meta.url), packed = pack(up);
  if (!existsSync(file)) writeFileSync(file, gzipSync(new Uint8Array(packed.buffer), { level: 9 }));
  const saved = new Int16Array(new Uint8Array(gunzipSync(readFileSync(file)) as Uint8Array).buffer), back = unpack(saved).body;
  expect(saved.length).toBe(packed.length);
  expect(saved.every((v, i) => Math.abs(v - packed[i]!) <= 1), 'sculpture changed: delete upright.bin and run the tests').toBe(true);
  for (const k of WEAR) {
    expect(back[k].index!.count).toBeGreaterThan(300);
    const w = up[k].attributes.skinWeight!;
    for (let i = 0; i < w.count; i += 7) expect(w.getX(i) + w.getY(i) + w.getZ(i) + w.getW(i)).toBeCloseTo(1, 4);
  }
}, 20000);

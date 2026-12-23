// The other riders of the bike park: who they are, and lighter models for them.
import * as THREE from 'three';
import type { Sculpture } from './body';
import { MODELS, type Model } from './catalog';
import { derived } from './geometry';

/** Different bikes of the catalogue, never the one you ride; brands take turns, or the longest price list would fill the park. */
export function pick(n: number, not: string, rnd: () => number = Math.random): Model[] {
  const brand = (m: Model) => m.bike.split(' ')[0]!, any = <T>(a: T[]) => a[Math.floor(rnd() * a.length)]!, out: Model[] = [];
  let left = MODELS.filter((m) => m.name !== not);
  while (out.length < n && left.length) {
    const met = (b: string) => out.filter((m) => brand(m) === b).length, brands = [...new Set(left.map(brand))], least = Math.min(...brands.map(met)), b = any(brands.filter((x) => met(x) === least));
    const bike = any([...new Set(left.filter((m) => brand(m) === b).map((m) => m.bike))]);
    out.push(any(left.filter((m) => m.bike === bike)));
    left = left.filter((m) => m.bike !== bike);
  }
  return out;
}
/** Height of the person a frame is made for, cm. */
export const tallFor = (m: Model) => (m.tall ? (m.tall[0] + m.tall[1]) / 2 : derived(m.base).wheelbase < 970 ? 135 : 178);

/** The same surface with one corner per cell of a grid: a tenth of the triangles, good enough from a few metres away. */
export function coarse(g: THREE.BufferGeometry, cell: number): THREE.BufferGeometry {
  const count0 = g.attributes.position!.count, p = g.attributes.position!.array, n = g.attributes.normal!.array, id = new Map<number, number>(), to = new Uint32Array(count0), first: number[] = [], sum: number[] = [];
  const near = (v: number) => Math.round(v / cell) + 4096; // cells fit 13 bits, a direction 2: together a whole number below 2^53
  for (let i = 0, j = 0; i < count0; i++, j += 3) {
    const x = p[j]!, y = p[j + 1]!, z = p[j + 2]!, nx = n[j]!, ny = n[j + 1]!, nz = n[j + 2]!;
    const key = ((near(x) * 8192 + near(y)) * 8192 + near(z)) * 64 + (Math.round(nx) + 1) * 16 + (Math.round(ny) + 1) * 4 + Math.round(nz) + 1; // two sides of a thin part stay apart
    let k = id.get(key);
    if (k === undefined) { id.set(key, (k = first.length)); first.push(i); sum.push(0, 0, 0, 0, 0, 0, 0); }
    const s = k * 7;
    sum[s]! += x; sum[s + 1]! += y; sum[s + 2]! += z; sum[s + 3]! += nx; sum[s + 4]! += ny; sum[s + 5]! += nz; sum[s + 6]!++;
    to[i] = k;
  }
  const out = new THREE.BufferGeometry(), index: number[] = [], count = g.index?.count ?? count0, at = (i: number) => to[g.index ? g.index.array[i]! : i]!;
  for (let i = 0; i < count; i += 3) { const a = at(i), b = at(i + 1), c = at(i + 2); if (a !== b && b !== c && c !== a) index.push(a, b, c); }
  for (const [name, a] of Object.entries(g.attributes)) {
    const array = new (a.array.constructor as Float32ArrayConstructor)(first.length * a.itemSize);
    first.forEach((i, k) => { for (let c = 0; c < a.itemSize; c++) array[k * a.itemSize + c] = a.array[i * a.itemSize + c]!; });
    out.setAttribute(name, new THREE.BufferAttribute(array, a.itemSize, a.normalized));
  }
  first.forEach((_, k) => {
    const [x, y, z, nx, ny, nz, m] = sum.slice(k * 7, k * 7 + 7) as [number, number, number, number, number, number, number], l = Math.hypot(nx, ny, nz) || 1;
    out.attributes.position!.setXYZ(k, x / m, y / m, z / m);
    out.attributes.normal!.setXYZ(k, nx / l, ny / l, nz / l);
  });
  return out.setIndex(index);
}
export const slim = (s: Sculpture): Sculpture => {
  const light = <K extends string>(all: Record<K, THREE.BufferGeometry>, cell: number) => Object.fromEntries(Object.entries<THREE.BufferGeometry>(all).map(([k, g]) => [k, coarse(g, cell)])) as Record<K, THREE.BufferGeometry>;
  return { body: light(s.body, 24), head: light(s.head, 16) };
};
/** Name of the bike above its rider. */
export function label(text: string): THREE.Sprite {
  const c = document.createElement('canvas'), pen = c.getContext('2d')!, font = '600 40px system-ui, sans-serif';
  pen.font = font;
  c.width = Math.ceil(pen.measureText(text).width) + 48;
  c.height = 72;
  pen.font = font;
  pen.fillStyle = 'rgba(20,22,26,.72)';
  pen.roundRect(0, 0, c.width, 72, 24);
  pen.fill();
  pen.fillStyle = '#fff';
  pen.textBaseline = 'middle';
  pen.fillText(text, 24, 38);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, fog: false }));
  s.userData.wide = c.width / 72;
  s.renderOrder = 3;
  return s;
}

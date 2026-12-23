import * as THREE from 'three';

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

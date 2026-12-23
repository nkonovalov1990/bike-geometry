import * as THREE from 'three';
import { expect, it } from 'vitest';
import { weld } from './ride';
import { Geos } from './scene3d';

it('welding keeps every part in place and outside out, and moving parts apart', () => {
  const root = new THREE.Group(), wheel = new THREE.Group(), mat = new THREE.MeshBasicMaterial(), part = (to: THREE.Object3D, x: number, mirror = 1) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(100, 100, 100), mat);
    m.position.x = x; m.scale.x = mirror; m.castShadow = true;
    to.add(m);
  };
  root.add(wheel); wheel.position.y = 500;
  part(root, 0); part(root, 300, -1); part(wheel, 0); part(wheel, 200);
  weld(root, new Set([wheel]), new Geos());
  const own = root.children.filter((o) => o instanceof THREE.Mesh), turning = wheel.children as THREE.Mesh[];
  expect([own.length, turning.length]).toEqual([1, 1]);
  const g = (own[0] as THREE.Mesh).geometry, p = g.attributes.position!, n = g.attributes.normal!, i = g.index!, v = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, k: number) => new THREE.Vector3().fromBufferAttribute(a, i.getX(k));
  expect(new THREE.Box3().setFromBufferAttribute(p as THREE.BufferAttribute).max.x).toBe(350);
  expect(i.count).toBe(72);
  for (let k = 0; k < i.count; k += 3) expect(v(p, k + 1).sub(v(p, k)).cross(v(p, k + 2).sub(v(p, k))).dot(v(n, k))).toBeGreaterThan(0);
  turning[0]!.geometry.computeBoundingBox();
  expect(turning[0]!.geometry.boundingBox!.max.toArray()).toEqual([250, 50, 50]);
});

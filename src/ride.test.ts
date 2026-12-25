import { MODELS } from './catalog';
import * as THREE from 'three';
import { expect, it } from 'vitest';
import { assemble, buffers, revive, weld } from './assemble';
import { Geos } from './scene3d';
import { ROAD } from './testing';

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

it('a bike comes through to the page whole, with its moving parts', () => {
  for (const kind of ['own', 'ghost', 'guest'] as const) {
    const piece = assemble({ base: ROAD, person: { height: 178 }, paint: '#2b5fd9', kind }), used = new Set<string | number>();
    const sent = structuredClone(piece, { transfer: [...buffers(piece)] });
    const bike = revive(sent, new Geos(), (name) => { used.add(name); return new THREE.MeshBasicMaterial(); });
    const size = new THREE.Box3().setFromObject(bike).getSize(new THREE.Vector3());
    expect(size.x).toBeGreaterThan(1550); // two wheels and what is between them, mm
    expect(size.x).toBeLessThan(1800);
    for (const name of ['turn', 'steer', 'crank', 'pedal', 'front', 'rear']) expect(bike.getObjectsByProperty('name', name).length, name).toBeGreaterThan(0);
    expect(used.has('only')).toBe(kind !== 'own');
    expect([...used].every((n) => n !== undefined)).toBe(true);
  }
}, 20000);
it('the front wheel of a long cargo bike turns about its own axis, the bar about its own', () => {
  const base = MODELS.find((m) => m.name === 'Omnium Cargo V3 M')!.base;
  const bike = revive(assemble({ base, person: { height: 178 }, paint: '#2b5fd9', kind: 'own' }), new Geos(), () => new THREE.MeshBasicMaterial());
  const forks = bike.getObjectsByProperty('name', 'fork'), wheel = bike.getObjectByName('front')!;
  expect(forks).toHaveLength(2);
  expect(forks[1]!.position.x - forks[0]!.position.x).toBeGreaterThan(500);
  expect(forks[1]!.getObjectById(wheel.id)).toBe(wheel);
});

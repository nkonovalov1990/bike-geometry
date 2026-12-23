// The other riders of the bike park: who they are, and lighter models for them.
import * as THREE from 'three';
import type { Sculpture } from './body';
import { MODELS, type Model } from './catalog';
import { coarse } from './coarse';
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

// The world of the ride: a gravel road through a conifer forest, narrowing to a footpath for the slalom. Metres; built once, only light and air follow the theme.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FLOOR, PARK, SOLID, TREES, bare, relief, surface } from './park';
import { GATES, TRUNK, height, middle, narrow, smooth } from './physics';
// photographs: Poly Haven, CC0
import bark from './textures/bark.webp';
import barkRelief from './textures/bark-relief.webp';
import branch from './textures/branch.webp';
import earth from './textures/earth.webp';
import earthRelief from './textures/earth-relief.webp';
import fern from './textures/fern.webp';
import grass from './textures/grass.webp';
import gravel from './textures/gravel.webp';
import gravelRelief from './textures/gravel-relief.webp';
import needles from './textures/needles.webp';
import needlesRelief from './textures/needles-relief.webp';
import sky from './textures/sky.webp';

const PHOTOS = { bark, barkRelief, branch, earth, earthRelief, fern, grass, gravel, gravelRelief, needles, needlesRelief, sky };
export type Photos = Record<keyof typeof PHOTOS, THREE.Texture>;
/** The textures at once, so that shaders can be built meanwhile; `loaded` when the pictures are in them. */
export function photos(): { photo: Photos; loaded: Promise<unknown> } {
  const photo = Object.fromEntries(Object.keys(PHOTOS).map((name) => {
    const t = new THREE.Texture();
    t.flipY = false;
    t.anisotropy = ['branch', 'grass', 'fern'].includes(name) ? 2 : 8; // leaves overlap many times over: more costs a quarter of the frame and shows nothing
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    if (!name.endsWith('Relief')) t.colorSpace = THREE.SRGBColorSpace;
    return [name, t];
  })) as Photos;
  const loaded = Promise.all(Object.entries(PHOTOS).map(async ([name, url]) => {
    const r = await fetch(url), t = photo[name as keyof Photos];
    if (!r.ok) throw new Error(r.statusText);
    t.image = await createImageBitmap(await r.blob(), { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); // unpacked beside the page, not in the first frame
    t.needsUpdate = true;
  }));
  return { photo, loaded };
}

/** 0 in summer, 1 in winter. */
const snow = { value: 0 };
/** Winter covers what faces the sky; `hold`: how much of it the surface keeps, 0 for what comes in from elsewhere and only shares the shader. */
export function frosty<M extends THREE.MeshStandardMaterial>(mat: M, hold: number): M {
  const before = mat.onBeforeCompile, key = `${before} snow`;
  mat.onBeforeCompile = (s, renderer) => {
    before.call(mat, s, renderer);
    Object.assign(s.uniforms, { snow, hold: { value: hold } });
    s.fragmentShader = s.fragmentShader.replace('void main() {', 'uniform float snow, hold;\nvoid main() {')
      .replace('#include <clearcoat_normal_fragment_begin>', `#include <clearcoat_normal_fragment_begin>
 if (snow > 0.0) {
  float up = dot(normal, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), drift = 0.5 + 0.25 * sin(vMapUv.x * 1.9 + sin(vMapUv.y * 1.3) * 2.0) + 0.25 * sin(vMapUv.y * 2.3 + sin(vMapUv.x * 0.7) * 3.0);
  float cover = snow * hold * smoothstep(0.2, 0.65, up) * mix(1.0, 0.9, drift) ${mat.userData.trod ? '* (1.0 - 0.4 * smoothstep(0.2, 0.6, vTrod))' : ''};
  diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.62, 0.7, 0.8), vec3(0.8, 0.84, 0.88), drift), cover);
  roughnessFactor = mix(roughnessFactor, 0.85, cover);
  normal = normalize(mix(normal, nonPerturbedNormal, 0.55 * cover));
 }`);
  };
  mat.customProgramCacheKey = () => key + (mat.userData.trod ? ' trod' : '');
  return mat;
}

/** Towards the sun: from the right and a little ahead, so that shadows fall across the track. */
export const SUN = new THREE.Vector3(0.3, 0.95, 0.72).normalize();
const X0 = -60, X1 = 780, ROAD_END = PARK.x0 + 4, ROAD = 3.9, PATH = 0.62, CHUNK = 17, TAU = Math.PI * 2;
/** The same forest every time. */
const random = (seed: number) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/** Metres from the clearing of the park. */
const away = (x: number, z: number) => Math.hypot(Math.max(0, PARK.x0 - 3 - x, x - PARK.x1 - 3), Math.max(0, Math.abs(z) - PARK.side - 2));
/** Ground level: flat across the course and in the park, rolling up into the forest beyond. */
export function ground(x: number, z: number) {
  const out = Math.max(0, Math.abs(z) - 9), soft = out / (out + 6), side = z > 0 ? 1.7 : 0;
  return height(x) + (x > PARK.x0 ? relief(x, z) : 0) + soft * smooth(away(x, z), 0, 14) * (out * 0.1 + 1.1 * Math.sin(x * 0.045 + side) + 0.6 * Math.sin(x * 0.13 + z * 0.11 + side) + 0.8);
}

type Kind = 'spruce' | 'pine' | 'grass' | 'rock' | 'fern';
export type Plant = { kind: Kind; x: number; z: number; size: number; turn: number; tone: number };
/** Half the width of the track. */
export const half = (x: number) => ROAD + (PATH - ROAD) * narrow(x);
/** Where everything grows. The track, the camera's way behind the bike and the side it moves to on the climb stay clear. */
export function plants(): Plant[] {
  const r = random(7), all: Plant[] = [];
  const put = (kind: Kind, x: number, z: number, size: number) => all.push({ kind, x, z, size, turn: r() * TAU, tone: r() });
  const glade = (x: number, z: number) => x > 33 && x < 152 && z > 0 && Math.sin((x - z * 0.4) * 0.27) > 0.25; // gaps on the sunny side let light onto the footpath
  // the slalom's gates are pairs of pines
  for (const g of GATES) if (!g.fast) for (const s of [-1, 1]) put('pine', g.x, g.z + s * (g.half + TRUNK), 1);
  // the wood around the footpath: bare pine trunks close to it, spruces a little further
  for (let i = 0; i < 260; i++) {
    const x = 33 + r() * 119, z = (r() - 0.5) * 25, off = Math.abs(z - middle(x)), near = all.some((p) => Math.hypot(p.x - x, p.z - z) < 1.9);
    if (off > 2.2 && !near && !glade(x, z)) put(off < 5 || r() < 0.4 ? 'pine' : 'spruce', x, z, 0.8 + r() * 0.35);
  }
  for (let i = 0; i < 420; i++) {
    const x = 30 + r() * 125, z = (r() - 0.5) * 16, off = Math.abs(z - middle(x));
    if (off > half(x) + 0.35) put(r() < 0.03 ? 'rock' : 'grass', x, z, 0.3 + r() * 0.5);
  }
  for (let x = X0; x < X1; x += 3.1) for (const side of [-1, 1]) {
    const edge = x > PARK.x0 - 4 && x < PARK.x1 + 4 ? PARK.side + 3 : side > 0 ? 13 : 10.5;
    for (let row = 0, z = edge; row < 6; row++, z += 3.6 + row * 1.5) {
      if (r() < 0.12 || (row < 3 && glade(x, side * z))) continue; // a gap
      const size = 0.75 + r() * 0.6 + row * 0.05;
      put(r() < 0.3 ? 'pine' : 'spruce', x + (r() - 0.5) * 3, side * (z + r() * 2.4), size);
    }
    if (r() < 0.35) put('spruce', x + r() * 3, side * (edge - 1.5 + r() * 2), 0.12 + r() * 0.2); // saplings
    if (r() < 0.3) put('rock', x + r() * 3, side * (7.4 + r() * 9), 0.15 + r() ** 3 * 0.75);
    for (let i = 0; i < 9; i++) put('grass', x + r() * 3.1, side * (4.7 + r() ** 1.6 * 12), 0.5 + r() * 0.8);
  }
  // undergrowth, with its own dice, so that the trees stay where they are
  const u = random(41);
  for (let x = X0; x < X1; x += 1.6) for (const side of [-1, 1]) for (let i = 0; i < 5; i++) {
    const px = x + u() * 1.6, z = side * (narrow(px) > 0.5 ? 1.2 + u() * 13 : 4.5 + u() ** 1.5 * 15), off = Math.abs(z - middle(px)), size = 0.6 + u() * 0.7, turn = u() * TAU, tone = u();
    if (off > half(px) + 0.7) all.push({ kind: i < 2 && Math.sin(px * 0.31 + side) + Math.sin(z * 0.6) > -0.2 ? 'fern' : 'grass', x: px, z, size: size * (narrow(px) > 0.5 ? 0.7 : 1), turn, tone });
  }
  // the park: a clearing closed in by trees, grass where nobody rides
  const open = all.filter((p) => away(p.x, p.z) > 0), w = random(97), more = (kind: Kind, x: number, z: number, size: number) => open.push({ kind, x, z, size, turn: w() * TAU, tone: w() });
  for (let z = -PARK.side - 3; z < PARK.side + 3; z += 3.3) {
    for (let row = 0; row < 9; row++) more(w() < 0.3 ? 'pine' : 'spruce', PARK.x1 + 4 + row * 3.4 + w() * 2, z + w() * 2.4, 0.75 + w() * 0.6);
    if (Math.abs(z) > 15) for (let row = 0; row < 2; row++) more(w() < 0.3 ? 'pine' : 'spruce', PARK.x0 - 4 - row * 3.4 - w() * 2, z + w() * 2, 0.75 + w() * 0.6);
  }
  for (const t of TREES) more('pine', t.x, t.z, 0.8 + w() * 0.3);
  for (let i = 0; i < 20000; i++) {
    const x = PARK.x0 - 3 + w() * (PARK.x1 - PARK.x0 + 6), z = (w() * 2 - 1) * (PARK.side + 2);
    if (bare(x, z) < 0.2 + w() * 0.3 && surface(x, z) === FLOOR + relief(x, z) && !SOLID.some((t) => Math.hypot(x - t.x, z - t.z) < t.r + 0.3)) more(Math.abs(z) > PARK.side - 4 && w() < 0.4 ? 'fern' : 'grass', x, z, 0.45 + w() * 0.6);
  }
  return open;
}

function canvas(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const e = document.createElement('canvas');
  e.width = w; e.height = h;
  draw(e.getContext('2d')!);
  const t = new THREE.CanvasTexture(e);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------- plants ----------
const shade = (g: THREE.BufferGeometry, tone: (x: number, y: number, z: number) => number, tint: THREE.ColorRepresentation = '#ffffff') => { // colour and darkness baked into vertices
  const p = g.attributes.position!, c = new Float32Array(p.count * 3), hue = new THREE.Color(tint), k = new THREE.Color();
  for (let i = 0; i < p.count; i++) k.copy(hue).multiplyScalar(tone(p.getX(i), p.getY(i), p.getZ(i))).toArray(c, i * 3);
  return g.setAttribute('color', new THREE.BufferAttribute(c, 3));
};
type Limb = { y: number; length: number; turn: number; droop: number; second: boolean; steps: number; wide: number };
/** One branch: a photograph on a strip that is folded along the stem and bends down; normals point up and out, so the crown is lit as one body. */
function limb({ y, length, turn, droop, second, steps, wide }: Limb) {
  const g = new THREE.PlaneGeometry(1, 1, steps, steps > 2 ? 2 : 1), p = g.attributes.position!, n = g.attributes.normal!, uv = g.attributes.uv!, c = Math.cos(turn), s = Math.sin(turn), w = length * wide;
  for (let i = 0; i < p.count; i++) {
    const t = uv.getX(i), e = uv.getY(i) * 2 - 1, out = t * length, down = droop * length * (t ** 1.5 - 0.35 * t ** 4) + Math.abs(e) * w * 0.17;
    uv.setY(i, (uv.getY(i) + (second ? 0 : 1)) / 2);
    p.setXYZ(i, c * out - s * e * w * 0.5, y - down, s * out + c * e * w * 0.5);
    n.setXYZ(i, c * 0.7 - s * e * 0.45, 0.65, s * 0.7 + c * e * 0.45);
  }
  const root = new Float32Array(p.count * 2), lot = (turn * 7.31 + y * 3.7) % 1; // height on the trunk and its turn to change
  for (let i = 0; i < p.count; i++) root.set([y, lot], i * 2);
  g.setAttribute('root', new THREE.BufferAttribute(root, 2));
  return shade(g, (x, _, z) => 0.3 + 0.7 * Math.min(1, Math.hypot(x, z) / length));
}
/** Trunk with a root flare; the bark goes around it once. */
function trunkOf(h: number, r: number, crown: number) {
  const g = new THREE.CylinderGeometry(1, 1, 1, 10, 9), p = g.attributes.position!, uv = g.attributes.uv!, low = new THREE.Color(1.5, 1.45, 1.4), high = new THREE.Color(...(crown > 5 ? [3.4, 2, 1.2] : [1.5, 1.45, 1.4]) as [number, number, number]), c = new Float32Array(p.count * 3), k = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const t = Math.max(0, p.getY(i) + 0.5) ** 2.2, y = t * h, wide = r * (1 - 0.82 * t) * (1 + 0.5 * Math.exp(-y / 0.25));
    p.setXYZ(i, p.getX(i) * wide, y - 0.3, p.getZ(i) * wide);
    uv.setXY(i, uv.getX(i), y / (TAU * r));
    k.copy(low).lerp(high, THREE.MathUtils.smoothstep(y, crown * 0.4, crown)).multiplyScalar(0.55 + 0.45 * Math.min(1, y / 2)).toArray(c, i * 3); // old pines are orange higher up
  }
  g.computeVertexNormals();
  return g.setAttribute('color', new THREE.BufferAttribute(c, 3));
}
/** `near` trees have a branch for a branch, those in the depth of the wood fewer and broader ones. */
function spruce(near: boolean) {
  const r = random(11), rows = near ? 20 : 11, each = near ? 6 : 4, limbs: THREE.BufferGeometry[] = [];
  for (let i = 0; i < rows; i++) for (let k = 0; k < each; k++) {
    const t = (i + (k / each) * 0.9) / rows, radius = 2.75 * (1 - t) ** 0.85 + 0.3;
    limbs.push(limb({ y: 1.2 + t * 12 + (r() - 0.5) * 0.5, length: radius * (0.8 + r() * 0.35), turn: (k + (i % 2) * 0.5 + r() * 0.35) * (TAU / each), droop: 0.62 - t * 0.85 + r() * 0.12, second: r() < 0.5, steps: near ? 3 : 2, wide: near ? 0.82 : 1.35 }));
  }
  return { crown: mergeGeometries(limbs), core: trunkOf(13.3, 0.2, 0) };
}
function pine(near: boolean) {
  const r = random(23), rows = near ? 12 : 7, each = near ? 6 : 4, limbs: THREE.BufferGeometry[] = [];
  for (let i = 0; i < rows; i++) for (let k = 0; k < each; k++) {
    const t = (i + r() * 0.8) / rows;
    limbs.push(limb({ y: 8.4 + t * 7.2, length: (2.5 * Math.sin(0.5 + t * 2.2) + 0.35) * (0.7 + r() * 0.5), turn: (k + r() * 0.8) * (TAU / each) + i * 2.4, droop: 0.1 - t * 0.45 + r() * 0.15, second: r() < 0.5, steps: near ? 3 : 2, wide: near ? 0.85 : 1.3 }));
  }
  return { crown: mergeGeometries(limbs), core: trunkOf(15.8, 0.26, 9) };
}
function tuft() {
  return mergeGeometries([0, 1, 2].map((i) => {
    const g = new THREE.PlaneGeometry(0.9, 0.45).translate(0, 0.21, 0).rotateY((i * Math.PI) / 3), uv = g.attributes.uv!;
    for (let k = 0; k < 4; k++) uv.setXY(k, (uv.getX(k) + (i % 2)) / 2, (uv.getY(k) + (i > 1 ? 0 : 1)) / 2);
    g.attributes.normal!.array.forEach((_, k, a) => { a[k] = k % 3 === 1 ? 1 : 0; });
    return shade(g, (_, y) => 0.5 + 0.5 * Math.min(1, y / 0.4));
  }));
}
function fronds() {
  const r = random(5);
  return mergeGeometries(Array.from({ length: 9 }, (_, k) => {
    const g = new THREE.PlaneGeometry(1, 1, 4, 1), p = g.attributes.position!, n = g.attributes.normal!, uv = g.attributes.uv!, a = ((k + r() * 0.6) / 9) * TAU, c = Math.cos(a), s = Math.sin(a), long = 0.6 + r() * 0.25, up = 0.75 + r() * 0.5;
    for (let i = 0; i < p.count; i++) {
      const t = uv.getX(i), e = (uv.getY(i) - 0.5) * 0.24 * long * 1.1;
      p.setXYZ(i, c * t * long - s * e, up * long * (t - 0.72 * t * t), s * t * long + c * e);
      n.setXYZ(i, c * 0.35, 0.9, s * 0.35);
    }
    return shade(g, (x, _, z) => 0.4 + 0.6 * Math.min(1, Math.hypot(x, z) / 0.45));
  }));
}
function rock() {
  const g = new THREE.IcosahedronGeometry(1, 2), p = g.attributes.position!;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + 0.16 * Math.sin(x * 4 + 1) + 0.13 * Math.sin(y * 5 + z * 3) + 0.08 * Math.sin(z * 9);
    p.setXYZ(i, x * k * 1.25, y * k * 0.7, z * k);
  }
  g.computeVertexNormals();
  return shade(g, (_, y) => 0.55 + 0.45 * Math.min(1, Math.max(0, y + 0.5)));
}

// ---------- the scene ----------
/** For what has no picture of its own but shares a shader with what does. */
export const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
white.needsUpdate = true;
export function forest(scene: THREE.Scene, photo: Photos) {
  const r = random(1), flat = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ roughness: 1, ...o });
  const all = plants(), rows = new Map<number, Plant[]>();
  for (const p of all) if (p.kind === 'spruce' || p.kind === 'pine') { const k = Math.floor(p.x / 4); rows.set(k, [...(rows.get(k) ?? []), p]); }
  /** How much of the sky the crowns leave open above a point of the ground, 0.5 to 1. */
  const open = (x: number, z: number) => {
    let k = 1;
    for (let i = Math.floor(x / 4) - 1; i <= Math.floor(x / 4) + 1; i++) for (const p of rows.get(i) ?? []) k *= 1 - (p.kind === 'spruce' ? 0.6 : 0.3) * Math.exp(-((x - p.x) ** 2 + (z - p.z) ** 2) / (6 * p.size));
    return 0.5 + 0.5 * k;
  };
  /** Trees between the camera and the rider dissolve; `rider` is in camera space. */
  const rider = { value: new THREE.Vector3(0, 0, -5) };
  const clear = (s: { uniforms: Record<string, THREE.IUniform>; fragmentShader: string }) => {
    s.uniforms.rider = rider;
    s.fragmentShader = s.fragmentShader.replace('void main() {', `uniform vec3 rider;\nvoid main() {
  float part = clamp(dot(-vViewPosition, rider) / dot(rider, rider), 0.0, 1.0);
  if (part < 0.93 && smoothstep(0.5, 1.0, distance(-vViewPosition, rider * part) / part) < fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))) discard;`);
  };
  /** Plants change with the distance ahead of the camera, each on its own: branch by branch the 'far' crown draws back into the trunk and the 'near' one grows; 'low' plants grow out of the haze. */
  type Swap = 'near' | 'far' | 'low';
  const NEAR = 26, LOW = 95;
  const HOW = [undefined, 'near', 'far', 'low'];
  const swap = (s: { uniforms: Record<string, THREE.IUniform>; vertexShader: string }, how?: Swap) => { // one shader for all of them: each shader costs the first visit a tenth of a second
    s.uniforms.how = { value: HOW.indexOf(how) };
    s.uniforms.snow = snow;
    s.vertexShader = s.vertexShader.replace('void main() {', 'uniform int how; uniform float snow; attribute vec2 root;\nvoid main() { float away = length((modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xz - cameraPosition.xz);')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
 if (how == 3) transformed *= (1.0 - 0.35 * snow) * smoothstep(${LOW}.0, ${LOW - 30}.0, away);
 else if (how > 0) { float grown = smoothstep(root.y * 0.7, root.y * 0.7 + 0.3, (${NEAR}.0 - away) / 11.0); transformed = mix(vec3(0.0, root.x, 0.0), transformed, how == 1 ? grown : 1.0 - grown); }`);
  };
  /** Strip from z0 to z1 along the course, `up` metres above it; one texture tile is `tile` metres. */
  function strip(z0: number, z1: number, up: number, mat: THREE.Material, tile: [number, number] = [1, 1], x0 = X0, x1 = X1) {
    const n = Math.ceil((x1 - x0) / 0.5), g = new THREE.PlaneGeometry(1, 1, n, 1), pos = g.attributes.position!, uv = g.attributes.uv!;
    for (let j = 0; j < 2; j++) for (let i = 0; i <= n; i++) {
      const k = j * (n + 1) + i, x = x0 + ((x1 - x0) * i) / n, z = j ? z1 : z0;
      pos.setXYZ(k, x, height(x) + up, z);
      uv.setXY(k, x / tile[0], (z - z0) / tile[1]);
    }
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat);
    m.receiveShadow = true;
    scene.add(m);
    return m;
  }

  // ground: moss and needles, barer beside the road
  const zs = [0.8, 2, 3.2, 4.4, 5.2, 6.2, 7.2, 8.5, 10, 12, 15, 19, 25, 30, 35, 40, 44, 45.5, 47, 48.5, 50, 51.5, 53, 55, 58, 62, 67, 75, 95, 150], lanes = [...zs.map((z) => -z).reverse(), ...zs];
  const nx = X1 - X0, land = new THREE.PlaneGeometry(1, 1, nx, lanes.length - 1), pos = land.attributes.position!, uv = land.attributes.uv!, tint = new Float32Array(pos.count * 3);
  const pebbly = new THREE.Color(1.1, 1.55, 2.4), moss = new THREE.Color(0.4, 0.85, 0.6), brown = new THREE.Color(0.8, 0.85, 0.95), turf = new THREE.Color(0.42, 0.95, 0.5), mix = new THREE.Color(); // they tint the photograph of the forest floor
  for (let j = 0; j < lanes.length; j++) for (let i = 0; i <= nx; i++) {
    const k = j * (nx + 1) + i, x = X0 + i, z = lanes[j]!, a = Math.abs(z), patch = 0.5 + 0.5 * Math.sin(x * 0.21 + z * 0.5) * Math.sin(x * 0.083 - z * 0.27);
    pos.setXYZ(k, x, ground(x, z) - 0.03, z);
    uv.setXY(k, x / 2.6, z / 2.6);
    mix.copy(moss).lerp(brown, patch * 0.8).lerp(pebbly, 0.6 * THREE.MathUtils.smoothstep(-a, -6.2 - patch, -4.4) * (1 - narrow(x))).lerp(turf, 1 - smooth(away(x, z), 0, 6)).multiplyScalar(open(x, z)).toArray(tint, k * 3);
  }
  land.setAttribute('color', new THREE.BufferAttribute(tint, 3));
  land.computeVertexNormals();
  const floor = new THREE.Mesh(land, frosty(flat({ vertexColors: true, map: photo.needles, normalMap: photo.needlesRelief }), 1));
  floor.receiveShadow = true;
  scene.add(floor);

  // the track: loose stones on the road, trodden earth on the path; its edges fade into the grass
  const across = 24, nt = (ROAD_END - X0) * 2, track = new THREE.PlaneGeometry(1, 1, nt, across), tp = track.attributes.position!, tu = track.attributes.uv!, tone = new Float32Array(tp.count * 4), trod = new Float32Array(tp.count);
  const stones = new THREE.Color(0.56, 0.48, 0.4), worn = new THREE.Color(0.95, 0.83, 0.7), weeds = new THREE.Color(0.25, 0.32, 0.14), soil = new THREE.Color(1.5, 1.45, 1.4);
  for (let j = 0; j <= across; j++) for (let i = 0; i <= nt; i++) {
    const k = j * (nt + 1) + i, x = X0 + i / 2, s = (j / across) * 2 - 1, a = Math.abs(s), path = narrow(x), z = middle(x) + s * (half(x) + 0.35) + 0.12 * Math.sin(x * 1.7 + s * 3) * a;
    tp.setXYZ(k, x, height(x) - 0.012 * (1 - a), z);
    tu.setXY(k, x / 3, z / 3);
    const rut = Math.exp(-(((a - 0.42) / 0.13) ** 2)), ridge = Math.exp(-((s / 0.13) ** 2)) * (0.5 + 0.5 * Math.sin(x * 0.37) * Math.sin(x * 0.11));
    mix.copy(stones).lerp(worn, rut).lerp(weeds, ridge * 0.7).lerp(soil, path).multiplyScalar(open(x, z)).toArray(tone, k * 4);
    trod[k] = Math.max(path, 0.3 + 0.3 * rut + 0.12 * Math.sin(x * 0.9 + s * 4) * Math.sin(x * 0.23)); // earth shows through the gravel, most in the ruts
    tone[k * 4 + 3] = (1 - THREE.MathUtils.smoothstep(a, path > 0.5 ? 0.55 : 0.82, 1)) * (1 - smooth(x, ROAD_END - 6, ROAD_END));
  }
  track.setAttribute('color', new THREE.BufferAttribute(tone, 4));
  track.setAttribute('trod', new THREE.BufferAttribute(trod, 1));
  track.computeVertexNormals();
  const gravelly = flat({ vertexColors: true, transparent: true, map: photo.gravel, normalMap: photo.gravelRelief, normalScale: new THREE.Vector2(1.6, 1.6) });
  gravelly.onBeforeCompile = (s) => { // gravel turns into trodden earth
    Object.assign(s.uniforms, { earth: { value: photo.earth }, earthRelief: { value: photo.earthRelief } });
    s.vertexShader = s.vertexShader.replace('void main() {', 'attribute float trod; varying float vTrod;\nvoid main() { vTrod = trod;');
    s.fragmentShader = s.fragmentShader.replace('void main() {', 'uniform sampler2D earth, earthRelief; varying float vTrod;\nvoid main() {')
      .replace('#include <map_fragment>', 'diffuseColor *= mix(texture2D(map, vMapUv), texture2D(earth, vMapUv), vTrod);')
      .replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps.replaceAll('texture2D( normalMap, vNormalMapUv )', 'mix(texture2D(normalMap, vNormalMapUv), texture2D(earthRelief, vNormalMapUv), vTrod)'));
  };
  gravelly.userData.trod = true;
  frosty(gravelly, 0.92);
  const way = new THREE.Mesh(track, gravelly);
  way.receiveShadow = true;
  way.renderOrder = -1;
  scene.add(way);
  // painted shade of the trees, only for the distance the shadow map does not reach
  const far = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, map: canvas(384, 64, (c) => {
    for (let i = 0; i < 17; i++) {
      const x = r() * 384, w = 11 + r() * 9, tip = r() * 42, skew = 10;
      for (const dx of [-384, 0, 384]) { // jagged spruces lying from the right side of the road to the left
        c.fillStyle = `rgba(14,20,26,${0.24 + (i % 3) * 0.05})`;
        c.beginPath(); c.moveTo(x + dx + skew, 64 - tip);
        for (let k = 1; k <= 5; k++) { const t = k / 5, y = 64 - tip + t * tip; c.lineTo(x + dx + skew * (1 - t) - (w * t) / 2, y); c.lineTo(x + dx + skew * (1 - t) - w * t * 0.28, y); }
        for (let k = 5; k >= 1; k--) { const t = k / 5, y = 64 - tip + t * tip; c.lineTo(x + dx + skew * (1 - t) + w * t * 0.28, y); c.lineTo(x + dx + skew * (1 - t) + (w * t) / 2, y); }
        c.fill();
      }
    }
  }) });
  far.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'diffuseColor.a *= smoothstep(34.0, 46.0, vFogDepth);\n#include <opaque_fragment>'); };
  strip(-7.5, 7.5, 0.012, far, [90, 15], X0, PARK.x0 - 8);

  // plants, in stretches of road so that those behind the camera are skipped
  const leaf = (map: THREE.Texture, hold: number, how?: Swap) => {
    const m = flat({ map, vertexColors: true, alphaTest: 0.35, side: THREE.DoubleSide });
    m.alphaToCoverage = true;
    m.onBeforeCompile = (s) => { clear(s); swap(s, how); s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0')) // lit by its own normals from both sides
      .replace('#include <map_fragment>', '#include <map_fragment>\n vec2 px = fwidth(vMapUv) * vec2(textureSize(map, 0)); diffuseColor.a *= 1.0 + 0.45 * max(0.0, log2(max(px.x, px.y)));')
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n reflectedLight.directDiffuse *= 1.0 + 0.7 * pow(max(0.0, dot(normalize(-vViewPosition), directionalLights[0].direction)), 3.0);'); }; // needles and blades glow against the sun; // small mipmaps lose alpha: far crowns stay dense
    return frosty(m, hold);
  };
  const wood = flat({ vertexColors: true, map: photo.bark, normalMap: photo.barkRelief });
  wood.onBeforeCompile = clear;
  frosty(wood, 0.9);
  const stone = flat({ vertexColors: true, map: white, normalMap: photo.earthRelief, normalScale: new THREE.Vector2(1.5, 1.5) }), blade = leaf(photo.grass, 0.6, 'low'), lace = leaf(photo.fern, 0.8, 'low');
  stone.onBeforeCompile = clear;
  frosty(stone, 1);
  const DEEP = 17; // trees further aside are never seen close
  const trees = ([['near', true], ['far', false], [undefined, false]] as const).map(([how, near]) => ({ how, near, fir: spruce(near), tall: pine(near), needle: leaf(photo.branch, 0.62, how) }));
  type Look = { kind: Kind; how?: Swap; deep?: boolean; parts: [THREE.BufferGeometry, THREE.Material][]; from: THREE.Color; to: THREE.Color };
  const tones = (...[a, b]: [[number, number, number], [number, number, number]]) => ({ from: new THREE.Color(...a), to: new THREE.Color(...b) }); // tints of the photographs
  const looks: Look[] = [
    ...trees.flatMap(({ how, fir, tall, needle }): Look[] => [
      { kind: 'spruce', how, deep: !how, parts: how === 'near' ? [[fir.crown, needle]] : [[fir.crown, needle], [fir.core, wood]], ...tones([0.85, 1.25, 1.5], [1.6, 1.75, 1.3]) },
      { kind: 'pine', how, deep: !how, parts: how === 'near' ? [[tall.crown, needle]] : [[tall.crown, needle], [tall.core, wood]], ...tones([1.2, 1.6, 2], [1.9, 2.1, 1.8]) },
    ]),
    { kind: 'grass', how: 'low', parts: [[tuft(), blade]], ...tones([1, 1.4, 1.2], [2.2, 2.1, 1.5]) },
    { kind: 'fern', how: 'low', parts: [[fronds(), lace]], ...tones([1.1, 1.5, 1.5], [2, 2, 1.5]) },
    { kind: 'rock', parts: [[rock(), stone]], ...tones([0.16, 0.165, 0.15], [0.27, 0.25, 0.21]) },
  ];
  const hidden = (p: Plant) => (p.x > PARK.x0 - 14 ? away(p.x, p.z) > 7 : Math.abs(p.z) > DEEP), seen = all.filter((p) => Math.abs(p.z) < 36 /* deeper trees are hidden behind these */ || (p.x > PARK.x0 - 14 && away(p.x, p.z) < 26));
  const at = new THREE.Object3D(), color = new THREE.Color(), pure = new THREE.Color('#ffffff');
  const swaps: { m: THREE.Object3D; x: number; to: number }[] = []; // how far from the camera each one is needed
  for (let x = X0; x < X1; x += CHUNK) {
    const bed = seen.filter((p) => p.x >= x && p.x < x + CHUNK);
    for (const { kind, how, deep, parts, from, to } of looks) {
      const here = bed.filter((p) => p.kind === kind && (deep === undefined || hidden(p) === deep));
      if (!here.length) continue;
      for (const [geo, mat] of parts) {
        const m = new THREE.InstancedMesh(geo, mat, here.length);
        here.forEach((p, i) => {
          at.position.set(p.x, ground(p.x, p.z) - 0.05, p.z);
          at.rotation.set(0, p.turn, 0);
          at.scale.set(p.size, p.size * (0.9 + p.tone * 0.3), p.size);
          at.updateMatrix();
          m.setMatrixAt(i, at.matrix);
          m.setColorAt(i, mat === wood ? pure : color.copy(from).lerp(to, p.tone));
        });
        m.castShadow = how !== 'low' && how !== 'near' && !deep; // deep in the wood nobody sees it; the shade of a tree stays the same when the tree changes
        m.receiveShadow = true;
        scene.add(m);
        swaps.push({ m, x, to: how === 'near' ? NEAR : how === 'low' ? LOW : 172 /* all haze */ });
      }
    }
  }

  // the sky travels with the camera
  const heaven = { map: { value: photo.sky }, haze: { value: new THREE.Color() }, tint: { value: new THREE.Color() }, gloom: { value: 0 } };
  const dome = new THREE.Mesh(new THREE.SphereGeometry(185, 48, 24, 0, TAU, 0, (264 / 512) * Math.PI), new THREE.ShaderMaterial({
    uniforms: heaven, depthWrite: false, side: THREE.BackSide,
    vertexShader: 'varying vec2 vUv; varying float up; void main() { vUv = uv; up = normal.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform sampler2D map; uniform vec3 haze, tint; uniform float gloom; varying vec2 vUv; varying float up; void main() { vec3 c = texture2D(map, vUv).rgb; gl_FragColor = vec4(mix(haze, c * tint, smoothstep(0.0, 0.15, abs(up)) * (1.0 - gloom)), 1.0); }',
  }));
  dome.rotation.y = -1.77; // the sun of the photograph stands where SUN is
  dome.renderOrder = 2; // behind everything, so only its free pixels are painted
  scene.add(dome);
  const fog = (scene.fog = new THREE.Fog(0xffffff, 28, 170)), below = (scene.background = new THREE.Color());

  // falling snow: a box of flakes that travels with the camera, while each flake keeps its place in the world
  const BOX = [26, 12, 26] as const, seeds = new Float32Array(9000 * 3).map(() => r()), sky3 = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(seeds, 3)), fall = { t: { value: 0 }, eye: { value: new THREE.Vector3() }, tall: { value: 800 }, hue: { value: new THREE.Color() } };
  const flakes = new THREE.Points(sky3, new THREE.ShaderMaterial({
    uniforms: fall, transparent: true, depthWrite: false,
    vertexShader: `uniform float t, tall; uniform vec3 eye; varying float seen; void main() {
 vec3 box = vec3(${BOX.map((n) => n.toFixed(1)).join()}), own = fract(position.zxy * 7.31), p = position * box + vec3(0.7, -1.3 - own.x * 0.9, 0.35) * t + 0.25 * sin(t * (0.8 + own) + own.yzx * 6.28);
 p = eye + mod(p - eye, box) - box * 0.5;
 vec4 v = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * v;
 float wide = (0.016 + 0.02 * own.y) * projectionMatrix[1][1] * tall / -v.z;
 gl_PointSize = clamp(wide, 1.5, 14.0); seen = min(1.0, wide / 1.5) * smoothstep(0.6, 1.6, -v.z) * smoothstep(13.0, 9.0, -v.z);
}`,
    fragmentShader: 'uniform vec3 hue; varying float seen; void main() { gl_FragColor = vec4(hue, 0.85 * seen * smoothstep(0.5, 0.15, length(gl_PointCoord - 0.5))); }',
  }));
  flakes.frustumCulled = flakes.visible = false;
  flakes.renderOrder = 4;
  scene.add(flakes);

  // what the bike and the crowns reflect: sky above, the wood around, ground below, brighter towards the sun
  const around = new THREE.Scene(), ball = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), new THREE.MeshBasicMaterial({ side: THREE.BackSide, vertexColors: true })), v = new THREE.Vector3();
  around.add(ball);

  return {
    strip, clear, around, dirt: gravelly, open, plants: all,
    /** Clear day in the light theme, dusk in the dark one; in winter it snows from a grey sky. */
    air(dark: boolean, winter: boolean) {
      snow.value = Number(winter);
      flakes.visible = winter;
      fall.hue.value.set(dark ? '#9fb0c8' : '#ffffff').multiplyScalar(dark ? 0.7 : 1.3);
      heaven.gloom.value = winter ? 0.8 : 0;
      [fog.near, fog.far] = winter ? [16, 135] : [28, 170];
      const haze = new THREE.Color(dark ? '#26343f' : winter ? '#cdd6de' : '#cfdcdf'), top = new THREE.Color(dark ? '#0b1420' : winter ? '#b4c2d0' : '#6fa3cf');
      for (const c of [fog.color, below, heaven.haze.value]) c.copy(haze).multiplyScalar(dark ? 1.1 : 1.15);
      heaven.tint.value.set(dark ? '#4a5160' : '#ffffff').multiplyScalar(dark ? 1 : 1.7);
      const wood = new THREE.Color(dark ? '#16242a' : '#2c3d24'), soil = new THREE.Color(winter ? (dark ? '#3a4654' : '#b9c4d0') : dark ? '#1a2024' : '#5d5440'), glow = new THREE.Color(dark ? '#6f8fc0' : winter ? '#e8ecf0' : '#ffe2b0');
      shade(ball.geometry, () => 1);
      const q = ball.geometry.attributes.position!, b = ball.geometry.attributes.color!;
      for (let i = 0; i < q.count; i++) {
        v.fromBufferAttribute(q, i).normalize();
        mix.copy(soil).lerp(wood, THREE.MathUtils.smoothstep(v.y, -0.15, 0)).lerp(haze, THREE.MathUtils.smoothstep(v.y, 0.3, 0.55)).lerp(top, THREE.MathUtils.smoothstep(v.y, 0.6, 1) * 0.8);
        const k = Math.max(0, v.dot(SUN)) ** 24 * (dark ? 0.6 : 3);
        b.setXYZ(i, mix.r + glow.r * k, mix.g + glow.g * k, mix.b + glow.b * k);
      }
      b.needsUpdate = true;
    },
    follow(camera: THREE.Camera, x: number, y: number, z: number, tall: number) {
      dome.position.copy(camera.position);
      fall.t.value = (performance.now() / 1000) % 3600;
      fall.eye.value.copy(camera.position);
      fall.tall.value = tall / 2;
      for (const s of swaps) s.m.visible = Math.max(s.x - camera.position.x, camera.position.x - s.x - CHUNK) < s.to;
      camera.updateMatrixWorld();
      rider.value.set(x, y, z).applyMatrix4(camera.matrixWorldInverse);
    },
  };
}

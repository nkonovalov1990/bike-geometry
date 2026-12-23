// The world of the ride: a gravel road through a conifer forest, narrowing to a footpath for the slalom. Metres; built once, only light and air follow the theme.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GATES, TRUNK, height, middle, narrow } from './physics';

/** Towards the sun: from the right and a little ahead, so that shadows fall across the track. */
export const SUN = new THREE.Vector3(0.3, 0.95, 0.72).normalize();
const X0 = -60, X1 = 620, ROAD = 3.9, PATH = 0.62, CHUNK = 68, TAU = Math.PI * 2;
/** The same forest every time. */
const random = (seed: number) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/** Ground level: flat across the course, rolling up into the forest beyond it. */
export function ground(x: number, z: number) {
  const out = Math.max(0, Math.abs(z) - 9), soft = out / (out + 6), side = z > 0 ? 1.7 : 0;
  return height(x) + soft * (out * 0.1 + 1.1 * Math.sin(x * 0.045 + side) + 0.6 * Math.sin(x * 0.13 + z * 0.11 + side) + 0.8);
}

type Kind = 'spruce' | 'pine' | 'grass' | 'rock';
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
    const edge = side > 0 ? 13 : 10.5;
    for (let row = 0, z = edge; row < 6; row++, z += 3.6 + row * 1.5) {
      if (r() < 0.12 || (row < 3 && glade(x, side * z))) continue; // a gap
      const size = 0.75 + r() * 0.6 + row * 0.05;
      put(r() < 0.3 ? 'pine' : 'spruce', x + (r() - 0.5) * 3, side * (z + r() * 2.4), size);
    }
    if (r() < 0.35) put('spruce', x + r() * 3, side * (edge - 1.5 + r() * 2), 0.12 + r() * 0.2); // saplings
    if (r() < 0.3) put('rock', x + r() * 3, side * (7.4 + r() * 9), 0.15 + r() ** 3 * 0.75);
    for (let i = 0; i < 9; i++) put('grass', x + r() * 3.1, side * (4.7 + r() ** 1.6 * 12), 0.5 + r() * 0.8);
  }
  return all;
}

function canvas(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, repeat = true) {
  const e = document.createElement('canvas');
  e.width = w; e.height = h;
  draw(e.getContext('2d')!);
  const t = new THREE.CanvasTexture(e);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
/** Specks that repeat without a seam. */
function specks(c: CanvasRenderingContext2D, n: number, size: number, tones: string[], r: () => number, long = 1) {
  const w = c.canvas.width;
  for (let i = 0; i < n; i++) {
    c.fillStyle = tones[Math.floor(r() * tones.length)]!;
    const x = r() * w, y = r() * w, s = size * (0.4 + r()), a = r() * TAU;
    for (const dx of [0, -w]) for (const dy of [0, -w]) { c.beginPath(); c.ellipse(x + dx, y + dy, s * long, s, a, 0, TAU); c.fill(); }
  }
}

// ---------- plants ----------
/** Fir branches seen from above, spread around the trunk. */
const branches = () => canvas(512, 512, (c) => {
  const r = random(3);
  c.translate(256, 256);
  for (let i = 0; i < 17; i++) {
    c.save();
    c.rotate((i / 17) * TAU + r() * 0.2);
    const len = 205 + r() * 48;
    c.strokeStyle = '#4d3b28'; c.lineWidth = 4;
    c.beginPath(); c.moveTo(0, 0); c.lineTo(len - 8, 0); c.stroke();
    for (let x = 14; x < len; x += 9) for (const s of [-1, 1]) { // twigs, each with its needles
      const reach = Math.min(54, x * 0.42) * (1 - (x / len) ** 3 * 0.75) + 7;
      for (let q = 0; q <= 1; q += 0.13) {
        const px = x + q * reach * 0.75, py = s * q * reach, g = 105 + r() * 90 + q * 30;
        c.strokeStyle = `rgb(${g * 0.64},${g * 0.9},${g * 0.6})`; c.lineWidth = 3.4;
        c.beginPath(); c.moveTo(px, py); c.lineTo(px + 9 + r() * 5, py + s * (3 + r() * 5)); c.moveTo(px, py); c.lineTo(px + 8, py - s * 5); c.stroke();
      }
    }
    c.restore();
  }
}, false);
const blades = () => canvas(256, 256, (c) => {
  const r = random(5);
  c.lineCap = 'round';
  for (let i = 0; i < 64; i++) {
    const x = 60 + r() * 136, lean = (x - 128) * 0.7 + (r() - 0.5) * 60, h = 90 + r() * 150, g = 110 + r() * 100;
    c.strokeStyle = `rgb(${g * 0.78},${g},${g * 0.42})`; c.lineWidth = 2.5 + r() * 3;
    c.beginPath(); c.moveTo(x, 256); c.quadraticCurveTo(x + lean * 0.2, 256 - h * 0.6, x + lean, 256 - h); c.stroke();
  }
}, false);

const shade = (g: THREE.BufferGeometry, tone: (x: number, y: number, z: number) => number, tint = '#ffffff') => { // colour and darkness baked into vertices
  const p = g.attributes.position!, c = new Float32Array(p.count * 3), hue = new THREE.Color(tint), k = new THREE.Color();
  for (let i = 0; i < p.count; i++) k.copy(hue).multiplyScalar(tone(p.getX(i), p.getY(i), p.getZ(i))).toArray(c, i * 3);
  return g.setAttribute('color', new THREE.BufferAttribute(c, 3));
};
/** One drooping whorl of branches; normals point up and out, so the crown is lit as one body. */
function whorl(y: number, radius: number, drop: number, turn: number, dx = 0, dz = 0) {
  const seg = 12, g = new THREE.RingGeometry(0.001, 1, seg, 2), p = g.attributes.position!, n = g.attributes.normal!, uv = g.attributes.uv!;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getY(i), d = Math.hypot(x, z), a = Math.atan2(z, x) + turn, wave = 1 + 0.12 * Math.sin(a * 5 + y * 7);
    uv.setXY(i, 0.5 + x * 0.5, 0.5 + z * 0.5);
    p.setXYZ(i, Math.cos(a) * d * radius * wave + dx, y - drop * d ** 1.4 * wave, Math.sin(a) * d * radius * wave + dz);
    n.setXYZ(i, Math.cos(a) * 0.75, 0.65, Math.sin(a) * 0.75);
  }
  return shade(g, (x, _, z) => 0.38 + 0.62 * Math.min(1, Math.hypot(x - dx, z - dz) / radius));
}
const trunkOf = (h: number, r: number) => shade(new THREE.CylinderGeometry(r * 0.18, r, h, 7, 4).translate(0, h / 2 - 0.4, 0), (_, y) => 0.6 + 0.4 * Math.min(1, y / h), '#94806c');
function spruce() {
  const r = random(11), layers = Array.from({ length: 19 }, (_, i) => { const t = i / 18, radius = 2.7 * (1 - t) ** 0.85 + 0.28; return whorl(1.3 + t * 11.9, radius * (0.9 + r() * 0.2), radius * 0.52, r() * TAU); });
  return { crown: mergeGeometries(layers), core: mergeGeometries([trunkOf(12.6, 0.2), shade(new THREE.ConeGeometry(1, 11.2, 7, 1, true).translate(0, 6.9, 0), () => 1, '#1c2e1a')].map((g) => g.toNonIndexed())) };
}
function pine() {
  const r = random(23), layers = Array.from({ length: 15 }, (_, i) => { const t = i / 14, a = i * 2.4, out = (1 - t) * 1.2; return whorl(8.6 + t * 7, 1.5 + (1 - t) * 0.7 + r() * 0.4, 0.35, r() * TAU, Math.cos(a) * out, Math.sin(a) * out); });
  return { crown: mergeGeometries(layers), core: trunkOf(15.8, 0.26) };
}
function tuft() {
  return mergeGeometries([0, 1, 2].map((i) => {
    const g = new THREE.PlaneGeometry(0.8, 0.5).translate(0, 0.23, 0).rotateY((i * Math.PI) / 3);
    g.attributes.normal!.array.forEach((_, k, a) => { a[k] = k % 3 === 1 ? 1 : 0; });
    return shade(g, (_, y) => 0.45 + 0.55 * Math.min(1, y / 0.5));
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
export function forest(scene: THREE.Scene) {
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
  const zs = [0.8, 2, 3.2, 4.4, 5.2, 6.2, 7.2, 8.5, 10, 12, 15, 19, 25, 33, 45, 65, 95, 150], lanes = [...zs.map((z) => -z).reverse(), ...zs];
  const nx = X1 - X0, land = new THREE.PlaneGeometry(1, 1, nx, lanes.length - 1), pos = land.attributes.position!, uv = land.attributes.uv!, tint = new Float32Array(pos.count * 3);
  const gravel = new THREE.Color('#a39a88'), moss = new THREE.Color('#5f7038'), needles = new THREE.Color('#7a5f3d'), mix = new THREE.Color();
  for (let j = 0; j < lanes.length; j++) for (let i = 0; i <= nx; i++) {
    const k = j * (nx + 1) + i, x = X0 + i, z = lanes[j]!, a = Math.abs(z), patch = 0.5 + 0.5 * Math.sin(x * 0.21 + z * 0.5) * Math.sin(x * 0.083 - z * 0.27);
    pos.setXYZ(k, x, ground(x, z) - 0.03, z);
    uv.setXY(k, x / 3.2, z / 3.2);
    mix.copy(moss).lerp(needles, patch * 0.75).lerp(gravel, 0.6 * THREE.MathUtils.smoothstep(-a, -6.2 - patch, -4.4) * (1 - narrow(x))).multiplyScalar(open(x, z)).toArray(tint, k * 3);
  }
  land.setAttribute('color', new THREE.BufferAttribute(tint, 3));
  land.computeVertexNormals();
  const floor = new THREE.Mesh(land, flat({ vertexColors: true, map: canvas(512, 512, (c) => { c.fillStyle = '#b4b4b4'; c.fillRect(0, 0, 512, 512); specks(c, 5200, 4, ['#8d8d8d', '#d2d2d2', '#a0a0a0', '#6f6f6f', '#e6e6e6'], r); specks(c, 2600, 1.1, ['#5c5c5c', '#f2f2f2', '#7a7a7a'], r, 9); }) }));
  floor.receiveShadow = true;
  scene.add(floor);

  // the track: loose stones on the road, trodden earth on the path; its edges fade into the grass
  const across = 24, nt = (X1 - X0) * 2, track = new THREE.PlaneGeometry(1, 1, nt, across), tp = track.attributes.position!, tu = track.attributes.uv!, tone = new Float32Array(tp.count * 4);
  const stones = new THREE.Color('#c9bda6'), worn = new THREE.Color('#ddd3bf'), weeds = new THREE.Color('#8f9466'), earth = new THREE.Color('#8a6c4c');
  for (let j = 0; j <= across; j++) for (let i = 0; i <= nt; i++) {
    const k = j * (nt + 1) + i, x = X0 + i / 2, s = (j / across) * 2 - 1, a = Math.abs(s), path = narrow(x), z = middle(x) + s * (half(x) + 0.35) + 0.12 * Math.sin(x * 1.7 + s * 3) * a;
    tp.setXYZ(k, x, height(x) - 0.012 * (1 - a), z);
    tu.setXY(k, x / 1.6, z / 1.6);
    const rut = Math.exp(-(((a - 0.42) / 0.13) ** 2)), ridge = Math.exp(-((s / 0.13) ** 2)) * (0.5 + 0.5 * Math.sin(x * 0.37) * Math.sin(x * 0.11));
    mix.copy(stones).lerp(worn, rut).lerp(weeds, ridge * 0.7).lerp(earth, path).multiplyScalar(open(x, z)).toArray(tone, k * 4);
    tone[k * 4 + 3] = 1 - THREE.MathUtils.smoothstep(a, path > 0.5 ? 0.55 : 0.82, 1);
  }
  track.setAttribute('color', new THREE.BufferAttribute(tone, 4));
  track.computeVertexNormals();
  const way = new THREE.Mesh(track, flat({ vertexColors: true, transparent: true, map: canvas(512, 512, (c) => {
    c.fillStyle = '#a9a7a2'; c.fillRect(0, 0, 512, 512);
    specks(c, 9000, 2.2, ['#8b8984', '#c4c2bd', '#9b9993', '#d8d6d0', '#77756f', '#b5b2ab'], r, 1.35);
    specks(c, 700, 5, ['#d3d0c9', '#8f8d88', '#bcb9b2', '#e4e2dc'], r, 1.3);
  }) }));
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
  far.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'diffuseColor.a *= smoothstep(48.0, 62.0, vFogDepth);\n#include <opaque_fragment>'); };
  strip(-7.5, 7.5, 0.012, far, [90, 15]);

  // plants, in stretches of road so that those behind the camera are skipped
  const leaf = (map: THREE.Texture) => {
    const m = flat({ map, vertexColors: true, alphaTest: 0.35, side: THREE.DoubleSide });
    m.alphaToCoverage = true;
    m.onBeforeCompile = (s) => { clear(s); s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0')) // lit by its own normals from both sides
      .replace('#include <map_fragment>', '#include <map_fragment>\n vec2 px = fwidth(vMapUv) * 512.0; diffuseColor.a *= 1.0 + 0.45 * max(0.0, log2(max(px.x, px.y)));')
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n reflectedLight.directDiffuse *= 1.0 + 0.7 * pow(max(0.0, dot(normalize(-vViewPosition), directionalLights[0].direction)), 3.0);'); }; // needles and blades glow against the sun; // small mipmaps lose alpha: far crowns stay dense
    return m;
  };
  const needle = leaf(branches()), bark = flat({ vertexColors: true }), stone = flat({ vertexColors: true }), blade = leaf(blades());
  bark.onBeforeCompile = clear;
  const fir = spruce(), tall = pine();
  const look: Record<Kind, { parts: [THREE.BufferGeometry, THREE.Material][]; from: string; to: string }> = {
    spruce: { parts: [[fir.crown, needle], [fir.core, bark]], from: '#5f8a5c', to: '#8fae6a' },
    pine: { parts: [[tall.crown, needle], [tall.core, bark]], from: '#7fa07a', to: '#a5b87c' },
    grass: { parts: [[tuft(), blade]], from: '#6f8a4c', to: '#b3a468' },
    rock: { parts: [[rock(), stone]], from: '#6f716c', to: '#8f8b80' },
  };
  const at = new THREE.Object3D(), color = new THREE.Color(), white = new THREE.Color('#ffffff');
  for (let x = X0; x < X1; x += CHUNK) for (const kind of Object.keys(look) as Kind[]) {
    const here = all.filter((p) => p.kind === kind && p.x >= x && p.x < x + CHUNK), { parts, from, to } = look[kind];
    if (!here.length) continue;
    for (const [geo, mat] of parts) {
      const m = new THREE.InstancedMesh(geo, mat, here.length);
      here.forEach((p, i) => {
        at.position.set(p.x, ground(p.x, p.z) - 0.05, p.z);
        at.rotation.set(0, p.turn, 0);
        at.scale.set(p.size, p.size * (0.9 + p.tone * 0.3), p.size);
        at.updateMatrix();
        m.setMatrixAt(i, at.matrix);
        m.setColorAt(i, mat === bark ? white : color.set(from).lerp(mix.set(to), p.tone));
      });
      m.castShadow = kind !== 'grass';
      m.receiveShadow = true;
      scene.add(m);
    }
  }

  // the sky travels with the camera
  const dome = new THREE.Mesh(new THREE.SphereGeometry(185, 24, 32), new THREE.MeshBasicMaterial({ fog: false, toneMapped: false /* as the fog */, depthWrite: false, side: THREE.BackSide, vertexColors: true }));
  dome.renderOrder = -1;
  scene.add(dome);
  const fog = (scene.fog = new THREE.Fog(0xffffff, 22, 135));

  // what the bike and the crowns reflect: sky above, the wood around, ground below, brighter towards the sun
  const around = new THREE.Scene(), ball = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), new THREE.MeshBasicMaterial({ side: THREE.BackSide, vertexColors: true })), v = new THREE.Vector3();
  around.add(ball);

  return {
    strip, clear, around,
    /** Clear day in the light theme, dusk in the dark one. */
    air(dark: boolean) {
      const haze = new THREE.Color(dark ? '#26343f' : '#cfdcdf'), top = new THREE.Color(dark ? '#0b1420' : '#6fa3cf'), p = dome.geometry.attributes.position!;
      fog.color.copy(haze);
      shade(dome.geometry, () => 1);
      const c = dome.geometry.attributes.color!;
      for (let i = 0; i < p.count; i++) { mix.copy(haze).lerp(top, THREE.MathUtils.smoothstep(p.getY(i) / 185, 0.12, 0.8)); c.setXYZ(i, mix.r, mix.g, mix.b); }
      c.needsUpdate = true;
      const wood = new THREE.Color(dark ? '#16242a' : '#2c3d24'), soil = new THREE.Color(dark ? '#1a2024' : '#5d5440'), glow = new THREE.Color(dark ? '#6f8fc0' : '#ffe2b0');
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
    follow(camera: THREE.Camera, x: number, y: number, z: number) {
      dome.position.copy(camera.position);
      camera.updateMatrixWorld();
      rider.value.set(x, y, z).applyMatrix4(camera.matrixWorldInverse);
    },
  };
}

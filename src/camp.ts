// What stands in the bike park: earth and wooden ramps in exactly the shape the physics rides on, the gate, tents, flags and lamps. Metres; built once.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CHAIR, COFFEE, FLOOR, LANES, PARK, RAMPS, TABLE, TABLES, TENTS, bare, berm, chair, length, profile, relief, skirt, type Ramp } from './park';
import { frosty, white } from './forest';
import { smooth } from './physics';

type World = { dirt: THREE.Material; open: (x: number, z: number) => number };
type Point = [x: number, y: number, z: number];

/** A surface over a grid of nu × nv cells. */
function sheet(nu: number, nv: number, at: (u: number, v: number) => Point, flip = false) {
  const g = new THREE.BufferGeometry(), p = new Float32Array((nu + 1) * (nv + 1) * 3), index: number[] = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) p.set(at(i / nu, j / nv), (j * (nu + 1) + i) * 3);
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; index.push(...(flip ? [a, b, c, b, d, c] : [a, c, b, b, c, d])); }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3)).setIndex(index);
  g.computeVertexNormals();
  return g;
}
const base = (x: number, z: number) => FLOOR + relief(x, z);
const place = (r: Ramp, s: number, q: number): Point => { const x = r.x + (r.back ? -s : s), z = r.z + q; return [x, base(x, z) + profile(r, s, q), z]; };

export function camp(scene: THREE.Scene, world: World) {
  const add = (g: THREE.BufferGeometry, mat: THREE.Material, cast = true) => { const m = new THREE.Mesh(g, mat); m.castShadow = cast; m.receiveShadow = true; scene.add(m); return m; };

  // ---------- earth ----------
  /** Colour, bareness and texture coordinates the gravel material of the road expects. */
  const earthy = (g: THREE.BufferGeometry, cover: (x: number, y: number, z: number) => number, tone = 1) => {
    const p = g.attributes.position!, c = new Float32Array(p.count * 4), uv = new Float32Array(p.count * 2), trod = new Float32Array(p.count);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = tone * world.open(x, z) * (0.92 + 0.1 * Math.sin(x * 0.9 + z * 1.3) * Math.sin(z * 0.7));
      c.set([1.5 * k, 1.38 * k, 1.24 * k, cover(x, y, z)], i * 4);
      uv.set([x / 3, z / 3], i * 2);
      trod[i] = 0.8 + 0.2 * Math.sin(x * 0.6) * Math.sin(z * 0.8);
    }
    return g.setAttribute('color', new THREE.BufferAttribute(c, 4)).setAttribute('uv', new THREE.BufferAttribute(uv, 2)).setAttribute('trod', new THREE.BufferAttribute(trod, 1));
  };
  const long = PARK.x1 - PARK.x0 + 4, wide = PARK.side * 2, floor = add(earthy(sheet(Math.round(long * 1.2), Math.round(wide * 1.5), (u, v) => { const x = PARK.x0 - 3 + u * long, z = -PARK.side + v * wide; return [x, base(x, z), z]; }), (x, _, z) => bare(x, z) * smooth(x, PARK.x0 - 3, PARK.x0 + 2)), world.dirt, false);
  floor.renderOrder = -1;
  { // only where the earth is bare: the rest would be drawn for nothing
    const all = floor.geometry.index!.array, tone = floor.geometry.attributes.color!, some: number[] = [];
    for (let i = 0; i < all.length; i += 3) if ([0, 1, 2].some((k) => tone.getW(all[i + k]!) > 0.004)) some.push(all[i]!, all[i + 1]!, all[i + 2]!);
    floor.geometry.setIndex(some);
  }
  const rise = (x: number, y: number, z: number) => smooth(y - base(x, z), 0, 0.12); // the foot of a ramp melts into the ground
  const heaps = RAMPS.filter((r) => !r.wood).map((r) => { const w = r.width / 2 + skirt(r), s = length(r); return sheet(Math.ceil(s / 0.22), Math.ceil(w / 0.2), (u, v) => place(r, u * s, (v * 2 - 1) * w), r.back); });
  const banks = LANES.flatMap((l) => [l.x1, l.x0].map((x0, back) => sheet(60, 14, (u, v) => {
    const a = (u - 0.5) * Math.PI, d = l.r - 0.4 + v * 5.6, x = x0 + (back ? -1 : 1) * Math.cos(a) * d, z = l.z + Math.sin(a) * d;
    return [x, base(x, z) + berm(l, x, z), z];
  }, !back)));
  add(earthy(mergeGeometries([...heaps, ...banks]), rise, 1.12), world.dirt);

  // ---------- wood ----------
  const planks = document.createElement('canvas'), pen = planks.getContext('2d')!;
  planks.width = planks.height = 256;
  for (let i = 0; i < 8; i++) {
    pen.fillStyle = `hsl(${30 + (i % 3) * 3} 38% ${58 + ((i * 5) % 4) * 4}%)`;
    pen.fillRect(i * 32, 0, 32, 256);
    pen.fillStyle = 'rgba(70,40,15,.12)';
    for (let k = 0; k < 6; k++) pen.fillRect(i * 32 + 3 + ((k * 11 + i * 7) % 26), 0, 1, 256);
    pen.fillStyle = 'rgba(30,18,8,.75)';
    pen.fillRect(i * 32, 0, 2, 256);
  }
  const grain = new THREE.CanvasTexture(planks);
  grain.wrapS = grain.wrapT = THREE.RepeatWrapping;
  grain.anisotropy = 8;
  grain.colorSpace = THREE.SRGBColorSpace;
  const paint = (g: THREE.BufferGeometry, tone: (s: number, i: number) => THREE.Color, uv?: (i: number) => [number, number]) => {
    const n = g.attributes.position!.count, c = new Float32Array(n * 3), t = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { tone(0, i).toArray(c, i * 3); if (uv) t.set(uv(i), i * 2); }
    return g.setAttribute('color', new THREE.BufferAttribute(c, 3)).setAttribute('uv', new THREE.BufferAttribute(t, 2));
  };
  const pale = new THREE.Color(0.5, 0.47, 0.42), lip = new THREE.Color('#e8500a'), panel = new THREE.Color(0.24, 0.21, 0.18);
  const boards: THREE.BufferGeometry[] = [];
  for (const r of RAMPS) if (r.wood) {
    const s = length(r) * 0.9999, n = Math.ceil(s / 0.16), at = (i: number) => (i % (n + 1)) * (s / n), h = r.width / 2;
    const edge = (x: number) => (Math.abs(x - (r.down ? r.up : s)) < 0.17 || (r.both && Math.abs(x - r.up - r.flat) < 0.13) ? lip : pale);
    boards.push(paint(sheet(n, 1, (u, v) => place(r, u * s, (v * 2 - 1) * h * 0.999), r.back), (_, i) => edge(at(i)), (i) => [at(i) / 1.2, i > n ? r.width / 1.2 : 0]));
    if (!r.down) boards.push(paint(sheet(1, 1, (u, v) => { const [x, y, z] = place(r, s, (u * 2 - 1) * h * 0.999); return [x, v ? y : base(x, z) - 0.05, z]; }), () => panel, (i) => [i % 2 ? r.width / 1.2 : 0, i > 1 ? r.high / 1.2 : 0])); // the face of a drop
    for (const side of [-1, 1]) boards.push(paint(sheet(n, 1, (u, v) => { const [x, y, z] = place(r, u * s, side * h * 0.999); return [x, v ? y : base(x, z) - 0.05, z]; }, (side > 0) !== !r.back), () => panel, (i) => [at(i) / 2.4, i > n ? profile(r, at(i)) / 1.2 : 0]));
  }
  add(mergeGeometries(boards), frosty(new THREE.MeshStandardMaterial({ map: grain, vertexColors: true, roughness: 0.75, side: THREE.DoubleSide }), 0.7));

  // ---------- the camp: one mesh, colours in its corners ----------
  const things: THREE.BufferGeometry[] = [];
  const thing = (g: THREE.BufferGeometry, hue: string, x = 0, y = 0, z = 0) => { const c = new THREE.Color(hue), flat = g.index ? g.toNonIndexed() : g; things.push(paint(flat.translate(x, base(x, z) + y, z), () => c)); };
  for (const { x, z, hue } of TENTS) {
    for (const dx of [-1.6, 1.6]) for (const dz of [-1.6, 1.6]) thing(new THREE.CylinderGeometry(0.035, 0.035, 2.3, 8), '#c9ccd0', x + dx, 1.15, z + dz);
    thing(new THREE.CylinderGeometry(0.06, 2.4, 1, 4, 1).rotateY(Math.PI / 4), hue, x, 2.75, z);
    for (const [w, d, dx, dz] of [[3.4, 0.03, 0, 1.69], [3.4, 0.03, 0, -1.69], [0.03, 3.4, 1.69, 0], [0.03, 3.4, -1.69, 0]] as const) thing(new THREE.BoxGeometry(w, 0.28, d), hue, x + dx, 2.14, z + dz);
    thing(new THREE.BoxGeometry(1.7, 0.05, 0.7), '#8a6a45', x, 0.76, z);
    for (const dx of [-0.75, 0.75]) thing(new THREE.BoxGeometry(0.05, 0.74, 0.6), '#5b5f66', x + dx, 0.37, z);
    thing(new THREE.BoxGeometry(0.5, 0.34, 0.36), '#2c3036', x - 0.4, 0.96, z);
    thing(new THREE.CylinderGeometry(0.13, 0.13, 0.26, 12), hue, x + 0.35, 0.92, z);
  }
  /** Folding chairs and little folding tables with mugs around a camp fire. */
  function coffee() {
    /** Puts a piece built around the origin, x towards the fire, on the circle at angle `a`. */
    const seat = (a: number, far: number) => {
      const put = (g: THREE.BufferGeometry, hue: string) => thing(g.rotateY(Math.PI - a).translate(far * Math.cos(a), 0, far * Math.sin(a)), hue, COFFEE.x, 0, COFFEE.z);
      const pole = (p: Point, q: Point, hue: string, r = 0.011) => { const from = new THREE.Vector3(...p), to = new THREE.Vector3(...q), d = to.clone().sub(from); put(new THREE.CylinderGeometry(r, r, d.length(), 7).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())).translate((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2), hue); };
      return { put, pole };
    };
    const metal = '#8d9298', cloths = ['#2f6b5e', '#c4562a', '#2d4f7c', '#b58a2a', '#6d3b52'];
    cloths.forEach((cloth, i) => {
      const { put, pole } = seat(chair(i), CHAIR);
      for (const z of [-0.28, 0.28]) { // two crossed legs, a back post and an arm rest on each side
        pole([0.27, 0, z], [-0.27, 0.42, z], metal);
        pole([-0.3, 0, z], [0.25, 0.42, z], metal);
        pole([-0.27, 0.42, z], [-0.43, 0.86, z], metal);
        pole([-0.33, 0.6, z], [0.2, 0.6, z], '#22252a', 0.02);
        pole([0.2, 0.6, z], [0.25, 0.42, z], metal);
      }
      for (const [x, y] of [[0.25, 0.42], [-0.43, 0.86], [-0.3, 0.02], [0.27, 0.02]] as const) pole([x, y, -0.28], [x, y, 0.28], metal);
      put(sheet(12, 6, (u, v) => { // the cloth hangs between the front bar and the top of the back
        const t = u < 0.5 ? u * 2 : u * 2 - 1, sag = 0.05 * Math.sin(Math.PI * v) * Math.sin(Math.PI * u);
        return u < 0.5 ? [0.25 - 0.49 * t, 0.42 - 0.1 * Math.sin((t * Math.PI) / 2) - sag, (v - 0.5) * 0.54] : [-0.24 - 0.19 * t, 0.32 + 0.54 * t - sag, (v - 0.5) * 0.54];
      }), cloth);
    });
    TABLES.forEach((k, i) => {
      const { put, pole } = seat(chair(k + 0.5), TABLE.far), { high } = TABLE;
      for (let s = 0; s < 5; s++) put(new THREE.BoxGeometry(0.068, 0.012, 0.5).translate((s - 2) * 0.074, high, 0), '#b9bec4');
      for (const z of [-0.2, 0.2]) { pole([-0.16, 0, z], [0.16, high, z], metal); pole([0.16, 0, z], [-0.16, high, z], metal); }
      const mugs = [['#e9e4d8', -0.08, -0.13], ['#c23a2c', 0.07, 0.02], ['#2b5fa8', -0.06, 0.16]] as const;
      for (const [hue, x, z] of mugs.slice(0, i === 1 ? 3 : 2)) {
        put(new THREE.CylinderGeometry(0.042, 0.038, 0.09, 18).translate(x, high + 0.051, z), hue);
        put(new THREE.TorusGeometry(0.026, 0.006, 6, 14).translate(x + 0.055, high + 0.05, z), hue);
        put(new THREE.CylinderGeometry(0.036, 0.036, 0.002, 18).translate(x, high + 0.097, z), '#1e0d05');
      }
      if (i === 1) return;
      put(new THREE.CylinderGeometry(0.055, 0.075, 0.17, 10).translate(0.02, high + 0.09, 0.17), '#3a3f46'); // the pot
      put(new THREE.ConeGeometry(0.05, 0.05, 10).translate(0.02, high + 0.2, 0.17), '#3a3f46');
      put(new THREE.TorusGeometry(0.05, 0.008, 6, 14).translate(0.1, high + 0.1, 0.17), '#15171a');
    });
    for (let i = 0; i < 11; i++) { const a = (i / 11) * Math.PI * 2, s = 0.13 + 0.03 * Math.sin(i * 5); thing(new THREE.IcosahedronGeometry(s, 1).scale(1.15, 0.75, 1).rotateY(i).translate(0.58 * Math.cos(a), 0.05, 0.58 * Math.sin(a)), i % 3 ? '#6d6a64' : '#58554f', COFFEE.x, 0, COFFEE.z); }
    thing(new THREE.CylinderGeometry(0.5, 0.5, 0.03, 20), '#1b1816', COFFEE.x, 0.015, COFFEE.z);
    for (let i = 0; i < 6; i++) thing(new THREE.CylinderGeometry(0.045, 0.055, 0.72, 8).rotateZ(1.05).translate(0.16, 0.2, 0).rotateY((i * Math.PI) / 3 + 0.2), i % 2 ? '#3b2616' : '#241710', COFFEE.x, 0, COFFEE.z);
  }
  const hues = ['#d8352f', '#f0ede4', '#2b5fd9', '#e0a020', '#148a8a'], flags: [number, number][] = [[454, -9], [454, 9], [500, -7.5], [500, 7.5], [490, -34], [508, -34], [500, 34], [540, 34], [560, -20], [560, 20], [656, -9], [656, 9], [656, -31], [656, 31], [454, -64], [454, 64], [567, -62], [567, 62], [492, -83], [556, -83], [492, 83], [556, 83], [690, -9], [690, 9], [724, -9], [764, -9], [764, 9]];
  flags.forEach(([x, z], i) => {
    thing(new THREE.CylinderGeometry(0.025, 0.04, 4.2, 8), '#d6d8db', x, 2.1, z);
    const cloth = sheet(8, 6, (u, v) => [u * 0.75 * (1 - 0.25 * v * v), 1.4 + v * 2.7, 0.08 * Math.sin(u * 5 + v * 2) * u]);
    thing(cloth, hues[i % 5]!, x, 0, z);
  });
  // gate over the road
  const gate = PARK.x0 + 3;
  for (const z of [-4.6, 4.6]) { thing(new THREE.BoxGeometry(0.36, 4.4, 0.36), '#3a2c1f', gate, 2.2, z); thing(new THREE.BoxGeometry(0.7, 0.5, 0.7), '#57534c', gate, 0.25, z); }
  thing(new THREE.BoxGeometry(0.3, 0.3, 10), '#3a2c1f', gate, 4.45, 0);
  thing(new THREE.BoxGeometry(0.1, 1.05, 6.6), '#d8450f', gate, 3.7, 0);
  coffee();
  add(mergeGeometries(things), frosty(new THREE.MeshStandardMaterial({ map: white, vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }), 0.95));

  const sign = document.createElement('canvas'), ink = sign.getContext('2d')!;
  sign.width = 1024; sign.height = 160;
  ink.fillStyle = '#d8450f'; ink.fillRect(0, 0, 1024, 160);
  ink.fillStyle = '#fff'; ink.font = '800 122px system-ui, sans-serif'; ink.textAlign = 'center'; ink.textBaseline = 'middle'; ink.letterSpacing = '10px';
  ink.fillText('БАЙК-ПАРК', 512, 86);
  const print = new THREE.CanvasTexture(sign);
  print.colorSpace = THREE.SRGBColorSpace;
  print.anisotropy = 8;
  for (const s of [-1, 1]) { const g = new THREE.PlaneGeometry(6.5, 1.015).rotateY((s * Math.PI) / 2), m = add(g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(12).fill(1), 3)), frosty(new THREE.MeshStandardMaterial({ map: print, vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }), 0), false); m.position.set(gate + s * 0.056, FLOOR + 3.7, 0); }

  // strings of lamps between the flag poles; they are lit at dusk
  const bulbs: THREE.BufferGeometry[] = [], bulb = new THREE.IcosahedronGeometry(0.055, 1);
  for (const [a, b] of [[4, 5], [6, 7], [0, 2], [1, 3], [10, 12], [11, 13], [18, 19], [20, 21], [24, 25]] as const) for (let i = 1; i < 18; i++) { const t = i / 18, [x, z] = flags[a]!, [x1, z1] = flags[b]!; bulbs.push(bulb.clone().translate(x + (x1 - x) * t, base(x, z) + (base(x1, z1) - base(x, z)) * t + 4 - 3.2 * t * (1 - t), z + (z1 - z) * t)); }
  const glow = new THREE.MeshBasicMaterial();
  add(mergeGeometries(bulbs), glow, false).receiveShadow = false;

  // the camp fire: soft spots of light that rise, shrink and cool, and smoke above them
  const spot = document.createElement('canvas'), dab = spot.getContext('2d')!, fade = dab.createRadialGradient(32, 32, 0, 32, 32, 32);
  spot.width = spot.height = 64;
  for (const [t, a] of [[0, 1], [0.35, 0.6], [0.7, 0.15], [1, 0]] as const) fade.addColorStop(t, `rgba(255,255,255,${a})`);
  dab.fillStyle = fade; dab.fillRect(0, 0, 64, 64);
  const soft = new THREE.CanvasTexture(spot), y0 = base(COFFEE.x, COFFEE.z);
  soft.colorSpace = THREE.SRGBColorSpace;
  const puff = (light: boolean) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: soft, transparent: true, depthWrite: false, fog: false, blending: light ? THREE.AdditiveBlending : THREE.NormalBlending })); s.renderOrder = 3; scene.add(s); return s; };
  const smoke = Array.from({ length: 7 }, () => puff(false)), halo = puff(true), flames = Array.from({ length: 22 }, () => puff(true)), hot = new THREE.Color('#ffd070'), cool = new THREE.Color('#e03a08');
  halo.position.set(COFFEE.x, y0 + 0.45, COFFEE.z);
  halo.material.color.set('#ff7a22');
  /** Your mug: it waits on a table until you sit down. */
  function mug() {
    const paintOne = (g: THREE.BufferGeometry, hue: string) => { const c = new THREE.Color(hue); return paint(g.toNonIndexed(), () => c); };
    const m = add(mergeGeometries([paintOne(new THREE.CylinderGeometry(0.042, 0.038, 0.09, 24, 1, true), '#e8a020'), paintOne(new THREE.CircleGeometry(0.038, 24).rotateX(Math.PI / 2).translate(0, -0.045, 0), '#e8a020'), paintOne(new THREE.TorusGeometry(0.026, 0.006, 8, 18).translate(-0.055, 0, 0), '#e8a020'), paintOne(new THREE.CircleGeometry(0.039, 24).rotateX(-Math.PI / 2).translate(0, 0.032, 0), '#1e0d05')]), frosty(new THREE.MeshStandardMaterial({ map: white, vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }), 0));
    m.visible = false;
    return m;
  }
  return {
    mug,
    /** `t` seconds: any clock. */
    burn(t: number) {
      flames.forEach((s, i) => {
        const age = (t * (0.9 + (i % 5) * 0.13) + i * 0.377) % 1, a = i * 2.4, out = 0.2 * (1 - age) * ((i % 4) / 3);
        s.position.set(COFFEE.x + Math.cos(a) * out + 0.05 * Math.sin(t * 5 + i) * age, y0 + 0.14 + age * (0.65 + (i % 3) * 0.16), COFFEE.z + Math.sin(a) * out);
        s.scale.set(0.42 * (1 - age * 0.8), 0.6 * (1 - age * 0.6), 1);
        s.material.color.copy(hot).lerp(cool, age).multiplyScalar(1.6);
        s.material.opacity = Math.min(1, age * 6) * (1 - age) * 0.75;
      });
      smoke.forEach((s, i) => {
        const age = (t * 0.17 + i / 7) % 1;
        s.position.set(COFFEE.x + age * 0.9 + 0.1 * Math.sin(t + i * 2), y0 + 0.9 + age * 3, COFFEE.z + age * 0.4);
        s.scale.setScalar(0.35 + age * 1.5);
        s.material.color.setScalar(0.55);
        s.material.opacity = Math.min(1, age * 5) * (1 - age) * 0.16;
      });
      halo.scale.setScalar(3.4 + 0.25 * Math.sin(t * 9) + 0.15 * Math.sin(t * 23));
    },
    lamps(dark: boolean) { glow.color.set('#ffd9a0').multiplyScalar(dark ? 5 : 1.1); halo.material.opacity = dark ? 0.4 : 0.12; },
  };
}

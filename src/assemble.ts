// Puts a bike of the ride together: parts welded into few meshes, as plain data. Runs beside the page, in assemble.worker.ts.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { coarse } from './coarse';
import type { Rider } from './fit';
import { points, type Base } from './geometry';
import { buildModel, type Cockpit } from './model3d';
import { build, Geos, makeMats, tapeMat } from './scene3d';

/** The 3D view builds a bike of 150 parts; here everything that moves together becomes one mesh per material. `only`: one material for all; if it takes colours from the corners, the parts are also made coarser. */
export function weld(root: THREE.Object3D, moving: Set<THREE.Object3D>, geos: Geos, only?: THREE.Material) {
  root.updateMatrixWorld(true);
  const bins = new Map<string, { to: THREE.Object3D; mat: THREE.Material; cast: boolean; from: THREE.Mesh[] }>(), done: THREE.Object3D[] = [], spare = new THREE.Matrix4();
  root.traverse((o) => {
    if (o instanceof THREE.InstancedMesh) { // tread and chain links: plain boxes, and none on the ghost
      if (only) return void done.push(o);
      o.geometry.computeBoundingBox();
      const size = o.geometry.boundingBox!.getSize(new THREE.Vector3()), mid = o.geometry.boundingBox!.getCenter(new THREE.Vector3());
      o.geometry = geos.get(null, () => new THREE.BoxGeometry(size.x, size.y, size.z).translate(mid.x, mid.y, mid.z));
      o.castShadow = false;
      return;
    }
    if (!(o instanceof THREE.Mesh) || o instanceof THREE.SkinnedMesh || o.children.length || moving.has(o)) return;
    let to = o.parent!;
    while (to !== root && !moving.has(to)) to = to.parent!;
    o.geometry.computeBoundingSphere();
    const mat = only ?? (o.material as THREE.Material), cast = o.castShadow && o.geometry.boundingSphere!.radius > 30, id = `${to.uuid} ${mat.uuid} ${cast}`; // millimetres: bolts throw no visible shade
    if (!bins.has(id)) bins.set(id, { to, mat, cast, from: [] });
    bins.get(id)!.from.push(o);
    done.push(o);
  });
  for (const { to, mat, cast, from } of bins.values()) {
    const inverse = to.matrixWorld.clone().invert();
    const m = new THREE.Mesh(geos.get(null, () => mergeGeometries(from.map((o) => {
      const g = new THREE.BufferGeometry(), n = o.geometry.attributes.position!.count, index = o.geometry.index ? Uint32Array.from(o.geometry.index.array) : Uint32Array.from({ length: n }, (_, i) => i);
      for (const name of ['position', 'normal']) g.setAttribute(name, o.geometry.attributes[name]!.clone());
      g.setAttribute('uv', o.geometry.attributes.uv?.clone() ?? new THREE.BufferAttribute(new Float32Array(n * 2), 2));
      spare.multiplyMatrices(inverse, o.matrixWorld);
      if (spare.determinant() < 0) for (let i = 0; i < index.length; i += 3) [index[i], index[i + 1]] = [index[i + 1]!, index[i]!]; // mirrored parts keep their outside out
      g.setIndex(new THREE.BufferAttribute(index, 1)).applyMatrix4(spare);
      if (!only?.vertexColors) return g;
      const mat = o.material as THREE.MeshStandardMaterial, light = mat.name === 'spoke' ? g : coarse(g, 9), color = new Float32Array(light.attributes.position!.count * 3);
      for (let i = 0; i < color.length; i += 3) mat.color.toArray(color, i);
      return light.setAttribute('color', new THREE.BufferAttribute(color, 3));
    }))), mat);
    m.castShadow = cast;
    m.receiveShadow = true;
    to.add(m);
  }
  for (const o of done) o.removeFromParent();
}

/** `own`: every material apart; `ghost`: all in one; `guest`: one that takes its colours from the corners, and coarser. */
export type Job = { base: Base; person: Rider; cockpit?: Cockpit; paint: string; kind: 'own' | 'ghost' | 'guest' };
type Shape = { attributes: Record<string, [ArrayLike<number>, number]>; index?: ArrayLike<number> };
/** An object of three.js as data. `mat`: a name in makeMats, `only`, or the repeat of the bar tape. */
export type Piece = { name: string; at: number[]; children: Piece[]; mesh?: { shape: Shape; mat: string | number; cast: boolean; many?: Float32Array } };

const STEERED = /^(bar$|stem|spacer|steerer|topCap)/, WHEEL = /^(fork|frontWheel|discFront|caliperFront)/, CRANK = /^(chainring|crank|pedal)/, REAR = /^(rearWheel|discRear|cog)/;
export function assemble({ base, person, cockpit, paint, kind }: Job): Piece {
  const p = points(base), root = new THREE.Group(), geos = new Geos(), mats = makeMats(), owned: THREE.Material[] = [], group = (to: THREE.Object3D, name: string) => { const g = new THREE.Group(); g.name = name; to.add(g); return g; };
  mats.frame.color.set(paint);
  mats.metal.color.set(0x7b7f86);
  const only = kind === 'own' ? undefined : new THREE.MeshStandardMaterial({ vertexColors: kind === 'guest' });
  const body = group(root, 'body'), crank = group(root, 'crank');
  const steered = (top: { x: number; y: number }) => { const fork = group(root, 'fork'), steer = group(group(fork, 'turn'), 'steer'); fork.position.set(top.x, top.y, 0); steer.position.set(-top.x, -top.y, 0); return steer; };
  const steer = steered(p.htTop), nose = base.nose ? steered(p.steerTop) : steer; // a front wheel far ahead of the bar turns about its own axis
  const moving = new Set<THREE.Object3D>([body, steer, nose, crank]);
  for (const part of buildModel(base, person, cockpit)) {
    const o = build(part, { geos, mats, owned, textures: [] });
    (STEERED.test(part.id) ? steer : WHEEL.test(part.id) ? nose : CRANK.test(part.id) ? crank : body).add(o);
    o.name = /^pedal[RL]/.test(part.id) ? 'pedal' : /^(frontWheel|discFront)/.test(part.id) ? 'front' : REAR.test(part.id) ? 'rear' : '';
    if (o.name) moving.add(o);
  }
  weld(root, moving, geos, only);
  const names = new Map<THREE.Material, string | number>(Object.entries(mats).map(([k, m]) => [m, k]));
  for (const m of owned) names.set(m, (m as THREE.MeshStandardMaterial).bumpMap!.repeat.x);
  if (only) names.set(only, 'only');
  return flat(root, names);
}
function flat(o: THREE.Object3D, names: Map<THREE.Material, string | number>): Piece {
  const piece: Piece = { name: o.name, at: [...o.position.toArray(), ...o.quaternion.toArray(), ...o.scale.toArray()], children: o.children.map((c) => flat(c, names)).filter((c) => c.name || c.mesh || c.children.length) };
  if (o instanceof THREE.Mesh) {
    const g = o.geometry as THREE.BufferGeometry;
    piece.mesh = { shape: { attributes: Object.fromEntries(Object.entries(g.attributes).map(([k, a]) => [k, [a.array, a.itemSize]])), index: g.index?.array }, mat: names.get(o.material)!, cast: o.castShadow };
    if (o instanceof THREE.InstancedMesh) piece.mesh.many = o.instanceMatrix.array as Float32Array;
  }
  return piece;
}
/** The object again, on the page. */
export function revive(piece: Piece, geos: Geos, mat: (name: string | number) => THREE.Material): THREE.Object3D {
  const { mesh, at } = piece;
  let o: THREE.Object3D = new THREE.Group();
  if (mesh) {
    const g = geos.get(null, () => new THREE.BufferGeometry());
    for (const [k, [a, size]] of Object.entries(mesh.shape.attributes)) g.setAttribute(k, new THREE.BufferAttribute(a as Float32Array, size));
    if (mesh.shape.index) g.setIndex(new THREE.BufferAttribute(mesh.shape.index as Uint32Array, 1));
    if (mesh.many) {
      const many = new THREE.InstancedMesh(g, mat(mesh.mat), 0);
      many.count = mesh.many.length / 16;
      many.instanceMatrix = new THREE.InstancedBufferAttribute(mesh.many, 16);
      o = many;
    } else o = new THREE.Mesh(g, mat(mesh.mat));
    o.castShadow = mesh.cast;
    o.receiveShadow = true;
  }
  o.name = piece.name;
  o.position.fromArray(at); o.quaternion.fromArray(at, 3); o.scale.fromArray(at, 7);
  for (const c of piece.children) o.add(revive(c, geos, mat));
  return o;
}
/** What is handed over between the threads without a copy. */
export function buffers(piece: Piece, out = new Set<ArrayBuffer>()): Set<ArrayBuffer> {
  if (piece.mesh) for (const a of [...Object.values(piece.mesh.shape.attributes).map(([a]) => a), piece.mesh.shape.index, piece.mesh.many]) if (a) out.add((a as Float32Array<ArrayBuffer>).buffer);
  for (const c of piece.children) buffers(c, out);
  return out;
}

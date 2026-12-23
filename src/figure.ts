// The rider: legs follow the pedals, arms follow the bar, the head looks into the turn. Same millimetre space as the bike model.
import * as THREE from 'three';
import { ParametricGeometry } from 'three/addons/geometries/ParametricGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FOREARM, TORSO, UPPER_ARM, type Pose } from './physics';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), Z = V(0, 0, 1), TAU = Math.PI * 2;

/** Middle joint of a two-bone limb from a to b, bent towards `pole`. */
export function joint(a: THREE.Vector3, b: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3): THREE.Vector3 {
  const dir = b.clone().sub(a), d = Math.min(dir.length(), (l1 + l2) * 0.999), k = (l1 ** 2 - l2 ** 2 + d ** 2) / (2 * d);
  dir.normalize();
  const out = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
  return a.clone().addScaledVector(dir, k).addScaledVector(out, Math.sqrt(Math.max(0, l1 ** 2 - k ** 2)));
}

/** Rows of [position, value, value…] with rising positions; a smooth curve through every value. */
type Rows = readonly (readonly number[])[];
export function curve(rows: Rows, t: number): number[] {
  const n = rows.length, i = Math.min(n - 2, Math.max(0, rows.filter((r) => r[0]! <= t).length - 1));
  const p = rows[i]!, q = rows[i + 1]!, h = q[0]! - p[0]!, s = Math.min(1, Math.max(0, (t - p[0]!) / h));
  const slope = (k: number, c: number) => { const a = rows[Math.max(0, k - 1)]!, b = rows[Math.min(n - 1, k + 1)]!; return (b[c]! - a[c]!) / (b[0]! - a[0]!); };
  return p.slice(1).map((v, j) => {
    const c = j + 1, w = q[c]!, m = slope(i, c) * h, k = slope(i + 1, c) * h;
    return v + s * (m + s * (3 * (w - v) - 2 * m - k + s * (2 * (v - w) + m + k)));
  });
}

type Shape = (u: number, v: number, out: THREE.Vector3) => void; // u around, v along; both 0…1
const skinOf = (f: Shape, around = 28, along = 24) => new ParametricGeometry(f, around, along);
/** A limb along +y; +x is its back (hamstring, calf, triceps). Rows: share of the length, radius, extra radius at the back. */
function limb(len: number, rows: Rows, from = 0, to = 1, more = 0, ends = [1, 1]) {
  const cap = 0.12;
  return skinOf((u, v, out) => {
    const e = v < cap ? 1 - v / cap : v > 1 - cap ? (v - 1 + cap) / cap : 0, t = from + (to - from) * Math.min(1, Math.max(0, (v - cap) / (1 - 2 * cap)));
    const [r, back] = curve(rows, t) as [number, number], a = u * TAU, R = r + more, round = Math.cos((e * Math.PI) / 2), over = Math.sin((e * Math.PI) / 2) * R * (v < 0.5 ? -ends[0]! : ends[1]!);
    out.set(Math.cos(a) * (R + back * Math.max(0, Math.cos(a)) ** 1.5) * round, t * len + over, -Math.sin(a) * R * round);
  });
}

const THIGH: Rows = [[0, 84, 12], [0.35, 80, 8], [0.7, 64, 4], [0.9, 55, 0], [1, 53, 0]], CALF: Rows = [[0, 52, 0], [0.12, 48, 8], [0.3, 47, 20], [0.55, 40, 12], [0.8, 30, 2], [1, 32, 0]];
const ARM: Rows = [[0, 56, 0], [0.3, 49, 5], [0.7, 41, 3], [1, 37, 0]], FORE: Rows = [[0, 37, 0], [0.25, 40, 3], [0.6, 32, 0], [0.88, 25, 0], [1, 27, 0]];
// share of the back's length, depth to the front, depth to the back, half width
const TRUNK: Rows = [[-0.24, 62, 80, 104], [-0.14, 92, 116, 146], [-0.02, 102, 118, 160], [0.2, 100, 98, 148], [0.48, 106, 100, 160], [0.72, 110, 106, 182], [0.9, 96, 100, 178], [1.02, 74, 82, 128], [1.1, 58, 64, 76]];

export type Mats = Record<'skin' | 'top' | 'shorts' | 'shoe' | 'accent' | 'hair', THREE.Material>;
type Limbs = { side: number; leg: THREE.Group[]; arm: THREE.Group[]; foot: THREE.Group; hand: THREE.Group };
export class Figure {
  group = new THREE.Group();
  private geos: THREE.BufferGeometry[] = [];
  private limbs: Limbs[];
  private head = new THREE.Group();
  private H: number;
  constructor(private pose: Pose, height: number, private pivot: { x: number; y: number }, private axis: THREE.Vector3, private pedalZ: number, private m: Mats) {
    const H = (this.H = height * 10), k = H / 1780, { hip, shoulder } = pose, sized = (rows: Rows) => rows.map(([t, ...r]) => [t!, ...r.map((x) => x * k)]);
    const dir = V(shoulder.x - hip.x, shoulder.y - hip.y, 0).normalize(), front = V(dir.y, -dir.x, 0), trunk = sized(TRUNK);
    /** Part of the trunk's surface, `more` mm thicker; `patch` keeps its edges flush. */
    const wrap = (v0: number, v1: number, mat: keyof Mats, more = 0, u0 = 0, u1 = 1, patch = false) => {
      const flush = (t: number) => Math.min(1, Math.min(t, 1 - t) * 7);
      this.add(this.group, skinOf((u, v, out) => {
        const t = v0 + (v1 - v0) * v, a = (u0 + (u1 - u0) * u) * TAU, [f, b, w] = curve(trunk, t) as [number, number, number];
        const x = Math.cos(a), z = Math.sin(a), e = more * k * (patch ? flush(u) * flush(v) : 1), lie = (c: number) => Math.sign(c) * Math.abs(c) ** 0.86, bend = -34 * k * Math.sin(Math.PI * Math.min(1, Math.max(0, t)));
        out.set(hip.x, hip.y, 0).addScaledVector(dir, t * TORSO * H).addScaledVector(front, bend + lie(x) * ((x > 0 ? f : b) + e)).setZ(-lie(z) * (w + e));
      }, 40, 28), mat);
    };
    wrap(-0.24, 0.1, 'shorts', 2);
    wrap(0.03, 1.1, 'top', 7);
    wrap(0.03, 0.055, 'accent', 9); // hem
    wrap(0.6, 0.68, 'accent', 8.5); // chest band
    wrap(1.06, 1.13, 'accent', 10); // collar
    for (const u of [0.4, 0.5, 0.6]) wrap(0.09, 0.36, 'top', 19, u - 0.047, u + 0.047, true); // back pockets
    this.add(this.group, new THREE.SphereGeometry(1, 20, 12).scale(98 * k, 60 * k, 136 * k), 'shorts').position.copy(V(hip.x, hip.y, 0).addScaledVector(dir, -0.2 * TORSO * H));

    const head = V(shoulder.x, shoulder.y, 0).addScaledVector(dir, 100 * k).add(V(75 * k, 130 * k, 0));
    const from = V(shoulder.x, shoulder.y, 0).addScaledVector(dir, 30 * k), neck = this.part(this.group, [[limb(from.distanceTo(head), sized([[0, 62, 0], [0.5, 53, 0], [1, 54, 0]])), 'skin']]);
    this.place(neck, from, head);
    this.head.position.copy(head);
    this.head.scale.setScalar(k);
    this.group.add(this.head);
    this.face();

    const [thigh, calf, arm, fore] = [sized(THIGH), sized(CALF), sized(ARM), sized(FORE)] as const, L = 0.245 * H;
    this.limbs = [1, -1].map((side) => {
      const foot = new THREE.Group();
      foot.scale.setScalar(k);
      this.group.add(foot);
      this.shoe(foot);
      return {
        side, foot, hand: this.glove(side, k),
        leg: [
          this.part(this.group, [[limb(L, thigh, 0.55, 1), 'skin'], [limb(L, thigh, 0, 0.7, 6 * k, [1, 0.12]), 'shorts'], [limb(L, thigh, 0.66, 0.715, 7 * k, [0.1, 0.1]), 'accent']]),
          this.part(this.group, [[limb(L, calf, 0, 0.9), 'skin'], [limb(L, calf, 0.64, 1, 3.5 * k, [0.12, 1]), 'top'], [limb(L, calf, 0.67, 0.72, 4.5 * k, [0.1, 0.1]), 'accent']]),
        ],
        arm: [
          this.part(this.group, [[limb(UPPER_ARM * H, arm, 0.4, 1), 'skin'], [limb(UPPER_ARM * H, arm, 0, 0.62, 7 * k, [1, 0.12]), 'top'], [limb(UPPER_ARM * H, arm, 0.57, 0.635, 8 * k, [0.1, 0.1]), 'accent']]),
          this.part(this.group, [[limb(FOREARM * H, fore, 0, 0.93), 'skin'], [limb(FOREARM * H, fore, 0.74, 0.82, 4 * k, [0.12, 0.12]), 'shoe']]),
        ],
      };
    });
  }
  private add(to: THREE.Object3D, g: THREE.BufferGeometry, mat: keyof Mats) {
    const m = new THREE.Mesh(g, this.m[mat]);
    m.castShadow = true;
    this.geos.push(g);
    to.add(m);
    return m;
  }
  private part(to: THREE.Object3D, meshes: [THREE.BufferGeometry, keyof Mats][]) {
    const g = new THREE.Group();
    for (const [geo, mat] of meshes) this.add(g, geo, mat);
    to.add(g);
    return g;
  }
  /** Head, glasses and a ribbed helmet around the origin, facing +x. */
  private face() {
    const ball = (x: number, y: number, z: number, sx: number, sy: number, sz: number, mat: keyof Mats) => this.add(this.head, new THREE.SphereGeometry(1, 20, 14).scale(sx, sy, sz).translate(x, y, z), mat);
    this.add(this.head, skinOf((u, v, out) => { // a skull narrowing to the chin
      const a = u * TAU, p = v * Math.PI, y = -Math.cos(p), r = Math.sin(p), low = Math.max(0, -y);
      out.set(Math.cos(a) * r * (Math.cos(a) > 0 ? 88 + 8 * low : 98 - 26 * low) + 10 * low, y * 112, -Math.sin(a) * r * (77 - 22 * low));
    }, 32, 24), 'skin');
    ball(-14, 12, 0, 90, 82, 81, 'hair');
    ball(94, -14, 0, 17, 19, 12, 'skin'); // nose
    ball(80, -52, 0, 12, 7, 24, 'skin'); // lips
    for (const s of [-1, 1]) {
      ball(-2, -14, s * 77, 17, 27, 8, 'skin'); // ears
      for (const x of [34, -26]) this.add(this.head, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(x, 26, s * 86), V(x * 0.7 + 4, -30, s * 80), V(30, -92, s * 34), V(34, -106, 0)]), 16, 3, 6), 'shoe'); // straps
    }
    this.add(this.head, skinOf((u, v, out) => { // wraparound glasses
      const a = (u - 0.5) * 2.5, y = 12 - 32 * (1 - v) * (1 - 0.35 * Math.abs(u - 0.5) * 2);
      out.set(Math.cos(a) * 98, y, -Math.sin(a) * 82);
    }, 24, 4), 'shoe');
    // a shell around the head's long axis: p runs from the forehead over the top to the back, q across it
    const shell = (p0: number, p1: number, q0: number, q1: number, grow: number, mat: keyof Mats) => this.add(this.head, skinOf((u, v, out) => {
      const p = p0 + (p1 - p0) * v, q = q1 + (q0 - q1) * u, edge = Math.min(1, Math.min(u, 1 - u) * 5), g = 1 + grow * edge;
      out.set(-10 + 132 * g * Math.cos(p), 24 + 108 * g * Math.sin(p) * Math.cos(q), 98 * g * Math.sin(p) * Math.sin(q));
    }, 14, 26), mat);
    const half = Math.PI / 2;
    shell(0, Math.PI, -half, half, -0.05, 'shoe');
    for (const q of [-1.12, -0.56, 0, 0.56, 1.12]) shell(0.02, Math.PI - 0.02, q - 0.17, q + 0.17, 0.07, 'top');
    for (const s of [-1, 1]) shell(0, Math.PI, s > 0 ? half - 0.2 : -half - 0.1, s > 0 ? half + 0.1 : -half + 0.2, 0.06, 'top');
    shell(0, 0.5, -half, half, 0.045, 'top');
    shell(1.35, 1.6, -half, half, 0.045, 'accent');
    shell(2.6, Math.PI, -half, half, 0.045, 'top');
    ball(-112, -8, 0, 12, 12, 26, 'shoe'); // dial of the retention
    this.head.children.slice(-10).forEach((o) => { o.rotation.z = -0.1; });
  }
  /** A shoe around the ankle's column, ball of the foot over the pedal axle at the origin. */
  private shoe(foot: THREE.Group) {
    const body: Rows = [[0, 26, 84], [0.12, 35, 92], [0.35, 37, 90], [0.55, 44, 64], [0.8, 46, 48], [1, 30, 36]];
    const last = (low: number, high: (y: number) => number, more: number, a = 0, b = 1) => skinOf((u, v, out) => {
      const t = a + (b - a) * v, [w, top] = curve(body, t) as [number, number], end = Math.min(1, Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 10))), c = u * TAU, y1 = high(top) + more, x = Math.sin(c), y = Math.cos(c);
      out.set(-140 + 272 * t, (low + y1) / 2 + ((y1 - low) / 2) * Math.sign(y) * Math.abs(y) ** 0.8 * end, Math.sign(x) * Math.abs(x) ** 0.8 * (w + more) * end);
    }, 28, 26);
    this.add(foot, last(12, (y) => y, 0), 'shoe');
    this.add(foot, last(7, () => 20, 3), 'top'); // sole
    for (const t of [0.5, 0.66]) this.add(foot, last(20, (y) => y, 2.5, t, t + 0.07), 'accent'); // straps
  }
  /** A gloved hand closed around a grip; the grip's axis is z. */
  private glove(side: number, k: number) {
    const finger = (z: number, r: number, reach: number) => new THREE.TorusGeometry(25, r, 8, 14, reach).rotateZ(2.5 - reach).translate(0, 0, z), g = new THREE.Group();
    const whole = [...[-30, -11, 8, 26].map((z, i) => finger(z, [9, 10, 10, 8.5][i]!, 3.9)), new THREE.SphereGeometry(1, 16, 12).scale(34, 15, 42).rotateZ(0.5).translate(-14, 27, 0), new THREE.CapsuleGeometry(10, 34, 4, 10).rotateX(1.2).rotateZ(0.9).translate(-24, 2, -side * 34)];
    this.add(g, mergeGeometries(whole.map((x) => x.toNonIndexed())), 'shoe');
    for (const x of whole) x.dispose();
    g.scale.setScalar(k);
    this.group.add(g);
    return g;
  }
  /** Lays a limb from a to b with its back turned away from the bend. */
  private place(o: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3) {
    const y = b.clone().sub(a).normalize(), x = y.clone().cross(Z).normalize();
    o.position.copy(a);
    o.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, x.clone().cross(y)));
  }
  move(crank: number, steer: number, lean: number) {
    const { H, pose } = this, k = H / 1780, pivot = V(this.pivot.x, this.pivot.y, 0), turned = new THREE.Quaternion().setFromAxisAngle(this.axis, -steer);
    this.head.rotation.set(-lean * 0.6, -lean * 0.5, 0, 'YXZ'); // eyes level and into the turn
    for (const { side, leg, arm, foot, hand } of this.limbs) {
      const a = -Math.PI / 6 - crank + (side > 0 ? 0 : Math.PI), pedal = V(172.5 * Math.cos(a), 172.5 * Math.sin(a), side * this.pedalZ);
      foot.position.set(pedal.x, pedal.y, pedal.z);
      const ankle = V(pedal.x - 85 * k, pedal.y + 85 * k, pedal.z), hip = V(pose.hip.x, pose.hip.y - 15, side * 92 * k), knee = joint(hip, ankle, 0.245 * H, 0.246 * H, V(1, 0.4, 0));
      this.place(leg[0]!, hip, knee);
      this.place(leg[1]!, knee, ankle);
      const spot = (y: number) => V(pose.hand.x, pose.hand.y + y, side * pose.hand.z).sub(pivot).applyQuaternion(turned).add(pivot);
      hand.position.copy(spot(-20));
      hand.quaternion.copy(turned).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), -side * pose.hand.sweep));
      const wrist = spot(5), top = V(pose.shoulder.x, pose.shoulder.y, side * 165 * k), elbow = joint(top, wrist, UPPER_ARM * H, FOREARM * H, V(-0.3, -1, side * 0.7));
      this.place(arm[0]!, top, elbow);
      this.place(arm[1]!, elbow, wrist);
    }
  }
  dispose() { for (const g of this.geos) g.dispose(); }
}

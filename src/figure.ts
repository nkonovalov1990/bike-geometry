// The rider: the sculpted body bent so that legs follow the pedals and arms the bar; the head looks into the turn. Same millimetre space as the bike model.
import * as THREE from 'three';
import { ParametricGeometry } from 'three/addons/geometries/ParametricGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BONES, FEET, TALL, type Sculpture } from './body';
import { FOREARM, UPPER_ARM, type Pose } from './physics';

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
export type Mats = Record<'skin' | 'top' | 'shorts' | 'shoe' | 'accent' | 'hair' | 'lens', THREE.Material>;
type Limbs = { side: number; leg: THREE.Bone[]; arm: THREE.Bone[]; foot: THREE.Group; hand: THREE.Group };
const SHAPES: THREE.BufferGeometry[] = [];
export class Figure {
  group = new THREE.Group();
  private made = 0;
  private limbs: Limbs[];
  private head: THREE.Bone;
  private trunk: THREE.Bone;
  private H: number;
  private skeleton: THREE.Skeleton;
  private upright?: THREE.Skeleton;
  private stood?: Sculpture['body'];
  private pelvis = new THREE.Bone();
  private wear: { name: keyof Sculpture['body']; mesh: THREE.SkinnedMesh; bent: THREE.BufferGeometry }[] = [];
  constructor(form: Sculpture, private pose: Pose, height: number, private pivot: { x: number; y: number }, private axis: THREE.Vector3, private pedalZ: number, private m: Mats) {
    const H = (this.H = height * 10), k = H / TALL, { hip, shoulder } = pose;
    const bones = BONES.map(() => new THREE.Bone()), [trunk, head, thighR, thighL, calfR, calfL, upperR, upperL, foreR, foreL] = bones as [THREE.Bone, THREE.Bone, THREE.Bone, THREE.Bone, THREE.Bone, THREE.Bone, THREE.Bone, THREE.Bone, THREE.Bone, THREE.Bone];
    this.group.add(...bones, this.pelvis);
    for (const cloth of Object.values(this.m)) cloth.onBeforeCompile = (s) => { // stripes in the frame's colour, zip and sleeve seams, drawn sharp at any distance; skin and shoes have no marks but share the shader
      s.uniforms.trim = { value: (this.m.accent as THREE.MeshStandardMaterial).color };
      s.vertexShader = s.vertexShader.replace('void main() {', 'attribute vec3 mark; varying vec3 vMark;\nvoid main() { vMark = mark;');
      s.fragmentShader = s.fragmentShader.replace('void main() {', 'uniform vec3 trim; varying vec3 vMark;\nvoid main() {').replace('#include <map_fragment>', `#include <map_fragment>
  vec3 px = max(fwidth(vMark), vec3(0.01)); // mm per pixel
  diffuseColor.rgb = mix(diffuseColor.rgb, trim, clamp((vMark.x - 100.0) / px.x + 0.5, 0.0, 1.0));
  if (vMark.x > 5.0) diffuseColor.rgb *= 1.0 - 0.6 * clamp((2.2 - abs(vMark.y)) / px.y + 0.5, 0.0, 1.0) - 0.35 * clamp((1.2 - abs(vMark.z)) / px.z + 0.5, 0.0, 1.0);`);
    };
    // where the bones were when the body was sculpted
    this.skeleton = new THREE.Skeleton(bones, this.rest(BONES));
    for (const [mat, g] of Object.entries(form.body)) {
      const o = new THREE.SkinnedMesh(g, this.m[mat as keyof Mats]);
      o.castShadow = o.receiveShadow = true;
      o.frustumCulled = false;
      o.bind(this.skeleton, new THREE.Matrix4());
      this.wear.push({ name: mat as keyof Sculpture['body'], mesh: o, bent: g });
      this.group.add(o);
    }
    for (const o of [...bones, this.pelvis]) o.scale.setScalar(k);
    this.trunk = trunk;
    this.head = head;
    this.torso(hip, shoulder);
    for (const [mat, g] of Object.entries(form.head)) {
      const o = new THREE.Mesh(g, this.m[mat as keyof Mats]);
      o.castShadow = o.receiveShadow = true;
      head.add(o);
    }
    this.face();
    this.limbs = [1, -1].map((side) => {
      const foot = new THREE.Group();
      foot.scale.setScalar(k);
      this.group.add(foot);
      this.shoe(foot);
      return { side, foot, hand: this.glove(side, k), leg: side > 0 ? [thighR, calfR] : [thighL, calfL], arm: side > 0 ? [upperR, foreR] : [upperL, foreL] };
    });
  }
  /** The shapes are the same for everyone: made once, in this order. */
  private add(to: THREE.Object3D, make: () => THREE.BufferGeometry, mat: keyof Mats) {
    const m = new THREE.Mesh((SHAPES[this.made++] ??= make()), this.m[mat]);
    m.castShadow = true;
    to.add(m);
    return m;
  }
  /** What the sculpted head wears besides the helmet: glasses, straps, the dial of the retention. */
  private face() {
    this.add(this.head, () => skinOf((u, v, out) => { // a wraparound lens, cut out over the nose
      const q = (u - 0.5) * 2, a = q * 1.3, nose = Math.exp(-((q / 0.13) ** 2)), low = -34 + 13 * q * q + 20 * nose, y = 14 + (low - 14) * (1 - v), bulge = 1 + 0.05 * Math.cos((v - 0.5) * 2.6);
      out.set(4 + Math.cos(a) * 98 * bulge, y, -Math.sin(a) * 79 * bulge);
    }, 48, 10), 'lens');
    this.add(this.head, () => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 15 }, (_, i) => { const a = (i / 14 - 0.5) * 2.7; return V(4 + Math.cos(a) * 103, 15, -Math.sin(a) * 82); })), 40, 2.6, 6), 'shoe');
    for (const s of [-1, 1]) {
      this.add(this.head, () => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(24, 8, s * 82), V(-10, 8, s * 82), V(-34, -4, s * 76)]), 10, 2.6, 6), 'shoe'); // temple
      for (const x of [36, -34]) this.add(this.head, () => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(x, 26, s * 80), V(x * 0.6 + 6, -36, s * 72), V(22, -82, s * 45), V(30, -108, s * 12), V(30, -110, 0)]), 24, 3, 6), 'shoe'); // straps
    }
    const dial = this.add(this.head, () => new THREE.CylinderGeometry(12, 12, 10, 18).rotateZ(Math.PI / 2), 'shoe');
    dial.position.set(-114, 2, 0);
  }
  /** A shoe around the ankle's column, ball of the foot over the pedal axle at the origin. */
  private shoe(foot: THREE.Group) {
    const body: Rows = [[0, 26, 84], [0.12, 35, 92], [0.35, 37, 90], [0.55, 44, 64], [0.8, 46, 48], [1, 30, 36]];
    const last = (low: number, high: (y: number) => number, more: number, a = 0, b = 1) => skinOf((u, v, out) => {
      const t = a + (b - a) * v, [w, top] = curve(body, t) as [number, number], end = Math.min(1, Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 10))), c = u * TAU, y1 = high(top) + more, x = Math.sin(c), y = Math.cos(c);
      out.set(-140 + 272 * t, (low + y1) / 2 + ((y1 - low) / 2) * Math.sign(y) * Math.abs(y) ** 0.8 * end, Math.sign(x) * Math.abs(x) ** 0.8 * (w + more) * end);
    }, 28, 26);
    this.add(foot, () => last(12, (y) => y, 0), 'shoe');
    this.add(foot, () => last(7, () => 20, 3), 'top'); // sole
    for (const t of [0.5, 0.66]) this.add(foot, () => last(20, (y) => y, 2.5, t, t + 0.07), 'accent'); // straps
  }
  /** A gloved hand closed around a grip; the grip's axis is z. */
  private glove(side: number, k: number) {
    const finger = (z: number, r: number, reach: number) => new THREE.TorusGeometry(25, r, 8, 14, reach).rotateZ(2.5 - reach).translate(0, 0, z), g = new THREE.Group();
    this.add(g, () => {
      const whole = [...[-30, -11, 8, 26].map((z, i) => finger(z, [9, 10, 10, 8.5][i]!, 3.9)), new THREE.SphereGeometry(1, 16, 12).scale(34, 15, 42).rotateZ(0.5).translate(-14, 27, 0), new THREE.CapsuleGeometry(10, 34, 4, 10).rotateX(1.2).rotateZ(0.9).translate(-24, 2, -side * 34)];
      return mergeGeometries(whole.map((x) => x.toNonIndexed()));
    }, 'shoe');
    g.scale.setScalar(k);
    this.group.add(g);
    return g;
  }
  /** Lays a limb from a to b with its back turned away from the bend. */
  private place(o: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3, right = Z) {
    const y = b.clone().sub(a).normalize(), x = y.clone().cross(right).normalize();
    o.position.copy(a);
    o.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, x.clone().cross(y)));
  }
  private torso(hip: { x: number; y: number }, shoulder: { x: number; y: number }) {
    const a = V(hip.x, hip.y, 0), b = V(shoulder.x, shoulder.y, 0), k = this.H / TALL;
    this.place(this.trunk, a, b);
    this.head.position.copy(b).addScaledVector(b.clone().sub(a).normalize(), 88 * k).add(V(58 * k, 112 * k, 0));
  }
  /** `up`: 0 in the saddle, 1 standing on level pedals, hips back and elbows bent; `free`: 1 with the arms spread, off the bar. */
  move(crank: number, steer: number, lean: number, up = 0, free = 0) {
    const { H } = this, k = H / TALL, pose = up > 0.001 ? this.risen(up) : this.pose;
    if (up !== this.was) { this.torso(pose.hip, pose.shoulder); this.was = up; }
    const pivot = V(this.pivot.x, this.pivot.y, 0), turned = new THREE.Quaternion().setFromAxisAngle(this.axis, -steer);
    this.head.rotation.set(-lean * 0.6, -lean * 0.5, 0, 'YXZ'); // eyes level and into the turn
    for (const { side, leg, arm, foot, hand } of this.limbs) {
      const a = -Math.PI / 6 - crank + (side > 0 ? 0 : Math.PI), pedal = V(172.5 * Math.cos(a), 172.5 * Math.sin(a), side * this.pedalZ);
      foot.position.set(pedal.x, pedal.y, pedal.z);
      foot.quaternion.identity();
      const ankle = V(pedal.x - 85 * k, pedal.y + 85 * k, pedal.z), hip = V(pose.hip.x, pose.hip.y - 15, side * 92 * k), knee = joint(hip, ankle, 0.245 * H, 0.246 * H, V(1, 0.4, 0));
      this.place(leg[0]!, hip, knee);
      this.place(leg[1]!, knee, ankle);
      const spot = (y: number) => V(pose.hand.x, pose.hand.y + y, side * pose.hand.z).sub(pivot).applyQuaternion(turned).add(pivot);
      hand.position.copy(spot(-20));
      hand.quaternion.copy(turned).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), -side * pose.hand.sweep));
      const wide = V(pose.shoulder.x + 60, pose.shoulder.y + 170, side * (165 * k + 0.33 * H)), wrist = spot(5).lerp(wide, free); // arms
      hand.position.lerp(wide, free);
      const top = V(pose.shoulder.x, pose.shoulder.y, side * 165 * k), elbow = joint(top, wrist, UPPER_ARM * H, FOREARM * H, V(-0.3, -1, side * 0.7));
      this.place(arm[0]!, top, elbow);
      this.place(arm[1]!, elbow, wrist);
      const n = side > 0 ? 0 : 1;
      [hip, top, knee, ankle, elbow, wrist].forEach((p, i) => { this.joints[[0, 2, 5, 7, 9, 11][i]! + n] = p; });
    }
    this.joints[4] = this.head.position.clone();
  }
  /** Where the joints are, in the order of JOINTS in fall.ts. */
  joints: THREE.Vector3[] = [];
  /** Lays the body over thirteen points of that order; `toes`: where the feet point, if it is not limp. */
  drape(p: THREE.Vector3[], toes?: readonly THREE.Vector3[], loose = 0) {
    const [hipR, hipL, topR, topL, head] = p as [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3], k = this.H / TALL;
    const right = topR.clone().sub(topL).normalize(), across = hipR.clone().sub(hipL).normalize(), low = hipR.clone().add(hipL).multiplyScalar(0.5), high = topR.clone().add(topL).multiplyScalar(0.5);
    const turned = (o: THREE.Object3D, up: THREE.Vector3, side = right) => { const y = up.clone().normalize(), x = y.clone().cross(side).normalize(); o.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, x.clone().cross(y))); return x; };
    this.place(this.trunk, low, high, right);
    this.head.position.copy(head);
    turned(this.head, head.clone().sub(high), toes ? right.clone().add(across) : right); // who walks looks ahead, whichever way the shoulders turn
    this.pelvis.position.copy(low);
    turned(this.pelvis, high.clone().sub(low).normalize().add(V(0, 1, 0)), across);
    this.limbs.forEach(({ side, leg, arm, foot, hand }, n) => {
      const [hip, top, knee, ankle, elbow, wrist] = [0, 2, 5, 7, 9, 11].map((i) => p[i + n]!) as [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3], shin = knee.clone().sub(ankle).normalize();
      this.place(leg[0]!, hip, knee, across);
      this.place(leg[1]!, knee, ankle, across);
      this.place(arm[0]!, top, elbow, right);
      this.place(arm[1]!, elbow, wrist, right);
      if (toes) { const x = toes[n]!, z = x.clone().cross(V(0, 1, 0)).normalize(), y = z.clone().cross(x); foot.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)); foot.position.copy(ankle).addScaledVector(x, 85 * k).addScaledVector(y, -85 * k); }
      else foot.position.copy(ankle).addScaledVector(turned(foot, shin), 85 * k).addScaledVector(shin, -85 * k); // a limp foot stays square to its shin
      hand.position.copy(wrist);
      const ahead = turned(hand, elbow.clone().sub(wrist));
      if (loose) { // `loose`: 1 with nothing in the hand, which hangs on from the forearm, palm to the thigh
        const x = wrist.clone().sub(elbow).normalize(), y = right.clone().multiplyScalar(side).addScaledVector(ahead, 0.5).projectOnPlane(x).normalize();
        hand.quaternion.slerp(new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, x.clone().cross(y))), loose);
        hand.position.addScaledVector(x, 34 * k * loose).addScaledVector(y, -20 * k * loose);
      }
    });
    this.was = -1; // back on the bike the trunk is laid anew
  }
  private was = 0;
  /** The way back to where the bones were in a pose. */
  private rest(pose: typeof BONES) {
    return pose.map(({ a, b }, i) => { const o = new THREE.Bone(); if (i === 1) o.position.set(...a); else this.place(o, V(...a), V(...b)); o.updateMatrix(); return o.matrix.invert(); });
  }
  /** In the body sculpted standing, or the one bent over the bars. */
  stand(up?: Sculpture['body']) {
    if (up === this.stood) return;
    this.stood = up;
    if (up) this.upright ??= new THREE.Skeleton([...this.skeleton.bones, this.pelvis], this.rest(FEET));
    for (const { name, mesh, bent } of this.wear) { mesh.geometry = up?.[name] ?? bent; mesh.bind(up ? this.upright! : this.skeleton, new THREE.Matrix4()); }
  }
  private risen(up: number): Pose {
    const { hip, shoulder, hand } = this.pose, at = { x: hip.x - 90 * up, y: hip.y + 95 * up }, torso = Math.hypot(shoulder.x - hip.x, shoulder.y - hip.y), arm = Math.hypot(hand.x - shoulder.x, hand.y - shoulder.y) * (1 - 0.1 * up);
    const dx = hand.x - at.x, dy = hand.y - at.y, reach = Math.min(Math.hypot(dx, dy), torso + arm - 1), a = Math.atan2(dy, dx) + Math.acos(Math.min(1, Math.max(-1, (torso ** 2 + reach ** 2 - arm ** 2) / (2 * torso * reach))));
    return { hip: at, shoulder: { x: at.x + torso * Math.cos(a), y: at.y + torso * Math.sin(a) }, hand };
  }
  dispose() { this.skeleton.dispose(); this.upright?.dispose(); }
}

// The rider: a plain figure whose legs follow the pedals and arms follow the bar. Same millimetre space as the bike model.
import * as THREE from 'three';
import { FOREARM, TORSO, UPPER_ARM, type Pose } from './physics';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0);

/** Middle joint of a two-bone limb from a to b, bent towards `pole`. */
export function joint(a: THREE.Vector3, b: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3): THREE.Vector3 {
  const dir = b.clone().sub(a), d = Math.min(dir.length(), (l1 + l2) * 0.999), k = (l1 ** 2 - l2 ** 2 + d ** 2) / (2 * d);
  dir.normalize();
  const out = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
  return a.clone().addScaledVector(dir, k).addScaledVector(out, Math.sqrt(Math.max(0, l1 ** 2 - k ** 2)));
}

type Mats = { skin: THREE.Material; top: THREE.Material; shorts: THREE.Material; shoe: THREE.Material };
export class Figure {
  group = new THREE.Group();
  private geos: THREE.BufferGeometry[] = [];
  private limbs: { side: number; leg: THREE.Mesh[]; arm: THREE.Mesh[]; shoe: THREE.Mesh }[];
  private H: number;
  constructor(private pose: Pose, height: number, private pivot: { x: number; y: number }, private axis: THREE.Vector3, private pedalZ: number, m: Mats) {
    const H = (this.H = height * 10), k = H / 1780, { hip, shoulder } = pose;
    const bone = (r0: number, r1: number, len: number, mat: THREE.Material) => { // from its origin up along y, round at both ends
      const pts = [...Array.from({ length: 9 }, (_, i) => new THREE.Vector2(r0 * Math.sin((i * Math.PI) / 16), -r0 * Math.cos((i * Math.PI) / 16))), ...Array.from({ length: 9 }, (_, i) => new THREE.Vector2(r1 * Math.cos((i * Math.PI) / 16), len + r1 * Math.sin((i * Math.PI) / 16)))];
      return this.add(new THREE.LatheGeometry(pts, 28), mat);
    };
    const chest = bone(112 * k, 98 * k, TORSO * H, m.top), dir = V(shoulder.x - hip.x, shoulder.y - hip.y, 0).normalize();
    chest.position.set(hip.x, hip.y, 0);
    chest.quaternion.setFromUnitVectors(UP, dir);
    chest.scale.set(0.85, 1, 1.4);
    const head = V(shoulder.x, shoulder.y, 0).addScaledVector(dir, 100 * k).add(V(75 * k, 130 * k, 0));
    const neck = bone(50 * k, 46 * k, 150 * k, m.skin);
    this.place(neck, V(shoulder.x + 20 * k, shoulder.y + 30 * k, 0), head);
    const skull = this.add(new THREE.SphereGeometry(92 * k, 32, 24), m.skin), helmet = this.add(new THREE.SphereGeometry(112 * k, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.52), m.shoe);
    skull.position.copy(head);
    skull.scale.set(1.05, 1.2, 0.86);
    helmet.position.copy(head).add(V(-8 * k, 22 * k, 0));
    helmet.scale.set(1.28, 0.95, 0.95);
    helmet.rotation.z = -0.12;
    this.limbs = [1, -1].map((side) => ({
      side,
      leg: [bone(82 * k, 56 * k, 0.245 * H, m.shorts), bone(54 * k, 34 * k, 0.246 * H, m.skin)],
      arm: [bone(48 * k, 38 * k, UPPER_ARM * H, m.top), bone(37 * k, 27 * k, FOREARM * H, m.skin)],
      shoe: this.add(new THREE.CapsuleGeometry(42 * k, 170 * k, 6, 16).rotateZ(Math.PI / 2).scale(1, 0.85, 1), m.shoe),
    }));
  }
  private add(g: THREE.BufferGeometry, mat: THREE.Material) {
    const m = new THREE.Mesh(g, mat);
    m.castShadow = true;
    this.geos.push(g);
    this.group.add(m);
    return m;
  }
  private place(m: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3) {
    m.position.copy(a);
    m.quaternion.setFromUnitVectors(UP, b.clone().sub(a).normalize());
  }
  move(crank: number, steer: number) {
    const { H, pose } = this, k = H / 1780, pivot = V(this.pivot.x, this.pivot.y, 0);
    for (const { side, leg, arm, shoe } of this.limbs) {
      const a = -Math.PI / 6 - crank + (side > 0 ? 0 : Math.PI), pedal = V(172.5 * Math.cos(a), 172.5 * Math.sin(a), side * this.pedalZ);
      shoe.position.set(pedal.x - 25, pedal.y + 45, pedal.z);
      const ankle = V(pedal.x - 85 * k, pedal.y + 85 * k, pedal.z), hip = V(pose.hip.x, pose.hip.y - 15, side * 92 * k), knee = joint(hip, ankle, 0.245 * H, 0.246 * H, V(1, 0.4, 0));
      this.place(leg[0]!, hip, knee);
      this.place(leg[1]!, knee, ankle);
      const hand = V(pose.hand.x, pose.hand.y, side * pose.hand.z).sub(pivot).applyAxisAngle(this.axis, -steer).add(pivot), top = V(pose.shoulder.x, pose.shoulder.y, side * 165 * k), elbow = joint(top, hand, UPPER_ARM * H, FOREARM * H, V(-0.3, -1, side * 0.7));
      this.place(arm[0]!, top, elbow);
      this.place(arm[1]!, elbow, hand);
    }
  }
  dispose() { for (const g of this.geos) g.dispose(); }
}

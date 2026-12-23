// Balance of a bicycle: the Carvallo–Whipple equations as given by Meijaard, Papadopoulos, Ruina and Schwab, "Linearized dynamics equations
// for the balance and steer of a bicycle", Proc. R. Soc. A 463 (2007). Lean and steer are positive to the right; heights are positive up here.
type Wheel = { r: number; m: number; xx: number; yy: number };
type Body = { x: number; h: number; m: number; xx: number; xz: number; zz: number };
/** w wheelbase, c trail, lambda the steering axis from the vertical; body is the rider with the frame, fork includes the bar. */
export type Bicycle = { w: number; c: number; lambda: number; rear: Wheel; front: Wheel; body: Body; fork: Body };
type M2 = readonly [number, number, number, number];
/** M·q″ + v·C·q′ + (g·K0 + v²·K2)·q = torques, q = (lean, steer). */
export type Matrices = { M: M2; C: M2; K0: M2; K2: M2 };
const G = 9.81;

export function matrices({ w, c, lambda, rear: R, front: F, body: B, fork: H }: Bicycle): Matrices {
  const sin = Math.sin(lambda), cos = Math.cos(lambda), zB = -B.h, zH = -H.h, mT = R.m + B.m + H.m + F.m;
  const xT = (B.x * B.m + H.x * H.m + w * F.m) / mT, zT = (-R.r * R.m + zB * B.m + zH * H.m - F.r * F.m) / mT;
  const Txx = R.xx + B.xx + H.xx + F.xx + R.m * R.r ** 2 + B.m * zB ** 2 + H.m * zH ** 2 + F.m * F.r ** 2;
  const Txz = B.xz + H.xz - B.m * B.x * zB - H.m * H.x * zH + F.m * w * F.r;
  const Tzz = R.xx + B.zz + H.zz + F.xx + B.m * B.x ** 2 + H.m * H.x ** 2 + F.m * w ** 2;
  // the front part that turns with the bar
  const mA = H.m + F.m, xA = (H.x * H.m + w * F.m) / mA, zA = (zH * H.m - F.r * F.m) / mA;
  const Axx = H.xx + F.xx + H.m * (zH - zA) ** 2 + F.m * (F.r + zA) ** 2;
  const Axz = H.xz - H.m * (H.x - xA) * (zH - zA) + F.m * (w - xA) * (F.r + zA);
  const Azz = H.zz + F.xx + H.m * (H.x - xA) ** 2 + F.m * (w - xA) ** 2;
  const u = (xA - w - c) * cos - zA * sin;
  const All = mA * u ** 2 + Axx * sin ** 2 + 2 * Axz * sin * cos + Azz * cos ** 2, Alx = -mA * u * zA + Axx * sin + Axz * cos, Alz = mA * u * xA + Axz * sin + Azz * cos;
  const mu = (c / w) * cos, SF = F.yy / F.r, ST = R.yy / R.r + SF, SA = mA * u + mu * mT * xT;
  return {
    M: [Txx, Alx + mu * Txz, Alx + mu * Txz, All + 2 * mu * Alz + mu ** 2 * Tzz],
    C: [0, mu * ST + SF * cos + (Txz / w) * cos - mu * mT * zT, -(mu * ST + SF * cos), (Alz / w) * cos + mu * (SA + (Tzz / w) * cos)],
    K0: [mT * zT, -SA, -SA, -SA * sin],
    K2: [0, ((ST - mT * zT) / w) * cos, 0, ((SA + SF * sin) / w) * cos],
  };
}

export type Balance = { lean: number; leanRate: number; steer: number; steerRate: number };
/** Accelerations of lean and steer under a torque of the body and a torque on the bar. The result is one shared array: read it at once. */
export function accelerate({ M, C, K0, K2 }: Matrices, o: Balance, v: number, body: number, bar: number): [number, number] {
  const g = G, vv = v * v, a = body - v * (C[0] * o.leanRate + C[1] * o.steerRate) - (g * K0[0] + vv * K2[0]) * o.lean - (g * K0[1] + vv * K2[1]) * o.steer;
  const b = bar - v * (C[2] * o.leanRate + C[3] * o.steerRate) - (g * K0[2] + vv * K2[2]) * o.lean - (g * K0[3] + vv * K2[3]) * o.steer, det = M[0] * M[3] - M[1] * M[2];
  out[0] = (M[3] * a - M[1] * b) / det;
  out[1] = (M[0] * b - M[2] * a) / det;
  return out;
}
const out: [number, number] = [0, 0];

// ---------- the rider ----------
/** Torque on the bar per unit of lean, lean rate, steer and steer rate, for speeds from SLOW in steps of GAP. */
export type Hands = number[][];
const SLOW = 1.5, GAP = 0.75, SPEEDS = 20;
/** Below walking speed the bar alone cannot hold a bike up: the body helps, less and less up to 3 m/s. */
const sway = (v: number) => Math.min(1, Math.max(0, (3.5 - v) / 2)), SWAY = 1300, SWAY_RATE = 330;
/** The same rider on any bike: hands that keep the lean with the least effort (a linear-quadratic regulator, by Riccati iteration). */
export function rider(m: Matrices): Hands {
  const dt = 1 / 60, cost = [30, 1, 5, 8], effort = 0.01; // chosen so that swinging over takes a good rider's time, about 0.65 s on the default Kona
  // 4 × 4 matrices row by row, in place: this runs thousands of rounds each time the geometry changes
  const A = new Float64Array(16), P = new Float64Array(16), Q = new Float64Array(16), F = new Float64Array(16), B = new Float64Array(4), PB = new Float64Array(4);
  cost.forEach((q, i) => { P[i * 5] = q; });
  return Array.from({ length: SPEEDS }, (_, n) => {
    const v = SLOW + n * GAP, k = SWAY * sway(v), d = SWAY_RATE * sway(v);
    // one step of the bike as x → A·x + B·torque, from four quarter steps; column 4 is the torque
    for (let c = 0; c < 5; c++) {
      const o: Balance = { lean: +(c === 0), leanRate: +(c === 1), steer: +(c === 2), steerRate: +(c === 3) };
      for (let i = 0; i < 4; i++) { const [a, b] = accelerate(m, o, v, -k * o.lean - d * o.leanRate, +(c === 4)); o.leanRate += (a * dt) / 4; o.steerRate += (b * dt) / 4; o.lean += (o.leanRate * dt) / 4; o.steer += (o.steerRate * dt) / 4; }
      [o.lean, o.leanRate, o.steer, o.steerRate].forEach((x, r) => { if (c < 4) A[r * 4 + c] = x; else B[r] = x; });
    }
    const gain = [0, 0, 0, 0];
    for (let round = 0; round < 600; round++) {
      let size = effort, moved = false;
      for (let r = 0; r < 4; r++) { let sum = 0; for (let q = 0; q < 4; q++) sum += P[r * 4 + q]! * B[q]!; PB[r] = sum; size += sum * B[r]!; }
      for (let c = 0; c < 4; c++) {
        let sum = 0;
        for (let q = 0; q < 4; q++) sum += PB[q]! * A[q * 4 + c]!; // P is symmetric
        const g = sum / size;
        if (Math.abs(g - gain[c]!) >= 1e-4 * (1 + Math.abs(g))) moved = true;
        gain[c] = g;
      }
      for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) F[r * 4 + c] = A[r * 4 + c]! - B[r]! * gain[c]!;
      for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) { let sum = 0; for (let q = 0; q < 4; q++) sum += P[r * 4 + q]! * F[q * 4 + c]!; Q[r * 4 + c] = sum; }
      for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) { let sum = gain[r]! * gain[c]! * effort + (r === c ? cost[r]! : 0); for (let q = 0; q < 4; q++) sum += F[q * 4 + r]! * Q[q * 4 + c]!; P[r * 4 + c] = sum; } // Joseph's form keeps P symmetric
      if (!moved) break;
    }
    return gain;
  });
}
const STRENGTH = 40; // N·m on the bar
/** One step of riding at speed v with hands on the bar that want this lean. */
export function balance(o: Balance, m: Matrices, hands: Hands, speed: number, lean: number, dt: number): void {
  const v = Math.max(speed, SLOW), at = Math.min(SPEEDS - 1.001, (v - SLOW) / GAP), i = Math.floor(at), t = at - i, help = sway(v), p = hands[i]!, q = hands[i + 1]!;
  const gain = (j: number) => p[j]! + (q[j]! - p[j]!) * t;
  // the bar angle and torque that hold this lean in a steady turn
  const steer = (-G * m.K0[0] * lean) / (G * m.K0[1] + v * v * m.K2[1]), hold = G * m.K0[2] * lean + (G * m.K0[3] + v * v * m.K2[3]) * steer;
  const bar = hold - gain(0) * (o.lean - lean) - gain(1) * o.leanRate - gain(2) * (o.steer - steer) - gain(3) * o.steerRate;
  const [a, b] = accelerate(m, o, v, help * (-SWAY * (o.lean - lean) - SWAY_RATE * o.leanRate), Math.min(STRENGTH, Math.max(-STRENGTH, bar)));
  o.leanRate += a * dt;
  o.steerRate += b * dt;
  o.lean += o.leanRate * dt;
  o.steer += o.steerRate * dt;
}

import { derived, isTriangle, points, type Base, type Pt } from './geometry';
import { inseamMm, type Rider } from './fit';

export type V3 = [number, number, number];
export type Mat = 'frame' | 'metal' | 'dark';
export type Part =
  | { kind: 'tube'; id: string; path: V3[]; r: [number, number]; mat: Mat }
  | { kind: 'wheel'; id: 'frontWheel' | 'rearWheel'; center: V3; rim: number; tire: number; spokes: number; flangeZ: number }
  | { kind: 'disc'; id: string; center: V3; diameter: number }
  | { kind: 'ring'; id: string; center: V3; teeth: number }
  | { kind: 'box'; id: string; center: V3; size: V3; mat: Mat }
  | { kind: 'bar'; id: 'bar'; style: BarStyle; center: V3; width: number; reach: number; drop: number; flare: number; rise: number; backsweep: number; upsweep: number }
  | { kind: 'saddle'; id: 'saddle'; top: V3; length: number; width: number }
  | { kind: 'chain'; id: 'chain'; path: V3[] };

export const BAR_STYLES = ['road', 'gravel', 'flat', 'riser', 'moloko'] as const;
export type BarStyle = (typeof BAR_STYLES)[number];
export type BarDims = { width: number; reach: number; drop: number; flare: number; rise: number; backsweep: number; upsweep: number }; // mm / deg; unused = 0
export type Cockpit = { bar: BarStyle; dims: BarDims; spacers: number; stemLength: number; stemAngle: number }; // mm, mm, deg
export const BAR_PRESETS: Record<BarStyle, BarDims> = {
  road: { width: 420, reach: 80, drop: 125, flare: 0, rise: 0, backsweep: 0, upsweep: 0 },
  gravel: { width: 440, reach: 75, drop: 115, flare: 16, rise: 0, backsweep: 0, upsweep: 0 },
  flat: { width: 720, reach: 0, drop: 0, flare: 0, rise: 0, backsweep: 9, upsweep: 0 },
  riser: { width: 780, reach: 0, drop: 0, flare: 0, rise: 30, backsweep: 9, upsweep: 5 },
  moloko: { width: 735, reach: 0, drop: 0, flare: 0, rise: 0, backsweep: 34, upsweep: 0 },
};
/** Editable dimensions per style, [min, max]. */
export const BAR_LIMITS: Record<BarStyle, Partial<Record<keyof BarDims, readonly [number, number]>>> = {
  road: { width: [380, 460], reach: [60, 100], drop: [100, 150], flare: [0, 30] },
  gravel: { width: [400, 480], reach: [60, 100], drop: [100, 150], flare: [0, 30] },
  flat: { width: [560, 760], backsweep: [0, 20] },
  riser: { width: [720, 820], rise: [0, 60], backsweep: [0, 20], upsweep: [0, 10] },
  moloko: { width: [685, 735] }, // one fixed shape; the ends can be cut to 685
};
export const DEFAULT_COCKPIT: Cockpit = { bar: 'flat', dims: BAR_PRESETS.flat, spacers: 20, stemLength: 100, stemAngle: -6 };
export const COCKPIT_LIMITS = { spacers: [0, 60], stemLength: [60, 140], stemAngle: [-17, 17] } as const;

const rad = (d: number) => (d * Math.PI) / 180;
const v = (p: Pt, z = 0): V3 => [p.x, p.y, z];
const add = (p: Pt, dir: Pt, k: number): Pt => ({ x: p.x + dir.x * k, y: p.y + dir.y * k });
export const pitchRadius = (teeth: number) => 12.7 / (2 * Math.sin(Math.PI / teeth));
const COGS = [34, 30, 27, 24, 21, 19, 17, 15, 13, 11];

const TAU = 2 * Math.PI;
const wrap = (a: number, from: number) => from + ((((a - from) % TAU) + TAU) % TAU); // a, as the first angle >= from

/** Closed chain loop (counter-clockwise): ring top -> external tangent -> round the back of the cog -> pulleys -> round the front of the ring. */
function chainPath(axle: Pt, R: number, r: number, pTop: Pt, pBot: Pt, ringZ: number, cogZ: number): V3[] {
  const L = Math.hypot(axle.x, axle.y), phi = Math.atan2(axle.y, axle.x), alpha = Math.acos((R - r) / L);
  // External tangent normals phi±alpha; the upper run is the one pointing up.
  const nu = Math.sin(phi - alpha) > Math.sin(phi + alpha) ? phi - alpha : phi + alpha;
  const tangentFrom = (q: Pt, c: Pt, rr: number, sign: number) => {
    const dx = q.x - c.x, dy = q.y - c.y;
    return Math.atan2(dy, dx) + sign * Math.acos(rr / Math.hypot(dx, dy));
  };
  const cogEnd = wrap(tangentFrom(pTop, axle, r, -1), nu);
  const ringStart = wrap(tangentFrom(pBot, { x: 0, y: 0 }, R, 1), nu);
  const arc = (c: Pt, rr: number, from: number, to: number, z: number): V3[] => {
    const n = Math.max(2, Math.ceil((to - from) / rad(10)));
    return Array.from({ length: n + 1 }, (_, i) => {
      const t = from + ((to - from) * i) / n;
      return [c.x + rr * Math.cos(t), c.y + rr * Math.sin(t), z] as V3;
    });
  };
  return [
    [R * Math.cos(nu), R * Math.sin(nu), ringZ],
    ...arc(axle, r, nu, cogEnd, cogZ), // the upper run is the segment ring top -> arc start
    v(pTop, cogZ),
    v(pBot, cogZ),
    ...arc({ x: 0, y: 0 }, R, ringStart, nu + TAU, ringZ),
  ];
}

const TYRE_GAP = 5; // mm between a tyre and the frame

/** Stay from a dropout to `end`, bowed out to `clear` where it passes the tyre; straight when it already clears. */
function stayPath(axle: Pt, end: Pt, zAxle: number, zEnd: number, clear: number, rim: number, tire: number): V3[] {
  const len = Math.hypot(end.x - axle.x, end.y - axle.y);
  const at = (d: number, z: number): V3 => [axle.x + ((end.x - axle.x) * d) / len, axle.y + ((end.y - axle.y) * d) / len, z];
  const passes = [0.2, 0.8].map((k) => rim / 2 + k * tire).filter((d) => d < len - 10); // around the tyre's widest circle
  const bowed = passes.some((d) => zAxle + ((zEnd - zAxle) * d) / len < clear);
  return [at(0, zAxle), ...(bowed ? passes.map((d) => at(d, Math.max(clear, zAxle + ((zEnd - zAxle) * d) / len))) : []), [end.x, end.y, zEnd]];
}
const mirror = (path: V3[], side: number): V3[] => path.map(([x, y, z]) => [x, y, z * side]);
const distToLine = (q: Pt, a: Pt, b: Pt) => Math.abs((b.x - a.x) * (q.y - a.y) - (b.y - a.y) * (q.x - a.x)) / Math.hypot(b.x - a.x, b.y - a.y);

/** How much farther out than usual the cranks sit, mm: past the stays around a wide tyre or, on a triangle, past the lower tube. */
export const crankOut = (b: Base) => (isTriangle(b) ? 12 : Math.max(0, b.tireRear / 2 + TYRE_GAP + 9 - 35));

/** Strida: the front tube with the bar on top turns between two joints; the wheels hang on one side each, and a belt drives the rear one. */
function triangle(b: Base, parts: Part[], tube: (id: string, path: V3[], r: [number, number], mat?: Mat) => void) {
  const p = points(b), a = rad(b.headAngle), up: Pt = { x: -Math.cos(a), y: Math.sin(a) };
  const mix = (m: V3, n: V3, t: number): V3 => [m[0] + (n[0] - m[0]) * t, m[1] + (n[1] - m[1]) * t, m[2] + (n[2] - m[2]) * t];
  const long = (m: Pt, n: Pt) => Math.hypot(m.x - n.x, m.y - n.y);
  // how far from the middle a one-sided tube of radius r starts at the axle so that it clears the tyre on its way to `end`
  const beside = (tire: number, radius: number, r: number, length: number, end: number) => { const k = radius / length; return (tire / 2 + TYRE_GAP + r + end * k) / (1 - k); };
  const frontZ = -Math.max(56, beside(b.tireFront, p.frontRadius, 17, long(p.htTop, p.frontAxle), 0)), jointZ = frontZ * (b.headTube / long(p.htTop, p.frontAxle));
  const rearZ = Math.max(66, beside(b.tireRear, p.rearRadius, 19, long(p.rearAxle, p.htBottom), -jointZ / 2), beside(b.tireRear, p.rearRadius, 17, long(p.rearAxle, p.htTop), 0));
  const top = v(p.htTop), elbow = v(p.elbow, rearZ), axle = v(p.rearAxle, rearZ), joint = v(p.htBottom, jointZ);
  tube('forkTube', [top, v(p.frontAxle, frontZ)], [17, 15]);
  tube('forkCollar', [mix(joint, top, 0.05), mix(joint, top, -0.05)], [23, 23]);
  const neck: Pt = { x: p.htTop.x + 93, y: p.htTop.y + 46 };
  tube('forkNeck', [top, v(neck)], [21, 17]);
  tube('forkGusset', [mix(top, v(p.htBottom), 0.17), mix(top, v(neck), 0.75)], [13, 13]);
  tube('rearTube', [elbow, top], [17, 17]);
  tube('rearFoot', [elbow, axle], [17, 20]);
  tube('bottomTube', [axle, mix(joint, [joint[0], joint[1], 0], 0.5)], [19, 19]);
  // the bottom bracket hangs under the lower tube
  const t = -p.rearAxle.x / (p.htBottom.x - p.rearAxle.x);
  tube('hanger', [mix(axle, joint, t), [0, 0, 0]], [15, 18]);
  // rack
  const on = (k: number) => mix(elbow, top, k), foot = on(0.5), low = on(0.42), side = (q: V3, x: number, z: number): V3 => [q[0] + x, q[1], z];
  for (const [n, z] of [['R', 1], ['L', -1]] as const) {
    tube(`rack${n}`, [side(foot, -10, 45 * z), side(foot, -260, 45 * z)], [5, 5], 'dark');
    tube(`rackStrut${n}`, [side(low, 0, foot[2]), side(foot, -190, 45 * z)], [5, 5], 'dark');
  }
  for (const [i, x] of [-10, -135, -260].entries()) tube(`rackBar${i}`, [side(foot, x, -45), side(foot, x, 45)], [5, 5], 'dark');
  return {
    neck,
    /** The saddle slides on the rear tube on a long bracket. */
    saddle(base: Pt) {
      const k = Math.min(0.88, Math.max(0.3, (base.y - 45 - elbow[1]) / (top[1] - elbow[1])));
      tube('saddleClamp', [on(k - 0.22), on(k)], [23, 26], 'dark');
      tube('seatpost', [on(k - 0.03), v(base)], [20, 13], 'dark');
    },
    belt() {
      const R = pitchRadius(BELT[0]), r = pitchRadius(BELT[1]), L = Math.hypot(p.rearAxle.x, p.rearAxle.y), phi = Math.atan2(p.rearAxle.y, p.rearAxle.x), alpha = Math.acos((R - r) / L);
      const low = Math.sin(phi - alpha) < Math.sin(phi + alpha) ? phi - alpha : phi + alpha, n: Pt = { x: Math.cos(low), y: Math.sin(low) }, from = add(p.rearAxle, n, r), to = add(p.bb, n, R);
      const run = (t: number): Pt => ({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t }), z = 47 + crankOut(b), loop = chainPath(p.rearAxle, R, r, run(0.2), run(0.8), z, 41);
      parts.push({ kind: 'ring', id: 'chainring', center: [0, 0, z], teeth: BELT[0] }, { kind: 'ring', id: 'cog', center: v(p.rearAxle, 41), teeth: BELT[1] });
      tube('belt', [...loop, loop[0]!], [5, 5], 'dark');
    },
  };
}
const BELT = [64, 19] as const; // chain teeth on wheels as large as those of its 100 and 30 tooth belt, 8 mm apart

export function buildModel(b: Base, rider?: Rider, cockpit: Cockpit = DEFAULT_COCKPIT): Part[] {
  const p = points(b);
  const d = derived(b);
  const a = rad(b.headAngle), s = rad(b.seatAngle);
  const up: Pt = { x: -Math.cos(a), y: Math.sin(a) }; // up the steering axis
  const seat: Pt = { x: -Math.cos(s), y: Math.sin(s) }; // up the seat line from BB
  const onSeat = (dist: number): Pt => add(p.bb, seat, dist);
  const parts: Part[] = [];
  const tube = (id: string, path: V3[], r: [number, number], mat: Mat = 'frame') => parts.push({ kind: 'tube', id, path, r, mat });

  const q = crankOut(b), tri = isTriangle(b) ? triangle(b, parts, tube) : undefined;
  tube('bbShell', [[0, 0, -34 - q], [0, 0, 34 + q]], [23, 23]);
  if (!tri) diamond();

  function diamond() {
    // Frame
    tube('headTube', [v(p.htTop), v(p.htBottom)], [20, 25]);
    tube('topTube', [v(p.topTubeJoint), v(p.topTubeFront)], [17, 17]);
    // The down tube meets the head tube higher up when the front tyre would touch it.
    let dtTop = p.htBottom;
    for (let k = 5; k <= b.headTube - 40 && distToLine(p.frontAxle, p.bb, dtTop) < p.frontRadius + 24 + TYRE_GAP; k += 5) dtTop = add(p.htBottom, up, k);
    tube('downTube', [v(p.bb), v(b.nose ? p.steerTop : dtTop)], b.nose ? [27, 27] : [24, 24]);
    // The seat tube bends forward around a rear tyre that would touch it.
    const foot = p.rearAxle.x * seat.x + p.rearAxle.y * seat.y; // where along the seat tube the tyre comes closest
    const bend = p.rearRadius + 16 + TYRE_GAP - distToLine(p.rearAxle, p.bb, p.seatTop);
    const bends = bend > 0 && foot > 60 && foot < b.seatTube - 100;
    tube('seatTube', [v(p.bb), ...(bends ? [v(add(onSeat(foot), { x: Math.sin(s), y: Math.cos(s) }, bend)), v(onSeat(b.seatTube - 70))] : []), v(p.seatTop)], [16, 16]);
    // Stays bow out around the rear tyre; the cranks move out with them so the rings clear the chainstay.
    const stayZ = b.tireRear / 2 + TYRE_GAP + 9;
    const forkZ = Math.max(50, b.tireFront / 2 + TYRE_GAP + 16);
    const junction = onSeat(Math.min(b.seatTube - 40, Math.hypot(p.stayJoint.x, p.stayJoint.y)));
    for (const [side, z] of [['R', 1], ['L', -1]] as const) {
      tube(`chainstay${side}`, mirror(stayPath(p.rearAxle, p.bb, 67, 35, stayZ, b.rimRear, b.tireRear), z), [11, 8]);
      tube(`seatstay${side}`, mirror(stayPath(p.rearAxle, junction, 67, 10, stayZ, b.rimRear, b.tireRear), z), [8, 8]);
      parts.push({ kind: 'box', id: `dropout${side}`, center: v(p.rearAxle, 67 * z), size: [40, 30, 8], mat: 'frame' });
      // Fork: straight down the steering axis, then bends forward to the axle.
      const elbow = add(p.crown, { x: -up.x, y: -up.y }, 0.6 * d.forkLength);
      tube(`fork${side}`, [v(p.crown, forkZ * z), v(elbow, forkZ * z), v(p.frontAxle, 50 * z)], [16, 9]);
  }
    parts.push({ kind: 'box', id: 'forkCrown', center: v(p.crown), size: [40, 30, 2 * forkZ + 20], mat: 'frame' });
    if (b.nose) {
      const beam = (t: number): Pt => ({ x: p.steerTop.x * t, y: p.steerTop.y * t }), k = p.htBottom.x / p.steerTop.x;
      tube('noseTube', [v(add(p.steerTop, up, 14)), v(add(p.crown, up, 14))], [22, 22]);
      tube('noseBrace', [v({ x: p.rack[0].x - 28, y: p.rack[0].y - 34 }), v(beam(k + (1 - k) * 0.52))], [15, 13]);
      // the rod that turns the fork with the bar, under the beam
      const low = add(p.htBottom, up, -48);
      tube('column', [v(p.htBottom), v(add(low, up, -12))], [15, 13], 'metal');
      tube('rod', [v(low, -42), v(add(p.crown, up, -8), -42)], [7, 7], 'dark');
      tube('rodRear', [v(low), v(low, -42)], [8, 8], 'metal');
    }
    if (b.rack) {
      const [from, to] = p.rack, at = (t: number): Pt => ({ x: from.x + (to.x - from.x) * t, y: from.y });
      for (const [n, z] of [['R', 1], ['L', -1]] as const) tube(`rack${n}`, [v(from, 236 * z), v(to, 236 * z)], [15, 15]);
      for (const [i, t] of [0.05, 0.27, 0.5, 0.73, 0.95].entries()) { const r = i % 4 ? 6 : 13; tube(`rackBar${i}`, [v(at(t), -236), v(at(t), 236)], [r, r], i % 4 ? 'dark' : 'frame'); }
      const under = (t: number): Pt => ({ x: at(t).x, y: from.y - 28 });
      tube('rackSpine', b.nose ? [v(add(p.steerTop, up, 6)), v(under(Math.min(0.92, (p.steerTop.x + 90 - from.x) / (to.x - from.x))))] : [v({ x: from.x - 28, y: from.y - 28 }), v(under(0.8))], [16, 16]);
    }
  }

  // Cockpit: spacer rings (10 mm, then a 5 mm one), clamp 40 mm tall, 5 mm top cap on the steerer.
  const alongSteer = (k: number) => v(add(p.htTop, up, k));
  const rings = [...Array(Math.floor(cockpit.spacers / 10)).fill(10), ...(cockpit.spacers % 10 ? [cockpit.spacers % 10] : [])] as number[];
  let h = 0;
  rings.forEach((t, i) => { tube(`spacer${i}`, [alongSteer(h), alongSteer(h + t)], [20, 20], 'dark'); h += t; });
  const lifted = add(p.htTop, up, cockpit.spacers), clamp = tri ? { x: lifted.x + 93, y: lifted.y + 46 } : add(lifted, up, 20);
  if (!tri) {
    tube('steerer', [v(b.nose ? p.htBottom : p.crown), alongSteer(cockpit.spacers + 40)], [14, 14], 'metal');
    tube('topCap', [alongSteer(cockpit.spacers + 40), alongSteer(cockpit.spacers + 45)], [18, 18], 'dark');
  }
  const dir = rad(90 - b.headAngle + cockpit.stemAngle);
  const stemEnd = add(clamp, { x: Math.cos(dir), y: Math.sin(dir) }, cockpit.stemLength);
  tube('stem', [v(clamp), v(stemEnd)], [16, 16], 'dark');
  parts.push({ kind: 'bar', id: 'bar', style: cockpit.bar, center: v(stemEnd), ...cockpit.dims });

  // Wheels and brakes; on a triangle they sit between the wheel and its only leg
  const flangeZ = tri ? 26 : 35, [frontZ, rearZ, caliperF, caliperR] = tri ? [-34, 32, -38, 42] : [-50, -62, -58, -70];
  parts.push({ kind: 'wheel', id: 'frontWheel', center: v(p.frontAxle), rim: b.rimFront, tire: b.tireFront, spokes: 28, flangeZ });
  parts.push({ kind: 'wheel', id: 'rearWheel', center: v(p.rearAxle), rim: b.rimRear, tire: b.tireRear, spokes: 28, flangeZ });
  parts.push({ kind: 'disc', id: 'discFront', center: v(p.frontAxle, frontZ), diameter: 160 });
  parts.push({ kind: 'disc', id: 'discRear', center: v(p.rearAxle, rearZ), diameter: 160 });
  parts.push({ kind: 'box', id: 'caliperFront', center: [p.frontAxle.x - 55, p.frontAxle.y + 45, caliperF], size: [50, 30, 25], mat: 'metal' });
  parts.push({ kind: 'box', id: 'caliperRear', center: [p.rearAxle.x + (tri ? -70 : 60), p.rearAxle.y + 40, caliperR], size: [50, 30, 25], mat: 'metal' });

  // Drivetrain
  if (tri) tri.belt(); else gears();
  function gears() {
    parts.push({ kind: 'ring', id: 'chainring50', center: [0, 0, 47 + q], teeth: 50 });
    parts.push({ kind: 'ring', id: 'chainring34', center: [0, 0, 40 + q], teeth: 34 });
    COGS.forEach((t, i) => parts.push({ kind: 'ring', id: `cog${t}`, center: v(p.rearAxle, 20 + (i * 40) / (COGS.length - 1)), teeth: t }));
    const pulleyTop: Pt = { x: p.rearAxle.x + 10, y: p.rearAxle.y - 45 };
    const pulleyBottom: Pt = { x: p.rearAxle.x + 10, y: p.rearAxle.y - 95 };
    parts.push({ kind: 'box', id: 'derailleur', center: [pulleyTop.x, (pulleyTop.y + pulleyBottom.y) / 2, 55], size: [25, 80, 12], mat: 'metal' });
    const ring = pitchRadius(50), cog = pitchRadius(17), cogZ = 20 + (6 * 40) / (COGS.length - 1);
    parts.push({ kind: 'chain', id: 'chain', path: chainPath(p.rearAxle, ring, cog, pulleyTop, pulleyBottom, 47 + q, cogZ) });
  }
  const crankDir = { x: Math.cos(rad(-30)), y: Math.sin(rad(-30)) };
  const rightEnd = add(p.bb, crankDir, 172.5), leftEnd = add(p.bb, crankDir, -172.5);
  tube('crankR', [[0, 0, 52 + q], v(rightEnd, 52 + q)], [12, 9], 'metal');
  tube('crankL', [[0, 0, -52 - q], v(leftEnd, -52 - q)], [12, 9], 'metal');
  tube('pedalAxleR', [v(rightEnd, 52 + q), v(rightEnd, 72 + q)], [5, 5], 'metal');
  tube('pedalAxleL', [v(leftEnd, -52 - q), v(leftEnd, -72 - q)], [5, 5], 'metal');
  parts.push({ kind: 'box', id: 'pedalR', center: v(rightEnd, 107 + q), size: [90, 15, 70], mat: 'dark' });
  parts.push({ kind: 'box', id: 'pedalL', center: v(leftEnd, -107 - q), size: [90, 15, 70], mat: 'dark' });

  // Seat
  const saddleDist = rider ? 0.883 * inseamMm(rider) : b.seatTube + 200;
  if (tri) tri.saddle(onSeat(saddleDist - 40)); else tube('seatpost', [v(onSeat(b.seatTube - 60)), v(onSeat(saddleDist - 40))], [13.6, 13.6], 'metal');
  parts.push({ kind: 'saddle', id: 'saddle', top: v(onSeat(saddleDist)), length: 270, width: 140 });
  return parts;
}

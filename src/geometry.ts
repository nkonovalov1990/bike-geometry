export const BASE_KEYS = ['stack', 'reach', 'headAngle', 'seatAngle', 'headTube', 'chainstay', 'bbDrop', 'forkOffset', 'lowerStack', 'seatTube', 'topTubeDrop', 'rimFront', 'rimRear', 'tireFront', 'tireRear'] as const;
export const DERIVED_KEYS = ['forkLength', 'trail', 'wheelbase', 'totalLength', 'frontCenter', 'bbHeight', 'chainstayAngle', 'effectiveTopTube', 'topTubeAngle', 'standover'] as const;
export type BaseKey = (typeof BASE_KEYS)[number];
export type DerivedKey = (typeof DERIVED_KEYS)[number];
export type FieldKey = BaseKey | DerivedKey;
/** `nose`: how far ahead of the bar's own axis the front wheel is steered, over a rod; `rack`: length of the platform over the front wheel;
 * `headDrop`: how far below the top of the head tube the top tube meets it, along the head tube. All mm. */
export type Base = Record<BaseKey, number> & { nose?: number; rack?: number; headDrop?: number };
export const EXTRA_KEYS = ['nose', 'rack', 'headDrop'] as const;
export type Pt = { x: number; y: number };

// Base params the solver may change; the rest change only by direct input.
export const SOLVABLE: readonly BaseKey[] = ['stack', 'reach', 'headAngle', 'seatAngle', 'headTube', 'chainstay', 'bbDrop', 'forkOffset', 'seatTube'];
export const ANGLE_KEYS: ReadonlySet<FieldKey> = new Set<FieldKey>(['headAngle', 'seatAngle', 'chainstayAngle', 'topTubeAngle']);

// Kona Dew Deluxe, size L (published chart; 650b × 47 mm as specced, lower stack 4 gives its 410 fork,
// top tube drop 60 its 757 standover).
export const DEFAULTS: Base = {
  stack: 644, reach: 439, headAngle: 70, seatAngle: 73, headTube: 215, chainstay: 450,
  bbDrop: 70, forkOffset: 50, lowerStack: 4, seatTube: 520, topTubeDrop: 60, rimFront: 584, rimRear: 584, tireFront: 47, tireRear: 47,
};

// ISO bead seat diameters for common wheel sizes.
export const RIM_SIZES: readonly { bsd: number; label: string }[] = [
  { bsd: 305, label: '16″' },
  { bsd: 349, label: '16″' },
  { bsd: 355, label: '18″' },
  { bsd: 406, label: '20″' },
  { bsd: 451, label: '20″' },
  { bsd: 507, label: '24″' },
  { bsd: 559, label: '26″' },
  { bsd: 584, label: '27,5″' },
  { bsd: 622, label: '29″' },
  { bsd: 686, label: '32″' },
];

export const isBaseKey = (k: string): k is BaseKey => (BASE_KEYS as readonly string[]).includes(k);
export const isFieldKey = (k: string): k is FieldKey => isBaseKey(k) || (DERIVED_KEYS as readonly string[]).includes(k);

const frontRadius = (b: Base) => b.rimFront / 2 + b.tireFront;
const rearRadius = (b: Base) => b.rimRear / 2 + b.tireRear;
const rad = (deg: number) => (deg * Math.PI) / 180;

// Distance along the steering axis from the head tube top to the foot of the perpendicular from the front axle.
function axisToAxle(b: Base): number {
  const a = rad(b.headAngle);
  return (b.stack + b.forkOffset * Math.cos(a) - (b.bbDrop + frontRadius(b) - rearRadius(b))) / Math.sin(a);
}

/** A folding triangle in the manner of Strida: one long tube is head tube and fork at once, so no ordinary head tube is this long. */
export const isTriangle = (b: Base) => b.headTube > 400 && !b.rack;

export function points(b: Base) {
  const a = rad(b.headAngle);
  const s = rad(b.seatAngle);
  const u = { x: Math.cos(a), y: -Math.sin(a) }; // down the steering axis
  const along = (d: number): Pt => ({ x: b.reach + d * u.x, y: b.stack + d * u.y });
  const fr = frontRadius(b), rr = rearRadius(b);
  const groundY = b.bbDrop - rr;
  const foot = along(axisToAxle(b));
  const onSeat = (d: number): Pt => ({ x: -d * Math.cos(s), y: d * Math.sin(s) });
  const rearAxle = { x: -Math.sqrt(b.chainstay ** 2 - b.bbDrop ** 2), y: b.bbDrop }, tri = isTriangle(b);
  // the tube you step over: from the seat tube to the head tube or, on a triangle, from the rear axle to the lower joint of the front tube
  const topTubeJoint = tri ? rearAxle : onSeat(b.seatTube - b.topTubeDrop), topTubeFront = along(tri ? b.headTube : Math.min(b.headDrop ?? 0, b.headTube)); // the head tube may be shortened by hand
  // with a nose the fork turns in a second, short head tube at the end of a beam, and the first one runs down to that beam
  const nose = b.nose ?? 0, ahead = (q: Pt): Pt => ({ x: q.x + nose, y: q.y });
  const steerTop = nose ? ahead(along(b.headTube + b.lowerStack - 45)) : along(0);
  const htBottom = along(nose ? (b.stack - (b.reach * steerTop.y) / steerTop.x) / ((u.x * steerTop.y) / steerTop.x - u.y) : b.headTube);
  const crown = ahead(along(b.headTube + b.lowerStack));
  // the platform starts just ahead of the head tube
  const rackY = crown.y + 72, rackX = b.reach + (b.stack - rackY) / Math.tan(a) + 32;
  return {
    bb: { x: 0, y: 0 },
    htTop: along(0),
    htBottom,
    crown,
    steerTop, // upper end of the axis the front wheel turns about
    foot: ahead(foot), // the front axle on that axis
    rack: [{ x: rackX, y: rackY }, { x: rackX + (b.rack ?? 0), y: rackY }] as [Pt, Pt],
    stayJoint: tri ? topTubeJoint : onSeat(b.seatTube - (b.topTubeDrop > 250 ? 60 : b.topTubeDrop)), // of the seat stays: they do not follow a very low top tube
    frontAxle: { x: foot.x + nose + b.forkOffset * Math.sin(a), y: b.bbDrop + fr - rr },
    rearAxle,
    axisGround: ahead(along((b.stack - groundY) / Math.sin(a))),
    seatTop: onSeat(b.seatTube),
    topTubeJoint, // where the top tube meets the seat tube
    topTubeFront, // and the head tube
    elbow: { x: rearAxle.x - 46, y: rearAxle.y + 85 }, // the bend of a triangle's rear tube above the dropout
    standoverTop: { x: 0, y: topTubeFront.y - (topTubeFront.x * (topTubeFront.y - topTubeJoint.y)) / (topTubeFront.x - topTubeJoint.x) }, // top tube above the BB, where the rider stands
    groundY,
    frontRadius: fr,
    rearRadius: rr,
  };
}

/** Centre lines of the frame and the fork. */
export function frameLines(b: Base): { frame: [Pt, Pt][]; fork: [Pt, Pt][] } {
  const p = points(b), fork: [Pt, Pt][] = [[p.htBottom, p.crown], [p.crown, p.frontAxle]];
  if (isTriangle(b)) return { frame: [[p.rearAxle, p.elbow], [p.elbow, p.htTop], [p.rearAxle, p.htBottom], [p.standoverTop, p.bb], [p.htTop, p.htBottom]], fork };
  if (b.nose) fork[0] = [p.steerTop, p.crown];
  return { frame: [[p.rearAxle, p.bb], [p.rearAxle, p.stayJoint], [p.bb, p.seatTop], [p.topTubeJoint, p.topTubeFront], [p.bb, b.nose ? p.steerTop : p.htBottom], [p.htTop, p.htBottom], ...(b.rack ? [p.rack] : [])], fork };
}

export function derived(b: Base): Record<DerivedKey, number> {
  const p = points(b);
  return {
    forkLength: axisToAxle(b) - b.headTube - b.lowerStack,
    trail: p.axisGround.x - p.frontAxle.x,
    wheelbase: p.frontAxle.x - p.rearAxle.x,
    totalLength: p.frontAxle.x + p.frontRadius - (p.rearAxle.x - p.rearRadius),
    frontCenter: Math.hypot(p.frontAxle.x, p.frontAxle.y),
    bbHeight: p.rearRadius - b.bbDrop,
    chainstayAngle: (Math.asin(b.bbDrop / b.chainstay) * 180) / Math.PI,
    effectiveTopTube: b.reach + b.stack / Math.tan(rad(b.seatAngle)),
    topTubeAngle: (Math.atan2(p.topTubeFront.y - p.topTubeJoint.y, p.topTubeFront.x - p.topTubeJoint.x) * 180) / Math.PI,
    standover: p.standoverTop.y - p.groundY,
  };
}

export const field = (b: Base, k: FieldKey): number => (isBaseKey(k) ? b[k] : derived(b)[k]);

export function isValid(b: Base): boolean {
  if (!BASE_KEYS.every((k) => Number.isFinite(b[k]))) return false;
  if (![b.headAngle, b.seatAngle].every((a) => a > 45 && a <= 90)) return false;
  if (![b.headTube, b.chainstay, b.seatTube, b.rimFront, b.rimRear, b.tireFront, b.tireRear].every((v) => v > 0)) return false;
  if (!EXTRA_KEYS.every((k) => (b[k] ?? 0) >= 0 && (b[k] ?? 0) <= 1500)) return false;
  if (b.topTubeDrop < 0 || b.topTubeDrop >= b.seatTube) return false;
  if (b.chainstay <= Math.abs(b.bbDrop)) return false;
  const d = derived(b);
  return DERIVED_KEYS.every((k) => Number.isFinite(d[k])) && d.forkLength > 0 && d.bbHeight > 0;
}

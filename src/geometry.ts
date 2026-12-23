export const BASE_KEYS = ['stack', 'reach', 'headAngle', 'seatAngle', 'headTube', 'chainstay', 'bbDrop', 'forkOffset', 'lowerStack', 'seatTube', 'topTubeDrop', 'rimFront', 'rimRear', 'tireFront', 'tireRear'] as const;
export const DERIVED_KEYS = ['forkLength', 'trail', 'wheelbase', 'totalLength', 'frontCenter', 'bbHeight', 'chainstayAngle', 'effectiveTopTube', 'topTubeAngle', 'standover'] as const;
export type BaseKey = (typeof BASE_KEYS)[number];
export type DerivedKey = (typeof DERIVED_KEYS)[number];
export type FieldKey = BaseKey | DerivedKey;
export type Base = Record<BaseKey, number>;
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

/** Append only: shared links refer to the compared model by its index. */
export const MODELS: readonly { name: string; base: Base }[] = [
  { name: 'Kona Dew Deluxe · L', base: DEFAULTS },
  // Published chart; 29 × 3″ tyres, lower stack 10 gives its 483 fork, top tube drop is read off the product photo.
  { name: 'Surly Krampus · M', base: {
    stack: 602, reach: 426, headAngle: 69, seatAngle: 73, headTube: 100, chainstay: 435,
    bbDrop: 65, forkOffset: 47, lowerStack: 10, seatTube: 419, topTubeDrop: 60, rimFront: 622, rimRear: 622, tireFront: 76, tireRear: 76,
  } },
  // Woom publishes angles, effective top tube 500, wheelbase 961 and standover 610; the rest is measured on its side photo
  // (scaled by the wheelbase), with fork offset and top tube drop fitted to the published wheelbase and standover.
  { name: 'Woom Original 5', base: {
    stack: 527, reach: 339, headAngle: 69, seatAngle: 73, headTube: 147, chainstay: 414,
    bbDrop: 68, forkOffset: 35, lowerStack: 5, seatTube: 365, topTubeDrop: 17, rimFront: 507, rimRear: 507, tireFront: 47, tireRear: 47,
  } },
  // Cube's own chart (art. 547100 and 747100, rigid aluminium fork, 55-622 tyres). Seat angle gives its 580 effective top tube
  // and fork offset its 1103 wheelbase; top tube drop is read off the side photo; Cube does not publish the fork length.
  { name: 'Cube Hyde · 54', base: {
    stack: 619, reach: 396, headAngle: 71, seatAngle: 73.5, headTube: 155, chainstay: 470,
    bbDrop: 70, forkOffset: 50, lowerStack: 5, seatTube: 520, topTubeDrop: 30, rimFront: 622, rimRear: 622, tireFront: 55, tireRear: 55,
  } },
];
/** Index of the model with exactly this geometry, or -1. */
export const modelIndex = (b: Base) => MODELS.findIndex((m) => BASE_KEYS.every((k) => m.base[k] === b[k]));

// ISO bead seat diameters for common wheel sizes.
export const RIM_SIZES: readonly { bsd: number; label: string }[] = [
  { bsd: 305, label: '16″' },
  { bsd: 349, label: '16″' },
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

export function points(b: Base) {
  const a = rad(b.headAngle);
  const s = rad(b.seatAngle);
  const u = { x: Math.cos(a), y: -Math.sin(a) }; // down the steering axis
  const along = (d: number): Pt => ({ x: b.reach + d * u.x, y: b.stack + d * u.y });
  const fr = frontRadius(b), rr = rearRadius(b);
  const groundY = b.bbDrop - rr;
  const foot = along(axisToAxle(b));
  const onSeat = (d: number): Pt => ({ x: -d * Math.cos(s), y: d * Math.sin(s) });
  const topTubeJoint = onSeat(b.seatTube - b.topTubeDrop);
  return {
    bb: { x: 0, y: 0 },
    htTop: along(0),
    htBottom: along(b.headTube),
    crown: along(b.headTube + b.lowerStack),
    frontAxle: { x: foot.x + b.forkOffset * Math.sin(a), y: b.bbDrop + fr - rr },
    rearAxle: { x: -Math.sqrt(b.chainstay ** 2 - b.bbDrop ** 2), y: b.bbDrop },
    axisGround: along((b.stack - groundY) / Math.sin(a)),
    seatTop: onSeat(b.seatTube),
    topTubeJoint, // where the top tube meets the seat tube
    standoverTop: { x: 0, y: b.stack - (b.reach * (b.stack - topTubeJoint.y)) / (b.reach - topTubeJoint.x) }, // top tube above the BB, where the rider stands
    groundY,
    frontRadius: fr,
    rearRadius: rr,
  };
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
    topTubeAngle: (Math.atan2(p.htTop.y - p.topTubeJoint.y, p.htTop.x - p.topTubeJoint.x) * 180) / Math.PI,
    standover: p.standoverTop.y - p.groundY,
  };
}

export const field = (b: Base, k: FieldKey): number => (isBaseKey(k) ? b[k] : derived(b)[k]);

export function isValid(b: Base): boolean {
  if (!BASE_KEYS.every((k) => Number.isFinite(b[k]))) return false;
  if (![b.headAngle, b.seatAngle].every((a) => a > 45 && a <= 90)) return false;
  if (![b.headTube, b.chainstay, b.seatTube, b.rimFront, b.rimRear, b.tireFront, b.tireRear].every((v) => v > 0)) return false;
  if (b.topTubeDrop < 0 || b.topTubeDrop >= b.seatTube) return false;
  if (b.chainstay <= Math.abs(b.bbDrop)) return false;
  const d = derived(b);
  return DERIVED_KEYS.every((k) => Number.isFinite(d[k])) && d.forkLength > 0 && d.bbHeight > 0;
}

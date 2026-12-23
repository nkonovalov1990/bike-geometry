import { conflicts, scaledRange, type BikeType, type Rider } from './fit';
import { MODELS, derived, isValid, type Base } from './geometry';
import { BAR_LIMITS, BAR_PRESETS, COCKPIT_LIMITS, type BarDims, type BarStyle, type Cockpit } from './model3d';

type Range = readonly [number, number];
type Spec = { head: Range; seat: Range; chainstay: Range; bbDrop: Range; offset: Range; rims: number[]; tire: Range; forkGap: Range; bars: BarStyle[] };

// Typical ranges per bike type; stack, reach and seat tube come from the fit ranges. forkGap: fork length beyond the tyre.
const SPECS: Partial<Record<BikeType, Spec>> = {
  road: { head: [71, 74], seat: [72.5, 74.5], chainstay: [408, 420], bbDrop: [66, 80], offset: [43, 50], rims: [622], tire: [25, 34], forkGap: [28, 40], bars: ['road'] },
  gravel: { head: [69.5, 72], seat: [73, 74.5], chainstay: [422, 440], bbDrop: [65, 80], offset: [45, 55], rims: [584, 622], tire: [38, 50], forkGap: [45, 70], bars: ['gravel', 'flat', 'moloko'] },
  commute: { head: [68, 72], seat: [72, 74], chainstay: [435, 460], bbDrop: [55, 75], offset: [45, 60], rims: [559, 584, 622], tire: [32, 55], forkGap: [50, 80], bars: ['flat', 'riser', 'moloko'] },
  mtb: { head: [64, 69], seat: [73, 77], chainstay: [432, 450], bbDrop: [30, 60], offset: [42, 51], rims: [584, 622], tire: [54, 76], forkGap: [90, 150], bars: ['flat', 'riser', 'moloko'] },
  minivelo: { head: [70, 73], seat: [72, 74], chainstay: [400, 430], bbDrop: [-40, -10], offset: [30, 45], rims: [406, 451], tire: [32, 50], forkGap: [40, 90], bars: ['road', 'flat', 'riser', 'moloko'] },
};
// Mid-lightness on purpose: visible on both the light and the dark theme.
const COLORS = ['#e5484d', '#e8743b', '#d99a1c', '#5aa83c', '#1fa37a', '#1f9fb8', '#3f7fe8', '#7a68e8', '#b455d0', '#e0559a', '#8a94a6'];

/** A random but rideable bike, sized for the rider if there is one, otherwise for a random height. */
export function randomBike(rider?: Rider, rnd: () => number = Math.random): { base: Base; cockpit: Cockpit; color: string } {
  const pick = <T>(a: readonly T[]) => a[Math.floor(rnd() * a.length)]!;
  const within = ([lo, hi]: Range, step = 1) => +(Math.round((lo + rnd() * (hi - lo)) / step) * step).toFixed(1);
  let base = MODELS[0]!.base, bars: BarStyle[] = ['flat'];
  for (let i = 0; i < 300; i++) {
    const [type, s] = pick(Object.entries(SPECS) as [BikeType, Spec][]);
    const who = rider ?? { height: within([158, 195]) };
    const sized = (k: 'stack' | 'reach' | 'seatTube') => within(scaledRange(k, type, who.height)!);
    const rim = pick(s.rims), tire = within(s.tire);
    const b: Base = {
      stack: sized('stack'), reach: sized('reach'), headAngle: within(s.head, 0.5), seatAngle: within(s.seat, 0.5), headTube: 0, chainstay: within(s.chainstay),
      bbDrop: within(s.bbDrop), forkOffset: within(s.offset), lowerStack: within([4, 12]), seatTube: sized('seatTube'), topTubeDrop: within([20, 90]),
      rimFront: rim, rimRear: rim, tireFront: tire, tireRear: tire,
    };
    // The head tube takes what a sensible fork leaves under the stack.
    b.headTube = Math.max(80, Math.round(derived(b).forkLength - (rim / 2 + tire + within(s.forkGap))));
    if (!isValid(b)) continue;
    [base, bars] = [b, s.bars]; // for a rider no type suits, the last valid try is kept
    if (b.headTube > 80 && !conflicts(b, who).size) break;
  }
  const bar = pick(bars), dims: BarDims = { ...BAR_PRESETS[bar] };
  for (const [k, r] of Object.entries(BAR_LIMITS[bar]) as [keyof BarDims, Range][]) dims[k] = within(r);
  const cockpit = { bar, dims, spacers: within(COCKPIT_LIMITS.spacers, 5), stemLength: within(COCKPIT_LIMITS.stemLength, 10), stemAngle: within(COCKPIT_LIMITS.stemAngle) };
  return { base, cockpit, color: pick(COLORS) };
}

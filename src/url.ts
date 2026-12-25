import { MODELS, renewed } from './catalog';
import { BASE_KEYS, DEFAULTS, EXTRA_KEYS, RIM_SIZES, isFieldKey, isValid, type Base, type FieldKey } from './geometry';
import { riderFrom, type Rider } from './fit';
import { BAR_LIMITS, BAR_PRESETS, BAR_STYLES, COCKPIT_LIMITS, DEFAULT_COCKPIT, type BarDims, type Cockpit } from './model3d';
import type { Align } from './render';

const DIM_KEYS: Record<keyof BarDims, string> = { width: 'barWidth', reach: 'barReach', drop: 'barDrop', flare: 'barFlare', rise: 'barRise', backsweep: 'barBack', upsweep: 'barUp' };
export type State = { base: Base; locks: Set<FieldKey>; rider?: Rider; cockpit?: Cockpit; color?: string; view?: '3d' | 'ride'; vs?: number; align?: Align }; // vs: index of the compared model, align: how the two are lined up, color: frame, #rrggbb; the theme's own when absent

// Full precision on purpose: rounding would make locked derived fields drift after reload.
export function encode(s: State): string {
  const p = new URLSearchParams();
  for (const k of BASE_KEYS) p.set(k, String(s.base[k]));
  for (const k of EXTRA_KEYS) if (s.base[k]) p.set(k, String(s.base[k]));
  if (s.locks.size) p.set('lock', [...s.locks].join(','));
  if (s.rider) {
    p.set('h', String(s.rider.height));
    if (s.rider.inseam !== undefined) p.set('inseam', String(s.rider.inseam));
  }
  const c = s.cockpit;
  if (c && c.bar !== DEFAULT_COCKPIT.bar) p.set('bar', c.bar);
  if (c) for (const k of Object.keys(BAR_LIMITS[c.bar]) as (keyof BarDims)[]) if (c.dims[k] !== BAR_PRESETS[c.bar][k]) p.set(DIM_KEYS[k], String(c.dims[k]));
  if (c && c.spacers !== DEFAULT_COCKPIT.spacers) p.set('spacers', String(c.spacers));
  if (c && c.stemLength !== DEFAULT_COCKPIT.stemLength) p.set('stem', String(c.stemLength));
  if (c && c.stemAngle !== DEFAULT_COCKPIT.stemAngle) p.set('stemAngle', String(c.stemAngle));
  if (s.color) p.set('color', s.color.slice(1));
  if (s.view) p.set('view', s.view);
  if (s.vs !== undefined) p.set('vs', String(s.vs));
  if (s.vs !== undefined && s.align && s.align !== 'bb') p.set('align', s.align);
  return `#${p}`;
}

export function decode(hash: string): State {
  const p = new URLSearchParams(hash.replace(/^#/, ''));
  const num = (k: string) => {
    const raw = p.get(k)?.trim();
    return raw ? Number(raw) : NaN;
  };
  // Links made before topTubeDrop existed meant a joint at the seat tube top and, with no `bar`, a road bar.
  const legacy = p.has('stack') && !p.has('topTubeDrop');
  const base: Base = { ...DEFAULTS, ...(legacy && { topTubeDrop: 0 }) };
  for (const k of BASE_KEYS) {
    const v = num(k);
    if (Number.isFinite(v) && (!k.startsWith('rim') || RIM_SIZES.some((r) => r.bsd === v))) base[k] = v;
  }
  for (const k of EXTRA_KEYS) if (num(k) > 0) base[k] = num(k);
  const locks = new Set((p.get('lock') ?? '').split(',').filter(isFieldKey));
  const rider = riderFrom(num('h'), num('inseam'));
  const inRange = (k: keyof typeof COCKPIT_LIMITS, fallback: number, step = 1) => {
    const v = num(k === 'stemLength' ? 'stem' : k);
    const [lo, hi] = COCKPIT_LIMITS[k];
    return Number.isFinite(v) && v >= lo && v <= hi ? Math.round(v / step) * step : fallback;
  };
  const bar = BAR_STYLES.find((x) => x === p.get('bar')) ?? (legacy && !p.has('bar') ? 'road' : DEFAULT_COCKPIT.bar);
  const dims = { ...BAR_PRESETS[bar] };
  for (const [k, [lo, hi]] of Object.entries(BAR_LIMITS[bar]) as [keyof BarDims, readonly [number, number]][]) {
    const v = num(DIM_KEYS[k]);
    if (v >= lo && v <= hi) dims[k] = v;
  }
  const cockpit: Cockpit = {
    bar,
    dims,
    spacers: inRange('spacers', DEFAULT_COCKPIT.spacers, 5),
    stemLength: inRange('stemLength', DEFAULT_COCKPIT.stemLength),
    stemAngle: inRange('stemAngle', DEFAULT_COCKPIT.stemAngle),
  };
  const color = p.get('color') ?? '', align = p.get('align'), view = p.get('view');
  return {
    base: isValid(base) ? renewed(base) : { ...DEFAULTS },
    locks,
    ...(rider && { rider }),
    ...((Object.keys(cockpit) as (keyof Cockpit)[]).some((k) => (k === 'dims' ? JSON.stringify(cockpit.dims) !== JSON.stringify(DEFAULT_COCKPIT.dims) : cockpit[k] !== DEFAULT_COCKPIT[k])) && { cockpit }),
    ...(/^[0-9a-f]{6}$/i.test(color) && { color: `#${color.toLowerCase()}` }),
    ...((view === '3d' || view === 'ride') && { view }),
    ...(MODELS[num('vs')] && { vs: num('vs') }),
    ...((align === 'ground' || align === 'axles') && { align }),
  };
}

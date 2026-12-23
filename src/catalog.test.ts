import { describe, expect, it } from 'vitest';
import { CHARTS, MODELS, modelIndex, toBase } from './catalog';
import { derived, isValid, points } from './geometry';
import { search } from './search';

const at = (c: number | readonly number[] | undefined, i: number) => (typeof c === 'number' ? c : c?.[i]);

describe('catalog', () => {
  // A mistyped number shows up as a mismatch between the chart's own lines. The limits are what the published charts miss by themselves.
  it.each(CHARTS.flatMap((c) => c.sizes.map((s, i) => [`${c.bike} ${s}`, c, i] as const)))('%s agrees with its chart', (_, c, i) => {
    for (const [k, v] of Object.entries(c)) if (Array.isArray(v) && !/wheel$/i.test(k)) expect(v).toHaveLength(c.sizes.length);
    const b = toBase(c, i), d = derived(b), p = points(b);
    expect(isValid(b)).toBe(true);
    const off = (own: number, published: number | undefined) => (published === undefined ? 0 : Math.abs(own - published));
    expect(off(d.effectiveTopTube, at(c.tt, i))).toBeLessThan({ 'Shulz Кукисвумчорр 25-й километр': 23, 'Surly ECR 2016': 14 }[c.bike] ?? 8); // the seat angles of these two do not give their top tubes
    expect(off(d.wheelbase, at(c.wheelbase, i))).toBeLessThan(16);
    expect(off(d.forkLength, at(c.forkLength, i))).toBeLessThan(4);
    expect(off(c.midStandover ? (p.htTop.y + p.topTubeJoint.y) / 2 - p.groundY : d.standover, at(c.standover, i))).toBeLessThan(16);
    expect(b.forkOffset).toBeGreaterThan(25);
    expect(b.forkOffset).toBeLessThan(61);
  });
  it('shared links keep their bikes', () => {
    expect([0, 1, 2, 3, 4, 292].map((i) => MODELS[i]?.name)).toEqual(['Kona Dew Deluxe L', 'Surly Krampus M', 'Woom Original 5', 'Cube Hyde 54', 'Shulz Big Time S', 'Outleap Zenith 2025 58']);
  });
  it('every bike is found by its geometry; only Lucky Clover M has a twin', () => {
    expect(MODELS.filter((m, i) => modelIndex({ ...m.base }) !== i).map((m) => m.name)).toEqual(['Shulz Lucky Clover Low M']);
    expect(new Set(MODELS.map((m) => m.name)).size).toBe(MODELS.length);
  });
});

describe('search', () => {
  const names = (q: string, h?: number) => search(q, h).map((x) => x.bike.name);
  const best = (q: string, h?: number) => MODELS[search(q, h)[0]!.best]!.name;
  it('finds by brand, name, trim, in either alphabet', () => {
    expect(names('')).toHaveLength(138);
    expect(names('shulz')).toHaveLength(25);
    expect(names('шульц')).toEqual(names('shulz'));
    expect(names('surly')).toHaveLength(42);
    expect(names('сурли long haul')).toEqual(['Surly Long Haul Trucker 700c', 'Surly Long Haul Trucker 26″']);
    expect(search('surly krampus')[0]!.bike.ids.map((i) => MODELS[i]!.size)).toEqual(['S', 'M', 'L', 'XL']);
    expect(names('аутлип титан 2026')).toEqual(['Outleap Titan 2026']);
    expect(names('kukisvum')).toEqual(['Shulz Кукисвумчорр 25-й километр']);
    expect(names('dont cry')).toEqual(['Shulz Boys Don’t Cry']);
    expect(names('crm1 2024')).toEqual(['Outleap Rudeway CRM 2024', 'Outleap Hardway CRM 2024']);
    expect(names('бенно')).toEqual(['Benno Boost']);
    for (const q of ['riese muller', 'Riese Müller', 'ризе мюллер', 'multicharger']) expect(names(q)).toEqual(['Riese & Müller Multicharger3']);
    expect(names('nothing')).toEqual([]);
  });
  it('picks the size named in the query', () => {
    expect(best('ruta l')).toBe('Shulz Ruta 40 L');
    expect(best('riot 2026 m 27,5')).toBe('Outleap Riot 2025–26 M 27,5″');
  });
  it('picks the size for the height and drops bikes without one', () => {
    expect(best('sunday', 165)).toBe('Shulz Sunday Low M');
    expect(best('ruta', 190)).toBe('Shulz Ruta 40 L');
    expect(names('kona', 180)).toEqual([]);
    expect(names('royal', 178)).toEqual([]);
  });
});

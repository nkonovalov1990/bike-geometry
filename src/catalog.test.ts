import { describe, expect, it } from 'vitest';
import { CHARTS, MODELS, modelIndex, toBase } from './catalog';
import { derived, isValid, points } from './geometry';
import { search } from './search';
import { decode, encode } from './url';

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
    expect(off(c.midStandover ? (p.topTubeFront.y + p.topTubeJoint.y) / 2 - p.groundY : d.standover, at(c.standover, i))).toBeLessThan(c.bike === 'Shulz Lucky Clover Low' ? 152 : 16); // its chart gives the standover of the plain Lucky Clover
    expect(b.forkOffset).toBeGreaterThan(24);
    expect(b.forkOffset).toBeLessThan(61);
  });
  it('Omnium: published trails and lengths come out, the rear wheel and the bar stay where the chart puts them', () => {
    for (const [name, trail, length] of [['Cargo V3 M', 23.5, 2241], ['Mini-Max V3 M', 29.5, 2024.5], ['E-Cargo V3 M', 26, 2237], ['Mini V3, V3.1 M', 49.5, 1656], ['Nano V1', 51, 1498.3]] as const) {
      const b = MODELS.find((m) => m.name === `Omnium ${name}`)!.base, d = derived(b), p = points(b);
      expect(Math.abs(d.trail - trail), name).toBeLessThan(3);
      expect(Math.abs(d.totalLength - length), name).toBeLessThan(12);
      expect(p.rack[1].x - p.rack[0].x, name).toBeCloseTo(b.rack!);
      if (b.nose) expect(p.htBottom.y / p.htBottom.x, name).toBeCloseTo(p.steerTop.y / p.steerTop.x); // the bar's tube ends on the beam
    }
  });
  it('shared links keep their bikes', () => {
    expect([0, 1, 2, 3, 4, 292].map((i) => MODELS[i]?.name)).toEqual(['Kona Dew Deluxe L', 'Surly Krampus M', 'Woom Original 5', 'Cube Hyde 54', 'Shulz Big Time S', 'Outleap Zenith 2025 58']);
  });
  it('Straggler 700c 2013: the published slopes of the top tube, wheelbases and standovers, all ten sizes', () => {
    const rows = [['42', 12.5, 985.2, 729.8], ['46', 8, 988.4, 749.7], ['50', 3.7, 995.7, 768.5], ['52', 1.7, 1006, 777.3], ['54', 1.4, 1016.5, 791.7], ['56', 1.4, 1031.9, 809.4], ['58', 1.8, 1047, 828.7], ['60', 1.2, 1056.8, 846.1], ['62', 1.2, 1071.8, 865], ['64', 1.2, 1086.8, 877]] as const;
    for (const [size, slope, wheelbase, standover] of rows) {
      const b = MODELS.find((m) => m.name === `Surly Straggler 700c 2013 ${size}`)!.base, d = derived(b), p = points(b);
      expect(Math.abs(d.topTubeAngle - slope), size).toBeLessThan(2);
      expect(Math.abs(d.wheelbase - wheelbase), size).toBeLessThan(3);
      expect(Math.abs((p.topTubeFront.y + p.topTubeJoint.y) / 2 - p.groundY - standover), size).toBeLessThan(5);
    }
  });
  it('slopes measured on side photos and drawings', () => {
    for (const [name, slope] of [
      ['Omnium Cargo V3 M', 0.9], ['Omnium E-Cargo V3 XL', 0.8], ['Omnium Mini-Max V3 M', 0.5], ['Omnium E-Mini-Max V3 M', 0.5], ['Omnium Mini V3, V3.1 M', 0.5], ['Omnium Nano V1', 11.3], ['Omnium Day Ripper S/M', 7.9], ['Omnium Day Ripper Step Through', 32],
      ['Shulz I Am Single S', 1], ['Shulz VHS Player S', 0], ['Shulz VHS Player L', 0], ['Shulz Лунный свет S', 5.5], ['Shulz Wanderer L', 11.8], ['Shulz Lone Ranger M', 20.2], ['Shulz Mom’s Favorite S/M', 20.4], ['Shulz The Tentacle', 3.9], ['Shulz Шмель', 10.1], ['Shulz Mountain Monster S', 24.9], ['Shulz Lucky Clover Low S', 30.4],
      ['Surly Straggler 56', 11.5], ['Surly Preamble M', 3], ['Surly Disc Trucker 700c 56', 6], ['Surly Disc Trucker 26″ 52', 6.6],
    ] as const) {
      const b = MODELS.find((m) => m.name === name)!.base;
      expect(Math.abs(derived(b).topTubeAngle - slope), name).toBeLessThan(0.7);
    }
  });
  it('links made before the joints were known open every corrected bike', () => {
    // the old Lucky Clover Low M was the plain M to the last number, so its links stay with the plain one
    for (const m of MODELS) if (m.was !== undefined && m.name !== 'Shulz Lucky Clover Low M') {
      const { headDrop: _, ...old } = { ...m.base, topTubeDrop: m.was };
      expect(decode(encode({ base: old, locks: new Set() })).base.topTubeDrop, m.name).toBe(m.base.topTubeDrop);
    }
    const plain = MODELS.find((m) => m.name === 'Shulz Lucky Clover M')!.base;
    expect(decode(encode({ base: plain, locks: new Set() })).base).toEqual(plain);
  });
  it('level frames are level, and links made before that open them so', () => {
    for (const [name, most] of [['Cross-Check 56', 1.5], ['Pacer 56', 1.5], ['Steamroller 56', 1], ['Long Haul Trucker 700c 58', 3], ['Midnight Special 58', 3], ['Straggler 650b 2013 54', 2], ['Pack Rat 58', 3], ['Disc Trucker 700c 56', 7]] as const) {
      const m = MODELS.find((x) => x.name === `Surly ${name}`)!, { headDrop, ...old } = { ...m.base, topTubeDrop: m.was! };
      expect(Math.abs(derived(m.base).topTubeAngle), name).toBeLessThan(most);
      expect(headDrop, name).toBeGreaterThan(5);
      expect(decode(encode({ base: old, locks: new Set() })).base, name).toEqual(m.base);
      expect(decode(encode({ base: m.base, locks: new Set() })).base, name).toEqual(m.base);
    }
  });
  it('every bike is found by its geometry; no twins', () => {
    expect(MODELS.filter((m, i) => modelIndex({ ...m.base }) !== i).map((m) => m.name)).toEqual([]);
    expect(new Set(MODELS.map((m) => m.name)).size).toBe(MODELS.length);
  });
});

it('Strida: a triangle whose front tube is head tube and fork at once', () => {
  const b = MODELS.find((m) => m.name.startsWith('Strida LT'))!.base, d = derived(b), p = points(b);
  expect(isValid(b)).toBe(true);
  expect(Math.abs(d.wheelbase - 890)).toBeLessThan(10); // measured on the photo, like the bottom bracket
  expect(Math.abs(d.bbHeight - 278)).toBeLessThan(5);
  expect(p.standoverTop.y).toBeGreaterThan(60); // the lower tube passes above the bottom bracket
  expect(d.standover).toBeLessThan(400);
});

describe('search', () => {
  const names = (q: string, h?: number) => search(q, h).map((x) => x.bike.name);
  const best = (q: string, h?: number) => MODELS[search(q, h)[0]!.best]!.name;
  it('finds by brand, name, trim, in either alphabet', () => {
    expect(names('')).toHaveLength(148);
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
    for (const q of ['strida', 'страйда']) expect(names(q)).toEqual(['Strida LT, 5 QR+, EVO 16″', 'Strida SX, EVO 18″']);
    expect(names('strida sx')).toEqual(['Strida SX, EVO 18″']);
    for (const q of ['omnium', 'омниум']) expect(names(q)).toHaveLength(8);
    expect(names('omnium mini')).toEqual(expect.arrayContaining(['Omnium Mini V3, V3.1', 'Omnium Mini-Max V3']));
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

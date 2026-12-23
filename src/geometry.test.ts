import { describe, expect, it } from 'vitest';
import { DEFAULTS, MODELS, modelIndex, RIM_SIZES, derived, field, isValid, points, type Base } from './geometry';
import { ROAD } from './testing';

const rad = (d: number) => (d * Math.PI) / 180;

describe('derived', () => {
  it('matches the hand calculation for defaults', () => {
    const d = derived(ROAD);
    expect(d.forkLength).toBeCloseTo(366.147, 2);
    expect(d.trail).toBeCloseTo(56.587, 2);
    expect(d.wheelbase).toBeCloseTo(985.844, 2);
    expect(d.totalLength).toBeCloseTo(1663.844, 2);
    expect(d.frontCenter).toBeCloseTo(586.060, 2);
    expect(d.bbHeight).toBeCloseTo(269, 6);
    expect(d.effectiveTopTube).toBeCloseTo(550.880, 2);
    expect(d.chainstayAngle).toBeCloseTo(9.830, 3);
    expect(d.topTubeAngle).toBeCloseTo(6.577, 3);
    expect(d.standover).toBeCloseTo(784.6, 1); // 560 − 385·tan(6.577°) + 269
  });

  it('agrees with the textbook trail formula', () => {
    const b: Base = { ...ROAD, headAngle: 71, forkOffset: 50 };
    const R = b.rimFront / 2 + b.tireFront;
    const a = rad(71);
    expect(derived(b).trail).toBeCloseTo((R * Math.cos(a) - 50) / Math.sin(a), 9);
  });

  it('vertical head tube gives trail = -offset', () => {
    const b: Base = { ...ROAD, headAngle: 90 };
    expect(derived(b).trail).toBeCloseTo(-45, 9);
    expect(isValid(b)).toBe(true);
  });

  it('crown-to-axle distance is hypot(forkLength, offset)', () => {
    const p = points(ROAD);
    const dist = Math.hypot(p.frontAxle.x - p.crown.x, p.frontAxle.y - p.crown.y);
    expect(dist).toBeCloseTo(Math.hypot(derived(ROAD).forkLength, ROAD.forkOffset), 9);
  });

  it('rear axle is chainstay away from BB at bbDrop height', () => {
    const p = points(ROAD);
    expect(Math.hypot(p.rearAxle.x, p.rearAxle.y)).toBeCloseTo(410, 9);
    expect(p.rearAxle.y).toBe(70);
    expect(p.htTop).toEqual({ x: 385, y: 560 });
  });
});

describe('field', () => {
  it('reads base and derived values', () => {
    expect(field(ROAD, 'stack')).toBe(560);
    expect(field(ROAD, 'trail')).toBe(derived(ROAD).trail);
  });
});

describe('isValid', () => {
  it('accepts defaults', () => expect(isValid(ROAD)).toBe(true));
  it.each<[string, Partial<Base>]>([
    ['head angle at 45', { headAngle: 45 }],
    ['head angle above 90', { headAngle: 91 }],
    ['seat angle above 90', { seatAngle: 90.5 }],
    ['chainstay shorter than bb drop', { chainstay: 60 }],
    ['zero tire', { tireFront: 0 }],
    ['NaN stack', { stack: NaN }],
    ['negative fork length', { stack: 200 }],
    ['bb below ground', { bbDrop: 400 }],
  ])('rejects %s', (_, patch) => expect(isValid({ ...ROAD, ...patch })).toBe(false));
});

describe('RIM_SIZES', () => {
  it.each(RIM_SIZES)('$label ($bsd) is valid', ({ bsd }) => {
    expect(isValid({ ...ROAD, rimFront: bsd })).toBe(true);
    expect(isValid({ ...ROAD, rimRear: bsd })).toBe(true);
  });
});

describe('published manufacturer geometry', () => {
  const near = (actual: number, published: number) => expect(Math.abs(actual - published)).toBeLessThan(1);
  it('Canyon Ultimate CF SL 8.0 (2021) size M', () => {
    const d = derived({ ...ROAD, stack: 567, reach: 391, headAngle: 73.3, seatAngle: 73.8, headTube: 148, chainstay: 415, bbDrop: 70, forkOffset: 44.9, tireFront: 25, tireRear: 25 });
    near(d.trail, 54); near(d.bbHeight, 266); near(d.wheelbase, 996); near(d.frontCenter, 591.1); near(d.totalLength, 1668);
  });
  it('Trek Domane+ Carbon (2024) size 52', () => {
    const d = derived({ ...ROAD, stack: 561, reach: 371, headAngle: 71.3, seatAngle: 74.2, headTube: 145, chainstay: 430, bbDrop: 80, forkOffset: 53, tireFront: 32, tireRear: 32 });
    near(d.trail, 60.2); near(d.bbHeight, 263); near(d.wheelbase, 1013); near(d.frontCenter, 595.9); near(d.effectiveTopTube, 530);
  });
});

describe('separate wheels', () => {
  it('mullet 29/27.5: front axle higher, BB lower, trail unchanged', () => {
    const b = { ...ROAD, rimRear: 584 };
    const p = points(b), d = derived(b);
    expect(p.frontAxle.y).toBeCloseTo(89, 9);
    expect(p.rearAxle.y).toBe(70);
    expect(d.bbHeight).toBeCloseTo(250, 9);
    expect(d.trail).toBeCloseTo(derived(ROAD).trail, 9);
    expect(d.totalLength).toBeCloseTo(d.wheelbase + 339 + 320, 9);
    expect(isValid(b)).toBe(true);
  });
});

describe('top tube joint', () => {
  it('the default bike matches its published 757 mm standover', () => {
    expect(Math.abs(derived(DEFAULTS).standover - 757)).toBeLessThan(2);
  });
  it('a lower joint lowers standover and steepens the top tube', () => {
    const low = derived({ ...ROAD, topTubeDrop: 80 }), top = derived(ROAD);
    expect(low.standover).toBeLessThan(top.standover);
    expect(low.topTubeAngle).toBeGreaterThan(top.topTubeAngle);
  });
  it('must stay on the seat tube', () => {
    expect(isValid({ ...ROAD, topTubeDrop: -1 })).toBe(false);
    expect(isValid({ ...ROAD, topTubeDrop: 520 })).toBe(false);
  });
});

describe('models', () => {
  it.each(MODELS.map((m, i) => [m.name, m.base, i] as const))('%s is valid and recognised by its geometry', (_, base, i) => {
    expect(isValid(base)).toBe(true);
    expect(modelIndex({ ...base })).toBe(i);
    expect(modelIndex({ ...base, stack: base.stack + 1 })).toBe(-1);
  });
  it('Surly Krampus M matches its published chart', () => {
    const d = derived(MODELS.find((m) => m.name.startsWith('Surly Krampus'))!.base);
    expect(Math.abs(d.effectiveTopTube - 610)).toBeLessThan(1);
    expect(Math.abs(d.wheelbase - 1113)).toBeLessThan(1);
    expect(Math.abs(d.forkLength - 483)).toBeLessThan(1);
  });
  it('Woom Original 5 matches its published numbers', () => {
    const d = derived(MODELS.find((m) => m.name.startsWith('Woom'))!.base);
    expect(Math.abs(d.effectiveTopTube - 500)).toBeLessThan(1);
    expect(Math.abs(d.wheelbase - 961)).toBeLessThan(1);
    expect(Math.abs(d.standover - 610)).toBeLessThan(1);
  });
  it('Cube Hyde 54 matches its published chart', () => {
    const d = derived(MODELS.find((m) => m.name.startsWith('Cube Hyde'))!.base);
    expect(Math.abs(d.effectiveTopTube - 580)).toBeLessThan(1);
    expect(Math.abs(d.wheelbase - 1103)).toBeLessThan(1);
  });
});

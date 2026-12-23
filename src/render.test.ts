import { describe, expect, it } from 'vitest';
import { MODELS } from './catalog';
import { DERIVED_KEYS, BASE_KEYS, derived, points } from './geometry';
import { ROAD } from './testing';
import { alignShift, ghost, render, segments } from './render';

const len = (s: ReturnType<typeof segments>[number]) => ('line' in s ? Math.hypot(s.line[1].x - s.line[0].x, s.line[1].y - s.line[0].y) : NaN);

describe('segments', () => {
  it('every field has something to highlight', () => {
    for (const k of [...BASE_KEYS, ...DERIVED_KEYS]) expect(segments(ROAD, k).length).toBeGreaterThan(0);
  });
  it('lengths match the values they stand for', () => {
    const d = derived(ROAD);
    const one = (k: Parameters<typeof segments>[1]) => len(segments(ROAD, k)[0]!);
    expect(one('stack')).toBeCloseTo(ROAD.stack);
    expect(one('reach')).toBeCloseTo(ROAD.reach);
    expect(one('headTube')).toBeCloseTo(ROAD.headTube);
    expect(one('chainstay')).toBeCloseTo(ROAD.chainstay);
    expect(one('forkOffset')).toBeCloseTo(ROAD.forkOffset);
    expect(one('forkLength')).toBeCloseTo(d.forkLength);
    expect(one('trail')).toBeCloseTo(d.trail);
    expect(one('wheelbase')).toBeCloseTo(d.wheelbase);
    expect(one('totalLength')).toBeCloseTo(d.totalLength);
    expect(one('frontCenter')).toBeCloseTo(d.frontCenter);
    expect(one('bbHeight')).toBeCloseTo(d.bbHeight);
    expect(one('effectiveTopTube')).toBeCloseTo(d.effectiveTopTube);
    expect(one('standover')).toBeCloseTo(d.standover);
    expect(one('seatTube')).toBeCloseTo(ROAD.seatTube);
  });
  it('tyre circle is the outer radius', () => {
    const s = segments(ROAD, 'tireFront')[0]!;
    expect('circle' in s && s.circle[1]).toBeCloseTo(points(ROAD).frontRadius);
  });
});

describe('ghost', () => {
  it('widens the drawing until both bikes fit', () => {
    let viewBox = '-100 -100 200 200';
    const svg = { insertAdjacentHTML() {}, getAttribute: () => viewBox, setAttribute: (_: string, v: string) => { viewBox = v; } } as unknown as SVGSVGElement;
    for (const { base } of MODELS) {
      viewBox = '-100 -100 200 200';
      const d = { x: 40, y: -60 };
      ghost(svg, base, d);
      const [x, y, w, h] = viewBox.split(' ').map(Number) as [number, number, number, number], p = points(base);
      expect(x).toBeLessThan(p.rearAxle.x + d.x - p.rearRadius);
      expect(x + w).toBeGreaterThan(p.frontAxle.x + d.x + p.frontRadius);
      expect(y).toBeLessThan(-p.htTop.y - d.y);
      expect(y + h).toBeGreaterThan(-p.groundY - d.y);
    }
  });
  it('lines the bikes up by the chosen point', () => {
    const own = MODELS[0]!.base, other = MODELS[2]!.base, a = points(own), b = points(other);
    expect(alignShift(own, other, 'bb')).toEqual({ x: 0, y: 0 });
    const g = alignShift(own, other, 'ground'), r = alignShift(own, other, 'axles');
    expect(g.x).toBe(0);
    expect(b.groundY + g.y).toBeCloseTo(a.groundY);
    expect(b.rearAxle.x + r.x).toBeCloseTo(a.rearAxle.x);
    expect(b.rearAxle.y + r.y).toBeCloseTo(a.rearAxle.y);
  });
});

it('the top tube angle and standover labels never overlap', () => {
  for (const { name, base } of MODELS) {
    const svg = { innerHTML: '', setAttribute() {}, querySelectorAll: () => [] } as unknown as SVGSVGElement;
    render(svg, base);
    const y = (key: string) => Number(new RegExp(`data-key="${key}"[^>]* y="([-\\d.]+)"`).exec(svg.innerHTML)![1]);
    expect(Math.abs(y('topTubeAngle') - y('standover')), name).toBeGreaterThan(54);
  }
});

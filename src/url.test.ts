import { describe, expect, it } from 'vitest';
import { DEFAULTS, type FieldKey } from './geometry';
import { BAR_PRESETS, DEFAULT_COCKPIT } from './model3d';
import { decode, encode, type State } from './url';

describe('url', () => {
  it('round-trips exactly, including float noise and locks', () => {
    const s: State = { base: { ...DEFAULTS, reach: 401.123456789012, headAngle: 72.85669755288275 }, locks: new Set<FieldKey>(['trail', 'stack']) };
    const hash = encode(s);
    expect(hash.startsWith('#')).toBe(true);
    expect(decode(hash)).toEqual(s);
  });

  it('keeps a front wheel ahead of the bar and its platform', () => {
    const s: State = { base: { ...DEFAULTS, nose: 560.5, rack: 830 }, locks: new Set() };
    expect(decode(encode(s))).toEqual(s);
  });

  it('empty hash gives defaults without locks', () => {
    expect(decode('')).toEqual({ base: DEFAULTS, locks: new Set() });
  });

  it('keeps the view: 3D and ride, nothing else', () => {
    for (const view of ['3d', 'ride'] as const) expect(decode(encode({ base: DEFAULTS, locks: new Set(), view })).view).toBe(view);
    expect(decode('#view=x').view).toBeUndefined();
  });

  it('garbage values are ignored, valid ones applied', () => {
    expect(decode('#stack=abc&reach=400&tireFront=').base).toEqual({ ...DEFAULTS, reach: 400, topTubeDrop: 0 });
  });

  it('links from before topTubeDrop keep their frame and road bar', () => {
    const old = decode('#stack=560&reach=385&seatTube=520');
    expect(old.base.topTubeDrop).toBe(0);
    expect(old.cockpit?.bar).toBe('road');
    expect(decode(encode(old))).toEqual(old);
    expect(decode('#stack=560&bar=riser').cockpit?.bar).toBe('riser');
    expect(decode('#bar=moloko&barWidth=685&barBack=10').cockpit?.dims).toEqual({ ...BAR_PRESETS.moloko, width: 685 });
    expect(decode(encode(decode(''))).cockpit).toBeUndefined();
  });

  it('invalid geometry falls back to defaults entirely', () => {
    expect(decode('#reach=400&chainstay=10').base).toEqual(DEFAULTS);
  });

  it('unknown lock keys are ignored', () => {
    expect(decode('#lock=trail,bogus,').locks).toEqual(new Set(['trail']));
  });

  it('rim outside the listed sizes is ignored', () => {
    expect(decode('#rimFront=600&reach=400').base).toEqual({ ...DEFAULTS, reach: 400 });
    expect(decode('#rimFront=584').base.rimFront).toBe(584);
    expect(decode('#rimRear=600&rimFront=584').base).toEqual({ ...DEFAULTS, rimFront: 584 });
  });

  it('round-trips the rider', () => {
    const s: State = { base: { ...DEFAULTS }, locks: new Set<FieldKey>(), rider: { height: 183, inseam: 86.5 } };
    expect(decode(encode(s))).toEqual(s);
    expect(decode(encode({ ...s, rider: { height: 170 } })).rider).toEqual({ height: 170 });
  });

  it('invalid rider values are ignored', () => {
    expect(decode('#h=abc&inseam=80').rider).toBeUndefined();
    expect(decode('#h=300').rider).toBeUndefined();
    expect(decode('#h=180&inseam=10').rider).toEqual({ height: 180 });
    expect(decode('').rider).toBeUndefined();
  });

  it('round-trips the 3D view', () => {
    const s: State = { base: { ...DEFAULTS }, locks: new Set<FieldKey>(), view: '3d' };
    expect(encode(s)).toContain('view=3d');
    expect(decode(encode(s))).toEqual(s);
  });

  it('round-trips the frame color, ignores a malformed one', () => {
    const s: State = { base: { ...DEFAULTS }, locks: new Set<FieldKey>(), color: '#e5484d' };
    expect(decode(encode(s))).toEqual(s);
    expect(decode('#color=red').color).toBeUndefined();
  });

  it('unknown view falls back to the drawing', () => {
    expect(decode('#view=4d').view).toBeUndefined();
    expect(decode('').view).toBeUndefined();
  });

  it('round-trips a non-default cockpit, only differing fields in the hash', () => {
    const s: State = { base: { ...DEFAULTS }, locks: new Set<FieldKey>(), cockpit: { bar: 'riser', dims: { ...BAR_PRESETS.riser, rise: 40, width: 800 }, spacers: 35, stemLength: 90, stemAngle: 12 } };
    expect(decode(encode(s))).toEqual(s);
    const part: State = { ...s, cockpit: { ...DEFAULT_COCKPIT, bar: 'road', dims: BAR_PRESETS.road } };
    const hash = encode(part);
    expect(hash).toContain('bar=road');
    expect(hash).not.toMatch(/spacers|stem|barWidth/);
    expect(decode(hash)).toEqual(part);
  });

  it('out-of-range or garbage cockpit values fall back to defaults', () => {
    expect(decode('#bar=tri&spacers=90&stem=abc&stemAngle=40').cockpit).toBeUndefined();
    expect(decode('#bar=gravel&spacers=-5&stem=200').cockpit).toEqual({ ...DEFAULT_COCKPIT, bar: 'gravel', dims: BAR_PRESETS.gravel });
    expect(decode('#spacers=12').cockpit).toEqual({ ...DEFAULT_COCKPIT, spacers: 10 });
    expect(decode('#spacers=20&stem=100&stemAngle=-6').cockpit).toBeUndefined();
    expect(decode('').cockpit).toBeUndefined();
  });

  it('bar dims: only non-preset values are written; out-of-limit ones fall back to the style preset', () => {
    const hash = encode({ base: { ...DEFAULTS }, locks: new Set(), cockpit: { ...DEFAULT_COCKPIT, bar: 'road', dims: { ...BAR_PRESETS.road, drop: 140 } } });
    expect(hash).toContain('barDrop=140');
    expect(hash).not.toContain('barWidth');
    expect(decode('#bar=flat&barWidth=900&barBack=25&barRise=10').cockpit).toBeUndefined();
    expect(decode('#bar=riser&barWidth=800&barUp=3').cockpit?.dims).toEqual({ ...BAR_PRESETS.riser, width: 800, upsweep: 3 });
    expect(decode('#barDrop=90&barFlare=40').cockpit).toBeUndefined();
  });

  it('compared model survives a round trip; an unknown one is dropped', () => {
    expect(decode(encode({ base: { ...DEFAULTS }, locks: new Set(), vs: 0 })).vs).toBe(0);
    expect(decode(encode({ base: { ...DEFAULTS }, locks: new Set(), vs: 0, align: 'axles' })).align).toBe('axles');
    expect(decode('#vs=0&align=up').align).toBeUndefined();
    for (const bad of ['', '#vs=', '#vs=9999', '#vs=-1', '#vs=1.5', '#vs=x']) expect(decode(bad).vs).toBeUndefined();
  });
});

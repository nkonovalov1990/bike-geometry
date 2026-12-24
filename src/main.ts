import './style.css';
import { MODELS, PAINTS, modelIndex } from './catalog';
import { ANGLE_KEYS, BASE_KEYS, RIM_SIZES, derived, field, frameLines, isTriangle, points, type Base, type FieldKey, type Pt } from './geometry';
import { conflicts, isFitKey, scaledRange, type BikeType, type Rider } from './fit';
import { HELP, helpHtml } from './help';
import { BAR_LIMITS, BAR_PRESETS, BAR_STYLES, COCKPIT_LIMITS, DEFAULT_COCKPIT, buildModel, type BarDims, type BarStyle, type Cockpit } from './model3d';
import { ARCHETYPES, metrics, nearest, scalePos, toeClearance, type MetricKey } from './character';
import { type Align, alignShift, ghost, highlight, render } from './render';
import { randomBike } from './random';
import { type Hit, search } from './search';
import { solve } from './solver';
import { decode, encode } from './url';
import type { mount } from './scene3d';
import type { mountRide } from './ride';

const $ = <T extends Element = HTMLElement>(q: string, root: ParentNode = document) => root.querySelector<T>(q)!;
const f = (n: number) => n.toFixed(1);
const ru = (n: number, digits = 0) => n.toLocaleString('ru-RU', { maximumFractionDigits: digits, useGrouping: false });

// ---------- state ----------
type Snap = { base: Base; cockpit: Cockpit; paint: string; name: string; ref: Base };
const init = decode(location.hash);
const known = modelIndex(init.base);
let cur: Snap = { base: init.base, cockpit: init.cockpit ?? DEFAULT_COCKPIT, paint: init.color ?? MODELS[known]?.paint ?? '#2b5fd9', name: MODELS[known]?.name ?? 'Свой велосипед', ref: init.base };
const locks = init.locks;
let rider: Rider | undefined = init.rider;
let view: '2d' | '3d' | 'ride' = init.view ?? '2d';
let vs = init.vs; // index of the model the current bike is compared with
let align: Align = init.align ?? 'bb';
let geoView: 'table' | 'edit' = 'table'; // the frame tab while comparing
let tab = 'geo';
let group = 'pos';
let active: FieldKey | null = null;
const same = (a: Base, b: Base) => BASE_KEYS.every((k) => Math.abs(a[k] - b[k]) < 1e-6);
// Undo steps. `locks` is set only when the whole bike is replaced, because that also clears the locks.
type Step = { snap: Snap; rider: Rider | undefined; locks?: FieldKey[] };
const past: Step[] = [];
const remember = (locks?: FieldKey[]) => { past.push({ snap: cur, rider, ...(locks && { locks }) }); if (past.length > 100) past.shift(); };
const differs = (s: Step) => s.rider !== rider || s.snap.base !== cur.base || s.snap.cockpit !== cur.cockpit || s.snap.paint !== cur.paint; // a rejected edit leaves no step

const NAME: Record<FieldKey, string> = {
  stack: 'Stack', reach: 'Reach', headAngle: 'Head tube angle', seatAngle: 'Seat tube angle', headTube: 'Head tube length', chainstay: 'Chainstay', bbDrop: 'BB drop', forkOffset: 'Fork offset',
  lowerStack: 'Lower headset', seatTube: 'Seat tube length', topTubeDrop: 'Top tube drop', rimFront: 'Front rim', rimRear: 'Rear rim', tireFront: 'Front tire', tireRear: 'Rear tire',
  forkLength: 'Fork length', trail: 'Trail', wheelbase: 'Wheelbase', totalLength: 'Bike length', frontCenter: 'Front center', bbHeight: 'BB height', chainstayAngle: 'Chainstay angle',
  effectiveTopTube: 'Eff. top tube', topTubeAngle: 'Top tube angle', standover: 'Standover',
};
const ERR = { overconstrained: 'Мешают замки: снимите один из них', unreachable: 'С такими замками не получится', invalid: 'Такую раму не построить' };
const GROUPS: { id: string; label: string; keys: FieldKey[] }[] = [
  { id: 'pos', label: 'Посадка', keys: ['stack', 'reach', 'seatAngle', 'seatTube', 'effectiveTopTube', 'standover', 'topTubeDrop', 'topTubeAngle'] },
  { id: 'steer', label: 'Руление', keys: ['headAngle', 'trail', 'forkOffset', 'forkLength', 'headTube', 'lowerStack'] },
  { id: 'rear', label: 'Каретка и зад', keys: ['chainstay', 'bbDrop', 'bbHeight', 'chainstayAngle'] },
  { id: 'wheels', label: 'Колёса и база', keys: ['rimRear', 'tireRear', 'rimFront', 'tireFront', 'wheelbase', 'frontCenter', 'totalLength'] },
];
const TABS = [['geo', 'Рама'], ['bar', 'Руль'], ['rider', 'Райдер'], ['char', 'Характер']] as const;

// ---------- canvas: 2D drawing or 3D model ----------
const stage = $('.stage'), art = $<SVGSVGElement>('#art');
let scene: ReturnType<typeof mount> | undefined;
let artKey = '', modelKey = '';
let ride: Awaited<ReturnType<typeof mountRide>> | undefined;
// the bike you compare with is the ghost; without one, a long cargo bike shows the difference best
const rideWith = (): Parameters<typeof mountRide>[2] => [cur, MODELS[vs ?? MODELS.findIndex((m) => m.name === 'Surly Big Dummy L' && !same(m.base, cur.base))] ?? MODELS[0]!, rider];
function setRide(quiet = false) {
  const [a, b, r] = rideWith();
  ride!.set(a, b, r, quiet);
}
function drawStage() {
  if (view !== 'ride') ride?.pause();
  else if (!ride) return void loadRide();
  else {
    more(false);
    setRide();
    return;
  }
  if (view === '2d') {
    const issues = rider ? conflicts(cur.base, rider) : new Map<FieldKey, string>();
    const key = JSON.stringify([cur.base, rider, vs, align]);
    if (key !== artKey) { artKey = key; hideTip(); render(art, cur.base, new Set(issues.keys())); if (vs !== undefined) { const other = MODELS[vs]!.base; ghost(art, other, alignShift(cur.base, other, align)); } }
    highlight(art, cur.base, active);
    return;
  }
  if (!scene) return void load3d();
  const key = JSON.stringify([cur.base, cur.cockpit, rider]); // hovering must not rebuild the model
  if (key !== modelKey) { modelKey = key; scene.update(buildModel(cur.base, rider, cur.cockpit)); }
}

// three.js is loaded on first use of the 3D view; the container must be visible before mount() (it sizes the camera).
let loading: Promise<void> | undefined;
function load3d() {
  const box = $('#scene');
  loading ??= (async () => {
    box.textContent = 'Загрузка 3D…';
    try {
      const { mount } = await import('./scene3d');
      if (view !== '3d') return; // switched back while loading
      box.textContent = '';
      scene = mount(box);
      drawStage();
    } catch {
      box.textContent = 'Не удалось загрузить 3D';
    } finally {
      loading = undefined;
    }
  })();
}

// On a phone the ride has the whole screen: its table opens over it, and the ride waits meanwhile.
let before: typeof view = '2d';
function more(open: boolean) {
  $('#app').classList.toggle('details', open);
  $('#ride').querySelector('[data-go="more"]')?.setAttribute('aria-expanded', String(open));
}
$('#ride').addEventListener('click', (e) => {
  const at = e.target as Element, open = $('#app').classList.contains('details');
  if (open && at.closest('button, .ride-view')) return drawStage(); // back to the ride, also by a tap on the picture
  if (!at.closest('[data-go="more"]')) return;
  more(true);
  ride?.pause();
});
$('#leave').addEventListener('click', () => {
  if (document.fullscreenElement) void document.exitFullscreen();
  view = before;
  update();
});

let loadingRide: Promise<void> | undefined;
function loadRide() {
  const box = $('#ride');
  loadingRide ??= (async () => {
    box.textContent = 'Загрузка поездки…';
    try {
      const { mountRide } = await import('./ride');
      ride = await mountRide(box, $('#ride-panel'), rideWith());
      pickBy($('#ride-panel .rival'), 'vs', $('#compare'));
      if (view === 'ride') drawStage(); else setRide(true);
    } catch {
      box.textContent = 'Не удалось загрузить поездку';
    } finally {
      loadingRide = undefined;
    }
  })();
}

if (matchMedia('(pointer: coarse)').matches) document.addEventListener('gesturestart', (e) => e.preventDefault()); // Safari on iPhone pinches the page whatever the viewport says

// The ride takes seconds to prepare, so that begins before the click: when the pointer comes to the button, and on laptops as soon as the page rests.
for (const e of ['pointerenter', 'focus']) $('[data-view="ride"]').addEventListener(e, () => { if (!ride) loadRide(); }, { once: true });
if (matchMedia('(hover: hover)').matches && !(navigator as { connection?: { saveData?: boolean } }).connection?.saveData) {
  let calm = 0;
  const rest = () => { clearTimeout(calm); if (!ride) calm = window.setTimeout(() => { if (!ride && !document.hidden) loadRide(); }, 700); };
  for (const e of ['pointermove', 'pointerdown', 'wheel', 'keydown', 'visibilitychange']) document.addEventListener(e, rest, { passive: true });
  rest();
}

// ---------- editing ----------
let failed: { key: FieldKey; msg: string } | null = null;
/** Applies edits on top of `from`, so a drag never drifts and returns to where it began. */
function edit(edits: [FieldKey, number][], from: Base) {
  let b = from;
  failed = null;
  for (const [key, value] of edits) {
    const r = Number.isFinite(value) ? solve(b, { key, value }, locks) : null;
    if (r?.ok) b = r.base;
    else failed = { key, msg: r ? ERR[r.error] : 'Нужно число' };
  }
  cur = { ...cur, base: b };
  schedule();
}
let queued = 0, saveTimer = 0;
const schedule = () => { queued ||= requestAnimationFrame(() => { queued = 0; update(); }); };
const hashOf = () => encode({ base: cur.base, locks, rider, cockpit: cur.cockpit, color: cur.paint, ...(view !== '2d' && { view }), ...(vs !== undefined && { vs, align }) });
const setActive = (key: FieldKey | null) => { if (key !== active) { active = key; schedule(); } };

// ---------- inspector ----------
const panel = $('#panel'), context = $('#context');
const LOCK = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 7V5a3 3 0 0 1 6 0v2"/><rect x="3" y="7" width="10" height="7" rx="1.5"/></svg>';
let cells: (() => void)[] = []; // refreshers: values change in place, so focus and drags survive
const AS_TYPE: Record<string, BikeType> = { 'Road race': 'road', Endurance: 'road', Gravel: 'gravel', City: 'commute', 'XC MTB': 'mtb', 'Trail MTB': 'mtb' };
const TYPE_NAME: Partial<Record<BikeType, string>> = { road: 'шоссейных', gravel: 'гравийных', commute: 'городских', mtb: 'горных' };
const nearType = () => AS_TYPE[nearest(metrics(cur.base))[0]!.name]!;
function usual(key: FieldKey): [number, number] | null {
  const t = nearType();
  if (isFitKey(key)) return scaledRange(key, t, rider?.height ?? 178);
  const n = HELP[key].typical[t].replace(/−/g, '-').replace(/,/g, '.').match(/^([+-]?[\d.]+)(?:–|…)([+-]?[\d.]+)/);
  return n ? [Number(n[1]), Number(n[2])] : null;
}

type RowSpec = { id: string; label: string; unit: string; step: number; range: () => [number, number]; hard?: boolean; get: () => number; set: (v: number, from: Snap) => void; key?: FieldKey };
/** One parameter: exact value on the right, slider under it, the usual range marked on the track. */
function row(s: RowSpec): HTMLElement {
  const el = document.createElement('div'), key = s.key;
  el.className = 'row';
  el.innerHTML = `<div class="line"><label for="i-${s.id}">${s.label}</label><span class="delta"></span>${key ? `<button type="button" class="lock" aria-label="Закрепить ${s.label}" title="Закрепить значение">${LOCK}</button>` : ''}<span class="field"><input id="i-${s.id}" type="number" step="${s.step}"><span>${s.unit}</span></span></div>
    <input class="slide" type="range" step="${s.step}" aria-label="${s.label}, ползунок"><p class="msg" role="alert"></p>`;
  const input = $<HTMLInputElement>('.field input', el), slide = $<HTMLInputElement>('.slide', el), lock = el.querySelector<HTMLButtonElement>('.lock');
  const clamp = (v: number) => { if (!s.hard) return v; const [a, b] = s.range(); return Math.min(b, Math.max(a, v)); };
  input.addEventListener('change', () => { remember(); s.set(clamp(input.valueAsNumber), cur); schedule(); }); // schedule: a rejected value is put back
  let from: Snap | null = null; // where this gesture began
  slide.addEventListener('input', () => { if (!from) { remember(); from = cur; } s.set(slide.valueAsNumber, from); });
  slide.addEventListener('change', () => { from = null; schedule(); });
  if (key) {
    lock!.addEventListener('click', () => { if (!locks.delete(key)) locks.add(key); update(); });
    watch(el, key);
  }
  cells.push(() => {
    const v = s.get(), isLocked = !!key && locks.has(key), text = String(+v.toFixed(s.step < 1 ? 1 : 0));
    if (input.value !== text) input.value = text;
    input.readOnly = slide.disabled = isLocked;
    if (!from) { const [a, b] = s.range(); slide.min = String(Math.min(a, Math.floor(v))); slide.max = String(Math.max(b, Math.ceil(v))); }
    slide.value = String(v);
    const lo = Number(slide.min), hi = Number(slide.max), pos = (n: number) => `${f(Math.min(100, Math.max(0, ((n - lo) / (hi - lo)) * 100)))}%`, band = key && usual(key);
    slide.style.setProperty('--a', band ? pos(band[0]) : '0%');
    slide.style.setProperty('--b', band ? pos(band[1]) : '0%');
    el.classList.toggle('on', !!key && key === active);
    el.classList.toggle('locked', isLocked);
    el.classList.toggle('warn', !!key && !!rider && conflicts(cur.base, rider).has(key));
    lock?.setAttribute('aria-pressed', String(isLocked));
    const d = key ? v - field(cur.ref, key) : 0;
    $('.delta', el).textContent = Math.abs(d) < (s.step < 1 ? 0.05 : 0.5) ? '' : (d > 0 ? '+' : '−') + ru(Math.abs(d), s.step < 1 ? 1 : 0);
    $('.msg', el).textContent = key && failed?.key === key ? failed.msg : '';
  });
  return el;
}
/** Hovering or focusing a control lights its dimension up on the bike. */
function watch(el: HTMLElement, key: FieldKey) {
  const focused = () => (panel.querySelector<HTMLElement>('.row:focus-within')?.dataset.key ?? null) as FieldKey | null;
  el.dataset.key = key;
  el.addEventListener('mouseenter', () => setActive(key));
  el.addEventListener('mouseleave', () => setActive(focused()));
  el.addEventListener('focusin', () => setActive(key));
  el.addEventListener('focusout', () => setActive(null));
}
function fieldRow(key: FieldKey): HTMLElement {
  if (key === 'rimFront' || key === 'rimRear') {
    const el = document.createElement('div');
    el.className = 'row';
    el.innerHTML = `<div class="line"><label for="i-${key}">${NAME[key]}</label><select id="i-${key}">${RIM_SIZES.map((r) => `<option value="${r.bsd}">${r.label}, ${r.bsd} мм</option>`).join('')}</select></div>`;
    const sel = $<HTMLSelectElement>('select', el);
    sel.addEventListener('change', () => { remember(); edit([[key, Number(sel.value)]], cur.base); });
    watch(el, key);
    cells.push(() => { sel.value = String(cur.base[key]); });
    return el;
  }
  const deg = ANGLE_KEYS.has(key);
  return row({
    id: key, key, label: NAME[key], unit: deg ? '°' : 'мм', step: deg ? 0.1 : 1,
    range: () => { const c = field(cur.ref, key), w = deg ? 8 : Math.max(30, Math.abs(c) * 0.2), u = usual(key) ?? [c, c]; return [Math.floor(Math.min(c - w, u[0])), Math.ceil(Math.max(c + w, u[1]))]; },
    get: () => field(cur.base, key), set: (v, from) => edit([[key, v]], from.base),
  });
}

const BAR_NAME: Record<BarStyle, string> = { road: 'Шоссейный', gravel: 'Гравийный', flat: 'Прямой', riser: 'Райзер', moloko: 'Surly Moloko' };
const DIM_NAME: Record<keyof BarDims, string> = { width: 'Ширина', reach: 'Вылет вперёд', drop: 'Глубина', flare: 'Развал', rise: 'Подъём', backsweep: 'Отвод назад', upsweep: 'Отвод вверх' };
const setCockpit = (c: Partial<Cockpit>, from: Cockpit) => { cur = { ...cur, cockpit: { ...from, ...c } }; schedule(); };
const html = (cls: string, s: string) => { const el = document.createElement('div'); el.className = cls; el.innerHTML = s; return el; };
function buildPanel() {
  cells = [];
  failed = null;
  panel.replaceChildren();
  context.hidden = tab === 'char';
  if (tab === 'geo' && vs !== undefined) {
    panel.append(html('vs-head', `<p><i></i>${cur.name}</p><p><i class="dash"></i>${MODELS[vs]!.name}</p><div class="align"><span id="align-label">Выровнять по</span><div class="seg" role="group" aria-labelledby="align-label">${([['bb', 'каретке'], ['ground', 'земле'], ['axles', 'осям']] as const).map(([v, t]) => `<button type="button" data-align="${v}" aria-pressed="${v === align}"${v === 'axles' ? ' title="Задние оси в одной точке"' : ''}>${t}</button>`).join('')}</div></div><div class="seg" role="group" aria-label="Вид раздела">${(['table', 'edit'] as const).map((v) => `<button type="button" data-geo="${v}" aria-pressed="${v === geoView}">${v === 'table' ? 'Сравнение' : 'Правка'}</button>`).join('')}</div>`));
    if (geoView === 'table') { const box = html('', ''); panel.append(box); cells.push(() => drawTable(box, vs!)); return; }
  }
  if (tab === 'geo') {
    for (const g of GROUPS) {
      const on = g.id === group;
      const box = html('group', `<h3><button type="button" aria-expanded="${on}" data-group="${g.id}">${g.label}</button></h3>`);
      $('button', box).addEventListener('click', () => { group = on ? '' : g.id; buildPanel(); update(); $<HTMLElement>(`[data-group="${g.id}"]`).focus(); });
      if (on) { const rows = html('rows', ''); rows.append(...g.keys.map(fieldRow)); box.append(rows); }
      panel.append(box);
    }
  } else if (tab === 'bar') {
    const bar = cur.cockpit.bar;
    const kinds = html('bars', BAR_STYLES.map((s) => `<button type="button" data-bar="${s}" aria-pressed="${s === bar}">${BAR_NAME[s]}</button>`).join(''));
    kinds.addEventListener('click', (e) => {
      const to = (e.target as HTMLElement).dataset.bar as BarStyle | undefined;
      if (!to || to === cur.cockpit.bar) return;
      remember();
      cur = { ...cur, cockpit: { ...cur.cockpit, bar: to, dims: { ...BAR_PRESETS[to] } } };
      buildPanel();
      update();
      $<HTMLElement>(`[data-bar="${to}"]`).focus();
    });
    panel.append(kinds);
    for (const [d, lim] of Object.entries(BAR_LIMITS[bar]) as [keyof BarDims, readonly [number, number]][])
      panel.append(row({ id: 'b-' + d, label: DIM_NAME[d], unit: ['flare', 'backsweep', 'upsweep'].includes(d) ? '°' : 'мм', step: 1, hard: true, range: () => [lim[0], lim[1]], get: () => cur.cockpit.dims[d], set: (v, from) => Number.isFinite(v) && setCockpit({ dims: { ...from.cockpit.dims, [d]: Math.round(v) } }, from.cockpit) }));
    for (const [key, label, unit, step] of [['stemLength', 'Длина выноса', 'мм', 5], ['stemAngle', 'Угол выноса', '°', 1], ['spacers', 'Проставки', 'мм', 5]] as const)
      panel.append(row({ id: key, label, unit, step, hard: true, range: () => [COCKPIT_LIMITS[key][0], COCKPIT_LIMITS[key][1]], get: () => cur.cockpit[key], set: (v, from) => Number.isFinite(v) && setCockpit({ [key]: Math.round(v / step) * step }, from.cockpit) }));
  } else if (tab === 'rider') {
    const on = html('', `<label class="check"><input type="checkbox"${rider ? ' checked' : ''}> Проверять раму под рост</label>`);
    $('input', on).addEventListener('change', (e) => { remember(); rider = (e.target as HTMLInputElement).checked ? { height: 178 } : undefined; buildPanel(); update(); $<HTMLElement>('.check input').focus(); });
    panel.append(on);
    if (!rider) { panel.append(html('note', 'Поставим седло по длине ног, сдвинем обычные диапазоны под рост и отметим размеры, которые не подходят.')); return; }
    const put = (r: Partial<Rider>) => { rider = { ...rider!, ...r }; schedule(); };
    panel.append(
      row({ id: 'height', label: 'Рост', unit: 'см', step: 1, hard: true, range: () => [100, 230], get: () => rider!.height, set: (v) => Number.isFinite(v) && put({ height: v }) }),
      row({ id: 'inseam', label: 'Длина ног', unit: 'см', step: 1, hard: true, range: () => [40, 120], get: () => rider!.inseam ?? Math.round(0.47 * rider!.height), set: (v) => Number.isFinite(v) && put({ inseam: v }) }),
    );
    const list = document.createElement('ul');
    list.className = 'fit';
    cells.push(() => { const c = [...conflicts(cur.base, rider!).values()]; list.innerHTML = c.length ? c.map((m) => `<li class="bad">${m}</li>`).join('') : '<li>Рама подходит: замечаний по размеру нет.</li>'; });
    panel.append(list);
  } else cells.push(drawChar);
}

/** Both bikes side by side; the difference is the second one relative to the first, of the numbers as shown. */
function drawTable(box: HTMLElement, i: number) {
  const model = MODELS[i]!, other = model.base, mine = MODELS.find((m) => m.name === cur.name), brand = (n: string) => n.split(' ')[0]!;
  // Column heads: sizes of one bike, otherwise brands, and for one brand "yours" against the second; full names are in the legend above.
  const heads = mine?.bike === model.bike ? [mine.size, model.size] : brand(cur.name) === brand(model.name) ? ['Ваш', 'Второй'] : [brand(cur.name), brand(model.name)];
  const line = (k: FieldKey) => {
    const d = ANGLE_KEYS.has(k) ? 1 : 0, [a, b] = [cur.base, other].map((x) => +field(x, k).toFixed(d)) as [number, number], diff = +(b - a).toFixed(d);
    return `<tr data-field="${k}"><th scope="row">${NAME[k]}</th><td>${ru(a, d)}</td><td>${ru(b, d)}</td><td class="${diff ? 'diff' : 'same'}">${diff ? (diff > 0 ? '+' : '−') + ru(Math.abs(diff), d) : '='}</td></tr>`;
  };
  const text = `<table class="vs"><thead><tr><td></td><th scope="col">${heads[0]}</th><th scope="col">${heads[1]}</th><th scope="col">Разница</th></tr></thead>${GROUPS.map((g) => `<tbody><tr><th colspan="4" scope="rowgroup">${g.label}</th></tr>${g.keys.map(line).join('')}</tbody>`).join('')}</table>`;
  if (box.dataset.text !== text) { box.dataset.text = text; box.innerHTML = text; } // redrawing under the pointer would drop the hover
}

// ---------- ride character ----------
const M_NAME: Record<MetricKey, string> = { trail: 'Руление', wheelbase: 'Ход', stackReach: 'Посадка', balance: 'Вес', chainstay: 'Зад', bbHeight: 'Каретка', seatAngle: 'Педали' };
const PHRASE: Record<MetricKey, [string, string]> = {
  trail: ['острый руль', 'спокойный руль'], wheelbase: ['вёрткий', 'устойчивый на скорости'], stackReach: ['низкая посадка', 'прямая посадка'], balance: ['вес на заднем колесе', 'вес на переднем колесе'],
  chainstay: ['игривый зад', 'цепкий в подъём'], bbHeight: ['низкая каретка', 'высокая каретка'], seatAngle: ['расслабленное педалирование', 'удобно крутить в гору'],
};
const WORD: Record<MetricKey, [string, string, string]> = {
  trail: ['острое', 'нейтральное', 'спокойное'], wheelbase: ['вёрткий', 'ровный', 'устойчивый'], stackReach: ['низкая', 'средняя', 'прямая'], balance: ['на заднем колесе', 'поровну', 'на переднем колесе'],
  chainstay: ['игривый', 'средний', 'цепкий'], bbHeight: ['низкая', 'средняя', 'высокая'], seatAngle: ['позади каретки', 'обычное', 'над кареткой'],
};
let charKey = '';
function drawChar() {
  const key = JSON.stringify(cur.base);
  if (key === charKey && panel.firstChild) return; // redrawing under the pointer would drop the hover
  charKey = key;
  const ms = metrics(cur.base), [n1] = nearest(ms), toe = toeClearance(cur.base);
  const body = ms.map((m) => {
    const x = scalePos(m, m.value);
    const dots = ARCHETYPES.map((a) => { const q = scalePos(m, a.v[m.key]); return `<i class="${a === n1 ? 'near' : ''}" data-name="${a.name}" style="left:${f(q * 100)}%;--dx:${q < 0.12 ? 26 : q > 0.88 ? -26 : 0}px"></i>`; }).join('');
    return `<div class="m" data-field="${m.field}" title="${m.why}"><p>${M_NAME[m.key]} <b>${WORD[m.key][x < 0.36 ? 0 : x > 0.64 ? 2 : 1]}</b></p><div class="t">${dots}<u style="left:${f(x * 100)}%"></u></div><div class="ends"><span>${WORD[m.key][0]}</span><span>${WORD[m.key][2]}</span></div></div>`;
  }).join('');
  panel.innerHTML = `<div class="char-head"><p>Больше всего похож на</p><h2>${n1!.name}</h2></div>${body}
    <p class="toe${toe < 0 ? ' bad' : ''}">${toe < 0 ? `Носок может задеть колесо в повороте, около ${Math.round(-toe)} мм` : `От носка до колеса около ${Math.round(toe)} мм`}</p>`;
}
panel.addEventListener('click', (e) => {
  const a = (e.target as HTMLElement).dataset.align as Align | undefined;
  if (a) { align = a; view = '2d'; buildPanel(); update(); $<HTMLElement>(`[data-align="${a}"]`).focus(); } // the outline is on the drawing
  const g = (e.target as HTMLElement).dataset.geo as typeof geoView | undefined;
  if (g) { geoView = g; buildPanel(); update(); $<HTMLElement>(`[data-geo="${g}"]`).focus(); }
});
const byField = () => tab === 'char' || (tab === 'geo' && vs !== undefined && geoView === 'table'); // read-only rows marked with data-field
panel.addEventListener('mouseover', (e) => { if (byField()) setActive(((e.target as Element).closest<HTMLElement>('[data-field]')?.dataset.field ?? null) as FieldKey | null); });
panel.addEventListener('mouseleave', () => { if (byField()) setActive(null); });

/** Fixed box at the bottom of the inspector: help for the current field, otherwise a one-line verdict. */
function drawContext() {
  if (active) {
    const h = HELP[active], u = usual(active), warn = rider && conflicts(cur.base, rider).get(active);
    context.innerHTML = `${warn ? `<p class="bad">${warn}</p>` : ''}<p><b>${NAME[active]}.</b> ${h.what.split(/\. | — /)[0]!.replace(/\.$/, '')}.</p><p><b>↑</b> ${h.more}</p><p><b>↓</b> ${h.less}</p>${u ? `<p>У ${TYPE_NAME[nearType()]} обычно <b>${u.map((n) => ru(n, 1)).join('–')}${ANGLE_KEYS.has(active) ? '°' : ' мм'}</b></p>` : ''}`;
    return;
  }
  if (isTriangle(cur.base)) {
    context.innerHTML = '<p><b>Складной треугольник.</b> Передняя труба здесь сразу и рулевая, и вилка. Нормы обычных рам к нему не подходят.</p><p>Наведите на параметр, и он подсветится на схеме.</p>';
    return;
  }
  const ms = metrics(cur.base);
  const s = ms.map((m) => ({ m, x: scalePos(m, m.value) })).filter(({ x }) => x < 0.36 || x > 0.64).sort((a, b) => Math.abs(b.x - 0.5) - Math.abs(a.x - 0.5)).slice(0, 3).map(({ m, x }) => PHRASE[m.key][x > 0.5 ? 1 : 0]).join(', ') || 'сбалансированный, без крайностей';
  context.innerHTML = `<p><b>${cur.base.nose ? 'Грузовой: переднее колесо поворачивает тяга от руля' : `Похож на ${nearest(ms)[0]!.name}`}.</b> ${s[0]!.toUpperCase()}${s.slice(1)}.</p>${!cur.base.rack && cur.base.rimFront < 559 && points(cur.base).frontRadius < 330 ? '<p>Колёса маленькие, а сравниваем со взрослыми велосипедами.</p>' : ''}${tab === 'geo' ? '<p>Наведите на параметр, и он подсветится на схеме. Выделенный участок шкалы показывает обычные значения.</p>' : ''}`;
}

// ---------- whole-page update ----------
function update() {
  for (const c of cells) c();
  document.documentElement.style.getPropertyValue('--frame') === cur.paint || document.documentElement.style.setProperty('--frame', cur.paint);
  $('#name span').textContent = cur.name;
  $('#reset').hidden = same(cur.base, cur.ref);
  $('#compare').setAttribute('aria-pressed', String(vs !== undefined));
  $<HTMLButtonElement>('#undo').disabled = !past.some(differs);
  stage.classList.toggle('v3', view === '3d');
  $('#app').classList.toggle('riding', view === 'ride');
  for (const b of document.querySelectorAll<HTMLElement>('[data-view]')) b.setAttribute('aria-pressed', String(b.dataset.view === view));
  for (const b of document.querySelectorAll<HTMLElement>('[data-paint]')) b.setAttribute('aria-pressed', String(b.dataset.paint === cur.paint));
  $<HTMLInputElement>('#paints input').value = cur.paint;
  drawStage();
  drawContext();
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => history.replaceState(null, '', hashOf()), 300);
}
function load(s: Partial<Snap> & { base: Base }) {
  remember([...locks]);
  cur = { ...cur, ...s, ref: s.base };
  locks.clear();
  if (vs !== undefined && same(MODELS[vs]!.base, s.base)) vs = undefined; // nothing to compare
  buildPanel();
  update();
  scene?.reframe();
}

// ---------- dimension labels on the drawing: a tooltip on hover, a click leads to the field ----------
const tip = $('#tip');
const labelOf = (e: Event) => (e.target as Element).closest<SVGElement>('[data-key]');
const hideTip = () => tip.classList.remove('shown');
function showTip(e: Event) {
  const el = labelOf(e);
  if (!el) return;
  const key = el.dataset.key as FieldKey;
  tip.innerHTML = helpHtml(key, rider, rider && conflicts(cur.base, rider).get(key));
  el.setAttribute('aria-describedby', 'tip');
  tip.classList.add('shown'); // shown first so offsetWidth/Height are real
  const b = el.getBoundingClientRect(), below = b.bottom + 8;
  tip.style.top = `${below + tip.offsetHeight > innerHeight ? Math.max(8, b.top - 8 - tip.offsetHeight) : below}px`;
  tip.style.left = `${Math.max(8, Math.min(b.left, innerWidth - tip.offsetWidth - 8))}px`;
}
function openField(e: Event) {
  const key = labelOf(e)?.dataset.key as FieldKey | undefined;
  if (!key) return;
  hideTip();
  $('#app').classList.remove('folded');
  $('#fold').setAttribute('aria-expanded', 'true');
  geoView = 'edit';
  group = GROUPS.find((g) => g.keys.includes(key))!.id;
  setTab('geo');
  $<HTMLInputElement>(`#i-${key}`).select();
}
art.addEventListener('pointerover', showTip);
art.addEventListener('focusin', showTip);
art.addEventListener('pointerout', hideTip);
art.addEventListener('focusout', hideTip);
art.addEventListener('click', openField);
art.addEventListener('keydown', (e) => { if (e.key === 'Enter') openField(e); });

// ---------- top bar ----------
const paints = $('#paints');
paints.innerHTML = PAINTS.map((c) => `<button type="button" data-paint="${c}" style="--c:${c}" aria-label="Цвет ${c}"></button>`).join('') + '<label>Свой цвет <input type="color"></label>';
paints.addEventListener('click', (e) => { const c = (e.target as HTMLElement).dataset.paint; if (c) { remember(); cur = { ...cur, paint: c }; update(); } });
let picking = false; // one undo step for the whole time the system colour picker is open
$('input', paints).addEventListener('input', (e) => { if (!picking) { picking = true; remember(); } cur = { ...cur, paint: (e.target as HTMLInputElement).value }; schedule(); });
$('input', paints).addEventListener('change', () => { picking = false; });
$('.top .seg').addEventListener('click', (e) => {
  const v = (e.target as HTMLElement).dataset.view as typeof view | undefined;
  if (!v) return;
  if (v === 'ride') {
    if (view !== 'ride') before = view;
    if (/Android/.test(navigator.userAgent)) document.documentElement.requestFullscreen?.().catch(() => {}); // hides the address bar; an iPhone cannot, and an iPad puts its own button over ours
  }
  view = v;
  update();
  if (v === '3d') scene?.reframe(); // pressing 3D again also brings a lost bike back
});
function undo() {
  let s = past.pop();
  while (s && !differs(s)) s = past.pop();
  if (!s) return;
  cur = s.snap;
  rider = s.rider;
  if (s.locks) { locks.clear(); for (const k of s.locks) locks.add(k); }
  buildPanel();
  update();
}
$('#undo').addEventListener('click', undo);
addEventListener('keydown', (e) => { if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.code === 'KeyZ') { e.preventDefault(); undo(); } });
$('#reset').addEventListener('click', () => { remember(); failed = null; cur = { ...cur, base: cur.ref }; update(); });
$('#random').addEventListener('click', () => { const r = randomBike(rider); load({ base: r.base, cockpit: r.cockpit, paint: r.color, name: 'Случайный велосипед' }); });
$('#share').addEventListener('click', async () => {
  const b = $('#share');
  try { await navigator.clipboard.writeText(location.origin + location.pathname + hashOf()); b.textContent = 'Скопировано'; } catch { b.textContent = 'Не вышло'; }
  setTimeout(() => (b.textContent = 'Поделиться'), 1600);
});
$('#fold').addEventListener('click', () => $('#fold').setAttribute('aria-expanded', String(!$('#app').classList.toggle('folded'))));

const mini = (b: Base, c: string) => { // same scale for every model
  const p = points(b), { frame, fork } = frameLines(b), s = Math.min(0.049, 100 / derived(b).totalLength), q = (o: Pt) => `${f(46 + (o.x - (p.rearAxle.x + p.frontAxle.x) / 2) * s)},${f(53 - (o.y - p.groundY) * s)}`, w = (o: Pt, r: number) => { const [x, y] = q(o).split(','); return `<circle cx="${x}" cy="${y}" r="${f((r - 20) * s)}" stroke="var(--ink-2)" stroke-width="1.8"/>`; };
  return `<svg viewBox="-5 0 102 56" aria-hidden="true">${w(p.rearAxle, p.rearRadius)}${w(p.frontAxle, p.frontRadius)}<path stroke="${c}" stroke-width="2.4" d="${[...frame, ...fork].map((l) => `M${l.map(q).join('L')}`).join('')}"/></svg>`;
};
// ---------- bike picker: one menu, opened either to load a bike or to compare with it ----------
const picker = $('#picker'), find = $<HTMLInputElement>('#find'), tall = $<HTMLInputElement>('#tall'), list = $('#bikes');
let mode: 'load' | 'vs' = 'load';
let hits: Hit[] = [];
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
function drawBikes() {
  const h = Math.round(Number(tall.value)), height = h >= 80 && h <= 230 ? h : undefined; // ignore a half-typed number
  hits = search(find.value, height);
  let brand = '';
  list.innerHTML = hits.map(({ bike, best, fits }) => {
    const head = bike.brand === brand ? '' : `<h3>${(brand = bike.brand)}</h3>`, m = MODELS[best]!;
    const sizes = bike.ids.map((i) => {
      const { size, tall: t, base } = MODELS[i]!, here = same(base, cur.base) && (mode === 'load' || bike.ids.length === 1 || MODELS[i]!.name === cur.name);
      return size && `<button type="button" class="size${fits.has(i) ? ' fits' : ''}" data-id="${i}" aria-pressed="${mode === 'vs' ? i === vs : here}"${mode === 'vs' && here ? ' disabled' : ''}${t ? ` title="Рост ${t[1] < 230 ? `${t[0]}–${t[1]}` : `от ${t[0]}`} см"` : ''}>${size}</button>`;
    }).join('');
    return `${head}<div class="bike${bike.ids.length > 1 && bike.ids.map((i) => MODELS[i]!.size).join('').length > 8 ? ' long' : ''}"><button type="button" class="pick" data-id="${best}"${mode === 'vs' && same(m.base, cur.base) ? ' disabled' : ''}>${mini(m.base, m.paint)}<span>${bike.name.slice(brand.length + 1)}${bike.note ? `<small>${bike.note}</small>` : ''}</span></button>${sizes ? `<div class="sizes" role="group" aria-label="Размеры ${esc(bike.name)}">${sizes}</div>` : ''}</div>`;
  }).join('') || `<p>${height ? 'На такой рост ничего не нашлось. Измените рост или запрос.' : 'Ничего не нашлось. Попробуйте название или бренд.'}</p>`;
  $('#found').textContent = `Найдено моделей: ${hits.length}${height ? '. Подходящие размеры выделены, велосипеды без таблицы роста скрыты' : ''}`;
}
function openPicker(m: typeof mode, by: HTMLElement) {
  mode = m;
  $('#picker-title').textContent = m === 'vs' ? 'Сравнить с' : 'Выбрать велосипед';
  $('#uncompare').hidden = m !== 'vs' || vs === undefined;
  $('#random').hidden = m === 'vs'; // it opens a bike
  if (!tall.value && rider) tall.value = String(Math.round(rider.height));
  find.value = '';
  drawBikes();
  const r = by.getBoundingClientRect();
  picker.style.top = `${r.bottom + 8}px`;
  picker.style.left = `${Math.max(8, Math.min(r.left, innerWidth - 468))}px`;
}
/** `at` is the button the menu opens under. */
function pickBy(button: HTMLElement, m: typeof mode, at = button) {
  button.addEventListener('click', (e) => { // runs before the browser toggles the menu
    if (picker.matches(':popover-open') && mode !== m) e.preventDefault(); // already open for the other button: switch it over
    openPicker(m, at);
  });
}
pickBy($('#name'), 'load');
pickBy($('#compare'), 'vs');
picker.addEventListener('toggle', (e) => {
  if ((e as ToggleEvent).newState !== 'open') return;
  if (matchMedia('(hover: hover)').matches) find.focus(); // no keyboard popping up over the list on phones
  list.querySelector('.size[aria-pressed="true"]')?.closest('.bike')?.scrollIntoView({ block: 'center' });
});
for (const el of [find, tall]) el.addEventListener('input', () => { drawBikes(); list.scrollTop = 0; });
function choose(i: number) {
  picker.hidePopover();
  const { base, paint, name, cockpit } = MODELS[i]!;
  if (mode === 'load') { load({ base: { ...base }, cockpit: cockpit ?? DEFAULT_COCKPIT, paint, name }); return; }
  vs = i;
  if (view !== 'ride') view = '2d'; // the outline is on the drawing; in a ride the second bike is the ghost
  geoView = 'table';
  $('#app').classList.remove('folded');
  $('#fold').setAttribute('aria-expanded', 'true');
  setTab('geo');
}
list.addEventListener('click', (e) => { const id = (e.target as Element).closest<HTMLElement>('button')?.dataset.id; if (id) choose(Number(id)); });
$('#uncompare').addEventListener('click', () => { picker.hidePopover(); vs = undefined; setTab(tab); });
picker.addEventListener('keydown', (e) => {
  const on = document.activeElement as HTMLElement, field = on === find || on === tall;
  if (e.key === 'Enter' && field && hits[0]) { e.preventDefault(); list.querySelector<HTMLButtonElement>('.pick')!.click(); return; }
  const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
  if (step && on !== tall) { // up and down go through the bikes, left and right through the sizes of one
    e.preventDefault();
    const rows = [...list.querySelectorAll<HTMLElement>('.bike')], to = rows[rows.indexOf(on.closest<HTMLElement>('.bike')!) + step];
    (to ? to.querySelector<HTMLElement>('button:enabled')! : step < 0 ? find : on).focus();
  }
  const side = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
  if (side && !field) {
    const all = [...(on.closest('.bike')?.querySelectorAll<HTMLElement>('button:enabled') ?? [])];
    all[all.indexOf(on) + side]?.focus();
  }
});
paints.addEventListener('beforetoggle', () => { const r = $('#paint').getBoundingClientRect(); paints.style.top = `${r.bottom + 8}px`; paints.style.left = `${Math.max(8, Math.min(r.left, innerWidth - 222))}px`; }); // under its button

const tabs = $('#tabs');
function setTab(id: string, focus = false) {
  tab = id;
  for (const b of tabs.children as Iterable<Element> as Iterable<HTMLElement>) { const on = b.dataset.tab === id; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; if (on && focus) b.focus(); }
  active = null;
  buildPanel();
  panel.scrollTop = 0;
  update();
}
tabs.classList.add('seg');
tabs.innerHTML = TABS.map(([id, label]) => `<button type="button" role="tab" data-tab="${id}" aria-controls="panel">${label}</button>`).join('');
tabs.addEventListener('click', (e) => { const id = (e.target as HTMLElement).dataset.tab; if (id) setTab(id); });
tabs.addEventListener('keydown', (e) => {
  const to = TABS[TABS.findIndex(([id]) => id === tab) + (e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : NaN)];
  if (to) { e.preventDefault(); setTab(to[0], true); }
});

setTab('geo');
addEventListener('hashchange', () => location.reload()); // a link pasted into this tab

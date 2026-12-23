import './style.css';
import { ANGLE_KEYS, BASE_KEYS, DERIVED_KEYS, MODELS, RIM_SIZES, field, modelIndex, type Base, type FieldKey } from './geometry';
import { conflicts, riderFrom } from './fit';
import { helpHtml } from './help';
import { BAR_LIMITS, BAR_PRESETS, BAR_STYLES, COCKPIT_LIMITS, DEFAULT_COCKPIT, buildModel, type BarDims, type BarStyle, type Cockpit, type Part } from './model3d';
import { ARCHETYPES, metrics, nearest, scalePos, toeClearance, type Archetype, type Metric } from './character';
import { highlight, render } from './render';
import { randomBike } from './random';
import { solve, type SolveError } from './solver';
import { decode, encode } from './url';

const LABELS: Record<FieldKey, string> = {
  stack: 'Stack (mm)',
  reach: 'Reach (mm)',
  headAngle: 'Head Tube Angle (°)',
  seatAngle: 'Seat Tube Angle, eff. (°)',
  headTube: 'Head Tube Length (mm)',
  chainstay: 'Chainstay Length (mm)',
  bbDrop: 'BB Drop (mm)',
  forkOffset: 'Fork Offset (mm)',
  lowerStack: 'Lower Headset Stack (mm)',
  seatTube: 'Seat Tube Length (mm)',
  topTubeDrop: 'Top Tube Joint Drop (mm)',
  rimFront: 'Front Rim BSD (mm)',
  rimRear: 'Rear Rim BSD (mm)',
  tireFront: 'Front Tire Width (mm)',
  tireRear: 'Rear Tire Width (mm)',
  forkLength: 'Fork Length, A-C (mm)',
  trail: 'Trail (mm)',
  wheelbase: 'Wheelbase (mm)',
  totalLength: 'Bike Length (mm)',
  frontCenter: 'Front Center (mm)',
  bbHeight: 'BB Height (mm)',
  chainstayAngle: 'Chainstay Angle (°)',
  topTubeAngle: 'Top Tube Angle (°)',
  standover: 'Standover (mm)',
  effectiveTopTube: 'Top Tube, eff. (mm)',
};

const ERRORS: Record<SolveError | 'nan', string> = {
  overconstrained: 'Слишком много замков — нечем подстроиться',
  unreachable: 'Недостижимо при текущих замках',
  invalid: 'Получается невозможная геометрия',
  nan: 'Введите число',
};

const state = decode(location.hash);
const form = document.querySelector<HTMLFormElement>('#fields')!;
const svg = document.querySelector<SVGSVGElement>('#drawing')!;
const scene3d = document.querySelector<HTMLElement>('#scene3d')!;
const rows = new Map<FieldKey, { input: HTMLInputElement | HTMLSelectElement; lock: HTMLInputElement; error: HTMLElement; row: HTMLElement; tip: HTMLElement }>();

let scene: { update(parts: Part[]): void; dispose(): void } | undefined;
let loading: Promise<void> | undefined;
const model = () => buildModel(state.base, state.rider, state.cockpit ?? DEFAULT_COCKPIT);
let issues = new Map<FieldKey, string>();
const RIM_KEYS = new Set<FieldKey>(['rimFront', 'rimRear']);

function group(title: string, keys: readonly FieldKey[]) {
  const fs = document.createElement('fieldset');
  fs.innerHTML = `<legend>${title}</legend>`;
  for (const key of keys) {
    const row = document.createElement('div');
    row.className = 'row';
    const control = RIM_KEYS.has(key)
      ? `<select id="f-${key}" aria-describedby="tip-${key}">${RIM_SIZES.map((r) => `<option value="${r.bsd}">${r.label} (${r.bsd})</option>`).join('')}</select>`
      : `<input id="f-${key}" type="number" step="${ANGLE_KEYS.has(key) ? 0.1 : 1}" aria-describedby="tip-${key}">`;
    row.innerHTML = `<label for="f-${key}">${LABELS[key]}</label>
      ${control}
      <input type="checkbox" class="lock" title="Lock" aria-label="Lock: ${LABELS[key]}">
      <p class="error" role="alert"></p>
      <div class="tip" role="tooltip" id="tip-${key}">${helpHtml(key)}</div>`;
    const tip = row.querySelector<HTMLElement>('.tip')!;
    const flip = () => { // measure while shown; open above when there is no room below
      tip.classList.add('measuring');
      tip.classList.toggle('up', row.getBoundingClientRect().bottom + tip.offsetHeight > innerHeight);
      tip.classList.remove('measuring');
    };
    row.querySelector('label')!.addEventListener('mouseenter', flip);
    row.addEventListener('focusin', flip);
    const input = row.querySelector<HTMLInputElement | HTMLSelectElement>('#f-' + key)!;
    const lock = row.querySelector<HTMLInputElement>('.lock')!;
    const error = row.querySelector<HTMLElement>('.error')!;
    rows.set(key, { input, lock, error, row, tip });
    input.addEventListener('change', () => edit(key, input instanceof HTMLSelectElement ? Number(input.value) : input.valueAsNumber));
    lock.addEventListener('change', () => {
      if (lock.checked) state.locks.add(key);
      else state.locks.delete(key);
      for (const r of rows.values()) r.error.textContent = '';
      update();
    });
    row.addEventListener('mouseenter', () => showHighlight((hovered = key)));
    row.addEventListener('mouseleave', () => showHighlight((hovered = null)));
    row.addEventListener('focusin', () => showHighlight((focused = key)));
    row.addEventListener('focusout', () => showHighlight((focused = null)));
    fs.append(row);
  }
  form.append(fs);
}

// The segment a field measures lights up on the drawing while its row (or a character scale) is hovered or focused.
let hovered: FieldKey | null = null;
let focused: FieldKey | null = null;
const showHighlight = (_?: unknown) => highlight(svg, state.base, hovered ?? focused);

const character = document.querySelector<HTMLElement>('#character')!;
const fmt0 = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 0 });
function scale(m: Metric, near: Archetype): string {
  const dots = ARCHETYPES.map((a) => {
    const x = scalePos(m, a.v[m.key]);
    const side = x < 0.3 ? ' l' : x > 0.7 ? ' r' : ''; // keep the name inside the panel near the ends
    return `<i class="arch${a === near ? ' near' : ''}${side}" data-name="${a.name}" style="left:${x * 100}%"></i>`;
  }).join('');
  return `<div class="scale" data-field="${m.field}"><div class="head">${m.title} <span>${m.shown}</span></div>
    <div class="track">${dots}<i class="mark" style="left:${scalePos(m, m.value) * 100}%"></i></div>
    <div class="ends"><span>${m.left}</span><span>${m.right}</span></div><p class="why">${m.why}</p></div>`;
}
// Radar: one axis per metric, centre = left end of its scale; dashed polygon = nearest archetype.
function radar(ms: Metric[], near: Archetype): string {
  const R = 120, c = 170;
  const at = (i: number, r: number) => { const a = -Math.PI / 2 + (i * 2 * Math.PI) / ms.length; return [c + r * Math.cos(a), c + r * Math.sin(a)]; };
  const poly = (vals: number[], cls: string) => `<polygon class="${cls}" points="${vals.map((v, i) => at(i, 12 + v * (R - 12)).map((n) => n.toFixed(1)).join(',')).join(' ')}"/>`;
  const web = [0.25, 0.5, 0.75, 1].map((r) => poly(ms.map(() => r), 'web')).join('');
  const labels = ms.map((m, i) => { const [x, y] = at(i, R + 18); return `<text data-field="${m.field}" x="${x!.toFixed(1)}" y="${(y! + 4).toFixed(1)}" text-anchor="middle">${m.title}</text>`; }).join('');
  return `<svg class="radar" viewBox="-40 0 420 340" role="img" aria-label="Ride character radar">${web}${poly(ms.map((m) => scalePos(m, near.v[m.key])), 'ref')}${poly(ms.map((m) => scalePos(m, m.value)), 'me')}${labels}</svg>
    <p class="why">Заливка — этот байк, пунктир — ${near.name}. Центр — левый край шкалы, край — правый.</p>`;
}
let charView: 'scales' | 'radar' = 'scales';
let charOpen = true;
function drawCharacter() {
  character.classList.toggle('closed', !charOpen);
  const title = `<h2><button type="button" class="char-toggle" aria-expanded="${charOpen}">Ride character</button></h2>`;
  if (!charOpen) return void (character.innerHTML = title);
  const ms = metrics(state.base);
  const [n1, n2] = nearest(ms);
  const toe = toeClearance(state.base);
  const tab = (v: typeof charView, label: string) => `<button type="button" role="tab" data-view="${v}" aria-selected="${charView === v}">${label}</button>`;
  character.innerHTML = `<div class="char-head">${title}<div class="view-tabs" role="tablist" aria-label="Character view">${tab('scales', 'Scales')}${tab('radar', 'Radar')}</div></div>
    <p class="tags">Похоже на: <b>${n1!.name}</b><b>${n2!.name}</b></p>
    <p class="why${toe < 0 ? ' warnline' : ''}">${toe < 0 ? `Носок может задеть переднее колесо в повороте (≈${fmt0(-toe)} мм)` : `Запас от носка до переднего колеса ≈${fmt0(toe)} мм`}</p>
    ${charView === 'radar' ? radar(ms, n1!) : ms.map((m) => scale(m, n1!)).join('')}`;
}
character.addEventListener('click', (e) => {
  if ((e.target as Element).closest('.char-toggle')) {
    charOpen = !charOpen;
    drawCharacter();
    return character.querySelector<HTMLElement>('.char-toggle')!.focus();
  }
  const v = (e.target as Element).closest<HTMLElement>('[data-view]')?.dataset.view as typeof charView | undefined;
  if (!v || v === charView) return;
  charView = v;
  drawCharacter();
  character.querySelector<HTMLElement>(`[data-view="${v}"]`)!.focus();
});
character.addEventListener('mouseover', (e) => {
  const k = ((e.target as Element).closest<HTMLElement>('[data-field]')?.dataset.field ?? null) as FieldKey | null;
  if (k !== hovered) showHighlight((hovered = k));
});
character.addEventListener('mouseleave', () => showHighlight((hovered = null)));

function edit(key: FieldKey, value: number) {
  const result = Number.isFinite(value) ? solve(state.base, { key, value }, state.locks) : ({ ok: false, error: 'nan' } as const);
  for (const r of rows.values()) r.error.textContent = '';
  if (result.ok) state.base = result.base;
  else rows.get(key)!.error.textContent = ERRORS[result.error];
  update(); // also reverts the input on error
}

function update() {
  issues = state.rider ? conflicts(state.base, state.rider) : new Map();
  modelSelect.value = String(modelIndex(state.base));
  hideSvgTip(); // render() below drops the hovered/focused label without pointerout/focusout
  for (const [key, r] of rows) {
    r.input.value = String(+field(state.base, key).toFixed(1)); // select: rim is always a listed value
    r.input.disabled = state.locks.has(key);
    r.lock.checked = state.locks.has(key);
    r.row.classList.toggle('warn', issues.has(key));
    r.tip.innerHTML = helpHtml(key, state.rider, issues.get(key));
  }
  render(svg, state.base, new Set(issues.keys()));
  showHighlight();
  drawCharacter();
  if (state.view === '3d') scene?.update(model());
  history.replaceState(null, '', encode(state));
}

const modelFs = document.createElement('fieldset');
modelFs.className = 'rider';
modelFs.innerHTML = `<legend>Model</legend>
  <div class="row model"><select aria-label="Model"><option value="-1" disabled hidden>Своя геометрия</option>${MODELS.map((m, i) => `<option value="${i}">${m.name}</option>`).join('')}</select></div>
  <div class="row"><label for="m-color">Frame Color</label><input id="m-color" type="color"></div>
  <button type="button" class="random">Случайный велосипед</button>`;
form.append(modelFs);
const modelSelect = modelFs.querySelector('select')!;
const replaceBike = (base: Base) => {
  history.pushState(null, '', location.hash); // browser Back restores the bike and locks this replaces
  state.base = { ...base };
  state.locks.clear();
  for (const r of rows.values()) r.error.textContent = '';
  update();
};
modelSelect.addEventListener('change', () => replaceBike(MODELS[Number(modelSelect.value)]!.base));

const colorInput = modelFs.querySelector<HTMLInputElement>('#m-color')!;
const root = document.documentElement;
const showColor = () => { // the drawing and the 3D view both follow --frame
  if (state.color) root.style.setProperty('--frame', state.color);
  colorInput.value = getComputedStyle(root).getPropertyValue('--frame').trim();
};
showColor();
colorInput.addEventListener('input', () => root.style.setProperty('--frame', colorInput.value)); // live while dragging in the picker
colorInput.addEventListener('change', () => {
  state.color = colorInput.value;
  showColor();
  history.replaceState(null, '', encode(state));
});
modelFs.querySelector('.random')!.addEventListener('click', () => {
  const bike = randomBike(state.rider);
  state.cockpit = bike.cockpit;
  state.color = bike.color;
  showCockpit(bike.cockpit);
  showColor();
  replaceBike(bike.base);
});

const riderFs = document.createElement('fieldset');
riderFs.className = 'rider';
riderFs.innerHTML = `<legend>Rider</legend>
  <div class="row"><label for="r-height">Height (cm)</label><input id="r-height" type="number" step="1" min="100" max="230" placeholder="—"><p class="error" role="alert"></p></div>
  <div class="row"><label for="r-inseam">Inseam (cm)</label><input id="r-inseam" type="number" step="0.5" min="40" max="120" placeholder="оценка"><p class="error" role="alert"></p></div>`;
form.append(riderFs);
const heightInput = riderFs.querySelector<HTMLInputElement>('#r-height')!;
const inseamInput = riderFs.querySelector<HTMLInputElement>('#r-inseam')!;
heightInput.value = state.rider ? String(state.rider.height) : '';
inseamInput.value = state.rider?.inseam !== undefined ? String(state.rider.inseam) : '';
for (const el of [heightInput, inseamInput]) el.addEventListener('change', () => {
  const say = (input: HTMLInputElement, msg: string) => (input.closest('.row')!.querySelector('.error')!.textContent = msg);
  const bad = (input: HTMLInputElement) => input.validity.badInput || input.validity.rangeUnderflow || input.validity.rangeOverflow;
  say(heightInput, bad(heightInput) ? 'Рост — от 100 до 230 см' : !heightInput.value && inseamInput.value ? 'Укажите рост — без него длина ног не учитывается' : '');
  say(inseamInput, bad(inseamInput) ? 'Длина ног — от 40 до 120 см' : '');
  state.rider = riderFrom(heightInput.valueAsNumber, inseamInput.valueAsNumber);
  update();
});

const BAR_LABELS: Record<BarStyle, string> = { road: 'Road drop', gravel: 'Gravel drop', flat: 'Flat', riser: 'MTB riser', moloko: 'Surly Moloko' };
const DIM_LABELS: Record<keyof BarDims, string> = { width: 'Bar Width (mm)', reach: 'Bar Reach (mm)', drop: 'Bar Drop (mm)', flare: 'Flare (°)', rise: 'Rise (mm)', backsweep: 'Backsweep (°)', upsweep: 'Upsweep (°)' };
const cockpitFs = document.createElement('fieldset');
cockpitFs.className = 'rider';
const num = (id: string, label: string, [min, max]: readonly number[], step: number) =>
  `<div class="row"><label for="${id}">${label}</label><input id="${id}" type="number" min="${min}" max="${max}" step="${step}"></div>`;
cockpitFs.innerHTML = `<legend>Cockpit (3D)</legend>
  <div class="row"><label for="c-bar">Handlebar</label><select id="c-bar">${BAR_STYLES.map((b) => `<option value="${b}">${BAR_LABELS[b]}</option>`).join('')}</select></div>
  <div id="c-dims"></div>
  ${num('c-spacers', 'Spacers (mm)', COCKPIT_LIMITS.spacers, 5)}${num('c-stem', 'Stem Length (mm)', COCKPIT_LIMITS.stemLength, 10)}${num('c-angle', 'Stem Angle (°)', COCKPIT_LIMITS.stemAngle, 1)}`;
const cInputs = {
  bar: cockpitFs.querySelector<HTMLSelectElement>('#c-bar')!,
  spacers: cockpitFs.querySelector<HTMLInputElement>('#c-spacers')!,
  stemLength: cockpitFs.querySelector<HTMLInputElement>('#c-stem')!,
  stemAngle: cockpitFs.querySelector<HTMLInputElement>('#c-angle')!,
};
const dimsBox = cockpitFs.querySelector<HTMLElement>('#c-dims')!;
const dimInputs = new Map<keyof BarDims, HTMLInputElement>();
const dimKeys = (bar: BarStyle) => Object.keys(BAR_LIMITS[bar]) as (keyof BarDims)[];
let dimsBar: BarStyle | undefined;
const showDims = (bar: BarStyle, dims: BarDims) => { // only the fields the style has
  // Rebuild only on a style change: recreating the inputs would drop focus (arrow keys stop after one step).
  if (bar === dimsBar) return void dimInputs.forEach((el, k) => (el.value = String(dims[k])));
  dimsBar = bar;
  dimsBox.innerHTML = dimKeys(bar).map((k) => num(`c-${k}`, DIM_LABELS[k], BAR_LIMITS[bar][k]!, 1)).join('');
  dimInputs.clear();
  for (const k of dimKeys(bar)) {
    const el = dimsBox.querySelector<HTMLInputElement>(`#c-${k}`)!;
    el.value = String(dims[k]);
    el.addEventListener('change', () => commitCockpit());
    dimInputs.set(k, el);
  }
};
const showCockpit = (c: Cockpit) => {
  cInputs.bar.value = c.bar;
  cInputs.spacers.value = String(c.spacers);
  cInputs.stemLength.value = String(c.stemLength);
  cInputs.stemAngle.value = String(c.stemAngle);
  showDims(c.bar, c.dims);
};
const clampTo = ([lo, hi]: readonly number[], v: number, fallback: number) => (Number.isFinite(v) ? Math.min(hi!, Math.max(lo!, Math.round(v))) : fallback);
function commitCockpit(styleChanged = false) {
  const bar = cInputs.bar.value as BarStyle;
  const dims = { ...BAR_PRESETS[bar] };
  if (!styleChanged) for (const k of dimKeys(bar)) dims[k] = clampTo(BAR_LIMITS[bar][k]!, dimInputs.get(k)!.valueAsNumber, dims[k]);
  const c: Cockpit = {
    bar, dims,
    spacers: Math.round(clampTo(COCKPIT_LIMITS.spacers, cInputs.spacers.valueAsNumber, DEFAULT_COCKPIT.spacers) / 5) * 5,
    stemLength: clampTo(COCKPIT_LIMITS.stemLength, cInputs.stemLength.valueAsNumber, DEFAULT_COCKPIT.stemLength),
    stemAngle: clampTo(COCKPIT_LIMITS.stemAngle, cInputs.stemAngle.valueAsNumber, DEFAULT_COCKPIT.stemAngle),
  };
  showCockpit(c);
  state.cockpit = JSON.stringify(c) !== JSON.stringify(DEFAULT_COCKPIT) ? c : undefined;
  history.replaceState(null, '', encode(state));
  if (state.view === '3d') scene?.update(model());
}
showCockpit(state.cockpit ?? DEFAULT_COCKPIT);
cInputs.bar.addEventListener('change', () => commitCockpit(true));
for (const el of [cInputs.spacers, cInputs.stemLength, cInputs.stemAngle]) el.addEventListener('change', () => commitCockpit());
group('Frame', BASE_KEYS);
group('Calculated', DERIVED_KEYS);
form.append(cockpitFs); // last: it only affects the 3D view
form.addEventListener('submit', (e) => e.preventDefault());
window.addEventListener('hashchange', () => location.reload());

// One floating tooltip shared by the drawing's dimension labels.
const svgTip = document.createElement('div');
svgTip.id = 'svg-tip';
svgTip.className = 'tip floating';
svgTip.setAttribute('role', 'tooltip');
document.body.append(svgTip);
let tipTarget: SVGElement | null = null;
function hideSvgTip() {
  tipTarget?.removeAttribute('aria-describedby');
  tipTarget = null;
  svgTip.classList.remove('shown');
}
const labelOf = (e: Event) => (e.target as Element).closest<SVGElement>('[data-key]');
const showSvgTip = (e: Event) => {
  const el = labelOf(e);
  if (!el) return;
  tipTarget?.removeAttribute('aria-describedby');
  tipTarget = el;
  svgTip.innerHTML = helpHtml(el.dataset.key as FieldKey, state.rider, issues.get(el.dataset.key as FieldKey));
  el.setAttribute('aria-describedby', 'svg-tip');
  placeSvgTip(el);
};
const placeSvgTip = (el: SVGElement) => {
  svgTip.classList.add('shown'); // shown first so offsetWidth/Height are real
  const r = el.getBoundingClientRect();
  const below = r.bottom + 8;
  svgTip.style.top = `${below + svgTip.offsetHeight > innerHeight ? Math.max(8, r.top - 8 - svgTip.offsetHeight) : below}px`;
  svgTip.style.left = `${Math.max(8, Math.min(r.left, innerWidth - svgTip.offsetWidth - 8))}px`;
};
svg.addEventListener('pointerover', showSvgTip);
svg.addEventListener('focusin', showSvgTip);
svg.addEventListener('pointerout', (e) => labelOf(e) && hideSvgTip());
svg.addEventListener('focusout', (e) => labelOf(e) && hideSvgTip());
// Tabbing to an off-screen label scrolls it into view after focusin: follow it instead of hiding.
addEventListener('scroll', () => (tipTarget && tipTarget === document.activeElement ? placeSvgTip(tipTarget) : hideSvgTip()), { passive: true });
update(); // after the tooltip is set up: update() hides it

// three.js is loaded on first use of the 3D view; the container must be visible before mount() (it sizes the camera).
async function show3d() {
  if (!scene) {
    loading ??= (async () => {
      scene3d.textContent = 'Загрузка 3D…';
      try {
        const { mount } = await import('./scene3d');
        if (state.view !== '3d') return; // switched back while loading
        scene3d.textContent = '';
        scene = mount(scene3d);
      } catch {
        scene3d.textContent = 'Не удалось загрузить 3D';
      } finally {
        loading = undefined;
      }
    })();
    await loading;
  }
  if (state.view === '3d') scene?.update(model());
}

function setView(v: '2d' | '3d') {
  state.view = v === '3d' ? '3d' : undefined;
  svg.toggleAttribute('hidden', v === '3d');
  scene3d.hidden = v !== '3d';
  for (const id of ['2d', '3d']) {
    const tab = document.querySelector<HTMLElement>(`#tab-${id}`)!;
    tab.setAttribute('aria-selected', String(id === v));
    tab.tabIndex = id === v ? 0 : -1;
  }
  history.replaceState(null, '', encode(state));
  if (v === '3d') void show3d();
}
document.querySelector('#tab-2d')!.addEventListener('click', () => setView('2d'));
document.querySelector('#tab-3d')!.addEventListener('click', () => setView('3d'));
document.querySelector('.view-tabs')!.addEventListener('keydown', (e) => {
  const key = (e as KeyboardEvent).key;
  const to = key === 'ArrowLeft' || key === 'Home' ? '2d' : key === 'ArrowRight' || key === 'End' ? '3d' : null;
  if (!to) return;
  e.preventDefault();
  setView(to);
  document.querySelector<HTMLElement>(`#tab-${to}`)!.focus();
});
if (state.view === '3d') setView('3d');

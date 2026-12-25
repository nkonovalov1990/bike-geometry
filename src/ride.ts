// The ride: the current bike and a ghost on one course under the same commands. Loaded on first use.
import * as THREE from 'three';
import type { Rider } from './fit';
import { derived, points, type Base } from './geometry';
import { crankOut, type Cockpit } from './model3d';
import { cssColor, Geos, makeMats, tapeMat } from './scene3d';
import { revive, weld, type Job, type Piece } from './assemble';
import { unpack, type Sculpture } from './body';
import { camp } from './camp';
import { label, pick, slim, tallFor } from './crowd';
import { Figure } from './figure';
import { SUN, forest, frosty, photos, white, type Season } from './forest';
import { makeLens } from './lens';
import { limp, stiff, tumble, type Heap } from './fall';
import { COFFEE, FLOOR, LANES, PARK, SOLID, cruise, enter, fend, lap, meet, other, relief, remount, roam, stance, surface, type Crash, type Jump, type Other } from './park';
import { TASKS, tracker, type Best, type Result, type Spot } from './tasks';
import { body, joints, known, mounting, mug, plan, seated, settled, total, type Body, type Plan } from './stroll';
import figure from './textures/rider.bin?url';
import upright from './textures/upright.bin?url';
import { DROP, END, GATES, LINE, RAMP, TOP, braking, bump, climbLimit, flipTime, guide, height, middle, narrow, pose, press, spec, start, step, stopping, TRUNK, turnRadius, type Keys, type Spec, type State } from './physics';

const TOP_LIMIT = 60, DT = 1 / 120, TEST_SPEED = 40 / 3.6;
type Model = { name: string; base: Base; paint: string; cockpit?: Cockpit };

const touch = matchMedia('(pointer: coarse)').matches; // a phone: the ride fills the screen, see the end of style.css

const row = (title: string, id: string) => `<tr><th scope="row">${title}</th><td data-v="a-${id}"></td><td data-v="b-${id}"></td></tr>`;
const part = (title: string, rows: [string, string][]) => `<tr><th colspan="3" scope="rowgroup">${title}</th></tr>${rows.map(([t, id]) => row(t, id)).join('')}`;
const TASK_LIST = TASKS.map((t) => `<li><button type="button" value="${t.id}" title="Встать на старт"><i></i><span>${t.name}<small>${t.hint}</small></span><b data-v="t-${t.id}"></b></button></li>`).join('');
const PARK_PANEL = `<div class="ride-park" hidden><div class="ride-tasks"><h2>Задания<b data-v="tasks"></b></h2><ul>${TASK_LIST}</ul></div><table><thead><tr><td></td><th scope="col">Последний</th><th scope="col">Лучший</th></tr></thead>
    <tbody><tr><th colspan="3" scope="rowgroup">Прыжок</th></tr>${row('Трюк', 'trick')}${row('Очки', 'points')}${row('Длина', 'far')}${row('В воздухе', 'time')}${row('Высота', 'high')}</tbody></table>
  <div class="ride-notes"><h2>Сейчас катаются</h2><ul class="ride-guests"></ul></div>
  <div class="ride-notes"><h2>Управление</h2><p>${touch ? 'Ведите левым пальцем вбок: чем дальше, тем круче поворот. Отпустите руль перед рампой, и райдер сам выедет на её середину. «Заново» — обратно к воротам.' : 'Вверх — крутить, вниз — тормоз, влево и вправо — поворот. Отпустите стрелки перед рампой, и райдер сам выедет на её середину. R — обратно к воротам.'}</p></div>
  <div class="ride-notes"><h2>Где что</h2><p>За воротами — трамплины по кругу, за ними холм с линиями вниз. Слева карьер: трамплины через ручей, мостик и брод. Справа бетонный скейт-парк с чашей. За холмом слева лесная тропа с корнями и мостками, справа памп-трек: по волнам и виражам он везёт сам, без педалей.</p><p>Костёр с кофе — между трамплинами, в центре лагеря. ${touch ? 'Притормозите рядом и нажмите «Сесть у костра»' : 'Притормозите рядом и нажмите Enter'}: райдер слезет с велосипеда, сядет на стул и возьмёт кружку. ${touch ? 'Руль поворачивает камеру, «Газ» — обратно на велосипед' : 'Стрелки влево и вправо поворачивают камеру, вверх — обратно на велосипед'}.</p></div>
  <div class="ride-notes"><h2>Трюки в полёте</h2><p>${touch ? '«Тормоз» — сальто назад, «Газ» — сальто вперёд, руль вбок — оборот на 360°, «Без рук» — руки в стороны' : 'Вниз — сальто назад, вверх — сальто вперёд, влево и вправо — оборот на 360°, пробел — руки в стороны'}. Нажимайте уже в воздухе и держите почти весь оборот: отпустите, и райдер докрутит сам. Не докрутили или не вернули руки на руль — падение. Два трюка в одном прыжке стоят вдвое дороже.</p></div>
  <div class="ride-notes"><h2>Что это за числа</h2><p>Длина — от края рампы до касания, высота — от земли под велосипедом до середины между колёсами в верхней точке. Полёт считается по скорости и углу вылета, без сопротивления воздуха.</p></div></div>`;
const PANEL = `<div class="ride-boost ride-season"><span id="season-label">Сезон</span><div class="seg" role="group" aria-labelledby="season-label"><button type="button" value="spring" aria-pressed="false">Весна</button><button type="button" value="summer" aria-pressed="true">Лето</button><button type="button" value="autumn" aria-pressed="false">Осень</button><button type="button" value="winter" aria-pressed="false">Зима</button></div></div>
  <div class="ride-course"><div class="ride-boost"><span id="boost-label">Разница</span><div class="seg" role="group" aria-labelledby="boost-label"><button type="button" value="1" aria-pressed="false">Как есть</button><button type="button" value="1.8" aria-pressed="true">Усилена</button></div></div>
  <div class="ride-result" aria-live="polite" hidden></div>
  <table><thead><tr><td></td><th scope="col"><i></i><span data-v="a-name"></span></th><th scope="col"><i></i><button type="button" class="rival" popovertarget="picker" title="Выбрать призрака" data-v="b-name"></button></th></tr></thead>
    <tbody class="ride-now">${part('Сейчас', [['Скорость, км/ч', 'speed'], ['Вес на переднем', 'front']])}</tbody>
    <tbody>${part('Заезд', [['Змейка', 'slalom'], ['Перёд в воздухе', 'lifted'], ['Дуги на спуске', 'sweep'], ['Тормозной путь', 'stop']])}${part('Расчёт по геометрии', [['Перекладка', 'flip'], ['Разворот', 'radius'], ['Отрыв переда', 'climb'], ['Тормоз с 40 км/ч', 'brake']])}${part('Рама', [['Head angle', 'head'], ['Trail', 'trail'], ['Wheelbase', 'base'], ['Chainstay', 'stay']])}</tbody></table>
  <div class="ride-notes"><h2>Управление</h2><p>${touch ? 'Держите «Газ» и ведите левым пальцем вбок: чем дальше, тем круче поворот. Отпустите — райдер сам выровняется вдоль дороги.' : 'Стрелки: вверх — крутить, вниз — тормоз, влево и вправо — взять в сторону. Отпустите — райдер сам выровняется вдоль дороги. R — заново.'}</p></div>
  <div class="ride-notes"><h2>Что это за числа</h2><p>Перекладка — время из наклона 25° в одну сторону в 25° в другую на 20 км/ч. Наклон и руль считает модель Уиппла: она учитывает базу, вылет, угол рулевой, колёса и скорость. Это расчёт, а не замер. Разворот — самый тесный радиус. Тормозной путь — для сухой дороги с хорошим сцеплением, на рыхлом гравии он длиннее. Отрыв переда — крутизна, на которой переднее колесо начинает подниматься.</p><p>Призрак получает те же команды, что и вы. Усиление разницы меняет только то, как велосипед наклоняется и рулится.</p><p data-v="person"></p></div></div>${PARK_PANEL}`;

async function shape(url: string) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(r.statusText);
  return new Int16Array(await new Response(r.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}

/** `first`: your bike, the ghost and the rider it opens with. */
export async function mountRide(container: HTMLElement, panel: HTMLElement, first: [Model, Model, Rider?]) {
  // bikes are put together beside the page, on a few cores; the first ones before anything else
  type Wait = { done: (p: Piece) => void; fail: (e: unknown) => void };
  const benches = Array.from({ length: Math.min(3, Math.max(1, navigator.hardwareConcurrency - 2)) }, () => {
    const worker = new Worker(new URL('./assemble.worker.ts', import.meta.url), { type: 'module' }), waiting: Wait[] = [];
    worker.onmessage = (e: MessageEvent<Piece>) => waiting.shift()!.done(e.data);
    worker.onerror = (e) => { for (const w of waiting.splice(0)) w.fail(e); };
    return { worker, waiting };
  });
  const early = new Map<string, Promise<Piece>>();
  const job = (m: Model, person: Rider, kind: Job['kind']): Job => ({ base: m.base, person, cockpit: m.cockpit, paint: m.paint, kind });
  function order(m: Model, person: Rider, kind: Job['kind']) {
    const what = job(m, person, kind), id = JSON.stringify(what), ready = early.get(id);
    if (early.delete(id)) return ready!;
    const { worker, waiting } = benches.reduce((a, b) => (b.waiting.length < a.waiting.length ? b : a));
    const piece = new Promise<Piece>((done, fail) => { waiting.push({ done, fail }); worker.postMessage(what); });
    piece.catch(() => {}); // reported where it is awaited
    return piece;
  }
  const CROWD = [0, 0, 0, 1, 1, 2, 2, 3, 4, 5], [mine, rival, person = { height: 178 }] = first;
  for (const [m, kind] of [[mine, 'own'], [rival, 'ghost']] as const) early.set(JSON.stringify(job(m, person, kind)), order(m, person, kind));
  const who = pick(CROWD.length, mine.name), guests = who.map((m) => order(m, { height: tallFor(m) }, 'guest'));
  const { photo, loaded } = photos(), files = Promise.all([shape(figure).then(unpack), loaded]);
  let standing: Sculpture['body'] | undefined; // the body on its feet, fetched when you already ride
  files.catch(() => {}); // reported where they are awaited
  // ---------- scene ----------
  container.innerHTML = `<div class="ride-view"><p>Загрузка поездки…</p><button type="button" class="btn ride-sit" hidden></button></div><div class="ride-foot"><p aria-live="polite" data-v="stage"></p><div><i></i></div><button type="button" class="btn" data-go="park" disabled>В байк-парк</button><button type="button" class="btn" data-go="again">Заново</button><button type="button" class="btn" data-go="more" aria-controls="inspector" aria-expanded="false">Таблица</button></div>
      <div class="ride-touch"><div class="ride-pad"><span><i>Руль</i></span></div>${([['trick', 'Без рук'], ['down', 'Тормоз'], ['up', 'Газ']] as const).map(([k, t]) => `<button type="button" data-k="${k}">${t}</button>`).join('')}</div>`;
  panel.innerHTML = PANEL;
  const view = container.querySelector<HTMLElement>('.ride-view')!, again = container.querySelector<HTMLElement>('[data-go="again"]')!, hop = container.querySelector<HTMLButtonElement>('[data-go="park"]')!, bar = container.querySelector<HTMLElement>('.ride-foot i')!;
  const sit = container.querySelector<HTMLButtonElement>('.ride-sit')!, more = container.querySelector<HTMLElement>('[data-go="more"]')!, now = panel.querySelector<HTMLElement>('.ride-now')!, result = panel.querySelector<HTMLElement>('.ride-result')!;
  const cells = new Map([...container.querySelectorAll<HTMLElement>('[data-v]'), ...panel.querySelectorAll<HTMLElement>('[data-v]')].map((e) => [e.dataset.v!, e]));
  const renderer = new THREE.WebGLRenderer({ antialias: false }); // the lens smooths edges itself
  renderer.debug.checkShaderErrors = import.meta.env.DEV; // the check waits for every shader in turn
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  view.append(renderer.domElement);
  const scene = new THREE.Scene();
  const light = new THREE.PMREMGenerator(renderer);
  const camera = new THREE.PerspectiveCamera(48, 1, 0.1, 200);
  const sun = new THREE.DirectionalLight(0xffffff, 1.9);
  sun.castShadow = true;
  // the shadow map is a long strip of the course: 10 m behind the bike, 42 m ahead
  const AHEAD = 26, ASIDE = 13, WIDE = 2816, TEXEL = (2 * AHEAD) / WIDE, AROUND = 30; // in the park a square around the bike
  sun.shadow.mapSize.set(WIDE, Math.round((2 * ASIDE) / TEXEL));
  sun.shadow.camera.up.set(0, 0, 1);
  Object.assign(sun.shadow.camera, { left: -AHEAD, right: AHEAD, top: ASIDE, bottom: -ASIDE, near: 1, far: 110 });
  sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);
  const along = new THREE.Vector3().crossVectors(sun.shadow.camera.up, SUN).normalize(), across = new THREE.Vector3().crossVectors(SUN, along);

  const turn = (ms = 0) => new Promise((r) => setTimeout(r, ms)); // lets the page answer between the long steps
  await turn();
  const world = forest(scene, photo);
  await turn();
  const lens = makeLens(renderer, scene, camera, sun), base = camp(scene, world);
  const trunks = world.plants.filter((p) => (p.kind === 'pine' || p.kind === 'spruce') && Math.abs(p.z) < 6.2);
  const stopLine = new THREE.MeshStandardMaterial({ roughness: 0.8 });
  world.strip(-3.8, 3.8, 0.01, stopLine, [1, 1], LINE - 0.3, LINE + 0.3);

  // gates: marks on two trunks in the wood, two cones on the road; they take the colour of the result once the bike is past
  const cone = new THREE.ConeGeometry(0.16, 0.5, 24).translate(0, 0.25, 0), mark = new THREE.CylinderGeometry(0.262, 0.266, 0.3, 24, 1, true).translate(0, 1.35, 0);
  const gateMats = GATES.map(({ x, z, half, fast }) => {
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.6 });
    if (!fast) mat.onBeforeCompile = world.clear;
    for (const s of [-1, 1]) {
      const m = new THREE.Mesh(fast ? cone : mark, mat);
      m.position.set(x, height(x), z + s * (fast ? half : half + TRUNK));
      m.castShadow = true;
      scene.add(m);
    }
    return mat;
  });

  let season: Season = 'summer';
  function theme() {
    const dark = matchMedia('(prefers-color-scheme: dark)').matches;
    world.air(dark, season);
    const winter = season === 'winter';
    base.lamps(dark);
    stopLine.color.set(cssColor('--hot', '#e8430a'));
    sun.color.set(dark ? '#a9c4ea' : { spring: '#fff0d2', summer: '#ffe3b8', autumn: '#ffcf94', winter: '#fff0dc' }[season]);
    sun.intensity = winter ? (dark ? 1.5 : 2.6) : dark ? 2.6 : season === 'autumn' ? 5 : 5.5; // clouds, and the snow throws light back
    lens.beam.copy(sun.color).multiplyScalar(dark ? 0.016 : 0.013);
    scene.environment?.dispose();
    scene.environment = light.fromScene(world.around).texture;
    scene.environmentIntensity = winter ? (dark ? 5 : 1.15) : dark ? 11 : 1.9;
    if (me) gates();
  }

  // ---------- bikes ----------
  // cloth: knitted loops 2 mm apart and the soft light of fibres at the edges; skin glows red there instead
  const loops = document.createElement('canvas'), pen = loops.getContext('2d')!;
  loops.width = loops.height = 256;
  pen.fillStyle = '#555'; pen.fillRect(0, 0, 256, 256);
  pen.strokeStyle = '#fff'; pen.lineWidth = 4;
  for (let y = 0; y < 256; y += 16) for (let x = 0; x < 256; x += 16) { pen.beginPath(); pen.moveTo(x + 2, y); pen.lineTo(x + 8, y + 12); pen.lineTo(x + 14, y); pen.stroke(); }
  const weave = new THREE.CanvasTexture(loops);
  weave.wrapS = weave.wrapT = THREE.RepeatWrapping;
  weave.anisotropy = 8;
  const knit = { bumpMap: weave, bumpScale: 1.5, sheen: 0.5, sheenRoughness: 0.6, sheenColor: 0xffffff };

  const smooth = { bumpMap: weave, bumpScale: 0, sheen: 1e-4 }; // skin and shoes: nothing to see, but one shader for the whole rider

  const coat = frosty(new THREE.MeshStandardMaterial({ map: white, vertexColors: true, roughness: 0.5, metalness: 0.15, side: THREE.DoubleSide, shadowSide: THREE.BackSide }), 0); // the same shader as the camp
  /** The site's 3D model, regrouped so that wheels, cranks and bar can move. */
  class Ride {
    root = new THREE.Group();
    private tilt = new THREE.Group();
    private roll = new THREE.Group();
    private turn: THREE.Object3D[];
    private crank: THREE.Object3D;
    private pedals: THREE.Object3D[] = [];
    private front: THREE.Object3D[] = [];
    private rear: THREE.Object3D[] = [];
    private axis: THREE.Vector3;
    private geos = new Geos();
    private mats = makeMats();
    private cloth: THREE.Material[] = [];
    private textures: THREE.Texture[] = [];
    private rFront: number;
    private rRear: number;
    spec: Spec;
    state: State = start();
    passed: (boolean | undefined)[] = [];
    lifted = 0;
    brake?: { x: number; v: number }; // where the braking test began
    stop?: number; // metres to a standstill
    free = false; // in the park
    private figure: Figure;
    private inner: THREE.Group;
    private leg?: THREE.Mesh; // holds the bike while nobody is on it
    /** The rider walks or sits on their own. */
    afoot = false;
    private loose = new THREE.Group(); // carries the rider who has come off, millimetres
    /** The fall: bike and rider on their own. */
    wreck?: { bike: Heap; body: Heap; rest: THREE.Vector3[]; time: number };
    private accent: THREE.MeshStandardMaterial; // trim in the frame's colour
    private name?: THREE.Sprite;
    /** `guest`: one of the others in the park, a light model with its bike's name above. */
    constructor(public model: Model, piece: Piece, ghost: boolean, guest?: { height: number; jersey: string }) {
      const base: Base = model.base, p = points(base), a = (base.headAngle * Math.PI) / 180;
      const person: Rider = guest ? { height: guest.height } : rider;
      this.spec = guest ? { ...me.spec, L: derived(base).wheelbase / 1000 } : spec(base, boost, person, model.cockpit); // guests are led along their lane and need no balance
      this.rFront = p.frontRadius / 1000;
      this.rRear = p.rearRadius / 1000;
      this.axis = new THREE.Vector3(-Math.cos(a), Math.sin(a), 0);
      const { mats } = this;
      mats.frame.color.set(ghost ? cssColor('--hot', '#e8430a') : model.paint);
      mats.metal.color.set(0x7b7f86);
      if (ghost) for (const m of Object.values(mats) as THREE.MeshStandardMaterial[]) {
        if (m !== mats.frame) m.color?.set(cssColor('--hot', '#e8430a'));
        Object.assign(m, { transparent: true, opacity: 0.42, metalness: 0 });
      }
      const only = ghost ? mats.frame : guest ? coat : undefined, bike = revive(piece, this.geos, (name) => {
        if (name === 'only') return only!;
        if (typeof name === 'string') return mats[name as keyof typeof mats];
        const tape = tapeMat(name);
        this.cloth.push(tape);
        this.textures.push(tape.bumpMap!);
        return tape;
      });
      this.turn = bike.getObjectsByProperty('name', 'turn'); // the bar and, on a long cargo bike, the fork
      this.crank = bike.getObjectByName('crank')!;
      const all = (name: string) => bike.getObjectsByProperty('name', name);
      this.pedals = all('pedal'); this.front = all('front'); this.rear = all('rear');
      if (ghost) for (const m of this.cloth) Object.assign(m, { transparent: true, opacity: 0.42 }); // bar tape
      const tone = (name: string, roughness = 0.85, more: THREE.MeshPhysicalMaterialParameters = {}) => {
        const m = ghost || guest ? new THREE.MeshStandardMaterial({ roughness }) : new THREE.MeshPhysicalMaterial({ roughness, ...smooth, ...more });
        m.color.set(guest && name === '--jersey' ? guest.jersey : cssColor(ghost ? '--hot' : name, '#888'));
        if (ghost) Object.assign(m, { transparent: true, opacity: 0.42 });
        this.cloth.push(m);
        return m;
      };
      this.accent = tone('--frame');
      if (!ghost) this.accent.color.set(model.paint);
      this.figure = new Figure(guest ? lightBody : form, pose(base, person, model.cockpit), person.height, p.htTop, this.axis, 107 + crankOut(base), { skin: tone('--skin', 0.55, { sheen: 0.6, sheenRoughness: 0.5, sheenColor: 0xc4573a }), top: tone('--jersey', 0.8, knit), shorts: tone('--shorts', 0.6, { ...knit, sheenColor: 0x5a6070 }), shoe: tone('--shoe', 0.4), hair: tone('--hair', 1), lens: tone('--shoe', 0.08), accent: this.accent });
      this.loose.scale.setScalar(0.001);
      const inner = (this.inner = new THREE.Group()); // rear contact point at the origin, metres
      inner.scale.setScalar(0.001);
      inner.position.set(-p.rearAxle.x / 1000, -p.groundY / 1000, 0);
      inner.add(bike, this.figure.group);
      this.roll.add(inner);
      this.tilt.add(this.roll);
      this.root.add(this.tilt);
      scene.add(this.root);
      const moving = new Set<THREE.Object3D>();
      this.figure.group.traverse((o) => { if (!(o instanceof THREE.Mesh)) moving.add(o); });
      weld(this.figure.group, moving, this.geos, only);
      if (guest) this.root.add((this.name = label(model.name)));
      if (!ghost && !guest) {
        const from = new THREE.Vector3(-45, -25, -40), way = new THREE.Vector3(-95, p.groundY + 20, -190).sub(from);
        this.leg = new THREE.Mesh(new THREE.CapsuleGeometry(8, way.length(), 4, 10), mats.metal);
        this.leg.position.copy(from).addScaledVector(way, 0.5);
        this.leg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.normalize());
        this.leg.castShadow = true;
        this.leg.visible = false;
        inner.add(this.leg);
      }
      if (!ghost) return;
      const veil = new THREE.MeshBasicMaterial({ transparent: true, colorWrite: false }), solid: THREE.Mesh[] = []; // depth first: the ghost shows its outside only
      this.cloth.push(veil);
      this.root.traverse((o) => { o.castShadow = o.receiveShadow = false; if (o instanceof THREE.Mesh) { o.renderOrder = 2; if (!(o instanceof THREE.InstancedMesh)) solid.push(o); } });
      for (const o of solid) {
        const twin = o instanceof THREE.SkinnedMesh ? new THREE.SkinnedMesh(o.geometry, veil) : new THREE.Mesh(o.geometry, veil);
        if (twin instanceof THREE.SkinnedMesh) { twin.bind((o as THREE.SkinnedMesh).skeleton, new THREE.Matrix4()); twin.frustumCulled = false; }
        twin.renderOrder = 1;
        o.add(twin);
      }
    }
    reset() { this.rise(); this.state = start(); this.passed = []; this.lifted = 0; this.brake = this.stop = undefined; this.free = false; }
    step(keys: Keys) {
      const o = this.state, before = o.x;
      if (o.x >= RAMP && o.x < TOP && o.lift > 0.02) this.lifted += DT;
      if (this.stop === undefined ? o.x > END : this !== me) keys = { steer: 0, gas: 0, brake: 1 };
      step(o, this.spec, { ...keys, steer: guide(o, keys.steer) }, DT);
      o.z = THREE.MathUtils.clamp(o.z, -5.6, 5.6);
      bump(o, trunks);
      GATES.forEach((g, i) => { if (before < g.x && o.x >= g.x) this.passed[i] = Math.abs(o.z - g.z) < g.half; });
      if (o.x < LINE || this.stop !== undefined) return;
      if (!keys.brake) this.brake = undefined;
      else this.brake ??= { x: o.x, v: o.v };
      if (this.brake && o.v < 0.15) this.stop = o.x - this.brake.x;
    }
    /** The ghost dissolves where it rides inside you and shows up as you part. */
    fade(o: State) {
      const s = this.state, apart = Math.hypot(s.x - o.x, s.z - o.z) + Math.abs(s.lean - o.lean), opacity = 0.42 * THREE.MathUtils.smoothstep(apart, 0.05, 0.6);
      this.root.visible = opacity > 0;
      for (const m of [...(Object.values(this.mats) as THREE.Material[]), ...this.cloth]) if (m.colorWrite) m.opacity = opacity;
    }
    count(fast: boolean) { return this.passed.filter((ok, i) => ok && GATES[i]!.fast === fast).length; }
    paint(color: string) { this.mats.frame.color.set(color); this.accent.color.set(color); }
    draw() {
      const o = this.state, L = this.spec.L;
      if (this.wreck) return this.lie(this.wreck);
      const at = this.free ? stance(o, L) : undefined;
      if (at) this.root.position.set(at.x, at.y, at.z); else this.root.position.set(o.x, height(o.x), o.z);
      this.root.rotation.set(0, -(at?.yaw ?? o.yaw), 0);
      this.tilt.rotation.z = (at ? at.pitch : Math.atan2(height(o.x + L * Math.cos(o.yaw)) - height(o.x), L)) + o.lift - o.dip;
      this.tilt.position.y = L * Math.sin(o.dip); // braking turns the bike about the front contact
      if (!this.afoot) this.figure.move(o.crank, o.steer, o.lean, o.up, o.hands);
      this.roll.rotation.x = o.lean;
      for (const t of this.turn) t.quaternion.setFromAxisAngle(this.axis, -o.steer);
      if (this.name) {
        this.name.position.y = 2.25 + o.up * 0.15;
        const d = Math.hypot(camera.position.x - o.x, camera.position.z - o.z);
        this.name.material.opacity = THREE.MathUtils.smoothstep(d, 3, 4.5) * (1 - THREE.MathUtils.smoothstep(d, 26, 34));
        const big = 0.27 * Math.max(1, d / 9); // readable from afar too
        this.name.scale.set(this.name.userData.wide * big, big, 1);
        this.name.visible = this.name.material.opacity > 0;
      }
      this.crank.rotation.z = -o.crank;
      for (const p of this.pedals) if (p instanceof THREE.Mesh) p.rotation.z = o.crank;
      for (const w of this.front) w.rotation.z = -o.rolled / this.rFront;
      for (const w of this.rear) w.rotation.z = -o.rolled / this.rRear;
    }
    fall(c: Crash) {
      const o = this.state, L = this.spec.L, V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
      this.draw();
      this.root.updateMatrixWorld(true);
      const rest = [V(0, this.rRear, 0), V(L, this.rFront, 0), V(L * 0.72, 1, 0.3), V(L * 0.72, 1, -0.3)], world = (p: THREE.Vector3, m: THREE.Matrix4) => p.clone().applyMatrix4(m).toArray();
      const middle = V(L / 2, 0.95, 0).applyMatrix4(this.roll.matrixWorld), turning = V(0, 0, 1).transformDirection(this.root.matrixWorld).multiplyScalar(o.flipRate).add(V(0, -o.spinRate, 0));
      const speed = (k: number, up: number) => (p: readonly [number, number, number]) => turning.clone().cross(V(...p).sub(middle)).add(V(c.x * k, c.y + up, c.z * k)).toArray();
      this.wreck = {
        rest, time: 0,
        bike: stiff(rest.map((p) => world(p, this.roll.matrixWorld)), this.rRear, this.rFront, speed(c.wall ? -0.2 : 0.8, 0.4)),
        body: limp(this.figure.joints.map((p) => world(p, this.figure.group.matrixWorld)), speed(c.wall ? 0.8 : 1, c.wall ? 2.4 : 1)),
      };
      Object.assign(o, { v: 0, vy: 0, air: 0, flip: 0, flipRate: 0, spin: 0, spinRate: 0, hands: 0, tip: 0, lean: 0, leanRate: 0, steer: 0, steerRate: 0, up: 0, upRate: 0 });
      scene.add(this.loose);
      this.loose.add(this.figure.group);
    }
    /** The rider leaves the standing bike; returns where the joints are. */
    leave() {
      this.draw();
      this.root.updateMatrixWorld(true);
      const now = this.figure.joints.map((p) => p.clone().applyMatrix4(this.figure.group.matrixWorld));
      scene.add(this.loose);
      this.loose.add(this.figure.group);
      this.afoot = this.leg!.visible = true;
      return now;
    }
    /** Lays the rider over joints anywhere in the world. */
    put(j: THREE.Vector3[], toes: readonly THREE.Vector3[], tall: number) {
      this.figure.stand(tall > 0.5 ? standing : undefined);
      this.loose.position.copy(j[0]!);
      this.figure.drape(j.map((p) => p.clone().sub(this.loose.position).multiplyScalar(1000)), toes, tall);
    }
    private lie({ bike, body, rest }: NonNullable<Ride['wreck']>) {
      const now = bike.knots.map((k) => new THREE.Vector3(k.x, k.y, k.z)), frame = ([a, b, r, l]: THREE.Vector3[]) => { const x = b!.clone().sub(a!).normalize(), y = r!.clone().sub(l!).cross(x).normalize(); return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, x.clone().cross(y))); };
      this.root.quaternion.copy(frame(now)).multiply(frame(rest).invert());
      this.root.position.copy(now[0]!).sub(rest[0]!.clone().applyQuaternion(this.root.quaternion));
      this.tilt.rotation.z = this.roll.rotation.x = this.tilt.position.y = 0;
      const h = body.knots[0]!;
      this.loose.position.set(h.x, h.y, h.z);
      if (this.name) this.name.visible = false;
      this.figure.drape(body.knots.map((k) => new THREE.Vector3(k.x - h.x, k.y - h.y, k.z - h.z).multiplyScalar(1000)));
    }
    /** Back on the bike. */
    rise() {
      if (!this.wreck && !this.afoot) return;
      this.wreck = undefined;
      this.afoot = false;
      this.figure.stand();
      if (this.leg) this.leg.visible = false;
      this.inner.add(this.figure.group);
      this.loose.removeFromParent();
    }
    dispose() {
      this.loose.removeFromParent();
      scene.remove(this.root);
      this.root.traverse((o) => { if (o instanceof THREE.InstancedMesh) o.dispose(); });
      this.geos.dispose();
      this.leg?.geometry.dispose();
      this.figure.dispose();
      this.name?.material.map?.dispose();
      this.name?.material.dispose();
      for (const m of this.cloth) m.dispose();
      for (const t of this.textures) t.dispose();
      for (const m of Object.values(this.mats) as THREE.Material[]) m.dispose();
    }
  }

  // ---------- state ----------
  let boost = 1.8, rider: Rider = { height: 178 }; // one person on both bikes, so only the frames differ
  let me!: Ride, ghost!: Ride, chosen!: Model, key = '';
  let finished = false;
  const keys = { left: false, right: false, up: false, down: false, trick: false };
  let frameId = 0, wanted = false, started = false, prepared = false, ready = false;

  // ---------- the park ----------
  type Guest = { bike: Ride; at: Other };
  const crowd: Guest[] = [];
  let jumped: Jump | undefined, best: Jump | undefined, since = 9, struck = ''; // seconds since the last landing; whom you ran into
  let carried = { left: false, right: false, up: false, down: false }; // keys held since before the take-off: they are riding, not a trick
  const others: Other[] = [];
  // ---------- tasks ----------
  const SAVED = 'park-best', saved = (): Best => { try { return JSON.parse(localStorage.getItem(SAVED) ?? '{}') ?? {}; } catch { return {}; } }; // a private window may refuse both ways
  const tasks = tracker(saved());
  let errand = '', news = '', told = 9; // the task you chose; what has just been done; seconds since
  const worth = ({ unit }: { unit: string }, n: number) => `${num(n, unit === 'очков' ? 0 : 1)} ${unit}`;
  function report(done: Result[]) {
    const top = done.find((r) => r.first) ?? done.find((r) => r.task.unit === 'с') ?? done.find((r) => r.record && r.task.id !== 'far');
    if (done.some((r) => r.record)) { try { localStorage.setItem(SAVED, JSON.stringify(tasks.best)); } catch { /* the record lives until the page is closed */ } board(); }
    if (!top) return;
    news = `${top.first ? 'Задание выполнено' : top.record ? 'Новый рекорд' : 'Готово'}: ${top.task.name.toLowerCase()}, ${worth(top.task, top.value)}`;
    told = 0;
    if (top.first) buzz(80);
  }
  function board() {
    for (const b of panel.querySelectorAll<HTMLButtonElement>('.ride-tasks button')) {
      const t = TASKS.find(({ id }) => id === b.value)!, value = tasks.best[t.id], ok = tasks.done(t);
      b.classList.toggle('done', ok);
      b.setAttribute('aria-label', `${t.name}: ${ok ? 'выполнено' : 'не выполнено'}. Встать на старт`);
      set(`t-${t.id}`, value === undefined ? '' : worth(t, value));
    }
    set('tasks', `${TASKS.filter(tasks.done).length} из ${TASKS.length}`);
  }
  const JERSEYS = ['#d8352f', '#e0a020', '#2b5fd9', '#3f8f4f', '#f0ede4', '#7a4fc9', '#148a8a', '#e8500a', '#b8c4cc', '#c23a7a'];
  function gather(i: number, piece: Piece) {
    const m = who[i]!, on = CROWD[i]!, k = i - CROWD.indexOf(on), bike = new Ride(m, piece, false, { height: tallFor(m), jersey: JERSEYS[i]! });
    const at = other(bike.spec.L, on, ((k + 0.4 * on) * lap(LANES[on]!)) / CROWD.filter((n) => n === on).length, 9.4 + (i % 4) * 0.2);
    bike.state = at.o;
    bike.free = true;
    crowd.push({ bike, at });
    others.push(at);
    return bike;
  }
  function names() {
    panel.querySelector('.ride-guests')!.replaceChildren(...who.map((m) => { const li = document.createElement('li'), dot = document.createElement('i'); dot.style.background = m.paint; li.append(dot, m.name); return li; }));
  }
  // ---------- coffee ----------
  /** Off the bike: `u` seconds into the visit, running backwards on the way back; without a plan the bike is still braking. */
  let visit: { plan?: Plan; u: number; back: boolean; sip: number; from: Body; now?: Body } | undefined, apart = 0; // how much the camera has left the bike
  const cup = base.mug(), eye = new THREE.Vector3(), aim = new THREE.Vector3();
  const tall = () => rider.height / 100;
  const flat = (o: State) => Math.abs(surface(o.x, o.z) - FLOOR) < 0.05 && Math.abs(surface(o.x + me.spec.L * Math.cos(o.yaw), o.z + me.spec.L * Math.sin(o.yaw)) - FLOOR) < 0.05;
  const canSit = () => me.free && !me.wreck && !visit && !me.state.air && Math.abs(me.state.v) < 4 && Math.hypot(me.state.x - COFFEE.x, me.state.z - COFFEE.z) < 8 && flat(me.state);
  const resting = () => !!visit?.plan && !visit.back && visit.u >= total(visit.plan);
  /** To the chair, or back from it; false if neither makes sense now. */
  function coffee() {
    if (canSit()) visit = { u: 0, back: false, sip: 0, from: undefined! };
    else if (resting()) { visit!.back = true; visit!.u = Math.min(visit!.u, settled(visit!.plan!)); }
    else return false;
    prompt();
    return true;
  }
  function prompt() {
    const text = canSit() ? 'Сесть у костра' : resting() ? 'Вернуться на велосипед' : '';
    if (sit.hidden !== !text) sit.hidden = !text;
    const whole = touch || !text ? text : `${text} — Enter`;
    if (text && sit.textContent !== whole) sit.textContent = whole;
  }
  function visiting(v: NonNullable<typeof visit>) {
    const o = me.state;
    if (!v.plan) {
      roam(o, me.spec, { steer: 0, gas: 0, brake: 1 }, DT);
      fend(o, SOLID);
      look += (o.yaw - look) * 2.6 * DT;
      if (Math.abs(o.v) > 0.08) return;
      Object.assign(o, { v: 0, lean: 0, leanRate: 0, steerRate: 0, up: 0, upRate: 0 });
      v.plan = plan(o, me.spec.L);
      v.from = known(me.leave(), o.yaw);
      cup.visible = true;
      eye.copy(camera.position);
      camera.getWorldDirection(aim).multiplyScalar(6).add(eye);
      return;
    }
    v.u += v.back ? -DT : DT;
    o.lean = -0.09 * THREE.MathUtils.smoothstep(v.u, 0, 1);
    const calm = v.u - settled(v.plan), beat = calm % 9; // a sip now and then
    v.sip += (Number(!v.back && calm > 1 && beat > 2 && beat < 4) - v.sip) * 3.2 * DT;
    const b = (v.now = body(v.plan, Math.max(0, v.u), v.back, v.sip, v.from, tall(), surface));
    const inChair = seated(v.plan, v.u) && !v.back, home = v.back && mounting(v.u);
    if (inChair) { // three quarters from the front, over the fire
      const a = Math.atan2(b.hip.z - COFFEE.z, b.hip.x - COFFEE.x), gap = v.plan.path.at(-14) ?? v.plan.path[0]!, s = Math.sin(Math.atan2(gap.z - COFFEE.z, gap.x - COFFEE.x) - a) < 0 ? -1 : 1, turned = a + s * 2.2 + 0.12 * Math.sin(v.u * 0.2) + swing;
      swing = THREE.MathUtils.clamp(swing + asked * 0.9 * DT, -1.2, 1.2);
      toEye.set(COFFEE.x + 2.7 * Math.cos(turned), FLOOR + 1.45, COFFEE.z + 2.7 * Math.sin(turned));
      toAim.set(COFFEE.x, FLOOR + 0.55, COFFEE.z).lerp(b.chest, 0.72);
    } else {
      toEye.set(b.hip.x - Math.cos(b.yaw) * 3, FLOOR + 1.9, b.hip.z - Math.sin(b.yaw) * 3);
      toAim.copy(b.chest).setY(FLOOR + 1.1);
    }
    eye.lerp(toEye, 1.6 * DT);
    aim.lerp(toAim, 3 * DT);
    apart += (Number(!home) - apart) * (home ? 3 : 2) * DT;
    if (v.back && v.u <= 0) { me.rise(); o.lean = 0; visit = undefined; swing = 0; }
  }
  let swing = 0; // how far you have looked around from the chair
  const toEye = new THREE.Vector3(), toAim = new THREE.Vector3();
  /** Through the gate, or straight there by the button. */
  function arrive(ride: boolean, spot: Spot = { x: PARK.x0 + 10, z: 0, yaw: 0, v: 4 }) {
    if (!ride) { me.reset(); Object.assign(me.state, spot); look = spot.yaw; } else me.state.z = THREE.MathUtils.clamp(me.state.z, -3.6, 3.6);
    me.free = true;
    tasks.clear();
    errand = TASKS.find((t) => t.from === spot)?.name ?? '';
    told = 9;
    board();
    enter(me.state, me.spec.L);
    side = asked = 0;
    lift = me.state.mid;
    place();
    texts();
  }
  /** What belongs to the course or to the park only. */
  function place() {
    visit = undefined;
    apart = swing = 0;
    cup.visible = false;
    prompt();
    const park = me.free, cam = sun.shadow.camera, w = park ? AROUND : AHEAD, h = park ? AROUND : ASIDE;
    ghost.root.visible = !park;
    Object.assign(cam, { left: -w, right: w, top: h, bottom: -h });
    cam.updateProjectionMatrix();
    container.classList.toggle('in-park', park);
    panel.classList.toggle('in-park', park);
    panel.querySelector<HTMLElement>('.ride-course')!.hidden = park;
    panel.querySelector<HTMLElement>('.ride-park')!.hidden = !park;
    hop.textContent = park ? 'На трассу' : 'В байк-парк';
    if (park) more.textContent = 'Задания';
  }

  function gates() {
    GATES.forEach((_, i) => gateMats[i]!.color.set(cssColor(me.passed[i] === undefined ? '--hot' : me.passed[i] ? '--ok' : '--miss', '#f50')));
  }
  /** Back to the start of the course, or to the gate of the park if you are there. */
  function restart() {
    if (me.free) return arrive(false);
    me.reset();
    ghost.reset();
    look = side = 0;
    finished = false;
    result.hidden = true;
    now.hidden = false;
    more.textContent = 'Таблица';
    gates();
    place();
    texts();
  }

  // ---------- texts ----------
  lens.simple = touch;
  const num = (n: number, d = 0) => n.toLocaleString('ru-RU', { minimumFractionDigits: d, maximumFractionDigits: d });
  const set = (id: string, t: string) => { const e = cells.get(id)!; if (e.textContent !== t) e.textContent = t; };
  function texts() {
    for (const [k, r] of [['a', me], ['b', ghost]] as const) {
      const d = derived(r.model.base);
      set(`${k}-name`, r.model.name);
      set(`${k}-flip`, `${num(flipTime(r.spec), 2)} с`);
      set(`${k}-radius`, `${num(turnRadius(r.spec), 1)} м`);
      set(`${k}-climb`, `${num(Math.min(TOP_LIMIT, climbLimit(r.spec) * 100))} %`);
      set(`${k}-brake`, `${num(stopping(r.spec, TEST_SPEED), 1)} м`);
      set(`${k}-trail`, num(d.trail));
      set(`${k}-base`, num(d.wheelbase));
      set(`${k}-head`, `${num(r.model.base.headAngle, 1)}°`);
      set(`${k}-stay`, num(r.model.base.chainstay));
    }
    set('person', `Райдер на обоих один и тот же: ${num(rider.height)} см, 75 кг.`);
  }
  function live() {
    prompt();
    if (me.free) {
      const size = (id: string, f: (j: Jump) => string) => { set(`a-${id}`, jumped ? f(jumped) : '—'); set(`b-${id}`, best ? f(best) : '—'); };
      size('trick', (j) => j.trick || 'Прыжок');
      size('points', (j) => num(j.points));
      size('far', (j) => `${num(j.far, 1)} м`);
      size('time', (j) => `${num(j.time, 1)} с`);
      size('high', (j) => `${num(j.high, 1)} м`);
      const timed = tasks.clock(), tricks = tasks.row();
      return set('stage', `${num(Math.abs(me.state.v) * 3.6)} км/ч. ${visit ? !visit.plan ? 'Тормозим у костра' : resting() ? 'Кофе у костра' : visit.back ? 'Обратно на велосипед' : 'Идём к костру' : me.wreck ? `${struck ? `Столкновение: ${struck}` : 'Падение'}. Сейчас встанем` : told < 4 ? news : timed ? `${timed.name}: ${num(timed.time, 1)} с` : me.state.air > 0.25 ? 'Полёт' : since < 3 && jumped ? `${jumped.trick || 'Прыжок'}, ${num(jumped.far, 1)} м: ${num(jumped.points)} очков${jumped.trick && tricks ? `. Трюков подряд: ${tricks}` : ''}` : errand || 'Разгонитесь и заезжайте на рампу'}`);
    }
    for (const [k, r] of [['a', me], ['b', ghost]] as const) {
      const o = r.state;
      set(`${k}-speed`, num(o.v * 3.6));
      set(`${k}-front`, `${num(o.lift > 0 ? 0 : Math.max(0, o.front) * 100)} %`);
      set(`${k}-slalom`, `${r.count(false)} из 8`);
      set(`${k}-sweep`, `${r.count(true)} из 4`);
      set(`${k}-lifted`, o.x > RAMP ? `${num(r.lifted, 1)} с` : '—');
      set(`${k}-stop`, r.stop === undefined ? '—' : `${num(r.stop, 1)} м`);
    }
    const x = me.state.x;
    const ok = me.stop !== undefined;
    set('stage', ok ? touch ? 'Готово. Дальше байк-парк: держите «Газ»' : 'Готово. Дальше байк-парк: держите стрелку вверх' : x < 5 ? touch ? 'Старт: держите «Газ»' : 'Старт: держите стрелку вверх' : x < 28 ? 'Разгон' : x < 145 ? 'Змейка: держитесь тропинки между деревьями' : x < RAMP ? 'Впереди подъём' : x < TOP ? 'Подъём: следите за передним колесом' : x < DROP ? 'Впереди спуск' : x < 360 ? 'Спуск: широкие дуги на скорости' : x < LINE ? 'За оранжевой чертой — полный тормоз' : touch ? 'Тормозите' : 'Тормозите: стрелка вниз');
    bar.style.width = `${Math.min(100, (x / LINE) * 100)}%`;
    if (!finished && ok && ghost.stop !== undefined) { finished = true; results(); }
  }

  /** What the frames made different, in words; a part without a real difference says so. */
  function results() {
    const a = me, b = ghost, A = a.model.name, B = b.model.name, da = derived(a.model.base), db = derived(b.model.base);
    const names = A === B ? ['Вы', 'Призрак'] : [A, B], better = (first: boolean) => names[first ? 0 : 1]!;
    const gates = (fast: boolean, title: string) => {
      const x = a.count(fast), y = b.count(fast);
      if (x === y) return [title, `ворот поровну, ${x} и ${y}.`];
      const quicker = flipTime(a.spec) < flipTime(b.spec);
      return [title, `${better(x > y)} точнее: ${Math.max(x, y)} против ${Math.min(x, y)}. ` + (quicker === x > y ? `Он быстрее ложится на другой бок: Trail ${num(x > y ? da.trail : db.trail)} и ${num(x > y ? db.trail : da.trail)}, Wheelbase ${num(x > y ? da.wheelbase : db.wheelbase)} и ${num(x > y ? db.wheelbase : da.wheelbase)}.` : 'Команды больше подошли ему, хотя перекладывается он медленнее.')];
    };
    const up = a.lifted - b.lifted, stop = a.stop! - b.stop!, slow = Math.min(a.brake!.v, b.brake!.v) < 5;
    const rows = [
      gates(false, 'Змейка'),
      ['Подъём', Math.abs(up) < 0.3 ? 'переднее колесо вело себя почти одинаково.' : `у ${better(up < 0)} переднее колесо лучше прижато: в воздухе ${num(Math.min(a.lifted, b.lifted), 1)} с против ${num(Math.max(a.lifted, b.lifted), 1)} с.`],
      gates(true, 'Спуск'),
      ['Торможение', slow ? 'скорость у черты была мала для сравнения.' : Math.abs(stop) < 0.3 ? 'тормозной путь почти одинаковый.' : `${better(stop < 0)} короче на ${num(Math.abs(stop), 1)} м: вес дальше от переднего колеса, заднее отрывается позже.`],
    ];
    result.replaceChildren(Object.assign(document.createElement('h2'), { textContent: 'Итог' }), ...rows.map(([t, text]) => {
      const p = document.createElement('p');
      p.append(Object.assign(document.createElement('b'), { textContent: t }), `: ${text}`);
      return p;
    }));
    result.hidden = false;
    now.hidden = true;
    more.textContent = 'Итог';
  }

  // ---------- loop ----------
  let last = 0, acc = 0, asked = 0, look = 0, side = 0, lift = 0, tick = 0, slow = 0;
  /** One step of a fall; returns the hip of the rider. */
  function lies(w: NonNullable<Ride['wreck']>) {
    tumble(w.bike, surface);
    tumble(w.body, surface);
    w.time += DT;
    return w.body.knots[0]!;
  }
  function advance(dt: number) {
    acc = Math.min(acc + dt, 0.1);
    for (; acc >= DT; acc -= DT) {
      asked = press(asked, tug || Number(keys.right) - Number(keys.left), DT);
      const k = { steer: asked, gas: Number(keys.up), brake: Number(keys.down) };
      if (me.free || me.state.x > 330) for (const g of crowd) {
        const w = g.bike.wreck;
        if (!w) { cruise(g.at, others, me.free ? me.state : undefined, DT); continue; }
        const hip = lies(w);
        if (w.time < 3.2) continue;
        g.bike.rise();
        remount(g.at, hip.x, hip.z);
      }
      if (me.free) {
        if (visit) { visiting(visit); continue; }
        apart -= apart * 3 * DT;
        const o = me.state, wreck = me.wreck;
        if (wreck) {
          const hip = lies(wreck);
          Object.assign(o, { x: hip.x, z: hip.z, mid: hip.y - 0.4 });
          lift += (o.mid - lift) * 5 * DT;
          if (wreck.time < 2.8) continue;
          me.rise();
          o.x -= (me.spec.L / 2) * Math.cos(o.yaw);
          o.z -= (me.spec.L / 2) * Math.sin(o.yaw);
          fend(o, SOLID);
          enter(o, me.spec.L);
          view.animate([{ opacity: 0.2 }, { opacity: 1 }], 350);
        }
        for (const id of ['left', 'right', 'up', 'down'] as const) carried[id] = keys[id] && (!o.air || carried[id]);
        const on = (id: keyof typeof carried) => Number(keys[id] && !carried[id]), done = roam(o, me.spec, k, DT, { flip: on('down') - on('up'), spin: on('right') - on('left'), hands: Number(keys.trick) }), crash = done?.crash ?? fend(o, SOLID), jump = done?.jump;
        since += DT;
        told += DT;
        if (crash) { struck = ''; me.fall(crash); tasks.fell(2.8); buzz(180); continue; }
        for (const g of crowd) {
          const hit = g.bike.wreck ? undefined : meet(o, me.spec.L, g.at.o, g.at.L);
          if (!hit || hit === 'touch') continue;
          struck = g.bike.model.name;
          me.fall(hit.a);
          tasks.fell(2.8);
          g.bike.fall(hit.b);
          buzz(180);
          break;
        }
        if (me.wreck) continue;
        if (jump && jump.time > 0.3) { jumped = jump; since = 0; buzz(35); if (!best || jump.points > best.points) best = jump; }
        const won = tasks.watch(o, k, jump, DT);
        if (won.length) report(won);
        look += (me.state.yaw - look) * 2.6 * DT;
        lift += (me.state.mid - lift) * 5 * DT;
        continue;
      }
      const n = me.passed.length;
      me.step(k);
      if (me.state.x >= PARK.x0) { arrive(true); continue; }
      // the ghost waits at the top, so that every part of the course starts level
      ghost.step(ghost.state.x > TOP + 3 && me.state.x < TOP ? { steer: 0, gas: 0, brake: 1 } : k);
      const x = me.state.x, level = x > 150 && x < RAMP - 2 ? 1 : x > TOP && x < DROP ? 0 : x > 362 && x < LINE - 1 ? 1 : undefined;
      if (level !== undefined && (x < TOP || ghost.state.x > TOP || x > DROP - 10)) {
        const g = ghost.state, m = me.state, f = 4 * DT;
        g.x += (m.x - g.x) * f; g.v += (m.v - g.v) * f; g.yaw += (m.yaw - g.yaw) * f;
        g.z += (m.z - 1.5 * level - g.z) * f; // next to you on the climb and the braking, on your line before the gates
      }
      const aside = (x > RAMP - 6 && x < TOP) || (x > LINE - 14 && (me.stop === undefined || me.state.v < 0.5));
      side += (Number(aside) - side) * 1.4 * DT;
      look += (me.state.yaw - look) * 3 * DT; // the camera turns more slowly than the bike, so the turn is visible
      if (me.passed.length !== n) gates();
    }
  }
  function shine(spot: THREE.Vector3, a: number, b: number) {
    for (const [axis, texel] of [[along, a], [across, b]] as const) { const d = spot.dot(axis); spot.addScaledVector(axis, Math.round(d / texel) * texel - d); } // whole texels, or the edges of shadows crawl
    sun.position.copy(spot).addScaledVector(SUN, 60);
  }
  /** In the park the camera stays behind the bike, wherever it goes, and rises with it more slowly. */
  function roaming() {
    const o = me.state, c = Math.cos(look), n = Math.sin(look), back = camera.aspect < 1 ? 6.4 : 5.4, x = o.x + c * 0.5, z = o.z + n * 0.5, cx = x - c * back, cz = z - n * back;
    camera.position.set(cx, Math.max(lift + 2.5, surface(cx, cz) + 1.2), cz);
    const ahead = new THREE.Vector3(x + c * 3, (lift + o.mid) / 2 + 0.95, z + n * 3), seen = new THREE.Vector3(x, o.mid + 0.9, z);
    if (apart > 0.001) { camera.position.lerp(eye, apart); ahead.lerp(aim, apart); if (visit?.now) seen.lerp(visit.now.chest, apart); }
    camera.lookAt(ahead);
    if (visit?.now && visit.plan) {
      const m = mug(visit.plan, visit.u, visit.now, visit.sip, surface);
      me.put(joints(visit.now, tall()), visit.now.toes, visit.now.tall);
      cup.position.copy(m.at);
      cup.rotation.set(0, -m.yaw, m.tip, 'YXZ');
    }
    shine(sun.target.position.set(x + c * 14, FLOOR + relief(o.x, o.z), z + n * 14), (2 * AROUND) / WIDE, (4 * AROUND) / WIDE);
    world.follow(camera, seen.x, seen.y, seen.z, renderer.domElement.height);
    base.burn(performance.now() / 1000);
    lens.render();
  }
  function draw() {
    me.draw();
    for (const g of crowd) if ((g.bike.root.visible = me.state.x > 330 && Math.hypot(g.at.o.x - me.state.x, g.at.o.z - me.state.z) < 140 /* the rest is haze */)) g.bike.draw();
    if (me.free) return roaming();
    ghost.draw();
    ghost.fade(me.state);
    const o = me.state, y = height(o.x), back = camera.aspect < 1 ? 5.8 : 5;
    // behind the bike in the slalom, from its right side on the climb, where a lifted wheel shows
    const turn = look - side * 1.15, cx = o.x + 0.5 - Math.cos(turn) * back, path = narrow(cx), cz = THREE.MathUtils.lerp(o.z - Math.sin(turn) * back, middle(cx), path * 0.85), // between the trees the camera keeps to the path
      ahead = 2.5 * (1 - side);
    camera.position.set(cx, Math.max(y, height(cx)) + 3 - side * 1.8 - path * 0.6, cz);
    camera.lookAt(o.x + 0.5 + Math.cos(look) * ahead, height(o.x + 0.5 + ahead) + 1 - side * 0.2, o.z + Math.sin(look) * ahead);
    const spot = sun.target.position.set(o.x + 16, height(o.x + 16), 0);
    shine(spot, TEXEL, TEXEL);
    world.follow(camera, o.x + 0.5, y + 0.9, o.z, renderer.domElement.height);
    lens.render();
  }
  function frame(t: number) {
    if (last) {
      advance((t - last) / 1000);
      slow = Math.max(0, slow + (t - last > 26 ? 1 : -1));
      if (slow > 90) { slow = 0; weaker(); } // the card turned out weaker than it seemed at the start
    }
    last = t;
    draw();
    if (tick++ % 6 === 0) live();
    frameId = requestAnimationFrame(frame);
  }

  // ---------- controls ----------
  const CODES: Record<string, keyof typeof keys> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', KeyA: 'left', KeyD: 'right', KeyW: 'up', KeyS: 'down', Space: 'trick' };
  const busy = (e: KeyboardEvent) => !frameId || e.metaKey || e.ctrlKey || e.altKey || (e.target as Element).closest?.('input, select') || document.querySelector(':popover-open'); // the keys belong to a field, a menu or another view
  addEventListener('keydown', (e) => {
    if (busy(e)) return;
    const k = CODES[e.code];
    if (k === 'trick' && (!me.free || (e.target as Element).closest?.('button'))) return; // the space bar still presses buttons
    if (k) { keys[k] = true; e.preventDefault(); }
    else if (e.code === 'KeyR') restart();
    else if (e.code === 'Enter' && !(e.target as Element).closest?.('button:not([aria-pressed=true])') /* the tab that opened the ride keeps the focus */ && coffee()) e.preventDefault();
    if (k === 'up' && !e.repeat && resting()) coffee();
  });
  addEventListener('keyup', (e) => { const k = CODES[e.code]; if (k) keys[k] = false; });
  // the wheel under the thumb: it starts where the finger lands, the way it moves is how far you steer
  const pad = container.querySelector<HTMLElement>('.ride-pad')!, knob = pad.querySelector('i')!;
  let tug = 0, from = 0, finger = -1;
  function pull(to: number) {
    tug = THREE.MathUtils.clamp(to, -1, 1);
    keys.left = tug < -0.5; keys.right = tug > 0.5; // a spin in the air is yes or no
    knob.style.transform = `translateX(${tug * 36}px)`;
  }
  pad.addEventListener('pointerdown', (e) => { if (finger >= 0) return; pad.setPointerCapture(e.pointerId); finger = e.pointerId; from = e.clientX; });
  pad.addEventListener('pointermove', (e) => { if (e.pointerId === finger) pull((e.clientX - from) / 48); });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) pad.addEventListener(t, (e) => { if (e.pointerId === finger) { finger = -1; pull(0); } });
  const release = () => { finger = -1; pull(0); keys.up = keys.down = keys.trick = false; };
  addEventListener('blur', release);
  document.addEventListener('visibilitychange', () => { last = 0; release(); if (!document.hidden) stayAwake(); });
  for (const b of container.querySelectorAll<HTMLElement>('.ride-touch button')) {
    const k = b.dataset.k as keyof typeof keys;
    b.addEventListener('pointerdown', (e) => { b.setPointerCapture(e.pointerId); keys[k] = true; if (k === 'up' && resting()) coffee(); });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, () => { keys[k] = false; });
    b.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  again.addEventListener('click', () => { again.blur(); restart(); }); // or the space bar of a trick would press it
  sit.addEventListener('click', () => { sit.blur(); coffee(); });
  for (const b of panel.querySelectorAll<HTMLButtonElement>('.ride-tasks button')) b.addEventListener('click', () => {
    b.blur();
    if (more.getAttribute('aria-expanded') === 'true') more.click(); // the phone's table covers the ride
    arrive(false, TASKS.find(({ id }) => id === b.value)!.from);
    view.animate([{ opacity: 0.2 }, { opacity: 1 }], 350);
  });
  hop.addEventListener('click', () => { hop.blur(); if (me.free) { me.free = false; restart(); } else arrive(false); });
  for (const b of panel.querySelectorAll<HTMLButtonElement>('.ride-season button')) b.addEventListener('click', () => {
    season = b.value as Season;
    for (const x of panel.querySelectorAll('.ride-season button')) x.setAttribute('aria-pressed', String(x === b));
    theme();
    if (!frameId) draw(); // the table is open over a paused ride
  });
  for (const b of panel.querySelectorAll<HTMLButtonElement>('.ride-course .ride-boost button')) b.addEventListener('click', () => {
    boost = Number(b.value);
    for (const x of panel.querySelectorAll('.ride-course .ride-boost button')) x.setAttribute('aria-pressed', String(x === b));
    for (const r of [me, ghost]) r.spec = spec(r.model.base, boost, rider, r.model.cockpit);
    restart();
    if (!frameId) draw();
  });

  const buzz = (ms: number) => { if (touch) navigator.vibrate?.(ms); }; // Safari has none
  let awake: WakeLockSentinel | undefined;
  /** The screen does not go dark while you ride; the browser takes this back when the page is hidden. */
  async function stayAwake() {
    if (!touch || !frameId) return;
    try {
      const lock = await navigator.wakeLock.request('screen');
      if (frameId) awake = lock; else void lock.release();
    } catch { /* not allowed, or a battery saver: the ride goes on */ }
  }

  let sharp = 1.5;
  function resize() {
    const w = view.clientWidth, h = view.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio, sharp, Math.max(1, Math.sqrt(3e6 / (w * h))))); // at most 3 megapixels
    renderer.setSize(w, h, false);
    lens.resize();
    camera.aspect = w / h;
    camera.fov = 2 * THREE.MathUtils.radToDeg(Math.atan(Math.tan(THREE.MathUtils.degToRad(24)) * Math.max(1, 0.65 / camera.aspect))); // a phone upright still sees both sides of the path
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(() => { if (ready && view.clientWidth) { resize(); draw(); } }).observe(view); // a new size waits until the graphics card is free: not while it builds shaders

  /** While nobody waits for the ride it is prepared in short steps, and only when the page is left alone, so that nothing stutters under the hand. */
  let touched = 0;
  const stir = () => { touched = performance.now(); };
  for (const e of ['pointermove', 'pointerdown', 'wheel', 'keydown']) document.addEventListener(e, stir, { passive: true });
  const breath = async () => { do await turn(wanted ? 0 : 20); while (!wanted && performance.now() - touched < 500); };
  /** Sends what is new to the graphics card now, not on first sight. */
  async function warm(root: THREE.Object3D, size: number) {
    const all: THREE.Object3D[] = [];
    root.traverse((o) => { if ('material' in o) all.push(o); });
    sun.layers.enable(1);
    while (all.length) {
      await breath();
      const part = all.splice(0, wanted && !ready ? all.length : size), was: [THREE.Object3D, boolean, boolean][] = [];
      root.traverse((o) => { was.push([o, o.visible, o.frustumCulled]); o.visible = true; o.frustumCulled = false; });
      for (const o of part) o.layers.enable(1);
      camera.layers.set(1); // sees only the part whose turn it is
      if (ready) lens.warm(); else lens.render();
      camera.layers.set(0);
      for (const o of part) o.layers.disable(1);
      for (const [o, visible, culled] of was) { o.visible = visible; o.frustumCulled = culled; }
    }
  }
  /** All shaders are built and the course is ready to ride; with the first of the others every kind of material is there. */
  async function prepare() {
    names();
    await breath();
    gather(0, await guests[0]!);
    await breath();
    await lens.compile();
    await warm(scene, 25);
  }
  /** The rest of the others come while you ride: the park is a minute away. */
  async function fill() {
    for (let i = 1; i < who.length; i++) {
      const piece = await guests[i]!;
      await breath();
      if (frameId) await turn(60); // a few whole frames between two of them
      const { root } = gather(i, piece);
      root.visible = false;
      await breath();
      await warm(root, 25);
    }
    standing = await shape(upright).then((f) => unpack(f).body, () => undefined); // without it the rider walks in the body bent for the bike
    hop.disabled = false;
    for (const e of ['pointermove', 'pointerdown', 'wheel', 'keydown']) document.removeEventListener(e, stir);
  }
  /** The sharpness this card can hold is chosen, for the whole ride. */
  function prime() {
    resize();
    const gl = renderer.getContext(), pixel = new Uint8Array(4), run = (n: number) => { const t = performance.now(); for (let i = 0; i < n; i++) draw(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); return (performance.now() - t) / n; };
    me.state.x = ghost.state.x = 100; // the densest wood, and the ghost at your side
    ghost.state.z = me.state.z - 1.5;
    const slow = () => run(3) > 14 && Math.min(run(4), run(4)) > 14; // one good answer is enough
    for (run(2); slow() && weaker();) run(2);
    arrive(false); // the whole park in view
    for (run(2); slow() && weaker();) run(2);
    me.free = false;
  }
  /** A little sharpness goes first, then beams and corner shadows. */
  function weaker() {
    if (sharp === 1) return false;
    if (sharp > 1.25) sharp = 1.25;
    else { sharp = 1; lens.simple = true; sun.shadow.mapSize.multiplyScalar(0.5); sun.shadow.map?.dispose(); sun.shadow.map = null; }
    resize();
    return true;
  }

  /** Builds both bikes anew and starts over. */
  let latest: Promise<void> | undefined, count = 0, building = false;
  const rebuild = (a: Model, b: Model) => (latest = renew(a, b));
  async function renew(a: Model, b: Model) {
    building = true;
    const mine = ++count;
    const [one, two] = await Promise.all([order(a, rider, 'own'), order(b, rider, 'ghost')]);
    if (mine !== count) return latest; // another bike was chosen meanwhile
    building = false;
    const park = me?.free;
    me?.dispose(); ghost?.dispose();
    me = new Ride(a, one, false);
    me.paint(chosen.paint);
    me.model = chosen;
    me.free = !!park;
    ghost = new Ride(b, two, true);
    restart();
    begin();
  }
  function begin() {
    if (!prepared || !wanted || building) return;
    if (!ready) {
      prime();
      restart();
      ready = true;
      view.querySelector('p')!.remove();
    }
    go();
  }
  /** Before the start it is said in place of the ride; later the bikes stay as they were. */
  function failed(e: unknown) {
    console.error(e);
    building = false;
    const p = view.querySelector('p');
    if (p) p.textContent = 'Не удалось загрузить поездку';
  }
  const go = () => { if (!frameId) { last = 0; frameId = requestAnimationFrame(frame); void stayAwake(); } };
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { theme(); if (ghost) rebuild(me.model, ghost.model).catch(failed); });

  await turn();
  theme();
  await turn();
  void lens.compile(); // the wood's shaders are built beside the page while the files arrive and the bikes are put together
  const [form] = await files, lightBody = slim(form);
  await turn();

  return {
    /** Shows the ride, or only prepares it if `quiet`; a changed frame, cockpit, rider or ghost starts it over, a new colour does not. */
    set(a: Model, b: Model, r?: Rider, quiet = false) {
      chosen = a;
      const next = JSON.stringify([a.name, a.base, a.cockpit, b.name, b.base, r]);
      if (next !== key) {
        key = next;
        rider = r ?? { height: 178 };
        const made = rebuild(a, b);
        if (!started) {
          started = true;
          made.then(prepare).then(() => { prepared = true; begin(); return fill(); }).catch(failed);
        } else made.catch(failed);
      } else me?.paint(a.paint);
      if (me) me.model = a;
      if (quiet) return;
      wanted = true;
      begin();
    },
    pause() { wanted = false; cancelAnimationFrame(frameId); frameId = 0; release(); void awake?.release(); awake = undefined; },
  };
}

// The ride: the current bike and a ghost on one course under the same commands. Loaded on first use.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { Rider } from './fit';
import { derived, points, type Base } from './geometry';
import { buildModel, type Cockpit } from './model3d';
import { build, cssColor, Geos, makeMats } from './scene3d';
import { Figure } from './figure';
import { DROP, END, FOOT, GATES, LINE, RAMP, TOP, braking, climbLimit, flipTime, height, pose, spec, start, step, stopping, turnRadius, type Keys, type Spec, type State } from './physics';

const TOP_LIMIT = 60, DT = 1 / 120, TEST_SPEED = 40 / 3.6;
type Model = { name: string; base: Base; paint: string; cockpit?: Cockpit };

const row = (title: string, id: string) => `<tr><th scope="row">${title}</th><td data-v="a-${id}"></td><td data-v="b-${id}"></td></tr>`;
const part = (title: string, rows: [string, string][]) => `<tr><th colspan="3" scope="rowgroup">${title}</th></tr>${rows.map(([t, id]) => row(t, id)).join('')}`;
const PANEL = `<div class="ride-boost"><span id="boost-label">Разница</span><div class="seg" role="group" aria-labelledby="boost-label"><button type="button" value="1" aria-pressed="false">Как есть</button><button type="button" value="1.8" aria-pressed="true">Усилена</button></div></div>
  <div class="ride-result" aria-live="polite" hidden></div>
  <table><thead><tr><td></td><th scope="col"><i></i><span data-v="a-name"></span></th><th scope="col"><i></i><button type="button" class="rival" popovertarget="picker" title="Выбрать призрака" data-v="b-name"></button></th></tr></thead>
    <tbody class="ride-now">${part('Сейчас', [['Скорость, км/ч', 'speed'], ['Вес на переднем', 'front']])}</tbody>
    <tbody>${part('Заезд', [['Змейка', 'slalom'], ['Перёд в воздухе', 'lifted'], ['Дуги на спуске', 'sweep'], ['Тормозной путь', 'stop']])}${part('Расчёт по геометрии', [['Перекладка', 'flip'], ['Разворот', 'radius'], ['Отрыв переда', 'climb'], ['Тормоз с 40 км/ч', 'brake']])}${part('Рама', [['Head angle', 'head'], ['Trail', 'trail'], ['Wheelbase', 'base'], ['Chainstay', 'stay']])}</tbody></table>
  <div class="ride-notes"><h2>Управление</h2><p>Стрелки: вверх — крутить, вниз — тормоз, влево и вправо — наклон. R — заново.</p></div>
  <div class="ride-notes"><h2>Что это за числа</h2><p>Перекладка — время из наклона 25° в одну сторону в 25° в другую. Это модель, а не замер. Разворот — самый тесный радиус. Отрыв переда — крутизна, на которой переднее колесо начинает подниматься.</p><p>Призрак получает те же команды, что и вы. Усиление разницы меняет только перекладку.</p><p data-v="person"></p></div>`;

export function mountRide(container: HTMLElement, panel: HTMLElement) {
  // ---------- scene ----------
  container.innerHTML = `<div class="ride-view"></div><div class="ride-foot"><p aria-live="polite" data-v="stage"></p><div><i></i></div><button type="button" class="btn">Заново</button></div>
      <div class="ride-touch">${([['left', 'Влево'], ['right', 'Вправо'], ['down', 'Тормоз'], ['up', 'Газ']] as const).map(([k, t]) => `<button type="button" data-k="${k}">${t}</button>`).join('')}</div>`;
  panel.innerHTML = PANEL;
  const view = container.querySelector<HTMLElement>('.ride-view')!, again = container.querySelector<HTMLElement>('.btn')!, bar = container.querySelector<HTMLElement>('.ride-foot i')!;
  const now = panel.querySelector<HTMLElement>('.ride-now')!, result = panel.querySelector<HTMLElement>('.ride-result')!;
  const cells = new Map([...container.querySelectorAll<HTMLElement>('[data-v]'), ...panel.querySelectorAll<HTMLElement>('[data-v]')].map((e) => [e.dataset.v!, e]));
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  view.append(renderer.domElement);
  const scene = new THREE.Scene();
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.6;
  scene.fog = new THREE.Fog(0xffffff, 35, 110);
  const camera = new THREE.PerspectiveCamera(48, 1, 0.1, 200);
  const sun = new THREE.DirectionalLight(0xffffff, 1.9);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 0.1, far: 20 });
  sun.shadow.normalBias = 0.02;
  const hemi = new THREE.HemisphereLight(0xffffff, 0x999999, 1);
  scene.add(sun, sun.target, hemi);

  /** Strip of ground from z0 to z1 following the course, `up` metres above it. */
  function strip(z0: number, z1: number, up: number, mat: THREE.Material, x0 = -80, x1 = 540) {
    const n = Math.ceil((x1 - x0) / 0.5), g = new THREE.PlaneGeometry(1, 1, n, 1), pos = g.attributes.position!, uv = g.attributes.uv!;
    for (let j = 0; j < 2; j++) for (let i = 0; i <= n; i++) {
      const k = j * (n + 1) + i, x = x0 + ((x1 - x0) * i) / n, z = j ? z1 : z0;
      pos.setXYZ(k, x, height(x) + up, z);
      uv.setXY(k, x / 2, z / 2);
    }
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat);
    m.receiveShadow = true;
    scene.add(m);
  }
  const flat = () => new THREE.MeshStandardMaterial({ roughness: 1, envMapIntensity: 0.15 });
  const land = flat(), road = flat(), line = flat();
  const tile = document.createElement('canvas');
  tile.width = tile.height = 256;
  const grid = new THREE.CanvasTexture(tile);
  grid.wrapS = grid.wrapT = THREE.RepeatWrapping;
  grid.anisotropy = 16;
  grid.colorSpace = THREE.SRGBColorSpace;
  road.map = grid;
  strip(-150, 150, -0.03, land);
  strip(-6, 6, 0, road);
  for (const z of [-6, 6]) strip(z - 0.06, z + 0.06, 0.006, line);
  const stopLine = flat();
  for (const x of [RAMP, TOP, DROP, FOOT]) strip(-6, 6, 0.008, line, x - 0.04, x + 0.04);
  strip(-6, 6, 0.01, stopLine, LINE - 0.3, LINE + 0.3);

  // gates: two cones each; they take the colour of the result once the bike is past
  const cone = new THREE.ConeGeometry(0.16, 0.5, 24).translate(0, 0.25, 0);
  const gateMats = GATES.map(({ x, z, half }) => {
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.6 });
    for (const s of [-1, 1]) {
      const m = new THREE.Mesh(cone, mat);
      m.position.set(x, height(x), z + s * half);
      m.castShadow = true;
      scene.add(m);
    }
    return mat;
  });

  function theme() {
    const c = (n: string, f = '#888') => new THREE.Color(cssColor(n, f));
    scene.background = c('--sky');
    scene.fog!.color.copy(scene.background as THREE.Color);
    land.color = c('--land');
    line.color = c('--ink-2');
    stopLine.color = c('--hot');
    const x = tile.getContext('2d')!;
    x.fillStyle = cssColor('--road', '#eee');
    x.fillRect(0, 0, 256, 256);
    x.fillStyle = cssColor('--grid', '#ddd');
    x.fillRect(0, 0, 256, 3);
    x.fillRect(0, 0, 3, 256);
    grid.needsUpdate = true;
    hemi.intensity = matchMedia('(prefers-color-scheme: dark)').matches ? 0.35 : 0.55;
    gates();
  }

  // ---------- bikes ----------
  const STEERED = /^(fork|frontWheel|discFront|caliperFront|bar$|stem|spacer|steerer|topCap)/, CRANK = /^(chainring|crank|pedal)/, REAR = /^(rearWheel|discRear|cog)/;

  /** The site's 3D model, regrouped so that wheels, cranks and bar can move. */
  class Ride {
    root = new THREE.Group();
    private tilt = new THREE.Group();
    private roll = new THREE.Group();
    private steer = new THREE.Group();
    private turn = new THREE.Group();
    private crank = new THREE.Group();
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
    private figure: Figure;
    constructor(public model: Model, ghost: boolean) {
      const base: Base = model.base, p = points(base), a = (base.headAngle * Math.PI) / 180;
      this.spec = spec(base, boost, rider, model.cockpit);
      this.rFront = p.frontRadius / 1000;
      this.rRear = p.rearRadius / 1000;
      this.axis = new THREE.Vector3(-Math.cos(a), Math.sin(a), 0);
      const { mats } = this;
      mats.frame.color.set(ghost ? cssColor('--hot', '#e8430a') : model.paint);
      mats.metal.color.set(0x7b7f86);
      if (ghost) for (const m of Object.values(mats) as THREE.MeshStandardMaterial[]) {
        if (m !== mats.frame) m.color?.set(cssColor('--hot', '#e8430a'));
        Object.assign(m, { transparent: true, opacity: 0.3, metalness: 0 });
      }
      const body = new THREE.Group(), fork = new THREE.Group();
      fork.position.set(p.htTop.x, p.htTop.y, 0);
      this.steer.position.set(-p.htTop.x, -p.htTop.y, 0);
      this.turn.add(this.steer);
      fork.add(this.turn);
      for (const part of buildModel(base, rider, model.cockpit)) {
        const o: THREE.Object3D = build(part, { geos: this.geos, mats, owned: this.cloth, textures: this.textures });
        if (STEERED.test(part.id)) this.steer.add(o);
        else if (CRANK.test(part.id)) this.crank.add(o);
        else body.add(o);
        if (/^pedal[RL]/.test(part.id)) this.pedals.push(o);
        if (/^(frontWheel|discFront)/.test(part.id)) this.front.push(o);
        if (REAR.test(part.id)) this.rear.push(o);
      }
      if (ghost) for (const m of this.cloth) Object.assign(m, { transparent: true, opacity: 0.3 }); // bar tape
      const tone = (name: string, roughness = 0.8) => {
        const m = new THREE.MeshStandardMaterial({ color: cssColor(ghost ? '--hot' : name, '#888'), roughness });
        if (ghost) Object.assign(m, { transparent: true, opacity: 0.3 });
        this.cloth.push(m);
        return m;
      };
      this.figure = new Figure(pose(base, rider, model.cockpit), rider.height, p.htTop, this.axis, 107 + Math.max(0, base.tireRear / 2 - 21), { skin: tone('--skin'), top: tone('--jersey'), shorts: tone('--shorts'), shoe: tone('--shoe', 0.5) });
      if (ghost) this.figure.group.traverse(noShadow);
      if (ghost) body.traverse(noShadow), fork.traverse(noShadow), this.crank.traverse(noShadow);
      const inner = new THREE.Group(); // rear contact point at the origin, metres
      inner.scale.setScalar(0.001);
      inner.position.set(-p.rearAxle.x / 1000, -p.groundY / 1000, 0);
      inner.add(body, fork, this.crank, this.figure.group);
      this.roll.add(inner);
      this.tilt.add(this.roll);
      this.root.add(this.tilt);
      scene.add(this.root);
    }
    reset() { this.state = start(); this.passed = []; this.lifted = 0; this.brake = this.stop = undefined; }
    step(keys: Keys) {
      const o = this.state, before = o.x;
      if (o.x >= RAMP && o.x < TOP && o.lift > 0.02) this.lifted += DT;
      if (this.stop !== undefined || o.x > END) keys = { steer: 0, gas: 0, brake: 1 };
      step(o, this.spec, keys, DT);
      o.z = THREE.MathUtils.clamp(o.z, -5.6, 5.6);
      GATES.forEach((g, i) => { if (before < g.x && o.x >= g.x) this.passed[i] = Math.abs(o.z - g.z) < g.half; });
      if (o.x < LINE || this.stop !== undefined) return;
      if (!keys.brake) this.brake = undefined;
      else this.brake ??= { x: o.x, v: o.v };
      if (this.brake && o.v < 0.15) this.stop = o.x - this.brake.x;
    }
    count(fast: boolean) { return this.passed.filter((ok, i) => ok && GATES[i]!.fast === fast).length; }
    paint(color: string) { this.mats.frame.color.set(color); }
    draw() {
      const o = this.state, L = this.spec.L;
      this.root.position.set(o.x, height(o.x), o.z);
      this.root.rotation.y = -o.yaw;
      this.tilt.rotation.z = Math.atan2(height(o.x + L * Math.cos(o.yaw)) - height(o.x), L) + o.lift - o.dip;
      this.tilt.position.y = L * Math.sin(o.dip); // braking turns the bike about the front contact
      this.figure.move(o.crank, o.steer);
      this.roll.rotation.x = o.lean;
      this.turn.quaternion.setFromAxisAngle(this.axis, -o.steer);
      this.crank.rotation.z = -o.crank;
      for (const p of this.pedals) if (p instanceof THREE.Mesh) p.rotation.z = o.crank;
      for (const w of this.front) w.rotation.z = -o.rolled / this.rFront;
      for (const w of this.rear) w.rotation.z = -o.rolled / this.rRear;
    }
    dispose() {
      scene.remove(this.root);
      this.root.traverse((o) => { if (o instanceof THREE.InstancedMesh) o.dispose(); });
      this.geos.dispose();
      this.figure.dispose();
      for (const m of this.cloth) m.dispose();
      for (const t of this.textures) t.dispose();
      for (const m of Object.values(this.mats) as THREE.Material[]) m.dispose();
    }
  }
  const noShadow = (o: THREE.Object3D) => { o.castShadow = o.receiveShadow = false; };

  // ---------- state ----------
  let boost = 1.8, rider: Rider = { height: 178 }; // one person on both bikes, so only the frames differ
  let me!: Ride, ghost!: Ride, key = '';
  let finished = false;
  const keys = { left: false, right: false, up: false, down: false };
  let frameId = 0;

  function gates() {
    GATES.forEach((_, i) => gateMats[i]!.color.set(cssColor(me.passed[i] === undefined ? '--hot' : me.passed[i] ? '--ok' : '--miss', '#f50')));
  }
  function restart() {
    me.reset();
    ghost.reset();
    look = side = 0;
    finished = false;
    result.hidden = true;
    now.hidden = false;
    gates();
    texts();
  }

  // ---------- texts ----------
  const touch = matchMedia('(pointer: coarse)').matches;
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
    set('stage', ok ? touch ? 'Готово' : 'Готово. «Заново» или R' : x < 5 ? touch ? 'Старт: держите «Газ»' : 'Старт: держите стрелку вверх' : x < 28 ? 'Разгон' : x < 145 ? 'Змейка: проезжайте между конусами' : x < RAMP ? 'Впереди подъём' : x < TOP ? 'Подъём: следите за передним колесом' : x < DROP ? 'Впереди спуск' : x < 360 ? 'Спуск: широкие дуги на скорости' : x < LINE ? 'За оранжевой чертой — полный тормоз' : touch ? 'Тормозите' : 'Тормозите: стрелка вниз');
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
  }

  // ---------- loop ----------
  let last = 0, acc = 0, look = 0, side = 0, tick = 0;
  function advance(dt: number) {
    acc = Math.min(acc + dt, 0.1);
    for (; acc >= DT; acc -= DT) {
      const k = { steer: Number(keys.right) - Number(keys.left), gas: Number(keys.up), brake: Number(keys.down) };
      const n = me.passed.length;
      me.step(k);
      // the ghost waits at the top, so that every part of the course starts level
      ghost.step(ghost.state.x > TOP + 3 && me.state.x < TOP ? { steer: 0, gas: 0, brake: 1 } : k);
      const x = me.state.x, level = x > 150 && x < RAMP - 2 ? 1 : x > TOP && x < DROP ? 0 : x > 362 && x < LINE - 1 ? 1 : undefined;
      if (level !== undefined && (x < TOP || ghost.state.x > TOP || x > DROP - 10)) {
        const g = ghost.state, m = me.state, f = 4 * DT;
        g.x += (m.x - g.x) * f; g.v += (m.v - g.v) * f; g.yaw += (m.yaw - g.yaw) * f;
        g.z += (m.z - 1.5 * level - g.z) * f; // next to you on the climb and the braking, on your line before the gates
      }
      const aside = (x > RAMP - 6 && x < TOP) || x > LINE - 14;
      side += (Number(aside) - side) * 1.4 * DT;
      look += (me.state.yaw - look) * 3 * DT; // the camera turns more slowly than the bike, so the turn is visible
      if (me.passed.length !== n) gates();
    }
  }
  function draw() {
    me.draw();
    ghost.draw();
    const o = me.state, y = height(o.x), back = camera.aspect < 1 ? 5.8 : 5;
    // behind the bike in the slalom, from its right side on the climb, where a lifted wheel shows
    const turn = look - side * 1.15, cx = o.x + 0.5 - Math.cos(turn) * back, cz = o.z - Math.sin(turn) * back, ahead = 2.5 * (1 - side);
    camera.position.set(cx, Math.max(y, height(cx)) + 3 - side * 1.8, cz);
    camera.lookAt(o.x + 0.5 + Math.cos(look) * ahead, height(o.x + 0.5 + ahead) + 0.6 + side * 0.2, o.z + Math.sin(look) * ahead);
    sun.target.position.set(o.x + 0.5, y, o.z);
    sun.position.set(o.x - 2, y + 8, o.z + 3.5);
    renderer.render(scene, camera);
  }
  function frame(t: number) {
    if (last) advance((t - last) / 1000);
    last = t;
    draw();
    if (tick++ % 6 === 0) live();
    frameId = requestAnimationFrame(frame);
  }

  // ---------- controls ----------
  const CODES: Record<string, keyof typeof keys> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', KeyA: 'left', KeyD: 'right', KeyW: 'up', KeyS: 'down' };
  const busy = (e: KeyboardEvent) => !frameId || e.metaKey || e.ctrlKey || e.altKey || (e.target as Element).closest?.('input, select') || document.querySelector(':popover-open'); // the keys belong to a field, a menu or another view
  addEventListener('keydown', (e) => {
    if (busy(e)) return;
    const k = CODES[e.code];
    if (k) { keys[k] = true; e.preventDefault(); }
    else if (e.code === 'KeyR') restart();
  });
  addEventListener('keyup', (e) => { const k = CODES[e.code]; if (k) keys[k] = false; });
  const release = () => { keys.left = keys.right = keys.up = keys.down = false; };
  addEventListener('blur', release);
  document.addEventListener('visibilitychange', () => { last = 0; release(); });
  for (const b of container.querySelectorAll<HTMLElement>('.ride-touch button')) {
    const k = b.dataset.k as keyof typeof keys;
    b.addEventListener('pointerdown', (e) => { b.setPointerCapture(e.pointerId); keys[k] = true; });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, () => { keys[k] = false; });
    b.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  again.addEventListener('click', restart);
  for (const b of panel.querySelectorAll<HTMLButtonElement>('.ride-boost button')) b.addEventListener('click', () => {
    boost = Number(b.value);
    for (const x of panel.querySelectorAll<HTMLButtonElement>('.ride-boost button')) x.setAttribute('aria-pressed', String(x === b));
    for (const r of [me, ghost]) r.spec = spec(r.model.base, boost, rider, r.model.cockpit);
    restart();
  });

  new ResizeObserver(() => {
    const w = view.clientWidth, h = view.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }).observe(view);

  /** Builds both bikes anew and starts over. */
  function rebuild(a: Model, b: Model) {
    if (me) { me.dispose(); ghost.dispose(); }
    me = new Ride(a, false);
    ghost = new Ride(b, true);
    restart();
  }
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (!me) return; rebuild(me.model, ghost.model); theme(); });

  return {
    /** Shows the ride; a changed frame, cockpit, rider or ghost starts it over, a new colour does not. */
    set(a: Model, b: Model, r?: Rider) {
      const next = JSON.stringify([a.name, a.base, a.cockpit, b.name, b.base, r]);
      if (next !== key) {
        key = next;
        rider = r ?? { height: 178 };
        const first = !me;
        rebuild(a, b);
        if (first) theme();
      } else me.paint(a.paint);
      me.model = a;
      if (!frameId) { last = 0; frameId = requestAnimationFrame(frame); }
    },
    pause() { cancelAnimationFrame(frameId); frameId = 0; release(); },
  };
}

// Tasks of the bike park: where each one starts, what counts as done, the best results.
import type { Jump } from './park';
import type { State } from './physics';
import { BOWL, CREEK, PUMP, TRAIL, creekAt, inBowl, track, type Beside } from './zones';

export type Spot = { x: number; z: number; yaw: number; v: number };
export type Task = { id: string; name: string; hint: string; unit: 'м' | 'с' | 'очков'; goal: number; from: Spot };
const on = (p: { x: number; z: number; yaw: number }, v: number): Spot => ({ x: p.x, z: p.z, yaw: p.yaw, v });
export const TASKS: readonly Task[] = [
  { id: 'creek', name: 'Перелететь ручей', hint: 'Карьер: разгон и трамплин через воду', unit: 'м', goal: 0, from: { x: 468, z: -96, yaw: 0, v: 5 } },
  { id: 'big', name: 'Большой прыжок', hint: 'Карьер: самый высокий вылет посередине', unit: 'м', goal: 0, from: { x: 466, z: -83, yaw: 0, v: 5 } },
  { id: 'bowl', name: 'Вылететь из чаши', hint: 'Скейт-парк: метр над краем и выше', unit: 'м', goal: 1, from: { x: 518, z: BOWL.z, yaw: 0, v: 7 } },
  { id: 'pump', name: 'Круг без педалей', hint: 'Памп-трек: не крутите и не тормозите', unit: 'с', goal: Infinity, from: on(PUMP.spots[0]!, 5) },
  { id: 'trail', name: 'Тропа за 70 секунд', hint: 'Лес: корни, мостки и повороты до конца', unit: 'с', goal: 70, from: on(TRAIL.spots[0]!, 3) },
  { id: 'flip', name: 'Сальто с холма', hint: 'Любое сальто на спуске к лагерю', unit: 'очков', goal: 0, from: { x: 668, z: 0, yaw: Math.PI, v: 4 } },
  { id: 'row', name: 'Три трюка подряд', hint: 'Без падений, трамплины любые', unit: 'очков', goal: 0, from: { x: 460, z: -13, yaw: 0, v: 5 } },
  { id: 'far', name: 'Дальше 20 метров', hint: 'Холм: волны и трамплин справа', unit: 'м', goal: 20, from: { x: 668, z: 38, yaw: Math.PI, v: 4 } },
];
export type Best = Partial<Record<string, number>>;
/** `first`: done for the first time; `record`: better than before. */
export type Result = { task: Task; value: number; first: boolean; record: boolean };

const reached = (t: Task, value: number | undefined) => value !== undefined && (t.unit === 'с' ? value <= t.goal : value >= t.goal);
export function tracker(best: Best) {
  let lap: { s: number; went: number; time: number } | undefined, run: { s: number; time: number; away: number } | undefined, row: number[] = [];
  const note = (id: string, value: number): Result => {
    const task = TASKS.find((t) => t.id === id)!, was = best[id], record = was === undefined || (task.unit === 'с' ? value < was : value > was);
    if (record) best[id] = value;
    return { task, value, first: reached(task, value) && !reached(task, was), record };
  };
  function landed(o: State, j: Jump): Result[] {
    const from = o.offX - creekAt(o.offZ), to = o.x - creekAt(o.z), done: Result[] = [], wet = o.offZ < CREEK.z0 && o.offZ > CREEK.z1;
    if (wet && from * to < 0 && Math.min(Math.abs(from), Math.abs(to)) > 2) {
      done.push(note('creek', j.far));
      if (Math.abs(o.offZ + 83) < 4) done.push(note('big', j.far));
    }
    if (inBowl(o.offX, o.offZ) > -0.8 && inBowl(o.x, o.z) < 0) done.push(note('bowl', j.high));
    if (j.trick.toLowerCase().includes('флип') && o.offX > 585 && o.offX < 660) done.push(note('flip', j.points));
    if (j.trick) {
      row.push(j.points);
      if (row.length >= 3) { done.push(note('row', row.slice(-3).reduce((a, b) => a + b))); row = []; }
    }
    done.push(note('far', j.far));
    return done;
  }
  /** Without the pedals and the brake once round, either way. */
  function pumped(at: Beside | undefined, free: boolean, dt: number): Result | undefined {
    if (!at || !free) { lap = undefined; return undefined; }
    lap ??= { s: at.s, went: 0, time: 0 };
    const d = at.s - lap.s, by = d - PUMP.long * Math.round(d / PUMP.long);
    if (Math.abs(by) > 3) { lap = undefined; return undefined; } // cut across
    lap = { s: at.s, went: lap.went + by, time: lap.time + dt };
    if (Math.abs(lap.went) < PUMP.long) return undefined;
    const { time } = lap;
    lap = undefined;
    return note('pump', time);
  }
  function ridden(at: Beside | undefined, yaw: number, dt: number): Result | undefined {
    if (run) { run.time += dt; run.away += dt; if (run.away > 8) run = undefined; }
    if (!at) return undefined;
    if (at.s < 4 && Math.cos(yaw - at.yaw) > 0 && (!run || run.s > 10)) run = { s: at.s, time: 0, away: 0 };
    if (!run || Math.abs(at.s - run.s) > 12) return undefined; // no short cuts
    run.away = 0;
    run.s = Math.max(run.s, at.s);
    if (run.s < TRAIL.long - 2) return undefined;
    const { time } = run;
    run = undefined;
    return note('trail', time);
  }
  return {
    best,
    done: (t: Task) => reached(t, best[t.id]),
    clear() { lap = run = undefined; row = []; },
    /** Getting up takes time too. */
    fell(time: number) { lap = undefined; row = []; if (run) run.time += time; },
    watch(o: State, keys: { gas: number; brake: number }, jump: Jump | undefined, dt: number): Result[] {
      const at = track(o.x, o.z), lapped = pumped(at?.way === PUMP ? at : undefined, !keys.gas && !keys.brake, dt), rode = ridden(at?.way === TRAIL ? at : undefined, o.yaw, dt);
      return [...(jump ? landed(o, jump) : []), ...(lapped ? [lapped] : []), ...(rode ? [rode] : [])];
    },
    /** What is being timed now. */
    clock: () => (lap && Math.abs(lap.went) > 12 ? { name: 'Памп-трек', time: lap.time } : run && run.s > 6 ? { name: 'Лесная тропа', time: run.time } : undefined),
    row: () => row.length,
  };
}

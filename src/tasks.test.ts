import { expect, it } from 'vitest';
import { DEFAULTS } from './geometry';
import { PARK, SOLID, enter, fend, roam, type Jump, type Moves } from './park';
import { spec, start, type Keys } from './physics';
import { TASKS, tracker, type Best } from './tasks';
import { TRAIL, track } from './zones';

const DT = 1 / 120, kona = spec(DEFAULTS, 1, { height: 178 }), rest: Moves = { flip: 0, spin: 0, hands: 0 };
/** Starts where the button of the task puts you and rides as a beginner would. */
function attempt(id: string, seconds: number, drive: (o: ReturnType<typeof start>, t: number) => [Keys, Moves?], best: Best = {}) {
  const task = TASKS.find((t) => t.id === id)!, tasks = tracker(best), o = { ...start(), ...task.from }, seen: string[] = [];
  enter(o, kona.L);
  for (let t = 0; t < seconds && !seen.includes(id); t += DT) {
    const [keys, moves] = drive(o, t), done = roam(o, kona, keys, DT, moves ?? rest);
    if (done?.crash ?? fend(o, SOLID)) { seen.push('fell'); break; }
    for (const r of tasks.watch(o, keys, done?.jump as Jump | undefined, DT)) if (r.first) seen.push(r.task.id);
  }
  return { seen, best, tasks };
}
const gas: Keys = { steer: 0, gas: 1, brake: 0 }, coast: Keys = { steer: 0, gas: 0, brake: 0 };
const flip = (o: ReturnType<typeof start>): [Keys, Moves] => [gas, { ...rest, flip: Number(o.air > 0.06 && o.vy > -3 && o.flip < 4.2 && o.top > 0) }];

it.each([['creek', 14], ['big', 12], ['bowl', 6], ['far', 12]] as const)('%s is done by whoever just pedals from its start', (id, seconds) => {
  const { seen, best } = attempt(id, seconds, () => [gas]);
  expect(seen).toContain(id);
  expect(seen).not.toContain('fell');
  expect(best[id]).toBeGreaterThan(1);
});
it('a flip down the hill counts', () => {
  const { seen, best } = attempt('flip', 12, flip);
  expect(seen).toContain('flip');
  expect(best.flip).toBeGreaterThanOrEqual(500);
});
it('three tricks in a row count, a fall between them starts the row again', () => {
  const tasks = tracker({}), o = { ...start(), x: 480, offX: 470 }, jump: Jump = { time: 1, far: 5, high: 1, trick: 'Без рук', points: 100 };
  const land = (j: Jump) => tasks.watch(o, coast, j, DT).filter((r) => r.task.id === 'row').map((r) => r.value);
  expect([land(jump), land(jump)]).toEqual([[], []]);
  tasks.fell(3);
  expect([land(jump), land({ ...jump, trick: '', points: 50 }), land(jump), land(jump)]).toEqual([[], [], [], [300]]);
});
it('a lap of the pump track counts only without pedals', () => {
  const { seen, best } = attempt('pump', 60, () => [coast]);
  expect(seen).toContain('pump');
  expect(best.pump).toBeGreaterThan(25);
  expect(attempt('pump', 45, (_, t) => [t > 12 && t < 12.1 ? gas : coast]).best.pump).toBeUndefined();
});
it('the trail is timed from its arch to its end and has to be quick enough', () => {
  const drive = (fast: number) => (o: ReturnType<typeof start>): [Keys] => {
    const at = track(o.x, o.z);
    if (!at) return [coast]; // past the end
    const to = TRAIL.spots.find((q) => q.s > at.s + 1 + o.v * 0.75) ?? TRAIL.spots.at(-1)!, a = Math.atan2(to.z - o.z, to.x - o.x) - o.yaw, off = a - 2 * Math.PI * Math.round(a / 2 / Math.PI);
    return [{ steer: Math.abs(off) > 0.08 ? Math.max(-1, Math.min(1, off * 2.5)) : 0, gas: Number(o.v < fast), brake: Number(o.v > fast + 0.8) }];
  };
  const { seen, best } = attempt('trail', 90, drive(5));
  expect(seen).toEqual(expect.arrayContaining(['trail']));
  expect(best.trail).toBeLessThan(70);
  expect(attempt('trail', 90, drive(5), { trail: 40 }).best.trail).toBe(40); // the record stays
});
it('every start is inside the park', () => { for (const { from } of TASKS) expect(from.x).toBeGreaterThan(PARK.x0); });

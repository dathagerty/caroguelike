import { describe, expect, it } from 'vitest';
import { BASE_TUNING, newCar, slipAngle, speedOf, stepCar, type CarInput } from '../src/physics';
import { Night, TAP_SPEED, LOT } from '../src/sim';
import { HOURS, ITEMS } from '../src/content';
import { playHour } from './bot';

const idle: CarInput = { throttle: 0, brake: 0, steer: 0, handbrake: false };
const drive = (v0: number, secs: number, f: (t: number) => Partial<CarInput>) => {
  const c = newCar(); c.vx = v0;
  let maxSlip = 0;
  for (let i = 0; i < secs * 60; i++) { stepCar(c, { ...idle, ...f(i / 60) }, BASE_TUNING, 1 / 60, () => 1); maxSlip = Math.max(maxSlip, Math.abs(slipAngle(c))); }
  return { c, maxSlip };
};
/** Point the car straight at the middle post from `d` metres away. */
const aim = (n: Night, v: number, d = 6) => {
  n.props = [];
  const p = n.posts[0];
  Object.assign(n.car, { x: p.x - d, z: p.z, heading: 0, vx: v, vz: 0, w: 0 });
};

describe('front-wheel drive on snow', () => {
  it('pushes wide under power', () => {
    expect(drive(11, 2, () => ({ throttle: 1, steer: 1 })).maxSlip).toBeLessThan(0.2);
  });
  it('turns tighter when you lift', () => {
    const on = drive(11, 2.5, () => ({ throttle: 1, steer: 1 })).c.heading;
    const off = drive(11, 2.5, () => ({ steer: 1 })).c.heading;
    expect(off).toBeGreaterThan(on * 1.15);
  });
  it('comes round on the handbrake', () => {
    expect(drive(11, 1.6, () => ({ steer: 1, handbrake: true })).maxSlip).toBeGreaterThan(0.7);
  });
  it('is pulled straight again by the throttle', () => {
    const { c } = drive(12, 4, (t) => ({ steer: t < 0.7 ? 1 : 0, handbrake: t < 0.7, throttle: t > 0.7 ? 1 : 0 }));
    expect(Math.abs(slipAngle(c))).toBeLessThan(0.15);
    expect(speedOf(c)).toBeGreaterThan(8);
  });
});

describe('the lot', () => {
  it('is reproducible from its seed and always has a post in the middle', () => {
    for (let s = 0; s < 50; s++) {
      const a = new Night(s), b = new Night(s);
      expect(a.posts).toEqual(b.posts);
      expect(Math.hypot(a.posts[0].x, a.posts[0].z)).toBeLessThan(5);
      for (const p of a.props) for (const q of a.posts) expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeGreaterThan(2.5);
    }
  });
  it('ends the night on a light post, whatever you are carrying', () => {
    const n = new Night(1);
    ITEMS.forEach((i) => n.take(i.id));
    n.beginHour(3);
    aim(n, 9);
    for (let i = 0; i < 120; i++) n.update(1 / 60, idle);
    expect(n.phase).toBe('crashed');
    expect(n.events.some((e) => e.type === 'crash')).toBe(true);
  });
  it('forgives a tap at walking pace', () => {
    const n = new Night(1);
    aim(n, TAP_SPEED * 0.9, 3.0);
    for (let i = 0; i < 180; i++) n.update(1 / 60, idle);
    expect(n.phase).toBe('driving');
  });
  it('does not tunnel through a post at any speed', () => {
    for (let v = 3; v < 45; v += 3) {
      const n = new Night(2);
      aim(n, v, 8);
      for (let i = 0; i < 200 && n.phase === 'driving'; i++) n.update(1 / 20, idle);
      expect(n.phase).toBe('crashed');
    }
  });
  it('goes home cold if you sit still', () => {
    const n = new Night(3);
    n.props = [];
    for (let i = 0; i < 70 * 60; i++) n.update(1 / 60, idle);
    expect(n.phase).toBe('cold');
  });
  it('plays every hour with every condition without breaking', () => {
    for (let s = 0; s < 6; s++) {
      const n = new Night(s, 'odometer');
      for (let h = 0; h < HOURS; h++) {
        n.beginHour(h);
        expect(n.conditions).toHaveLength(h);
        playHour(n);
        expect(Number.isFinite(n.car.x + n.car.z + n.hourScore)).toBe(true);
        expect(Math.abs(n.car.x)).toBeLessThan(LOT.hx + 2);
        for (const p of n.props) expect(Math.abs(p.x) + Math.abs(p.z)).toBeLessThan(LOT.hx + LOT.hz + 5);
        const [offer] = n.offer(1);
        n.take(offer.id);
      }
    }
  });
});

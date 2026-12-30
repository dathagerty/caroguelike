import { describe, expect, it } from 'vitest';
import { Kitchen, evidence, type Facts, type Kind } from '../src/parents';
import { ITEMS, CONDITIONS } from '../src/content';
import { makeRng } from '../src/rng';

const base: Facts = { store: 'Food Barn', clock: '2:14', mph: 19, dents: 1, donuts: 2, carts: 0, score: 3000, hour: 2, busted: false, items: [], conditions: ['ice', 'plow'], priors: 0 };
const play = (f: Facts, prefer: Kind[]) => {
  const k = new Kitchen(f);
  let n = 0;
  while (k.current) {
    const q = k.current;
    const i = prefer.map((p) => q.answers.findIndex((a) => a.kind === p)).find((x) => x >= 0) ?? 0;
    k.answer(i);
    n++;
  }
  return { k, n };
};

describe('the kitchen', () => {
  it('always asks seven questions, first about injuries, last the closer', () => {
    const k = new Kitchen(base);
    const ids: string[] = [];
    while (k.current) { ids.push(k.current.id); k.answer(0); }
    expect(ids).toHaveLength(7);
    expect(ids[0]).toBe('hurt');
    expect(ids[6]).toBe('final');
    expect(new Set(ids).size).toBe(7);
  });

  it('rewards honesty and punishes blanket lying', () => {
    const honest = play(base, ['truth']).k, liar = play({ ...base, conditions: [], items: ['tyler'] }, ['lie']).k;
    expect(['light', 'legend']).toContain(honest.verdict().id);
    expect(liar.caught).toBeGreaterThan(2);
    expect(liar.verdict().id).toBe('sold');
  });

  it('believes black ice only if there was any', () => {
    const tell = (conditions: Facts['conditions']) => {
      const k = new Kitchen({ ...base, conditions });
      while (k.current!.id !== 'what') k.answer(0);
      return k.answer(k.current!.answers.findIndex((a) => a.text.includes('black ice'))).caught;
    };
    expect(tell(['ice'])).toBe(false);
    expect(tell([])).toBe(true);
  });

  it('follows up on a lie that worked', () => {
    const k = new Kitchen({ ...base, items: ['receipt'] });
    k.answer(0);
    const milk = k.answer(k.current!.answers.findIndex((a) => a.text.includes('milk')));
    expect(milk.caught).toBe(false);
    expect(k.current!.id).toBe('follow-milk');
  });

  it('can reach the bowling alley story, only with trust and a good night', () => {
    const run = (f: Facts) => {
      const k = new Kitchen(f);
      while (k.current!.id !== 'final') k.answer(0);
      k.answer(1);
      return k.verdict().id;
    };
    expect(run(base)).toBe('legend');
    expect(run({ ...base, score: 200, hour: 0 })).not.toBe('legend');
  });

  it('treats silence as the worst kind of answer', () => {
    const k = new Kitchen(base);
    while (k.current) k.silence();
    expect(['grounded', 'sold']).toContain(k.verdict().id);
  });

  it('never dead-ends across many random nights', () => {
    const r = makeRng(7);
    const seen = new Set<string>();
    for (let i = 0; i < 3000; i++) {
      const f: Facts = {
        ...base, dents: r.int(0, 6), donuts: r.int(0, 50), mph: r.int(3, 40), hour: r.int(0, 5), score: r.int(0, 9000), priors: r.int(0, 6), busted: r.next() < 0.3,
        items: r.shuffle(ITEMS).slice(0, r.int(0, 6)).map((x) => x.id), conditions: r.shuffle(CONDITIONS).slice(0, r.int(0, 5)).map((x) => x.id),
      };
      expect(evidence(f).length).toBeGreaterThan(1);
      const k = new Kitchen(f);
      while (k.current) {
        expect(k.current.answers.length).toBeGreaterThanOrEqual(3);
        if (r.next() < 0.05) k.silence();
        else { const e = k.answer(r.int(0, k.current.answers.length - 1)); expect(e.reply.length).toBeGreaterThan(0); }
      }
      expect(k.history).toHaveLength(7);
      seen.add(k.verdict().id);
    }
    expect([...seen].sort()).toEqual(['grounded', 'legend', 'light', 'sold']);
  });
});

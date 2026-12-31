import { expect } from 'vitest';
import { THENS, WHENS } from '../src/index.ts';
import { play } from './play.ts';

export const sentences = (part: number) => {
  for (let when = part; when < WHENS.length; when += 3)
    for (let what = 0; what < THENS.length; what++) {
      const { s, events } = short(when, what);
      const name = `${WHENS[when]!.id} > ${THENS[what]!.id}`;
      for (const p of s.players)
        for (const v of [p.x, p.y, p.vx, p.vy]) expect(Number.isFinite(v), name).toBe(true);
      expect(s.balls.length, name).toBeLessThanOrEqual(27);
      expect(s.things.length, name).toBeLessThanOrEqual(14);
      expect(events.length, name).toBeLessThan(6000);
    }
};

/** Twelve seconds with this sentence, its echo and a trampoline on the wall. */
function short(when: number, what: number) {
  const rule = (a: number, b: number) => ({ house: -1, when: a, what: b, by: 0, round: 1 });
  return play(when * 26 + what, {
    ticks: 900,
    rules: [rule(when, what), rule((when + 3) % WHENS.length, what), rule(0, 12)],
  });
}

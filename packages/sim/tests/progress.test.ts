import { expect, test } from 'vitest';
import { BODIES, HOUSES, levelOf, needed, read, say, THENS, WHENS, xpFor } from '../src/index.ts';

test('levels take longer and longer, and everything can be unlocked', () => {
  for (let l = 1; l < 49; l++) expect(needed(l + 1)).toBeGreaterThan(needed(l));
  expect(levelOf(0)).toMatchObject({ level: 1, rest: 0 });
  expect(levelOf(needed(1) + 5)).toMatchObject({ level: 2, rest: 5 });
  expect(Math.max(...BODIES.map((b) => b.level))).toBeLessThan(50);
});

test('a lost match also gives points', () => {
  const lost = xpFor({ won: false, points: 1, hits: 6, catches: 1, rules: 4 });
  expect(lost.reduce((n, [, p]) => n + p, 0)).toBeGreaterThan(60);
  const nothing = xpFor({ won: false, points: 0, hits: 0, catches: 0, rules: 0 });
  expect(nothing).toEqual([['Played to the end', 20]]);
});

test('a choice becomes a sentence', () => {
  const hand = { whens: [0, 1, 2], thens: [8, 9, 10], houses: [0, 3] };
  const r = read(1, hand)!;
  expect('tear' in r).toBe(false);
  expect(say(r as never)).toBe('When somebody jumps, a ball falls on them.');
  expect(say(read(11, hand) as never)).toContain('The floor is lava');
  expect(read(12, hand)).toBeNull();
  expect(read(63, hand)).toBeNull();
  expect(read(23, hand)).toEqual({ tear: 2 });
  expect(WHENS.length * THENS.length).toBe(390);
  expect(HOUSES).toHaveLength(12);
});

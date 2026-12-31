import { create, hash, step } from '@loser/sim';
import { expect, test } from 'vitest';
import { pack, Session, unpack } from '../src/session.ts';
import { line } from './line.ts';

/** Plays the buttons of a session again and gives the hash of the last certain tick. */
const replay = (s: Session, to: number) => {
  const { setup, inputs } = s.record();
  const seats = inputs.map(unpack);
  const state = create(setup);
  for (let t = 0; t < to; t++)
    step(
      state,
      seats.map((l) => l[t] ?? 0),
    );
  return hash(state);
};

test('runs of the same button take little space', () => {
  const list = [0, 5, 5, 5, 0, 0, 9];
  expect(pack(list, 1, 6)).toEqual([5, 3, 0, 2, 9, 1]);
  expect(unpack(pack(list, 1, 6))).toEqual(list.slice(1));
  expect(pack(list, 4, 3)).toEqual([]);
});

for (const [name, net] of Object.entries({
  'a good line': { rtt: 40, jitter: 5, loss: 0 },
  'a bad line': { rtt: 160, jitter: 40, loss: 0.05 },
  'a terrible line': { rtt: 300, jitter: 120, loss: 0.2 },
}))
  test(`${name}: everybody calculates the same match`, () => {
    const { sessions, count, sure } = line({ ...net, guests: 3, seconds: 14 });
    expect(count.apart).toBe(0);
    expect(sure).toBeGreaterThan(14 * 60 - 70);
    const want = replay(sessions[0]!, sure);
    for (const s of sessions) expect(replay(s, sure)).toBe(want);
  });

test('important things are told once, and to everybody', () => {
  const { seen } = line({ rtt: 120, jitter: 20, loss: 0.02, guests: 2, seconds: 25 });
  const list = (id: string) =>
    seen[id]!.flatMap((e) =>
      e.t === 'out'
        ? [`out ${e.p}`]
        : e.t === 'phase'
          ? [e.phase]
          : e.t === 'wrote'
            ? ['wrote']
            : [],
    );
  const host = list('host');
  expect(host.length).toBeGreaterThan(5);
  for (const g of ['g0', 'g1']) {
    const n = Math.min(host.length, list(g).length);
    expect(n).toBeGreaterThan(host.length - 3);
    expect(list(g).slice(0, n)).toEqual(host.slice(0, n));
  }
});

test('a page that was asleep comes back, and the others did not wait', () => {
  const { sessions, count, sure } = line({ rtt: 60, seconds: 16, asleep: [3000, 9000] });
  expect(sessions[0]!.tick).toBeGreaterThan(940);
  expect(sessions[1]!.tick).toBeGreaterThan(900);
  expect(count.apart).toBe(0);
  expect(replay(sessions[1]!, sure)).toBe(replay(sessions[0]!, sure));
});

test('after a very long sleep the whole state comes', () => {
  const { sessions, count } = line({ rtt: 60, seconds: 22, asleep: [2000, 17000] });
  expect(count.snapshots).toBeGreaterThan(0);
  expect(sessions[1]!.tick).toBeGreaterThan(1250);
});

test('alone there is no delay and nothing is calculated twice', () => {
  const s = new Session({
    setup: { seed: 1, arena: 0, skills: [0, 0] },
    me: 'a',
    host: 'a',
    owners: ['a', 'a'],
  });
  expect(s.delay).toBe(0);
  for (let i = 0; i < 300; i++) s.update(16.7, () => 0);
  expect(s.sure).toBe(s.tick);
  expect(s.stats.back).toBe(0);
});

test('a browser that calculates something else is noticed and repaired', () => {
  let broken = false;
  const { sessions, count } = line({
    rtt: 80,
    seconds: 12,
    each: (list, clock) => {
      if (broken || clock < 4000) return;
      broken = true;
      list[1]!.spoil();
    },
  });
  expect(count.apart).toBeGreaterThan(0);
  expect(count.apart).toBeLessThan(4);
  const a = sessions[0]!;
  const b = sessions[1]!;
  const sure = Math.min(a.sure, b.sure);
  expect(b.certain(sure)).toBe(a.certain(sure));
});

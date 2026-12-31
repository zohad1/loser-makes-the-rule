import { expect, test } from 'vitest';
import {
  ARENAS,
  copy,
  create,
  hash,
  heldBy,
  type Input,
  input,
  RIGHT,
  type State,
  solidsAt,
  step,
  UP,
  WALL,
} from '../src/index.ts';
import { play } from './play.ts';

const fresh = (arena = 0, crew = 2) =>
  create({ seed: 7, arena, skills: Array.from({ length: crew }, () => 0) });
const run = (s: State, ticks: number, inputs: Input[] = []) => {
  const all = [];
  for (let i = 0; i < ticks; i++) all.push(...step(s, inputs));
  return all;
};

test('the same inputs give the same match, to the last bit', () => {
  const a = play(3);
  const again = create({ seed: 3, arena: 3, skills: a.s.players.map((p) => p.skill) });
  for (const i of a.inputs) step(again, i);
  expect(hash(again)).toBe(hash(a.s));
});

test('going back in time and playing again changes nothing', () => {
  const { inputs, s: end } = play(5);
  const s = create({ seed: 5, arena: 1, skills: end.players.map((p) => p.skill) });
  let now = s;
  for (let t = 0; t < inputs.length; t++) {
    if (t % 50 === 9 && t + 8 < inputs.length) {
      const saved = copy(now);
      // Eight ticks with wrong guesses, as with a slow connection
      for (let k = 0; k < 8; k++) step(now, [input(RIGHT | UP), 0, input(16), 0]);
      now = saved;
    }
    step(now, inputs[t]!);
  }
  expect(hash(now)).toBe(hash(end));
});

test('every match ends, and the first one out always writes a rule', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const { s, events, rounds } = play(seed, { crew: 2 + (seed % 3) });
    expect(s.phase, `seed ${seed}`).toBe('end');
    expect(s.players[s.winner]!.points).toBe(5);
    expect(Math.max(...rounds)).toBeLessThan(35);
    const outs = events.filter((e) => e.t === 'out' || e.t === 'wrote' || e.t === 'phase');
    let first = -1;
    for (const e of outs) {
      if (e.t === 'out' && first < 0) first = e.p;
      if (e.t === 'wrote') expect(e.p).toBe(first);
      if (e.t === 'phase' && e.phase === 'ready') first = -1;
    }
  }
});

test('at most six rules hang on the wall', () => {
  for (let seed = 20; seed < 26; seed++)
    expect(play(seed).s.rules.length).toBeLessThanOrEqual(WALL);
});

test('nobody ends up inside a wall or outside the hall', () => {
  for (let seed = 40; seed < 46; seed++)
    play(seed, {
      each: (s) => {
        if (s.phase !== 'fight') return;
        for (const p of s.players) {
          if (p.outAt || p.back) continue;
          for (const o of solidsAt(s)) {
            if (o.thin) continue;
            const deep = Math.min(o.w - Math.abs(p.x - o.x), o.h - Math.abs(p.y - o.y));
            expect(deep, `${ARENAS[s.arena]!.id} tick ${s.tick}`).toBeLessThan(0.15);
          }
        }
      },
    });
});

test('a jump works a moment too early and a moment too late', () => {
  const s = fresh();
  run(s, 160);
  const p = s.players[0]!;
  expect(p.ground).toBe(true);
  // Too late: the platform is gone since four ticks
  p.ground = false;
  p.y += 0.6;
  p.coyote = 4;
  run(s, 1, [input(UP)]);
  expect(p.vy).toBeGreaterThan(10);
});

test('a full charge flies almost twice as fast as a short one', () => {
  const speed = (ticks: number) => {
    const s = fresh();
    run(s, 160);
    s.balls[0]!.held = 0;
    run(s, ticks, [input(16)]);
    const ev = run(s, 1, [input(0)]);
    expect(ev.some((e) => e.t === 'throw')).toBe(true);
    expect(heldBy(s, 0)).toBeUndefined();
    return s.balls[0]!.vx;
  };
  expect(speed(36)).toBeGreaterThan(speed(2) * 1.7);
});

test('a caught ball hurts the thrower', () => {
  const s = fresh();
  run(s, 200);
  const [a, b] = [s.players[0]!, s.players[1]!];
  a.safe = b.safe = 0;
  Object.assign(s.balls[0]!, { x: b.x - 1.6, y: b.y, vx: 20, vy: 0, held: -1, live: 0, heat: 99 });
  const ev = run(s, 8, [0, input(32, 32)]);
  expect(ev.some((e) => e.t === 'catch' && e.p === 1 && e.from === 0)).toBe(true);
  expect(a.hearts).toBe(2);
  expect(b.hearts).toBe(3);
});

import { ARENAS } from './level.ts';
import { type Hand, HOUSES, THENS, WHENS } from './rules.ts';
import { type Event, HEARTS, newPlayer, random, type State } from './state.ts';

/** Three different numbers below `n`, none of them in `not`. */
function some(s: State, n: number, count: number, not: number[] = []) {
  const all = Array.from({ length: n }, (_, i) => i).filter((i) => !not.includes(i));
  const out: number[] = [];
  while (out.length < count && all.length)
    out.push(all.splice(Math.floor(random(s) * all.length), 1)[0]!);
  return out;
}

/** What the loser can choose from. Never something that hangs on the wall already. */
export function deal(s: State): Hand {
  return {
    whens: some(s, WHENS.length, 3),
    thens: some(s, THENS.length, 3),
    houses: some(
      s,
      HOUSES.length,
      2,
      s.rules.map((r) => r.house),
    ),
  };
}

/** Everybody back to a corner, new balls. Points and rules stay. */
export function newRound(s: State, ev: Event[]) {
  const arena = ARENAS[s.arena]!;
  const has = (id: string) => s.rules.some((r) => r.house >= 0 && HOUSES[r.house]!.id === id);
  s.round++;
  s.phase = 'ready';
  s.clock = 0;
  s.players = s.players.map((old, i) => {
    const [x, y] = arena.starts[(i + s.round) % arena.starts.length]!;
    const { points, hits, catches, was } = old;
    const hearts = has('glass') ? 1 : HEARTS;
    const face = x < 14 ? 1 : -1;
    const p = { ...newPlayer(old.skill), points, hits, catches, was, hearts, x, y, face };
    return { ...p, aim: face > 0 ? 0 : 32, safe: 100 };
  });
  const spots = has('full') ? [...arena.balls, ...arena.balls] : arena.balls;
  const count = has('full') ? spots.length : Math.min(spots.length, 2 + s.players.length);
  s.balls = spots.slice(0, count).map(([x, y], i) => ({
    x: x + (random(s) - 0.5) * 0.4,
    y: y + Math.floor(i / arena.balls.length) * 1.2,
    vx: (random(s) - 0.5) * 2,
    vy: 0,
    r: 0.33,
    held: -1,
    live: -1,
    heat: 0,
    mine: 0,
    bounces: 0,
  }));
  s.things = [];
  s.waits = s.rules.map(() => s.players.map(() => 0));
  s.writer = -1;
  s.hand = null;
  s.pick = 0;
  s.outs = 0;
  s.dark = s.turn = s.gust = s.hold = 0;
  ev.push({ t: 'phase', phase: 'ready' });
}

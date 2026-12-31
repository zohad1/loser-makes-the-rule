import { Bot, create, type Event, type Input, type Rule, type State, step } from '../src/index.ts';

export interface Options {
  arena?: number;
  crew?: number;
  grade?: number;
  ticks?: number;
  rules?: Rule[];
  each?: (s: State) => void;
}

/** Computer players play a whole match. */
export function play(seed: number, o: Options = {}) {
  const skills = Array.from({ length: o.crew ?? 4 }, (_, i) => (i + seed) % 5);
  const s: State = create({ seed, arena: o.arena ?? seed % 4, skills });
  if (o.rules) s.rules = o.rules;
  const bots = s.players.map((_, i) => new Bot(seed * 31 + i, o.grade ?? 1));
  const inputs: Input[][] = [];
  const events: Event[] = [];
  const rounds: number[] = [];
  let start = 0;
  while (s.phase !== 'end' && s.tick < (o.ticks ?? 60 * 60 * 20)) {
    const now = bots.map((b, i) => b.think(s, i));
    inputs.push(now);
    for (const e of step(s, now)) {
      if (e.t === 'phase' && e.phase === 'fight') start = s.tick;
      if (e.t === 'phase' && (e.phase === 'rule' || e.phase === 'end'))
        rounds.push((s.tick - start) / 60);
      events.push(e);
    }
    o.each?.(s);
  }
  return { s, inputs, events, rounds };
}

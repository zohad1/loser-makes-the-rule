import { ARENAS } from './level.ts';
import { next } from './math.ts';
import type { Hand, Rule } from './rules.ts';

export const HZ = 60;
export const HEARTS = 3;

/** One number per player and tick: 8 buttons, 6 bits of aim, 6 bits for the choice of a rule. */
export type Input = number;
export const LEFT = 1;
export const RIGHT = 2;
export const UP = 4;
export const DOWN = 8;
export const FIRE = 16;
export const CATCH = 32;
export const SKILL = 64;
export const input = (buttons: number, aim = 0, pick = 0): Input =>
  (buttons & 255) | ((aim & 63) << 8) | ((pick & 63) << 14);
export const aimOf = (i: Input) => (i >> 8) & 63;
export const pickOf = (i: Input) => (i >> 14) & 63;

export type SkillId = 'dash' | 'hop' | 'magnet' | 'slam' | 'ghost';
export const SKILLS: SkillId[] = ['dash', 'hop', 'magnet', 'slam', 'ghost'];

/** Counters go down once per tick. They have short names because the state is copied often. */
export interface Player {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Looks to the right: 1, to the left: -1. */
  face: number;
  aim: number;
  hearts: number;
  points: number;
  skill: number;
  /** What was pressed in the last tick. */
  was: number;
  ground: boolean;
  /** Touches a wall: -1 left, 1 right. */
  wall: number;
  /** The solid it stands on, or -1. */
  on: number;
  coyote: number;
  buffer: number;
  /** Still goes up because the button is held. */
  rising: boolean;
  charge: number;
  catching: number;
  catchWait: number;
  shoveWait: number;
  skillWait: number;
  dashing: number;
  slamming: boolean;
  /** Cannot be hit. */
  safe: number;
  stun: number;
  /** What rules did to this player. */
  giant: number;
  tiny: number;
  frozen: number;
  flip: number;
  ghost: number;
  quick: number;
  heavy: number;
  /** For the triggers "stands still", "stays in the air" and "has no ball". */
  still: number;
  air: number;
  empty: number;
  /** The place in which it went out in this round, from 1. 0: still in. */
  outAt: number;
  back: number;
  /** For the results: hits, catches and rounds that this player won. */
  hits: number;
  catches: number;
}
export interface Ball {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  /** Who holds it, or -1. */
  held: number;
  /** Who threw it, while it can hurt. -1: harmless. -2: dangerous for everybody. */
  live: number;
  /** Ticks in which it can still hurt. */
  heat: number;
  /** Ticks in which the thrower cannot pick it up or be hit by it. */
  mine: number;
  bounces: number;
}
export const BOMB = 0;
export const BANANA = 1;
export const SPRING = 2;
export interface Thing {
  kind: number;
  x: number;
  y: number;
  vy: number;
  by: number;
  time: number;
}

export type Phase = 'ready' | 'fight' | 'rule' | 'end';
export interface State {
  tick: number;
  rng: number;
  arena: number;
  /** Points to win the match. */
  goal: number;
  phase: Phase;
  /** Ticks since the phase began. */
  clock: number;
  round: number;
  players: Player[];
  balls: Ball[];
  things: Thing[];
  rules: Rule[];
  /** Ticks until a rule can go off again, for every rule and player. */
  waits: number[][];
  /** Who writes the next rule, or -1, and what is in the hand. */
  writer: number;
  hand: Hand | null;
  pick: number;
  /** Who won the last round or the match, or -1. */
  winner: number;
  outs: number;
  dark: number;
  turn: number;
  gust: number;
  /** The whole game holds its breath after a heavy hit. */
  hold: number;
}

export type Event =
  | { t: 'jump' | 'land' | 'skill' | 'back'; p: number }
  | { t: 'throw'; p: number; power: number }
  | { t: 'shove'; p: number; hit: number }
  | { t: 'pick' | 'catch'; p: number; from?: number }
  | { t: 'hurt'; p: number; by: number; x: number; y: number }
  | { t: 'out'; p: number; by: number; x: number; y: number }
  | { t: 'bounce'; x: number; y: number; v: number; live: number }
  | { t: 'boom'; x: number; y: number }
  | { t: 'spring'; x: number; y: number }
  | { t: 'rule'; n: number; p: number }
  | { t: 'phase'; phase: Phase }
  | { t: 'overtime' }
  | { t: 'wrote'; p: number; tear: boolean };

export interface Setup {
  seed: number;
  arena: number;
  skills: number[];
  goal?: number;
  /** Rules that hang on the wall from the start. */
  wall?: Rule[];
}

export const newPlayer = (skill: number): Player => ({
  x: 0,
  y: 0,
  vx: 0,
  vy: 0,
  face: 1,
  aim: 0,
  hearts: HEARTS,
  points: 0,
  skill,
  was: 0,
  ground: false,
  wall: 0,
  on: -1,
  coyote: 0,
  buffer: 0,
  rising: false,
  charge: 0,
  catching: 0,
  catchWait: 0,
  shoveWait: 0,
  skillWait: 0,
  dashing: 0,
  slamming: false,
  safe: 0,
  stun: 0,
  giant: 0,
  tiny: 0,
  frozen: 0,
  flip: 0,
  ghost: 0,
  quick: 0,
  heavy: 0,
  still: 0,
  air: 0,
  empty: 0,
  outAt: 0,
  back: 0,
  hits: 0,
  catches: 0,
});

export function create(o: Setup): State {
  return {
    tick: 0,
    rng: o.seed | 0,
    arena: o.arena % ARENAS.length,
    goal: o.goal ?? 5,
    phase: 'ready',
    clock: 0,
    round: 0,
    players: o.skills.map(newPlayer),
    balls: [],
    things: [],
    rules: (o.wall ?? []).map((r) => ({ ...r })),
    waits: [],
    writer: -1,
    hand: null,
    pick: 0,
    winner: -1,
    outs: 0,
    dark: 0,
    turn: 0,
    gust: 0,
    hold: 0,
  };
}

export const random = (s: State) => {
  const [state, v] = next(s.rng);
  s.rng = state;
  return v;
};

/** A full copy, for going back in time. About a microsecond per player. */
export const copy = (s: State): State => ({
  ...s,
  players: s.players.map((p) => ({ ...p })),
  balls: s.balls.map((b) => ({ ...b })),
  things: s.things.map((t) => ({ ...t })),
  rules: s.rules.slice(),
  waits: s.waits.map((w) => w.slice()),
});

const word = new DataView(new ArrayBuffer(8));
/** One number for the whole state. Two browsers that calculated the same match have the same one. */
export function hash(s: State) {
  let h = 2166136261;
  const eat = (v: unknown): void => {
    if (typeof v === 'number') {
      word.setFloat64(0, v + 0);
      h = Math.imul(h ^ word.getInt32(0), 16777619);
      h = Math.imul(h ^ word.getInt32(4), 16777619);
    } else if (typeof v === 'string')
      for (const c of v) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    else if (typeof v === 'boolean') h = Math.imul(h ^ +v, 16777619);
    else if (v) for (const k in v) eat((v as Record<string, unknown>)[k]);
  };
  eat(s);
  return h >>> 0;
}
